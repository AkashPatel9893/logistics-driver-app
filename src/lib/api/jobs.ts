import { registerSessionCleanup } from '@/lib/session-cleanup';
import { kvStorage } from '@/lib/storage';
import { useLocationStore } from '@/stores/location-store';

import { ApiError, toApiError } from './api-error';
import { request } from './client';
import type {
  CancelReasonOption,
  ChosenPaymentMethod,
  DriverJob,
  JobOffer,
  JobPayment,
  JobStop,
  PaymentQr,
  PaymentSplitMode,
  VerifyStopInput,
} from './models';
import { toDeviceTime } from './server-clock';

function toNumber(value: unknown, fallback = 0): number {
  if (value == null || value === '') return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toNullableNumber(value: unknown): number | null {
  if (value == null || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function normalizeChosenMethod(raw: unknown): ChosenPaymentMethod {
  const normalized = String(raw ?? '')
    .trim()
    .toUpperCase();
  if (normalized === 'UPI') return 'UPI';
  if (normalized === 'WALLET') return 'WALLET';
  if (normalized === 'NONE') return 'NONE';
  return 'CASH';
}

function normalizeSplitMode(raw: unknown): PaymentSplitMode {
  const normalized = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (normalized === 'wallet') return 'wallet';
  if (normalized === 'split') return 'split';
  return null;
}

function normalizePendingVia(raw: unknown): JobPayment['pendingVia'] {
  const normalized = String(raw ?? '')
    .trim()
    .toLowerCase();
  if (normalized === 'upi_qr') return 'upi_qr';
  if (normalized === 'app') return 'app';
  if (normalized === 'cash') return 'cash';
  return null;
}

function normalizeMethodLabel(raw: unknown): string {
  const value = String(raw ?? '').trim();
  if (!value || value.toUpperCase() === 'NONE' || value === '—') return '';
  return value;
}

function normalizeStopType(raw: unknown): JobStop['stopType'] {
  const upper = String(raw ?? '').toUpperCase();
  if (upper === 'PICKUP') return 'PICKUP';
  if (upper === 'WAYPOINT') return 'WAYPOINT';
  return 'DROP';
}

function normalizeStopStatus(raw: unknown): JobStop['status'] {
  const upper = String(raw ?? '').toUpperCase();
  if (
    upper === 'PENDING' ||
    upper === 'ARRIVED' ||
    upper === 'IN_SERVICE' ||
    upper === 'CODE_VERIFIED' ||
    upper === 'COMPLETED' ||
    upper === 'FAILED'
  ) {
    return upper;
  }
  return 'PENDING';
}

function formatCategoryName(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

/** Avoid repeating address parts when the city is already included in the address. */
function dedupeAddress(label: string): string {
  const seen = new Set<string>();
  return label
    .split(/,\s*/)
    .filter((part) => {
      const normalized = part.trim().toLowerCase();
      if (!normalized || seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    })
    .join(', ');
}

function toGeoPoint(raw: any): { latitude: number; longitude: number } | null {
  if (!raw) return null;
  const latitude = toNullableNumber(raw.latitude);
  const longitude = toNullableNumber(raw.longitude);
  if (latitude === null || longitude === null) return null;
  return { latitude, longitude };
}

/** The backend sends `{label, latitude, longitude}`; the UI reads `{label, location, houseNumber, contact}`. */
function toOrderStop(place: any, fallbackLabel: string) {
  if (place.location !== undefined) {
    return {
      ...place,
      label: dedupeAddress(place.label ?? fallbackLabel),
      location: toGeoPoint(place.location),
      houseNumber: place.house_number ?? place.houseNumber ?? '',
      contact: place.contact ?? null,
    };
  }
  return {
    label: dedupeAddress(place.label ?? fallbackLabel),
    location: toGeoPoint(place),
    houseNumber: place.house_number ?? place.houseNumber ?? '',
    contact: place.contact ?? null,
  };
}

function mapJobItems(rawItems: unknown): DriverJob['items'] {
  if (!rawItems) return null;
  if (Array.isArray(rawItems)) {
    if (rawItems.length === 0) return null;
    const categories = Array.from(
      new Set(
        rawItems
          .map((item: any) => item?.goods_type_name ?? item?.goodsTypeName ?? item?.category)
          .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
          .map(formatCategoryName),
      ),
    );
    let totalWeight = 0;
    let hasWeight = false;
    const descriptions: string[] = [];
    const handlingNotes = new Set<string>();

    for (const item of rawItems as any[]) {
      if (!item || typeof item !== 'object') continue;
      const weight = toNullableNumber(
        item.weight_kg ?? item.declared_weight_kg ?? item.declaredWeightKg,
      );
      if (weight !== null && weight > 0) {
        totalWeight += weight;
        hasWeight = true;
      }
      const desc = typeof item.description === 'string' ? item.description.trim() : '';
      const qty = toNumber(item.quantity, 1);
      if (desc) {
        descriptions.push(qty > 1 ? `${qty}× ${desc}` : desc);
      }
      if (item.is_fragile) handlingNotes.add('Fragile');
      if (item.is_liquid) handlingNotes.add('Liquid');
      if (item.is_perishable) handlingNotes.add('Perishable');
      const special = typeof item.special_handling === 'string' ? item.special_handling.trim() : '';
      if (special) handlingNotes.add(special);
      const note = typeof item.notes === 'string' ? item.notes.trim() : '';
      if (note) handlingNotes.add(note);
    }

    const summary = {
      goodsTypeName: categories.length > 0 ? categories.join(', ') : null,
      declaredWeightKg: hasWeight ? Number(totalWeight.toFixed(2)) : null,
      description: descriptions.length > 0 ? descriptions.join(' · ') : null,
      notes: handlingNotes.size > 0 ? Array.from(handlingNotes).join(' · ') : null,
    };
    if (
      !summary.goodsTypeName &&
      summary.declaredWeightKg === null &&
      !summary.description &&
      !summary.notes
    ) {
      return null;
    }
    return summary;
  }

  if (typeof rawItems === 'object') {
    const obj = rawItems as any;
    const goodsTypeName = obj.goods_type_name ?? obj.goodsTypeName ?? obj.category ?? null;
    const declaredWeightKg = toNullableNumber(
      obj.declared_weight_kg ?? obj.declaredWeightKg ?? obj.weight_kg,
    );
    const description = typeof obj.description === 'string' ? obj.description.trim() || null : null;
    const notes =
      typeof (obj.notes ?? obj.special_handling) === 'string'
        ? String(obj.notes ?? obj.special_handling).trim() || null
        : null;
    if (!goodsTypeName && declaredWeightKg === null && !description && !notes) return null;
    return {
      goodsTypeName: typeof goodsTypeName === 'string' ? formatCategoryName(goodsTypeName) : null,
      declaredWeightKg,
      description,
      notes,
    };
  }

  return null;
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
  const fare = toNumber(o.quoted_amount);
  const tripDist =
    o.estimated_distance_meters != null
      ? Number((toNumber(o.estimated_distance_meters) / 1000).toFixed(1))
      : toNumber(o.tripDistanceKm, 0);
  const pickupDist =
    o.pickup_distance_meters != null
      ? Number((toNumber(o.pickup_distance_meters) / 1000).toFixed(1))
      : toNullableNumber(o.pickupDistanceKm);
  const rawStops = Array.isArray(o.stops) ? o.stops : [];
  const firstStop = rawStops[0];
  const lastStop = rawStops.length > 0 ? rawStops[rawStops.length - 1] : null;
  const pickupAreaRaw =
    o.pickup_area_label ??
    o.pickupAreaLabel ??
    o.pickup?.area_label ??
    firstStop?.area_label ??
    null;
  const dropAreaRaw =
    o.drop_area_label ?? o.dropAreaLabel ?? o.drop?.area_label ?? lastStop?.area_label ?? null;

  return {
    id: String(o.id),
    orderId: String(o.order_id ?? o.orderId ?? o.id),
    orderNumber: String(o.order_number),
    createdAt: toDeviceTime(o.offered_at),
    expiresAt: toDeviceTime(o.expires_at),
    extraStops: Math.max(0, toNumber(o.stop_count ?? (rawStops.length || 2), 2) - 2),
    vehicle: o.vehicle ?? { id: 'truck', name: o.vehicle_type_name ?? '', imageKey: 'truck' },
    pickup: toOrderStop(o.pickup, 'Pickup Point'),
    drop: toOrderStop(o.drop, 'Drop Point'),
    tripDistanceKm: tripDist,
    pickupDistanceKm: pickupDist,
    estimatedMinutes:
      o.estimatedMinutes != null
        ? toNumber(o.estimatedMinutes)
        : o.estimated_duration_seconds != null
          ? Math.ceil(toNumber(o.estimated_duration_seconds) / 60)
          : 0,
    fare,
    driverEarning: toNullableNumber(o.driver_earning ?? o.driverEarning),
    paymentMode: o.payment_mode,
    paymentTiming: o.payment_timing,
    chosenPaymentMethod: normalizeChosenMethod(o.chosen_payment_method ?? o.chosenPaymentMethod),
    isPriority: Boolean(o.is_priority ?? o.isPriority),
    tipAmount: toNumber(o.tip_amount ?? o.tipAmount, 0),
    amountToCollect: toNullableNumber(o.amount_to_collect ?? o.amountToCollect),
    ...(() => {
      const tipAmount = toNumber(o.tip_amount ?? o.tipAmount, 0);
      const totalFare = toNullableNumber(o.total_fare ?? o.totalFare) ?? fare + tipAmount;
      const walletPart = toNumber(o.wallet_part ?? o.walletPart, 0);
      const explicitCollect = toNullableNumber(
        o.cash_to_collect ?? o.cashToCollect ?? o.amount_to_collect ?? o.amountToCollect,
      );
      const cashToCollect =
        explicitCollect ?? (o.payment_mode === 'cash' ? Math.max(0, totalFare - walletPart) : 0);
      const paymentSplitMode = normalizeSplitMode(o.payment_split_mode ?? o.paymentSplitMode);
      return { totalFare, walletPart, cashToCollect, paymentSplitMode };
    })(),
    pickupAreaLabel:
      typeof pickupAreaRaw === 'string' && pickupAreaRaw.trim() ? pickupAreaRaw.trim() : null,
    dropAreaLabel:
      typeof dropAreaRaw === 'string' && dropAreaRaw.trim() ? dropAreaRaw.trim() : null,
  };
}

/**
 * Sorts live offers matching backend §11.3: priority bookings pinned at the top, then oldest first.
 */
export function sortOffers(offers: JobOffer[]): JobOffer[] {
  return [...offers].sort(
    (a, b) =>
      Number(b.isPriority) - Number(a.isPriority) ||
      Date.parse(a.createdAt) - Date.parse(b.createdAt),
  );
}

// ─── MMKV Persistence for tripId and amountToCollect ───────────────────────

const JOB_CACHE_PREFIX = 'job_collect_cache:';

interface PersistedJobCache {
  tripId?: string;
  amountToCollect?: number;
  totalFare?: number;
  walletPart?: number;
  cashToCollect?: number;
  paymentSplitMode?: PaymentSplitMode;
}

/** In-memory mirror of MMKV entries so hot reads avoid JSON.parse on every query tick. */
const jobCacheMemory = new Map<string, PersistedJobCache>();

/** Trip of the job last worked on — fallback if cash is recorded right after delivery. */
let lastTripId: string | null = null;

/** Trip states after which a remembered trip id no longer points at the driver's work. */
const ENDED_TRIP_STATUSES = new Set(['DELIVERED', 'CANCELLED', 'FAILED']);

function readJobCache(orderId: string): PersistedJobCache | null {
  if (!orderId) return null;
  const cached = jobCacheMemory.get(orderId);
  if (cached) return cached;
  const raw = kvStorage.getString(`${JOB_CACHE_PREFIX}${orderId}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as PersistedJobCache;
    if (parsed && typeof parsed === 'object') {
      jobCacheMemory.set(orderId, parsed);
      return parsed;
    }
  } catch {
    kvStorage.delete(`${JOB_CACHE_PREFIX}${orderId}`);
  }
  return null;
}

function writeJobCache(orderId: string, patch: Partial<PersistedJobCache>): void {
  if (!orderId) return;
  const existing = readJobCache(orderId) ?? {};
  const next: PersistedJobCache = {
    ...existing,
    ...(patch.tripId ? { tripId: patch.tripId } : {}),
    ...(patch.amountToCollect !== undefined ? { amountToCollect: patch.amountToCollect } : {}),
    ...(patch.totalFare !== undefined ? { totalFare: patch.totalFare } : {}),
    ...(patch.walletPart !== undefined ? { walletPart: patch.walletPart } : {}),
    ...(patch.cashToCollect !== undefined ? { cashToCollect: patch.cashToCollect } : {}),
    ...(patch.paymentSplitMode !== undefined ? { paymentSplitMode: patch.paymentSplitMode } : {}),
  };
  jobCacheMemory.set(orderId, next);
  kvStorage.setString(`${JOB_CACHE_PREFIX}${orderId}`, JSON.stringify(next));
  if (next.tripId) lastTripId = next.tripId;
}

/** Persists a discovered trip UUID against an order ID so WS & cash collection survive app restarts. */
export function rememberJobTripId(orderId: string, tripId: string): void {
  if (!orderId || !tripId) return;
  writeJobCache(orderId, { tripId });
  useLocationStore.getState().setActiveTripId(tripId);
}

/** Reads the persisted trip UUID for an order from MMKV, if known. */
export function getPersistedTripId(orderId: string): string | null {
  return readJobCache(orderId)?.tripId ?? null;
}

/** Clears persisted collection & trip cache for one finished order. */
export function clearJobCache(orderId: string): void {
  if (!orderId) return;
  const existing = readJobCache(orderId);
  if (existing?.tripId && existing.tripId === lastTripId) {
    lastTripId = null;
  }
  if (existing?.tripId && useLocationStore.getState().activeTripId === existing.tripId) {
    useLocationStore.getState().setActiveTripId(null);
  }
  jobCacheMemory.delete(orderId);
  kvStorage.delete(`${JOB_CACHE_PREFIX}${orderId}`);
}

/** Clears every persisted job cache entry on sign-out so no data leaks across sessions. */
export function clearAllJobCaches(): void {
  jobCacheMemory.clear();
  lastTripId = null;
  for (const key of kvStorage.getAllKeys()) {
    if (key.startsWith(JOB_CACHE_PREFIX)) {
      kvStorage.delete(key);
    }
  }
}

registerSessionCleanup(clearAllJobCaches);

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
  const orderId = String(raw.id);
  const persisted = readJobCache(orderId);
  const rawTripId = raw.trip_id ?? raw.tripId ?? null;
  const tripId = rawTripId ? String(rawTripId) : (persisted?.tripId ?? null);
  if (rawTripId) {
    writeJobCache(orderId, { tripId: String(rawTripId) });
  }

  const mappedStops: JobStop[] | undefined = Array.isArray(raw.stops)
    ? raw.stops.map((s: any) => ({
        stopId: String(s.stop_id ?? s.stopId ?? s.id),
        sequenceNumber: toNumber(s.sequence_number ?? s.sequenceNumber, 1),
        stopType: normalizeStopType(s.stop_type ?? s.stopType),
        status: normalizeStopStatus(s.status),
        label: dedupeAddress(s.label ?? ''),
        addressLine1: s.address_line_1 ?? s.addressLine1 ?? null,
        addressLine2: s.address_line_2 ?? s.addressLine2 ?? null,
        landmark: s.landmark ?? null,
        instruction: s.instruction ?? null,
        location: toGeoPoint(s.location),
        contact: s.contact ? { name: s.contact.name, phone: s.contact.phone } : null,
        arrivedAt: s.arrived_at ?? s.arrivedAt ?? null,
        freeWaitingUntil: s.free_waiting_until ?? s.freeWaitingUntil ?? null,
        freeWaitingMinutesTotal: toNullableNumber(
          s.free_waiting_minutes_total ?? s.freeWaitingMinutesTotal,
        ),
        freeWaitingMinutesUsed: toNullableNumber(
          s.free_waiting_minutes_used ?? s.freeWaitingMinutesUsed,
        ),
        waitingRatePerMinute: toNullableNumber(s.waiting_rate_per_minute ?? s.waitingRatePerMinute),
        completedAt: s.completed_at ?? s.completedAt ?? null,
      }))
    : undefined;

  const fare = toNumber(raw.fare, 0);
  const tipTotal = toNumber(raw.tip_total ?? raw.tipTotal, 0);
  const hasFinalAmount =
    raw.final_amount != null ||
    raw.payment.has_final_amount === true ||
    raw.status === 'awaiting_payment' ||
    raw.status === 'delivered';
  const fallbackTotalFare = hasFinalAmount ? fare : fare + tipTotal;
  const paymentAmount = toNumber(raw.payment.amount, 0);
  const totalFare =
    toNullableNumber(raw.payment.total_fare ?? raw.payment.totalFare) ?? fallbackTotalFare;
  const walletPart = toNumber(raw.payment.wallet_part ?? raw.payment.walletPart, 0);
  const cashToCollect =
    toNullableNumber(raw.payment.cash_to_collect ?? raw.payment.cashToCollect) ??
    (raw.payment.mode === 'cash' ? paymentAmount : 0);
  const paymentSplitMode = normalizeSplitMode(
    raw.payment.payment_split_mode ?? raw.payment.paymentSplitMode,
  );

  return {
    id: orderId,
    tripId,
    tripStatus:
      typeof (raw.trip_status ?? raw.tripStatus) === 'string'
        ? String(raw.trip_status ?? raw.tripStatus)
        : null,
    number:
      raw.number ??
      raw.order_number ??
      raw.orderNumber ??
      `RY-${orderId.slice(0, 6).toUpperCase()}`,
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
    route: Array.isArray(raw.route)
      ? raw.route
          .map(toGeoPoint)
          .filter(
            (
              p: { latitude: number; longitude: number } | null,
            ): p is { latitude: number; longitude: number } => p !== null,
          )
      : [],
    tripDistanceKm: toNumber(raw.trip_distance_km ?? raw.tripDistanceKm, 0),
    estimatedMinutes: toNumber(raw.estimated_minutes ?? raw.estimatedMinutes, 0),
    fare,
    driverEarning: toNullableNumber(raw.driver_earning ?? raw.driverEarning),
    commission: toNullableNumber(raw.commission),
    payment: {
      mode: raw.payment.mode,
      timing: raw.payment.timing,
      amount: paymentAmount,
      methodLabel: normalizeMethodLabel(raw.payment.method_label ?? raw.payment.methodLabel),
      status: raw.payment.status,
      collectedVia: raw.payment.collected_via ?? raw.payment.collectedVia ?? null,
      collectedAt: raw.payment.collected_at ?? raw.payment.collectedAt ?? null,
      chosenMethod: normalizeChosenMethod(
        raw.chosen_payment_method ?? raw.payment.chosen_payment_method ?? raw.payment.chosenMethod,
      ),
      pendingVia: normalizePendingVia(raw.payment.pending_via ?? raw.payment.pendingVia),
      qrExpiresAt: raw.payment.qr_expires_at
        ? toDeviceTime(raw.payment.qr_expires_at)
        : (raw.payment.qrExpiresAt ?? null),
      // Backend sets `order.final_amount` (which already includes `tip_total`) once the drop code
      // is verified (`awaiting_payment`) or completed (`delivered`), or when `final_amount` is sent.
      hasFinalAmount,
      totalFare,
      walletPart,
      cashToCollect,
      paymentSplitMode,
    },
    pickupPhotoUrl: raw.pickup_photo_url ?? raw.pickupPhotoUrl ?? null,
    dropPhotoUrl: raw.drop_photo_url ?? raw.dropPhotoUrl ?? null,
    arrivedAtPickupAt: raw.arrived_at_pickup_at ?? raw.arrivedAtPickupAt ?? null,
    pickedUpAt: raw.picked_up_at ?? raw.pickedUpAt ?? null,
    arrivedAtDropAt: raw.arrived_at_drop_at ?? raw.arrivedAtDropAt ?? null,
    deliveredAt: raw.delivered_at ?? raw.deliveredAt ?? null,
    cancelledAt: raw.cancelled_at ?? raw.cancelledAt ?? null,
    cancelReason: raw.cancel_reason ?? raw.cancelReason ?? null,
    unreadMessages: toNumber(raw.unread_messages ?? raw.unreadMessages, 0),
    tipTotal,
    stops: mappedStops,
    currentStopId: raw.current_stop_id ?? raw.currentStopId ?? null,
    items: mapJobItems(raw.items),
  };
}

function withPersistedJobState(job: DriverJob): DriverJob {
  const isTerminal = job.status === 'delivered' || job.status === 'cancelled';
  if (isTerminal) {
    clearJobCache(job.id);
    return job;
  }
  const cached = readJobCache(job.id);
  const storeTripId = useLocationStore.getState().activeTripId;
  const resolvedTripId = job.tripId ?? cached?.tripId ?? storeTripId ?? null;
  const amount = job.payment.status !== 'collected' ? cached?.amountToCollect : undefined;
  const cashToCollect =
    job.payment.status !== 'collected' ? (cached?.cashToCollect ?? amount) : undefined;
  const totalFare = job.payment.status !== 'collected' ? cached?.totalFare : undefined;
  const walletPart = job.payment.status !== 'collected' ? cached?.walletPart : undefined;
  const paymentSplitMode =
    job.payment.status !== 'collected' ? cached?.paymentSplitMode : undefined;

  if (
    resolvedTripId === job.tripId &&
    amount === undefined &&
    totalFare === undefined &&
    walletPart === undefined &&
    paymentSplitMode === undefined
  ) {
    return job;
  }
  return {
    ...job,
    tripId: resolvedTripId,
    payment: {
      ...job.payment,
      ...(amount === undefined ? {} : { amount, hasFinalAmount: true }),
      ...(cashToCollect === undefined ? {} : { cashToCollect }),
      ...(totalFare === undefined ? {} : { totalFare }),
      ...(walletPart === undefined ? {} : { walletPart }),
      ...(paymentSplitMode === undefined ? {} : { paymentSplitMode }),
    },
  };
}

/** Overlays the active delivery/waypoint stop onto `job.drop` so maps and verification target it. */
function applyCurrentStopOverlay(job: DriverJob): DriverJob {
  if (!job.stops || job.stops.length === 0 || !job.currentStopId) return job;
  const currentStop = job.stops.find((s) => s.stopId === job.currentStopId);
  if (currentStop && (currentStop.stopType === 'DROP' || currentStop.stopType === 'WAYPOINT')) {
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
  return job;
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
  /** The delivery or waypoint stop the driver must serve next (null once all are done). */
  currentDrop: {
    stopId: string;
    stopType: 'DROP' | 'WAYPOINT';
    /** 1-based position among the post-pickup stops. */
    number: number;
    location: { latitude: number; longitude: number };
    isFinal: boolean;
  } | null;
  dropCount: number;
}

/** The driver's active trip and its next delivery/waypoint stop, straight from the backend. */
async function getActiveTripDetails(knownOrderId?: string): Promise<ActiveTrip | null> {
  const now = new Date().toISOString();
  try {
    let tripId: string | null =
      (knownOrderId ? getPersistedTripId(knownOrderId) : null) ??
      useLocationStore.getState().activeTripId ??
      null;

    if (!tripId) {
      try {
        const fix = useLocationStore.getState().current;
        if (fix) {
          const heading =
            fix.heading != null && Number.isFinite(fix.heading) && fix.heading >= 0
              ? fix.heading >= 360
                ? 0
                : fix.heading
              : undefined;
          const accuracy =
            fix.accuracyMeters != null &&
            Number.isFinite(fix.accuracyMeters) &&
            fix.accuracyMeters >= 0
              ? fix.accuracyMeters
              : undefined;
          const locRes = await request<any>({
            method: 'POST',
            url: '/tracking/location',
            data: {
              latitude: fix.latitude,
              longitude: fix.longitude,
              ...(heading !== undefined ? { heading } : {}),
              ...(fix.speedKmph != null && fix.speedKmph >= 0
                ? { speed_kph: Math.min(250, fix.speedKmph) }
                : {}),
              ...(accuracy !== undefined ? { accuracy_meters: accuracy } : {}),
              recorded_at: now,
            },
          });
          tripId = locRes?.trip_id ? String(locRes.trip_id) : null;
        }
      } catch {
        tripId = lastTripId;
      }
    }
    if (!tripId) tripId = lastTripId;
    if (!tripId) return null;
    lastTripId = tripId;

    const tripRes = await request<any>({ url: `/trips/${tripId}` });
    const orderId = String(tripRes?.order_id ?? knownOrderId ?? '');
    if (orderId) {
      rememberJobTripId(orderId, tripId);
    }
    if (ENDED_TRIP_STATUSES.has(String(tripRes?.status ?? '').toUpperCase())) return null;

    // Multi-stop: include BOTH WAYPOINT and DROP stops so waypoints are never skipped out of sequence.
    const deliveryStops: any[] = ((tripRes?.stops ?? []) as any[])
      .filter((stop) => {
        const stopType = String(stop.stop_type ?? '').toUpperCase();
        return stopType === 'DROP' || stopType === 'WAYPOINT';
      })
      .sort((a, b) => toNumber(a.sequence_number) - toNumber(b.sequence_number));

    const index = deliveryStops.findIndex((stop) => {
      const st = String(stop.status ?? '').toUpperCase();
      return st !== 'COMPLETED' && st !== 'FAILED';
    });
    const next = index >= 0 ? deliveryStops[index] : null;
    return {
      tripId,
      orderId,
      status: String(tripRes?.status || ''),
      dropCount: deliveryStops.length,
      currentDrop: next
        ? {
            stopId: String(next.order_stop_id),
            stopType: String(next.stop_type).toUpperCase() === 'WAYPOINT' ? 'WAYPOINT' : 'DROP',
            number: index + 1,
            location: { latitude: toNumber(next.latitude), longitude: toNumber(next.longitude) },
            isFinal: index === deliveryStops.length - 1,
          }
        : null,
    };
  } catch {}
  return null;
}

export const jobsApi = {
  /** Live offers for this driver, priority pinned first. */
  getOffers: async (signal?: AbortSignal): Promise<JobOffer[]> => {
    const res = await request<any[]>({ url: '/partner/offers', signal });
    return sortOffers(res.map(mapJobOffer));
  },

  /** `orderId` lets a lost response be recognised: the server may have assigned the trip anyway. */
  acceptOffer: async (offerId: string, orderId?: string): Promise<DriverJob> => {
    try {
      const accepted = await request<any>({
        method: 'POST',
        url: `/partner/offers/${offerId}/accept`,
      });
      const acceptedOrderId = String(accepted?.order_id ?? orderId ?? '');
      if (accepted?.trip_id && acceptedOrderId) {
        rememberJobTripId(acceptedOrderId, String(accepted.trip_id));
      }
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
    let job = withPersistedJobState(mapDriverJob(raw));

    // If tripId isn't cached yet (e.g. cold relaunch after clearing app data), resolve it once if GPS is ready.
    if (!job.tripId && useLocationStore.getState().current) {
      const discovered = await getActiveTripDetails(job.id);
      if (discovered?.tripId && (!discovered.orderId || discovered.orderId === job.id)) {
        job = { ...job, tripId: discovered.tripId };
      }
    }

    if (job.stops && job.stops.length > 0 && job.currentStopId) {
      return applyCurrentStopOverlay(job);
    }

    // Fallback for older responses lacking `stops`: query trip details directly.
    const trip = job.pickedUpAt ? await getActiveTripDetails(job.id) : null;
    const next = trip?.currentDrop;
    if (next && !next.isFinal && trip) {
      return {
        ...job,
        tripId: job.tripId ?? trip.tripId,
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

  /** Authoritative job view in any state (active, awaiting_payment, delivered, cancelled). */
  getJob: async (id: string, signal?: AbortSignal): Promise<DriverJob> => {
    const raw = await request<any>({ url: `/partner/jobs/${id}`, signal });
    const job = withPersistedJobState(mapDriverJob(raw));
    if (job.status !== 'delivered' && job.status !== 'cancelled') {
      return applyCurrentStopOverlay(job);
    }
    return job;
  },

  arriveAtPickup: async (id: string): Promise<DriverJob> => {
    const trip = await getActiveTripDetails(id);
    if (!trip?.tripId) throw new ApiError(TRIP_UNREACHABLE, 'unknown');
    if (trip.status === 'ASSIGNED') {
      await request<any>({ method: 'POST', url: `/trips/${trip.tripId}/en-route-pickup` });
    }
    // Not swallowed: the backend rejects an arrival away from the stop.
    if (trip.status !== 'ARRIVED_AT_PICKUP' && trip.status !== 'PICKUP_IN_PROGRESS') {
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

  verifyPickup: async (id: string, input: VerifyStopInput): Promise<DriverJob> => {
    const trip = await getActiveTripDetails(id);
    if (!trip?.tripId) throw new ApiError(TRIP_UNREACHABLE, 'unknown');
    if (trip.status === 'ARRIVED_AT_PICKUP') {
      await request<any>({ method: 'POST', url: `/trips/${trip.tripId}/pickup/start` });
    }
    // Not swallowed: a wrong code must fail here, never count as verified.
    if (!['PICKED_UP', 'IN_TRANSIT'].includes(trip.status)) {
      await request<any>({
        method: 'POST',
        url: `/trips/${trip.tripId}/pickup/verify`,
        data: {
          otp: input.otp,
          ...(input.photoUploadId ? { photo_upload_id: input.photoUploadId } : {}),
          ...devicePosition(),
        },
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

  arriveAtDrop: async (id: string): Promise<DriverJob> => {
    const trip = await getActiveTripDetails(id);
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
    const trip = await getActiveTripDetails(jobId);
    if (!trip || (trip.orderId && trip.orderId !== jobId) || !trip.currentDrop) {
      throw new ApiError(
        'Could not find the current delivery stop. Refresh and try again.',
        'unknown',
      );
    }
    const response = await request<{ resends_remaining: number }>({
      method: 'POST',
      url: `/trips/${trip.tripId}/stops/${trip.currentDrop.stopId}/delivery-otp/resend`,
    });
    return toNumber(response.resends_remaining, 0);
  },

  verifyDrop: async (id: string, input: VerifyStopInput): Promise<DriverJob> => {
    const before =
      (await jobsApi.getActiveJob().catch(() => null)) ??
      (await jobsApi.getJob(id).catch(() => null));
    const trip = await getActiveTripDetails(id);
    if (!trip?.tripId) throw new ApiError(TRIP_UNREACHABLE, 'unknown');
    const isWaypoint = trip.currentDrop?.stopType === 'WAYPOINT';
    const activeStop = before?.stops?.find(
      (s) => s.stopId === (trip.currentDrop?.stopId ?? before.currentStopId),
    );
    const recipientName =
      activeStop?.contact?.name?.trim() || before?.drop?.contact?.name?.trim() || 'Receiver';
    const body = {
      ...(input.otp ? { otp: input.otp } : {}),
      ...(input.photoUploadId ? { photo_upload_id: input.photoUploadId } : {}),
      recipient_name: recipientName,
      ...devicePosition(),
    };

    // PR #34 §16.2: EVERY final drop on a POST_DELIVERY (`timing === 'on-delivery'`) order —
    // including full-wallet bookings where `payment.mode === 'prepaid'` and `amount === 0` —
    // MUST call `verify-code` so the server captures the wallet hold and decides DELIVERED vs AWAITING_PAYMENT.
    const isPostDeliveryFinalDrop =
      !isWaypoint &&
      before?.payment.timing === 'on-delivery' &&
      before.payment.status === 'pending';
    const isMiddleStop = trip.currentDrop != null && !trip.currentDrop.isFinal;

    if ((isWaypoint || isMiddleStop) && trip.currentDrop) {
      await request<any>({
        method: 'POST',
        url: `/trips/${trip.tripId}/stops/${trip.currentDrop.stopId}/complete`,
        data: body,
      });
    } else if (isPostDeliveryFinalDrop && trip.currentDrop) {
      const verified = await request<any>({
        method: 'POST',
        url: `/trips/${trip.tripId}/stops/${trip.currentDrop.stopId}/verify-code`,
        data: body,
      });
      const verifiedStatus = String(verified?.status ?? '').toUpperCase();
      const verifiedTripId = verified?.id ? String(verified.id) : trip.tripId;
      const verifiedCashToCollect = toNullableNumber(
        verified?.cash_to_collect ?? verified?.amount_to_collect,
      );
      const verifiedTotalFare = toNullableNumber(verified?.total_fare ?? verified?.final_amount);
      const verifiedWalletPart = toNullableNumber(verified?.wallet_part);
      const verifiedSplitMode = normalizeSplitMode(verified?.payment_split_mode);

      if (verifiedStatus === 'DELIVERED' || verifiedCashToCollect === 0) {
        clearJobCache(id);
        const finished = await jobsApi.getJob(id).catch(() => null);
        if (finished) {
          return {
            ...finished,
            status: 'delivered',
            tripStatus: verifiedStatus || finished.tripStatus,
            payment: {
              ...finished.payment,
              status: 'collected',
              amount: 0,
              cashToCollect: 0,
              ...(verifiedTotalFare !== null ? { totalFare: verifiedTotalFare } : {}),
              ...(verifiedWalletPart !== null ? { walletPart: verifiedWalletPart } : {}),
              ...(verifiedSplitMode !== null ? { paymentSplitMode: verifiedSplitMode } : {}),
              hasFinalAmount: true,
            },
          };
        }
        return before
          ? {
              ...before,
              tripId: verifiedTripId,
              tripStatus: verifiedStatus || 'DELIVERED',
              status: 'delivered',
              deliveredAt: verified?.completed_at ?? new Date().toISOString(),
              payment: {
                ...before.payment,
                status: 'collected',
                amount: 0,
                cashToCollect: 0,
                ...(verifiedTotalFare !== null ? { totalFare: verifiedTotalFare } : {}),
                ...(verifiedWalletPart !== null ? { walletPart: verifiedWalletPart } : {}),
                ...(verifiedSplitMode !== null ? { paymentSplitMode: verifiedSplitMode } : {}),
                hasFinalAmount: true,
              },
            }
          : mapDriverJob({ id, status: 'delivered' });
      }

      const dueAmount = verifiedCashToCollect ?? before?.payment.amount ?? 0;
      writeJobCache(id, {
        tripId: verifiedTripId,
        amountToCollect: dueAmount,
        cashToCollect: dueAmount,
        ...(verifiedTotalFare !== null ? { totalFare: verifiedTotalFare } : {}),
        ...(verifiedWalletPart !== null ? { walletPart: verifiedWalletPart } : {}),
        ...(verifiedSplitMode !== null ? { paymentSplitMode: verifiedSplitMode } : {}),
      });

      const active = await jobsApi.getActiveJob().catch(() => null);
      if (active) {
        return {
          ...active,
          tripId: verifiedTripId,
          tripStatus: verifiedStatus || active.tripStatus,
          status: verifiedStatus === 'AWAITING_PAYMENT' ? 'awaiting_payment' : active.status,
          payment: {
            ...active.payment,
            mode: dueAmount > 0 ? 'cash' : active.payment.mode,
            amount: dueAmount,
            cashToCollect: dueAmount,
            ...(verifiedTotalFare !== null ? { totalFare: verifiedTotalFare } : {}),
            ...(verifiedWalletPart !== null ? { walletPart: verifiedWalletPart } : {}),
            ...(verifiedSplitMode !== null ? { paymentSplitMode: verifiedSplitMode } : {}),
            hasFinalAmount: true,
          },
        };
      }

      if (before) {
        return {
          ...before,
          tripId: verifiedTripId,
          tripStatus: verifiedStatus || 'AWAITING_PAYMENT',
          status: 'awaiting_payment',
          payment: {
            ...before.payment,
            mode: dueAmount > 0 ? 'cash' : before.payment.mode,
            status: 'pending',
            amount: dueAmount,
            cashToCollect: dueAmount,
            ...(verifiedTotalFare !== null ? { totalFare: verifiedTotalFare } : {}),
            ...(verifiedWalletPart !== null ? { walletPart: verifiedWalletPart } : {}),
            ...(verifiedSplitMode !== null ? { paymentSplitMode: verifiedSplitMode } : {}),
            hasFinalAmount: true,
          },
        };
      }
    } else {
      await request<any>({ method: 'POST', url: `/trips/${trip.tripId}/complete`, data: body });
    }

    const active = await jobsApi.getActiveJob();
    if (active) return active;

    clearJobCache(id);
    const finished = await jobsApi.getJob(id).catch(() => null);
    if (finished) return finished;

    return before
      ? { ...before, status: 'delivered', deliveredAt: new Date().toISOString() }
      : mapDriverJob({ id, status: 'delivered' });
  },

  /** Fetches structured cancel reasons (`GET /api/v1/trips/cancel-reasons`, §12.5). */
  getCancelReasons: async (signal?: AbortSignal): Promise<CancelReasonOption[]> => {
    const res = await request<any[]>({ url: '/trips/cancel-reasons', signal });
    return (Array.isArray(res) ? res : [])
      .map((item) => ({
        code: String(item?.code ?? '').trim(),
        label: String(item?.label ?? '').trim(),
        party: String(item?.party ?? 'OTHER').trim(),
      }))
      .filter((item) => item.code.length > 0 && item.label.length > 0);
  },

  cancel: async (
    id: string,
    input: string | { reasonCode?: string | null; reason?: string | null },
  ): Promise<DriverJob> => {
    const before = await jobsApi.getActiveJob();
    if (
      before?.pickedUpAt ||
      before?.status === 'pickup_complete' ||
      before?.status === 'arrived_at_drop' ||
      before?.status === 'awaiting_payment'
    ) {
      throw new Error('Trip cannot be cancelled after pickup. You must complete the delivery.');
    }
    const trip = await getActiveTripDetails(id);
    if (!trip?.tripId) throw new ApiError(TRIP_UNREACHABLE, 'unknown');
    const reasonCode =
      typeof input === 'string' ? undefined : input.reasonCode?.trim() || undefined;
    const reason = (typeof input === 'string' ? input : input.reason)?.trim() || undefined;
    await request<any>({
      method: 'POST',
      url: `/trips/${trip.tripId}/cancel`,
      data: {
        ...(reasonCode ? { reason_code: reasonCode } : {}),
        ...(reason ? { reason } : {}),
      },
    });
    clearJobCache(id);
    return before
      ? {
          ...before,
          status: 'cancelled',
          cancelledAt: new Date().toISOString(),
          cancelReason: reason ?? reasonCode ?? null,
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
    const next = await jobsApi.getActiveJob();
    if (!next && trip.orderId) clearJobCache(trip.orderId);
    return next;
  },

  /**
   * Payment QR from the backend. No local fallback: a QR made up in the app would send the
   * customer's money to an account Ryno has not confirmed it owns.
   */
  createPaymentQr: async (id: string): Promise<PaymentQr> => {
    const res = await request<any>({ method: 'POST', url: `/partner/jobs/${id}/payment/qr` });
    return {
      paymentId: res.payment_id ? String(res.payment_id) : null,
      upiUri: String(res.upi_uri),
      payeeVpa: String(res.payee_vpa),
      payeeName: String(res.payee_name),
      amount: toNumber(res.amount),
      reference: String(res.reference),
      expiresAt: toDeviceTime(res.expires_at),
    };
  },

  /** Records cash received for a stop whose code is already verified. */
  collectCash: async (job: DriverJob): Promise<DriverJob> => {
    const tripId =
      job.tripId ??
      getPersistedTripId(job.id) ??
      (await getActiveTripDetails(job.id))?.tripId ??
      lastTripId;
    if (!tripId) throw new ApiError(TRIP_UNREACHABLE, 'unknown');
    await request<any>({
      method: 'POST',
      url: '/payments/cash-collections',
      data: { trip_id: tripId },
    });
    clearJobCache(job.id);
    return {
      ...job,
      status: job.payment.timing === 'on-delivery' ? 'delivered' : job.status,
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
};
