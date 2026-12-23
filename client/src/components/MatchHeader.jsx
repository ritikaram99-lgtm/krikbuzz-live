import ConnectionStatus from './ConnectionStatus.jsx';
import { BroadcastCard, StatusBadge } from './ui.jsx';

function getTeamCode(name = '') {
  const words = name.trim().split(/\s+/);
  if (words.length >= 2 && words[0].length <= 3) {
    return words[0].toUpperCase();
  }
  return name.trim().slice(0, 3).toUpperCase() || 'TM';
}

export default function MatchHeader({
  matches = [],
  selectedMatch,
  onSelectMatch,
  connectionState,
  reconnectAttempt,
  onReconnect,
  pushSupported = false,
  pushEnabled = false,
  onEnablePush,
}) {
  if (!selectedMatch) return null;

  const isLive = selectedMatch.status === 'LIVE';

  return (
    <BroadcastCard aria-label="Match header" className="p-4 sm:p-5">
      <div className="flex flex-col gap-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center -space-x-2 shrink-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 shadow-sm ring-2 ring-white flex items-center justify-center font-display font-bold text-[11px] text-white">
              {getTeamCode(selectedMatch.teamA)}
            </div>
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-blue-700 to-indigo-900 shadow-sm ring-2 ring-white flex items-center justify-center font-display font-bold text-[11px] text-amber-300">
              {getTeamCode(selectedMatch.teamB)}
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge variant={isLive ? 'live' : 'neutral'} pulse={isLive}>
                {selectedMatch.status}
              </StatusBadge>
              <span className="text-xs font-bold text-slate-400">
                Innings {selectedMatch.scoreboard?.innings ?? 1} &middot; T{selectedMatch.totalOvers}
              </span>
            </div>

            <h1 className="mt-1 font-display text-lg sm:text-2xl font-bold tracking-tight text-slate-900 truncate">
              {selectedMatch.teamA}{' '}
              <span className="text-slate-400 font-sans font-semibold text-sm sm:text-base">
                vs
              </span>{' '}
              {selectedMatch.teamB}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {matches.length > 1 && (
            <label className="flex items-center gap-2 text-xs text-slate-500">
              <span className="sr-only">Select match</span>
              <select
                value={selectedMatch.id}
                onChange={(e) => onSelectMatch(e.target.value)}
                className="rounded-2xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-bold text-slate-700 focus-visible:outline-2 focus-visible:outline-[#5B3DF5]"
              >
                {matches.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {pushSupported && !pushEnabled && typeof onEnablePush === 'function' && (
            <button
              type="button"
              onClick={onEnablePush}
              className="btn-tactile rounded-2xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 px-3 py-1.5 text-xs font-extrabold text-[#5B3DF5] transition-colors cursor-pointer"
            >
              🔔 Wicket Alerts
            </button>
          )}

          <ConnectionStatus
            connectionState={connectionState}
            reconnectAttempt={reconnectAttempt}
            onReconnect={onReconnect}
          />
        </div>
      </div>
    </BroadcastCard>
  );
}
