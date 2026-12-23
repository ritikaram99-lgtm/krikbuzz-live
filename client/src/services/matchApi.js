import { API_BASE_URL, requestJson } from './apiClient.js';

export { API_BASE_URL };

export async function fetchMatches() {
  const data = await requestJson('/matches');
  return data.matches || [];
}

export async function fetchMatchById(matchId) {
  const data = await requestJson(`/matches/${encodeURIComponent(matchId)}`);
  return data.match;
}

export async function fetchBallsSince(matchId, since = 0, limit = 100) {
  return requestJson(
    `/matches/${encodeURIComponent(matchId)}/balls?since=${encodeURIComponent(since)}&limit=${encodeURIComponent(limit)}`
  );
}

/**
 * Fetch all committed balls after `since` using the backend's paginated contract.
 */
export async function fetchAllBallsSince(matchId, initialSince = 0) {
  const allBalls = [];
  let cursor = initialSince;
  let hasMore = true;

  while (hasMore) {
    const page = await fetchBallsSince(matchId, cursor, 200);
    if (Array.isArray(page.balls) && page.balls.length > 0) {
      allBalls.push(...page.balls);
    }
    hasMore = Boolean(page.hasMore);
    cursor = page.nextSince ?? cursor;
  }

  return allBalls;
}
