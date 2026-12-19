import { registerSessionCleanup } from '@/lib/session-cleanup';
import { kvStorage } from '@/lib/storage';
import { useLocationStore } from '@/stores/location-store';

import { request } from './client';
import type { SafetyIncident } from './models';

export interface Incident extends SafetyIncident {
  number: string;
  type: string;
  outcome: string | null;
  closedAt: string | null;
}

export interface IncidentListPage {
  items: Incident[];
  nextCursor: string | null;
}

/** What a driver can report after the fact; emergencies go through SOS. */
export type IncidentType = 'ACCIDENT' | 'RUDE_BEHAVIOUR' | 'OTHER';

export interface SosInput {
  note?: string | null;
}

const ACTIVE_SOS_STORAGE_KEY = 'safety_active_sos_incident_id';

export function getTrackedSosIncidentId(): string | null {
  return kvStorage.getString(ACTIVE_SOS_STORAGE_KEY);
}

export function setTrackedSosIncidentId(incidentId: string): void {
  kvStorage.setString(ACTIVE_SOS_STORAGE_KEY, incidentId);
}

export function clearTrackedSosIncidentId(): void {
  kvStorage.delete(ACTIVE_SOS_STORAGE_KEY);
}

registerSessionCleanup(() => {
  clearTrackedSosIncidentId();
});

/** The latest GPS fix, or nothing: safety calls still go out without a position. */
function optionalPosition() {
  const fix = useLocationStore.getState().current;
  if (!fix) return {};
  return {
    latitude: fix.latitude,
    longitude: fix.longitude,
    ...(fix.speedKmph != null && Number.isFinite(fix.speedKmph) && fix.speedKmph >= 0
      ? { speed_kph: Math.min(300, fix.speedKmph) }
      : {}),
  };
}

function mapIncident(raw: any): Incident {
  const closedAt = raw.closed_at ?? raw.resolved_at ?? null;
  return {
    id: String(raw.id),
    number: String(raw.incident_number ?? ''),
    type: String(raw.type ?? 'SOS'),
    status: String(raw.status ?? 'OPEN'),
    outcome: raw.outcome ?? null,
    orderId: raw.order_id ? String(raw.order_id) : null,
    createdAt: String(raw.created_at ?? ''),
    closedAt,
    resolvedAt: closedAt,
    note: raw.note ?? raw.outcome ?? null,
  };
}

async function triggerSosRequest(input?: SosInput | string): Promise<Incident> {
  const rawNote = typeof input === 'string' ? input : input?.note;
  const trimmedNote = rawNote?.trim();
  const incident = mapIncident(
    await request<any>({
      method: 'POST',
      url: '/partner/safety/sos',
      data: {
        ...optionalPosition(),
        ...(trimmedNote ? { note: trimmedNote } : {}),
      },
    }),
  );
  setTrackedSosIncidentId(incident.id);
  return incident;
}

export const safetyApi = {
  /**
   * Raises an SOS on the current trip, with an optional short note (1..1000 chars).
   * Pressing it again while one is open returns the same incident, so a retry is safe.
   * Fails with code NO_ACTIVE_TRIP when there is no trip.
   */
  sos: triggerSosRequest,

  /** Backwards-compatible alias for `sos`. */
  triggerSos: triggerSosRequest,

  /** Fetches the current status of an incident raised by this driver (`GET /partner/safety/incidents/{id}`). */
  getIncident: async (incidentId: string, signal?: AbortSignal): Promise<Incident> =>
    mapIncident(
      await request<any>({
        url: `/partner/safety/incidents/${incidentId}`,
        signal,
      }),
    ),

  /** Lists this driver's past safety incidents, newest first (`GET /partner/safety/incidents`, §12.5). */
  listIncidents: async (
    params?: { cursor?: string | null; limit?: number },
    signal?: AbortSignal,
  ): Promise<IncidentListPage> => {
    const res = await request<any>({
      url: '/partner/safety/incidents',
      params: {
        limit: params?.limit ?? 20,
        ...(params?.cursor ? { cursor: params.cursor } : {}),
      },
      signal,
    });
    const rawItems = Array.isArray(res?.items) ? res.items : Array.isArray(res) ? res : [];
    return {
      items: rawItems.map(mapIncident),
      nextCursor: typeof res?.next_cursor === 'string' && res.next_cursor ? res.next_cursor : null,
    };
  },

  /**
   * Reports a problem on one of the driver's orders, in any state. Not for emergencies. Fails with
   * ORDER_NOT_FOUND (not their order), VALIDATION_ERROR or SAFETY_RATE_LIMITED.
   */
  reportIncident: async (input: {
    orderId: string;
    type: IncidentType;
    description: string;
  }): Promise<Incident> =>
    mapIncident(
      await request<any>({
        method: 'POST',
        url: '/partner/safety/incidents',
        data: {
          order_id: input.orderId,
          type: input.type,
          description: input.description,
          ...optionalPosition(),
        },
      }),
    ),
};
