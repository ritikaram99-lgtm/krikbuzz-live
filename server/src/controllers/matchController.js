import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import * as matchService from '../services/matchService.js';
import * as commentaryService from '../services/commentaryService.js';
import * as inningsSummaryService from '../services/inningsSummaryService.js';
import { formatMatchScoreboard } from '../services/scoringService.js';
import { simulateSingleDelivery } from '../services/simulatorService.js';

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

/**
 * GET /api/matches/:id/commentary?limit=20
 */
export async function getMatchCommentary(req, res, next) {
  try {
    const limitRaw = req.query.limit ?? '20';
    if (!/^\d+$/.test(String(limitRaw)) || Number(limitRaw) < 1) {
      throw new AppError('Query parameter "limit" must be a positive integer', 400);
    }
    const limit = Math.min(Number(limitRaw), 50);

    const commentary = await commentaryService.getMatchCommentary(req.params.id, limit);
    res.status(200).json({ matchId: req.params.id, commentary });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/matches/:id/summary
 */
export async function getMatchSummary(req, res, next) {
  try {
    const summary = await inningsSummaryService.getLatestInningsSummary(req.params.id);
    res.status(200).json({ matchId: req.params.id, summary });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/matches/:id/simulate (ADMIN only)
 * Generate and broadcast exactly one delivery without starting a background simulator loop.
 */
export async function simulateMatchDelivery(req, res, next) {
  try {
    const matchId = req.params.id;
    const existing = await prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true, status: true },
    });

    if (!existing) {
      throw new AppError(`Match not found: ${matchId}`, 404);
    }

    if (existing.status !== 'LIVE') {
      throw new AppError(`Match ${matchId} is not LIVE (status: ${existing.status})`, 409);
    }

    const committed = await simulateSingleDelivery(matchId);
    if (!committed) {
      throw new AppError(`Unable to simulate delivery for match: ${matchId}`, 409);
    }

    res.status(201).json({
      ball: committed.ball,
      match: formatMatchScoreboard(committed.match),
    });
  } catch (err) {
    next(err);
  }
}
