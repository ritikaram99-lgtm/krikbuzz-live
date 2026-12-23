import { StatusBadge } from './ui.jsx';

const STATE_MAP = {
  connected: { variant: 'live', pulse: true, label: 'WS Live' },
  connecting: { variant: 'neutral', pulse: true, label: 'Connecting...' },
  reconnecting: { variant: 'warning', pulse: true, label: 'Reconnecting...' },
  disconnected: { variant: 'danger', pulse: false, label: 'Offline' },
};

export default function ConnectionStatus({
  connectionState = 'disconnected',
  reconnectAttempt = 0,
  onReconnect,
}) {
  const cfg = STATE_MAP[connectionState] || STATE_MAP.disconnected;

  return (
    <div className="flex items-center gap-2" role="status" aria-live="polite">
      <StatusBadge variant={cfg.variant} pulse={cfg.pulse}>
        {cfg.label}
        {connectionState === 'reconnecting' && reconnectAttempt > 0
          ? ` (#${reconnectAttempt})`
          : ''}
      </StatusBadge>

      {(connectionState === 'reconnecting' || connectionState === 'disconnected') &&
        typeof onReconnect === 'function' && (
          <button
            type="button"
            onClick={onReconnect}
            className="btn-tactile rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-xs font-extrabold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5B3DF5]"
          >
            Reconnect
          </button>
        )}
    </div>
  );
}
