import { Router } from 'express';
import {
  getMatch,
  getMatchBalls,
  getMatchCommentary,
  getMatchSummary,
  getMatches,
  simulateMatchDelivery,
} from '../controllers/matchController.js';
import { getMatchLeaderboard } from '../controllers/leaderboardController.js';
import { createPrediction, getMyPredictions } from '../controllers/predictionController.js';
import { getChatMessages, postChatMessage } from '../controllers/chatController.js';
import { askMatch } from '../controllers/askMatchController.js';
import { authenticate } from '../middleware/auth.js';
import { authorize } from '../middleware/authorize.js';

const router = Router();

router.get('/', getMatches);
router.get('/:id', getMatch);
router.get('/:id/balls', getMatchBalls);
router.get('/:id/commentary', getMatchCommentary);
router.get('/:id/summary', getMatchSummary);
router.get('/:id/leaderboard', getMatchLeaderboard);
router.post('/:id/simulate', authenticate, authorize('ADMIN'), simulateMatchDelivery);

router.post('/:id/predictions', authenticate, authorize('FAN'), createPrediction);
router.get('/:id/predictions', authenticate, getMyPredictions);

router.post('/:id/chat', authenticate, postChatMessage);
router.get('/:id/chat', authenticate, getChatMessages);
router.post('/:id/ask', authenticate, askMatch);

export default router;
