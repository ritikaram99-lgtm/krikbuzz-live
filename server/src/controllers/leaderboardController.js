import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import * as leaderboardService from '../services/leaderboardService.js';

function parseLeaderboardPagination(query) {
  const limitRaw = query.limit ?? '20';
  if (!/^\d+$/.test(String(limitRaw)) || Number(limitRaw) < 1) {
    throw new AppError('Query parameter "limit" must be a positive integer', 400);
  }
  const limit = Math.min(Number(limitRaw), 100);

  const offsetRaw = query.offset ?? '0';
  if (!/^\d+$/.test(String(offsetRaw))) {
    throw new AppError('Query parameter "offset" must be a non-negative integer', 400);
  }
  const offset = Number(offsetRaw);

  return { limit, offset };
}

/**
 * GET /api/leaderboard?limit=20&offset=0
 */
export async function getLeaderboard(req, res, next) {
  try {
    const { limit, offset } = parseLeaderboardPagination(req.query);
    const leaderboard = await leaderboardService.getLeaderboard({ limit, offset });
    res.status(200).json(leaderboard);
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/matches/:id/leaderboard?limit=20&offset=0
 */
export async function getMatchLeaderboard(req, res, next) {
  try {
    const matchId = req.params.id;
    const match = await prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
    if (!match) {
      throw new AppError(`Match not found: ${matchId}`, 404);
    }

    const { limit, offset } = parseLeaderboardPagination(req.query);
    const leaderboard = await leaderboardService.getLeaderboard({
      limit,
      offset,
      matchId,
    });
    res.status(200).json(leaderboard);
  } catch (err) {
    next(err);
  }
}
