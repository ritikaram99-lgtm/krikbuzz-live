import { AppError } from '../utils/AppError.js';
import * as leaderboardService from '../services/leaderboardService.js';

/**
 * GET /api/leaderboard?limit=20&offset=0
 */
export async function getLeaderboard(req, res, next) {
  try {
    const limitRaw = req.query.limit ?? '20';
    if (!/^\d+$/.test(String(limitRaw)) || Number(limitRaw) < 1) {
      throw new AppError('Query parameter "limit" must be a positive integer', 400);
    }
    const limit = Math.min(Number(limitRaw), 100);

    const offsetRaw = req.query.offset ?? '0';
    if (!/^\d+$/.test(String(offsetRaw))) {
      throw new AppError('Query parameter "offset" must be a non-negative integer', 400);
    }
    const offset = Number(offsetRaw);

    const leaderboard = await leaderboardService.getLeaderboard({ limit, offset });
    res.status(200).json(leaderboard);
  } catch (err) {
    next(err);
  }
}
