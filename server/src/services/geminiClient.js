import { env } from '../config/env.js';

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
 * Call the configured Gemini generateContent endpoint with timeout protection.
 * Returns raw candidate text or null when unconfigured/unavailable/failed.
 * Never logs or exposes API keys.
 */
export async function callGemini({
  prompt,
  responseMimeType = 'text/plain',
  temperature = 0.2,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!hasGeminiConfigured() || typeof fetchImpl !== 'function') {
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

    if (!response.ok) {
      return null;
    }

    const data = await response.json();
    const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    return typeof candidateText === 'string' && candidateText.trim().length > 0
      ? candidateText.trim()
      : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
