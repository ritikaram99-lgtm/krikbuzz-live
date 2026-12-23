import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { env } from '../../src/config/env.js';
import {
  buildDeterministicCommentary,
  generateCommentaryForBall,
} from '../../src/services/commentaryService.js';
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
    try {
      const aiRes = await generateCommentaryForBall(ball, match, {
        fetchImpl: async () => ({
          ok: true,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: 'Kohli drives Starc through cover for four!' }] } }],
          }),
        }),
      });
      assert.equal(aiRes.source, 'gemini');
      assert.ok(aiRes.text.includes('Kohli'));

      const timeoutFallback = await generateCommentaryForBall(ball, match, {
        fetchImpl: async () => {
          throw new Error('Request aborted');
        },
      });
      assert.equal(timeoutFallback.source, 'fallback');
      assert.ok(timeoutFallback.text.includes('FOUR!'));
    } finally {
      env.geminiApiKey = originalKey;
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

    assert.ok(buildDeterministicAnswer('What is the current run rate?', ctx).includes('9.60'));
    assert.ok(buildDeterministicAnswer('How many wickets have fallen?', ctx).includes('2 wickets'));
    assert.ok(buildDeterministicAnswer('Who is performing best?', ctx).includes('V. Kohli'));
    assert.ok(
      buildDeterministicAnswer('What is the weather forecast tomorrow?', ctx).includes(
        'not available'
      )
    );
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
