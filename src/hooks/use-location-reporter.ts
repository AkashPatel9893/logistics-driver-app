import { Location } from 'expo-location/next';
import { useEffect, useRef } from 'react';

import { useActiveJob } from '@/hooks/use-jobs';
import { toApiError } from '@/lib/api/api-error';
import { request } from '@/lib/api/client';
import { rememberJobTripId } from '@/lib/api/jobs';
import type { GeoPoint } from '@/lib/api/models';
import { startBackgroundLocation, stopBackgroundLocation } from '@/lib/background-location';
import { distanceKm } from '@/lib/geo';
import { type LocationFix, useLocationStore } from '@/stores/location-store';

/** A cached fix older than this is not trusted as the starting position (in seconds). */
const MAX_LAST_KNOWN_AGE_SEC = 120;
/** Don't let a slow first fix hold up the continuous updates (in seconds). */
const FIRST_FIX_TIMEOUT_SEC = 10;

/** Ticker checks every 10 s whether a report is due under the adaptive cadence. */
const CHECK_INTERVAL_MS = 10_000;
/** On a trip & moving: report every 20 s for smooth live customer tracking. */
const MOVING_CADENCE_MS = 20_000;
/** On a trip & stationary / waiting at a stop: 3-minute cadence to save battery & preserve waiting detection. */
const WAITING_CADENCE_MS = 180_000;
/** Idle online (no active trip): report every 45 s to stay well under the backend's 60 s dispatch TTL. */
const IDLE_CADENCE_MS = 45_000;

const MOVING_SPEED_KMPH = 5;
const STILL_SPEED_KMPH = 2;
const STILL_BEFORE_WAITING_MS = 60_000;
/** Driver within this distance of the active stop while stationary is treated as waiting at the stop. */
const STOP_PROXIMITY_METERS = 80;
/** Movement beyond this threshold breaks out of the 3-minute stationary waiting cadence immediately. */
const MOVED_THRESHOLD_METERS = 35;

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

async function postTrackingLocation(
  fix: LocationFix,
  tripId: string | null,
  orderId: string | null,
): Promise<void> {
  const heading = normalizeHeading(fix.heading);
  const speedKph = normalizeSpeedKph(fix.speedKmph);
  const accuracyMeters = normalizeAccuracy(fix.accuracyMeters);
  const recordedAt = new Date().toISOString();

  const buildPayload = (includeTripId: boolean) => ({
    latitude: fix.latitude,
    longitude: fix.longitude,
    ...(includeTripId && tripId ? { trip_id: tripId } : {}),
    ...(heading !== undefined ? { heading } : {}),
    ...(speedKph !== undefined ? { speed_kph: speedKph } : {}),
    ...(accuracyMeters !== undefined ? { accuracy_meters: accuracyMeters } : {}),
    recorded_at: recordedAt,
  });

  useLocationStore.getState().markReported({ latitude: fix.latitude, longitude: fix.longitude });

  try {
    const res = await request<{ trip_id?: string | null }>({
      method: 'POST',
      url: '/tracking/location',
      data: buildPayload(true),
    });
    if (res?.trip_id) {
      const resolved = String(res.trip_id);
      useLocationStore.getState().setActiveTripId(resolved);
      if (orderId) rememberJobTripId(orderId, resolved);
    }
  } catch (error) {
    // If the trip just ended before the client query caught up, drop stale trip_id and retry once.
    if (tripId && toApiError(error).code === 'TRIP_NOT_ACTIVE') {
      useLocationStore.getState().setActiveTripId(null);
      await request<any>({
        method: 'POST',
        url: '/tracking/location',
        data: buildPayload(false),
      }).catch(() => undefined);
    }
  }
}

/**
 * While the driver is online (or on an active trip), keeps GPS running in foreground and background
 * and reports to `POST /tracking/location` with full telemetry (`heading`, `accuracy_meters`,
 * `recorded_at`, `trip_id`) under an adaptive cadence:
 * - 20 s while moving on a trip
 * - 3 min while stationary / waiting at a stop (unless driver moves > 35 m)
 * - 45 s while idle online awaiting dispatch
 */
