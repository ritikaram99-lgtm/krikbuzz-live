import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';

export const ALLOWED_BUCKETS = ['0-5', '6-10', '11+'];

/**
 * Map total runs scored in an over to its prediction bucket.
 */
export function getBucketForRuns(runs) {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

/**
 * Award 10 points for exact bucket, 3 for adjacent, 0 for non-adjacent.
 */
export function calculatePredictionPoints(predictedBucket, actualBucket) {
  const predictedIdx = ALLOWED_BUCKETS.indexOf(predictedBucket);
  const actualIdx = ALLOWED_BUCKETS.indexOf(actualBucket);

  if (predictedIdx === -1 || actualIdx === -1) {
    return 0;
  }

  const diff = Math.abs(predictedIdx - actualIdx);
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

/**
 * Validate and persist a FAN user's over prediction before the target over begins.
 */
export async function submitPrediction({ matchId, userId, innings, over, bucket }) {
  if (!Number.isInteger(innings) || innings < 1 || innings > 2) {
    throw new AppError('Innings must be 1 or 2', 400);
  }

  if (!Number.isInteger(over) || over < 0) {
    throw new AppError('Over must be a non-negative integer', 400);
  }

  if (!ALLOWED_BUCKETS.includes(bucket)) {
    throw new AppError(`Bucket must be one of: ${ALLOWED_BUCKETS.join(', ')}`, 400);
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const match = await tx.match.findUnique({
        where: { id: matchId },
        select: {
          id: true,
          status: true,
          totalOvers: true,
          cycle: true,
          currentInnings: true,
          legalBalls: true,
          wickets: true,
        },
      });

      if (!match) {
        throw new AppError(`Match not found: ${matchId}`, 404);
      }

      if (over >= match.totalOvers) {
        throw new AppError(`Over must be between 0 and ${match.totalOvers - 1}`, 400);
      }

      if (match.status === 'COMPLETED') {
        throw new AppError('Match has already completed', 409);
      }

      if (innings < match.currentInnings) {
        throw new AppError('Target innings has already completed', 409);
      }

      if (innings === match.currentInnings) {
        const inningsEnded =
          match.wickets >= 10 || match.legalBalls >= match.totalOvers * 6;
        if (inningsEnded) {
          throw new AppError('Target innings has already ended', 409);
        }

        const currentOver = Math.floor(match.legalBalls / 6);
        if (over < currentOver) {
          throw new AppError('Target over has already completed', 409);
        }
      }

      // An over begins with its first delivery in the current cycle (including wides/no-balls)
      const firstDelivery = await tx.ball.findFirst({
        where: { matchId, cycle: match.cycle, innings, over },
        select: { id: true },
      });

      if (firstDelivery) {
        throw new AppError('Target over has already started', 409);
      }

      return await tx.prediction.create({
        data: {
          matchId,
          userId,
          cycle: match.cycle,
          innings,
          over,
          bucket,
          status: 'PENDING',
        },
      });
    });
  } catch (err) {
    if (err?.code === 'P2002') {
      throw new AppError('Prediction already submitted for this over', 409);
    }
    throw err;
  }
}

/**
 * Return the authenticated user's predictions for a match.
 */
export async function getUserPredictionsForMatch(matchId, userId) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true },
  });

  if (!match) {
    throw new AppError(`Match not found: ${matchId}`, 404);
  }

  return prisma.prediction.findMany({
    where: { matchId, userId },
    orderBy: [{ innings: 'asc' }, { over: 'asc' }],
  });
}

/**
 * Score all PENDING predictions for an over once it has 6 legal deliveries
 * or the innings has ended. Idempotent via status: 'PENDING' guard.
 */
export async function scoreOverPredictions(
  tx,
  { matchId, cycle = 1, innings, over, inningsEnded = false }
) {
  const balls = await tx.ball.findMany({
    where: { matchId, cycle, innings, over },
    select: { runs: true, extras: true, isLegal: true },
  });

  const legalDeliveries = balls.filter((b) => b.isLegal).length;
  if (legalDeliveries < 6 && !inningsEnded) {
    return { scoredCount: 0 };
  }

  const actualRuns = balls.reduce((sum, b) => sum + b.runs + b.extras, 0);
  const actualBucket = getBucketForRuns(actualRuns);

  const pendingPredictions = await tx.prediction.findMany({
    where: { matchId, cycle, innings, over, status: 'PENDING' },
    select: { id: true, bucket: true },
  });

  if (pendingPredictions.length === 0) {
    return { scoredCount: 0 };
  }

  const now = new Date();
  let scoredCount = 0;

  for (const pred of pendingPredictions) {
    const pointsAwarded = calculatePredictionPoints(pred.bucket, actualBucket);
    const updated = await tx.prediction.updateMany({
      where: { id: pred.id, status: 'PENDING' },
      data: {
        status: 'SCORED',
        actualRuns,
        actualBucket,
        pointsAwarded,
        scoredAt: now,
      },
    });
    scoredCount += updated.count;
  }

  return { scoredCount, actualRuns, actualBucket };
}
