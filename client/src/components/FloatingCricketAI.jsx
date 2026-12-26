import { useCallback, useEffect, useRef, useState } from 'react';
import AuthPanel from './AuthPanel.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { askMatchQuestion } from '../services/aiApi.js';
import { fetchMatchById, fetchMatches } from '../services/matchApi.js';

const SUGGESTED_QUESTIONS = [
  { label: '⚖️ What is a no-ball?', text: 'What is a no-ball?', tone: 'default' },
  { label: '⚡ Explain the powerplay', text: 'Explain powerplay rules', tone: 'default' },
  { label: '📊 Who is the top scorer?', text: 'Who is the top scorer?', tone: 'emerald' },
  {
    label: '🧠 Why is the batting team struggling?',
    text: 'Why is the batting team struggling?',
    tone: 'amber',
  },
  { label: '💥 What is a free hit?', text: 'What is a free hit?', tone: 'default' },
];

const CATEGORY_STYLES = {
  'Live Match Data': {
    icon: '📡',
    cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  },
  'Cricket Knowledge': {
    icon: '📘',
    cls: 'bg-indigo-100 text-[#5B3DF5] border-indigo-200',
  },
  'Match Analysis': {
    icon: '🧠',
    cls: 'bg-amber-100 text-amber-900 border-amber-200',
  },
  Guardrail: {
    icon: '🛡️',
    cls: 'bg-rose-100 text-rose-800 border-rose-200',
  },
};

