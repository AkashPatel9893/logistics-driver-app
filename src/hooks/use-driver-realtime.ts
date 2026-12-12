import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { clearJobCache } from '@/lib/api/jobs';
import type { JobOffer } from '@/lib/api/models';
import { haptics } from '@/lib/haptics';
import { queryKeys } from '@/lib/queries/keys';
import { subscribeToTripSocket, type TripSocketEvent } from '@/lib/realtime/driver-socket';
import { playRideAlert, stopRideAlert } from '@/lib/ride-alert-sound';
import { useLocationStore } from '@/stores/location-store';

export interface ActiveTripRealtimeRef {
  tripId?: string | null;
  orderId?: string | null;
}

/**
 * Subscribes to `WS /ws/trips/{tripId}` for live trip lifecycle and UPI payment settlement events.
 * Invalidates both `queryKeys.activeJob` and `queryKeys.job(orderId)` so settlement transitions
 * cleanly even after `GET /partner/jobs/active` returns `null`.
 */
export function useTripStatusSocket(
  tripId: string | null | undefined,
  orderId: string | null | undefined,
  onSettled?: (status: string) => void,
) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!tripId) return;

    const refreshForEvent = (event: TripSocketEvent) => {
      const eventOrderId =
        orderId ??
        (typeof (event as any)?.order_id === 'string'
          ? String((event as any).order_id)
          : typeof (event as any)?.trip?.order_id === 'string'
            ? String((event as any).trip.order_id)
            : null);

      queryClient.invalidateQueries({ queryKey: queryKeys.activeJob });
      if (eventOrderId) {
        queryClient.invalidateQueries({ queryKey: queryKeys.job(eventOrderId) });
      }
    };

    return subscribeToTripSocket(tripId, {
      onEvent: (event) => {
        if (event.type === 'trip_status') {
          refreshForEvent(event);
        } else if (event.type === 'snapshot') {
          const snapStatus = String((event as any)?.trip?.status ?? '').toUpperCase();
          if (
            snapStatus === 'DELIVERED' ||
            snapStatus === 'CANCELLED' ||
            snapStatus === 'FAILED' ||
            snapStatus === 'AWAITING_PAYMENT'
          ) {
            refreshForEvent(event);
          }
        }
      },
      onTerminal: (status, event) => {
        const eventOrderId =
          orderId ??
          (typeof (event as any)?.order_id === 'string'
            ? String((event as any).order_id)
            : typeof (event as any)?.trip?.order_id === 'string'
              ? String((event as any).trip.order_id)
              : null);
        if (eventOrderId) clearJobCache(eventOrderId);
        refreshForEvent(event);
        queryClient.invalidateQueries({ queryKey: queryKeys.trips });
        queryClient.invalidateQueries({ queryKey: queryKeys.wallet });
        queryClient.invalidateQueries({ queryKey: queryKeys.profile });
        queryClient.invalidateQueries({ queryKey: ['driver', 'earnings'] });
        if (status === 'DELIVERED') haptics.success();
        onSettled?.(status);
      },
    });
    // onSettled is optional and called only on terminal settlement.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId, orderId, queryClient]);
}

/**
 * Keeps the driver session responsive to live server pushes while signed in:
 * - Active trip WebSocket (`WS /ws/trips/{tripId}`) for instant `trip_status` (`DELIVERED`, etc.)
 * - Immediate native ride alert chime whenever a brand-new live offer lands in the offers cache
 *   from the SSE stream (`offer-stream.ts`).
 */
export function useDriverRealtime(userId: string | undefined, activeTrip?: ActiveTripRealtimeRef) {
  const queryClient = useQueryClient();
  const storeTripId = useLocationStore((s) => s.activeTripId);
  const resolvedTripId = activeTrip?.tripId ?? storeTripId;
  const resolvedOrderId = activeTrip?.orderId ?? null;

  useTripStatusSocket(userId ? resolvedTripId : null, resolvedOrderId);

  useEffect(() => {
    if (!userId || resolvedTripId || resolvedOrderId) return;

    const seenOfferIds = new Set<string>();
    let hadLiveOffers = false;

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event.type !== 'updated') return;
      const key = event.query.queryKey;
      if (key[0] !== queryKeys.offers[0] || key[1] !== queryKeys.offers[1]) return;

      const offers = (event.query.state.data as JobOffer[] | undefined) ?? [];
      const now = Date.now();
      const live = offers.filter((o) => Date.parse(o.expiresAt) > now);

      if (live.length === 0) {
        if (hadLiveOffers) {
          hadLiveOffers = false;
          stopRideAlert();
        }
        return;
      }

      const unseen = live.filter((o) => !seenOfferIds.has(o.id));
      for (const offer of unseen) seenOfferIds.add(offer.id);

      if (unseen.length > 0) {
        hadLiveOffers = true;
        playRideAlert({
          priority: unseen.some((o) => o.isPriority),
          repeat: true,
        });
      }
    });

    return () => {
      unsubscribe();
      if (hadLiveOffers) stopRideAlert();
    };
  }, [userId, resolvedTripId, resolvedOrderId, queryClient]);
}
