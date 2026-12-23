import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { applyDeliveryToScore, formatMatchScoreboard } from './scoringService.js';
import { scoreOverPredictions } from './predictionService.js';

export const DEMO_MATCH_ID = 'demo';

const DEFAULT_DEMO_MATCH = {
  id: DEMO_MATCH_ID,
  name: 'India XI vs Australia XI (Demo T20)',
  teamA: 'India XI',
  teamB: 'Australia XI',
  status: 'LIVE',
  totalOvers: 20,
  currentInnings: 1,
  striker: 'R. Sharma',
  nonStriker: 'V. Kohli',
  bowler: 'M. Starc',
};

/**
 * Idempotently ensure the persistent 'demo' match exists in PostgreSQL.
 * Does not overwrite existing match progress on restart.
 */
export async function ensureDemoMatch() {
  return prisma.match.upsert({
    where: { id: DEMO_MATCH_ID },
    update: {},
    create: DEFAULT_DEMO_MATCH,
  });
}

/**
 * List all matches with current scoreboard summaries.
 */
export async function listMatches() {
  const matches = await prisma.match.findMany({
    orderBy: { createdAt: 'asc' },
  });
  return matches.map(formatMatchScoreboard);
}

/**
 * Get a single match and its current scoreboard by ID.
 */
export async function getMatchById(matchId) {
  if (!matchId || typeof matchId !== 'string') {
    throw new AppError('Valid match ID is required', 400);
  }

  const match = await prisma.match.findUnique({
    where: { id: matchId },
  });

  if (!match) {
    throw new AppError(`Match not found: ${matchId}`, 404);
  }

  return formatMatchScoreboard(match);
}

/**
 * Return committed deliveries with sequenceNumber > since, ordered ascending.
 * Uses bounded pagination (default 100, max 500) with explicit hasMore/nextSince metadata.
 */
export async function getBallsSince(matchId, since = 0, limit = 100) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true },
  });

  if (!match) {
    throw new AppError(`Match not found: ${matchId}`, 404);
  }

  const rows = await prisma.ball.findMany({
    where: {
      matchId,
      sequenceNumber: { gt: since },
    },
    orderBy: { sequenceNumber: 'asc' },
    take: limit + 1,
  });

  const hasMore = rows.length > limit;
  const balls = hasMore ? rows.slice(0, limit) : rows;
  const nextSince = balls.length > 0 ? balls[balls.length - 1].sequenceNumber : since;

  return {
    matchId,
    since,
    balls,
    hasMore,
    nextSince,
  };
}

/**
 * Atomically persist a delivery and update the Match scoreboard in a single
 * PostgreSQL transaction. Returns the committed Ball and updated Match state.
 */
export async function recordDelivery(matchId, deliveryInput, nextPlayers = {}) {
  return prisma.$transaction(async (tx) => {
    const match = await tx.match.findUnique({
      where: { id: matchId },
    });

    if (!match) {
      throw new AppError(`Match not found: ${matchId}`, 404);
    }

    const nextSequence = match.lastSequence + 1;
    const startNewInnings = Boolean(nextPlayers.startNewInnings);
    const targetCycle = nextPlayers.cycle ?? match.cycle ?? 1;
    const baseScore = startNewInnings
      ? { totalRuns: 0, wickets: 0, legalBalls: 0, extras: 0 }
      : {
          totalRuns: match.totalRuns,
          wickets: match.wickets,
          legalBalls: match.legalBalls,
          extras: match.extras,
        };

    const scoreUpdate = applyDeliveryToScore(baseScore, deliveryInput);

    const ball = await tx.ball.create({
      data: {
        matchId,
        cycle: targetCycle,
        innings: deliveryInput.innings ?? match.currentInnings,
        sequenceNumber: nextSequence,
        over: scoreUpdate.over,
        ballInOver: scoreUpdate.ballInOver,
        batter: deliveryInput.batter,
        bowler: deliveryInput.bowler,
        runs: deliveryInput.runs ?? 0,
        extras: deliveryInput.extras ?? 0,
        extraType: deliveryInput.extraType ?? 'NONE',
        isWicket: Boolean(deliveryInput.isWicket),
        wicketType: deliveryInput.wicketType ?? null,
        dismissedPlayer: deliveryInput.dismissedPlayer ?? null,
        isLegal: scoreUpdate.isLegal,
      },
    });

    const updatedMatch = await tx.match.update({
      where: { id: matchId },
      data: {
        totalRuns: scoreUpdate.totalRuns,
        wickets: scoreUpdate.wickets,
        legalBalls: scoreUpdate.legalBalls,
        extras: scoreUpdate.extras,
        lastSequence: nextSequence,
        cycle: targetCycle,
        currentInnings: nextPlayers.currentInnings ?? deliveryInput.innings ?? match.currentInnings,
        striker: nextPlayers.striker ?? match.striker,
        nonStriker: nextPlayers.nonStriker ?? match.nonStriker,
        bowler: nextPlayers.bowler ?? match.bowler,
      },
    });

    const inningsEnded =
      scoreUpdate.wickets >= 10 || scoreUpdate.legalBalls >= match.totalOvers * 6;
    const overCompleted = scoreUpdate.isLegal && scoreUpdate.legalBalls % 6 === 0;

    if (overCompleted || inningsEnded) {
      await scoreOverPredictions(tx, {
        matchId,
        cycle: targetCycle,
        innings: ball.innings,
        over: ball.over,
        inningsEnded,
      });
    }

    return { ball, match: updatedMatch };
  });
}
