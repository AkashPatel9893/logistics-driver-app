import { useLocationStore } from '@/stores/location-store';

import { ApiError, toApiError } from './api-error';
import { request } from './client';
import type {
  ChatMessage,
  CollectionBreakdown,
  DriverJob,
  JobOffer,
  PaymentQr,
  VerifyStopInput,
} from './models';
import { toDeviceTime } from './server-clock';

/** Avoid repeating address parts when the city is already included in the address. */
function dedupeAddress(label: string): string {
  const seen = new Set<string>();
  return label
    .split(/,\s*/)
    .filter((part) => {
      const normalized = part.trim().toLowerCase();
      if (seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    })
    .join(', ');
}

/** The backend sends `{label, latitude, longitude}`; the UI reads `{label, location, houseNumber, contact}`. */
function toOrderStop(place: any, fallbackLabel: string) {
  if (place.location !== undefined) {
    return { ...place, label: dedupeAddress(place.label ?? fallbackLabel) };
  }
  // Coordinates may arrive as numbers or as decimal strings.
  const latitude = place.latitude == null ? NaN : Number(place.latitude);
  const longitude = place.longitude == null ? NaN : Number(place.longitude);
  const hasFix = Number.isFinite(latitude) && Number.isFinite(longitude);
  return {
    label: dedupeAddress(place.label ?? fallbackLabel),
    location: hasFix ? { latitude, longitude } : null,
    houseNumber: place.house_number ?? place.houseNumber ?? '',
    contact: place.contact ?? null,
  };
}

export function mapJobOffer(o: any): JobOffer {
  if (
    o.quoted_amount == null ||
    !o.expires_at ||
    !o.offered_at ||
    !o.order_number ||
    !o.pickup ||
    !o.drop ||
    o.estimated_distance_meters == null ||
    o.estimated_duration_seconds == null ||
    !o.payment_mode ||
    !o.payment_timing
  ) {
    throw new ApiError('Offer details are unavailable. Please refresh.', 'unknown');
  }
  const fare = Number(o.quoted_amount);
  const tripDist =
    o.estimated_distance_meters != null
      ? Number((o.estimated_distance_meters / 1000).toFixed(1))
      : Number(o.tripDistanceKm ?? 0);
  const pickupDist =
    o.pickup_distance_meters != null
      ? Number((o.pickup_distance_meters / 1000).toFixed(1))
      : (o.pickupDistanceKm ?? null);
  return {
    id: o.id,
    orderId: o.order_id ?? o.orderId ?? o.id,
    orderNumber: o.order_number,
    createdAt: toDeviceTime(o.offered_at),
    expiresAt: toDeviceTime(o.expires_at),
    extraStops: Math.max(0, Number(o.stop_count ?? 2) - 2),
    vehicle: o.vehicle ?? { id: 'truck', name: o.vehicle_type_name ?? '', imageKey: 'truck' },
    pickup: toOrderStop(o.pickup, 'Pickup Point'),
    drop: toOrderStop(o.drop, 'Drop Point'),
    tripDistanceKm: tripDist,
    pickupDistanceKm: pickupDist,
    estimatedMinutes:
      o.estimatedMinutes ??
      (o.estimated_duration_seconds ? Math.ceil(o.estimated_duration_seconds / 60) : 0),
    fare,
    driverEarning: o.driver_earning ?? o.driverEarning ?? null,
    paymentMode: o.payment_mode,
    paymentTiming: o.payment_timing,
    chosenPaymentMethod: o.chosen_payment_method === 'UPI' ? 'UPI' : 'CASH',
    isPriority: Boolean(o.is_priority),
    tipAmount: Number(o.tip_amount ?? 0) || 0,
  };
}

/**
 * A driver can hold two open offers (one normal, one priority): priority first, then newest.
 */
export function sortOffers(offers: JobOffer[]): JobOffer[] {
  return [...offers].sort(
    (a, b) =>
      Number(b.isPriority) - Number(a.isPriority) ||
      Date.parse(b.createdAt) - Date.parse(a.createdAt),
  );
}

function mapDriverJob(raw: any): DriverJob {
  if (!raw) return raw;
  if (
    !raw.payment ||
    !raw.payment.mode ||
    !raw.payment.timing ||
    raw.payment.amount == null ||
    !raw.payment.status ||
    !raw.vehicle ||
    raw.trip_distance_km == null ||
    raw.estimated_minutes == null ||
    raw.fare == null ||
    !raw.status ||
    !raw.number ||
    !raw.pickup ||
    !raw.drop ||
    !raw.sender
  ) {
    throw new ApiError('Trip or payment details are unavailable. Please refresh.', 'unknown');
  }
  return {
    id: raw.id,
    number:
      raw.number ??
      raw.order_number ??
      raw.orderNumber ??
      `RY-${String(raw.id).slice(0, 6).toUpperCase()}`,
    status: raw.status,
    acceptedAt: raw.accepted_at ?? raw.acceptedAt ?? null,
    vehicle: raw.vehicle,
    pickup: raw.pickup
      ? toOrderStop(raw.pickup, 'Pickup')
      : {
          label: 'Pickup',
          location: null,
          houseNumber: '',
          contact: null,
        },
    drop: raw.drop
      ? toOrderStop(raw.drop, 'Drop')
      : {
          label: 'Drop',
          location: null,
          houseNumber: '',
          contact: null,
        },
    sender: raw.sender ?? { name: 'Customer', phone: '' },
    route: raw.route ?? [],
    tripDistanceKm: Number(raw.trip_distance_km ?? raw.tripDistanceKm ?? 0),
    estimatedMinutes: Number(raw.estimated_minutes ?? raw.estimatedMinutes ?? 0),
    fare: Number(raw.fare ?? 0),
    driverEarning: raw.driver_earning ?? raw.driverEarning ?? null,
    commission: raw.commission ?? null,
    payment: {
      mode: raw.payment.mode,
      timing: raw.payment.timing,
      amount: Number(raw.payment.amount),
      methodLabel: raw.payment.method_label ?? raw.payment.methodLabel ?? '',
      status: raw.payment.status,
      collectedVia: raw.payment.collected_via ?? raw.payment.collectedVia ?? null,
      collectedAt: raw.payment.collected_at ?? raw.payment.collectedAt ?? null,
      chosenMethod:
        (raw.chosen_payment_method ?? raw.payment.chosen_payment_method) === 'UPI' ? 'UPI' : 'CASH',
    },
    pickupPhotoUrl: raw.pickup_photo_url ?? raw.pickupPhotoUrl ?? null,
    dropPhotoUrl: raw.drop_photo_url ?? raw.dropPhotoUrl ?? null,
    arrivedAtPickupAt: raw.arrived_at_pickup_at ?? raw.arrivedAtPickupAt ?? null,
    pickedUpAt: raw.picked_up_at ?? raw.pickedUpAt ?? null,
    arrivedAtDropAt: raw.arrived_at_drop_at ?? raw.arrivedAtDropAt ?? null,
    deliveredAt: raw.delivered_at ?? raw.deliveredAt ?? null,
    cancelledAt: raw.cancelled_at ?? raw.cancelledAt ?? null,
    cancelReason: raw.cancel_reason ?? raw.cancelReason ?? null,
    unreadMessages: Number(raw.unread_messages ?? raw.unreadMessages ?? 0),
    tipTotal: Number(raw.tip_total ?? 0) || 0,
    stops: Array.isArray(raw.stops)
      ? raw.stops.map((s: any) => ({
          stopId: s.stop_id ?? s.stopId ?? s.id,
          sequenceNumber: s.sequence_number ?? s.sequenceNumber ?? 1,
          stopType: s.stop_type ?? s.stopType ?? 'DROP',
          status: s.status ?? 'PENDING',
          label: dedupeAddress(s.label ?? ''),
          addressLine1: s.address_line_1 ?? s.addressLine1 ?? null,
          addressLine2: s.address_line_2 ?? s.addressLine2 ?? null,
          landmark: s.landmark ?? null,
          instruction: s.instruction ?? null,
          location: s.location ?? null,
          contact: s.contact ? { name: s.contact.name, phone: s.contact.phone } : null,
          arrivedAt: s.arrived_at ?? s.arrivedAt ?? null,
          freeWaitingUntil: s.free_waiting_until ?? s.freeWaitingUntil ?? null,
          waitingRatePerMinute:
            s.waiting_rate_per_minute != null ? Number(s.waiting_rate_per_minute) : null,
          completedAt: s.completed_at ?? s.completedAt ?? null,
        }))
      : undefined,
    currentStopId: raw.current_stop_id ?? raw.currentStopId ?? null,
  };
}
/** Trip of the job last worked on — cash is recorded after delivery, when no trip is active. */
let lastTripId: string | null = null;
/** Trip states after which a remembered trip id no longer points at the driver's work. */
const ENDED_TRIP_STATUSES = new Set(['DELIVERED', 'CANCELLED', 'FAILED']);
/**
 * What verify-code says to collect (the fare plus any waiting charge), by job id. The job record
 * still carries the quoted amount, and the job is re-fetched every few seconds, so without this the
 * collect screen fell back to the quote and the driver under-collected.
 */
const amountToCollect = new Map<string, number>();
/** The same response's price components, by job id, for the Collect payment screen. */
const collectionBreakdown = new Map<string, CollectionBreakdown>();

function mapBreakdown(raw: any): CollectionBreakdown | null {
  if (!raw) return null;
  const parts = [raw.fare, raw.waiting_charge, raw.other_charges, raw.discount, raw.tax, raw.total];
  if (parts.some((value) => value == null || !Number.isFinite(Number(value)))) return null;
  return {
    fare: Number(raw.fare),
    waitingCharge: Number(raw.waiting_charge),
    otherCharges: Number(raw.other_charges),
    discount: Number(raw.discount),
    tax: Number(raw.tax),
    tip: Number(raw.tip ?? 0) || 0,
    total: Number(raw.total),
    lines: Array.isArray(raw.lines)
      ? raw.lines
          .filter((l: any) => l && Number.isFinite(Number(l.amount)))
          .map((l: any) => ({
            type: String(l.component_type ?? ''),
            description: String(l.description ?? ''),
            amount: Number(l.amount),
          }))
      : [],
  };
}

function withAmountToCollect(job: DriverJob): DriverJob {
  const amount = amountToCollect.get(job.id);
  const breakdown = collectionBreakdown.get(job.id);
  if (amount === undefined && !breakdown) return job;
  return {
    ...job,
    payment: {
      ...job.payment,
      ...(amount === undefined ? {} : { amount }),
      ...(breakdown ? { breakdown } : {}),
    },
  };
}

const TRIP_UNREACHABLE = 'Could not reach the trip. Check your connection and try again.';

/** The device's latest GPS fix — the backend geofences every arrival and handover against it. */
function devicePosition(): { latitude: number; longitude: number } {
  const fix = useLocationStore.getState().current;
  if (!fix) throw new ApiError('Waiting for your GPS location. Try again in a moment.', 'unknown');
  return { latitude: fix.latitude, longitude: fix.longitude };
}

interface ActiveTrip {
  tripId: string;
  orderId: string;
  status: string;
  /** The delivery stop the driver must serve next (null once all are done). */
  currentDrop: {
    stopId: string;
    /** 1-based position among the delivery stops. */
    number: number;
    location: { latitude: number; longitude: number };
    isFinal: boolean;
  } | null;
  dropCount: number;
}

/** The driver's active trip and its next delivery stop, straight from the backend. */
async function getActiveTripDetails(): Promise<ActiveTrip | null> {
  const now = new Date().toISOString();
  try {
    // The location report names the active trip. If that one report fails (slow network, rate
    // limit), the trip seen last is still the right one unless the backend says it has ended.
    let tripId: string | null = null;
    try {
      const locRes = await request<any>({
        method: 'POST',
        url: '/tracking/location',
        data: { ...devicePosition(), recorded_at: now },
      });
      tripId = locRes?.trip_id ?? null;
    } catch {
      tripId = lastTripId;
    }
    if (!tripId) return null;
    lastTripId = tripId;
    const tripRes = await request<any>({ url: `/trips/${tripId}` });
    if (ENDED_TRIP_STATUSES.has(String(tripRes?.status ?? ''))) return null;
    const drops: any[] = ((tripRes?.stops ?? []) as any[])
      .filter((stop) => stop.stop_type === 'DROP')
      .sort((a, b) => a.sequence_number - b.sequence_number);
    // Multi-stop: deliveries are served in order; the next one is the first not yet completed.
    const index = drops.findIndex((stop) => stop.status !== 'COMPLETED');
    const next = index >= 0 ? drops[index] : null;
    return {
      tripId,
      orderId: String(tripRes?.order_id ?? ''),
      status: tripRes?.status || '',
      dropCount: drops.length,
      currentDrop: next
        ? {
            stopId: next.order_stop_id,
            number: index + 1,
            location: { latitude: Number(next.latitude), longitude: Number(next.longitude) },
            isFinal: index === drops.length - 1,
          }
        : null,
    };
  } catch {}
  return null;
}

export const jobsApi = {
  /** Live offers for this driver (up to two: one normal, one priority), priority first. */
  getOffers: async (signal?: AbortSignal): Promise<JobOffer[]> => {
    const res = await request<any[]>({ url: '/partner/offers', signal });
    return sortOffers(res.map(mapJobOffer));
  },

  /** `orderId` lets a lost response be recognised: the server may have assigned the trip anyway. */
  acceptOffer: async (offerId: string, orderId?: string): Promise<DriverJob> => {
    try {
      await request<any>({ method: 'POST', url: `/partner/offers/${offerId}/accept` });
    } catch (error) {
      const { kind } = toApiError(error);
      if (kind !== 'network' && kind !== 'timeout') throw error;
      const assigned = await jobsApi.getActiveJob().catch(() => null);
      if (assigned && orderId && assigned.id === orderId) return assigned;
      throw error;
    }
    const active = await jobsApi.getActiveJob();
    // Never invent a trip: without the real job there is nothing safe to show.
    if (!active) throw new Error('Trip accepted, but it could not be loaded. Pull to refresh.');
    return active;
  },

  rejectOffer: async (offerId: string, reason: string): Promise<null> => {
    return request<null>({
      method: 'POST',
      url: `/partner/offers/${offerId}/reject`,
      data: { reason },
    });
  },

  /** The job in progress, or null. */
  getActiveJob: async (signal?: AbortSignal): Promise<DriverJob | null> => {
    const raw = await request<any>({ url: '/partner/jobs/active', signal });
    if (!raw) return null;
    const job = withAmountToCollect(mapDriverJob(raw));
    // If the backend already provided stops with current stop information, use it directly
    if (job.stops && job.stops.length > 0 && job.currentStopId) {
      const currentStop = job.stops.find((s) => s.stopId === job.currentStopId);
      if (currentStop && currentStop.stopType === 'DROP') {
        return {
          ...job,
          drop: {
            label: currentStop.label || `Stop ${currentStop.sequenceNumber}`,
            location: currentStop.location,
            houseNumber: currentStop.addressLine2 || '',
            contact: currentStop.contact,
          },
        };
      }
    }
    // Fallback: On a multi-stop trip, query trip details
    const trip = job.pickedUpAt ? await getActiveTripDetails() : null;
    const next = trip?.currentDrop;
    if (next && !next.isFinal && trip) {
      return {
        ...job,
        // The job contract reports arrival at a middle stop as still in transit.
        status:
          trip.status === 'ARRIVED_AT_STOP' || trip.status === 'STOP_SERVICE_IN_PROGRESS'
            ? 'arrived_at_drop'
            : job.status,
        drop: {
          label: `Stop ${next.number} of ${trip.dropCount}`,
          location: next.location,
          houseNumber: '',
          contact: null,
        },
      };
    }
    return job;
  },

  getJob: async (id: string, signal?: AbortSignal): Promise<DriverJob> => {
    const active = await jobsApi.getActiveJob(signal);
    if (active && (active.id === id || active.number === id)) return active;
    return withAmountToCollect(
      mapDriverJob(await request<any>({ url: `/partner/jobs/${id}`, signal })),
    );
  },

  arriveAtPickup: async (_id: string): Promise<DriverJob> => {
    const trip = await getActiveTripDetails();
    if (!trip?.tripId) throw new ApiError(TRIP_UNREACHABLE, 'unknown');
    if (trip.status === 'ASSIGNED') {
      await request<any>({ method: 'POST', url: `/trips/${trip.tripId}/en-route-pickup` });
    }
    // Not swallowed: the backend rejects an arrival away from the stop.
    if (trip.status !== 'ARRIVED_AT_PICKUP') {
      await request<any>({
        method: 'POST',
        url: `/trips/${trip.tripId}/arrived-pickup`,
        data: devicePosition(),
      });
    }
    const active = await jobsApi.getActiveJob();
    if (!active)
      throw new ApiError('Trip updated, but it could not be loaded. Refresh to retry.', 'unknown');
    return active;
  },

  verifyPickup: async (_id: string, input: VerifyStopInput): Promise<DriverJob> => {
    const trip = await getActiveTripDetails();
    if (!trip?.tripId) throw new ApiError(TRIP_UNREACHABLE, 'unknown');
    if (trip.status === 'ARRIVED_AT_PICKUP') {
      await request<any>({ method: 'POST', url: `/trips/${trip.tripId}/pickup/start` });
    }
    // Not swallowed: a wrong code must fail here, never count as verified.
    if (!['PICKED_UP', 'IN_TRANSIT'].includes(trip.status)) {
      await request<any>({
        method: 'POST',
        url: `/trips/${trip.tripId}/pickup/verify`,
        data: { otp: input.otp, ...devicePosition() },
      });
    }
    if (trip.status !== 'IN_TRANSIT') {
      await request<any>({ method: 'POST', url: `/trips/${trip.tripId}/start` });
    }
    const active = await jobsApi.getActiveJob();
    if (!active)
      throw new ApiError('Trip updated, but it could not be loaded. Refresh to retry.', 'unknown');
    return active;
  },

  arriveAtDrop: async (_id: string): Promise<DriverJob> => {
    const trip = await getActiveTripDetails();
    if (!trip?.tripId || !trip.currentDrop) throw new ApiError(TRIP_UNREACHABLE, 'unknown');
    // After a completed stop the backend wants the trip back in transit before the next arrival.
    if (trip.status === 'STOP_COMPLETED' || trip.status === 'PICKED_UP') {
      await request<any>({ method: 'POST', url: `/trips/${trip.tripId}/start` });
    }
    // Not swallowed: the backend rejects an arrival away from the stop.
    const serviceStarted = ['STOP_SERVICE_IN_PROGRESS', 'DELIVERY_IN_PROGRESS'].includes(
      trip.status,
    );
    if (
      !serviceStarted &&
      !['ARRIVED_AT_STOP', 'ARRIVED_AT_FINAL_DESTINATION'].includes(trip.status)
    ) {
      await request<any>({
        method: 'POST',
        url: `/trips/${trip.tripId}/stops/${trip.currentDrop.stopId}/arrive`,
        data: devicePosition(),
      });
    }
    if (!serviceStarted) {
      await request<any>({
        method: 'POST',
        url: `/trips/${trip.tripId}/stops/${trip.currentDrop.stopId}/start-service`,
      });
    }
    const active = await jobsApi.getActiveJob();
    if (!active)
      throw new ApiError('Trip updated, but it could not be loaded. Refresh to retry.', 'unknown');
    return active;
  },

  resendDeliveryCode: async (jobId: string): Promise<number> => {
    const trip = await getActiveTripDetails();
    if (!trip || trip.orderId !== jobId || !trip.currentDrop) {
      throw new ApiError(
        'Could not find the current delivery stop. Refresh and try again.',
        'unknown',
      );
    }
    const response = await request<{ resends_remaining: number }>({
      method: 'POST',
      url: `/trips/${trip.tripId}/stops/${trip.currentDrop.stopId}/delivery-otp/resend`,
    });
    return response.resends_remaining;
  },

  verifyDrop: async (id: string, input: VerifyStopInput): Promise<DriverJob> => {
    const before = await jobsApi.getActiveJob().catch(() => null);
    const trip = await getActiveTripDetails();
    if (!trip?.tripId) throw new ApiError(TRIP_UNREACHABLE, 'unknown');
    const body = {
      otp: input.otp,
      recipient_name: 'Receiver',
      ...devicePosition(),
    };
    // Pay-at-drop: on the final stop the code only unlocks payment; recording the cash completes the
    // delivery. Stops before it (multi-stop) are simply completed with their own code.
    // Single and multi-stop trips pay the same way: the final drop is verified, then paid.
    // Stops before it are completed with their own code.
    const collectsAtDrop =
      before?.payment.timing === 'on-delivery' && before.payment.status === 'pending';
    const isMiddleStop = trip.currentDrop != null && !trip.currentDrop.isFinal;
    // Not swallowed: a wrong code must fail here, never count as delivered.
    if (isMiddleStop && trip.currentDrop) {
      await request<any>({
        method: 'POST',
        url: `/trips/${trip.tripId}/stops/${trip.currentDrop.stopId}/complete`,
        data: body,
      });
    } else if (collectsAtDrop && trip.currentDrop) {
      const verified = await request<any>({
        method: 'POST',
        url: `/trips/${trip.tripId}/stops/${trip.currentDrop.stopId}/verify-code`,
        data: body,
      });
      if (verified?.amount_to_collect != null) {
        amountToCollect.set(id, Number(verified.amount_to_collect));
      }
      const breakdown = mapBreakdown(verified?.fare_breakdown);
      if (breakdown) collectionBreakdown.set(id, breakdown);
    } else {
      await request<any>({ method: 'POST', url: `/trips/${trip.tripId}/complete`, data: body });
    }
    const active = await jobsApi.getActiveJob();
    if (active) return active;
    // Delivered jobs can't be re-fetched yet: keep the real job as it was, marked delivered.
    return before
      ? { ...before, status: 'delivered', deliveredAt: new Date().toISOString() }
      : mapDriverJob({ id, status: 'delivered' });
  },

  cancel: async (id: string, reason: string): Promise<DriverJob> => {
    const before = await jobsApi.getActiveJob();
    if (
      before?.pickedUpAt ||
      before?.status === 'pickup_complete' ||
      before?.status === 'arrived_at_drop'
    ) {
      throw new Error('Trip cannot be cancelled after pickup. You must complete the delivery.');
    }
    const trip = await getActiveTripDetails();
    if (!trip?.tripId) throw new ApiError(TRIP_UNREACHABLE, 'unknown');
    await request<any>({ method: 'POST', url: `/trips/${trip.tripId}/cancel`, data: { reason } });
    // The cancelled job is no longer "active", so keep the real one as it was.
    return before
      ? {
          ...before,
          status: 'cancelled',
          cancelledAt: new Date().toISOString(),
          cancelReason: reason,
        }
      : mapDriverJob({ id, status: 'cancelled' });
  },

  /**
   * Marks the delivery stop the driver is at as failed (receiver unreachable, refused, wrong
   * address). Returns the job still in progress, or null when this was the last stop.
   */
  failStop: async (reason: string): Promise<DriverJob | null> => {
    const trip = await getActiveTripDetails();
    if (!trip?.tripId || !trip.currentDrop) throw new ApiError(TRIP_UNREACHABLE, 'unknown');
    await request<any>({
      method: 'POST',
      url: `/trips/${trip.tripId}/stops/${trip.currentDrop.stopId}/fail`,
      data: { ...devicePosition(), reason },
    });
    return jobsApi.getActiveJob();
  },

  /**
   * Payment QR from the backend. No local fallback: a QR made up in the app would send the
   * customer's money to an account Ryno has not confirmed it owns.
   */
  createPaymentQr: async (id: string): Promise<PaymentQr> => {
    const res = await request<any>({ method: 'POST', url: `/partner/jobs/${id}/payment/qr` });
    return {
      upiUri: res.upi_uri,
      payeeVpa: res.payee_vpa,
      payeeName: res.payee_name,
      amount: Number(res.amount),
      reference: res.reference,
      expiresAt: toDeviceTime(res.expires_at),
    };
  },

  /** Records cash received for a stop whose code is already verified. */
  collectCash: async (job: DriverJob): Promise<DriverJob> => {
    const tripId = (await getActiveTripDetails())?.tripId ?? lastTripId;
    if (!tripId) throw new ApiError(TRIP_UNREACHABLE, 'unknown');
    await request<any>({
      method: 'POST',
      url: '/payments/cash-collections',
      data: { trip_id: tripId },
    });
    return {
      ...job,
      payment: {
        ...job.payment,
        mode: 'cash',
        methodLabel: 'Cash',
        status: 'collected',
        collectedVia: 'cash',
        collectedAt: new Date().toISOString(),
      },
    };
  },

  getMessages: async (id: string, signal?: AbortSignal): Promise<ChatMessage[]> => {
    const res = await request<any>({ url: `/orders/${id}/chat/messages`, signal });
    const items = res?.items ?? (Array.isArray(res) ? res : []);
    return items.map((m: any) => ({
      id: m.id,
      orderId: id,
      // `is_mine` is from the viewer's side; this is the driver app.
      sender:
        m.is_mine === true ||
        m.sender_role === 'DRIVER' ||
        m.sender_type === 'DRIVER' ||
        m.sender === 'driver'
          ? 'driver'
          : 'customer',
      text: m.body ?? m.text ?? m.message ?? '',
      createdAt: m.created_at ?? m.createdAt ?? null,
      readAt: m.read_at ?? m.readAt ?? null,
    }));
  },

  sendMessage: async (id: string, text: string): Promise<ChatMessage> => {
    const res = await request<any>({
      method: 'POST',
      url: `/orders/${id}/chat/messages`,
      // The backend de-duplicates retries by this id, so a double tap never sends two messages.
      data: {
        body: text,
        client_message_id: `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
      },
    });
    return {
      id: res.id,
      orderId: id,
      sender: 'driver',
      text: res.body ?? text,
      createdAt: res.created_at ?? null,
      readAt: null,
    };
  },

  markMessagesRead: (id: string) => {
    return request<null>({ method: 'POST', url: `/orders/${id}/chat/read` });
  },
};
