import { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';

const NAV_ITEMS = [
  { id: 'match-centre', label: 'Match Centre', enabled: true },
  { id: 'predictions', label: 'Predictions', enabled: true },
  { id: 'leaderboard', label: 'Leaderboard', enabled: true },
  { id: 'fan-arena', label: 'Fan Arena', enabled: false },
];

export default function AppLayout({
  activeTab = 'match-centre',
  onTabChange,
  isLive = false,
  children,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { isAuthenticated, user, logout } = useAuth();

  function handleNavClick(item) {
    if (!item.enabled || typeof onTabChange !== 'function') {
      return;
    }
    onTabChange(item.id);
    setMobileMenuOpen(false);
  }

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100 flex flex-col">
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#0B1120]/90 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-16 items-center justify-between gap-4">
            {/* Brand */}
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-bold tracking-tight">
                KL
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-base sm:text-lg font-bold tracking-tight text-white">
                    Krikbuzz Live
                  </span>
                  {isLive && (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      Live
                    </span>
                  )}
                </div>
                <p className="hidden sm:block text-xs text-slate-400">
                  Every Ball. Every Fan. Every Moment.
                </p>
              </div>
            </div>

            {/* Desktop Nav */}
            <div className="hidden md:flex items-center gap-3">
              <nav aria-label="Primary navigation" className="flex items-center gap-1">
                {NAV_ITEMS.map((item) => {
                  const isActive = item.id === activeTab;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={!item.enabled}
                      onClick={() => handleNavClick(item)}
                      aria-current={isActive ? 'page' : undefined}
                      title={item.enabled ? item.label : `${item.label} — Coming in next milestone`}
                      className={`rounded-lg px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 ${
                        isActive
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                          : item.enabled
                            ? 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                            : 'text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </nav>

              {isAuthenticated && user && (
                <div className="flex items-center gap-2 pl-3 border-l border-slate-800">
                  <span className="text-xs font-medium text-slate-300">
                    {user.name}
                    <span className="ml-1.5 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-emerald-300">
                      {user.role}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => logout()}
                    className="rounded-lg border border-slate-700 bg-slate-800/70 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors focus-visible:outline-2 focus-visible:outline-emerald-400"
                  >
                    Sign Out
                  </button>
                </div>
              )}
            </div>

            {/* Mobile menu toggle */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav"
              aria-label="Toggle navigation menu"
              className="md:hidden rounded-lg border border-slate-700 bg-slate-800/70 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
            >
              {mobileMenuOpen ? 'Close' : 'Menu'}
            </button>
          </div>

          {/* Mobile Nav */}
          {mobileMenuOpen && (
            <nav
              id="mobile-nav"
              aria-label="Mobile navigation"
              className="md:hidden border-t border-slate-800/80 py-3 flex flex-col gap-1"
            >
              {NAV_ITEMS.map((item) => {
                const isActive = item.id === activeTab;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!item.enabled}
                    onClick={() => handleNavClick(item)}
                    aria-current={isActive ? 'page' : undefined}
                    className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium text-left focus-visible:outline-2 focus-visible:outline-emerald-400 ${
                      isActive
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        : item.enabled
                          ? 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                          : 'text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <span>{item.label}</span>
                    {!item.enabled && (
                      <span className="text-[11px] uppercase tracking-wider text-slate-600">
                        Soon
                      </span>
                    )}
                  </button>
                );
              })}

              {isAuthenticated && user && (
                <div className="mt-2 pt-2 border-t border-slate-800/80 flex items-center justify-between px-3">
                  <span className="text-xs text-slate-300">
                    {user.name} ({user.role})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      setMobileMenuOpen(false);
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200"
                  >
                    Sign Out
                  </button>
                </div>
              )}
            </nav>
          )}
        </div>
      </header>

      <main className="flex-1 mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}
