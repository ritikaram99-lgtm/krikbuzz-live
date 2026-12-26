const OFFLINE_SCOREBOARD_KEY = 'krikbuzz_offline_scoreboard_v1';
const MAX_CACHED_BALLS = 20;

/**
 * Save the latest public match scoreboard and recent balls for offline viewing.
 * Never stores auth tokens, user profiles, predictions, or chat messages.
 */
export function saveOfflineScoreboard({ match, balls = [] }) {
  if (typeof window === 'undefined' || !match?.id || !match?.scoreboard) {
    return;
  }

  try {
    const payload = {
      match: {
        id: match.id,
        name: match.name,
        teamA: match.teamA,
        teamB: match.teamB,
        status: match.status,
        totalOvers: match.totalOvers,
        scoreboard: match.scoreboard,
      },
      balls: Array.isArray(balls) ? balls.slice(0, MAX_CACHED_BALLS) : [],
      cachedAt: new Date().toISOString(),
    };
    window.localStorage.setItem(OFFLINE_SCOREBOARD_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / private mode errors
  }
}

/**
 * Load the most recently cached public scoreboard snapshot if valid.
 */
export function loadOfflineScoreboard(preferredMatchId = null) {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    const raw = window.localStorage.getItem(OFFLINE_SCOREBOARD_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw);
    if (!parsed?.match?.id || !parsed?.match?.scoreboard) {
      return null;
    }

    if (preferredMatchId && parsed.match.id !== preferredMatchId) {
      // Still return the latest cached match if preferred wasn't cached separately
      return parsed;
    }

    return parsed;
  } catch {
    return null;
  }
}