export default function FloatingCricketAI({ matchId = null }) {
  const { isAuthenticated, token, handleAuthError } = useAuth();

  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [activeMatch, setActiveMatch] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [streamingId, setStreamingId] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const [error, setError] = useState('');
  const [listening, setListening] = useState(false);

  const scrollRef = useRef(null);
  const streamTimerRef = useRef(null);
  const recognitionRef = useRef(null);

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  const scrollToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, []);

  const stopStream = useCallback(() => {
    if (streamTimerRef.current) {
      clearInterval(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    setStreamingId(null);
  }, []);

  useEffect(
    () => () => {
      stopStream();
      recognitionRef.current?.stop();
    },
    [stopStream]
  );

  function toggleVoiceInput() {
    if (!speechSupported) return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognition();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript.trim()) {
        setDraft(transcript.trim());
      }
      setListening(false);
    };
    recognition.onerror = () => {
      setListening(false);
    };
    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    setError('');
    setListening(true);
    recognition.start();
  }

  const loadLiveMatchContext = useCallback(async () => {
    try {
      if (matchId) {
        const m = await fetchMatchById(matchId);
        setActiveMatch(m);
        return m;
      }
      const list = await fetchMatches();
      const target = list.find((m) => m.id === 'demo') || list[0] || null;
      setActiveMatch(target);
      return target;
    } catch {
      return null;
    }
  }, [matchId]);

  useEffect(() => {
    if (isOpen || isMinimized) {
      loadLiveMatchContext();
    }
  }, [isOpen, isMinimized, loadLiveMatchContext]);

  function openDrawer() {
    setIsOpen(true);
    setIsMinimized(false);
    requestAnimationFrame(scrollToBottom);
  }

  function minimizeDrawer() {
    setIsOpen(false);
    setIsMinimized(true);
  }

  function closeDrawer() {
    setIsOpen(false);
    setIsMinimized(false);
  }

  function clearConversation() {
    stopStream();
    setMessages([]);
    setError('');
    setLoading(false);
  }

  const streamReplyIntoMessage = useCallback(
    (msgId, fullText) => {
      stopStream();
      const words = fullText.split(' ');
      let idx = 0;
      setStreamingId(msgId);

      streamTimerRef.current = setInterval(() => {
        idx += 1;
        const partial = words.slice(0, idx).join(' ');
        setMessages((prev) =>
          prev.map((m) => (m.id === msgId ? { ...m, displayedText: partial } : m))
        );
        requestAnimationFrame(scrollToBottom);

        if (idx >= words.length) {
          stopStream();
        }
      }, 28);
    },
    [scrollToBottom, stopStream]
  );

  async function submitQuestion(textToAsk, { replaceMessageId = null } = {}) {
    const trimmed = textToAsk.trim();
    if (!trimmed || loading || streamingId) return;
    if (trimmed.length < 3) {
      setError('Please enter at least 3 characters.');
      return;
    }

    setError('');
    setLoading(true);

    let targetMatchId = activeMatch?.id || matchId;
    if (!targetMatchId) {
      const loaded = await loadLiveMatchContext();
      targetMatchId = loaded?.id || 'demo';
    }

    if (!replaceMessageId) {
      const userMsg = {
        id: `u-${Date.now()}`,
        role: 'user',
        text: trimmed,
      };
      setMessages((prev) => [...prev, userMsg]);
      requestAnimationFrame(scrollToBottom);
    }

    try {
      const data = await askMatchQuestion(targetMatchId, trimmed, token);
      if (data?.contextSummary) {
        setActiveMatch((prev) =>
          prev
            ? {
                ...prev,
                scoreboard: {
                  ...prev.scoreboard,
                  totalRuns: Number(data.contextSummary.score?.split('/')[0]) || prev.scoreboard?.totalRuns,
                  wickets: Number(data.contextSummary.score?.split('/')[1]) || prev.scoreboard?.wickets,
                  overs: data.contextSummary.overs || prev.scoreboard?.overs,
                },
              }
            : prev
        );
      }

      const aiMsgId = `a-${Date.now()}`;
      const aiMsg = {
        id: aiMsgId,
        role: 'assistant',
        question: trimmed,
        text: data.answer,
        displayedText: '',
        category: data.category || 'Live Match Data',
        source: data.source || 'fallback',
      };

      setMessages((prev) => {
        if (replaceMessageId) {
          return prev.map((m) => (m.id === replaceMessageId ? aiMsg : m));
        }
        return [...prev, aiMsg];
      });
      setLoading(false);
      streamReplyIntoMessage(aiMsgId, data.answer);
    } catch (err) {
      setLoading(false);
      if (!handleAuthError(err)) {
        setError(err?.message || 'Unable to reach Krikbuzz AI right now.');
      }
    }
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    if (!draft.trim() || loading || streamingId) return;
    const q = draft;
    setDraft('');
    submitQuestion(q);
  }

  async function handleCopy(msg) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(msg.text);
      } else {
        const temp = document.createElement('textarea');
        temp.value = msg.text;
        document.body.appendChild(temp);
        temp.select();
        document.execCommand('copy');
        document.body.removeChild(temp);
      }
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  }

  const scoreLabel = activeMatch?.scoreboard
    ? `${activeMatch.scoreboard.totalRuns}/${activeMatch.scoreboard.wickets} (${activeMatch.scoreboard.overs} ov)`
    : 'Live Match';
  const teamsLabel = activeMatch ? `${activeMatch.teamA} vs ${activeMatch.teamB}` : 'Demo Match';

  return (
    <div className="z-50">
      {/* 1. Floating Cricket Ball Launcher */}
      {!isOpen && !isMinimized && (
        <div className="fixed bottom-[82px] md:bottom-6 right-4 md:right-6 flex items-center gap-2.5 group z-50">
          <button
            type="button"
            onClick={openDrawer}
            className="hidden md:flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/95 backdrop-blur-md border border-indigo-200/90 shadow-lg text-xs font-extrabold text-slate-800 opacity-0 translate-x-2 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200 cursor-pointer"
          >
            <span className="text-[#5B3DF5]">✨</span> Ask Krikbuzz AI
          </button>

          <button
            type="button"
            onClick={openDrawer}
            aria-label="Open Krikbuzz AI Cricket Companion"
            className="animate-ai-fab relative w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-gradient-to-br from-[#EF4444] via-[#DC2626] to-[#991B1B] border-[3px] border-white flex items-center justify-center cursor-pointer transition-transform duration-200 hover:scale-110 active:scale-95 focus:outline-none focus:ring-4 focus:ring-[#B8F135]"
          >
            <span className="pointer-events-none absolute top-1.5 left-2.5 w-5 h-2.5 rounded-full bg-white/35 -rotate-25" />
            <svg className="w-11 h-11 sm:w-12 sm:h-12" viewBox="0 0 48 48" fill="none" aria-hidden="true">
              <path
                d="M13 8C20 16 20 32 13 40"
                stroke="#FEF2F2"
                strokeWidth="2"
                strokeDasharray="3 2.5"
                strokeLinecap="round"
              />
              <path
                d="M35 8C28 16 28 32 35 40"
                stroke="#FEF2F2"
                strokeWidth="2"
                strokeDasharray="3 2.5"
                strokeLinecap="round"
              />
              <path
                d="M24 14L26.1 20.4L32.5 22.5L26.1 24.6L24 31L21.9 24.6L15.5 22.5L21.9 20.4L24 14Z"
                fill="#B8F135"
                stroke="#FFFFFF"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
            </svg>

            <span className="absolute -top-1 -right-1 flex items-center justify-center">
              <span className="animate-ping absolute inline-flex h-4 w-4 rounded-full bg-[#B8F135] opacity-85" />
              <span className="relative inline-flex items-center justify-center px-1.5 h-4 rounded-full bg-[#5B3DF5] text-[#B8F135] border-2 border-white font-display font-bold text-[9px] tracking-tight shadow-xs">
                AI
              </span>
            </span>
          </button>
        </div>
      )}

      {/* 2. Minimized Compact Floating Pill */}
      {!isOpen && isMinimized && (
        <div className="fixed bottom-[82px] md:bottom-6 right-4 md:right-6 z-50">
          <div className="flex items-center gap-2.5 pl-2 pr-2.5 py-2 rounded-full bg-gradient-to-r from-[#5B3DF5] via-[#6C4DF6] to-indigo-700 text-white border-2 border-white shadow-xl">
            <button
              type="button"
              onClick={openDrawer}
              className="flex items-center gap-2 text-left cursor-pointer"
            >
              <span className="w-8 h-8 rounded-full bg-rose-500 border-2 border-white flex items-center justify-center text-xs shadow-xs">
                🏏
              </span>
              <div className="leading-tight pr-1">
                <div className="font-display font-bold text-xs flex items-center gap-1.5">
                  Krikbuzz AI
                  <span className="w-2 h-2 rounded-full bg-[#B8F135] animate-pulse" />
                </div>
                <div className="text-[10px] text-indigo-100 font-semibold">
                  {scoreLabel} · Tap to expand
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={closeDrawer}
              aria-label="Close Krikbuzz AI"
              className="w-6 h-6 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-xs font-bold cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* 3. Conversational AI Drawer / Mobile Full Sheet */}
      {isOpen && (
        <aside
          role="dialog"
          aria-label="Krikbuzz AI Cricket Companion"
          className="animate-ai-drawer fixed inset-0 md:inset-auto md:bottom-6 md:right-6 w-full h-[100dvh] md:w-[404px] md:h-[600px] md:max-h-[calc(100vh-100px)] bg-white md:rounded-[28px] md:border-2 md:border-indigo-200/90 shadow-2xl flex flex-col overflow-hidden z-50"
        >
          {/* Vibrant Header */}
          <div className="relative shrink-0 px-4 py-3.5 bg-gradient-to-r from-[#5B3DF5] via-[#6C4DF6] to-[#4338CA] text-white border-b border-indigo-400/30">
            <div className="relative z-10 flex items-center justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative w-11 h-11 rounded-2xl bg-gradient-to-br from-rose-500 to-red-700 border-2 border-white shadow-md flex items-center justify-center shrink-0">
                  <svg className="w-8 h-8" viewBox="0 0 40 40" fill="none" aria-hidden="true">
                    <path
                      d="M11 7C17 14 17 26 11 33"
                      stroke="#FEF2F2"
                      strokeWidth="1.8"
                      strokeDasharray="2.5 2"
                    />
                    <path
                      d="M29 7C23 14 23 26 29 33"
                      stroke="#FEF2F2"
                      strokeWidth="1.8"
                      strokeDasharray="2.5 2"
                    />
                    <path
                      d="M20 11L21.8 16.4L27.2 18.2L21.8 20L20 25.4L18.2 20L12.8 18.2L18.2 16.4L20 11Z"
                      fill="#B8F135"
                    />
                  </svg>
                  <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#10B981] border-2 border-white" />
                </div>

                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="font-display font-bold text-base sm:text-lg tracking-tight leading-none">
                      Krikbuzz AI
                    </h2>
                    <span className="px-1.5 py-0.5 rounded-full bg-[#B8F135] text-slate-950 font-extrabold text-[9px] uppercase tracking-wider">
                      PRO
                    </span>
                  </div>
                  <p className="text-[11px] font-semibold text-indigo-100 mt-1 flex items-center gap-1.5 truncate">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#B8F135] animate-ping shrink-0" />
                    <span>Your Cricket Companion · Online</span>
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={clearConversation}
                  title="Clear conversation"
                  aria-label="Clear conversation"
                  className="px-2.5 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold transition cursor-pointer flex items-center gap-1"
                >
                  <span>🗑️</span>
                  <span className="hidden sm:inline">Clear</span>
                </button>
                <button
                  type="button"
                  onClick={minimizeDrawer}
                  title="Minimize"
                  aria-label="Minimize Krikbuzz AI"
                  className="w-8 h-8 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-sm flex items-center justify-center transition cursor-pointer"
                >
                  —
                </button>
                <button
                  type="button"
                  onClick={closeDrawer}
                  title="Close"
                  aria-label="Close Krikbuzz AI"
                  className="w-8 h-8 rounded-xl bg-white/15 hover:bg-rose-500 text-white font-bold text-sm flex items-center justify-center transition cursor-pointer"
                >
                  ✕
                </button>
              </div>
            </div>
          </div>

          {/* Live Match Context Strip */}
          <div className="shrink-0 px-4 py-2 bg-indigo-50/90 border-b border-indigo-100 flex items-center justify-between text-[11px] font-bold text-slate-700">
            <span className="flex items-center gap-1.5 truncate">
              <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
              <span className="truncate">
                {teamsLabel} · <strong className="text-[#5B3DF5]">{scoreLabel}</strong>
              </span>
            </span>
            <span className="text-emerald-700 font-extrabold shrink-0">⚡ Grounded Sync</span>
          </div>

          {/* Conversation Canvas */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-gradient-to-b from-[#F8FAFF] via-white to-[#F4F7FE] kb-scroll"
          >
            {!isAuthenticated ? (
              <AuthPanel
                title="Sign in to chat with Krikbuzz AI"
                subtitle="Ask about cricket laws, live match stats, or tactical analysis."
              />
            ) : (
              <>
                {messages.length === 0 && (
                  <div className="space-y-4">
                    <div className="p-4 rounded-3xl bg-gradient-to-br from-indigo-50 via-white to-lime-50/70 border-2 border-indigo-100 shadow-xs">
                      <div className="flex items-center gap-2.5 mb-2">
                        <span className="w-9 h-9 rounded-2xl bg-amber-100 border border-amber-200 flex items-center justify-center text-lg">
                          🏏
                        </span>
                        <div>
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#5B3DF5]">
                            Live Match &amp; Rules Assistant
                          </span>
                          <h3 className="font-display font-bold text-sm text-slate-900">
                            Ready for every delivery!
                          </h3>
                        </div>
                      </div>
                      <p className="text-xs sm:text-[13px] font-semibold text-slate-700 leading-relaxed">
                        Hey, cricket fan! 🏏 Ask me anything about cricket rules, live stats, or
                        today&apos;s match.
                      </p>
                    </div>

                    <div className="space-y-2">
                      <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 px-1">
                        ✨ Suggested Questions
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {SUGGESTED_QUESTIONS.map((chip) => {
                          const toneCls =
                            chip.tone === 'emerald'
                              ? 'bg-emerald-50/80 hover:bg-emerald-100 border-emerald-200 text-emerald-900'
                              : chip.tone === 'amber'
                                ? 'bg-amber-50/90 hover:bg-amber-100 border-amber-200 text-amber-900'
                                : 'bg-white hover:bg-indigo-50 border-slate-200 hover:border-indigo-300 text-slate-700 hover:text-[#5B3DF5]';

                          return (
                            <button
                              key={chip.text}
                              type="button"
                              onClick={() => submitQuestion(chip.text)}
                              className={`btn-tactile text-left px-3 py-2 rounded-2xl border text-xs font-bold shadow-2xs transition cursor-pointer ${toneCls}`}
                            >
                              {chip.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}

                {messages.map((msg) => {
                  if (msg.role === 'user') {
                    return (
                      <div key={msg.id} className="animate-chip-in flex justify-end">
                        <div className="max-w-[82%] px-4 py-2.5 rounded-2xl rounded-br-sm bg-gradient-to-br from-[#5B3DF5] to-violet-600 text-white text-xs sm:text-[13px] font-semibold leading-relaxed shadow-sm">
                          {msg.text}
                        </div>
                      </div>
                    );
                  }

                  const catStyle =
                    CATEGORY_STYLES[msg.category] || CATEGORY_STYLES['Live Match Data'];
                  const isCurrentlyStreaming = streamingId === msg.id;

                  return (
                    <div key={msg.id} className="animate-chip-in flex items-start gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-rose-500 to-red-700 text-white border border-white flex items-center justify-center text-xs font-bold shrink-0 mt-0.5 shadow-xs">
                        🏏
                      </div>
                      <div className="flex-1 min-w-0 max-w-[86%] rounded-2xl rounded-bl-sm bg-white border border-indigo-100 p-3.5 shadow-xs space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-extrabold tracking-wide ${catStyle.cls}`}
                          >
                            <span>{catStyle.icon}</span>
                            <span>{msg.category}</span>
                          </span>
                          <span className="text-[10px] font-semibold text-slate-400">
                            {msg.source === 'gemini' ? 'Gemini AI' : 'Fallback'}
                          </span>
                        </div>

                        <p className="text-xs sm:text-[13px] font-medium text-slate-800 leading-relaxed">
                          {isCurrentlyStreaming ? msg.displayedText : msg.text}
                          {isCurrentlyStreaming && <span className="stream-cursor" />}
                        </p>

                        {!isCurrentlyStreaming && (
                          <div className="pt-1.5 border-t border-slate-100 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleCopy(msg)}
                              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-indigo-50 text-slate-600 hover:text-[#5B3DF5] text-[11px] font-bold transition flex items-center gap-1 cursor-pointer"
                            >
                              {copiedId === msg.id ? '✅ Copied!' : '📋 Copy'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                submitQuestion(msg.question, { replaceMessageId: msg.id })
                              }
                              className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-amber-50 text-slate-600 hover:text-amber-800 text-[11px] font-bold transition flex items-center gap-1 cursor-pointer"
                            >
                              🔄 Retry
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}

                {loading && (
                  <div className="flex items-start gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-rose-500 text-white flex items-center justify-center text-xs font-bold shrink-0 shadow-xs">
                      🏏
                    </div>
                    <div className="px-4 py-3 rounded-2xl rounded-bl-sm bg-indigo-50/90 border border-indigo-100 flex items-center gap-2">
                      <span
                        className="typing-cricket-dot inline-block w-3 h-3 rounded-full bg-rose-500 border border-white"
                        style={{ animationDelay: '0s' }}
                      />
                      <span
                        className="typing-cricket-dot inline-block w-3 h-3 rounded-full bg-amber-400 border border-white"
                        style={{ animationDelay: '0.18s' }}
                      />
                      <span
                        className="typing-cricket-dot inline-block w-3 h-3 rounded-full bg-[#5B3DF5] border border-white"
                        style={{ animationDelay: '0.36s' }}
                      />
                      <span className="text-[11px] font-bold text-[#5B3DF5] ml-1">
                        Analyzing pitch &amp; stats...
                      </span>
                    </div>
                  </div>
                )}

                {error && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700"
                  >
                    {error}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Persistent Input Bar */}
          {isAuthenticated && (
            <div className="shrink-0 p-3 bg-white border-t border-slate-200/90">
              {messages.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-2 mb-1 kb-scroll">
                  {SUGGESTED_QUESTIONS.slice(0, 3).map((chip) => (
                    <button
                      key={chip.text}
                      type="button"
                      disabled={loading || Boolean(streamingId)}
                      onClick={() => submitQuestion(chip.text)}
                      className="shrink-0 px-2.5 py-1 rounded-full bg-indigo-50 hover:bg-indigo-100 text-[#5B3DF5] border border-indigo-200 text-[11px] font-bold cursor-pointer disabled:opacity-50"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              )}

              <form onSubmit={handleFormSubmit} className="flex items-center gap-2">
                <label htmlFor="ai-companion-input" className="sr-only">
                  Ask Krikbuzz AI
                </label>
                <input
                  id="ai-companion-input"
                  type="text"
                  maxLength={300}
                  autoComplete="off"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Ask about rules, live stats, or tactics..."
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl bg-slate-100/90 border-2 border-slate-200/80 focus:bg-white focus:border-[#5B3DF5] focus:outline-none text-base sm:text-sm font-medium text-slate-800 placeholder:text-slate-400"
                />
                {speechSupported && (
                  <button
                    type="button"
                    onClick={toggleVoiceInput}
                    disabled={loading || Boolean(streamingId)}
                    aria-label={listening ? 'Stop voice input' : 'Start voice input'}
                    title={listening ? 'Listening... click to stop' : 'Ask by voice'}
                    className={`shrink-0 px-3 py-2.5 rounded-2xl border-2 text-xs sm:text-sm font-bold cursor-pointer disabled:opacity-50 ${
                      listening
                        ? 'bg-rose-500 border-rose-600 text-white animate-pulse'
                        : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {listening ? '⏹️' : '🎙️'}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={loading || Boolean(streamingId) || draft.trim().length < 3}
                  aria-label="Send message to Krikbuzz AI"
                  className="btn-tactile shrink-0 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-rose-500 via-red-600 to-[#5B3DF5] text-white font-display font-bold text-xs sm:text-sm shadow-md flex items-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span>Send</span>
                  <span>🏏</span>
                </button>
              </form>
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
