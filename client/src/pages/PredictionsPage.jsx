import { useCallback, useEffect, useRef, useState } from 'react';
import AuthPanel from '../components/AuthPanel.jsx';
import ConnectionStatus from '../components/ConnectionStatus.jsx';
import {
  BroadcastCard,
  EmptyState,
  ErrorBanner,
  SkeletonBlock,
  StatusBadge,
} from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useMatchSocket } from '../hooks/useMatchSocket.js';
import { fetchBallsSince, fetchMatchById, fetchMatches } from '../services/matchApi.js';
import { fetchMatchPredictions, submitPrediction } from '../services/predictionApi.js';
import { formatOvers } from '../utils/cricketFormatters.js';

const BUCKETS = [
  { value: '0-5', label: '0–5 Runs', hint: 'Tight / wicket over', icon: '🛡️' },
  { value: '6-10', label: '6–10 Runs', hint: 'Steady scoring', icon: '⚡' },
  { value: '11+', label: '11+ Runs', hint: 'Big boundary over', icon: '🔥' },
];

function overKey(cycle, innings, over) {
  return `${cycle ?? 1}:${innings}:${over}`;
}

function isOverLocked({ board, totalOvers, cycle, innings, over, startedOvers }) {
  const activeCycle = board?.cycle ?? 1;
  const activeInnings = board?.innings ?? 1;

  if (cycle < activeCycle) return true;
  if (innings < activeInnings) return true;

  if (innings === activeInnings) {
    const currentOver = Math.floor((board?.legalBalls || 0) / 6);
    if (over < currentOver) return true;
    if (board?.wickets >= 10 || board?.legalBalls >= totalOvers * 6) return true;
  }

  return startedOvers.has(overKey(cycle, innings, over));
}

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

  const [startedOvers, setStartedOvers] = useState(() => new Set());
  const [innings, setInnings] = useState(1);
  const [over, setOver] = useState(1);
  const [bucket, setBucket] = useState('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');

  const lastSeqRef = useRef(0);
  const seenSeqsRef = useRef(new Set());

  const loadPredictions = useCallback(
    async (matchIdToLoad) => {
      const targetId = matchIdToLoad || selectedMatchId;
      if (!isAuthenticated || !token || !targetId) {
        setPredictions([]);
        return;
      }

      setPredsLoading(true);
      setPredsError('');

      try {
        const data = await fetchMatchPredictions(targetId, token);
        setPredictions(data.predictions || []);
      } catch (err) {
        if (!handleAuthError(err)) {
          setPredsError(err?.message || 'Failed to load your predictions');
        }
      } finally {
        setPredsLoading(false);
      }
    },
    [handleAuthError, isAuthenticated, selectedMatchId, token]
  );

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
        const board = details.scoreboard;
        const lastSeq = board?.lastSequence || 0;
        lastSeqRef.current = lastSeq;

        const recentSince = Math.max(0, lastSeq - 20);
        const recentRes = await fetchBallsSince(target.id, recentSince, 25);
        const started = new Set();
        const seen = new Set();
        for (const b of recentRes.balls || []) {
          seen.add(b.sequenceNumber);
          started.add(overKey(b.cycle ?? board?.cycle ?? 1, b.innings, b.over));
        }
        seenSeqsRef.current = seen;
        setStartedOvers(started);
        setMatch(details);

        if (board) {
          setInnings(board.innings);
          const currentOver = Math.floor((board.legalBalls || 0) / 6);
          const total = details.totalOvers || 20;
          const nextOpen = Array.from({ length: total }, (_, idx) => idx).find(
            (idx) =>
              idx >= currentOver &&
              !started.has(overKey(board.cycle ?? 1, board.innings, idx))
          );
          setOver(nextOpen !== undefined ? nextOpen : Math.min(currentOver + 1, total - 1));
        }
      } catch (err) {
        setMatchError(err?.message || 'Failed to load match context');
      } finally {
        setMatchLoading(false);
      }
    },
    [onMatchSelected]
  );

  useEffect(() => {
    loadMatchContext(preferredMatchId);
  }, [loadMatchContext, preferredMatchId]);

  useEffect(() => {
    if (selectedMatchId && isAuthenticated) {
      loadPredictions(selectedMatchId);
    } else {
      setPredictions([]);
    }
  }, [isAuthenticated, loadPredictions, selectedMatchId]);

  const handleIncomingBall = useCallback(
    (ball) => {
      if (!ball || typeof ball.sequenceNumber !== 'number') return;
      if (seenSeqsRef.current.has(ball.sequenceNumber)) return;
      seenSeqsRef.current.add(ball.sequenceNumber);

      if (ball.sequenceNumber > lastSeqRef.current) {
        lastSeqRef.current = ball.sequenceNumber;
      }

      const ballCycle = ball.cycle ?? 1;
      setStartedOvers((prev) => {
        const key = overKey(ballCycle, ball.innings, ball.over);
        if (prev.has(key)) return prev;
        const next = new Set(prev);
        next.add(key);
        return next;
      });

      setMatch((prevMatch) => {
        if (!prevMatch || prevMatch.id !== ball.matchId) return prevMatch;
        const prevBoard = prevMatch.scoreboard;
        if (ball.sequenceNumber <= prevBoard.lastSequence) return prevMatch;

        const inningsOrCycleChanged =
          ball.innings !== prevBoard.innings || ballCycle !== (prevBoard.cycle ?? 1);

        const baseRuns = inningsOrCycleChanged ? 0 : prevBoard.totalRuns;
        const baseWickets = inningsOrCycleChanged ? 0 : prevBoard.wickets;
        const baseLegal = inningsOrCycleChanged ? 0 : prevBoard.legalBalls;
        const baseExtras = inningsOrCycleChanged ? 0 : prevBoard.extras;

        const nextRuns = baseRuns + (ball.runs || 0) + (ball.extras || 0);
        const nextWickets = baseWickets + (ball.isWicket ? 1 : 0);
        const nextLegal = baseLegal + (ball.isLegal ? 1 : 0);
        const nextExtras = baseExtras + (ball.extras || 0);

        if (inningsOrCycleChanged) {
          setInnings(ball.innings);
        }

        if ((ball.isLegal && nextLegal % 6 === 0) || inningsOrCycleChanged) {
          loadPredictions(ball.matchId);
        }

        return {
          ...prevMatch,
          scoreboard: {
            ...prevBoard,
            cycle: ballCycle,
            innings: ball.innings,
            totalRuns: nextRuns,
            wickets: nextWickets,
            legalBalls: nextLegal,
            overs: formatOvers(nextLegal),
            extras: nextExtras,
            lastSequence: ball.sequenceNumber,
          },
        };
      });
    },
    [loadPredictions]
  );

  const handleReconnected = useCallback(() => {
    if (!selectedMatchId) return;
    loadMatchContext(selectedMatchId);
    if (isAuthenticated) {
      loadPredictions(selectedMatchId);
    }
  }, [isAuthenticated, loadMatchContext, loadPredictions, selectedMatchId]);

  const { connectionState, reconnectAttempt, reconnectNow } = useMatchSocket({
    matchId: selectedMatchId,
    enabled: Boolean(selectedMatchId) && !matchLoading && !matchError,
    lastSeqRef,
    onBall: handleIncomingBall,
    onReconnected: handleReconnected,
  });

  useEffect(() => {
    if (!match?.scoreboard) return;
    const board = match.scoreboard;
    const total = match.totalOvers || 20;
    const activeCycle = board.cycle ?? 1;

    if (
      isOverLocked({
        board,
        totalOvers: total,
        cycle: activeCycle,
        innings,
        over,
        startedOvers,
      })
    ) {
      const nextOpen = Array.from({ length: total }, (_, idx) => idx).find(
        (idx) =>
          !isOverLocked({
            board,
            totalOvers: total,
            cycle: activeCycle,
            innings,
            over: idx,
            startedOvers,
          })
      );
      if (nextOpen !== undefined && nextOpen !== over) {
        setOver(nextOpen);
      }
    }
  }, [innings, match, over, startedOvers]);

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
        `Prediction locked for Innings ${res.prediction.innings}, Over ${res.prediction.over + 1} (${res.prediction.bucket})!`
      );
      await loadPredictions(selectedMatchId);
    } catch (err) {
      if (!handleAuthError(err)) {
        setSubmitError(err?.message || 'Failed to submit prediction');
        if (err?.status === 409) {
          loadMatchContext(selectedMatchId);
        }
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (matchLoading) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading predictions">
        <SkeletonBlock className="h-28" />
        <SkeletonBlock className="h-72" />
      </div>
    );
  }

  if (matchError) {
    return (
      <ErrorBanner
        title="Unable to load match context"
        message={matchError}
        onRetry={() => loadMatchContext(selectedMatchId)}
      />
    );
  }

  if (!match) {
    return (
      <EmptyState
        title="No matches available"
        description="Predictions require an active or upcoming match."
      />
    );
  }

  const scoredPreds = predictions.filter((p) => p.status === 'SCORED');
  const myTotalPoints = scoredPreds.reduce((sum, p) => sum + (p.pointsAwarded || 0), 0);
  const myExactHits = scoredPreds.filter((p) => p.pointsAwarded === 10).length;

  const board = match.scoreboard;
  const activeCycle = board?.cycle ?? 1;
  const totalOvers = match.totalOvers || 20;
  const overOptions = Array.from({ length: totalOvers }, (_, idx) => idx);
  const selectedOverLocked = isOverLocked({
    board,
    totalOvers,
    cycle: activeCycle,
    innings,
    over,
    startedOvers,
  });

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Vibrant Gradient Header Banner */}
      <section
        aria-label="Prediction match context"
        className="rounded-3xl bg-gradient-to-r from-[#5B3DF5] to-violet-600 p-5 sm:p-6 text-white shadow-[0_12px_30px_-8px_rgba(91,61,245,0.35)] flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <span className="px-2.5 py-0.5 rounded-full bg-[#B8F135] text-slate-900 text-[11px] font-extrabold uppercase tracking-wider">
            Over Predictions · {match.status}
          </span>
          <h1 className="font-display font-bold text-2xl sm:text-3xl mt-1.5">
            {match.teamA} vs {match.teamB}
          </h1>
          <p className="text-xs sm:text-sm text-indigo-100 mt-1 tabular-nums">
            Innings {board?.innings ?? 1}:{' '}
            <strong className="text-white">
              {board?.totalRuns ?? 0}/{board?.wickets ?? 0}
            </strong>{' '}
            ({board?.overs ?? '0.0'} / {totalOvers} ov) · Exact ={' '}
            <strong className="text-[#B8F135]">+10 pts</strong>, Adjacent ={' '}
            <strong className="text-amber-300">+3 pts</strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <ConnectionStatus
            connectionState={connectionState}
            reconnectAttempt={reconnectAttempt}
            onReconnect={reconnectNow}
          />
          {isAuthenticated && (
            <div className="bg-white/15 backdrop-blur-md px-4 py-2.5 rounded-2xl border border-white/20 text-right">
              <div className="text-[10px] font-extrabold uppercase text-indigo-200">
                Your Score
              </div>
              <div className="font-display font-bold text-xl sm:text-2xl text-[#B8F135] tabular-nums">
                {myTotalPoints} PTS
              </div>
            </div>
          )}
        </div>
      </section>

      {!isAuthenticated ? (
        <AuthPanel
          title="Sign in to Predict Overs"
          subtitle="Exact bucket: 10 pts · Adjacent bucket: 3 pts"
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
          {/* Prediction Form */}
          <BroadcastCard aria-label="Submit over prediction" className="lg:col-span-6 p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="font-display font-bold text-xl text-slate-900">
                🎯 Predict Next Over
              </h2>
              <p className="text-xs sm:text-sm font-medium text-slate-500 mt-0.5">
                Locks automatically when the first delivery of the target over is bowled.
              </p>
            </div>

            {user?.role !== 'FAN' ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs font-bold text-amber-800">
                Signed in as <strong>{user?.role}</strong>. Only <strong>FAN</strong> accounts can
                submit over predictions.
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="pred-innings"
                      className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-1.5"
                    >
                      Innings
                    </label>
                    <select
                      id="pred-innings"
                      value={innings}
                      onChange={(e) => setInnings(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border-2 border-slate-200 font-bold text-sm text-slate-800 focus:border-[#5B3DF5] focus:outline-none"
                    >
                      <option value={1} disabled={(board?.innings ?? 1) > 1}>
                        Innings 1 {(board?.innings ?? 1) > 1 ? '(Done)' : ''}
                      </option>
                      <option value={2}>Innings 2</option>
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="pred-over"
                      className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-1.5"
                    >
                      Target Over
                    </label>
                    <select
                      id="pred-over"
                      value={over}
                      onChange={(e) => setOver(Number(e.target.value))}
                      className="w-full px-3.5 py-2.5 rounded-2xl bg-slate-50 border-2 border-slate-200 font-bold text-sm text-slate-800 focus:border-[#5B3DF5] focus:outline-none"
                    >
                      {overOptions.map((idx) => {
                        const locked = isOverLocked({
                          board,
                          totalOvers,
                          cycle: activeCycle,
                          innings,
                          over: idx,
                          startedOvers,
                        });
                        return (
                          <option key={idx} value={idx} disabled={locked}>
                            Over {idx + 1} {locked ? '(Started/Done)' : '(Upcoming)'}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-extrabold uppercase tracking-wider text-slate-500 mb-2">
                    Choose Runs Bucket
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {BUCKETS.map((b) => {
                      const active = bucket === b.value;
                      return (
                        <button
                          key={b.value}
                          type="button"
                          onClick={() => setBucket(b.value)}
                          className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#5B3DF5] ${
                            active
                              ? 'border-[#10B981] bg-emerald-50/85 ring-2 ring-emerald-200 shadow-xs'
                              : 'border-slate-200 bg-slate-50/70 hover:border-indigo-300'
                          }`}
                        >
                          <div className="text-lg mb-1">{b.icon}</div>
                          <div className="font-display font-bold text-base text-slate-900">
                            {b.label}
                          </div>
                          <div
                            className={`text-xs mt-0.5 font-semibold ${
                              active ? 'text-emerald-700' : 'text-slate-500'
                            }`}
                          >
                            {b.hint}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {submitError && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700"
                  >
                    {submitError}
                  </div>
                )}

                {submitSuccess && (
                  <div
                    role="status"
                    className="rounded-2xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-800"
                  >
                    {submitSuccess}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || selectedOverLocked}
                  className="btn-tactile w-full py-3.5 px-6 rounded-2xl bg-gradient-to-r from-emerald-500 to-[#10B981] text-white font-display font-bold text-base tracking-wide shadow-[0_5px_0_#059669,0_10px_20px_rgba(16,185,129,0.28)] hover:brightness-105 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>🔒</span>
                  <span>
                    {submitting
                      ? 'Locking...'
                      : selectedOverLocked
                        ? 'Over Already Started'
                        : 'Lock Prediction'}
                  </span>
                </button>
              </form>
            )}
          </BroadcastCard>

          {/* My Predictions List */}
          <BroadcastCard aria-label="Your predictions" className="lg:col-span-6 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
              <div>
                <h2 className="font-display font-bold text-xl text-slate-900">Your Predictions</h2>
                <p className="text-xs font-medium text-slate-500">
                  Scored automatically when each over completes
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <StatusBadge variant="live">{myTotalPoints} pts</StatusBadge>
                <StatusBadge variant="ai">{myExactHits} exact</StatusBadge>
                <StatusBadge variant="neutral">{predictions.length} total</StatusBadge>
              </div>
            </div>

            {predsLoading && (
              <div className="py-10 text-center text-sm font-medium text-slate-500">
                Loading your predictions...
              </div>
            )}

            {!predsLoading && predsError && (
              <ErrorBanner message={predsError} onRetry={() => loadPredictions(selectedMatchId)} />
            )}

            {!predsLoading && !predsError && predictions.length === 0 && (
              <div className="py-12 text-center text-sm font-medium text-slate-500">
                You have not submitted any predictions for this match yet.
              </div>
            )}

            {!predsLoading && !predsError && predictions.length > 0 && (
              <div className="space-y-3 max-h-[480px] overflow-y-auto pr-1 kb-scroll">
                {predictions.map((pred) => {
                  const isScored = pred.status === 'SCORED';
                  return (
                    <div
                      key={pred.id}
                      className={`p-4 rounded-2xl border flex items-center justify-between gap-3 ${
                        isScored
                          ? 'border-slate-200 bg-slate-50/75'
                          : 'border-indigo-200 bg-indigo-50/50'
                      }`}
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display font-bold text-sm sm:text-base text-slate-900">
                            Innings {pred.innings} &middot; Over {pred.over + 1}
                          </span>
                          <StatusBadge variant={isScored ? 'live' : 'warning'}>
                            {pred.status}
                          </StatusBadge>
                        </div>
                        <p className="text-xs font-medium text-slate-500 mt-1">
                          Predicted: <strong className="text-slate-800">{pred.bucket}</strong>
                          {isScored && (
                            <>
                              {' '}
                              &middot; Actual:{' '}
                              <strong className="text-slate-700">
                                {pred.actualRuns} runs ({pred.actualBucket})
                              </strong>
                            </>
                          )}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        {isScored ? (
                          <span
                            className={`px-3 py-1 rounded-xl font-display font-bold text-sm shadow-xs ${
                              pred.pointsAwarded > 0
                                ? 'bg-emerald-500 text-white'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            +{pred.pointsAwarded} pts
                          </span>
                        ) : (
                          <span className="px-3 py-1 rounded-xl bg-white border border-indigo-200 text-[#5B3DF5] font-bold text-xs">
                            ⏳ Pending
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </BroadcastCard>
        </div>
      )}
    </div>
  );
}
