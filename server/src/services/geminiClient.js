import { env } from '../config/env.js';

const DEFAULT_QUOTA_COOLDOWN_MS = 60_000;
let quotaCooldownUntil = 0;

/**
 * Check whether a non-placeholder Gemini API key is configured.
 */
export function hasGeminiConfigured() {
  const apiKey = env.geminiApiKey;
  return (
    typeof apiKey === 'string' &&
    apiKey.trim().length > 0 &&
    !apiKey.startsWith('replace_with_')
  );
}

/**
 * Check whether Gemini is currently in a post-429 quota cooldown window.
 */
export function isGeminiInCooldown(now = Date.now()) {
  return now < quotaCooldownUntil;
}

/**
 * Safe non-secret provider status for diagnostics.
 */
export function getGeminiStatus(now = Date.now()) {
  const remaining = Math.max(0, quotaCooldownUntil - now);
  return {
    configured: hasGeminiConfigured(),
    inCooldown: remaining > 0,
    cooldownRemainingMs: remaining,
  };
}

/**
 * Reset quota cooldown state (for tests).
 */
export function resetGeminiCooldown() {
  quotaCooldownUntil = 0;
}

/**
 * Call the configured Gemini generateContent endpoint with timeout and 429 cooldown protection.
 * Returns raw candidate text or null when unconfigured/in-cooldown/unavailable/failed.
 * Never logs or exposes API keys, headers, or prompts.
 */
export async function callGemini({
  prompt,
  responseMimeType = 'text/plain',
  temperature = 0.2,
  fetchImpl = globalThis.fetch,
  context = 'general',
  now = Date.now(),
  cooldownMs = DEFAULT_QUOTA_COOLDOWN_MS,
} = {}) {
  if (!hasGeminiConfigured() || typeof fetchImpl !== 'function') {
    return null;
  }

  if (isGeminiInCooldown(now)) {
    const remainingSec = Math.ceil((quotaCooldownUntil - now) / 1000);
    console.warn(`[Gemini:${context}] Cooldown active (${remainingSec}s remaining) — using fallback`);
    return null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.geminiTimeoutMs);

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      env.geminiModel
    )}:generateContent`;

    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': env.geminiApiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature,
          responseMimeType,
        },
      }),
      signal: controller.signal,
    });

    if (response.status === 429) {
      quotaCooldownUntil = now + cooldownMs;
      console.warn(
        `[Gemini:${context}] Quota exhausted (HTTP 429) — entering ${Math.round(
          cooldownMs / 1000
        )}s cooldown; using fallback`
      );
      return null;
    }

    if (!response.ok) {
      console.warn(`[Gemini:${context}] Provider error (HTTP ${response.status}) — using fallback`);
      return null;
    }

    const data = await response.json();
    const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof candidateText !== 'string' || candidateText.trim().length === 0) {
      console.warn(`[Gemini:${context}] Empty candidate response — using fallback`);
      return null;
    }
    return candidateText.trim();
  } catch (err) {
    const reason = err?.name === 'AbortError' ? 'timeout' : 'network_error';
    console.warn(`[Gemini:${context}] Request failed (${reason}) — using fallback`);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
