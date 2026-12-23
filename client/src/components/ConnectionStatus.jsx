const STATUS_STYLES = {
  connected: {
    dot: 'bg-emerald-400 animate-pulse',
    badge: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
    label: 'WebSocket Live',
  },
  connecting: {
    dot: 'bg-sky-400 animate-pulse',
    badge: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
    label: 'Connecting...',
  },
  reconnecting: {
    dot: 'bg-amber-400 animate-pulse',
    badge: 'border-amber-500/30 bg-amber-500/10 text-amber-300',
    label: 'Reconnecting...',
  },
  disconnected: {
    dot: 'bg-rose-400',
    badge: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
    label: 'Disconnected',
  },
};

export default function ConnectionStatus({
  connectionState = 'disconnected',
  reconnectAttempt = 0,
  onReconnect,
}) {
  const style = STATUS_STYLES[connectionState] || STATUS_STYLES.disconnected;

  return (
    <div className="flex items-center gap-2" role="status" aria-live="polite">
      <span
        className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${style.badge}`}
      >
        <span className={`h-2 w-2 rounded-full ${style.dot}`} />
        <span>
          {style.label}
          {connectionState === 'reconnecting' && reconnectAttempt > 0
            ? ` (#${reconnectAttempt})`
            : ''}
        </span>
      </span>

      {(connectionState === 'reconnecting' || connectionState === 'disconnected') &&
        typeof onReconnect === 'function' && (
          <button
            type="button"
            onClick={onReconnect}
            className="rounded-lg border border-slate-700 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-700 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400"
          >
            Reconnect
          </button>
        )}
    </div>
  );
}
