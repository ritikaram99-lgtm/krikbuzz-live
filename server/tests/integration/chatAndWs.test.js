import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import request from 'supertest';
import { WebSocket } from 'ws';
import app from '../../src/app.js';
import { prisma } from '../../src/config/prisma.js';
import { hashPassword } from '../../src/utils/password.js';
import { signToken } from '../../src/utils/jwt.js';
import { setChatBroadcaster } from '../../src/services/chatService.js';
import { resetChatRateLimits } from '../../src/utils/rateLimiter.js';
import { createMatchWebSocketServer } from '../../src/ws/wsServer.js';

const TEST_MATCH_1 = 'test-chat-match-1';
const TEST_MATCH_2 = 'test-chat-match-2';
const TEST_EMAIL_DOMAIN = '@chat-test.local';

describe('Fan Chat, Moderation, Rate Limit & WS Broadcast (integration)', () => {
  let httpServer;
  let wsServer;
  let baseUrl;
  let wsBaseUrl;
  let fan1Token;
  let fan2Token;

  before(async () => {
    resetChatRateLimits();
    await prisma.match.deleteMany({ where: { id: { in: [TEST_MATCH_1, TEST_MATCH_2] } } });
    await prisma.user.deleteMany({ where: { email: { endsWith: TEST_EMAIL_DOMAIN } } });

    await prisma.match.createMany({
      data: [
        { id: TEST_MATCH_1, name: 'Chat Match 1', status: 'LIVE' },
        { id: TEST_MATCH_2, name: 'Chat Match 2', status: 'LIVE' },
      ],
    });

    const passwordHash = await hashPassword('Password123!');
    const fan1 = await prisma.user.create({
      data: { name: 'Chat Fan 1', email: `cfan1${TEST_EMAIL_DOMAIN}`, passwordHash, role: 'FAN' },
    });
    const fan2 = await prisma.user.create({
      data: { name: 'Chat Fan 2', email: `cfan2${TEST_EMAIL_DOMAIN}`, passwordHash, role: 'FAN' },
    });
    fan1Token = signToken(fan1);
    fan2Token = signToken(fan2);

    httpServer = http.createServer(app);
    wsServer = createMatchWebSocketServer(httpServer);
    setChatBroadcaster((matchId, message) => wsServer.broadcastChat(matchId, message));

    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const { port } = httpServer.address();
    baseUrl = `http://127.0.0.1:${port}`;
    wsBaseUrl = `ws://127.0.0.1:${port}/ws`;
  });

  after(async () => {
    setChatBroadcaster(() => {});
    resetChatRateLimits();
    await wsServer.close();
    await new Promise((resolve) => httpServer.close(resolve));
    await prisma.match.deleteMany({ where: { id: { in: [TEST_MATCH_1, TEST_MATCH_2] } } });
    await prisma.user.deleteMany({ where: { email: { endsWith: TEST_EMAIL_DOMAIN } } });
    await prisma.$disconnect();
  });

  it('rejects unauthenticated and empty chat requests, and blocks abusive messages with 422', async () => {
    const unauth = await request(baseUrl)
      .post(`/api/matches/${TEST_MATCH_1}/chat`)
      .send({ text: 'Hello!' });
    assert.equal(unauth.status, 401);

    const empty = await request(baseUrl)
      .post(`/api/matches/${TEST_MATCH_1}/chat`)
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ text: '   ' });
    assert.equal(empty.status, 400);

    const blocked = await request(baseUrl)
      .post(`/api/matches/${TEST_MATCH_1}/chat`)
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ text: 'I will hurt you!' });
    assert.equal(blocked.status, 422);

    const history = await request(baseUrl)
      .get(`/api/matches/${TEST_MATCH_1}/chat`)
      .set('Authorization', `Bearer ${fan1Token}`);
    assert.equal(history.status, 200);
    assert.equal(history.body.messages.length, 0);
  });

  it('persists chat, broadcasts distinct WS chat events without altering ball seq, and enforces rate limit', async () => {
    resetChatRateLimits();

    const ws = new WebSocket(`${wsBaseUrl}?matchId=${TEST_MATCH_1}&since=0`);
    const wsEvents = [];
    ws.on('message', (data) => wsEvents.push(JSON.parse(data.toString())));
    await new Promise((resolve) => ws.once('open', resolve));

    const postRes = await request(baseUrl)
      .post(`/api/matches/${TEST_MATCH_1}/chat`)
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ text: 'What a fantastic six!' });

    assert.equal(postRes.status, 201);
    assert.equal(postRes.body.message.userName, 'Chat Fan 1');
    assert.equal(postRes.body.message.email, undefined);

    await new Promise((resolve) => setTimeout(resolve, 100));
    ws.close();

    assert.equal(wsEvents.length, 1);
    assert.equal(wsEvents[0].type, 'chat');
    assert.equal(wsEvents[0].message.text, 'What a fantastic six!');

    const matchAfter = await prisma.match.findUnique({ where: { id: TEST_MATCH_1 } });
    assert.equal(matchAfter.lastSequence, 0);

    // Send 4 more messages (5 total in 10s), then 6th must return 429
    for (let i = 0; i < 4; i += 1) {
      const r = await request(baseUrl)
        .post(`/api/matches/${TEST_MATCH_1}/chat`)
        .set('Authorization', `Bearer ${fan1Token}`)
        .send({ text: `Cheer ${i}` });
      assert.equal(r.status, 201);
    }

    const rateLimited = await request(baseUrl)
      .post(`/api/matches/${TEST_MATCH_1}/chat`)
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ text: 'Too fast!' });
    assert.equal(rateLimited.status, 429);

    // Different user and different match remain independent
    const otherUser = await request(baseUrl)
      .post(`/api/matches/${TEST_MATCH_1}/chat`)
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ text: 'Fan 2 cheer!' });
    assert.equal(otherUser.status, 201);

    const otherMatch = await request(baseUrl)
      .post(`/api/matches/${TEST_MATCH_2}/chat`)
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ text: 'Match 2 cheer!' });
    assert.equal(otherMatch.status, 201);
  });
});
