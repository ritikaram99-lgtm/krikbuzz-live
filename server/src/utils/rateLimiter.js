import { AppError } from '../utils/AppError.js';

const chatWindows = new Map();

/**
 * Enforce a per-user, per-match sliding-window rate limit (default: 5 msgs / 10s).
 * Single-instance in-memory store; multi-instance deployments require Redis.
 */
export function checkChatRateLimit(
  userId,
  matchId,
  { maxRequests = 5, windowMs = 10_000, now = Date.now() } = {}
) {
  const key = `${userId}:${matchId}`;
  const cutoff = now - windowMs;

  const existing = chatWindows.get(key) || [];
  const recent = existing.filter((ts) => ts > cutoff);

  if (recent.length >= maxRequests) {
    const oldest = recent[0];
    const retryAfter = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    const err = new AppError(
      `Rate limit exceeded. Maximum ${maxRequests} messages per ${windowMs / 1000} seconds.`,
      429
    );
    err.retryAfter = retryAfter;
    chatWindows.set(key, recent);
    throw err;
  }

  recent.push(now);
  chatWindows.set(key, recent);

  return { remaining: maxRequests - recent.length };
}

/**
 * Clear in-memory rate-limit windows (for automated tests).
 */
export function resetChatRateLimits() {
  chatWindows.clear();
}
