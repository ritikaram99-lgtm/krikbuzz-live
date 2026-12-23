import { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { BroadcastCard } from './ui.jsx';

export default function AuthPanel({ title = 'Sign in to continue', subtitle }) {
  const { login, signup, sessionMessage } = useAuth();
  const [mode, setMode] = useState('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      if (mode === 'login') {
        await login({ email, password });
      } else {
        await signup({ name, email, password });
      }
    } catch (err) {
      setError(err?.message || 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <BroadcastCard aria-label="Authentication" className="mx-auto max-w-md p-6 sm:p-7">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-2xl bg-indigo-50 border border-indigo-100 text-[#5B3DF5] flex items-center justify-center text-lg shrink-0">
          🏏
        </div>
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">{title}</h2>
          {subtitle && <p className="mt-0.5 text-xs font-medium text-slate-500">{subtitle}</p>}
        </div>
      </div>

      {sessionMessage && (
        <div
          role="status"
          className="mt-4 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-800"
        >
          {sessionMessage}
        </div>
      )}

      <div className="mt-5 grid grid-cols-2 gap-1 rounded-2xl border border-slate-200 bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => {
            setMode('login');
            setError('');
          }}
          className={`rounded-xl py-2 text-xs font-extrabold transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#5B3DF5] ${
            mode === 'login'
              ? 'bg-[#5B3DF5] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Sign In
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('signup');
            setError('');
          }}
          className={`rounded-xl py-2 text-xs font-extrabold transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-[#5B3DF5] ${
            mode === 'signup'
              ? 'bg-[#5B3DF5] text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Create Fan Account
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        {mode === 'signup' && (
          <div>
            <label htmlFor="auth-name" className="block text-xs font-extrabold text-slate-600">
              Display Name
            </label>
            <input
              id="auth-name"
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Rohit Fan"
              className="mt-1.5 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#5B3DF5] focus:bg-white focus:outline-none"
            />
          </div>
        )}

        <div>
          <label htmlFor="auth-email" className="block text-xs font-extrabold text-slate-600">
            Email Address
          </label>
          <input
            id="auth-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="fan@example.com"
            className="mt-1.5 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#5B3DF5] focus:bg-white focus:outline-none"
          />
        </div>

        <div>
          <label htmlFor="auth-password" className="block text-xs font-extrabold text-slate-600">
            Password
          </label>
          <input
            id="auth-password"
            type="password"
            required
            minLength={mode === 'signup' ? 8 : 1}
            maxLength={72}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={mode === 'signup' ? 'At least 8 characters' : 'Enter your password'}
            className="mt-1.5 w-full rounded-2xl border-2 border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-[#5B3DF5] focus:bg-white focus:outline-none"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-2xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-700"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="btn-tactile w-full rounded-2xl bg-gradient-to-r from-emerald-500 to-[#10B981] px-4 py-3 text-sm font-display font-bold text-white shadow-[0_5px_0_#059669,0_10px_20px_rgba(16,185,129,0.25)] hover:brightness-105 disabled:opacity-60 disabled:cursor-not-allowed transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500"
        >
          {submitting
            ? mode === 'login'
              ? 'Signing in...'
              : 'Creating account...'
            : mode === 'login'
              ? 'Sign In'
              : 'Sign Up as Fan'}
        </button>
      </form>
    </BroadcastCard>
  );
}
