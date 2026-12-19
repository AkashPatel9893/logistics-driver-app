/**
 * Driver GPS while online, including when the app is in the background or
 * another app (Google Maps) is in front. Android runs it as a foreground
 * service with a persistent notification; iOS uses the location background
 * mode (blue status-bar pill). Fixes update the location store and are
 * reported to `POST /tracking/location` with full telemetry under an adaptive cadence.
 */
import * as Location from 'expo-location';
import type { Position } from 'expo-location/next';
import * as TaskManager from 'expo-task-manager';
import { AppState } from 'react-native';

import { toApiError } from '@/lib/api/api-error';
import { request } from '@/lib/api/client';
import { jobsApi } from '@/lib/api/jobs';
import { refreshBubble, setBubbleOffers } from '@/lib/driver-bubble';
import { distanceKm } from '@/lib/geo';
import { withoutDismissed } from '@/lib/realtime/dismissed-offers';
import { useLocationStore } from '@/stores/location-store';
import { BRAND_COLORS } from '@/theme/colors';

export const DRIVER_LOCATION_TASK = 'ryno-driver-location';

/**
 * Adaptive upload intervals:
 * - On a trip & moving: 20 s for smooth live customer tracking.
 * - On a trip & stationary / waiting at a stop: 3 min to conserve battery and preserve waiting state.
 * - Idle online: 45 s to stay well inside the backend's 60 s dispatch TTL.
 */
const MOVING_REPORT_INTERVAL_MS = 20_000;
const WAITING_REPORT_INTERVAL_MS = 180_000;
const IDLE_REPORT_INTERVAL_MS = 45_000;
const MOVING_SPEED_KMPH = 5;
const STILL_SPEED_KMPH = 2;
const STILL_BEFORE_WAITING_MS = 60_000;
const MOVED_THRESHOLD_METERS = 35;
let lastReportAt = 0;
let stillSince: number | null = null;

function normalizeHeading(heading: number | null | undefined): number | undefined {
  if (heading == null || !Number.isFinite(heading) || heading < 0) return undefined;
  return heading >= 360 ? heading % 360 : heading;
}

function normalizeSpeedKph(speedKmph: number | null | undefined): number | undefined {
  if (speedKmph == null || !Number.isFinite(speedKmph) || speedKmph < 0) return undefined;
  return Math.min(250, speedKmph);
}

function normalizeAccuracy(accuracy: number | null | undefined): number | undefined {
  if (accuracy == null || !Number.isFinite(accuracy) || accuracy < 0) return undefined;
  return accuracy;
}

function nextReportIntervalMs(
  tripActive: boolean,
  atStop: boolean,
  speedKmph: number | null,
  movedMeters: number,
  now: number,
): number {
  if (!tripActive) {
    stillSince = null;
    return IDLE_REPORT_INTERVAL_MS;
  }
  if (
    (speedKmph !== null && speedKmph > MOVING_SPEED_KMPH) ||
    movedMeters >= MOVED_THRESHOLD_METERS
  ) {
    stillSince = null;
    return MOVING_REPORT_INTERVAL_MS;
  }
  if (atStop) {
    stillSince ??= now;
    return WAITING_REPORT_INTERVAL_MS;
  }
  if (speedKmph === null || speedKmph < STILL_SPEED_KMPH) {
    stillSince ??= now;
    if (now - stillSince > STILL_BEFORE_WAITING_MS) return WAITING_REPORT_INTERVAL_MS;
  }
  return MOVING_REPORT_INTERVAL_MS;
}

async function reportTrackingFix(params: {
  latitude: number;
  longitude: number;
  heading: number | undefined;
  speedKph: number | undefined;
  accuracyMeters: number | undefined;
  recordedAt: string;
  tripId: string | null;
}): Promise<void> {
  const buildPayload = (includeTripId: boolean) => ({
    latitude: params.latitude,
    longitude: params.longitude,
    ...(includeTripId && params.tripId ? { trip_id: params.tripId } : {}),
    ...(params.heading !== undefined ? { heading: params.heading } : {}),
    ...(params.speedKph !== undefined ? { speed_kph: params.speedKph } : {}),
    ...(params.accuracyMeters !== undefined ? { accuracy_meters: params.accuracyMeters } : {}),
    recorded_at: params.recordedAt,
  });

  try {
    const res = await request<{ trip_id?: string | null }>({
      method: 'POST',
      url: '/tracking/location',
      data: buildPayload(true),
    });
    if (res?.trip_id) {
      useLocationStore.getState().setActiveTripId(String(res.trip_id));
    }
  } catch (error) {
    // If the trip just ended before client state caught up, clear stale trip_id and retry once.
    if (params.tripId && toApiError(error).code === 'TRIP_NOT_ACTIVE') {
      useLocationStore.getState().setActiveTripId(null);
      await request<any>({
        method: 'POST',
        url: '/tracking/location',
        data: buildPayload(false),
      }).catch(() => undefined);
    }
  }
}

export type LocationFixInput =
  | Location.LocationObject
  | Position
  | {
      latitude: number;
      longitude: number;
      heading?: number | null;
      speed?: number | null;
      accuracy?: number | null;
      accuracyMeters?: number | null;
      timestamp?: number;
    };

