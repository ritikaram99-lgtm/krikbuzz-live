import ConnectionStatus from './ConnectionStatus.jsx';

export default function MatchHeader({
  matches = [],
  selectedMatch,
  onSelectMatch,
  connectionState,
  reconnectAttempt,
  onReconnect,
}) {
  if (!selectedMatch) return null;

  const isLive = selectedMatch.status === 'LIVE';

  return (
    <section
      aria-label="Match header"
      className="rounded-2xl border border-slate-800/90 bg-[#0D1424] p-5 sm:p-6 shadow-lg"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider border ${
                isLive
                  ? 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                  : 'border-slate-700 bg-slate-800 text-slate-300'
              }`}
            >
              {isLive && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />}
              {selectedMatch.status}
            </span>
            <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Innings {selectedMatch.scoreboard?.innings ?? 1} &middot; T{selectedMatch.totalOvers}
            </span>
          </div>

          <h1 className="mt-2 text-xl sm:text-2xl font-bold tracking-tight text-white">
            {selectedMatch.teamA} <span className="text-slate-500 font-normal">vs</span>{' '}
            {selectedMatch.teamB}
          </h1>
          <p className="mt-0.5 text-sm text-slate-400">{selectedMatch.name}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {matches.length > 1 && (
            <label className="flex items-center gap-2 text-xs text-slate-400">
              <span className="sr-only">Select match</span>
              <select
                value={selectedMatch.id}
                onChange={(e) => onSelectMatch(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 focus-visible:outline-2 focus-visible:outline-emerald-400"
              >
                {matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <ConnectionStatus
            connectionState={connectionState}
            reconnectAttempt={reconnectAttempt}
            onReconnect={onReconnect}
          />
        </div>
      </div>
    </section>
  );
}
