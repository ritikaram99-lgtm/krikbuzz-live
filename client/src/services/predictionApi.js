import { requestJson } from './apiClient.js';

export async function fetchMatchPredictions(matchId, token) {
  return requestJson(`/matches/${encodeURIComponent(matchId)}/predictions`, {
    token,
  });
}

export async function submitPrediction(matchId, { innings, over, bucket }, token) {
  return requestJson(`/matches/${encodeURIComponent(matchId)}/predictions`, {
    method: 'POST',
    body: { innings, over, bucket },
    token,
  });
}
