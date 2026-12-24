import { prisma } from '../config/prisma.js';
import { DEMO_MATCH_ID, ensureDemoMatch, recordDelivery } from './matchService.js';
import { isLegalDelivery } from './scoringService.js';

const BATTING_LINEUP = [
  'R. Sharma',
  'S. Gill',
  'V. Kohli',
  'S. Yadav',
  'K. Rahul',
  'H. Pandya',
  'R. Jadeja',
  'A. Patel',
  'K. Yadav',
  'J. Bumrah',
  'M. Siraj',
];

const BOWLING_ATTACK = [
  'M. Starc',
  'P. Cummins',
  'J. Hazlewood',
  'A. Zampa',
  'G. Maxwell',
];

// Deterministic sequence of realistic T20 ball outcomes
const OUTCOME_PATTERN = [
  { runs: 1, extras: 0, extraType: 'NONE', isWicket: false },
  { runs: 0, extras: 0, extraType: 'NONE', isWicket: false },
  { runs: 4, extras: 0, extraType: 'NONE', isWicket: false },
  { runs: 1, extras: 0, extraType: 'NONE', isWicket: false },
  { runs: 0, extras: 1, extraType: 'WIDE', isWicket: false },
  { runs: 2, extras: 0, extraType: 'NONE', isWicket: false },
  { runs: 6, extras: 0, extraType: 'NONE', isWicket: false },
  { runs: 0, extras: 0, extraType: 'NONE', isWicket: false },
  { runs: 1, extras: 0, extraType: 'NONE', isWicket: false },
  { runs: 0, extras: 0, extraType: 'NONE', isWicket: true, wicketType: 'CAUGHT' },
  { runs: 0, extras: 1, extraType: 'LEG_BYE', isWicket: false },
  { runs: 4, extras: 0, extraType: 'NONE', isWicket: false },
  { runs: 0, extras: 0, extraType: 'NONE', isWicket: false },
  { runs: 1, extras: 1, extraType: 'NO_BALL', isWicket: false },
  { runs: 2, extras: 0, extraType: 'NONE', isWicket: false },
  { runs: 0, extras: 0, extraType: 'NONE', isWicket: false },
  { runs: 6, extras: 0, extraType: 'NONE', isWicket: false },
  { runs: 1, extras: 0, extraType: 'NONE', isWicket: false },
  { runs: 0, extras: 0, extraType: 'NONE', isWicket: true, wicketType: 'BOWLED' },
  { runs: 4, extras: 0, extraType: 'NONE', isWicket: false },
  { runs: 1, extras: 0, extraType: 'NONE', isWicket: false },
  { runs: 0, extras: 1, extraType: 'BYE', isWicket: false },
  { runs: 0, extras: 0, extraType: 'NONE', isWicket: false },
];

const activeSimulators = new Map();
let ballCommittedHandler = () => {};

/**
 * Register a callback invoked whenever a simulated delivery commits
 * (used by both the background simulator and POST /api/matches/:id/simulate).
 */
export function setBallCommittedHandler(fn) {
  ballCommittedHandler = typeof fn === 'function' ? fn : () => {};
}

/**
 * Deterministic delivery generator based on the next sequence number.
 */
