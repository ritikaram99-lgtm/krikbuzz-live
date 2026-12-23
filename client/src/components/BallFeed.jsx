import { formatBallOverNotation, getBallBadge } from '../utils/cricketFormatters.js';

const PILL_STYLES = {
  four: 'bg-sky-500/20 text-sky-300 border-sky-400/40',
  six: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/50',
  wicket: 'bg-rose-500/20 text-rose-300 border-rose-400/50',
  extra: 'bg-amber-500/20 text-amber-300 border-amber-400/40',
  dot: 'bg-slate-800 text-slate-400 border-slate-700',
  run: 'bg-slate-800 text-slate-200 border-slate-700',
};

export default function BallFeed({ balls = [] }) {
  return (
    <section
      aria-label="Live ball-by-ball feed"
      className="rounded-2xl border border-slate-800/90 bg-[#0D1424] p-5 sm:p-6 shadow-lg flex flex-col"
    >
      <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-800/80">
        <div>
          <h2 className="text-base font-semibold text-white">Ball-by-Ball Feed</h2>
          <p className="text-xs text-slate-400">
            Persisted PostgreSQL deliveries streamed via WebSocket
          </p>
        </div>
        <span className="rounded-md border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs font-medium tabular-nums text-slate-300">
          {balls.length} {balls.length === 1 ? 'ball' : 'balls'}
        </span>
      </div>

      {balls.length === 0 ? (
        <div className="py-12 text-center text-sm text-slate-400">
          No deliveries recorded yet for this match.
        </div>
      ) : (
        <ul className="mt-4 space-y-2.5 max-h-[540px] overflow-y-auto pr-1">
          {balls.map((ball, idx) => {
            const badge = getBallBadge(ball);
            const pillClass = PILL_STYLES[badge.tone] || PILL_STYLES.run;
            const totalBallRuns = ball.runs + ball.extras;

            return (
              <li
                key={ball.sequenceNumber}
                className={`rounded-xl border border-slate-800/80 bg-[#090F1D] p-3.5 flex items-start justify-between gap-3 ${
                  idx === 0 ? 'animate-ball-enter ring-1 ring-emerald-500/20' : ''
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={`mt-0.5 flex h-9 w-10 shrink-0 items-center justify-center rounded-lg border text-xs font-bold tabular-nums ${pillClass}`}
                  >
                    {badge.label}
                  </span>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                      <span className="font-mono font-semibold text-slate-200">
                        Ov {formatBallOverNotation(ball)}
                      </span>
                      <span>&middot;</span>
                      <span>Innings {ball.innings}</span>
                      <span>&middot;</span>
                      <span className="font-mono">#{ball.sequenceNumber}</span>
                    </div>

                    <p className="mt-1 text-sm text-slate-200">
                      <span className="font-medium text-white">{ball.bowler}</span> to{' '}
                      <span className="font-medium text-white">{ball.batter}</span> —{' '}
                      <span className="text-slate-300">{badge.description}</span>
                    </p>
                  </div>
                </div>

                <span className="shrink-0 text-xs font-semibold tabular-nums text-slate-400">
                  +{totalBallRuns}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
