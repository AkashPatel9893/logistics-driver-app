/**
 * Driver realtime transport:
 * - Offers arrive over SSE (`offer-stream.ts`).
 * - Active trip updates (including payment settlement -> `DELIVERED` and cancellations) arrive
 *   over the backend's authenticated `WS /ws/trips/{tripId}` channel.
 */
import { subscribeAuthedSocket } from './authed-socket';

const TERMINAL_TRIP_STATUSES = new Set(['DELIVERED', 'CANCELLED', 'FAILED']);

export type TripSocketEvent =
  | {
      type: 'snapshot';
      trip?: {
        id?: string;
        order_id?: string;
        status?: string;
      };
      driver_location?: Record<string, unknown> | null;
      eta?: Record<string, unknown> | null;
    }
  | {
      type: 'trip_status';
      trip_id?: string;
      status: string;
      order_stop_id?: string;
    }
  | {
      type: 'location';
      trip_id?: string;
      latitude?: number;
      longitude?: number;
    }
  | {
      type: 'eta';
      trip_id?: string;
      eta_seconds?: number;
      distance_meters?: number;
    }
  | { type: string; [key: string]: unknown };

export interface TripSocketHandlers {
  onEvent: (event: TripSocketEvent) => void;
  onLiveChange?: (live: boolean) => void;
  onTerminal?: (status: string, event: TripSocketEvent) => void;
}

function terminalStatusFrom(event: TripSocketEvent): string | null {
  if (event.type === 'trip_status') {
    const status = String((event as { status?: unknown }).status ?? '').toUpperCase();
    return TERMINAL_TRIP_STATUSES.has(status) ? status : null;
  }
  if (event.type === 'snapshot') {
    const snap = event as { trip?: { status?: unknown } };
    const status = String(snap.trip?.status ?? '').toUpperCase();
    return TERMINAL_TRIP_STATUSES.has(status) ? status : null;
  }
  return null;
}

/**
 * Subscribes to `WS /ws/trips/{tripId}` using the shared authenticated WebSocket helper
 * (`WS_URL` already ends in `/ws`, so the relative path is `/trips/${tripId}`).
 * Immediately surfaces `trip_status` (`DELIVERED`, `CANCELLED`, `FAILED`, etc.) so UPI QR
 * settlements transition cleanly without getting trapped on the QR screen.
 */
export function subscribeToTripSocket(tripId: string, handlers: TripSocketHandlers): () => void {
  if (!tripId) return () => {};
  return subscribeAuthedSocket<TripSocketEvent>(`/trips/${tripId}`, {
    onEvent: handlers.onEvent,
    onLiveChange: handlers.onLiveChange,
    isFinal: (event) => terminalStatusFrom(event) !== null,
    onFinal: (event) => {
      const status = terminalStatusFrom(event);
      if (status) handlers.onTerminal?.(status, event);
    },
  });
}
