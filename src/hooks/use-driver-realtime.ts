import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { clearJobCache } from '@/lib/api/jobs';
import type { ChatMessage, JobOffer } from '@/lib/api/models';
import { addBubbleOffer, removeBubbleOffer, setBubbleJob } from '@/lib/driver-bubble';
import { haptics } from '@/lib/haptics';
import { queryKeys } from '@/lib/queries/keys';
import {
  driverChannel,
  subscribeToDriverChannel,
  subscribeToTripSocket,
  type TripSocketEvent,
} from '@/lib/realtime/driver-socket';
import { useLocationStore } from '@/stores/location-store';

import { useCacheJob } from './use-jobs';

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
        if (event.type === 'trip_status' || event.type === 'payment_collected') {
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
 * Keeps the query cache in step with server pushes while signed in:
 * - Legacy driver channel (if ever enabled)
 * - Active trip WebSocket (`WS /ws/trips/{tripId}`) for instant `trip_status` / `payment_collected` updates
 */
export function useDriverRealtime(userId: string | undefined, activeTrip?: ActiveTripRealtimeRef) {
  const queryClient = useQueryClient();
  const cacheJob = useCacheJob();
  const storeTripId = useLocationStore((s) => s.activeTripId);
  const resolvedTripId = activeTrip?.tripId ?? storeTripId;
  const resolvedOrderId = activeTrip?.orderId ?? null;

  useTripStatusSocket(userId ? resolvedTripId : null, resolvedOrderId);

  useEffect(() => {
    if (!userId) return;
    return subscribeToDriverChannel(driverChannel(userId), (event) => {
      switch (event.type) {
        case 'offer.new':
          addBubbleOffer(event.offer);
          queryClient.setQueryData<JobOffer[]>(queryKeys.offers, (offers = []) => [
            ...offers.filter((o) => o.id !== event.offer.id),
            event.offer,
          ]);
          break;
        case 'offer.expired':
          removeBubbleOffer(event.offerId);
          queryClient.setQueryData<JobOffer[]>(queryKeys.offers, (offers) =>
            offers?.filter((o) => o.id !== event.offerId),
          );
          break;
        case 'job.updated':
          cacheJob(event.job);
          setBubbleJob(event.job);
          break;
        case 'chat.message':
          queryClient.setQueryData<ChatMessage[]>(
            queryKeys.messages(event.message.orderId),
            (list) =>
              list && !list.some((m) => m.id === event.message.id)
                ? [...list, event.message]
                : list,
          );
          break;
        case 'payment.received':
          queryClient.invalidateQueries({ queryKey: queryKeys.activeJob });
          queryClient.invalidateQueries({ queryKey: queryKeys.job(event.orderId) });
          break;
        case 'profile.updated':
          queryClient.invalidateQueries({ queryKey: queryKeys.profile });
          queryClient.invalidateQueries({ queryKey: queryKeys.wallet });
          break;
      }
    });
    // cacheJob is rebuilt each render but only closes over the stable queryClient.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, queryClient]);
}
