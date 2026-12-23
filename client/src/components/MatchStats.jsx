import { formatBallOverNotation, getBallBadge } from '../utils/cricketFormatters.js';
import { BroadcastCard } from './ui.jsx';

const TONE_CLASSES = {
  six: 'bg-gradient-to-br from-emerald-500 to-[#B8F135] text-slate-950 border-emerald-400 shadow-xs',
  four: 'bg-gradient-to-br from-blue-600 to-[#5B3DF5] text-white border-blue-500 shadow-xs',
  wicket: 'bg-rose-600 text-white border-rose-500 shadow-xs',
  extra: 'bg-amber-200 text-amber-950 border-amber-300',
  dot: 'bg-slate-100 text-slate-600 border-slate-200',
  run: 'bg-indigo-50 text-[#5B3DF5] border-indigo-200',
};

export default function MatchStats({ balls = [], lastSequence = 0, onSelectBall }) {
  const recentBalls = balls.slice(0, 12);

  return (
    <BroadcastCard aria-label="Recent deliveries" className="p-4 sm:p-5">
      <div className="flex items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <span aria-hidden="true">🎯</span>
          <h2 className="font-display font-bold text-sm sm:text-base text-slate-800 uppercase tracking-wide">
            Recent Deliveries
          </h2>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-xs font-extrabold tabular-nums">
          Seq #{lastSequence}
        </span>
      </div>

      {recentBalls.length === 0 ? (
        <p className="text-sm font-medium text-slate-500">
          Waiting for the first delivery from the match engine...
        </p>
      ) : (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 kb-scroll">
          {recentBalls.map((ball, idx) => {
            const badge = getBallBadge(ball);
            const toneClass = TONE_CLASSES[badge.tone] || TONE_CLASSES.run;
            const overLabel = formatBallOverNotation(ball);

            return (
              <button
                key={ball.sequenceNumber}
                type="button"
                onClick={() => onSelectBall?.(ball.sequenceNumber)}
                title={`Over ${overLabel} — ${ball.bowler} to ${ball.batter}: ${badge.description}`}
                aria-label={`Jump to Over ${overLabel} delivery ${badge.description}`}
                className={`shrink-0 min-w-[44px] px-2.5 py-1.5 rounded-2xl border-2 font-display font-bold text-xs flex flex-col items-center justify-center transition hover:scale-105 cursor-pointer ${toneClass} ${
                  idx === 0 ? 'animate-chip-in ring-2 ring-indigo-300' : ''
                }`}
              >
                <span className="text-sm leading-none">{badge.label}</span>
                <span className="text-[9px] font-sans font-bold opacity-80 mt-0.5 tabular-nums">
                  {overLabel}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </BroadcastCard>
  );
}
