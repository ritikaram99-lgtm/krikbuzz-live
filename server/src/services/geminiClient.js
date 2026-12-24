import { env } from '../config/env.js';

const BUDGET_WINDOW_MS = 60_000;
let quotaCooldownUntil = 0;
let globalCallTimestamps = [];
const matchCallTimestamps = new Map();

const metrics = {
  attempted: 0,
  succeeded: 0,
  fallback: 0,
  cooldownSkipped: 0,
  budgetSkipped: 0,
  rateLimited429: 0,
};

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
 * Safe non-secret provider status & usage metrics for diagnostics.
 */
export function getGeminiStatus(now = Date.now()) {
  const remaining = Math.max(0, quotaCooldownUntil - now);
  globalCallTimestamps = globalCallTimestamps.filter((ts) => now - ts < BUDGET_WINDOW_MS);
  return {
    configured: hasGeminiConfigured(),
    inCooldown: remaining > 0,
    cooldownRemainingMs: remaining,
    globalCallsLastMin: globalCallTimestamps.length,
    globalBudgetPerMin: env.geminiGlobalBudgetPerMin,
    matchBudgetPerMin: env.geminiMatchBudgetPerMin,
    metrics: { ...metrics },
  };
}

/**
 * Reset quota cooldown, budgets, and metrics (for tests).
 */
export function resetGeminiCooldown() {
  quotaCooldownUntil = 0;
  globalCallTimestamps = [];
  matchCallTimestamps.clear();
  metrics.attempted = 0;
  metrics.succeeded = 0;
  metrics.fallback = 0;
  metrics.cooldownSkipped = 0;
  metrics.budgetSkipped = 0;
  metrics.rateLimited429 = 0;
}

function checkAndConsumeBudget({
  now,
  matchId = null,
  globalBudgetPerMin = env.geminiGlobalBudgetPerMin,
  matchBudgetPerMin = env.geminiMatchBudgetPerMin,
}) {
  globalCallTimestamps = globalCallTimestamps.filter((ts) => now - ts < BUDGET_WINDOW_MS);
  if (globalBudgetPerMin > 0 && globalCallTimestamps.length >= globalBudgetPerMin) {
    return 'global_budget_exhausted';
  }

  if (matchId && matchBudgetPerMin > 0) {
    const recentForMatch = (matchCallTimestamps.get(matchId) || []).filter(
      (ts) => now - ts < BUDGET_WINDOW_MS
    );
    if (recentForMatch.length >= matchBudgetPerMin) {
      matchCallTimestamps.set(matchId, recentForMatch);
      return 'match_budget_exhausted';
    }
    recentForMatch.push(now);
    matchCallTimestamps.set(matchId, recentForMatch);
  }

  globalCallTimestamps.push(now);
  return null;
}

/**
 * Call the configured Gemini generateContent endpoint with timeout, budget, and 429 cooldown protection.
 * Returns raw candidate text or null when unconfigured/in-cooldown/over-budget/unavailable/failed.
 * Never logs or exposes API keys, headers, or prompts.
 */
export async function callGemini({
  prompt,
  responseMimeType = 'text/plain',
  temperature = 0.2,
  fetchImpl = globalThis.fetch,
  context = 'general',
  matchId = null,
  now = Date.now(),
  cooldownMs = env.geminiQuotaCooldownMs,
  globalBudgetPerMin = env.geminiGlobalBudgetPerMin,
  matchBudgetPerMin = env.geminiMatchBudgetPerMin,
} = {}) {
  if (!hasGeminiConfigured() || typeof fetchImpl !== 'function') {
    metrics.fallback += 1;
    return null;
  }

  if (isGeminiInCooldown(now)) {
    const remainingSec = Math.ceil((quotaCooldownUntil - now) / 1000);
    metrics.cooldownSkipped += 1;
    metrics.fallback += 1;
    console.warn(`[Gemini:${context}] Cooldown active (${remainingSec}s remaining) — using fallback`);
    return null;
  }

  const budgetReason = checkAndConsumeBudget({
    now,
    matchId,
    globalBudgetPerMin,
    matchBudgetPerMin,
  });
  if (budgetReason) {
    metrics.budgetSkipped += 1;
    metrics.fallback += 1;
    console.warn(`[Gemini:${context}] Budget limit (${budgetReason}) — using fallback`);
    return null;
  }

  metrics.attempted += 1;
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
      metrics.rateLimited429 += 1;
      metrics.fallback += 1;
      console.warn(
        `[Gemini:${context}] Quota exhausted (HTTP 429) — entering ${Math.round(
          cooldownMs / 1000
        )}s cooldown; using fallback`
      );
      return null;
    }

    if (!response.ok) {
      metrics.fallback += 1;
      console.warn(`[Gemini:${context}] Provider error (HTTP ${response.status}) — using fallback`);
      return null;
    }

    const data = await response.json();
    const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof candidateText !== 'string' || candidateText.trim().length === 0) {
      metrics.fallback += 1;
      console.warn(`[Gemini:${context}] Empty candidate response — using fallback`);
      return null;
    }
    metrics.succeeded += 1;
    return candidateText.trim();
  } catch (err) {
    metrics.fallback += 1;
    const reason = err?.name === 'AbortError' ? 'timeout' : 'network_error';
    console.warn(`[Gemini:${context}] Request failed (${reason}) — using fallback`);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
