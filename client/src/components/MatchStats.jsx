import { formatBallOverNotation, getBallBadge } from '../utils/cricketFormatters.js';

const TONE_CLASSES = {
  four: 'border-sky-400/40 bg-sky-500/15 text-sky-300',
  six: 'border-emerald-400/50 bg-emerald-500/20 text-emerald-300',
  wicket: 'border-rose-400/50 bg-rose-500/20 text-rose-300',
  extra: 'border-amber-400/40 bg-amber-500/15 text-amber-300',
  dot: 'border-slate-700 bg-slate-800/70 text-slate-400',
  run: 'border-slate-700 bg-slate-800 text-slate-100',
};

export default function MatchStats({ balls = [], lastSequence = 0 }) {
  const recentBalls = balls.slice(0, 12);

  return (
    <section
      aria-label="Recent deliveries"
      className="rounded-2xl border border-slate-800/90 bg-[#0D1424] p-5 shadow-lg"
    >
      <div className="flex items-center justify-between gap-2 mb-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
          Recent Deliveries
        </h2>
        <span className="text-xs font-mono text-slate-400">
          Seq #{lastSequence}
        </span>
      </div>

      {recentBalls.length === 0 ? (
        <p className="text-sm text-slate-400">
          Waiting for the first delivery from the match engine...
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {recentBalls.map((ball) => {
            const badge = getBallBadge(ball);
            const toneClass = TONE_CLASSES[badge.tone] || TONE_CLASSES.run;

            return (
              <div
                key={ball.sequenceNumber}
                title={`Over ${formatBallOverNotation(ball)} — ${ball.bowler} to ${ball.batter}: ${badge.description}`}
                className={`flex h-9 min-w-[2.25rem] px-2 items-center justify-center rounded-lg border text-xs font-bold tabular-nums transition-transform ${toneClass}`}
              >
                {badge.label}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
