import { useCallback, useEffect, useState } from 'react';
import {
  BroadcastCard,
  EmptyState,
  ErrorBanner,
  SkeletonBlock,
  StatusBadge,
} from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { fetchLeaderboard } from '../services/leaderboardApi.js';

const PAGE_SIZE = 20;

const AVATAR_COLORS = [
  'from-amber-400 to-orange-500',
  'from-indigo-500 to-purple-600',
  'from-emerald-400 to-teal-600',
  'from-sky-400 to-blue-600',
  'from-rose-400 to-pink-600',
];

function getInitials(name = '') {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || 'F'
  );
}

export default function LeaderboardPage() {
  const { user } = useAuth();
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
    <div className="space-y-5 sm:space-y-6">
      <BroadcastCard
        aria-label="Leaderboard header"
        className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4"
      >
        <div>
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#5B3DF5]">
            Fan Standings · Live
          </span>
          <h1 className="font-display font-bold text-2xl sm:text-3xl text-slate-900 mt-0.5">
            🏆 Prediction Leaderboard
          </h1>
          <p className="text-xs sm:text-sm font-medium text-slate-500 mt-0.5">
            Ranked by total points, exact predictions, and scoring efficiency.
          </p>
        </div>

        <button
          type="button"
          onClick={() => loadLeaderboard(pagination.offset)}
          disabled={loading}
          className="btn-tactile self-start sm:self-auto rounded-2xl bg-[#5B3DF5] hover:bg-indigo-700 px-4 py-2 text-xs font-extrabold text-white shadow-[0_4px_0_#4328D4] disabled:opacity-60 cursor-pointer"
        >
          {loading ? 'Refreshing...' : '🔄 Refresh'}
        </button>
      </BroadcastCard>

      {loading && (
        <div className="space-y-4" aria-busy="true" aria-label="Loading leaderboard">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <SkeletonBlock className="h-32" />
            <SkeletonBlock className="h-32" />
            <SkeletonBlock className="h-32" />
          </div>
          <SkeletonBlock className="h-64" />
        </div>
      )}

      {!loading && error && (
        <ErrorBanner
          title="Unable to load leaderboard"
          message={error}
          onRetry={() => loadLeaderboard(pagination.offset)}
        />
      )}

      {!loading && !error && entries.length === 0 && (
        <EmptyState
          title="No scored predictions yet"
          description="Submit over predictions and wait for an over to complete to appear on the leaderboard."
        />
      )}

      {!loading && !error && entries.length > 0 && (
        <>
          {topThree.length > 0 && (
            <section aria-label="Top performers" className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {topThree.map((entry, idx) => {
                const isMe = user?.id && entry.userId === user.id;
                const medal = idx === 0 ? '🏆' : idx === 1 ? '🥈' : '🥉';
                const cardBg =
                  idx === 0
                    ? 'bg-gradient-to-br from-amber-50 via-yellow-50 to-orange-50 border-amber-300'
                    : 'bg-white border-slate-200';
                const avatarGrad = AVATAR_COLORS[idx % AVATAR_COLORS.length];

                return (
                  <div
                    key={entry.userId}
                    className={`rounded-3xl border-2 p-5 shadow-sm flex items-center justify-between gap-3 ${cardBg} ${
                      isMe ? 'ring-2 ring-emerald-400' : ''
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="relative shrink-0">
                        <div
                          className={`w-12 h-12 rounded-2xl bg-gradient-to-br ${avatarGrad} text-white font-display font-bold text-base flex items-center justify-center shadow-sm ring-2 ring-white`}
                        >
                          {getInitials(entry.name)}
                        </div>
                        <span
                          className={`absolute -top-2 -left-2 w-6 h-6 rounded-full font-display font-bold text-[11px] flex items-center justify-center border-2 border-white shadow-xs ${
                            idx === 0
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-slate-200 text-slate-800'
                          }`}
                        >
                          #{entry.rank}
                        </span>
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-display font-bold text-base text-slate-900 truncate">
                            {entry.name}
                          </span>
                          {isMe && <StatusBadge variant="live">YOU</StatusBadge>}
                        </div>
                        <p className="text-xs font-semibold text-slate-500 mt-0.5 tabular-nums">
                          {entry.scoredPredictions} scored &middot; {entry.correctPredictions} exact
                        </p>
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-xl">{medal}</div>
                      <div className="font-display font-bold text-xl text-[#5B3DF5] tabular-nums">
                        {entry.totalPoints}{' '}
                        <span className="text-[11px] font-sans font-bold text-slate-500">pts</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          {/* Full Standings Table */}
          <BroadcastCard aria-label="Full standings" className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50/90 border-b border-slate-200/80 text-[11px] font-extrabold uppercase tracking-wider text-slate-400">
                    <th className="py-3.5 px-4 sm:px-6">Rank</th>
                    <th className="py-3.5 px-4">Fan</th>
                    <th className="py-3.5 px-4 text-right">Points</th>
                    <th className="py-3.5 px-4 text-right">Exact (10pt)</th>
                    <th className="py-3.5 px-4 sm:px-6 text-right">Scored</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {entries.map((entry, idx) => {
                    const isMe = user?.id && entry.userId === user.id;
                    const avatarGrad = AVATAR_COLORS[idx % AVATAR_COLORS.length];
                    return (
                      <tr
                        key={entry.userId}
                        className={`transition-colors ${
                          isMe ? 'bg-emerald-50/70 font-bold' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="py-3.5 px-4 sm:px-6 font-display font-bold text-slate-700 tabular-nums">
                          #{entry.rank}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`w-8 h-8 shrink-0 rounded-xl bg-gradient-to-br ${avatarGrad} text-white font-display font-bold text-xs flex items-center justify-center`}
                            >
                              {getInitials(entry.name)}
                            </span>
                            <span className="text-slate-900 font-bold">{entry.name}</span>
                            {isMe && <StatusBadge variant="live">YOU</StatusBadge>}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 text-right font-display font-bold text-base text-[#5B3DF5] tabular-nums">
                          {entry.totalPoints}
                        </td>
                        <td className="py-3.5 px-4 text-right text-slate-600 font-semibold tabular-nums">
                          {entry.correctPredictions}
                        </td>
                        <td className="py-3.5 px-4 sm:px-6 text-right text-slate-600 font-semibold tabular-nums">
                          {entry.scoredPredictions}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {pagination.total > pagination.limit && (
              <div className="flex items-center justify-between border-t border-slate-100 px-5 py-3.5 text-xs font-semibold text-slate-500">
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
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-700 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={!pagination.hasMore}
                    onClick={() => loadLeaderboard(pagination.offset + pagination.limit)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 font-bold text-slate-700 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </BroadcastCard>
        </>
      )}
    </div>
  );
}
