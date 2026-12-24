import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import request from 'supertest';
import { WebSocket } from 'ws';
import app from '../../src/app.js';
import { prisma } from '../../src/config/prisma.js';
import { DEMO_MATCH_ID, ensureDemoMatch } from '../../src/services/matchService.js';
import {
  setBallCommittedHandler,
  simulateSingleDelivery,
  startSimulator,
  stopAllSimulators,
} from '../../src/services/simulatorService.js';
import { hashPassword } from '../../src/utils/password.js';
import { signToken } from '../../src/utils/jwt.js';
import { createMatchWebSocketServer } from '../../src/ws/wsServer.js';

const TEST_MATCH_ID = 'test-sim-match';

function connectWs(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const messages = [];

    ws.on('message', (data) => {
      messages.push(JSON.parse(data.toString()));
    });

    ws.once('open', () => resolve({ ws, messages }));
    ws.once('error', reject);
  });
}

function waitForCondition(predicate, timeoutMs = 3000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (predicate()) {
        clearInterval(timer);
        resolve();
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error('Timed out waiting for condition'));
      }
    }, 20);
  });
}

describe('Matches REST API, Simulator & WebSocket Replay (integration)', () => {
  let httpServer;
  let wsServer;
  let baseUrl;
  let wsBaseUrl;

  before(async () => {
    await prisma.match.deleteMany({ where: { id: TEST_MATCH_ID } });
    await prisma.match.create({
      data: {
        id: TEST_MATCH_ID,
        name: 'Test Match',
        teamA: 'Team A',
        teamB: 'Team B',
        status: 'LIVE',
        totalOvers: 20,
        currentInnings: 1,
        striker: 'R. Sharma',
        nonStriker: 'V. Kohli',
        bowler: 'M. Starc',
      },
    });

    httpServer = http.createServer(app);
    wsServer = createMatchWebSocketServer(httpServer);

    await new Promise((resolve) => {
      httpServer.listen(0, '127.0.0.1', resolve);
    });

    const { port } = httpServer.address();
    baseUrl = `http://127.0.0.1:${port}`;
    wsBaseUrl = `ws://127.0.0.1:${port}/ws`;
  });

  after(async () => {
    stopAllSimulators();
    await wsServer.close();
    await new Promise((resolve) => httpServer.close(resolve));
    await prisma.match.deleteMany({ where: { id: TEST_MATCH_ID } });
    await prisma.$disconnect();
  });

  it('initializes demo match idempotently without resetting existing progress', async () => {
    const first = await ensureDemoMatch();
    const second = await ensureDemoMatch();

    assert.equal(first.id, DEMO_MATCH_ID);
    assert.equal(second.id, DEMO_MATCH_ID);
    assert.equal(first.status, 'LIVE');
    assert.equal(second.lastSequence, first.lastSequence);
  });

  it('persists simulated deliveries with strictly increasing sequences and avoids duplicate simulators', async () => {
    const handle1 = await startSimulator({
      matchId: TEST_MATCH_ID,
      intervalMs: 60000,
      onBallCommitted: (ball) => wsServer.broadcastBall(ball.matchId, ball),
    });
    const handle2 = await startSimulator({
      matchId: TEST_MATCH_ID,
      intervalMs: 60000,
    });

    assert.equal(handle1, handle2);
    handle1.stop();

    for (let i = 0; i < 5; i += 1) {
      await simulateSingleDelivery(TEST_MATCH_ID, (ball) => {
        wsServer.broadcastBall(ball.matchId, ball);
      });
    }

    const ballsRes = await request(baseUrl).get(`/api/matches/${TEST_MATCH_ID}/balls?since=0`);
    assert.equal(ballsRes.status, 200);
    assert.equal(ballsRes.body.balls.length, 5);
    assert.deepEqual(
      ballsRes.body.balls.map((b) => b.sequenceNumber),
      [1, 2, 3, 4, 5]
    );
  });

  it('serves REST match list, match details, and since-filtered balls with validation', async () => {
    const listRes = await request(baseUrl).get('/api/matches');
    assert.equal(listRes.status, 200);
    assert.ok(listRes.body.matches.some((m) => m.id === TEST_MATCH_ID));

    const detailRes = await request(baseUrl).get(`/api/matches/${TEST_MATCH_ID}`);
    assert.equal(detailRes.status, 200);
    assert.equal(detailRes.body.match.scoreboard.lastSequence, 5);

    const sinceRes = await request(baseUrl).get(`/api/matches/${TEST_MATCH_ID}/balls?since=3`);
    assert.equal(sinceRes.status, 200);
    assert.deepEqual(
      sinceRes.body.balls.map((b) => b.sequenceNumber),
      [4, 5]
    );

    const missingRes = await request(baseUrl).get('/api/matches/non-existent-match');
    assert.equal(missingRes.status, 404);

    const badSinceRes = await request(baseUrl).get(`/api/matches/${TEST_MATCH_ID}/balls?since=-1`);
    assert.equal(badSinceRes.status, 400);
  });

  it('replays balls from since and seamlessly transitions to live broadcasts without gaps or duplicates', async () => {
    const { ws, messages } = await connectWs(`${wsBaseUrl}?matchId=${TEST_MATCH_ID}&since=2`);

    // Immediately fire concurrent deliveries while replay is in flight
    await simulateSingleDelivery(TEST_MATCH_ID, (ball) => {
      wsServer.broadcastBall(ball.matchId, ball);
    });
    await simulateSingleDelivery(TEST_MATCH_ID, (ball) => {
      wsServer.broadcastBall(ball.matchId, ball);
    });

    await waitForCondition(() => messages.length >= 5);

    // Send one more live ball after replay has completed
    await simulateSingleDelivery(TEST_MATCH_ID, (ball) => {
      wsServer.broadcastBall(ball.matchId, ball);
    });

    await waitForCondition(() => messages.length >= 6);
    ws.close();

    assert.equal(messages[0].type, 'ball');
    assert.ok(messages[0].ball);
    assert.deepEqual(
      messages.map((m) => m.seq),
      [3, 4, 5, 6, 7, 8]
    );
  });

  it('rejects WebSocket connections with invalid matchId or malformed since', async () => {
    const closeCode = await new Promise((resolve) => {
      const ws = new WebSocket(`${wsBaseUrl}?matchId=does-not-exist&since=0`);
      ws.on('close', (code) => resolve(code));
    });
    assert.equal(closeCode, 1008);

    const badSinceCode = await new Promise((resolve) => {
      const ws = new WebSocket(`${wsBaseUrl}?matchId=${TEST_MATCH_ID}&since=abc`);
      ws.on('close', (code) => resolve(code));
    });
    assert.equal(badSinceCode, 1008);
  });

  it('POST /api/matches/:id/simulate enforces ADMIN auth, persists 1 delivery, and broadcasts to WS', async () => {
    const emailDomain = '@sim-endpoint-test.local';
    await prisma.user.deleteMany({ where: { email: { endsWith: emailDomain } } });

    const [fanUser, adminUser] = await Promise.all([
      prisma.user.create({
        data: {
          name: 'Sim Fan',
          email: `fan${emailDomain}`,
          passwordHash: await hashPassword('Password123!'),
          role: 'FAN',
        },
      }),
      prisma.user.create({
        data: {
          name: 'Sim Admin',
          email: `admin${emailDomain}`,
          passwordHash: await hashPassword('Password123!'),
          role: 'ADMIN',
        },
      }),
    ]);

    const fanToken = signToken(fanUser);
    const adminToken = signToken(adminUser);

    try {
      const unauthRes = await request(baseUrl).post(`/api/matches/${TEST_MATCH_ID}/simulate`);
      assert.equal(unauthRes.status, 401);

      const fanRes = await request(baseUrl)
        .post(`/api/matches/${TEST_MATCH_ID}/simulate`)
        .set('Authorization', `Bearer ${fanToken}`);
      assert.equal(fanRes.status, 403);

      const missingRes = await request(baseUrl)
        .post('/api/matches/unknown-match-xyz/simulate')
        .set('Authorization', `Bearer ${adminToken}`);
      assert.equal(missingRes.status, 404);

      setBallCommittedHandler((ball) => {
        wsServer.broadcastBall(ball.matchId, ball);
      });

      const beforeMatch = await prisma.match.findUnique({ where: { id: TEST_MATCH_ID } });
      const { ws, messages } = await connectWs(
        `${wsBaseUrl}?matchId=${TEST_MATCH_ID}&since=${beforeMatch.lastSequence}`
      );

      const adminRes = await request(baseUrl)
        .post(`/api/matches/${TEST_MATCH_ID}/simulate`)
        .set('Authorization', `Bearer ${adminToken}`);
      assert.equal(adminRes.status, 201);
      assert.equal(adminRes.body.ball.sequenceNumber, beforeMatch.lastSequence + 1);
      assert.equal(adminRes.body.match.scoreboard.lastSequence, beforeMatch.lastSequence + 1);

      await waitForCondition(() => messages.length >= 1);
      ws.close();

      assert.equal(messages.length, 1);
      assert.equal(messages[0].type, 'ball');
      assert.equal(messages[0].seq, beforeMatch.lastSequence + 1);
    } finally {
      setBallCommittedHandler(() => {});
      await prisma.user.deleteMany({ where: { email: { endsWith: emailDomain } } });
    }
  });
});
