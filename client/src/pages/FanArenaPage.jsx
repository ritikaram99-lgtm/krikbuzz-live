import { useCallback, useEffect, useRef, useState } from 'react';
import AuthPanel from '../components/AuthPanel.jsx';
import ConnectionStatus from '../components/ConnectionStatus.jsx';
import {
  BroadcastCard,
  EmptyState,
  ErrorBanner,
  SkeletonBlock,
} from '../components/ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useMatchSocket } from '../hooks/useMatchSocket.js';
import { fetchChatMessages, sendChatMessage } from '../services/chatApi.js';
import { fetchMatchById, fetchMatches } from '../services/matchApi.js';

const MAX_MESSAGE_LENGTH = 500;

const QUICK_CHEERS = [
  '🏏 What a massive SIX!!',
  '🇮🇳 Come on India XI!',
  '🔥 Great bowling!',
  '😱 Nail-biting finish!',
];

function formatTimestamp(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export default function FanArenaPage({ preferredMatchId = null, onMatchSelected }) {
  const { isAuthenticated, token, user, handleAuthError } = useAuth();

  const [matches, setMatches] = useState([]);
  const [selectedMatchId, setSelectedMatchId] = useState(preferredMatchId);
  const [match, setMatch] = useState(null);
  const [matchLoading, setMatchLoading] = useState(true);
  const [matchError, setMatchError] = useState('');

  const [messages, setMessages] = useState([]);
  const [hasMore, setHasMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState('');

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState('');
  const [hasUnreadBelow, setHasUnreadBelow] = useState(false);

  const lastSeqRef = useRef(0);
  const seenMessageIdsRef = useRef(new Set());
  const feedRef = useRef(null);
  const isNearBottomRef = useRef(true);

  const scrollToBottom = useCallback((behavior = 'smooth') => {
    const el = feedRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    setHasUnreadBelow(false);
  }, []);

  const handleFeedScroll = useCallback(() => {
    const el = feedRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const nearBottom = distanceFromBottom < 80;
    isNearBottomRef.current = nearBottom;
    if (nearBottom) {
      setHasUnreadBelow(false);
    }
  }, []);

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
        lastSeqRef.current = details?.scoreboard?.lastSequence || 0;
      } catch (err) {
        setMatchError(err?.message || 'Failed to load match context');
      } finally {
        setMatchLoading(false);
      }
    },
    [onMatchSelected]
  );

  const loadChatHistory = useCallback(
    async (matchIdToLoad) => {
      if (!isAuthenticated || !token || !matchIdToLoad) {
        setMessages([]);
        seenMessageIdsRef.current = new Set();
        setHasMore(false);
        return;
      }

      setChatLoading(true);
      setChatError('');

      try {
        const data = await fetchChatMessages(matchIdToLoad, token, { limit: 50 });
        const seen = new Set();
        const deduped = [];
        for (const msg of data.messages || []) {
          if (!seen.has(msg.id)) {
            seen.add(msg.id);
            deduped.push(msg);
          }
        }
        seenMessageIdsRef.current = seen;
        setMessages(deduped);
        setHasMore(Boolean(data.hasMore));
        requestAnimationFrame(() => scrollToBottom('auto'));
      } catch (err) {
        if (!handleAuthError(err)) {
          setChatError(err?.message || 'Failed to load chat history');
        }
      } finally {
        setChatLoading(false);
      }
    },
    [handleAuthError, isAuthenticated, scrollToBottom, token]
  );

  useEffect(() => {
    loadMatchContext(preferredMatchId);
  }, [loadMatchContext, preferredMatchId]);

  useEffect(() => {
    if (selectedMatchId && isAuthenticated) {
      loadChatHistory(selectedMatchId);
    } else {
      setMessages([]);
      seenMessageIdsRef.current = new Set();
    }
  }, [isAuthenticated, loadChatHistory, selectedMatchId]);

  const appendMessageIfNew = useCallback(
    (msg, { forceScroll = false } = {}) => {
      if (!msg?.id || seenMessageIdsRef.current.has(msg.id)) {
        return;
      }
      seenMessageIdsRef.current.add(msg.id);
      setMessages((prev) => [...prev, msg]);

      if (forceScroll || isNearBottomRef.current) {
        requestAnimationFrame(() => scrollToBottom('smooth'));
      } else {
        setHasUnreadBelow(true);
      }
    },
    [scrollToBottom]
  );

  const handleIncomingChat = useCallback(
    (msg) => {
      if (!msg || msg.matchId !== selectedMatchId) {
        return;
      }
      appendMessageIfNew(msg);
    },
    [appendMessageIfNew, selectedMatchId]
  );

  const handleReconnected = useCallback(() => {
    if (!isAuthenticated || !token || !selectedMatchId) return;
    fetchChatMessages(selectedMatchId, token, { limit: 50 })
      .then((data) => {
        for (const msg of data.messages || []) {
          appendMessageIfNew(msg);
        }
      })
      .catch(() => {});
  }, [appendMessageIfNew, isAuthenticated, selectedMatchId, token]);

  const { connectionState, reconnectAttempt, reconnectNow } = useMatchSocket({
    matchId: selectedMatchId,
    enabled: Boolean(selectedMatchId) && isAuthenticated && !matchLoading && !matchError,
    lastSeqRef,
    onChat: handleIncomingChat,
    onReconnected: handleReconnected,
  });

  async function handleLoadOlder() {
    if (!selectedMatchId || !token || messages.length === 0 || loadingOlder) {
      return;
    }

    const oldest = messages[0];
    setLoadingOlder(true);

    try {
      const data = await fetchChatMessages(selectedMatchId, token, {
        limit: 50,
        before: oldest.createdAt,
      });
      const older = [];
      for (const msg of data.messages || []) {
        if (!seenMessageIdsRef.current.has(msg.id)) {
          seenMessageIdsRef.current.add(msg.id);
          older.push(msg);
        }
      }
      if (older.length > 0) {
        setMessages((prev) => [...older, ...prev]);
      }
      setHasMore(Boolean(data.hasMore));
    } catch (err) {
      if (!handleAuthError(err)) {
        setChatError(err?.message || 'Failed to load older messages');
      }
    } finally {
      setLoadingOlder(false);
    }
  }

  async function sendText(textToSend) {
    if (!selectedMatchId || !token || sending) return;

    const trimmed = textToSend.trim();
    if (!trimmed) {
      setSendError('Please enter a message before sending.');
      return;
    }
    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      setSendError(`Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.`);
      return;
    }

    setSending(true);
    setSendError('');

    try {
      const res = await sendChatMessage(selectedMatchId, trimmed, token);
      setDraft('');
      if (res?.message) {
        appendMessageIfNew(res.message, { forceScroll: true });
      }
    } catch (err) {
      if (!handleAuthError(err)) {
        if (err?.status === 422) {
          setSendError(`🛡️ AI Moderation (422): ${err.message}`);
        } else if (err?.status === 429) {
          setSendError(`⏱️ Rate Limit: ${err.message}`);
        } else {
          setSendError(err?.message || 'Failed to send message');
        }
      }
    } finally {
      setSending(false);
    }
  }

  function handleSend(e) {
    if (e) e.preventDefault();
    sendText(draft);
  }

  function handleComposerKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  if (matchLoading) {
    return (
      <div className="space-y-5" aria-busy="true" aria-label="Loading Fan Arena">
        <SkeletonBlock className="h-24" />
        <SkeletonBlock className="h-96" />
      </div>
    );
  }

  if (matchError) {
    return (
      <ErrorBanner
        title="Unable to load Fan Arena"
        message={matchError}
        onRetry={() => loadMatchContext(selectedMatchId)}
      />
    );
  }

  if (!match) {
    return (
      <EmptyState
        title="No matches available"
        description="Fan Arena requires an active or upcoming match."
      />
    );
  }

  const board = match.scoreboard;

  return (
    <div className="space-y-5">
      {!isAuthenticated ? (
        <AuthPanel
          title="Sign in to Join Fan Arena"
          subtitle="Chat live with fellow cricket fans. AI-moderated & rate-limited for fair play."
        />
      ) : (
        <BroadcastCard aria-label="Live fan chat room" className="overflow-hidden flex flex-col">
          {/* Chat Header */}
          <div className="px-4 sm:px-6 py-4 bg-gradient-to-r from-indigo-50/90 via-white to-emerald-50/70 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-[#5B3DF5] text-white flex items-center justify-center text-lg shadow-xs shrink-0">
                🏟️
              </div>
              <div className="min-w-0">
                <h1 className="font-display font-bold text-lg sm:text-xl text-slate-900 truncate">
                  Fan Arena · {match.teamA} vs {match.teamB}
                </h1>
                <p className="text-xs font-medium text-slate-500">
                  Signed in as <strong className="text-slate-800">{user?.name}</strong> ·{' '}
                  <span className="tabular-nums">
                    {board?.totalRuns ?? 0}/{board?.wickets ?? 0} ({board?.overs ?? '0.0'} ov)
                  </span>{' '}
                  · 5 msgs / 10s
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {matches.length > 1 && (
                <select
                  aria-label="Select match room"
                  value={selectedMatchId || ''}
                  onChange={(e) => loadMatchContext(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700"
                >
                  {matches.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              )}
              <ConnectionStatus
                connectionState={connectionState}
                reconnectAttempt={reconnectAttempt}
                onReconnect={reconnectNow}
              />
            </div>
          </div>

          {/* Moderation / Rate Limit Alert */}
          {sendError && (
            <div
              role="alert"
              className="mx-4 mt-3 px-4 py-2.5 rounded-2xl bg-rose-50 border-2 border-rose-200 text-rose-800 text-xs font-bold flex items-center justify-between gap-2"
            >
              <span>{sendError}</span>
              <button
                type="button"
                onClick={() => setSendError('')}
                className="text-rose-600 font-extrabold cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {/* Chat Messages */}
          <div className="relative">
            <div
              ref={feedRef}
              onScroll={handleFeedScroll}
              className="h-[420px] sm:h-[470px] overflow-y-auto p-4 sm:p-6 space-y-3 bg-slate-50/60 kb-scroll"
            >
              {hasMore && (
                <div className="text-center pb-2">
                  <button
                    type="button"
                    onClick={handleLoadOlder}
                    disabled={loadingOlder}
                    className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                  >
                    {loadingOlder ? 'Loading older messages...' : 'Load older messages'}
                  </button>
                </div>
              )}

              {chatLoading && messages.length === 0 && (
                <div className="py-16 text-center text-sm font-medium text-slate-500">
                  Loading match chat...
                </div>
              )}

              {!chatLoading && chatError && (
                <ErrorBanner message={chatError} onRetry={() => loadChatHistory(selectedMatchId)} />
              )}

              {!chatLoading && !chatError && messages.length === 0 && (
                <div className="py-16 text-center">
                  <p className="font-display text-lg font-bold text-slate-900">
                    The stands are quiet... for now!
                  </p>
                  <p className="mt-1 text-sm font-medium text-slate-500">
                    Be the first fan to cheer on {match.teamA} or {match.teamB}.
                  </p>
                </div>
              )}

              {messages.map((msg) => {
                const isMine = msg.userId === user?.id;
                if (isMine) {
                  return (
                    <div key={msg.id} className="flex flex-col items-end">
                      <div className="max-w-[85%] sm:max-w-[68%] rounded-2xl rounded-br-sm bg-gradient-to-br from-[#5B3DF5] to-violet-600 text-white px-4 py-2.5 shadow-sm">
                        <div className="flex items-center justify-between gap-4 text-[10px] font-bold text-indigo-200 mb-0.5">
                          <span>{msg.userName} (You)</span>
                          <span className="tabular-nums">{formatTimestamp(msg.createdAt)}</span>
                        </div>
                        <p className="text-xs sm:text-sm font-medium whitespace-pre-wrap break-words leading-snug">
                          {msg.text}
                        </p>
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={msg.id} className="flex items-start gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-sky-500 text-white font-display font-bold text-xs flex items-center justify-center shrink-0 mt-0.5">
                      {msg.userName?.[0]?.toUpperCase() || 'F'}
                    </div>
                    <div className="max-w-[82%] sm:max-w-[68%] rounded-2xl rounded-bl-sm bg-white border border-slate-200/90 text-slate-800 px-4 py-2.5 shadow-xs">
                      <div className="flex items-center justify-between gap-4 text-[10px] font-bold text-slate-400 mb-0.5">
                        <span className="text-slate-700">{msg.userName}</span>
                        <span className="tabular-nums">{formatTimestamp(msg.createdAt)}</span>
                      </div>
                      <p className="text-xs sm:text-sm font-medium whitespace-pre-wrap break-words leading-snug">
                        {msg.text}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>

            {hasUnreadBelow && (
              <button
                type="button"
                onClick={() => scrollToBottom('smooth')}
                className="btn-tactile absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-indigo-200 bg-white px-3.5 py-1.5 text-xs font-extrabold text-[#5B3DF5] shadow-lg"
              >
                New messages below &darr;
              </button>
            )}
          </div>

          {/* Quick Cheers + Composer */}
          <div className="p-3 sm:p-4 bg-white border-t border-slate-200/80 space-y-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 kb-scroll">
              <span className="text-[11px] font-extrabold text-slate-400 shrink-0 mr-1">
                Quick Cheer:
              </span>
              {QUICK_CHEERS.map((cheer) => (
                <button
                  key={cheer}
                  type="button"
                  disabled={sending}
                  onClick={() => sendText(cheer)}
                  className="px-3 py-1 rounded-full bg-indigo-50 hover:bg-indigo-100 text-[#5B3DF5] text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50 transition-colors"
                >
                  {cheer}
                </button>
              ))}
            </div>

            <form onSubmit={handleSend} className="flex gap-2 items-end">
              <div className="flex-1">
                <label htmlFor="chat-composer" className="sr-only">
                  Chat message
                </label>
                <textarea
                  id="chat-composer"
                  rows={1}
                  maxLength={MAX_MESSAGE_LENGTH}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  placeholder="Cheer on the match... (Enter to send)"
                  className="w-full resize-none px-4 py-3 rounded-2xl bg-slate-100/90 border border-slate-200 focus:bg-white focus:border-[#5B3DF5] focus:outline-none text-sm font-medium text-slate-800 placeholder:text-slate-400"
                />
              </div>

              <button
                type="submit"
                disabled={sending || draft.trim().length === 0}
                className="btn-tactile shrink-0 px-5 py-3 rounded-2xl bg-[#5B3DF5] hover:bg-indigo-700 text-white font-display font-bold text-sm shadow-[0_4px_0_#4328D4] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {sending ? 'Sending...' : 'Send 🚀'}
              </button>
            </form>

            <div className="flex items-center justify-between text-[11px] font-medium text-slate-400">
              <span>AI-moderated chat · Keep it respectful</span>
              <span
                className={`tabular-nums ${
                  draft.length >= MAX_MESSAGE_LENGTH ? 'text-amber-600 font-bold' : ''
                }`}
              >
                {draft.length} / {MAX_MESSAGE_LENGTH}
              </span>
            </div>
          </div>
        </BroadcastCard>
      )}
    </div>
  );
}
