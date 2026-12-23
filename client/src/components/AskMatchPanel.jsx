import { useRef, useState } from 'react';
import AuthPanel from './AuthPanel.jsx';
import { BroadcastCard, StatusBadge } from './ui.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { askMatchQuestion } from '../services/aiApi.js';

const SUGGESTED_QUESTIONS = [
  "What is India's current run rate?",
  'How many wickets have fallen?',
  'What happened in the last over?',
  'Who is performing best right now?',
];

export default function AskMatchPanel({ matchId }) {
  const { isAuthenticated, token, handleAuthError } = useAuth();
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const recognitionRef = useRef(null);

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  async function submitQuestion(textToAsk) {
    const trimmed = textToAsk.trim();
    if (!matchId || !token || trimmed.length < 3 || asking) {
      if (trimmed.length < 3) {
        setError('Please enter at least 3 characters.');
      }
      return;
    }

    setAsking(true);
    setError('');

    try {
      const data = await askMatchQuestion(matchId, trimmed, token);
      setResult(data);
    } catch (err) {
      if (!handleAuthError(err)) {
        setError(err?.message || 'Unable to answer right now');
      }
    } finally {
      setAsking(false);
    }
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    submitQuestion(question);
  }

  function handleVoiceToggle() {
    if (!speechSupported) return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRec();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      if (transcript.trim()) {
        setQuestion(transcript.trim());
        submitQuestion(transcript.trim());
      }
    };
    recognition.onerror = () => {
      setListening(false);
      setError('Voice recognition could not capture audio.');
    };
    recognition.onend = () => {
      setListening(false);
    };

    recognitionRef.current = recognition;
    setError('');
    setListening(true);
    recognition.start();
  }

  return (
    <BroadcastCard
      aria-label="Ask the Match AI"
      className="p-4 sm:p-5 border-2 border-indigo-100 space-y-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-[#5B3DF5] to-purple-600 text-white flex items-center justify-center text-base shadow-sm shrink-0">
            🤖
          </div>
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              Ask the Match{' '}
              <span className="text-[10px] font-sans font-extrabold px-2 py-0.5 rounded-full bg-indigo-50 text-[#5B3DF5] ml-1">
                Grounded AI
              </span>
            </h2>
            <p className="text-xs font-medium text-slate-500">
              Answers strictly from live persisted match data
            </p>
          </div>
        </div>

        {isAuthenticated && speechSupported && (
          <button
            type="button"
            disabled={asking}
            onClick={handleVoiceToggle}
            aria-label={listening ? 'Stop voice input' : 'Ask using voice'}
            className={`btn-tactile shrink-0 px-3 py-1.5 rounded-xl text-xs font-extrabold flex items-center gap-1.5 cursor-pointer ${
              listening
                ? 'bg-rose-500 text-white animate-pulse'
                : 'bg-amber-100 hover:bg-amber-200 text-amber-900'
            }`}
          >
            <span>🎙️</span>
            <span>{listening ? 'Listening...' : 'Voice'}</span>
          </button>
        )}
      </div>

      {!isAuthenticated ? (
        <AuthPanel
          title="Sign in to Ask the Match"
          subtitle="Authenticated fans can query live match intelligence (5 questions / 30s)."
        />
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTED_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={asking}
                onClick={() => {
                  setQuestion(q);
                  submitQuestion(q);
                }}
                className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-indigo-50 hover:text-[#5B3DF5] text-slate-700 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
              >
                {q}
              </button>
            ))}
          </div>

          <form onSubmit={handleFormSubmit} className="flex gap-2">
            <label htmlFor="ask-match-input" className="sr-only">
              Ask a question about the match
            </label>
            <input
              id="ask-match-input"
              type="text"
              maxLength={300}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about score, run rate, wickets, or last over..."
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl bg-slate-50 border-2 border-slate-200 focus:border-[#5B3DF5] focus:bg-white focus:outline-none text-sm font-medium text-slate-800 placeholder:text-slate-400"
            />
            <button
              type="submit"
              disabled={asking || question.trim().length < 3}
              className="btn-tactile shrink-0 px-4 py-2.5 rounded-2xl bg-[#5B3DF5] hover:bg-indigo-700 text-white text-xs sm:text-sm font-extrabold shadow-[0_4px_0_#4328D4] disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              {asking ? 'Thinking...' : 'Ask AI'}
            </button>
          </form>

          {error && (
            <div
              role="alert"
              className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700"
            >
              {error}
            </div>
          )}

          {result && (
            <div className="rounded-2xl bg-indigo-50/75 border border-indigo-100 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#5B3DF5] truncate">
                  Q: {result.question}
                </span>
                <StatusBadge variant={result.source === 'gemini' ? 'ai' : 'fallback'}>
                  {result.source === 'gemini' ? 'Gemini AI' : 'Match Data Fallback'}
                </StatusBadge>
              </div>
              <p className="text-xs sm:text-sm font-medium text-slate-800 leading-relaxed">
                {result.answer}
              </p>
            </div>
          )}
        </>
      )}
    </BroadcastCard>
  );
}
