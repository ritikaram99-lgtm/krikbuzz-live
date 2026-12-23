export function BroadcastCard({ className = '', children, ...props }) {
  return (
    <section
      className={`rounded-3xl border border-slate-200/80 bg-white shadow-[0_6px_20px_-4px_rgba(15,23,42,0.06),0_2px_6px_-1px_rgba(15,23,42,0.03)] ${className}`}
      {...props}
    >
      {children}
    </section>
  );
}

const BADGE_VARIANTS = {
  live: 'border-emerald-200 bg-emerald-100 text-emerald-800',
  ai: 'border-indigo-200 bg-indigo-50 text-[#5B3DF5]',
  fallback: 'border-slate-200 bg-slate-100 text-slate-700',
  warning: 'border-amber-200 bg-amber-100 text-amber-800',
  danger: 'border-rose-200 bg-rose-100 text-rose-700',
  neutral: 'border-slate-200 bg-slate-100 text-slate-700',
};

export function StatusBadge({ variant = 'neutral', pulse = false, className = '', children }) {
  const styles = BADGE_VARIANTS[variant] || BADGE_VARIANTS.neutral;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold uppercase tracking-wider ${styles} ${className}`}
    >
      {pulse && <span className="h-1.5 w-1.5 rounded-full bg-current animate-ping" />}
      {children}
    </span>
  );
}

export function ErrorBanner({ title, message, onRetry, retryLabel = 'Retry' }) {
  return (
    <div
      role="alert"
      className="rounded-3xl border-2 border-rose-200 bg-rose-50 p-5 sm:p-6 text-center shadow-sm"
    >
      {title && <h2 className="font-display text-base font-bold text-rose-900">{title}</h2>}
      <p className={`${title ? 'mt-1.5' : ''} text-sm font-medium text-rose-800`}>{message}</p>
      {typeof onRetry === 'function' && (
        <button
          type="button"
          onClick={onRetry}
          className="btn-tactile mt-4 inline-flex items-center rounded-2xl border border-rose-300 bg-white px-4 py-2 text-xs font-extrabold text-rose-700 hover:bg-rose-100 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-500"
        >
          {retryLabel}
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, description, action }) {
  return (
    <div className="rounded-3xl border border-slate-200/80 bg-white p-8 sm:p-10 text-center shadow-sm">
      <h2 className="font-display text-lg font-bold text-slate-900">{title}</h2>
      {description && (
        <p className="mt-1.5 text-sm font-medium text-slate-500 max-w-md mx-auto">{description}</p>
      )}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function SkeletonBlock({ className = 'h-28' }) {
  return (
    <div
      className={`rounded-3xl border border-slate-200/70 bg-white/70 animate-pulse ${className}`}
    />
  );
}
