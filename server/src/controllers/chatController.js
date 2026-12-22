import { AppError } from '../utils/AppError.js';
import * as chatService from '../services/chatService.js';

/**
 * POST /api/matches/:id/chat
 */
export async function postChatMessage(req, res, next) {
  try {
    const message = await chatService.sendChatMessage({
      matchId: req.params.id,
      userId: req.user.id,
      text: req.body?.text,
    });

    res.status(201).json({ message });
  } catch (err) {
    if (err.statusCode === 429 && err.retryAfter) {
      res.set('Retry-After', String(err.retryAfter));
    }
    next(err);
  }
}

/**
 * GET /api/matches/:id/chat?limit=50&before=<iso>
 */
export async function getChatMessages(req, res, next) {
  try {
    const limitRaw = req.query.limit ?? '50';
    if (!/^\d+$/.test(String(limitRaw)) || Number(limitRaw) < 1) {
      throw new AppError('Query parameter "limit" must be a positive integer', 400);
    }
    const limit = Math.min(Number(limitRaw), 100);

    let before;
    if (req.query.before !== undefined) {
      const parsedDate = new Date(String(req.query.before));
      if (Number.isNaN(parsedDate.getTime())) {
        throw new AppError('Query parameter "before" must be a valid ISO timestamp', 400);
      }
      before = parsedDate;
    }

    const result = await chatService.getChatMessages(req.params.id, { limit, before });
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}
