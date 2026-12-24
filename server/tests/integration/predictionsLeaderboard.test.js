import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import app from '../../src/app.js';
import { prisma } from '../../src/config/prisma.js';
import { hashPassword } from '../../src/utils/password.js';
import { signToken } from '../../src/utils/jwt.js';
import { recordDelivery } from '../../src/services/matchService.js';
import { scoreOverPredictions } from '../../src/services/predictionService.js';

const TEST_MATCH_ID = 'test-pred-match';
const TEST_EMAIL_DOMAIN = '@pred-test.local';

describe('Over Predictions & Leaderboard (integration)', () => {
  let fan1;
  let fan1Token;
  let fan2;
  let fan2Token;
  let fan3;
  let fan3Token;
  let adminToken;

  before(async () => {
    await prisma.match.deleteMany({ where: { id: TEST_MATCH_ID } });
    await prisma.user.deleteMany({ where: { email: { endsWith: TEST_EMAIL_DOMAIN } } });

    await prisma.match.create({
      data: {
        id: TEST_MATCH_ID,
        name: 'Prediction Test Match',
        status: 'LIVE',
        totalOvers: 20,
        currentInnings: 1,
        striker: 'R. Sharma',
        nonStriker: 'V. Kohli',
        bowler: 'M. Starc',
      },
    });

    const passwordHash = await hashPassword('Password123!');
    fan1 = await prisma.user.create({
      data: { name: 'Alpha Fan', email: `fan1${TEST_EMAIL_DOMAIN}`, passwordHash, role: 'FAN' },
    });
    fan2 = await prisma.user.create({
      data: { name: 'Beta Fan', email: `fan2${TEST_EMAIL_DOMAIN}`, passwordHash, role: 'FAN' },
    });
    fan3 = await prisma.user.create({
      data: { name: 'Gamma Fan', email: `fan3${TEST_EMAIL_DOMAIN}`, passwordHash, role: 'FAN' },
    });
    const admin = await prisma.user.create({
      data: { name: 'Admin User', email: `admin${TEST_EMAIL_DOMAIN}`, passwordHash, role: 'ADMIN' },
    });

    fan1Token = signToken(fan1);
    fan2Token = signToken(fan2);
    fan3Token = signToken(fan3);
    adminToken = signToken(admin);
  });

  after(async () => {
    await prisma.match.deleteMany({ where: { id: TEST_MATCH_ID } });
    await prisma.user.deleteMany({ where: { email: { endsWith: TEST_EMAIL_DOMAIN } } });
    await prisma.$disconnect();
  });

  it('rejects unauthenticated and ADMIN prediction submissions, and validates inputs', async () => {
    const unauth = await request(app)
      .post(`/api/matches/${TEST_MATCH_ID}/predictions`)
      .send({ innings: 1, over: 0, bucket: '6-10' });
    assert.equal(unauth.status, 401);

    const adminRes = await request(app)
      .post(`/api/matches/${TEST_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ innings: 1, over: 0, bucket: '6-10' });
    assert.equal(adminRes.status, 403);

    const badBucket = await request(app)
      .post(`/api/matches/${TEST_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 0, bucket: '20+' });
    assert.equal(badBucket.status, 400);

    const badOver = await request(app)
      .post(`/api/matches/${TEST_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 25, bucket: '6-10' });
    assert.equal(badOver.status, 400);
  });

  it('handles concurrent duplicate predictions atomically and keeps different overs independent', async () => {
    // Empty leaderboard works cleanly before any scored predictions
    const emptyBoard = await request(app).get('/api/leaderboard');
    assert.equal(emptyBoard.status, 200);
    assert.ok(Array.isArray(emptyBoard.body.entries));

    const [r1, r2] = await Promise.all([
      request(app)
        .post(`/api/matches/${TEST_MATCH_ID}/predictions`)
        .set('Authorization', `Bearer ${fan1Token}`)
        .send({ innings: 1, over: 0, bucket: '0-5' }),
      request(app)
        .post(`/api/matches/${TEST_MATCH_ID}/predictions`)
        .set('Authorization', `Bearer ${fan1Token}`)
        .send({ innings: 1, over: 0, bucket: '0-5' }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [201, 409]);

    // Different over for same user succeeds
    const over1Res = await request(app)
      .post(`/api/matches/${TEST_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 1, bucket: '11+' });
    assert.equal(over1Res.status, 201);

    // Other fans predict over 0 with adjacent ('6-10') and non-adjacent ('11+') buckets
    const f2Res = await request(app)
      .post(`/api/matches/${TEST_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ innings: 1, over: 0, bucket: '6-10' });
    assert.equal(f2Res.status, 201);

    const f3Res = await request(app)
      .post(`/api/matches/${TEST_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fan3Token}`)
      .send({ innings: 1, over: 0, bucket: '11+' });
    assert.equal(f3Res.status, 201);
  });

  it('rejects predictions once an over starts (even on WIDE) and scores exactly once on completion', async () => {
    // Bowl a WIDE on over 0, ball 1 (illegal delivery, 1 extra)
    await recordDelivery(TEST_MATCH_ID, {
      innings: 1,
      batter: 'R. Sharma',
      bowler: 'M. Starc',
      runs: 0,
      extras: 1,
      extraType: 'WIDE',
      isWicket: false,
    });

    // Late prediction for over 0 must be rejected even though legalBalls === 0
    const lateRes = await request(app)
      .post(`/api/matches/${TEST_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ innings: 1, over: 0, bucket: '6-10' });
    assert.equal(lateRes.status, 409);

    // Bowl 5 legal dot balls
    for (let i = 0; i < 5; i += 1) {
      await recordDelivery(TEST_MATCH_ID, {
        innings: 1,
        batter: 'R. Sharma',
        bowler: 'M. Starc',
        runs: 0,
        extras: 0,
        extraType: 'NONE',
        isWicket: false,
      });
    }

    // Over 0 is still incomplete (5 legal balls) -> predictions must still be PENDING with 0 points
    const midPreds = await request(app)
      .get(`/api/matches/${TEST_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fan1Token}`);
    assert.equal(midPreds.status, 200);
    assert.equal(midPreds.body.predictions[0].status, 'PENDING');
    assert.equal(midPreds.body.predictions[0].pointsAwarded, 0);

    // Bowl 6th legal delivery (2 runs -> total 3 runs in over 0 -> bucket '0-5')
    await recordDelivery(TEST_MATCH_ID, {
      innings: 1,
      batter: 'R. Sharma',
      bowler: 'M. Starc',
      runs: 2,
      extras: 0,
      extraType: 'NONE',
      isWicket: false,
    });

    // Attempt repeated scoring -> must be idempotent (0 newly scored)
    const repeatScore = await prisma.$transaction((tx) =>
      scoreOverPredictions(tx, { matchId: TEST_MATCH_ID, innings: 1, over: 0 })
    );
    assert.equal(repeatScore.scoredCount, 0);

    // Verify exact (10), adjacent (3), and non-adjacent (0) points
    const [p1, p2, p3] = await Promise.all([
      prisma.prediction.findFirst({ where: { matchId: TEST_MATCH_ID, userId: fan1.id, over: 0 } }),
      prisma.prediction.findFirst({ where: { matchId: TEST_MATCH_ID, userId: fan2.id, over: 0 } }),
      prisma.prediction.findFirst({ where: { matchId: TEST_MATCH_ID, userId: fan3.id, over: 0 } }),
    ]);

    assert.equal(p1.status, 'SCORED');
    assert.equal(p1.actualRuns, 3);
    assert.equal(p1.actualBucket, '0-5');
    assert.equal(p1.pointsAwarded, 10);

    assert.equal(p2.pointsAwarded, 3); // '6-10' adjacent to '0-5'
    assert.equal(p3.pointsAwarded, 0); // '11+' non-adjacent to '0-5'
  });

  it('aggregates leaderboard deterministically without private fields and supports pagination', async () => {
    const boardRes = await request(app).get('/api/leaderboard?limit=10&offset=0');
    assert.equal(boardRes.status, 200);

    const testIds = new Set([fan1.id, fan2.id, fan3.id]);
    const testEntries = boardRes.body.entries.filter((e) => testIds.has(e.userId));
    assert.equal(testEntries.length, 3);
    assert.deepEqual(
      testEntries.map((e) => e.totalPoints),
      [10, 3, 0]
    );
    assert.equal(testEntries[0].correctPredictions, 1);
    assert.equal(testEntries[0].email, undefined);
    assert.equal(testEntries[0].passwordHash, undefined);

    const pagedRes = await request(app).get('/api/leaderboard?limit=1&offset=1');
    assert.equal(pagedRes.status, 200);
    assert.equal(pagedRes.body.entries.length, 1);
    assert.equal(pagedRes.body.entries[0].rank, 2);
    assert.equal(pagedRes.body.pagination.hasMore, true);
  });

  it('allows predicting Over 4 in a fresh cycle even when cycle 1 has Over 4 deliveries, and preserves cycle 1 scores', async () => {
    // Seed a historical Cycle 1 Over 4 (over: 3) ball and transition match into Cycle 2, Innings 1, 2.0 overs
    await prisma.ball.create({
      data: {
        matchId: TEST_MATCH_ID,
        cycle: 1,
        innings: 1,
        sequenceNumber: 900,
        over: 3,
        ballInOver: 1,
        batter: 'R. Sharma',
        bowler: 'M. Starc',
        runs: 4,
        extras: 0,
        extraType: 'NONE',
        isWicket: false,
        isLegal: true,
      },
    });

    await prisma.match.update({
      where: { id: TEST_MATCH_ID },
      data: {
        cycle: 2,
        currentInnings: 1,
        legalBalls: 12,
        totalRuns: 22,
        wickets: 0,
        lastSequence: 900,
      },
    });

    // Fresh Cycle 2 can predict Over 4 (over: 3) despite Cycle 1 having an Over 4 ball
    const cycle2Pred = await request(app)
      .post(`/api/matches/${TEST_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 3, bucket: '6-10' });
    assert.equal(cycle2Pred.status, 201);
    assert.equal(cycle2Pred.body.prediction.cycle, 2);

    // Duplicate prediction within Cycle 2 is rejected
    const dupCycle2 = await request(app)
      .post(`/api/matches/${TEST_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fan1Token}`)
      .send({ innings: 1, over: 3, bucket: '11+' });
    assert.equal(dupCycle2.status, 409);

    // Cycle 1 prediction and score remain preserved
    const myPreds = await request(app)
      .get(`/api/matches/${TEST_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fan1Token}`);
    assert.equal(myPreds.status, 200);
    const cycle1Over0 = myPreds.body.predictions.find((p) => p.cycle === 1 && p.over === 0);
    assert.ok(cycle1Over0);
    assert.equal(cycle1Over0.status, 'SCORED');
    assert.equal(cycle1Over0.pointsAwarded, 10);

    // Record a Cycle 2 Over 4 (over: 3) delivery -> locks Over 4 for other fans in Cycle 2
    await prisma.ball.create({
      data: {
        matchId: TEST_MATCH_ID,
        cycle: 2,
        innings: 1,
        sequenceNumber: 901,
        over: 3,
        ballInOver: 1,
        batter: 'R. Sharma',
        bowler: 'M. Starc',
        runs: 1,
        extras: 0,
        extraType: 'NONE',
        isWicket: false,
        isLegal: true,
      },
    });

    const lockedCycle2 = await request(app)
      .post(`/api/matches/${TEST_MATCH_ID}/predictions`)
      .set('Authorization', `Bearer ${fan2Token}`)
      .send({ innings: 1, over: 3, bucket: '6-10' });
    assert.equal(lockedCycle2.status, 409);
  });

  it('serves match-scoped leaderboard at GET /api/matches/:id/leaderboard and 404 for unknown match', async () => {
    const matchBoard = await request(app).get(
      `/api/matches/${TEST_MATCH_ID}/leaderboard?limit=10&offset=0`
    );
    assert.equal(matchBoard.status, 200);
    assert.ok(Array.isArray(matchBoard.body.entries));
    assert.equal(matchBoard.body.entries.length, 3);
    assert.deepEqual(
      matchBoard.body.entries.map((e) => e.totalPoints),
      [10, 3, 0]
    );
    assert.equal(matchBoard.body.entries[0].email, undefined);
    assert.equal(matchBoard.body.entries[0].passwordHash, undefined);

    const missingMatch = await request(app).get(
      '/api/matches/non-existent-match-id/leaderboard'
    );
    assert.equal(missingMatch.status, 404);
  });
});
