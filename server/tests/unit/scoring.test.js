import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  applyDeliveryToScore,
  calculateRunRate,
  formatOvers,
  reconstructScoreboard,
} from '../../src/services/scoringService.js';
import { buildNextDelivery } from '../../src/services/simulatorService.js';

describe('Cricket scoring engine (unit)', () => {
  it('formats overs strictly from legal balls, not raw sequence numbers', () => {
    assert.equal(formatOvers(0), '0.0');
    assert.equal(formatOvers(1), '0.1');
    assert.equal(formatOvers(5), '0.5');
    assert.equal(formatOvers(6), '1.0');
    assert.equal(formatOvers(7), '1.1');
    assert.equal(formatOvers(120), '20.0');
  });

  it('does not consume legal balls on WIDE or NO_BALL', () => {
    const initial = { totalRuns: 10, wickets: 0, legalBalls: 5, extras: 0 };

    const afterWide = applyDeliveryToScore(initial, {
      runs: 0,
      extras: 1,
      extraType: 'WIDE',
      isWicket: false,
    });
    assert.equal(afterWide.isLegal, false);
    assert.equal(afterWide.legalBalls, 5);
    assert.equal(afterWide.totalRuns, 11);
    assert.equal(afterWide.extras, 1);

    const afterNoBall = applyDeliveryToScore(afterWide, {
      runs: 4,
      extras: 1,
      extraType: 'NO_BALL',
      isWicket: false,
    });
    assert.equal(afterNoBall.isLegal, false);
    assert.equal(afterNoBall.legalBalls, 5);
    assert.equal(afterNoBall.totalRuns, 16);
    assert.equal(afterNoBall.extras, 2);
  });

  it('handles dot balls and legal wicket deliveries accurately', () => {
    const initial = { totalRuns: 16, wickets: 0, legalBalls: 5, extras: 2 };

    const afterDot = applyDeliveryToScore(initial, {
      runs: 0,
      extras: 0,
      extraType: 'NONE',
      isWicket: false,
    });
    assert.equal(afterDot.isLegal, true);
    assert.equal(afterDot.legalBalls, 6);
    assert.equal(afterDot.totalRuns, 16);

    const afterWicket = applyDeliveryToScore(afterDot, {
      runs: 0,
      extras: 0,
      extraType: 'NONE',
      isWicket: true,
    });
    assert.equal(afterWicket.isLegal, true);
    assert.equal(afterWicket.legalBalls, 7);
    assert.equal(afterWicket.wickets, 1);
  });

  it('calculates run rate and reconstructs scoreboard from ball history', () => {
    assert.equal(calculateRunRate(0, 0), 0);
    assert.equal(calculateRunRate(36, 24), 9);
    assert.equal(calculateRunRate(45, 31), 8.71);

    const balls = [
      { sequenceNumber: 1, innings: 1, runs: 4, extras: 0, extraType: 'NONE', isWicket: false },
      { sequenceNumber: 2, innings: 1, runs: 0, extras: 1, extraType: 'WIDE', isWicket: false },
      { sequenceNumber: 3, innings: 1, runs: 0, extras: 0, extraType: 'NONE', isWicket: true },
      { sequenceNumber: 4, innings: 1, runs: 6, extras: 0, extraType: 'NONE', isWicket: false },
    ];

    const board = reconstructScoreboard(balls);
    assert.deepEqual(board, {
      totalRuns: 11,
      wickets: 1,
      legalBalls: 3,
      extras: 1,
      lastSequence: 4,
      innings: 1,
      overs: '0.3',
      runRate: 22,
    });
  });

  it('increments match cycle when simulator loops from innings 2 back to innings 1', () => {
    const endOfInnings1 = buildNextDelivery({
      cycle: 1,
      currentInnings: 1,
      wickets: 10,
      legalBalls: 40,
      totalOvers: 20,
      lastSequence: 45,
    });
    assert.equal(endOfInnings1.nextPlayers.currentInnings, 2);
    assert.equal(endOfInnings1.nextPlayers.cycle, 1);

    const endOfInnings2 = buildNextDelivery({
      cycle: 1,
      currentInnings: 2,
      wickets: 3,
      legalBalls: 120,
      totalOvers: 20,
      lastSequence: 170,
    });
    assert.equal(endOfInnings2.nextPlayers.currentInnings, 1);
    assert.equal(endOfInnings2.nextPlayers.cycle, 2);
    assert.equal(endOfInnings2.nextPlayers.startNewInnings, true);
  });
});
