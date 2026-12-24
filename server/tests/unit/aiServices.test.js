import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { env } from '../../src/config/env.js';
import {
  buildDeterministicCommentary,
  generateCommentaryForBall,
  resetCommentaryCooldown,
  shouldUseAiForBall,
} from '../../src/services/commentaryService.js';
import {
  callGemini,
  getGeminiStatus,
  isGeminiInCooldown,
  resetGeminiCooldown,
} from '../../src/services/geminiClient.js';
import { moderateMessage } from '../../src/services/moderationService.js';
import { buildDeterministicAnswer } from '../../src/services/askMatchService.js';
import { buildDeterministicInningsSummary } from '../../src/services/inningsSummaryService.js';
import { checkAskRateLimit, resetAskRateLimits } from '../../src/utils/rateLimiter.js';

describe('AI Commentary & Ask the Match (unit)', () => {
  it('generates Gemini commentary when configured and falls back on timeout/failure', async () => {
    const ball = {
      over: 1,
      ballInOver: 3,
      batter: 'V. Kohli',
      bowler: 'M. Starc',
      runs: 4,
      extras: 0,
      extraType: 'NONE',
      isWicket: false,
    };
    const match = { teamA: 'India XI', teamB: 'Australia XI', currentInnings: 1, totalRuns: 18, wickets: 0 };

    const fallback = buildDeterministicCommentary(ball, match);
    assert.ok(fallback.includes('FOUR!'));
    assert.ok(fallback.includes('V. Kohli'));

    const originalKey = env.geminiApiKey;
    env.geminiApiKey = 'test-gemini-key';
    resetCommentaryCooldown();
    resetGeminiCooldown();
    try {
      const aiRes = await generateCommentaryForBall(ball, match, {
        now: 100_000,
        fetchImpl: async () => ({
          ok: true,
          status: 200,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: 'Kohli drives Starc through cover for four!' }] } }],
          }),
        }),
      });
      assert.equal(aiRes.source, 'gemini');
      assert.ok(aiRes.text.includes('Kohli'));

      const timeoutFallback = await generateCommentaryForBall(ball, match, {
        now: 120_000,
        fetchImpl: async () => {
          throw new Error('Request aborted');
        },
      });
      assert.equal(timeoutFallback.source, 'fallback');
      assert.ok(timeoutFallback.text.includes('FOUR!'));
    } finally {
      env.geminiApiKey = originalKey;
      resetCommentaryCooldown();
      resetGeminiCooldown();
    }
  });

  it('skips Gemini for routine deliveries, prioritizes wickets/boundaries, and enforces cooldown', async () => {
    const originalKey = env.geminiApiKey;
    env.geminiApiKey = 'test-gemini-key';
    resetCommentaryCooldown();
    resetGeminiCooldown();

    let fetchCalls = 0;
    const mockFetch = async () => {
      fetchCalls += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: 'Exciting cricket moment!' }] } }],
        }),
      };
    };

    try {
      const match = { id: 'm-smart', teamA: 'India XI', teamB: 'Australia XI', currentInnings: 1, totalRuns: 12, wickets: 0 };
      const dotBall = { matchId: 'm-smart', over: 1, ballInOver: 1, batter: 'V. Kohli', bowler: 'M. Starc', runs: 0, extras: 0, extraType: 'NONE', isWicket: false, isLegal: true };
      const singleBall = { ...dotBall, ballInOver: 2, runs: 1 };
      const boundaryBall = { ...dotBall, ballInOver: 3, runs: 4 };
      const secondBoundary = { ...dotBall, ballInOver: 4, runs: 6 };
      const wicketBall = { ...dotBall, ballInOver: 5, runs: 0, isWicket: true, wicketType: 'BOWLED' };

      // Routine deliveries must never call Gemini
      assert.equal(shouldUseAiForBall(dotBall, match, { now: 1000 }), false);
      const dotRes = await generateCommentaryForBall(dotBall, match, { now: 1000, fetchImpl: mockFetch });
      const singleRes = await generateCommentaryForBall(singleBall, match, { now: 2000, fetchImpl: mockFetch });
      assert.equal(dotRes.source, 'fallback');
      assert.equal(singleRes.source, 'fallback');
      assert.equal(fetchCalls, 0);

      // Boundary triggers Gemini once, then cooldown suppresses immediate next boundary
      const b1 = await generateCommentaryForBall(boundaryBall, match, { now: 10_000, fetchImpl: mockFetch });
      const b2 = await generateCommentaryForBall(secondBoundary, match, { now: 13_000, fetchImpl: mockFetch });
      assert.equal(b1.source, 'gemini');
      assert.equal(b2.source, 'fallback');
      assert.equal(fetchCalls, 1);

      // Wickets always qualify even within boundary cooldown
      const w1 = await generateCommentaryForBall(wicketBall, match, { now: 14_000, fetchImpl: mockFetch });
      assert.equal(w1.source, 'gemini');
      assert.equal(fetchCalls, 2);
    } finally {
      env.geminiApiKey = originalKey;
      resetCommentaryCooldown();
      resetGeminiCooldown();
    }
  });

  it('enters cooldown on HTTP 429 and resumes after cooldown expires', async () => {
    const originalKey = env.geminiApiKey;
    env.geminiApiKey = 'test-gemini-key';
    resetGeminiCooldown();

    let calls = 0;
    try {
      const first = await callGemini({
        prompt: 'test',
        now: 10_000,
        cooldownMs: 30_000,
        fetchImpl: async () => {
          calls += 1;
          return { ok: false, status: 429 };
        },
      });
      assert.equal(first, null);
      assert.equal(calls, 1);
      assert.equal(isGeminiInCooldown(15_000), true);

      // During cooldown, fetchImpl must not be called
      const skipped = await callGemini({
        prompt: 'test',
        now: 20_000,
        cooldownMs: 30_000,
        fetchImpl: async () => {
          calls += 1;
          return { ok: true, status: 200, json: async () => ({}) };
        },
      });
      assert.equal(skipped, null);
      assert.equal(calls, 1);

      // After cooldown expires, Gemini is attempted again
      assert.equal(isGeminiInCooldown(41_000), false);
      const resumed = await callGemini({
        prompt: 'test',
        now: 41_000,
        cooldownMs: 30_000,
        fetchImpl: async () => {
          calls += 1;
          return {
            ok: true,
            status: 200,
            json: async () => ({
              candidates: [{ content: { parts: [{ text: 'Back online' }] } }],
            }),
          };
        },
      });
      assert.equal(resumed, 'Back online');
      assert.equal(calls, 2);
    } finally {
      env.geminiApiKey = originalKey;
      resetGeminiCooldown();
    }
  });

  it('enforces per-match and global AI request budgets and tracks non-secret metrics', async () => {
    const originalKey = env.geminiApiKey;
    env.geminiApiKey = 'test-gemini-key';
    resetGeminiCooldown();

    let calls = 0;
    const okFetch = async () => {
      calls += 1;
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: 'Budget OK' }] } }],
        }),
      };
    };

    try {
      const r1 = await callGemini({
        prompt: 'p1',
        matchId: 'm1',
        now: 100_000,
        matchBudgetPerMin: 1,
        globalBudgetPerMin: 2,
        fetchImpl: okFetch,
      });
      // Second call for same match m1 must be skipped by per-match budget
      const r2 = await callGemini({
        prompt: 'p2',
        matchId: 'm1',
        now: 101_000,
        matchBudgetPerMin: 1,
        globalBudgetPerMin: 2,
        fetchImpl: okFetch,
      });
      // Another match m2 can use remaining global budget
      const r3 = await callGemini({
        prompt: 'p3',
        matchId: 'm2',
        now: 102_000,
        matchBudgetPerMin: 1,
        globalBudgetPerMin: 2,
        fetchImpl: okFetch,
      });
      // Third match m3 is skipped by global budget (2/min reached)
      const r4 = await callGemini({
        prompt: 'p4',
        matchId: 'm3',
        now: 103_000,
        matchBudgetPerMin: 1,
        globalBudgetPerMin: 2,
        fetchImpl: okFetch,
      });

      assert.equal(r1, 'Budget OK');
      assert.equal(r2, null);
      assert.equal(r3, 'Budget OK');
      assert.equal(r4, null);
      assert.equal(calls, 2);

      const status = getGeminiStatus(103_500);
      assert.equal(status.metrics.attempted, 2);
      assert.equal(status.metrics.succeeded, 2);
      assert.equal(status.metrics.budgetSkipped, 2);
      assert.equal(status.metrics.fallback, 2);

      // Moderation still blocks abusive content via fallback even when Gemini is unavailable
      const mod = await moderateMessage('kill yourself', {
        fetchImpl: async () => ({ ok: false, status: 429 }),
      });
      assert.equal(mod.allowed, false);
      assert.equal(mod.source, 'fallback');
    } finally {
      env.geminiApiKey = originalKey;
      resetGeminiCooldown();
    }
  });

  it('answers grounded match questions and refuses unsupported questions', () => {
    const ctx = {
      battingTeam: 'India XI',
      bowlingTeam: 'Australia XI',
      innings: 1,
      totalRuns: 48,
      wickets: 2,
      overs: '5.0',
      extras: 2,
      runRate: 9.6,
      striker: 'V. Kohli',
      nonStriker: 'S. Yadav',
      bowler: 'A. Zampa',
      batters: [
        { name: 'V. Kohli', runs: 28, balls: 16, out: false },
        { name: 'R. Sharma', runs: 14, balls: 10, out: true },
      ],
      bowlers: [{ name: 'A. Zampa', wickets: 2, runsConceded: 18, overs: '2.0' }],
      lastOverNumber: 5,
      lastOverBalls: [{ runs: 4, extras: 0, isWicket: false }],
      recentBallsCount: 30,
    };

    const rr = buildDeterministicAnswer('What is the current run rate?', ctx);
    assert.equal(rr.category, 'Live Match Data');
    assert.ok(rr.answer.includes('9.60'));

    const wickets = buildDeterministicAnswer('How many wickets have fallen?', ctx);
    assert.equal(wickets.category, 'Live Match Data');
    assert.ok(wickets.answer.includes('2 wickets'));

    const best = buildDeterministicAnswer('Who is performing best?', ctx);
    assert.equal(best.category, 'Live Match Data');
    assert.ok(best.answer.includes('V. Kohli'));

    const noBall = buildDeterministicAnswer('What is a no-ball?', ctx);
    assert.equal(noBall.category, 'Cricket Knowledge');
    assert.ok(noBall.answer.toLowerCase().includes('free hit'));

    const analysis = buildDeterministicAnswer('Why is the batting team struggling?', ctx);
    assert.equal(analysis.category, 'Match Analysis');
    assert.ok(analysis.answer.includes('48/2'));

    const guardrail = buildDeterministicAnswer('What is the weather forecast tomorrow?', ctx);
    assert.equal(guardrail.category, 'Guardrail');
    assert.ok(guardrail.answer.includes('not available'));
  });

  it('enforces Ask the Match rate limit per user per match', () => {
    resetAskRateLimits();
    const t0 = 2_000_000;
    for (let i = 0; i < 5; i += 1) {
      checkAskRateLimit('u1', 'm1', { now: t0 + i * 500 });
    }
    assert.throws(
      () => checkAskRateLimit('u1', 'm1', { now: t0 + 3000 }),
      (err) => err.statusCode === 429
    );
    assert.doesNotThrow(() => checkAskRateLimit('u2', 'm1', { now: t0 + 3000 }));
  });

  it('builds a grounded 3-highlight innings summary', () => {
    const summary = buildDeterministicInningsSummary({
      match: {
        id: 'demo',
        teamA: 'India XI',
        teamB: 'Australia XI',
        currentInnings: 1,
        cycle: 1,
        totalRuns: 175,
        wickets: 6,
        legalBalls: 120,
        extras: 8,
      },
      balls: [
        { batter: 'V. Kohli', bowler: 'M. Starc', runs: 6, isWicket: false },
        { batter: 'V. Kohli', bowler: 'M. Starc', runs: 4, isWicket: false },
        { batter: 'R. Sharma', bowler: 'P. Cummins', runs: 0, isWicket: true },
      ],
    });

    assert.equal(summary.highlights.length, 3);
    assert.ok(summary.highlights[0].includes('175/6'));
    assert.ok(summary.highlights[1].includes('V. Kohli'));
    assert.ok(summary.highlights[2].includes('P. Cummins'));
  });
});
