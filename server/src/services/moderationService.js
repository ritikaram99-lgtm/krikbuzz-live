import { env } from '../config/env.js';

const BLOCKED_PATTERNS = [
  /\b(kill\s+you|murder\s+you|i\s+will\s+hurt\s+you)\b/i,
  /\b(fuck\s+off|motherfucker|asshole|bitch|bastard)\b/i,
  /\b(kys|kill\s+yourself)\b/i,
];

/**
 * Deterministic fallback moderation used when Gemini is unconfigured or unavailable.
 */
export function localFallbackModeration(text) {
  for (const pattern of BLOCKED_PATTERNS) {
    if (pattern.test(text)) {
      return {
        allowed: false,
        reason: 'Message violates community guidelines',
        source: 'fallback',
      };
    }
  }

  return { allowed: true, source: 'fallback' };
}

function parseGeminiModerationJson(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) {
    return null;
  }

  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  const parsed = JSON.parse(cleaned);
  if (typeof parsed?.allowed !== 'boolean') {
    return null;
  }

  return {
    allowed: parsed.allowed,
    reason: typeof parsed.reason === 'string' ? parsed.reason : 'Blocked by AI moderation',
    source: 'gemini',
  };
}

/**
 * Moderate chat text using Gemini if configured, falling back safely on error/timeout.
 * Never logs or exposes API keys.
 */
export async function moderateMessage(text, { fetchImpl = globalThis.fetch } = {}) {
  const apiKey = env.geminiApiKey;
  const hasRealKey =
    typeof apiKey === 'string' &&
    apiKey.trim().length > 0 &&
    !apiKey.startsWith('replace_with_');

  if (!hasRealKey || typeof fetchImpl !== 'function') {
    return localFallbackModeration(text);
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.geminiTimeoutMs);

  try {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      env.geminiModel
    )}:generateContent`;

    const prompt = [
      'You are a chat moderator for a live cricket match.',
      'Classify whether the following fan message is safe to post.',
      'Block abusive, threatening, hateful, or severely inappropriate messages.',
      'Allow normal cricket banter and excitement.',
      'Respond ONLY with raw JSON: {"allowed": boolean, "reason": string}.',
      `Message: ${JSON.stringify(text)}`,
    ].join('\n');

    const response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: 'application/json',
        },
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      return localFallbackModeration(text);
    }

    const data = await response.json();
    const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    const parsed = parseGeminiModerationJson(candidateText);

    if (!parsed) {
      return localFallbackModeration(text);
    }

    return parsed;
  } catch {
    // Fall back safely on network errors, timeouts, or malformed provider responses
    return localFallbackModeration(text);
  } finally {
    clearTimeout(timeout);
  }
}
