import { useCallback, useEffect, useRef, useState } from 'react';
import MatchHeader from '../components/MatchHeader.jsx';
import LiveScoreboard from '../components/LiveScoreboard.jsx';
import MatchStats from '../components/MatchStats.jsx';
import BallFeed from '../components/BallFeed.jsx';
import AiCommentaryPanel from '../components/AiCommentaryPanel.jsx';
import { EmptyState, ErrorBanner, SkeletonBlock } from '../components/ui.jsx';
import { useMatchSocket } from '../hooks/useMatchSocket.js';
import { fetchInningsSummary, fetchMatchCommentary } from '../services/aiApi.js';
import {
  fetchAllBallsSince,
  fetchMatchById,
  fetchMatches,
} from '../services/matchApi.js';
import { calculateRunRate, formatOvers } from '../utils/cricketFormatters.js';
import {
  loadOfflineScoreboard,
  saveOfflineScoreboard,
} from '../utils/offlineScoreboardCache.js';

export default function MatchCentrePage({
  preferredMatchId = null,
  onMatchSelected,
  onLiveStatusChange,
}) {
  const [matches, setMatches] = useState([]);
  const [selectedMatchId, setSelectedMatchId] = useState(preferredMatchId);
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [burstBall, setBurstBall] = useState(null);
  const [commentary, setCommentary] = useState([]);
  const [inningsSummary, setInningsSummary] = useState(null);
  const [wicketAlert, setWicketAlert] = useState(null);
  const [pushEnabled, setPushEnabled] = useState(
    () => typeof Notification !== 'undefined' && Notification.permission === 'granted'
  );
  const [highlightedSeq, setHighlightedSeq] = useState(null);
  const highlightTimerRef = useRef(null);

  useEffect(
    () => () => {
      if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    },
    []
  );

  function handleSelectRecentBall(seq) {
    setHighlightedSeq(seq);
    if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
    highlightTimerRef.current = setTimeout(() => setHighlightedSeq(null), 1500);
  }
  const [commentaryLoading, setCommentaryLoading] = useState(false);
  const [commentaryError, setCommentaryError] = useState('');
  const [isOnline, setIsOnline] = useState(
    () => (typeof navigator !== 'undefined' ? navigator.onLine : true)
  );
  const [offlineCacheInfo, setOfflineCacheInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const lastSeqRef = useRef(0);
  const seenSeqsRef = useRef(new Set());
  const seenCommentarySeqsRef = useRef(new Set());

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

        const initialSince = Math.max(0, (target.scoreboard?.lastSequence || 0) - 120);

        const [matchDetails, historyBalls, commentaryRes, summaryRes] = await Promise.all([
          fetchMatchById(target.id),
          fetchAllBallsSince(target.id, initialSince),
          fetchMatchCommentary(target.id, 15).catch((cErr) => {
            setCommentaryError(cErr?.message || 'Failed to load commentary');
            return { commentary: [] };
          }),
          fetchInningsSummary(target.id).catch(() => ({ summary: null })),
        ]);
        setInningsSummary(summaryRes?.summary || null);

        const seenComm = new Set();
        const dedupedComm = [];
        for (const item of commentaryRes.commentary || []) {
          if (!seenComm.has(item.seq)) {
            seenComm.add(item.seq);
            dedupedComm.push(item);
          }
        }
        seenCommentarySeqsRef.current = seenComm;
        setCommentary(dedupedComm);
        setCommentaryLoading(false);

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
        setOfflineCacheInfo(null);
        saveOfflineScoreboard({
          match: matchDetails,
          balls: [...dedupedAsc].reverse(),
        });
      } catch (err) {
        const cached = loadOfflineScoreboard(requestedId);
        if (cached) {
          setMatches([cached.match]);
          setSelectedMatchId(cached.match.id);
          setMatch(cached.match);
          setBalls(cached.balls || []);
          setOfflineCacheInfo({ cachedAt: cached.cachedAt });
          setError('');
          if (typeof onLiveStatusChange === 'function') onLiveStatusChange(false);
        } else {
          setError(err?.message || 'Failed to load live match data');
        }
      } finally {
        setLoading(false);
      }
    },
    [onLiveStatusChange, onMatchSelected]
  );

  useEffect(() => {
    loadInitialData(preferredMatchId);
  }, [loadInitialData, preferredMatchId]);

  useEffect(() => {
    function handleOnline() {
      setIsOnline(true);
      loadInitialData(selectedMatchId);
    }

    function handleOffline() {
      setIsOnline(false);
      const cached = loadOfflineScoreboard(selectedMatchId);
      if (cached) {
        setOfflineCacheInfo({ cachedAt: cached.cachedAt });
      }
      if (typeof onLiveStatusChange === 'function') {
        onLiveStatusChange(false);
      }
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [loadInitialData, onLiveStatusChange, selectedMatchId]);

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

    setBalls((prev) => [ball, ...prev].slice(0, 150));
    setBurstBall(ball);

    if (ball.isWicket) {
      const msg = `${ball.bowler} dismissed ${ball.dismissedPlayer || ball.batter} (${ball.wicketType || 'OUT'}) at ${ball.over}.${ball.ballInOver}`;
      setWicketAlert(msg);
      if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        try {
          new Notification('WICKET! Krikbuzz Live', { body: msg });
        } catch {
          // Ignore browser notification errors
        }
      }
    }

    setMatch((prevMatch) => {
      if (!prevMatch || prevMatch.id !== ball.matchId) {
        return prevMatch;
      }

      const prevBoard = prevMatch.scoreboard;
      if (ball.sequenceNumber <= prevBoard.lastSequence) {
        return prevMatch;
      }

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

      const updatedMatch = {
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
      saveOfflineScoreboard({ match: updatedMatch });
      return updatedMatch;
    });
  }, []);

  const handleReconnected = useCallback(() => {
    if (!selectedMatchId) return;
    fetchMatchById(selectedMatchId)
      .then((fresh) => setMatch(fresh))
      .catch(() => {});
  }, [selectedMatchId]);

  const handleIncomingCommentary = useCallback(
    (item) => {
      if (!item || item.matchId !== selectedMatchId) return;
      if (seenCommentarySeqsRef.current.has(item.seq)) return;
      seenCommentarySeqsRef.current.add(item.seq);
      setCommentary((prev) => [item, ...prev].slice(0, 20));
    },
    [selectedMatchId]
  );

  const { connectionState, reconnectAttempt, reconnectNow } = useMatchSocket({
    matchId: selectedMatchId,
    enabled: Boolean(selectedMatchId) && !loading && !error && !offlineCacheInfo && isOnline,
    lastSeqRef,
    onBall: handleIncomingBall,
    onCommentary: handleIncomingCommentary,
    onInningsSummary: setInningsSummary,
    onReconnected: handleReconnected,
  });

  async function handleEnableWicketAlerts() {
    if (typeof Notification === 'undefined') return;
    const perm = await Notification.requestPermission();
    setPushEnabled(perm === 'granted');
  }

  if (loading) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading match centre">
        <SkeletonBlock className="h-24" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-5">
            <SkeletonBlock className="h-72" />
            <SkeletonBlock className="h-24" />
          </div>
          <div className="lg:col-span-5">
            <SkeletonBlock className="h-96" />
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <ErrorBanner
        title="Unable to load live match data"
        message={error}
        onRetry={() => loadInitialData(selectedMatchId)}
        retryLabel="Retry Connection"
      />
    );
  }

  if (!match) {
    return (
      <EmptyState
        title="No matches available"
        description="There are currently no active or upcoming matches in the database."
        action={
          <button
            type="button"
            onClick={() => loadInitialData()}
            className="btn-tactile rounded-2xl bg-[#5B3DF5] px-4 py-2 text-xs font-extrabold text-white"
          >
            Refresh Matches
          </button>
        }
      />
    );
  }

  return (
    <div className="space-y-4 sm:space-y-6">
      <MatchHeader
        matches={matches}
        selectedMatch={match}
        onSelectMatch={(id) => loadInitialData(id)}
        connectionState={offlineCacheInfo || !isOnline ? 'disconnected' : connectionState}
        reconnectAttempt={reconnectAttempt}
        onReconnect={reconnectNow}
        pushSupported={typeof Notification !== 'undefined'}
        pushEnabled={pushEnabled}
        onEnablePush={handleEnableWicketAlerts}
      />

      {(offlineCacheInfo || !isOnline) && (
        <div
          role="status"
          className="bg-amber-50 border-2 border-amber-300 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span aria-hidden="true" className="text-lg shrink-0">
              📴
            </span>
            <p className="text-xs sm:text-sm font-bold text-amber-950">
              Offline · Showing cached score
              {offlineCacheInfo?.cachedAt && (
                <span className="font-medium text-amber-800 ml-1.5">
                  (saved{' '}
                  {new Date(offlineCacheInfo.cachedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                  )
                </span>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={() => loadInitialData(selectedMatchId)}
            className="px-3 py-1 rounded-xl bg-white hover:bg-amber-100 text-amber-900 text-xs font-extrabold border border-amber-300 shrink-0 cursor-pointer"
          >
            Retry Live
          </button>
        </div>
      )}

      {wicketAlert && (
        <div
          role="status"
          className="bg-gradient-to-r from-rose-50 via-red-50 to-orange-50 border-2 border-rose-200 rounded-2xl px-4 py-3 flex items-center justify-between gap-3 shadow-sm"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-rose-500 text-white flex items-center justify-center font-display font-bold text-sm shrink-0">
              W!
            </div>
            <p className="text-xs sm:text-sm font-bold text-rose-900">
              <span className="uppercase tracking-wide font-extrabold text-rose-600 mr-1">
                WICKET!
              </span>
              {wicketAlert}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setWicketAlert(null)}
            className="px-2.5 py-1 rounded-xl bg-white hover:bg-rose-100 text-rose-700 text-xs font-extrabold border border-rose-200 shrink-0 cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
        <div className="lg:col-span-6 space-y-5">
          <LiveScoreboard match={match} burstBall={burstBall} />
          <MatchStats
            balls={balls}
            lastSequence={match.scoreboard?.lastSequence || 0}
            onSelectBall={handleSelectRecentBall}
          />
          <AiCommentaryPanel
            items={commentary}
            inningsSummary={inningsSummary}
            loading={commentaryLoading}
            error={commentaryError}
            onRetry={() => loadInitialData(selectedMatchId)}
          />
        </div>

        <div className="lg:col-span-6 space-y-5">
          <BallFeed
            balls={balls}
            commentaryItems={commentary}
            connectionState={connectionState}
            runRate={match.scoreboard?.runRate}
            highlightedSeq={highlightedSeq}
          />
        </div>
      </div>
    </div>
  );
}
