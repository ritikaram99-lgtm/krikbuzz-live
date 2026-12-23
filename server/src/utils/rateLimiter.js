import { AppError } from '../utils/AppError.js';

const chatWindows = new Map();
const askWindows = new Map();

function enforceSlidingWindow(store, key, { maxRequests, windowMs, now, label }) {
  const cutoff = now - windowMs;
  const existing = store.get(key) || [];
  const recent = existing.filter((ts) => ts > cutoff);

  if (recent.length >= maxRequests) {
    const oldest = recent[0];
    const retryAfter = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    const err = new AppError(
      `Rate limit exceeded. Maximum ${maxRequests} ${label} per ${windowMs / 1000} seconds.`,
      429
    );
    err.retryAfter = retryAfter;
    store.set(key, recent);
    throw err;
  }

  recent.push(now);
  store.set(key, recent);

  return { remaining: maxRequests - recent.length };
}

/**
 * Enforce a per-user, per-match sliding-window rate limit (default: 5 msgs / 10s).
 * Single-instance in-memory store; multi-instance deployments require Redis.
 */
export function checkChatRateLimit(
  userId,
  matchId,
  { maxRequests = 5, windowMs = 10_000, now = Date.now() } = {}
) {
  return enforceSlidingWindow(chatWindows, `${userId}:${matchId}`, {
    maxRequests,
    windowMs,
    now,
    label: 'messages',
  });
}

/**
 * Enforce a per-user, per-match sliding-window rate limit for Ask the Match (5 / 30s).
 */
export function checkAskRateLimit(
  userId,
  matchId,
  { maxRequests = 5, windowMs = 30_000, now = Date.now() } = {}
) {
  return enforceSlidingWindow(askWindows, `${userId}:${matchId}`, {
    maxRequests,
    windowMs,
    now,
    label: 'questions',
  });
}

/**
 * Clear in-memory rate-limit windows (for automated tests).
 */
export function resetChatRateLimits() {
  chatWindows.clear();
}

export function resetAskRateLimits() {
  askWindows.clear();
}
