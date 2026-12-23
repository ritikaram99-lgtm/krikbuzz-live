import { requestJson } from './apiClient.js';

export async function fetchMatchCommentary(matchId, limit = 15) {
  return requestJson(
    `/matches/${encodeURIComponent(matchId)}/commentary?limit=${encodeURIComponent(limit)}`
  );
}

export async function fetchInningsSummary(matchId) {
  return requestJson(`/matches/${encodeURIComponent(matchId)}/summary`);
}

export async function askMatchQuestion(matchId, question, token) {
  return requestJson(`/matches/${encodeURIComponent(matchId)}/ask`, {
    method: 'POST',
    body: { question },
    token,
  });
}
