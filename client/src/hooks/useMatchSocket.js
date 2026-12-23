import { useCallback, useEffect, useRef, useState } from 'react';
import { API_BASE_URL } from '../services/matchApi.js';

function buildWsUrl(matchId, since) {
  if (/^https?:\/\//i.test(API_BASE_URL)) {
    const parsed = new URL(API_BASE_URL);
    const protocol = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${parsed.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${encodeURIComponent(since)}`;
  }

  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws?matchId=${encodeURIComponent(matchId)}&since=${encodeURIComponent(since)}`;
}

/**
 * Subscribe to /ws?matchId=<id>&since=<seq> with automatic sequence-preserving reconnect.
 */
export function useMatchSocket({
  matchId,
  enabled,
  lastSeqRef,
  onBall,
  onChat,
  onCommentary,
  onInningsSummary,
  onReconnected,
}) {
  const [connectionState, setConnectionState] = useState('disconnected');
  const [reconnectAttempt, setReconnectAttempt] = useState(0);

  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const hasConnectedOnceRef = useRef(false);
  const onBallRef = useRef(onBall);
  const onChatRef = useRef(onChat);
  const onCommentaryRef = useRef(onCommentary);
  const onInningsSummaryRef = useRef(onInningsSummary);
  const onReconnectedRef = useRef(onReconnected);

  onBallRef.current = onBall;
  onChatRef.current = onChat;
  onCommentaryRef.current = onCommentary;
  onInningsSummaryRef.current = onInningsSummary;
  onReconnectedRef.current = onReconnected;

  const cleanup = useCallback(() => {
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      wsRef.current.onopen = null;
      wsRef.current.onmessage = null;
      wsRef.current.onerror = null;
      wsRef.current.onclose = null;
      wsRef.current.close();
      wsRef.current = null;
    }
  }, []);

  const connect = useCallback(() => {
    if (!enabled || !matchId) {
      return;
    }

    cleanup();
    setConnectionState(hasConnectedOnceRef.current ? 'reconnecting' : 'connecting');

    const since = lastSeqRef.current || 0;
    const ws = new WebSocket(buildWsUrl(matchId, since));
    wsRef.current = ws;

    ws.onopen = () => {
      const wasReconnect = hasConnectedOnceRef.current;
      hasConnectedOnceRef.current = true;
      setReconnectAttempt(0);
      setConnectionState('connected');

      if (wasReconnect && typeof onReconnectedRef.current === 'function') {
        onReconnectedRef.current();
      }
    };

    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data);
        if (payload?.type === 'ball' && payload.ball) {
          if (typeof payload.seq === 'number' && payload.seq > lastSeqRef.current) {
            lastSeqRef.current = payload.seq;
          }
          if (typeof onBallRef.current === 'function') {
            onBallRef.current(payload.ball);
          }
        } else if (payload?.type === 'chat' && payload.message) {
          if (typeof onChatRef.current === 'function') {
            onChatRef.current(payload.message);
          }
        } else if (payload?.type === 'commentary' && payload.commentary) {
          if (typeof onCommentaryRef.current === 'function') {
            onCommentaryRef.current(payload.commentary);
          }
        } else if (payload?.type === 'innings_summary' && payload.summary) {
          if (typeof onInningsSummaryRef.current === 'function') {
            onInningsSummaryRef.current(payload.summary);
          }
        }
      } catch {
        // Ignore malformed WebSocket frames safely
      }
    };

    ws.onerror = () => {
      // onclose handles state transition and reconnect scheduling
    };

    ws.onclose = () => {
      wsRef.current = null;
      if (!enabled) {
        setConnectionState('disconnected');
        return;
      }

      setConnectionState('reconnecting');
      setReconnectAttempt((prev) => {
        const next = prev + 1;
        const delayMs = Math.min(1000 * 2 ** Math.min(prev, 3), 10000);
        reconnectTimerRef.current = setTimeout(() => {
          connect();
        }, delayMs);
        return next;
      });
    };
  }, [cleanup, enabled, lastSeqRef, matchId]);

  useEffect(() => {
    hasConnectedOnceRef.current = false;
    setReconnectAttempt(0);

    if (enabled && matchId) {
      connect();
    } else {
      cleanup();
      setConnectionState('disconnected');
    }

    return cleanup;
  }, [cleanup, connect, enabled, matchId]);

  return {
    connectionState,
    reconnectAttempt,
    reconnectNow: connect,
  };
}
