import { requestJson } from './apiClient.js';

export async function fetchLeaderboard({ limit = 20, offset = 0 } = {}) {
  return requestJson(
    `/leaderboard?limit=${encodeURIComponent(limit)}&offset=${encodeURIComponent(offset)}`
  );
}
