import { useCallback, useEffect, useState } from 'react';
import AuthPanel from '../components/AuthPanel.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { fetchMatchById, fetchMatches } from '../services/matchApi.js';
import { fetchMatchPredictions, submitPrediction } from '../services/predictionApi.js';

const BUCKETS = [
  { value: '0-5', label: '0–5 Runs', hint: 'Tight / wicket over' },
  { value: '6-10', label: '6–10 Runs', hint: 'Steady scoring' },
  { value: '11+', label: '11+ Runs', hint: 'Big boundary over' },
];

export default function PredictionsPage({ preferredMatchId = null, onMatchSelected }) {
  const { isAuthenticated, token, user, handleAuthError } = useAuth();

  const [matches, setMatches] = useState([]);
  const [selectedMatchId, setSelectedMatchId] = useState(preferredMatchId);
  const [match, setMatch] = useState(null);
  const [matchLoading, setMatchLoading] = useState(true);
  const [matchError, setMatchError] = useState('');

  const [predictions, setPredictions] = useState([]);
  const [predsLoading, setPredsLoading] = useState(false);
  const [predsError, setPredsError] = useState('');

  const [innings, setInnings] = useState(1);
  const [over, setOver] = useState(1);
  const [bucket, setBucket] = useState('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');

  const loadMatchContext = useCallback(
    async (requestedId = null) => {
      setMatchLoading(true);
      setMatchError('');

      try {
        const available = await fetchMatches();
        setMatches(available);

        if (available.length === 0) {
          setSelectedMatchId(null);
          setMatch(null);
          return;
        }

        const target =
          available.find((m) => m.id === requestedId) ||
          available.find((m) => m.id === 'demo') ||
          available[0];

        setSelectedMatchId(target.id);
        if (typeof onMatchSelected === 'function') onMatchSelected(target.id);

        const details = await fetchMatchById(target.id);
        setMatch(details);

        const board = details.scoreboard;
        if (board) {
          setInnings(board.innings);
          const currentOver = Math.floor((board.legalBalls || 0) / 6);
          const suggestedOver = Math.min(currentOver + 1, Math.max(0, details.totalOvers - 1));
          setOver(suggestedOver);
        }
      } catch (err) {
        setMatchError(err?.message || 'Failed to load match context');
      } finally {
        setMatchLoading(false);
      }
    },
    [onMatchSelected]
  );

  const loadPredictions = useCallback(async () => {
    if (!isAuthenticated || !token || !selectedMatchId) {
      setPredictions([]);
      return;
    }

    setPredsLoading(true);
    setPredsError('');

    try {
      const data = await fetchMatchPredictions(selectedMatchId, token);
      setPredictions(data.predictions || []);
    } catch (err) {
      if (!handleAuthError(err)) {
        setPredsError(err?.message || 'Failed to load your predictions');
      }
    } finally {
      setPredsLoading(false);
    }
  }, [handleAuthError, isAuthenticated, selectedMatchId, token]);

  useEffect(() => {
    loadMatchContext(preferredMatchId);
  }, [loadMatchContext, preferredMatchId]);

  useEffect(() => {
    loadPredictions();
  }, [loadPredictions]);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!selectedMatchId || !token) return;

    setSubmitError('');
    setSubmitSuccess('');
    setSubmitting(true);

    try {
      const res = await submitPrediction(
        selectedMatchId,
        {
          innings: Number(innings),
          over: Number(over),
          bucket,
        },
        token
      );
      setSubmitSuccess(
        `Prediction locked for Innings ${res.prediction.innings}, Over ${res.prediction.over + 1} (${res.prediction.bucket}).`
      );
      await Promise.all([loadPredictions(), loadMatchContext(selectedMatchId)]);
    } catch (err) {
      if (!handleAuthError(err)) {
        setSubmitError(err?.message || 'Failed to submit prediction');
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (matchLoading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading predictions">
        <div className="h-28 rounded-2xl border border-slate-800 bg-slate-900/60 animate-pulse" />
        <div className="h-72 rounded-2xl border border-slate-800 bg-slate-900/60 animate-pulse" />
      </div>
    );
  }

  if (matchError) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 text-center"
      >
        <p className="text-sm font-medium text-rose-200">{matchError}</p>
        <button
          type="button"
          onClick={() => loadMatchContext(selectedMatchId)}
          className="mt-4 rounded-lg border border-rose-400/40 bg-rose-500/20 px-4 py-2 text-xs font-semibold text-rose-100 hover:bg-rose-500/30"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!match) {
    return (
      <div className="rounded-2xl border border-slate-800 bg-[#0D1424] p-10 text-center">
        <h1 className="text-lg font-semibold text-white">No matches available</h1>
        <p className="mt-2 text-sm text-slate-400">
          Predictions require an active or upcoming match.
        </p>
      </div>
    );
  }

  const board = match.scoreboard;
  const currentOverIndex = Math.floor((board?.legalBalls || 0) / 6);
  const totalOvers = match.totalOvers || 20;
  const overOptions = Array.from({ length: totalOvers }, (_, idx) => idx);

  return (
    <div className="space-y-6">
      {/* Match Context Banner */}
      <section
        aria-label="Prediction match context"
        className="rounded-2xl border border-slate-800/90 bg-[#0D1424] p-5 sm:p-6 shadow-lg flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            Over Predictions &middot; {match.status}
          </p>
          <h1 className="mt-1 text-xl sm:text-2xl font-bold text-white">
            {match.teamA} vs {match.teamB}
          </h1>
          <p className="mt-1 text-sm text-slate-300 tabular-nums">
            Innings {board?.innings ?? 1}:{' '}
            <span className="font-bold text-white">
              {board?.totalRuns ?? 0}/{board?.wickets ?? 0}
            </span>{' '}
            ({board?.overs ?? '0.0'} / {totalOvers} ov)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {matches.length > 1 && (
            <select
              aria-label="Select match for predictions"
              value={selectedMatchId || ''}
              onChange={(e) => loadMatchContext(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 focus-visible:outline-2 focus-visible:outline-emerald-400"
            >
              {matches.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => {
              loadMatchContext(selectedMatchId);
              loadPredictions();
            }}
            className="rounded-lg border border-slate-700 bg-slate-800/80 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors focus-visible:outline-2 focus-visible:outline-emerald-400"
          >
            Refresh
          </button>
        </div>
      </section>

      {!isAuthenticated ? (
        <AuthPanel
          title="Sign in to Predict Overs"
          subtitle="Exact bucket: 10 pts · Adjacent bucket: 3 pts"
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Prediction Form */}
          <section
            aria-label="Submit over prediction"
            className="lg:col-span-5 rounded-2xl border border-slate-800/90 bg-[#0D1424] p-5 sm:p-6 shadow-lg"
          >
            <h2 className="text-base font-bold text-white">Predict Next Over</h2>
            <p className="mt-1 text-xs text-slate-400">
              Submit before the first delivery of the target over. Exact = 10 pts, Adjacent = 3 pts.
            </p>

            {user?.role !== 'FAN' ? (
              <div className="mt-5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
                Signed in as <strong>{user?.role}</strong>. Only <strong>FAN</strong> accounts can
                submit over predictions.
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="pred-innings" className="block text-xs font-medium text-slate-300">
                      Innings
                    </label>
                    <select
                      id="pred-innings"
                      value={innings}
                      onChange={(e) => setInnings(Number(e.target.value))}
                      className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                    >
                      <option value={1}>Innings 1</option>
                      <option value={2}>Innings 2</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="pred-over" className="block text-xs font-medium text-slate-300">
                      Target Over
                    </label>
                    <select
                      id="pred-over"
                      value={over}
                      onChange={(e) => setOver(Number(e.target.value))}
                      className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2.5 text-sm text-white focus:border-emerald-400 focus:outline-none"
                    >
                      {overOptions.map((idx) => {
                        const isPastOrCurrent =
                          innings < (board?.innings ?? 1) ||
                          (innings === (board?.innings ?? 1) && idx <= currentOverIndex);
                        return (
                          <option key={idx} value={idx}>
                            Over {idx + 1} {isPastOrCurrent ? '(Started/Done)' : '(Upcoming)'}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-slate-300 mb-2">
                    Runs Bucket
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    {BUCKETS.map((b) => {
                      const active = bucket === b.value;
                      return (
                        <button
                          key={b.value}
                          type="button"
                          onClick={() => setBucket(b.value)}
                          className={`rounded-xl border p-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                            active
                              ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                              : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700'
                          }`}
                        >
                          <div className="text-sm font-bold">{b.label}</div>
                          <div className="mt-0.5 text-[11px] text-slate-400">{b.hint}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {submitError && (
                  <div
                    role="alert"
                    className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
                  >
                    {submitError}
                  </div>
                )}

                {submitSuccess && (
                  <div
                    role="status"
                    className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200"
                  >
                    {submitSuccess}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-60 disabled:cursor-not-allowed transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
                >
                  {submitting ? 'Submitting...' : 'Lock Prediction'}
                </button>
              </form>
            )}
          </section>

          {/* My Predictions List */}
          <section
            aria-label="Your predictions"
            className="lg:col-span-7 rounded-2xl border border-slate-800/90 bg-[#0D1424] p-5 sm:p-6 shadow-lg"
          >
            <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-800/80">
              <div>
                <h2 className="text-base font-bold text-white">Your Predictions</h2>
                <p className="text-xs text-slate-400">
                  Scored automatically when each over completes
                </p>
              </div>
              <span className="rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs font-medium tabular-nums text-slate-300">
                {predictions.length} total
              </span>
            </div>

            {predsLoading && (
              <div className="py-10 text-center text-sm text-slate-400">
                Loading your predictions...
              </div>
            )}

            {!predsLoading && predsError && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200"
              >
                {predsError}
              </div>
            )}

            {!predsLoading && !predsError && predictions.length === 0 && (
              <div className="py-12 text-center text-sm text-slate-400">
                You have not submitted any predictions for this match yet.
              </div>
            )}

            {!predsLoading && !predsError && predictions.length > 0 && (
              <div className="mt-4 space-y-2.5">
                {predictions.map((pred) => {
                  const isScored = pred.status === 'SCORED';
                  return (
                    <div
                      key={pred.id}
                      className="rounded-xl border border-slate-800/80 bg-[#090F1D] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-white">
                            Innings {pred.innings} &middot; Over {pred.over + 1}
                          </span>
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${
                              isScored
                                ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                                : 'border-amber-500/30 bg-amber-500/10 text-amber-300'
                            }`}
                          >
                            {pred.status}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-400">
                          Predicted:{' '}
                          <span className="font-semibold text-slate-200">{pred.bucket}</span>
                          {isScored && (
                            <>
                              {' '}
                              &middot; Actual:{' '}
                              <span className="font-semibold text-slate-200">
                                {pred.actualRuns} runs ({pred.actualBucket})
                              </span>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="text-left sm:text-right">
                        <span
                          className={`text-base font-bold tabular-nums ${
                            isScored && pred.pointsAwarded > 0
                              ? 'text-emerald-300'
                              : 'text-slate-400'
                          }`}
                        >
                          {isScored ? `+${pred.pointsAwarded} pts` : 'Pending'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
