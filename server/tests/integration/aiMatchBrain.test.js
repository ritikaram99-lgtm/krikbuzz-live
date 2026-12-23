import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import request from 'supertest';
import { WebSocket } from 'ws';
import app from '../../src/app.js';
import { prisma } from '../../src/config/prisma.js';
import { hashPassword } from '../../src/utils/password.js';
import { signToken } from '../../src/utils/jwt.js';
import { recordDelivery } from '../../src/services/matchService.js';
import { generateAndPersistCommentary } from '../../src/services/commentaryService.js';
import {
  generateInningsSummary,
  resetInningsSummaryCache,
} from '../../src/services/inningsSummaryService.js';
import { askMatchQuestion, resetAskRuleCache } from '../../src/services/askMatchService.js';
import { resetGeminiCooldown } from '../../src/services/geminiClient.js';
import { env } from '../../src/config/env.js';
import { resetAskRateLimits } from '../../src/utils/rateLimiter.js';
import { createMatchWebSocketServer } from '../../src/ws/wsServer.js';

const TEST_MATCH_ID = 'test-ai-match';
const TEST_EMAIL_DOMAIN = '@ai-test.local';

describe('AI Commentary & Ask the Match (integration)', () => {
  let httpServer;
  let wsServer;
  let baseUrl;
  let wsBaseUrl;
  let fanToken;

  before(async () => {
    resetAskRateLimits();
    await prisma.match.deleteMany({ where: { id: TEST_MATCH_ID } });
    await prisma.user.deleteMany({ where: { email: { endsWith: TEST_EMAIL_DOMAIN } } });

    await prisma.match.create({
      data: {
        id: TEST_MATCH_ID,
        name: 'AI Test Match',
        teamA: 'India XI',
        teamB: 'Australia XI',
        status: 'LIVE',
        totalOvers: 20,
        currentInnings: 1,
        striker: 'R. Sharma',
        nonStriker: 'V. Kohli',
        bowler: 'M. Starc',
      },
    });

    const fan = await prisma.user.create({
      data: {
        name: 'AI Fan',
        email: `aifan${TEST_EMAIL_DOMAIN}`,
        passwordHash: await hashPassword('Password123!'),
        role: 'FAN',
      },
    });
    fanToken = signToken(fan);

    httpServer = http.createServer(app);
    wsServer = createMatchWebSocketServer(httpServer);
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const { port } = httpServer.address();
    baseUrl = `http://127.0.0.1:${port}`;
    wsBaseUrl = `ws://127.0.0.1:${port}/ws`;
  });

  after(async () => {
    resetAskRateLimits();
    await wsServer.close();
    await new Promise((resolve) => httpServer.close(resolve));
    await prisma.match.deleteMany({ where: { id: TEST_MATCH_ID } });
    await prisma.user.deleteMany({ where: { email: { endsWith: TEST_EMAIL_DOMAIN } } });
    await prisma.$disconnect();
  });

  it('persists commentary once, broadcasts distinct WS commentary event, and never alters ball seq', async () => {
    const ws = new WebSocket(`${wsBaseUrl}?matchId=${TEST_MATCH_ID}&since=0`);
    const wsEvents = [];
    ws.on('message', (d) => wsEvents.push(JSON.parse(d.toString())));
    await new Promise((resolve) => ws.once('open', resolve));

    const { ball, match } = await recordDelivery(TEST_MATCH_ID, {
      innings: 1,
      batter: 'R. Sharma',
      bowler: 'M. Starc',
      runs: 6,
      extras: 0,
      extraType: 'NONE',
      isWicket: false,
    });
    wsServer.broadcastBall(TEST_MATCH_ID, ball);

    // Even if Gemini fails, commentary falls back safely and broadcasts
    const first = await generateAndPersistCommentary(ball, match, {
      broadcastFn: (mId, comm) => wsServer.broadcastCommentary(mId, comm),
      fetchImpl: async () => {
        throw new Error('Simulated AI outage');
      },
    });
    assert.ok(first);
    assert.equal(first.source, 'fallback');

    // Duplicate call for same ball must be skipped
    const duplicate = await generateAndPersistCommentary(ball, match, {
      broadcastFn: (mId, comm) => wsServer.broadcastCommentary(mId, comm),
    });
    assert.equal(duplicate, null);

    await new Promise((resolve) => setTimeout(resolve, 100));
    ws.close();

    assert.equal(wsEvents.length, 2);
    assert.equal(wsEvents[0].type, 'ball');
    assert.equal(wsEvents[0].seq, 1);
    assert.equal(wsEvents[1].type, 'commentary');
    assert.equal(wsEvents[1].commentary.seq, 1);

    const commRes = await request(baseUrl).get(`/api/matches/${TEST_MATCH_ID}/commentary`);
    assert.equal(commRes.status, 200);
    assert.equal(commRes.body.commentary.length, 1);
  });

  it('Ask the Match requires auth, returns grounded answers, and enforces rate limit', async () => {
    resetAskRateLimits();

    const unauth = await request(baseUrl)
      .post(`/api/matches/${TEST_MATCH_ID}/ask`)
      .send({ question: 'What is the score?' });
    assert.equal(unauth.status, 401);

    const badReq = await request(baseUrl)
      .post(`/api/matches/${TEST_MATCH_ID}/ask`)
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ question: 'hi' });
    assert.equal(badReq.status, 400);

    const okRes = await request(baseUrl)
      .post(`/api/matches/${TEST_MATCH_ID}/ask`)
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ question: 'What is the current run rate?' });
    assert.equal(okRes.status, 200);
    assert.ok(okRes.body.answer.includes('36'));
    assert.equal(okRes.body.contextSummary.runRate, 36);
    assert.equal(okRes.body.contextSummary.score, '6/0');

    const ruleRes = await request(baseUrl)
      .post(`/api/matches/${TEST_MATCH_ID}/ask`)
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ question: 'What is a no-ball?' });
    assert.equal(ruleRes.status, 200);
    assert.equal(ruleRes.body.category, 'Cricket Knowledge');
    assert.ok(ruleRes.body.answer.toLowerCase().includes('no-ball'));

    for (let i = 0; i < 3; i += 1) {
      const r = await request(baseUrl)
        .post(`/api/matches/${TEST_MATCH_ID}/ask`)
        .set('Authorization', `Bearer ${fanToken}`)
        .send({ question: `Question ${i} about score?` });
      assert.equal(r.status, 200);
    }

    const limited = await request(baseUrl)
      .post(`/api/matches/${TEST_MATCH_ID}/ask`)
      .set('Authorization', `Bearer ${fanToken}`)
      .send({ question: 'One too many questions?' });
    assert.equal(limited.status, 429);
  });

  it('generates and exposes a 3-highlight innings summary via GET /summary once per innings', async () => {
    resetInningsSummaryCache();
    let summaryFetchCalls = 0;
    const match = await prisma.match.findUnique({ where: { id: TEST_MATCH_ID } });
    const summary = await generateInningsSummary(match, {
      fetchImpl: async () => {
        summaryFetchCalls += 1;
        throw new Error('Fallback test');
      },
    });
    assert.ok(summary);
    assert.equal(summary.highlights.length, 3);

    // Second call for same match/cycle/innings must return cached summary without calling Gemini again
    const callsAfterFirst = summaryFetchCalls;
    const duplicate = await generateInningsSummary(match, {
      fetchImpl: async () => {
        summaryFetchCalls += 1;
        return { ok: true, status: 200, json: async () => ({}) };
      },
    });
    assert.equal(duplicate.summary, summary.summary);
    assert.equal(summaryFetchCalls, callsAfterFirst);

    const res = await request(baseUrl).get(`/api/matches/${TEST_MATCH_ID}/summary`);
    assert.equal(res.status, 200);
    assert.equal(res.body.summary.highlights.length, 3);
  });

  it('caches safe cricket-rule answers in Ask AI while never caching dynamic live match stats', async () => {
    resetAskRateLimits();
    resetAskRuleCache();
    resetGeminiCooldown();

    const originalKey = env.geminiApiKey;
    env.geminiApiKey = 'test-gemini-key';
    let calls = 0;

    try {
      const mockFetch = async () => {
        calls += 1;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        category: 'Cricket Knowledge',
                        answer: 'A free hit follows a foot no-ball.',
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        };
      };

      const r1 = await askMatchQuestion({
        matchId: TEST_MATCH_ID,
        userId: 'cache-test-user',
        question: 'What is a free hit?',
        fetchImpl: mockFetch,
      });
      const r2 = await askMatchQuestion({
        matchId: TEST_MATCH_ID,
        userId: 'cache-test-user',
        question: 'What is a free hit?',
        fetchImpl: mockFetch,
      });
      assert.equal(r1.source, 'gemini');
      assert.equal(r2.source, 'gemini');
      assert.equal(calls, 1);

      // Live match data questions must NOT be cached
      const liveFetch = async () => {
        calls += 1;
        return {
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        category: 'Live Match Data',
                        answer: 'Score is 6/0.',
                      }),
                    },
                  ],
                },
              },
            ],
          }),
        };
      };

      await askMatchQuestion({
        matchId: TEST_MATCH_ID,
        userId: 'cache-test-user',
        question: 'What is the current score?',
        fetchImpl: liveFetch,
      });
      await askMatchQuestion({
        matchId: TEST_MATCH_ID,
        userId: 'cache-test-user',
        question: 'What is the current score?',
        fetchImpl: liveFetch,
      });
      assert.equal(calls, 3);
    } finally {
      env.geminiApiKey = originalKey;
      resetAskRuleCache();
      resetGeminiCooldown();
    }
  });
});