export function buildNextDelivery(match) {
  const inningsEnded =
    match.wickets >= 10 || match.legalBalls >= match.totalOvers * 6;

  const startNewInnings = inningsEnded;
  const targetInnings = startNewInnings
    ? match.currentInnings === 1
      ? 2
      : 1
    : match.currentInnings;
  const targetCycle =
    startNewInnings && match.currentInnings === 2
      ? (match.cycle || 1) + 1
      : match.cycle || 1;

  const nextSeq = match.lastSequence + 1;
  const outcome = OUTCOME_PATTERN[(nextSeq - 1) % OUTCOME_PATTERN.length];

  const effectiveWickets = startNewInnings ? 0 : match.wickets;
  const effectiveLegalBalls = startNewInnings ? 0 : match.legalBalls;

  let striker = startNewInnings
    ? BATTING_LINEUP[0]
    : match.striker || BATTING_LINEUP[0];
  let nonStriker = startNewInnings
    ? BATTING_LINEUP[1]
    : match.nonStriker || BATTING_LINEUP[1];
  let bowler = startNewInnings
    ? BOWLING_ATTACK[0]
    : match.bowler || BOWLING_ATTACK[0];

  const delivery = {
    innings: targetInnings,
    batter: striker,
    bowler,
    runs: outcome.runs,
    extras: outcome.extras,
    extraType: outcome.extraType,
    isWicket: outcome.isWicket,
    wicketType: outcome.isWicket ? outcome.wicketType : null,
    dismissedPlayer: outcome.isWicket ? striker : null,
  };

  // Determine next striker, nonStriker, and bowler after this delivery
  if (outcome.isWicket) {
    const nextBatterIndex = Math.min(
      effectiveWickets + 2,
      BATTING_LINEUP.length - 1
    );
    striker = BATTING_LINEUP[nextBatterIndex];
  } else if (outcome.runs % 2 === 1) {
    [striker, nonStriker] = [nonStriker, striker];
  }

  const legal = isLegalDelivery(outcome.extraType);
  const nextLegalBalls = effectiveLegalBalls + (legal ? 1 : 0);

  if (legal && nextLegalBalls % 6 === 0) {
    [striker, nonStriker] = [nonStriker, striker];
    const overIndex = Math.floor(nextLegalBalls / 6);
    bowler = BOWLING_ATTACK[overIndex % BOWLING_ATTACK.length];
  }

  return {
    delivery,
    nextPlayers: {
      startNewInnings,
      cycle: targetCycle,
      currentInnings: targetInnings,
      striker,
      nonStriker,
      bowler,
    },
  };
}

/**
 * Execute a single simulation step: persist to PostgreSQL first, then invoke onBallCommitted.
 */
export async function simulateSingleDelivery(matchId, onBallCommitted = ballCommittedHandler) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
  });

  if (!match || match.status !== 'LIVE') {
    return null;
  }

  const { delivery, nextPlayers } = buildNextDelivery(match);
  const committed = await recordDelivery(matchId, delivery, nextPlayers);

  if (typeof onBallCommitted === 'function') {
    onBallCommitted(committed.ball, committed.match);
  }

  return committed;
}

/**
 * Start the background simulator for a match (defaulting to 'demo').
 * Guards against multiple concurrent simulators for the same matchId.
 */
export async function startSimulator({
  matchId = DEMO_MATCH_ID,
  intervalMs = 3000,
  onBallCommitted = ballCommittedHandler,
} = {}) {
  if (activeSimulators.has(matchId)) {
    return activeSimulators.get(matchId);
  }

  const match =
    matchId === DEMO_MATCH_ID
      ? await ensureDemoMatch()
      : await prisma.match.findUnique({ where: { id: matchId } });

  if (!match || match.status !== 'LIVE') {
    return null;
  }

  let isTickRunning = false;

  const timer = setInterval(async () => {
    if (isTickRunning) {
      return;
    }
    isTickRunning = true;
    try {
      await simulateSingleDelivery(matchId, onBallCommitted);
    } catch (err) {
      console.error(`[Simulator:${matchId}] Failed to generate delivery:`, err.message);
    } finally {
      isTickRunning = false;
    }
  }, intervalMs);

  // Avoid keeping the event loop alive solely for the simulator if process exits
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  const handle = {
    matchId,
    stop() {
      clearInterval(timer);
      activeSimulators.delete(matchId);
    },
  };

  activeSimulators.set(matchId, handle);
  return handle;
}

/**
 * Stop all running simulators (used during graceful server shutdown).
 */
export function stopAllSimulators() {
  for (const handle of activeSimulators.values()) {
    handle.stop();
  }
}