export function useLocationReporter(isOnline: boolean) {
  const activeJob = useActiveJob().data ?? null;
  const hasActiveJob = activeJob !== null;
  const activeOrderId = activeJob?.id ?? null;
  const activeTripIdFromJob = activeJob?.tripId ?? null;
  const isAtStopStatus =
    activeJob?.status === 'arrived_at_pickup' ||
    activeJob?.status === 'arrived_at_drop' ||
    activeJob?.status === 'awaiting_payment';
  const targetStopLocation: GeoPoint | null = activeJob
    ? activeJob.status === 'heading_to_pickup' || activeJob.status === 'arrived_at_pickup'
      ? activeJob.pickup.location
      : activeJob.drop.location
    : null;

  // Keep latest trip metadata in a ref so the cadence interval stays stable without resetting timers.
  const tripMetaRef = useRef({
    hasActiveJob,
    orderId: activeOrderId,
    tripId: activeTripIdFromJob,
    isAtStopStatus,
    targetStopLocation,
  });

  useEffect(() => {
    tripMetaRef.current = {
      hasActiveJob,
      orderId: activeOrderId,
      tripId: activeTripIdFromJob,
      isAtStopStatus,
      targetStopLocation,
    };
  }, [hasActiveJob, activeOrderId, activeTripIdFromJob, isAtStopStatus, targetStopLocation]);

  useEffect(() => {
    const store = useLocationStore.getState();
    store.setTripActive(hasActiveJob);
    if (!hasActiveJob) {
      store.setActiveTripId(null);
      store.setAtStop(false);
    } else {
      if (activeTripIdFromJob) store.setActiveTripId(activeTripIdFromJob);
      if (isAtStopStatus) store.setAtStop(true);
    }
  }, [hasActiveJob, activeTripIdFromJob, isAtStopStatus]);

  useEffect(() => {
    if (!isOnline) {
      stopBackgroundLocation().catch(() => undefined);
      return;
    }
    let cancelled = false;
    let stillSince: number | null = null;

    (async () => {
      const perm = await Location.requestForegroundPermissions().catch(() => null);
      if (cancelled) return;
      const status = perm?.status === 'granted' ? 'granted' : 'denied';
      useLocationStore.getState().setPermission(status);
      if (status !== 'granted') return;

      // Seed an immediate first fix so parked drivers appear in dispatch right away.
      const position = await Location.getPosition({
        maxCachedAge: MAX_LAST_KNOWN_AGE_SEC,
        timeout: FIRST_FIX_TIMEOUT_SEC,
      }).catch(() => null);

      if (position && !cancelled) {
        const rawSpeed = (position as any).speed ?? null;
        const speedKmph = rawSpeed !== null && rawSpeed >= 0 ? Math.round(rawSpeed * 3.6) : null;
        const accuracyMeters =
          (position as any).accuracy ?? (position as any).coords?.accuracy ?? null;
        const initialFix: LocationFix = {
          latitude: position.coordinates.latitude,
          longitude: position.coordinates.longitude,
          heading: (position as any).heading ?? null,
          speedKmph,
          accuracyMeters:
            accuracyMeters != null && Number.isFinite(Number(accuracyMeters))
              ? Number(accuracyMeters)
              : null,
          timestamp: position.timestamp ?? Date.now(),
        };
        useLocationStore.getState().setCurrent(initialFix);
        const meta = tripMetaRef.current;
        const tripId = meta.hasActiveJob
          ? (meta.tripId ?? useLocationStore.getState().activeTripId)
          : null;
        void postTrackingLocation(initialFix, tripId, meta.orderId);
      }
      if (cancelled) return;

      await startBackgroundLocation().catch((error: unknown) => {
        // e.g. Android refuses to start a foreground service from the background.
        if (__DEV__) console.warn('[location] background updates not started', error);
      });
    })();

    const cadenceTimer = setInterval(() => {
      const store = useLocationStore.getState();
      const fix = store.current;
      if (!fix) return;

      const now = Date.now();
      const meta = tripMetaRef.current;
      const elapsedMs = now - store.lastReportedAt;
      const movedMeters = store.lastReportedPoint
        ? distanceKm(store.lastReportedPoint, fix) * 1000
        : Infinity;

      const isMoving = fix.speedKmph !== null && fix.speedKmph > MOVING_SPEED_KMPH;
      const isStationary = fix.speedKmph === null || fix.speedKmph < STILL_SPEED_KMPH;
      const nearTargetStop = meta.targetStopLocation
        ? distanceKm(fix, meta.targetStopLocation) * 1000 <= STOP_PROXIMITY_METERS
        : false;

      const waitingAtStop =
        meta.hasActiveJob &&
        (meta.isAtStopStatus || (nearTargetStop && isStationary)) &&
        movedMeters < MOVED_THRESHOLD_METERS;

      if (store.atStop !== waitingAtStop) {
        store.setAtStop(waitingAtStop);
      }

      let requiredIntervalMs: number;
      if (!meta.hasActiveJob) {
        stillSince = null;
        requiredIntervalMs = IDLE_CADENCE_MS;
      } else if (isMoving || movedMeters >= MOVED_THRESHOLD_METERS) {
        stillSince = null;
        requiredIntervalMs = MOVING_CADENCE_MS;
      } else if (waitingAtStop) {
        stillSince ??= now;
        requiredIntervalMs = WAITING_CADENCE_MS;
      } else if (isStationary) {
        stillSince ??= now;
        requiredIntervalMs =
          now - stillSince >= STILL_BEFORE_WAITING_MS ? WAITING_CADENCE_MS : MOVING_CADENCE_MS;
      } else {
        requiredIntervalMs = MOVING_CADENCE_MS;
      }

      if (elapsedMs < requiredIntervalMs) return;

      const tripId = meta.hasActiveJob ? (meta.tripId ?? store.activeTripId) : null;
      void postTrackingLocation(fix, tripId, meta.orderId);
    }, CHECK_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(cadenceTimer);
    };
  }, [isOnline]);
}
