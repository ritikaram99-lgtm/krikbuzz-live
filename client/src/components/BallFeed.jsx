import { formatBallOverNotation, getBallBadge } from '../utils/cricketFormatters.js';
import { BroadcastCard } from './ui.jsx';

const PILL_STYLES = {
  four: 'bg-[#B8F135] text-slate-950 border-lime-400',
  six: 'bg-emerald-500 text-white border-emerald-600',
  wicket: 'bg-rose-500 text-white border-rose-600',
  extra: 'bg-amber-400 text-slate-950 border-amber-500',
  dot: 'bg-slate-100 text-slate-600 border-slate-200',
  run: 'bg-indigo-100 text-[#5B3DF5] border-indigo-200',
};

const ROW_STYLES = {
  four: 'border-lime-300 bg-lime-50/40',
  six: 'border-emerald-300 bg-emerald-50/40',
  wicket: 'border-rose-300 bg-rose-50/50',
};

export default function BallFeed({ balls = [] }) {
  return (
    <BroadcastCard aria-label="Live ball-by-ball feed" className="p-4 sm:p-5 flex flex-col">
      <div className="flex items-center justify-between gap-2 pb-3.5 mb-3.5 border-b border-slate-100">
        <div>
          <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
            Ball-by-Ball Feed
            <span className="w-2 h-2 rounded-full bg-[#10B981] animate-ping" />
          </h2>
          <p className="text-xs font-medium text-slate-500">
            Persisted PostgreSQL deliveries streamed live
          </p>
        </div>
        <span className="px-3 py-1 rounded-full bg-indigo-50 text-[#5B3DF5] text-xs font-extrabold border border-indigo-100 tabular-nums">
          {balls.length} {balls.length === 1 ? 'ball' : 'balls'}
        </span>
      </div>

      {balls.length === 0 ? (
        <div className="py-12 text-center text-sm font-medium text-slate-500">
          No deliveries recorded yet for this match.
        </div>
      ) : (
        <ul className="space-y-2.5 max-h-[540px] overflow-y-auto pr-1 kb-scroll">
          {balls.map((ball, idx) => {
            const badge = getBallBadge(ball);
            const pillClass = PILL_STYLES[badge.tone] || PILL_STYLES.run;
            const rowAccent =
              idx === 0 && ROW_STYLES[badge.tone]
                ? ROW_STYLES[badge.tone]
                : 'border-slate-200/80 bg-white';
            const totalBallRuns = ball.runs + ball.extras;

            return (
              <li
                key={ball.sequenceNumber}
                className={`rounded-2xl border p-3.5 flex items-start justify-between gap-3 transition hover:shadow-xs ${rowAccent} ${
                  idx === 0 ? 'animate-chip-in' : ''
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <span
                    className={`w-10 h-10 shrink-0 rounded-xl border-2 font-display font-bold text-sm flex items-center justify-center ${pillClass}`}
                  >
                    {badge.label}
                  </span>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold text-slate-400">
                      <span>Ov {formatBallOverNotation(ball)}</span>
                      <span>&middot;</span>
                      <span>Inn {ball.innings}</span>
                      <span>&middot;</span>
                      <span className="text-[#5B3DF5]">#{ball.sequenceNumber}</span>
                    </div>

                    <p className="mt-0.5 text-sm font-bold text-slate-900 leading-snug">
                      {ball.bowler} to {ball.batter} —{' '}
                      <span className="text-[#5B3DF5]">{badge.description}</span>
                    </p>
                  </div>
                </div>

                <span className="shrink-0 px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-extrabold tabular-nums">
                  {ball.isWicket ? 'OUT' : `+${totalBallRuns}`}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </BroadcastCard>
  );
}
