import { useMemo, useState } from 'react';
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
  const [pinnedOverKey, setPinnedOverKey] = useState(null);

  const overGroups = useMemo(() => {
    if (!Array.isArray(balls) || balls.length === 0) {
      return [];
    }

    const chronological = [...balls].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
    const groupsMap = new Map();

    for (const ball of chronological) {
      const key = `${ball.cycle ?? 1}:${ball.innings}:${ball.over}`;
      if (!groupsMap.has(key)) {
        groupsMap.set(key, {
          key,
          cycle: ball.cycle ?? 1,
          innings: ball.innings,
          over: ball.over,
          balls: [],
          runs: 0,
          wickets: 0,
        });
      }
      const group = groupsMap.get(key);
      group.balls.push(ball);
      group.runs += (ball.runs || 0) + (ball.extras || 0);
      if (ball.isWicket) group.wickets += 1;
    }

    return Array.from(groupsMap.values());
  }, [balls]);

  const latestIndex = overGroups.length - 1;
  const pinnedIndex =
    pinnedOverKey !== null ? overGroups.findIndex((g) => g.key === pinnedOverKey) : -1;
  const isFollowingLive = pinnedOverKey === null || pinnedIndex === -1 || pinnedIndex === latestIndex;
  const activeIndex = isFollowingLive ? latestIndex : pinnedIndex;
  const activeGroup = activeIndex >= 0 ? overGroups[activeIndex] : null;

  const hasPrevOver = activeIndex > 0;
  const hasNextOver = activeIndex >= 0 && activeIndex < latestIndex;

  function handlePrevOver() {
    if (!hasPrevOver) return;
    setPinnedOverKey(overGroups[activeIndex - 1].key);
  }

  function handleNextOver() {
    if (!hasNextOver) return;
    const nextIdx = activeIndex + 1;
    if (nextIdx >= latestIndex) {
      setPinnedOverKey(null);
    } else {
      setPinnedOverKey(overGroups[nextIdx].key);
    }
  }

  function handleJumpLive() {
    setPinnedOverKey(null);
  }

  return (
    <BroadcastCard aria-label="Recent deliveries by over" className="p-3.5 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 min-w-0">
          <span aria-hidden="true">🎯</span>
          <h2 className="font-display font-bold text-sm sm:text-base text-slate-800 uppercase tracking-wide">
            Recent Deliveries
          </h2>
          {activeGroup && (
            <span className="px-2 py-0.5 rounded-full bg-indigo-50 text-[#5B3DF5] border border-indigo-200 text-[11px] sm:text-xs font-extrabold tabular-nums">
              Over {activeGroup.over} · Inn {activeGroup.innings}
            </span>
          )}
          {activeGroup && (
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-bold tabular-nums">
              {activeGroup.runs} {activeGroup.runs === 1 ? 'run' : 'runs'}
              {activeGroup.wickets > 0
                ? ` · ${activeGroup.wickets} ${activeGroup.wickets === 1 ? 'wkt' : 'wkts'}`
                : ''}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!isFollowingLive && overGroups.length > 0 && (
            <button
              type="button"
              onClick={handleJumpLive}
              className="px-2.5 py-0.5 rounded-full bg-emerald-500 hover:bg-emerald-600 text-white text-[11px] font-extrabold shadow-xs transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#5B3DF5]"
            >
              ● Live
            </button>
          )}
          {isFollowingLive && overGroups.length > 0 && (
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-extrabold">
              ● Live Over
            </span>
          )}
          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 text-[11px] font-extrabold tabular-nums">
            Seq #{lastSequence}
          </span>
        </div>
      </div>

      {!activeGroup ? (
        <p className="text-sm font-medium text-slate-500">
          Waiting for the first delivery from the match engine...
        </p>
      ) : (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handlePrevOver}
            disabled={!hasPrevOver}
            aria-label="Previous over"
            title="Previous over"
            className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-full border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-200 hover:text-[#5B3DF5] text-slate-700 flex items-center justify-center disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#5B3DF5]"
          >
            <svg
              className="w-4 h-4"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12.5 15L7.5 10L12.5 5" />
            </svg>
          </button>

          <div className="flex-1 min-w-0 overflow-x-auto py-0.5 kb-scroll">
            <div className="mx-auto flex items-center gap-1.5 sm:gap-2 w-max">
              {activeGroup.balls.map((ball) => {
                const badge = getBallBadge(ball);
                const toneClass = TONE_CLASSES[badge.tone] || TONE_CLASSES.run;
                const overLabel = formatBallOverNotation(ball);
                const isLatestBall = ball.sequenceNumber === lastSequence;

                return (
                  <button
                    key={ball.sequenceNumber}
                    type="button"
                    onClick={() => onSelectBall?.(ball.sequenceNumber)}
                    title={`Over ${overLabel} — ${ball.bowler} to ${ball.batter}: ${badge.description}`}
                    aria-label={`Jump to Over ${overLabel} delivery ${badge.description}`}
                    className={`shrink-0 min-w-[40px] sm:min-w-[44px] px-2 sm:px-2.5 py-1.5 rounded-2xl border-2 font-display font-bold text-xs flex flex-col items-center justify-center transition hover:scale-105 cursor-pointer ${toneClass} ${
                      isLatestBall ? 'animate-chip-in ring-2 ring-indigo-300' : ''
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
          </div>

          <button
            type="button"
            onClick={handleNextOver}
            disabled={!hasNextOver}
            aria-label="Next over"
            title="Next over"
            className="w-8 h-8 sm:w-9 sm:h-9 shrink-0 rounded-full border border-slate-200 bg-slate-50 hover:bg-indigo-50 hover:border-indigo-200 hover:text-[#5B3DF5] text-slate-700 flex items-center justify-center disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#5B3DF5]"
          >
            <svg
              className="w-4 h-4"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M7.5 15L12.5 10L7.5 5" />
            </svg>
          </button>
        </div>
      )}
    </BroadcastCard>
  );
}
