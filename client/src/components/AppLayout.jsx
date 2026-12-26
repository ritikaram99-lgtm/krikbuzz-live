import { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import AuthPanel from './AuthPanel.jsx';
import { StatusBadge } from './ui.jsx';

const NAV_ITEMS = [
  { id: 'match-centre', label: 'Match Centre', mobileLabel: 'Match', icon: '🏏' },
  { id: 'predictions', label: 'Predictions', mobileLabel: 'Predict', icon: '🎯' },
  { id: 'leaderboard', label: 'Leaderboard', mobileLabel: 'Leaders', icon: '🏆' },
  { id: 'fan-arena', label: 'Fan Arena', mobileLabel: 'Fan Chat', icon: '💬' },
];

function getInitials(name = '') {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('') || 'U'
  );
}

export default function AppLayout({
  activeTab = 'match-centre',
  onTabChange,
  isLive = false,
  children,
}) {
  const { isAuthenticated, user, logout } = useAuth();
  const [installPrompt, setInstallPrompt] = useState(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  useEffect(() => {
    if (isAuthenticated) {
      setAuthModalOpen(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (!authModalOpen) return undefined;
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setAuthModalOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [authModalOpen]);

  useEffect(() => {
    function handleBeforeInstall(event) {
      event.preventDefault();
      setInstallPrompt(event);
    }

    function handleInstalled() {
      setInstallPrompt(null);
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  async function handleInstallClick() {
    if (!installPrompt) return;
    try {
      await installPrompt.prompt();
      await installPrompt.userChoice;
    } catch {
      // Ignore install prompt cancellation
    } finally {
      setInstallPrompt(null);
    }
  }

  function handleNavClick(item) {
    if (typeof onTabChange !== 'function') return;
    onTabChange(item.id);
  }

  return (
    <div className="min-h-screen flex flex-col text-slate-900">
      {/* Decorative Floating Cricket Stickers (Background Atmosphere) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0" aria-hidden="true">
        <svg
          className="hidden md:block absolute top-24 right-8 w-16 h-16 opacity-25 animate-float-slow"
          viewBox="0 0 64 64"
          fill="none"
        >
          <circle cx="32" cy="32" r="26" fill="#EF4444" stroke="#B91C1C" strokeWidth="3" />
          <path
            d="M16 14C26 24 26 40 16 50"
            stroke="#FEF2F2"
            strokeWidth="2.5"
            strokeDasharray="4 3"
            strokeLinecap="round"
          />
          <path
            d="M48 14C38 24 38 40 48 50"
            stroke="#FEF2F2"
            strokeWidth="2.5"
            strokeDasharray="4 3"
            strokeLinecap="round"
          />
          <circle cx="24" cy="20" r="4" fill="#FCA5A5" opacity="0.6" />
        </svg>

        <svg
          className="hidden lg:block absolute bottom-16 left-6 w-20 h-20 opacity-20 animate-float-slow"
          style={{ animationDelay: '1.8s' }}
          viewBox="0 0 80 80"
          fill="none"
        >
          <g transform="rotate(-32 40 40)">
            <rect
              x="34"
              y="8"
              width="12"
              height="44"
              rx="4"
              fill="#F59E0B"
              stroke="#B45309"
              strokeWidth="2.5"
            />
            <rect x="37" y="52" width="6" height="20" rx="3" fill="#5B3DF5" />
          </g>
          <g transform="rotate(32 40 40)">
            <rect
              x="34"
              y="8"
              width="12"
              height="44"
              rx="4"
              fill="#FBBF24"
              stroke="#B45309"
              strokeWidth="2.5"
            />
            <rect x="37" y="52" width="6" height="20" rx="3" fill="#10B981" />
          </g>
        </svg>
      </div>

      {/* Top Navigation Header */}
      <header className="sticky top-0 z-40 bg-white/90 backdrop-blur-md border-b border-slate-200/80 shadow-xs">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 h-16 sm:h-[72px] flex items-center justify-between gap-2">
          {/* Brand Logo */}
          <button
            type="button"
            onClick={() => handleNavClick(NAV_ITEMS[0])}
            className="flex items-center gap-2.5 sm:gap-3 text-left shrink-0 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B3DF5]"
          >
            <div className="relative flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#5B3DF5] via-[#6C4DF6] to-indigo-700 shadow-md shadow-indigo-500/20 border-2 border-white">
              <svg
                className="w-6 h-6 text-[#B8F135]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M7 5v14M12 5v14M17 5v14" />
                <path d="M6 5h5M13 5h5" stroke="#FBBF24" />
                <circle cx="18.5" cy="16.5" r="3" fill="#EF4444" stroke="#FFFFFF" strokeWidth="1.5" />
              </svg>
              {isLive && (
                <span className="absolute -top-1 -right-1 h-3.5 w-3.5 rounded-full bg-emerald-500 border-2 border-white" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-display font-bold text-lg sm:text-xl tracking-tight text-slate-900">
                  Krikbuzz
                </span>
                {isLive && (
                  <StatusBadge variant="live" pulse>
                    Live
                  </StatusBadge>
                )}
              </div>
              <p className="hidden sm:block text-[11px] font-medium text-slate-500">
                Every Ball. Every Fan. Every Moment.
              </p>
            </div>
          </button>

          {/* Desktop Nav Pills */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center bg-slate-100/90 p-1.5 rounded-2xl border border-slate-200/70"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = item.id === activeTab;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`px-4 py-2 rounded-xl text-sm font-bold transition-all flex items-center gap-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B3DF5] cursor-pointer ${
                    isActive
                      ? 'bg-[#5B3DF5] text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                  }`}
                >
                  <span aria-hidden="true">{item.icon}</span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* User Profile Chip / Sign In Hint */}
          <div className="flex items-center gap-2 shrink-0">
            {installPrompt && (
              <button
                type="button"
                onClick={handleInstallClick}
                className="btn-tactile rounded-full bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3 py-1.5 text-xs font-extrabold text-[#5B3DF5] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#5B3DF5]"
              >
                <span aria-hidden="true">📲 </span>
                <span className="hidden sm:inline">Install App</span>
                <span className="sm:hidden">Install</span>
              </button>
            )}
            {isAuthenticated && user ? (
              <div className="flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full bg-amber-50 border border-amber-200/90 shadow-xs">
                <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-gradient-to-tr from-amber-400 to-orange-500 text-white font-display font-bold text-xs sm:text-sm flex items-center justify-center ring-2 ring-white">
                  {getInitials(user.name)}
                </div>
                <div className="leading-tight hidden sm:block">
                  <div className="text-xs font-extrabold text-slate-800 flex items-center gap-1">
                    <span className="max-w-[100px] truncate">{user.name}</span>
                    <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-indigo-100 text-indigo-700 font-bold">
                      {user.role}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => logout()}
                  className="ml-1 rounded-full bg-white hover:bg-rose-50 px-2.5 py-1 text-[11px] font-extrabold text-slate-700 hover:text-rose-700 border border-slate-200 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#5B3DF5]"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="rounded-full bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3.5 py-1.5 text-xs font-extrabold text-[#5B3DF5] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#5B3DF5]"
              >
                Fan Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 flex-1 mx-auto w-full max-w-7xl px-3 sm:px-6 pt-4 sm:pt-6 pb-24 md:pb-10">
        {children}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 px-2 py-1.5 shadow-[0_-6px_20px_rgba(15,23,42,0.06)]"
      >
        <div className="grid grid-cols-4 gap-1">
          {NAV_ITEMS.map((item) => {
            const isActive = item.id === activeTab;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex flex-col items-center justify-center py-1.5 rounded-2xl font-bold text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-[#5B3DF5] ${
                  isActive
                    ? 'bg-indigo-50 text-[#5B3DF5]'
                    : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <span className="text-base leading-none mb-0.5" aria-hidden="true">
                  {item.icon}
                </span>
                <span>{item.mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Preserved-Context Authentication Modal */}
      {authModalOpen && !isAuthenticated && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Fan authentication"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAuthModalOpen(false);
          }}
        >
          <div className="relative w-full max-w-md max-h-[92dvh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setAuthModalOpen(false)}
              aria-label="Close sign in modal"
              className="absolute right-3 top-3 z-10 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-sm flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-[#5B3DF5]"
            >
              ✕
            </button>
            <AuthPanel
              title="Sign in to Krikbuzz Live"
              subtitle="Sign in or create a fan account without leaving your current view."
              onSuccess={() => setAuthModalOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
