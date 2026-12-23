import { BroadcastCard, StatusBadge } from './ui.jsx';

export default function AiCommentaryPanel({
  items = [],
  inningsSummary = null,
  loading = false,
  error = '',
  onRetry,
}) {
  return (
    <BroadcastCard aria-label="Live AI commentary" className="p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-indigo-50 border border-indigo-100 text-base flex items-center justify-center">
            🎙️
          </div>
          <div>
            <h2 className="font-display font-bold text-base text-slate-900">AI Commentary</h2>
            <p className="text-xs font-medium text-slate-500">
              Grounded 1-line broadcast notes per delivery
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-extrabold tabular-nums">
          {items.length} {items.length === 1 ? 'note' : 'notes'}
        </span>
      </div>

      {inningsSummary && (
        <div className="mt-4 rounded-2xl border-2 border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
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
      )}

      {loading && items.length === 0 && (
        <div className="py-8 text-center text-sm font-medium text-slate-500">
          Loading commentary...
        </div>
      )}

      {!loading && error && (
        <div
          role="alert"
          className="mt-4 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs font-bold text-rose-700 flex items-center justify-between gap-3"
        >
          <span>{error}</span>
          {typeof onRetry === 'function' && (
            <button
              type="button"
              onClick={onRetry}
              className="rounded-xl border border-rose-300 bg-white px-2.5 py-1 font-extrabold hover:bg-rose-100"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <div className="py-8 text-center text-sm font-medium text-slate-500">
          Commentary will appear automatically as new deliveries are bowled.
        </div>
      )}

      {items.length > 0 && (
        <ul className="mt-4 space-y-2.5 max-h-[300px] overflow-y-auto pr-1 kb-scroll">
          {items.map((item) => {
            const isAi = item.source === 'gemini';
            return (
              <li
                key={item.ballId || item.seq}
                className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-extrabold text-[#5B3DF5]">
                    Ov {item.over}.{item.ballInOver} &middot; #{item.seq}
                  </span>
                  <StatusBadge variant={isAi ? 'ai' : 'fallback'}>
                    {isAi ? 'Gemini AI' : 'Fallback'}
                  </StatusBadge>
                </div>
                <p className="text-xs sm:text-sm font-medium text-slate-800 leading-relaxed">
                  {item.text}
                </p>
              </li>
            );
          })}
        </ul>
      )}
    </BroadcastCard>
  );
}
