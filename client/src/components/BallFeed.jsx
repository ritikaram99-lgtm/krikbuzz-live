import { useEffect, useMemo, useRef } from 'react';
import { formatBallOverNotation, getBallBadge } from '../utils/cricketFormatters.js';
import { BroadcastCard } from './ui.jsx';

const MAX_RENDERED_BALLS = 80;

const MINI_CHIP_STYLES = {
  six: 'bg-gradient-to-br from-emerald-500 to-[#B8F135] text-slate-950 border-emerald-400',
  four: 'bg-[#5B3DF5] text-white border-indigo-500',
  wicket: 'bg-rose-600 text-white border-rose-600',
  extra: 'bg-amber-200 text-amber-950 border-amber-300',
  dot: 'bg-slate-100 text-slate-600 border-slate-200',
  run: 'bg-indigo-50 text-[#5B3DF5] border-indigo-200',
};

function PlayerChip({ name, role }) {
  const clean = String(name || '').replace('*', '').trim();
  const parts = clean.split(' ');
  const initials =
    parts.length > 1 ? `${parts[0][0]}${parts[1][0]}` : clean.slice(0, 2).toUpperCase();

  if (role === 'bowler') {
    return (
      <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200/80 text-slate-800 font-bold text-xs">
        <span
          aria-hidden="true"
          className="w-4 h-4 rounded-full bg-rose-500 text-white text-[9px] font-display font-bold inline-flex items-center justify-center shrink-0"
        >
          ☄
        </span>
        <span className="truncate max-w-[105px] sm:max-w-none">{name}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200/80 text-slate-900 font-bold text-xs">
      <span
        aria-hidden="true"
        className="w-4 h-4 rounded-full bg-[#5B3DF5] text-[#B8F135] text-[9px] font-display font-bold inline-flex items-center justify-center shrink-0"
      >
        {initials}
      </span>
      <span className="truncate max-w-[105px] sm:max-w-none">{name}</span>
    </span>
  );
}

export default function BallFeed({
  balls = [],
  commentaryItems = [],
  connectionState = 'connected',
  runRate = null,
  highlightedSeq = null,
}) {
  const listRef = useRef(null);

  useEffect(() => {
    if (!highlightedSeq || !listRef.current) return;
    const target = listRef.current.querySelector(`[data-seq="${highlightedSeq}"]`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [highlightedSeq]);

  const commentaryBySeq = useMemo(() => {
    const map = new Map();
    for (const item of commentaryItems) {
      if (item?.seq != null && item.text) {
        map.set(item.seq, item);
      }
    }
    return map;
  }, [commentaryItems]);

  const visibleBalls = useMemo(() => balls.slice(0, MAX_RENDERED_BALLS), [balls]);

  const milestoneBySeq = useMemo(() => {
    const map = new Map();
    const chronological = [...visibleBalls].sort((a, b) => a.sequenceNumber - b.sequenceNumber);
    const runningTotals = new Map();

    for (const b of chronological) {
      const key = `${b.cycle ?? 1}-${b.innings}`;
      const prev = runningTotals.get(key) || 0;
      const next = prev + (b.runs || 0) + (b.extras || 0);
      runningTotals.set(key, next);
      if (next > 0 && Math.floor(next / 50) > Math.floor(prev / 50)) {
        map.set(b.sequenceNumber, `${Math.floor(next / 50) * 50} UP IN INNINGS ${b.innings}`);
      }
    }
    return map;
  }, [visibleBalls]);

  const overGroups = useMemo(() => {
    const groups = new Map();
    for (const ball of visibleBalls) {
      const key = `${ball.cycle ?? 1}-${ball.innings}-${ball.over}`;
      if (!groups.has(key)) {
        groups.set(key, {
          key,
          innings: ball.innings,
          over: ball.over,
          balls: [],
        });
      }
      groups.get(key).balls.push(ball);
    }
    return Array.from(groups.values());
  }, [visibleBalls]);

  const latestSeq = balls[0]?.sequenceNumber || 0;
  const isLive = connectionState === 'connected';

  return (
    <BroadcastCard aria-label="Live ball-by-ball timeline" className="p-4 sm:p-5 flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 mb-4 border-b border-slate-100">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-indigo-50 border border-indigo-100 text-[#5B3DF5] flex items-center justify-center text-base shrink-0">
            📡
          </div>
          <div>
            <h2 className="font-display font-bold text-lg text-slate-900 flex items-center gap-2">
              Live Ball-by-Ball Timeline
              <span
                className={`w-2 h-2 rounded-full ${
                  isLive ? 'bg-[#10B981] animate-pulse' : 'bg-amber-500'
                }`}
              />
            </h2>
            <p className="text-xs font-medium text-slate-500">
              Broadcast delivery stream · Over milestones &amp; AI commentary
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-extrabold ${
              isLive
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isLive ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
              }`}
            />
            {isLive ? 'WS Live' : connectionState === 'reconnecting' ? 'Reconnecting' : 'Offline'}
          </span>
          {typeof runRate === 'number' && (
            <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[11px] font-extrabold tabular-nums">
              CRR {runRate.toFixed(2)}
            </span>
          )}
          <span className="px-3 py-1 rounded-full bg-indigo-50 text-[#5B3DF5] text-xs font-extrabold border border-indigo-100 tabular-nums">
            #{latestSeq}
          </span>
        </div>
      </div>

      {balls.length === 0 ? (
        <div className="py-12 text-center text-sm font-medium text-slate-500">
          No deliveries recorded yet for this match.
        </div>
      ) : (
        <div className="relative">
          <div
            className="pointer-events-none absolute left-[19px] sm:left-[21px] top-3 bottom-3 w-[3px] rounded-full bg-gradient-to-b from-[#5B3DF5] via-indigo-200 to-slate-200"
            aria-hidden="true"
          />

          <div ref={listRef} className="space-y-3.5 max-h-[680px] overflow-y-auto pr-1 kb-scroll">
            {overGroups.map((group) => {
              const overRuns = group.balls.reduce(
                (sum, b) => sum + (b.runs || 0) + (b.extras || 0),
                0
              );
              const overWickets = group.balls.filter((b) => b.isWicket).length;
              const isCompletedOver = group.balls.some((b) => b.isLegal && b.ballInOver === 6);
              const chronoBalls = [...group.balls].reverse();

              return (
                <div key={group.key} className="space-y-2.5">
                  {/* Over Separator / Completed-Over Marker */}
                  <div className="relative z-10 flex items-center gap-2.5 py-0.5">
                    <div
                      className={`w-10 h-10 rounded-2xl border-2 font-display font-bold text-xs flex flex-col items-center justify-center shrink-0 shadow-xs ${
                        isCompletedOver
                          ? 'bg-slate-900 text-[#B8F135] border-slate-700'
                          : 'bg-indigo-100 text-[#5B3DF5] border-indigo-200'
                      }`}
                    >
                      <span className="text-[8px] uppercase leading-none opacity-80">OV</span>
                      <span className="text-sm leading-tight">{group.over}</span>
                    </div>
                    <div
                      className={`flex-1 min-w-0 px-3 py-2 rounded-2xl flex flex-wrap items-center justify-between gap-2 ${
                        isCompletedOver
                          ? 'bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white shadow-xs'
                          : 'bg-indigo-50/90 border border-indigo-200/80 text-slate-800'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[11px] font-extrabold uppercase tracking-wider ${
                            isCompletedOver ? 'text-[#B8F135]' : 'text-[#5B3DF5]'
                          }`}
                        >
                          {isCompletedOver
                            ? `✓ End of Over ${group.over}`
                            : `⚡ Over ${group.over} Live`}
                        </span>
                        <span
                          className={`text-[11px] font-bold ${
                            isCompletedOver ? 'text-indigo-200' : 'text-slate-500'
                          }`}
                        >
                          {overRuns} run{overRuns === 1 ? '' : 's'}
                          {overWickets > 0 ? ` · ${overWickets} wkt` : ''}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 overflow-x-auto">
                        {chronoBalls.map((cb) => {
                          const cbBadge = getBallBadge(cb);
                          return (
                            <span
                              key={cb.sequenceNumber}
                              className={`w-5 h-5 rounded-md border text-[10px] font-display font-bold inline-flex items-center justify-center shrink-0 ${
                                MINI_CHIP_STYLES[cbBadge.tone] || MINI_CHIP_STYLES.run
                              }`}
                            >
                              {cbBadge.label}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Deliveries in this Over */}
                  {group.balls.map((ball) => {
                    const badge = getBallBadge(ball);
                    const isNewest = ball.sequenceNumber === latestSeq;
                    const isHighlighted = ball.sequenceNumber === highlightedSeq;
                    const totalBallRuns = (ball.runs || 0) + (ball.extras || 0);
                    const milestone = milestoneBySeq.get(ball.sequenceNumber);

                    const linkedComm =
                      commentaryBySeq.get(ball.sequenceNumber) ||
                      (ball.commentary
                        ? {
                            text: ball.commentary,
                            source: ball.commentarySource || 'fallback',
                          }
                        : null);

                    const isSix = badge.tone === 'six';
                    const isFour = badge.tone === 'four';
                    const isWicket = badge.tone === 'wicket';
                    const isExtra = badge.tone === 'extra';
                    const isMajor = isSix || isFour || isWicket;

                    let nodeStyle = 'bg-slate-100 text-slate-500 border-slate-200';
                    let cardStyle = 'bg-slate-50/75 border border-slate-200/80 p-2.5';
                    let scoreTagStyle = 'bg-slate-200/75 text-slate-700';
                    let aiStripStyle = 'bg-white border-slate-200/80 text-slate-700';
                    let eventBanner = null;

                    if (isSix) {
                      nodeStyle =
                        'bg-gradient-to-br from-[#B8F135] to-emerald-500 text-slate-950 border-white ring-2 ring-lime-300 shadow-md';
                      cardStyle = `relative overflow-hidden ${
                        isNewest ? 'boundary-shimmer' : ''
                      } bg-gradient-to-br from-lime-50 via-emerald-50/95 to-green-50/80 border-2 border-lime-500 p-3.5 sm:p-4 shadow-md`;
                      scoreTagStyle = 'bg-emerald-600 text-white shadow-2xs';
                      aiStripStyle = 'bg-white/95 border-emerald-200 text-slate-800 font-medium';
                      eventBanner = (
                        <div className="flex items-center justify-between gap-2 mb-2 pb-1.5 border-b border-lime-300/70">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-emerald-600 to-lime-500 text-white font-display font-bold text-[11px] tracking-wide shadow-2xs">
                            🎉 MAXIMUM SIX · +6 RUNS
                          </span>
                          <svg
                            className="w-16 h-5 text-emerald-600 shrink-0"
                            viewBox="0 0 64 20"
                            fill="none"
                            aria-hidden="true"
                          >
                            <path
                              d="M4 17 Q32 -2 58 14"
                              stroke="currentColor"
                              strokeWidth="2.2"
                              strokeLinecap="round"
                              className={isNewest ? 'animate-trajectory-arc' : ''}
                            />
                            <circle cx="58" cy="14" r="3" fill="#84cc16" />
                          </svg>
                        </div>
                      );
                    } else if (isFour) {
                      nodeStyle =
                        'bg-gradient-to-br from-[#5B3DF5] to-blue-600 text-white border-indigo-200 ring-2 ring-blue-200 shadow-sm';
                      cardStyle = `relative overflow-hidden ${
                        isNewest ? 'boundary-shimmer' : ''
                      } bg-gradient-to-br from-blue-50/95 via-indigo-50/85 to-white border-2 border-blue-400/85 p-3.5 sm:p-4 shadow-sm`;
                      scoreTagStyle = 'bg-[#5B3DF5] text-white border border-indigo-500';
                      aiStripStyle = 'bg-white/95 border-blue-200 text-slate-800 font-medium';
                      eventBanner = (
                        <div className="flex items-center justify-between gap-2 mb-2 pb-1.5 border-b border-blue-200/80">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-blue-600 to-[#5B3DF5] text-white font-display font-bold text-[11px] tracking-wide">
                            ⚡ CRACKING FOUR · +4 BOUNDARY
                          </span>
                          <span className="text-[11px] font-extrabold text-blue-700">Boundary!</span>
                        </div>
                      );
                    } else if (isWicket) {
                      nodeStyle =
                        'bg-gradient-to-br from-rose-600 to-pink-600 text-white border-rose-200 ring-2 ring-rose-300 shadow-md';
                      cardStyle = `${
                        isNewest ? 'animate-wicket-shake animate-wicket-glow' : ''
                      } bg-gradient-to-br from-rose-50 via-pink-50/90 to-red-50/80 border-2 border-rose-400 p-3.5 sm:p-4 shadow-sm`;
                      scoreTagStyle = 'bg-rose-600 text-white';
                      aiStripStyle = 'bg-white/95 border-rose-200 text-rose-950 font-medium';
                      eventBanner = (
                        <div className="flex items-center justify-between gap-2 mb-2 pb-1.5 border-b border-rose-200/80">
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-600 text-white font-display font-bold text-[11px] tracking-wide shadow-2xs">
                            🏏💥 WICKET FALLS! · {ball.wicketType || 'OUT'}
                          </span>
                          <span className="text-[11px] font-extrabold text-rose-700">
                            Breakthrough!
                          </span>
                        </div>
                      );
                    } else if (isExtra) {
                      nodeStyle = 'bg-amber-400 text-slate-950 border-amber-500';
                      cardStyle =
                        'bg-gradient-to-r from-amber-50/90 to-orange-50/60 border-2 border-amber-300/85 p-2.5 sm:p-3';
                      scoreTagStyle = 'bg-amber-400 text-slate-950';
                      aiStripStyle = 'bg-white/90 border-amber-200 text-slate-700';
                    } else if (totalBallRuns > 0) {
                      nodeStyle = 'bg-indigo-100 text-[#5B3DF5] border-indigo-300';
                      cardStyle = 'bg-white border border-slate-200/90 p-2.5 sm:p-3';
                      scoreTagStyle = 'bg-indigo-100 text-[#5B3DF5]';
                    }

                    return (
                      <div
                        key={ball.sequenceNumber}
                        data-seq={ball.sequenceNumber}
                        className={`${
                          isNewest ? 'animate-timeline-arrive' : ''
                        } relative z-10 flex items-start gap-2.5 sm:gap-3 rounded-2xl transition ${
                          isHighlighted ? 'ring-2 ring-[#5B3DF5] ring-offset-2' : ''
                        }`}
                      >
                        <div
                          className={`w-10 h-10 rounded-2xl border-2 font-display font-bold text-sm flex items-center justify-center shrink-0 mt-0.5 ${nodeStyle}`}
                        >
                          {badge.label}
                        </div>

                        <div className={`flex-1 min-w-0 rounded-2xl transition ${cardStyle}`}>
                          {milestone && (
                            <div className="mb-2 px-2.5 py-1 rounded-xl bg-gradient-to-r from-amber-200/90 via-yellow-100 to-lime-100 border border-amber-300 flex items-center justify-between text-[11px] font-extrabold text-amber-950">
                              <span>🏆 MILESTONE · {milestone}</span>
                              <span>✨</span>
                            </div>
                          )}

                          {eventBanner}

                          <div className="flex items-center justify-between gap-2 mb-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200/90 font-display font-bold text-xs text-slate-800 tabular-nums">
                                Ov {formatBallOverNotation(ball)}
                              </span>
                              <span className="text-[11px] font-bold text-slate-400 tabular-nums">
                                Seq #{ball.sequenceNumber}
                              </span>
                              {isExtra && (
                                <span className="px-1.5 py-0.5 rounded-md bg-amber-200 text-amber-950 text-[10px] font-extrabold uppercase">
                                  {ball.extraType}
                                </span>
                              )}
                            </div>
                            <span
                              className={`px-2.5 py-0.5 rounded-lg font-display font-bold text-xs shrink-0 tabular-nums ${scoreTagStyle}`}
                            >
                              {isWicket
                                ? 'OUT (W)'
                                : `+${totalBallRuns} ${totalBallRuns === 1 ? 'run' : 'runs'}`}
                            </span>
                          </div>

                          <div className="flex items-center flex-wrap gap-1.5 text-xs sm:text-[13px] text-slate-700 my-1">
                            <PlayerChip name={ball.bowler} role="bowler" />
                            <span className="text-[11px] font-extrabold text-slate-400">to</span>
                            <PlayerChip name={ball.batter} role="batter" />
                            <span
                              className={`font-display font-bold ${
                                isMajor ? 'text-sm text-slate-950' : 'text-xs text-[#5B3DF5]'
                              } ml-0.5`}
                            >
                              — {badge.description}
                            </span>
                          </div>

                          {linkedComm && (
                            <div
                              className={`mt-2 px-3 py-2 rounded-xl border text-xs leading-relaxed flex items-start justify-between gap-2 ${aiStripStyle}`}
                            >
                              <div className="flex items-start gap-2 min-w-0">
                                <span
                                  className="shrink-0 text-sm leading-none mt-0.5"
                                  title="Ball Commentary"
                                >
                                  🎙️
                                </span>
                                <p className="min-w-0 italic">{linkedComm.text}</p>
                              </div>
                              <span
                                className={`shrink-0 px-1.5 py-0.5 rounded-md border text-[9px] font-extrabold uppercase tracking-wider ${
                                  linkedComm.source === 'gemini'
                                    ? 'bg-indigo-100 text-[#5B3DF5] border-indigo-200'
                                    : 'bg-slate-100 text-slate-600 border-slate-200'
                                }`}
                              >
                                {linkedComm.source === 'gemini' ? 'Gemini ✨' : 'Fallback'}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </BroadcastCard>
  );
}
