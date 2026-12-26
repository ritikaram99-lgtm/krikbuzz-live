import ScoreBurstStage from './ScoreBurstStage.jsx';

export default function LiveScoreboard({ match, burstBall = null }) {
  if (!match || !match.scoreboard) return null;

  const { scoreboard, teamA, teamB, totalOvers } = match;
  const battingTeam = scoreboard.innings === 1 ? teamA : teamB;
  const bowlingTeam = scoreboard.innings === 1 ? teamB : teamA;
  const maxBalls = Math.max(1, (totalOvers || 20) * 6);
  const progressPct = Math.min(100, Math.round(((scoreboard.legalBalls || 0) / maxBalls) * 100));

  return (
    <section
      aria-label="Live scoreboard"
      className={`relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#5B3DF5] via-[#6C4DF6] to-[#4338CA] text-white p-5 sm:p-7 shadow-[0_14px_34px_-8px_rgba(91,61,245,0.38)] border-2 border-indigo-400/40 ${
        burstBall?.isWicket ? 'animate-wicket-shake' : ''
      }`}
    >
      {/* Subtle Illustrated Stadium Turf Arc */}
      <svg
        className="pointer-events-none absolute -bottom-10 -right-10 w-60 h-60 opacity-15"
        viewBox="0 0 200 200"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="100" cy="100" r="90" stroke="#B8F135" strokeWidth="18" />
        <circle cx="100" cy="100" r="55" stroke="#FFFFFF" strokeWidth="8" strokeDasharray="12 10" />
      </svg>

      {/* Google-style Floating Ball & Score Burst */}
      <ScoreBurstStage burstBall={burstBall} />

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/18 md:bg-white/15 md:backdrop-blur-md border border-white/20 text-xs font-extrabold tracking-wide uppercase">
          <span className="w-2 h-2 rounded-full bg-[#B8F135] animate-pulse" />
          {battingTeam} Batting
        </div>
        <div className="text-xs font-bold text-indigo-100 bg-black/15 px-3 py-1 rounded-full">
          Innings {scoreboard.innings} · Cycle {scoreboard.cycle ?? 1}
        </div>
      </div>

      <div className="relative z-10 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between my-2">
        <div>
          <div className="flex items-baseline gap-3 flex-wrap">
            <span
              key={scoreboard.lastSequence}
              className="font-display font-bold text-5xl sm:text-6xl tracking-tight tabular-nums text-white drop-shadow-sm leading-none"
            >
              {scoreboard.totalRuns}/{scoreboard.wickets}
            </span>
            <span className="font-display font-semibold text-lg sm:text-2xl tabular-nums text-indigo-100">
              ({scoreboard.overs} / {totalOvers} ov)
            </span>
          </div>
          <p className="mt-1.5 text-xs sm:text-sm font-medium text-indigo-100">
            Bowling: <span className="font-bold text-white">{bowlingTeam}</span>
          </p>
        </div>

        {/* Stat Glass Pills */}
        <div className="grid grid-cols-3 gap-2 bg-white/16 md:bg-white/12 md:backdrop-blur-md p-2.5 rounded-2xl border border-white/20">
          <div className="px-2 py-1 text-center">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-200">
              Run Rate
            </div>
            <div className="font-display font-bold text-lg sm:text-xl tabular-nums text-[#B8F135]">
              {Number(scoreboard.runRate || 0).toFixed(2)}
            </div>
          </div>
          <div className="px-2 py-1 text-center border-x border-white/15">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-200">
              Extras
            </div>
            <div className="font-display font-bold text-lg sm:text-xl tabular-nums text-white">
              {scoreboard.extras}
            </div>
          </div>
          <div className="px-2 py-1 text-center">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-200">
              Balls
            </div>
            <div className="font-display font-bold text-lg sm:text-xl tabular-nums text-white">
              {scoreboard.legalBalls}
            </div>
          </div>
        </div>
      </div>

      {/* Innings Progress Bar */}
      <div className="relative z-10 mt-4">
        <div className="flex justify-between text-xs font-bold text-indigo-100 mb-1.5">
          <span>Innings {scoreboard.innings} Progress</span>
          <span className="text-[#B8F135] font-extrabold tabular-nums">{progressPct}%</span>
        </div>
        <div className="w-full h-3 rounded-full bg-indigo-950/40 p-0.5 overflow-hidden border border-white/15">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#10B981] via-[#B8F135] to-amber-300 transition-all duration-500"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      {/* Current Crease & Bowler */}
      <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-2.5 mt-5">
        <div className="bg-white text-slate-900 rounded-2xl p-3 flex items-center gap-2.5 shadow-sm border-2 border-[#B8F135]">
          <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
            🏏
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-600 flex items-center gap-1">
              On Strike <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            </div>
            <div className="font-bold text-sm truncate">
              {scoreboard.striker || '—'} *
            </div>
          </div>
        </div>

        <div className="bg-white/95 text-slate-900 rounded-2xl p-3 flex items-center gap-2.5 shadow-sm">
          <div className="w-9 h-9 rounded-xl bg-indigo-100 text-[#5B3DF5] flex items-center justify-center shrink-0">
            🧢
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Non-Striker
            </div>
            <div className="font-bold text-sm truncate">{scoreboard.nonStriker || '—'}</div>
          </div>
        </div>

        <div className="bg-white/95 text-slate-900 rounded-2xl p-3 flex items-center gap-2.5 shadow-sm">
          <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
            ☄️
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-extrabold uppercase tracking-wider text-rose-500">
              Bowler
            </div>
            <div className="font-bold text-sm truncate">{scoreboard.bowler || '—'}</div>
          </div>
        </div>
      </div>
    </section>
  );
}
