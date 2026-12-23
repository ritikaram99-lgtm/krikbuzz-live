const NON_LEGAL_EXTRA_TYPES = new Set(['WIDE', 'NO_BALL']);

/**
 * Format legal balls into standard cricket overs notation (e.g., 7 -> "1.1").
 */
export function formatOvers(legalBalls) {
  const safeBalls = Math.max(0, Number(legalBalls) || 0);
  const completedOvers = Math.floor(safeBalls / 6);
  const ballsInCurrentOver = safeBalls % 6;
  return `${completedOvers}.${ballsInCurrentOver}`;
}

/**
 * Calculate run rate = totalRuns / (legalBalls / 6), rounded to 2 decimals.
 * Returns 0 when no legal deliveries have been bowled.
 */
export function calculateRunRate(totalRuns, legalBalls) {
  if (!legalBalls || legalBalls <= 0) {
    return 0;
  }
  return Number((totalRuns / (legalBalls / 6)).toFixed(2));
}

/**
 * Determine whether a delivery is legal based on its extraType.
 * Wides and no-balls never count as legal deliveries.
 */
export function isLegalDelivery(extraType = 'NONE') {
  return !NON_LEGAL_EXTRA_TYPES.has(extraType);
}

/**
 * Apply a single delivery to the current scoreboard state.
 * Pure function used both during persistence and when reconstructing scoreboards.
 */
export function applyDeliveryToScore(currentState, delivery) {
  const extraType = delivery.extraType || 'NONE';
  const runs = Number(delivery.runs) || 0;
  const extras = Number(delivery.extras) || 0;
  const isWicket = Boolean(delivery.isWicket);
  const legal = isLegalDelivery(extraType);

  if (runs < 0 || extras < 0) {
    throw new Error('Runs and extras cannot be negative');
  }
  if (!legal && extras < 1) {
    throw new Error(`${extraType} delivery must include at least 1 extra run`);
  }

  const over = Math.floor(currentState.legalBalls / 6);
  const ballInOver = (currentState.legalBalls % 6) + 1;

  return {
    over,
    ballInOver,
    isLegal: legal,
    totalRuns: currentState.totalRuns + runs + extras,
    extras: currentState.extras + extras,
    wickets: currentState.wickets + (isWicket ? 1 : 0),
    legalBalls: currentState.legalBalls + (legal ? 1 : 0),
  };
}

/**
 * Reconstruct a full scoreboard from an ordered list of persisted Ball rows.
 */
export function reconstructScoreboard(balls = []) {
  let state = {
    totalRuns: 0,
    wickets: 0,
    legalBalls: 0,
    extras: 0,
    lastSequence: 0,
    innings: 1,
  };

  for (const ball of balls) {
    const next = applyDeliveryToScore(state, ball);
    state = {
      totalRuns: next.totalRuns,
      wickets: next.wickets,
      legalBalls: next.legalBalls,
      extras: next.extras,
      lastSequence: ball.sequenceNumber,
      innings: ball.innings,
    };
  }

  return {
    ...state,
    overs: formatOvers(state.legalBalls),
    runRate: calculateRunRate(state.totalRuns, state.legalBalls),
  };
}

/**
 * Format a Match database record into the public API scoreboard representation.
 */
export function formatMatchScoreboard(match) {
  return {
    id: match.id,
    name: match.name,
    teamA: match.teamA,
    teamB: match.teamB,
    status: match.status,
    totalOvers: match.totalOvers,
    scoreboard: {
      cycle: match.cycle ?? 1,
      innings: match.currentInnings,
      totalRuns: match.totalRuns,
      wickets: match.wickets,
      legalBalls: match.legalBalls,
      overs: formatOvers(match.legalBalls),
      extras: match.extras,
      runRate: calculateRunRate(match.totalRuns, match.legalBalls),
      lastSequence: match.lastSequence,
      striker: match.striker,
      nonStriker: match.nonStriker,
      bowler: match.bowler,
    },
    createdAt: match.createdAt,
    updatedAt: match.updatedAt,
  };
}
