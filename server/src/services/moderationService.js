import { callGemini, hasGeminiConfigured } from './geminiClient.js';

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

  try {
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
  } catch {
    return null;
  }
}

/**
 * Moderate chat text using Gemini if configured, falling back safely on error/timeout.
 * Never logs or exposes API keys.
 */
export async function moderateMessage(text, { fetchImpl = globalThis.fetch } = {}) {
  if (!hasGeminiConfigured()) {
    return localFallbackModeration(text);
  }

  const prompt = [
    'You are a chat moderator for a live cricket match.',
    'Classify whether the following fan message is safe to post.',
    'Block abusive, threatening, hateful, or severely inappropriate messages.',
    'Allow normal cricket banter and excitement.',
    'Respond ONLY with raw JSON: {"allowed": boolean, "reason": string}.',
    `Message: ${JSON.stringify(text)}`,
  ].join('\n');

  const candidateText = await callGemini({
    prompt,
    responseMimeType: 'application/json',
    temperature: 0,
    fetchImpl,
    context: 'moderation',
  });

  const parsed = parseGeminiModerationJson(candidateText);
  if (!parsed) {
    return localFallbackModeration(text);
  }

  return parsed;
}
