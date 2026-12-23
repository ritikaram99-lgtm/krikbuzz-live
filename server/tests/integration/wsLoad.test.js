import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { WebSocket } from 'ws';
import app from '../../src/app.js';
import { prisma } from '../../src/config/prisma.js';
import { recordDelivery } from '../../src/services/matchService.js';
import { createMatchWebSocketServer } from '../../src/ws/wsServer.js';

const TEST_MATCH_ID = 'test-ws-load';
const CLIENT_COUNT = 50;

describe('WebSocket 50-client fanout latency (integration)', () => {
  let httpServer;
  let wsServer;
  let wsBaseUrl;

  before(async () => {
    await prisma.match.deleteMany({ where: { id: TEST_MATCH_ID } });
    await prisma.match.create({
      data: {
        id: TEST_MATCH_ID,
        name: '50-Client Load Test Match',
        status: 'LIVE',
      },
    });

    httpServer = http.createServer(app);
    wsServer = createMatchWebSocketServer(httpServer);
    await new Promise((resolve) => httpServer.listen(0, '127.0.0.1', resolve));
    const { port } = httpServer.address();
    wsBaseUrl = `ws://127.0.0.1:${port}/ws`;
  });

  after(async () => {
    await wsServer.close();
    await new Promise((resolve) => httpServer.close(resolve));
    await prisma.match.deleteMany({ where: { id: TEST_MATCH_ID } });
    await prisma.$disconnect();
  });

  it('delivers committed ball to 50 simultaneous WebSocket clients within 1 second', async () => {
    const clients = await Promise.all(
      Array.from({ length: CLIENT_COUNT }, () => {
        return new Promise((resolve, reject) => {
          const ws = new WebSocket(`${wsBaseUrl}?matchId=${TEST_MATCH_ID}&since=0`);
          const received = [];
          ws.on('message', (data) => received.push(JSON.parse(data.toString())));
          ws.once('open', () => resolve({ ws, received }));
          ws.once('error', reject);
        });
      })
    );

    // Allow replay-to-live handoff to settle for all 50 sockets
    await new Promise((resolve) => setTimeout(resolve, 100));

    const startTime = Date.now();
    const { ball } = await recordDelivery(TEST_MATCH_ID, {
      innings: 1,
      batter: 'V. Kohli',
      bowler: 'M. Starc',
      runs: 6,
      extras: 0,
      extraType: 'NONE',
      isWicket: false,
    });
    wsServer.broadcastBall(TEST_MATCH_ID, ball);

    // Wait until all 50 clients receive seq 1 (max 1000ms SLA)
    await new Promise((resolve, reject) => {
      const check = setInterval(() => {
        const allReceived = clients.every(
          (c) => c.received.length === 1 && c.received[0].seq === 1
        );
        if (allReceived) {
          clearInterval(check);
          resolve();
        } else if (Date.now() - startTime > 1000) {
          clearInterval(check);
          reject(new Error('Fanout to 50 clients exceeded 1000ms SLA'));
        }
      }, 10);
    });

    const elapsedMs = Date.now() - startTime;
    assert.ok(elapsedMs <= 1000, `Expected <= 1000ms, got ${elapsedMs}ms`);

    for (const c of clients) {
      assert.equal(c.received.length, 1);
      assert.equal(c.received[0].type, 'ball');
      assert.equal(c.received[0].seq, 1);
      c.ws.close();
    }
  });
});
