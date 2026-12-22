import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculatePredictionPoints,
  getBucketForRuns,
} from '../../src/services/predictionService.js';
import {
  localFallbackModeration,
  moderateMessage,
} from '../../src/services/moderationService.js';
import {
  checkChatRateLimit,
  resetChatRateLimits,
} from '../../src/utils/rateLimiter.js';
import { env } from '../../src/config/env.js';

describe('Predictions scoring, moderation & rate-limit (unit)', () => {
  it('maps runs to buckets and awards 10 / 3 / 0 points', () => {
    assert.equal(getBucketForRuns(0), '0-5');
    assert.equal(getBucketForRuns(5), '0-5');
    assert.equal(getBucketForRuns(6), '6-10');
    assert.equal(getBucketForRuns(10), '6-10');
    assert.equal(getBucketForRuns(11), '11+');

    assert.equal(calculatePredictionPoints('6-10', '6-10'), 10);
    assert.equal(calculatePredictionPoints('0-5', '6-10'), 3);
    assert.equal(calculatePredictionPoints('11+', '6-10'), 3);
    assert.equal(calculatePredictionPoints('0-5', '11+'), 0);
  });

  it('fallback moderation blocks abusive content and allows normal cricket chat', () => {
    const ok = localFallbackModeration('What a fantastic six by Kohli!');
    assert.equal(ok.allowed, true);

    const blocked = localFallbackModeration('I will hurt you!');
    assert.equal(blocked.allowed, false);
  });

  it('moderateMessage handles Gemini response, malformed JSON, and provider failure safely', async () => {
    const originalKey = env.geminiApiKey;
    env.geminiApiKey = 'test-key-for-unit-test';

    try {
      const blockedByAi = await moderateMessage('bad text', {
        fetchImpl: async () => ({
          ok: true,
          json: async () => ({
            candidates: [
              { content: { parts: [{ text: '{"allowed":false,"reason":"Hate speech"}' }] } },
            ],
          }),
        }),
      });
      assert.equal(blockedByAi.allowed, false);
      assert.equal(blockedByAi.source, 'gemini');

      const fallbackOnFailure = await moderateMessage('Great bowling!', {
        fetchImpl: async () => {
          throw new Error('Network timeout');
        },
      });
      assert.equal(fallbackOnFailure.allowed, true);
      assert.equal(fallbackOnFailure.source, 'fallback');

      const fallbackOnMalformed = await moderateMessage('kill you', {
        fetchImpl: async () => ({
          ok: true,
          json: async () => ({
            candidates: [{ content: { parts: [{ text: 'not-valid-json' }] } }],
          }),
        }),
      });
      assert.equal(fallbackOnMalformed.allowed, false);
      assert.equal(fallbackOnMalformed.source, 'fallback');
    } finally {
      env.geminiApiKey = originalKey;
    }
  });

  it('enforces 5 messages per 10 seconds per user per match independently', () => {
    resetChatRateLimits();
    const t0 = 1_000_000;

    for (let i = 0; i < 5; i += 1) {
      checkChatRateLimit('u1', 'm1', { now: t0 + i * 100 });
    }

    assert.throws(
      () => checkChatRateLimit('u1', 'm1', { now: t0 + 1000 }),
      (err) => err.statusCode === 429
    );

    // Different user on same match is unaffected
    assert.doesNotThrow(() => checkChatRateLimit('u2', 'm1', { now: t0 + 1000 }));
    // Same user on different match is unaffected
    assert.doesNotThrow(() => checkChatRateLimit('u1', 'm2', { now: t0 + 1000 }));
    // Window expires after 10 seconds
    assert.doesNotThrow(() => checkChatRateLimit('u1', 'm1', { now: t0 + 10_001 }));
  });
});
