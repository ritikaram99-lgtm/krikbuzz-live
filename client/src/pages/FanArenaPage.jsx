import { useCallback, useEffect, useRef, useState } from 'react';
import AuthPanel from '../components/AuthPanel.jsx';
import ConnectionStatus from '../components/ConnectionStatus.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useMatchSocket } from '../hooks/useMatchSocket.js';
import { fetchChatMessages, sendChatMessage } from '../services/chatApi.js';
import { fetchMatchById, fetchMatches } from '../services/matchApi.js';

const MAX_MESSAGE_LENGTH = 500;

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

  async function handleSend(e) {
    if (e) e.preventDefault();
    if (!selectedMatchId || !token || sending) return;

    const trimmed = draft.trim();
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
          setSendError(`Moderation blocked: ${err.message}`);
        } else if (err?.status === 429) {
          setSendError(`Slow down: ${err.message}`);
        } else {
          setSendError(err?.message || 'Failed to send message');
        }
      }
    } finally {
      setSending(false);
    }
  }

  function handleComposerKeyDown(e) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

  if (matchLoading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading Fan Arena">
        <div className="h-28 rounded-2xl border border-slate-800 bg-slate-900/60 animate-pulse" />
        <div className="h-96 rounded-2xl border border-slate-800 bg-slate-900/60 animate-pulse" />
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
          Fan Arena requires an active or upcoming match.
        </p>
      </div>
    );
  }

  const board = match.scoreboard;

  return (
    <div className="space-y-6">
      {/* Match Context & Live Room Header */}
      <section
        aria-label="Fan Arena header"
        className="rounded-2xl border border-slate-800/90 bg-[#0D1424] p-5 sm:p-6 shadow-lg flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
            Fan Arena &middot; {match.status}
          </p>
          <h1 className="mt-1 text-xl sm:text-2xl font-bold text-white">
            {match.teamA} vs {match.teamB}
          </h1>
          <p className="mt-1 text-sm text-slate-300 tabular-nums">
            Innings {board?.innings ?? 1}:{' '}
            <span className="font-bold text-white">
              {board?.totalRuns ?? 0}/{board?.wickets ?? 0}
            </span>{' '}
            ({board?.overs ?? '0.0'} ov)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {matches.length > 1 && (
            <select
              aria-label="Select match room"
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

          {isAuthenticated && (
            <ConnectionStatus
              connectionState={connectionState}
              reconnectAttempt={reconnectAttempt}
              onReconnect={reconnectNow}
            />
          )}
        </div>
      </section>

      {!isAuthenticated ? (
        <AuthPanel
          title="Sign in to Join Fan Arena"
          subtitle="Chat live with fellow cricket fans. AI-moderated & rate-limited for fair play."
        />
      ) : (
        <section
          aria-label="Live fan chat room"
          className="rounded-2xl border border-slate-800/90 bg-[#0D1424] shadow-xl flex flex-col overflow-hidden"
        >
          {/* Room Subheader */}
          <div className="flex items-center justify-between gap-2 px-5 py-3.5 border-b border-slate-800/80 bg-[#090F1D]">
            <div className="text-xs text-slate-400">
              Signed in as <span className="font-semibold text-white">{user?.name}</span> &middot;
              Max 5 messages / 10s
            </div>
            <button
              type="button"
              onClick={() => loadChatHistory(selectedMatchId)}
              disabled={chatLoading}
              className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
            >
              {chatLoading ? 'Loading...' : 'Refresh'}
            </button>
          </div>

          {/* Chat Feed */}
          <div className="relative">
            <div
              ref={feedRef}
              onScroll={handleFeedScroll}
              className="h-[420px] sm:h-[480px] overflow-y-auto px-4 sm:px-6 py-4 space-y-3"
            >
              {hasMore && (
                <div className="text-center pb-2">
                  <button
                    type="button"
                    onClick={handleLoadOlder}
                    disabled={loadingOlder}
                    className="rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-50"
                  >
                    {loadingOlder ? 'Loading older messages...' : 'Load older messages'}
                  </button>
                </div>
              )}

              {chatLoading && messages.length === 0 && (
                <div className="py-16 text-center text-sm text-slate-400">
                  Loading match chat...
                </div>
              )}

              {!chatLoading && chatError && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-center text-xs text-rose-200"
                >
                  <p>{chatError}</p>
                  <button
                    type="button"
                    onClick={() => loadChatHistory(selectedMatchId)}
                    className="mt-2 underline hover:text-white"
                  >
                    Retry
                  </button>
                </div>
              )}

              {!chatLoading && !chatError && messages.length === 0 && (
                <div className="py-16 text-center">
                  <p className="text-base font-semibold text-white">
                    The stands are quiet... for now!
                  </p>
                  <p className="mt-1 text-sm text-slate-400">
                    Be the first fan to cheer on {match.teamA} or {match.teamB}.
                  </p>
                </div>
              )}

              {messages.map((msg) => {
                const isMine = msg.userId === user?.id;
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] sm:max-w-[75%] rounded-2xl px-4 py-2.5 border ${
                        isMine
                          ? 'bg-emerald-500/15 border-emerald-500/30 text-slate-100 rounded-br-sm'
                          : 'bg-[#090F1D] border-slate-800 text-slate-200 rounded-bl-sm'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3 text-[11px] mb-1">
                        <span
                          className={`font-semibold ${
                            isMine ? 'text-emerald-300' : 'text-sky-300'
                          }`}
                        >
                          {isMine ? `${msg.userName} (You)` : msg.userName}
                        </span>
                        <span className="text-slate-500 tabular-nums">
                          {formatTimestamp(msg.createdAt)}
                        </span>
                      </div>
                      <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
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
                className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-emerald-400/40 bg-[#0B1120]/95 px-3.5 py-1.5 text-xs font-semibold text-emerald-300 shadow-lg hover:bg-slate-900"
              >
                New messages below &darr;
              </button>
            )}
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSend}
            className="border-t border-slate-800/80 bg-[#090F1D] p-4 space-y-2.5"
          >
            {sendError && (
              <div
                role="alert"
                className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200"
              >
                {sendError}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-end">
              <div className="flex-1">
                <label htmlFor="chat-composer" className="sr-only">
                  Chat message
                </label>
                <textarea
                  id="chat-composer"
                  rows={2}
                  maxLength={MAX_MESSAGE_LENGTH}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={handleComposerKeyDown}
                  placeholder="Cheer on the match... (Enter to send, Shift+Enter for new line)"
                  className="w-full resize-none rounded-xl border border-slate-700 bg-slate-900/90 px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={sending || draft.trim().length === 0}
                className="shrink-0 rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-50 disabled:cursor-not-allowed transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
              >
                {sending ? 'Sending...' : 'Send'}
              </button>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>AI-moderated chat · Keep it respectful</span>
              <span
                className={`tabular-nums ${
                  draft.length >= MAX_MESSAGE_LENGTH ? 'text-amber-400' : ''
                }`}
              >
                {draft.length} / {MAX_MESSAGE_LENGTH}
              </span>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
