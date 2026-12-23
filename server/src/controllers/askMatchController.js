import * as askMatchService from '../services/askMatchService.js';

/**
 * POST /api/matches/:id/ask
 */
export async function askMatch(req, res, next) {
  try {
    const result = await askMatchService.askMatchQuestion({
      matchId: req.params.id,
      userId: req.user.id,
      question: req.body?.question,
    });

    res.status(200).json(result);
  } catch (err) {
    if (err.statusCode === 429 && err.retryAfter) {
      res.set('Retry-After', String(err.retryAfter));
    }
    next(err);
  }
}
