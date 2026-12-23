import { requestJson } from './apiClient.js';

export async function fetchChatMessages(matchId, token, { limit = 50, before } = {}) {
  const params = new URLSearchParams({ limit: String(limit) });
  if (before) {
    params.set('before', before);
  }
  return requestJson(`/matches/${encodeURIComponent(matchId)}/chat?${params.toString()}`, {
    token,
  });
}

export async function sendChatMessage(matchId, text, token) {
  return requestJson(`/matches/${encodeURIComponent(matchId)}/chat`, {
    method: 'POST',
    body: { text },
    token,
  });
}
