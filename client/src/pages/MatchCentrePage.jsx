import { useCallback, useEffect, useRef, useState } from 'react';
import MatchHeader from '../components/MatchHeader.jsx';
import LiveScoreboard from '../components/LiveScoreboard.jsx';
import MatchStats from '../components/MatchStats.jsx';
import BallFeed from '../components/BallFeed.jsx';
import { useMatchSocket } from '../hooks/useMatchSocket.js';
import {
  fetchAllBallsSince,
  fetchMatchById,
  fetchMatches,
} from '../services/matchApi.js';
import { calculateRunRate, formatOvers } from '../utils/cricketFormatters.js';

export default function MatchCentrePage({
  preferredMatchId = null,
  onMatchSelected,
  onLiveStatusChange,
}) {
  const [matches, setMatches] = useState([]);
  const [selectedMatchId, setSelectedMatchId] = useState(preferredMatchId);
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]); // Newest first for display
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const lastSeqRef = useRef(0);
  const seenSeqsRef = useRef(new Set());

  const loadInitialData = useCallback(
    async (requestedId = null) => {
      setLoading(true);
      setError('');

      try {
        const availableMatches = await fetchMatches();
        setMatches(availableMatches);

        if (availableMatches.length === 0) {
          setSelectedMatchId(null);
          setMatch(null);
          setBalls([]);
          lastSeqRef.current = 0;
          seenSeqsRef.current = new Set();
          if (typeof onLiveStatusChange === 'function') onLiveStatusChange(false);
          return;
        }

        const target =
          availableMatches.find((m) => m.id === requestedId) ||
          availableMatches.find((m) => m.id === 'demo') ||
          availableMatches[0];

        setSelectedMatchId(target.id);
        if (typeof onMatchSelected === 'function') onMatchSelected(target.id);
        if (typeof onLiveStatusChange === 'function') {
          onLiveStatusChange(target.status === 'LIVE');
        }

        const [matchDetails, historyBalls] = await Promise.all([
          fetchMatchById(target.id),
          fetchAllBallsSince(target.id, 0),
        ]);

        const seen = new Set();
        const dedupedAsc = [];
        for (const b of historyBalls) {
          if (!seen.has(b.sequenceNumber)) {
            seen.add(b.sequenceNumber);
            dedupedAsc.push(b);
          }
        }

        const maxSeq =
          dedupedAsc.length > 0
            ? dedupedAsc[dedupedAsc.length - 1].sequenceNumber
            : matchDetails?.scoreboard?.lastSequence || 0;

        seenSeqsRef.current = seen;
        lastSeqRef.current = maxSeq;

        setMatch(matchDetails);
        setBalls([...dedupedAsc].reverse());
      } catch (err) {
        setError(err?.message || 'Failed to load live match data');
      } finally {
        setLoading(false);
      }
    },
    [onLiveStatusChange, onMatchSelected]
  );

  useEffect(() => {
    loadInitialData(preferredMatchId);
  }, [loadInitialData, preferredMatchId]);

  const handleIncomingBall = useCallback((ball) => {
    if (!ball || typeof ball.sequenceNumber !== 'number') {
      return;
    }

    if (seenSeqsRef.current.has(ball.sequenceNumber)) {
      return;
    }
    seenSeqsRef.current.add(ball.sequenceNumber);

    if (ball.sequenceNumber > lastSeqRef.current) {
      lastSeqRef.current = ball.sequenceNumber;
    }

    setBalls((prev) => [ball, ...prev]);

    setMatch((prevMatch) => {
      if (!prevMatch || prevMatch.id !== ball.matchId) {
        return prevMatch;
      }

      const prevBoard = prevMatch.scoreboard;
      if (ball.sequenceNumber <= prevBoard.lastSequence) {
        return prevMatch;
      }

      // If innings changed, sync full match state once from backend
      if (ball.innings !== prevBoard.innings) {
        fetchMatchById(ball.matchId)
          .then((fresh) => setMatch(fresh))
          .catch(() => {});
      }

      const baseRuns = ball.innings !== prevBoard.innings ? 0 : prevBoard.totalRuns;
      const baseWickets = ball.innings !== prevBoard.innings ? 0 : prevBoard.wickets;
      const baseLegal = ball.innings !== prevBoard.innings ? 0 : prevBoard.legalBalls;
      const baseExtras = ball.innings !== prevBoard.innings ? 0 : prevBoard.extras;

      const nextRuns = baseRuns + (ball.runs || 0) + (ball.extras || 0);
      const nextWickets = baseWickets + (ball.isWicket ? 1 : 0);
      const nextLegal = baseLegal + (ball.isLegal ? 1 : 0);
      const nextExtras = baseExtras + (ball.extras || 0);

      return {
        ...prevMatch,
        scoreboard: {
          ...prevBoard,
          innings: ball.innings,
          totalRuns: nextRuns,
          wickets: nextWickets,
          legalBalls: nextLegal,
          overs: formatOvers(nextLegal),
          extras: nextExtras,
          runRate: Number(calculateRunRate(nextRuns, nextLegal)),
          lastSequence: ball.sequenceNumber,
          striker: ball.batter,
          bowler: ball.bowler,
        },
      };
    });
  }, []);

  const handleReconnected = useCallback(() => {
    if (!selectedMatchId) return;
    fetchMatchById(selectedMatchId)
      .then((fresh) => setMatch(fresh))
      .catch(() => {});
  }, [selectedMatchId]);

  const { connectionState, reconnectAttempt, reconnectNow } = useMatchSocket({
    matchId: selectedMatchId,
    enabled: Boolean(selectedMatchId) && !loading && !error,
    lastSeqRef,
    onBall: handleIncomingBall,
    onReconnected: handleReconnected,
  });

  return (
    <>
      {loading && (
        <div className="space-y-6" aria-busy="true" aria-label="Loading match centre">
          <div className="h-28 rounded-2xl border border-slate-800 bg-slate-900/60 animate-pulse" />
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 space-y-6">
              <div className="h-64 rounded-2xl border border-slate-800 bg-slate-900/60 animate-pulse" />
              <div className="h-28 rounded-2xl border border-slate-800 bg-slate-900/60 animate-pulse" />
            </div>
            <div className="lg:col-span-5 h-96 rounded-2xl border border-slate-800 bg-slate-900/60 animate-pulse" />
          </div>
        </div>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-6 sm:p-8 text-center"
        >
          <h2 className="text-lg font-semibold text-rose-200">
            Unable to load live match data
          </h2>
          <p className="mt-2 text-sm text-rose-300/90">{error}</p>
          <button
            type="button"
            onClick={() => loadInitialData(selectedMatchId)}
            className="mt-5 inline-flex items-center rounded-lg border border-rose-400/40 bg-rose-500/20 px-4 py-2 text-sm font-semibold text-rose-100 hover:bg-rose-500/30 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-400"
          >
            Retry Connection
          </button>
        </div>
      )}

      {!loading && !error && !match && (
        <div className="rounded-2xl border border-slate-800 bg-[#0D1424] p-10 text-center">
          <h2 className="text-lg font-semibold text-white">No matches available</h2>
          <p className="mt-2 text-sm text-slate-400">
            There are currently no active or upcoming matches in the database.
          </p>
          <button
            type="button"
            onClick={() => loadInitialData()}
            className="mt-5 rounded-lg border border-slate-700 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-emerald-400"
          >
            Refresh Matches
          </button>
        </div>
      )}

      {!loading && !error && match && (
        <div className="space-y-6">
          <MatchHeader
            matches={matches}
            selectedMatch={match}
            onSelectMatch={(id) => loadInitialData(id)}
            connectionState={connectionState}
            reconnectAttempt={reconnectAttempt}
            onReconnect={reconnectNow}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-6">
              <LiveScoreboard match={match} />
              <MatchStats
                balls={balls}
                lastSequence={match.scoreboard?.lastSequence || 0}
              />
            </div>

            <div className="lg:col-span-5">
              <BallFeed balls={balls} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
