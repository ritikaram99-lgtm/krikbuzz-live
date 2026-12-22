import { Router } from 'express';
import { getMatch, getMatchBalls, getMatches } from '../controllers/matchController.js';
import { createPrediction, getMyPredictions } from '../controllers/predictionController.js';
import { getChatMessages, postChatMessage } from '../controllers/chatController.js';
import { authenticate } from '../middleware/auth.js';
import { authorize } from '../middleware/authorize.js';

const router = Router();

router.get('/', getMatches);
router.get('/:id', getMatch);
router.get('/:id/balls', getMatchBalls);

router.post('/:id/predictions', authenticate, authorize('FAN'), createPrediction);
router.get('/:id/predictions', authenticate, getMyPredictions);

router.post('/:id/chat', authenticate, postChatMessage);
router.get('/:id/chat', authenticate, getChatMessages);

export default router;
