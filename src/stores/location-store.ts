import { create } from 'zustand';

import type { GeoPoint } from '@/lib/api/models';
import { registerSessionCleanup } from '@/lib/session-cleanup';

type LocationPermission = 'unknown' | 'granted' | 'denied';

export interface LocationFix extends GeoPoint {
  heading: number | null;
  speedKmph: number | null;
  accuracyMeters?: number | null;
  timestamp?: number | null;
}

interface LocationState {
  current: LocationFix | null;
  permission: LocationPermission;
  /** A trip is in progress, so the customer is watching and uploads go out faster. */
  tripActive: boolean;
  /** Backend trip UUID for the current active trip, sent on POST /tracking/location. */
  activeTripId: string | null;
  /** Driver is currently waiting at a pickup/drop stop (switches GPS reporting to 3-min cadence). */
  atStop: boolean;
  /** Epoch ms when the last /tracking/location upload succeeded or was attempted. */
  lastReportedAt: number;
  /** Coordinates of the last /tracking/location upload, used to detect movement while waiting. */
  lastReportedPoint: GeoPoint | null;
  setCurrent: (current: LocationFix | null) => void;
  setPermission: (permission: LocationPermission) => void;
  setTripActive: (tripActive: boolean) => void;
  setActiveTripId: (activeTripId: string | null) => void;
  setAtStop: (atStop: boolean) => void;
  markReported: (point: GeoPoint, at?: number) => void;
  reset: () => void;
}

/** The device's latest GPS fix and tracking cadence state, shared across maps and reporters. */
export const useLocationStore = create<LocationState>((set) => ({
  current: null,
  permission: 'unknown',
  tripActive: false,
  activeTripId: null,
  atStop: false,
  lastReportedAt: 0,
  lastReportedPoint: null,
  setCurrent: (current) => set({ current }),
  setPermission: (permission) => set({ permission }),
  setTripActive: (tripActive) => set({ tripActive }),
  setActiveTripId: (activeTripId) => set({ activeTripId }),
  setAtStop: (atStop) => set({ atStop }),
  markReported: (point, at = Date.now()) => set({ lastReportedPoint: point, lastReportedAt: at }),
  reset: () =>
    set({
      tripActive: false,
      activeTripId: null,
      atStop: false,
      lastReportedAt: 0,
      lastReportedPoint: null,
    }),
}));

registerSessionCleanup(() => useLocationStore.getState().reset());
