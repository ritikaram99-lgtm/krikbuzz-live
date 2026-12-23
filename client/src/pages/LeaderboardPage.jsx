import { useCallback, useEffect, useState } from 'react';
import { fetchLeaderboard } from '../services/leaderboardApi.js';

const PAGE_SIZE = 20;

const PODIUM_STYLES = {
  1: 'border-amber-400/40 bg-gradient-to-b from-amber-500/15 to-[#0D1424] text-amber-300',
  2: 'border-slate-400/40 bg-gradient-to-b from-slate-400/10 to-[#0D1424] text-slate-200',
  3: 'border-orange-500/30 bg-gradient-to-b from-orange-500/10 to-[#0D1424] text-orange-300',
};

export default function LeaderboardPage() {
  const [entries, setEntries] = useState([]);
  const [pagination, setPagination] = useState({
    limit: PAGE_SIZE,
    offset: 0,
    total: 0,
    hasMore: false,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadLeaderboard = useCallback(async (offset = 0) => {
    setLoading(true);
    setError('');

    try {
      const data = await fetchLeaderboard({ limit: PAGE_SIZE, offset });
      setEntries(data.entries || []);
      setPagination(
        data.pagination || { limit: PAGE_SIZE, offset, total: 0, hasMore: false }
      );
    } catch (err) {
      setError(err?.message || 'Failed to load leaderboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLeaderboard(0);
  }, [loadLeaderboard]);

  const topThree = pagination.offset === 0 ? entries.slice(0, 3) : [];

  return (
    <div className="space-y-6">
      <section
        aria-label="Leaderboard header"
        className="rounded-2xl border border-slate-800/90 bg-[#0D1424] p-5 sm:p-6 shadow-lg flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            Fan Standings
          </p>
          <h1 className="mt-1 text-xl sm:text-2xl font-bold text-white">
            Prediction Leaderboard
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-slate-400">
            Ranked by total points, exact predictions, and scoring efficiency.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadLeaderboard(pagination.offset)}
          disabled={loading}
          className="self-start sm:self-auto rounded-lg border border-slate-700 bg-slate-800/80 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-60 transition-colors focus-visible:outline-2 focus-visible:outline-emerald-400"
        >
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </section>

      {loading && (
        <div className="space-y-4" aria-busy="true" aria-label="Loading leaderboard">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="h-32 rounded-2xl border border-slate-800 bg-slate-900/60 animate-pulse" />
            <div className="h-32 rounded-2xl border border-slate-800 bg-slate-900/60 animate-pulse" />
            <div className="h-32 rounded-2xl border border-slate-800 bg-slate-900/60 animate-pulse" />
          </div>
          <div className="h-64 rounded-2xl border border-slate-800 bg-slate-900/60 animate-pulse" />
        </div>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center"
        >
          <p className="text-sm font-medium text-rose-200">{error}</p>
          <button
            type="button"
            onClick={() => loadLeaderboard(pagination.offset)}
            className="mt-4 rounded-lg border border-rose-400/40 bg-rose-500/20 px-4 py-2 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
          >
            Retry
          </button>
        </div>
      )}

      {!loading && !error && entries.length === 0 && (
        <div className="rounded-2xl border border-slate-800 bg-[#0D1424] p-10 text-center">
          <h2 className="text-lg font-semibold text-white">No scored predictions yet</h2>
          <p className="mt-2 text-sm text-slate-400">
            Submit over predictions and wait for an over to complete to appear on the leaderboard.
          </p>
        </div>
      )}

      {!loading && !error && entries.length > 0 && (
        <>
          {topThree.length > 0 && (
            <section
              aria-label="Top performers"
              className="grid grid-cols-1 sm:grid-cols-3 gap-4"
            >
              {topThree.map((entry) => (
                <div
                  key={entry.userId}
                  className={`rounded-2xl border p-5 shadow-lg ${
                    PODIUM_STYLES[entry.rank] || 'border-slate-800 bg-[#0D1424]'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-widest">
                      Rank #{entry.rank}
                    </span>
                    <span className="text-xs text-slate-400 tabular-nums">
                      {entry.correctPredictions} exact
                    </span>
                  </div>
                  <p className="mt-3 text-lg font-bold text-white truncate">{entry.name}</p>
                  <p className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-300">
                    {entry.totalPoints} <span className="text-xs font-normal text-slate-400">pts</span>
                  </p>
                  <p className="mt-1 text-xs text-slate-400 tabular-nums">
                    {entry.scoredPredictions} scored{' '}
                    {entry.scoredPredictions === 1 ? 'prediction' : 'predictions'}
                  </p>
                </div>
              ))}
            </section>
          )}

          {/* Full Standings Table */}
          <section
            aria-label="Full standings"
            className="rounded-2xl border border-slate-800/90 bg-[#0D1424] overflow-hidden shadow-lg"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800/80 bg-[#090F1D] text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    <th className="px-5 py-3.5">Rank</th>
                    <th className="px-5 py-3.5">Player</th>
                    <th className="px-5 py-3.5 text-right">Points</th>
                    <th className="px-5 py-3.5 text-right">Exact (10pt)</th>
                    <th className="px-5 py-3.5 text-right">Scored</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 text-sm">
                  {entries.map((entry) => (
                    <tr key={entry.userId} className="hover:bg-slate-900/40 transition-colors">
                      <td className="px-5 py-3.5 font-mono font-bold text-slate-300 tabular-nums">
                        #{entry.rank}
                      </td>
                      <td className="px-5 py-3.5 font-semibold text-white">{entry.name}</td>
                      <td className="px-5 py-3.5 text-right font-bold tabular-nums text-emerald-300">
                        {entry.totalPoints}
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums text-slate-300">
                        {entry.correctPredictions}
                      </td>
                      <td className="px-5 py-3.5 text-right tabular-nums text-slate-400">
                        {entry.scoredPredictions}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {pagination.total > pagination.limit && (
              <div className="flex items-center justify-between border-t border-slate-800/80 px-5 py-3.5 text-xs text-slate-400">
                <span>
                  Showing {pagination.offset + 1}–{pagination.offset + entries.length} of{' '}
                  {pagination.total}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={pagination.offset === 0}
                    onClick={() =>
                      loadLeaderboard(Math.max(0, pagination.offset - pagination.limit))
                    }
                    className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 font-medium text-slate-200 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={!pagination.hasMore}
                    onClick={() => loadLeaderboard(pagination.offset + pagination.limit)}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 font-medium text-slate-200 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
