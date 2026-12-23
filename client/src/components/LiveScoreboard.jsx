export default function LiveScoreboard({ match }) {
  if (!match || !match.scoreboard) return null;

  const { scoreboard, teamA, teamB, totalOvers } = match;
  const battingTeam = scoreboard.innings === 1 ? teamA : teamB;
  const bowlingTeam = scoreboard.innings === 1 ? teamB : teamA;

  return (
    <section
      aria-label="Live scoreboard"
      className="rounded-2xl border border-slate-800/90 bg-gradient-to-b from-[#111A2E] to-[#0B1222] p-6 shadow-xl"
    >
      <div className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-emerald-400">
            {battingTeam} Batting
          </p>
          <div className="mt-2 flex items-baseline gap-3">
            <span className="text-5xl sm:text-6xl font-extrabold tracking-tight tabular-nums text-white">
              {scoreboard.totalRuns}/{scoreboard.wickets}
            </span>
            <span className="text-lg sm:text-xl font-semibold tabular-nums text-slate-300">
              ({scoreboard.overs} / {totalOvers} ov)
            </span>
          </div>
          <p className="mt-1.5 text-xs text-slate-400">
            Bowling: <span className="text-slate-200 font-medium">{bowlingTeam}</span>
          </p>
        </div>

        <div className="grid grid-cols-3 gap-3 sm:gap-4 rounded-xl border border-slate-800/90 bg-[#080E1B]/80 p-3.5">
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Run Rate</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-emerald-300">
              {Number(scoreboard.runRate || 0).toFixed(2)}
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Extras</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-slate-100">
              {scoreboard.extras}
            </p>
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Legal Balls</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-slate-100">
              {scoreboard.legalBalls}
            </p>
          </div>
        </div>
      </div>

      {/* Current Crease & Bowler */}
      <div className="mt-6 pt-5 border-t border-slate-800/80 grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-slate-800/70 bg-slate-900/50 px-4 py-3">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Striker</p>
          <p className="mt-1 text-sm font-semibold text-white">
            {scoreboard.striker || '—'} <span className="text-emerald-400">*</span>
          </p>
        </div>
        <div className="rounded-xl border border-slate-800/70 bg-slate-900/50 px-4 py-3">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Non-Striker</p>
          <p className="mt-1 text-sm font-semibold text-slate-200">
            {scoreboard.nonStriker || '—'}
          </p>
        </div>
        <div className="rounded-xl border border-slate-800/70 bg-slate-900/50 px-4 py-3">
          <p className="text-[11px] uppercase tracking-wider text-slate-400">Bowler</p>
          <p className="mt-1 text-sm font-semibold text-slate-200">
            {scoreboard.bowler || '—'}
          </p>
        </div>
      </div>
    </section>
  );
}
