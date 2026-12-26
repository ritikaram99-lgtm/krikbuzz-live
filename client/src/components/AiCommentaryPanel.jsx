import { BroadcastCard, StatusBadge } from './ui.jsx';

export default function AiCommentaryPanel({
  items = [],
  inningsSummary = null,
  loading = false,
  error = '',
  onRetry,
}) {
  return (
    <BroadcastCard aria-label="AI Innings Summary and Commentary" className="p-4 sm:p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-indigo-50 border border-indigo-100 text-base flex items-center justify-center shrink-0">
            ✨
          </div>
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">
              AI Innings Summary
            </h2>
            <p className="text-xs font-medium text-slate-500">
              3-highlight innings breakdown · Ball commentary appears inline in the timeline
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-extrabold tabular-nums shrink-0">
          {items.length} {items.length === 1 ? 'note' : 'notes'}
        </span>
      </div>

      {inningsSummary ? (
        <div className="rounded-2xl border-2 border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
              Innings {inningsSummary.innings} Summary
            </span>
            <StatusBadge variant={inningsSummary.source === 'gemini' ? 'ai' : 'fallback'}>
              {inningsSummary.source === 'gemini' ? 'Gemini AI' : 'Fallback'}
            </StatusBadge>
          </div>
          <p className="text-sm font-bold text-slate-900">{inningsSummary.summary}</p>
          <ul className="list-disc pl-4 space-y-1 text-xs font-medium text-slate-700">
            {(inningsSummary.highlights || []).map((h, i) => (
              <li key={i}>{h}</li>
            ))}
          </ul>
        </div>
      ) : (
        <div className="rounded-2xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-3 text-xs font-medium text-slate-600">
          {loading
            ? 'Loading AI broadcast notes...'
            : 'Innings summary will generate automatically with 3 grounded highlights when the current innings completes. Per-ball AI commentary is shown directly under each delivery in the Live Timeline.'}
        </div>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-rose-50 p-3.5 text-xs font-bold text-rose-700 flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          {typeof onRetry === 'function' && (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-xl border border-rose-300 bg-white px-2.5 py-1 font-extrabold hover:bg-rose-100 cursor-pointer"
            >
              Retry
            </button>
          )}
        </div>
      )}
    </BroadcastCard>
  );
}
