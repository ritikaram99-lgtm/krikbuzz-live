import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma.js';

/**
 * Aggregate persisted prediction points into a deterministic leaderboard.
 * Tie-breaking order:
 *   1. totalPoints DESC
 *   2. correctPredictions DESC
 *   3. scoredPredictions ASC (higher efficiency)
 *   4. userId ASC (deterministic)
 *
 * Only non-deleted users with SCORED predictions are included, and private
 * fields (email, passwordHash) are never selected.
 */
export async function getLeaderboard({ limit = 20, offset = 0, matchId = null } = {}) {
  const matchFilter = matchId
    ? Prisma.sql`AND p."matchId" = ${matchId}`
    : Prisma.empty;

  const rows = await prisma.$queryRaw`
    SELECT
      u."id" AS "userId",
      u."name" AS "name",
      COALESCE(SUM(p."pointsAwarded"), 0)::int AS "totalPoints",
      COUNT(*) FILTER (WHERE p."pointsAwarded" = 10)::int AS "correctPredictions",
      COUNT(*)::int AS "scoredPredictions"
    FROM "Prediction" p
    INNER JOIN "User" u ON u."id" = p."userId"
    WHERE p."status" = 'SCORED'
      ${matchFilter}
    GROUP BY u."id", u."name"
    ORDER BY
      "totalPoints" DESC,
      "correctPredictions" DESC,
      "scoredPredictions" ASC,
      u."id" ASC
    LIMIT ${limit}
    OFFSET ${offset}
  `;

  const countResult = await prisma.$queryRaw`
    SELECT COUNT(DISTINCT p."userId")::int AS "total"
    FROM "Prediction" p
    INNER JOIN "User" u ON u."id" = p."userId"
    WHERE p."status" = 'SCORED'
      ${matchFilter}
  `;

  const total = countResult[0]?.total ?? 0;

  const entries = rows.map((row, index) => ({
    rank: offset + index + 1,
    userId: row.userId,
    name: row.name,
    totalPoints: row.totalPoints,
    correctPredictions: row.correctPredictions,
    scoredPredictions: row.scoredPredictions,
  }));

  return {
    entries,
    pagination: {
      limit,
      offset,
      total,
      hasMore: offset + entries.length < total,
    },
  };
}
