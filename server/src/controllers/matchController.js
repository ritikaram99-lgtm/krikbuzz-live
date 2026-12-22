import { AppError } from '../utils/AppError.js';
import * as matchService from '../services/matchService.js';

/**
 * GET /api/matches
 */
export async function getMatches(_req, res, next) {
  try {
    const matches = await matchService.listMatches();
    res.status(200).json({ matches });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/matches/:id
 */
export async function getMatch(req, res, next) {
  try {
    const match = await matchService.getMatchById(req.params.id);
    res.status(200).json({ match });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/matches/:id/balls?since=<seq>&limit=<n>
 */
export async function getMatchBalls(req, res, next) {
  try {
    const sinceRaw = req.query.since ?? '0';
    if (!/^\d+$/.test(String(sinceRaw))) {
      throw new AppError('Query parameter "since" must be a non-negative integer', 400);
    }
    const since = Number(sinceRaw);

    const limitRaw = req.query.limit ?? '100';
    if (!/^\d+$/.test(String(limitRaw))) {
      throw new AppError('Query parameter "limit" must be a positive integer', 400);
    }
    const limit = Math.min(Math.max(Number(limitRaw), 1), 500);

    const result = await matchService.getBallsSince(req.params.id, since, limit);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
