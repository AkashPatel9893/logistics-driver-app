import { AppState } from 'react-native';

import { onTokenRefreshed, renewSession } from '@/lib/api/client';
import { WS_URL } from '@/lib/api/config';
import { getToken } from '@/lib/auth/utils';

const RECONNECT_BASE_MS = 1_000;
const RECONNECT_MAX_MS = 30_000;
const PING_EVERY_MS = 30_000;
const UNAUTHORIZED = 4401;

export interface AuthedSocketHandlers<E> {
  onEvent: (event: E) => void;
  /** True once the server accepts auth and delivers an event; false whenever it drops. */
  onLiveChange?: (live: boolean) => void;
  /** Return true when this event permanently ends the channel (e.g. `chat_closed` or `DELIVERED`). */
  isFinal?: (event: E) => boolean;
  /** Called once when a final event ends the subscription so callers can stop fallback polling. */
  onFinal?: (event: E) => void;
}

/**
 * Shared authenticated WebSocket against `${WS_URL}${path}`.
 * Sends `{"type":"auth","token":...}` on open (required within 10s), pings every 30s,
 * re-authenticates seamlessly when tokens rotate, refreshes once on close 4401, and backs off
 * exponentially on transient drops. Returns an unsubscribe callback.
 */
export function subscribeAuthedSocket<E extends { type: string }>(
  path: string,
  handlers: AuthedSocketHandlers<E>,
): () => void {
  let socket: WebSocket | null = null;
  let retries = 0;
  let stopped = false;
  let live = false;
  let authRetried = false;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let pingTimer: ReturnType<typeof setInterval> | null = null;
  let appStateSub: { remove: () => void } | null = null;
  let stopTokenListening: (() => void) | null = null;

  const setLive = (next: boolean) => {
    if (live === next) return;
    live = next;
    handlers.onLiveChange?.(next);
  };

  const clearPing = () => {
    if (pingTimer) clearInterval(pingTimer);
    pingTimer = null;
  };

  const clearExternalListeners = () => {
    stopTokenListening?.();
    stopTokenListening = null;
    appStateSub?.remove();
    appStateSub = null;
  };

  const scheduleReconnect = () => {
    if (stopped || reconnectTimer) return;
    const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_BASE_MS * 2 ** retries);
    retries += 1;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  };

  const connect = () => {
    const token = getToken()?.accessToken;
    if (stopped || !WS_URL || !token) return;
    const base = WS_URL.replace(/\/+$/, '');
    const normalizedPath = path.startsWith('/') ? path : `/${path}`;
    const ws = new WebSocket(`${base}${normalizedPath}`);
    socket = ws;

    ws.onopen = () => {
      if (stopped || socket !== ws) return;
      ws.send(JSON.stringify({ type: 'auth', token }));
      clearPing();
      pingTimer = setInterval(() => {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }));
        }
      }, PING_EVERY_MS);
    };

    ws.onmessage = (message) => {
      if (stopped || socket !== ws || typeof message.data !== 'string') return;
      let event: E;
      try {
        event = JSON.parse(message.data) as E;
      } catch {
        return;
      }
      if (
        !event ||
        typeof event.type !== 'string' ||
        event.type === 'error' ||
        event.type === 'pong' ||
        event.type === 'reauthenticated'
      ) {
        return;
      }
      retries = 0;
      authRetried = false;
      if (handlers.isFinal?.(event)) {
        stopped = true;
        clearExternalListeners();
        clearPing();
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        handlers.onEvent(event);
        handlers.onFinal?.(event);
        setLive(false);
        const current = socket;
        socket = null;
        current?.close(1000, 'Final');
        return;
      }
      setLive(true);
      handlers.onEvent(event);
    };

    ws.onclose = (event) => {
      if (socket !== ws) return;
      socket = null;
      clearPing();
      setLive(false);
      if (stopped) return;
      if (event.code !== UNAUTHORIZED) {
        scheduleReconnect();
      } else if (!authRetried) {
        authRetried = true;
        void renewSession().then((refreshedToken) => {
          if (refreshedToken && !stopped) connect();
        });
      }
    };

    ws.onerror = () => {
      // Handled via onclose reconnect/auth refresh.
    };
  };

  stopTokenListening = onTokenRefreshed(({ accessToken }) => {
    const ws = socket;
    if (!stopped && ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type: 'auth', token: accessToken }));
    }
  });

  if (typeof AppState?.addEventListener === 'function') {
    appStateSub = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active' || stopped) return;
      retries = 0;
      authRetried = false;
      if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
        connect();
        return;
      }
      if (socket && socket.readyState === WebSocket.OPEN) {
        try {
          socket.send(JSON.stringify({ type: 'ping' }));
        } catch {
          const dead = socket;
          socket = null;
          clearPing();
          setLive(false);
          try {
            dead.close();
          } catch {}
          connect();
        }
        return;
      }
      if (
        !socket ||
        socket.readyState === WebSocket.CLOSING ||
        socket.readyState === WebSocket.CLOSED
      ) {
        socket = null;
        clearPing();
        connect();
      }
    });
  }

  connect();

  return () => {
    stopped = true;
    clearExternalListeners();
    if (reconnectTimer) clearTimeout(reconnectTimer);
    reconnectTimer = null;
    clearPing();
    const ws = socket;
    socket = null;
    ws?.close(1000, 'Unsubscribed');
  };
}
