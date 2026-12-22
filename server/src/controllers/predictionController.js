import * as predictionService from '../services/predictionService.js';

/**
 * POST /api/matches/:id/predictions
 */
export async function createPrediction(req, res, next) {
  try {
    const { innings, over, bucket } = req.body || {};
    const prediction = await predictionService.submitPrediction({
      matchId: req.params.id,
      userId: req.user.id,
      innings,
      over,
      bucket,
    });

    res.status(201).json({ prediction });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/matches/:id/predictions
 */
export async function getMyPredictions(req, res, next) {
  try {
    const predictions = await predictionService.getUserPredictionsForMatch(
      req.params.id,
      req.user.id
    );

    res.status(200).json({
      matchId: req.params.id,
      predictions,
    });
  } catch (err) {
    next(err);
  }
}
