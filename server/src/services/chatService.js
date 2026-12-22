import { prisma } from '../config/prisma.js';
import { AppError } from '../utils/AppError.js';
import { checkChatRateLimit } from '../utils/rateLimiter.js';
import { moderateMessage } from './moderationService.js';

const MAX_MESSAGE_LENGTH = 500;

let chatBroadcaster = () => {};

/**
 * Register a broadcaster callback (wired to wsServer.broadcastChat on server startup).
 */
export function setChatBroadcaster(fn) {
  chatBroadcaster = typeof fn === 'function' ? fn : () => {};
}

function formatChatMessage(msg) {
  return {
    id: msg.id,
    matchId: msg.matchId,
    userId: msg.userId,
    userName: msg.user.name,
    text: msg.text,
    createdAt: msg.createdAt,
  };
}

/**
 * Validate, rate-limit, moderate, persist, and broadcast a fan chat message.
 */
export async function sendChatMessage({ matchId, userId, text, moderator = moderateMessage }) {
  if (typeof text !== 'string') {
    throw new AppError('Chat message text must be a string', 400);
  }

  const trimmed = text.trim();
  if (trimmed.length === 0) {
    throw new AppError('Chat message text cannot be empty', 400);
  }

  if (trimmed.length > MAX_MESSAGE_LENGTH) {
    throw new AppError(`Chat message cannot exceed ${MAX_MESSAGE_LENGTH} characters`, 400);
  }

  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true },
  });

  if (!match) {
    throw new AppError(`Match not found: ${matchId}`, 404);
  }

  checkChatRateLimit(userId, matchId);

  const moderation = await moderator(trimmed);
  if (!moderation.allowed) {
    throw new AppError(
      moderation.reason || 'Message rejected by moderation',
      422
    );
  }

  const saved = await prisma.chatMessage.create({
    data: {
      matchId,
      userId,
      text: trimmed,
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });

  const formatted = formatChatMessage(saved);
  chatBroadcaster(matchId, formatted);

  return formatted;
}

/**
 * Retrieve recent chat messages for a match with bounded pagination.
 */
export async function getChatMessages(matchId, { limit = 50, before } = {}) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true },
  });

  if (!match) {
    throw new AppError(`Match not found: ${matchId}`, 404);
  }

  const where = { matchId };
  if (before) {
    where.createdAt = { lt: before };
  }

  const rows = await prisma.chatMessage.findMany({
    where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: limit + 1,
    include: {
      user: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });

  const hasMore = rows.length > limit;
  const sliced = hasMore ? rows.slice(0, limit) : rows;
  const messages = sliced.reverse().map(formatChatMessage);

  return {
    matchId,
    messages,
    hasMore,
  };
}