/** Stores a fix for the UI and reports full telemetry to `POST /tracking/location` (throttled). */
export function handleLocationFix(position: LocationFixInput, forceReport = false): void {
  let latitude: number;
  let longitude: number;
  let rawHeading: number | null = null;
  let rawSpeed: number | null = null;
  let rawAccuracy: number | null = null;
  let timestamp = Date.now();

  if ('coordinates' in position) {
    latitude = position.coordinates.latitude;
    longitude = position.coordinates.longitude;
    rawHeading = position.heading ?? null;
    rawSpeed = position.speed ?? null;
    rawAccuracy = position.horizontalAccuracy ?? null;
    if (typeof position.timestamp === 'number' && Number.isFinite(position.timestamp)) {
      timestamp = position.timestamp;
    }
  } else if ('coords' in position) {
    latitude = position.coords.latitude;
    longitude = position.coords.longitude;
    rawHeading = position.coords.heading ?? null;
    rawSpeed = position.coords.speed ?? null;
    rawAccuracy = position.coords.accuracy ?? null;
    if (typeof position.timestamp === 'number' && Number.isFinite(position.timestamp)) {
      timestamp = position.timestamp;
    }
  } else {
    latitude = position.latitude;
    longitude = position.longitude;
    rawHeading = position.heading ?? null;
    rawSpeed = position.speed ?? null;
    rawAccuracy = position.accuracyMeters ?? position.accuracy ?? null;
    if (typeof position.timestamp === 'number' && Number.isFinite(position.timestamp)) {
      timestamp = position.timestamp;
    }
  }

  const heading = normalizeHeading(rawHeading);
  const speedKmph =
    rawSpeed !== null && Number.isFinite(rawSpeed) && rawSpeed >= 0
      ? Math.round(rawSpeed * 3.6)
      : null;
  const speedKph = normalizeSpeedKph(speedKmph);
  const accuracyMeters = normalizeAccuracy(rawAccuracy);
  const recordedTimestamp = Number.isFinite(timestamp) && timestamp > 0 ? timestamp : Date.now();

  const store = useLocationStore.getState();
  store.setCurrent({
    latitude,
    longitude,
    heading: heading ?? null,
    speedKmph,
    accuracyMeters: accuracyMeters ?? null,
    timestamp: recordedTimestamp,
  });

  const now = Date.now();
  const effectiveLastReportAt = Math.max(lastReportAt, store.lastReportedAt);
  const movedMeters = store.lastReportedPoint
    ? distanceKm(store.lastReportedPoint, { latitude, longitude }) * 1000
    : Infinity;
  const reportIntervalMs = nextReportIntervalMs(
    store.tripActive,
    store.atStop,
    speedKmph,
    movedMeters,
    now,
  );
  // Resuming motion after a long wait reports straight away instead of waiting out the 3 min gap.
  const resumedMoving =
    ((speedKmph !== null && speedKmph > MOVING_SPEED_KMPH) ||
      movedMeters >= MOVED_THRESHOLD_METERS) &&
    now - effectiveLastReportAt > MOVING_REPORT_INTERVAL_MS;
  if (!forceReport && !resumedMoving && now - effectiveLastReportAt < reportIntervalMs) return;

  lastReportAt = now;
  store.markReported({ latitude, longitude }, now);

  void reportTrackingFix({
    latitude,
    longitude,
    heading,
    speedKph,
    accuracyMeters,
    recordedAt: new Date(recordedTimestamp).toISOString(),
    tripId: store.activeTripId,
  });
}

// Must run at module load (imported from the root layout) so the OS can
// deliver fixes to it even when the app was started in the background.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(
  DRIVER_LOCATION_TASK,
  async ({ data, error }) => {
    if (error || !data) return;
    const latest = data.locations.at(-1);
    if (latest) handleLocationFix(latest);
    // The app's own polling pauses in the background, so this ~5 s tick feeds new requests to the
    // floating overlay (an offer lives only ~30 s). While a trip is active there are no offers.
    if (AppState.currentState !== 'active' && !useLocationStore.getState().tripActive) {
      await jobsApi
        .getOffers()
        .then((offers) => setBubbleOffers(withoutDismissed(offers)))
        .catch(() => {});
    }
    refreshBubble();
  },
);

export async function startBackgroundLocation(): Promise<void> {
  if (await Location.hasStartedLocationUpdatesAsync(DRIVER_LOCATION_TASK)) return;
  await Location.startLocationUpdatesAsync(DRIVER_LOCATION_TASK, {
    // GPS-level accuracy: "balanced" on Android is Wi-Fi/cell only.
    accuracy: Location.Accuracy.High,
    // Every ~5 s even when parked: dispatch needs a fresh position.
    timeInterval: 5_000,
    distanceInterval: 0,
    activityType: Location.ActivityType.AutomotiveNavigation,
    pausesUpdatesAutomatically: false,
    showsBackgroundLocationIndicator: true,
    foregroundService: {
      notificationTitle: "You're online",
      notificationBody: 'RYNO Partner is finding delivery requests near you',
      notificationColor: BRAND_COLORS.rynoOrange,
      killServiceOnDestroy: false,
    },
  });
}

export async function stopBackgroundLocation(): Promise<void> {
  if (await Location.hasStartedLocationUpdatesAsync(DRIVER_LOCATION_TASK).catch(() => false)) {
    await Location.stopLocationUpdatesAsync(DRIVER_LOCATION_TASK);
  }
}
