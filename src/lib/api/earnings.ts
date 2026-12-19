import { getUser } from '@/lib/auth/utils';
import { storage } from '@/lib/storage';

import { ApiError } from './api-error';
import { request } from './client';
import type {
  CommissionType,
  DriverWallet,
  EarningsPeriod,
  EarningsSummary,
  PayoutLimits,
  RateCard,
  RateCardCommissionSlab,
  RateCardVehicleRate,
  TripOutcome,
  TripSummary,
  WalletSource,
} from './models';

/** Pages read per tab and period; the rest is not shown (about 300 trips). */
const MAX_OUTCOME_PAGES = 3;

export type OrderWalletEntry = { id: string; kind: string; amount: number; createdAt: string };
export type OrderWallet = {
  ownerType: 'DRIVER' | 'FLEET';
  netAmount: number;
  complete: boolean;
  entries: OrderWalletEntry[];
};

export interface RateCardDistanceSlab {
  fromKm: number;
  toKm: number | null;
  perKm: number;
}

export interface RateCardNightWindow {
  start: string;
  end: string;
  percent: number;
}

export interface RateCardCommissionBase {
  included: string[];
  excluded: string[];
  neverDriver: string[];
}

export interface RateCardDetailItem extends RateCardVehicleRate {
  distanceSlabs: RateCardDistanceSlab[];
  extraStopFee: number | null;
  night: RateCardNightWindow | null;
  /** Priority surcharge percentage (e.g. 15 = +15%), when configured on the rate card. */
  priorityPercent: number | null;
  cancellationCompPerKm: number | null;
  commissionFreeComponents: string[];
  commissionBase: RateCardCommissionBase | null;
  cardVersion: number | null;
  effectiveFrom: string | null;
}

export type TripOutcomeCancelledBy = 'DRIVER' | 'CUSTOMER' | 'ADMIN' | 'SYSTEM';

export interface TripOutcomeDetail extends TripOutcome {
  orderId: string | null;
  cancelledBy: TripOutcomeCancelledBy | null;
  distanceKm: number | null;
  netAmount: number | null;
}

export interface DriverRateCard extends RateCard {
  rates: RateCardDetailItem[];
}

function toOptionalNumber(value: unknown): number | null {
  if (value == null || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

/**
 * True when a failed payout request definitely did NOT create a payout on the server,
 * so the stored idempotency key must be cleared immediately to avoid permanently locking
 * the partner out of future withdrawals.
 */
export function shouldClearPendingPayoutKey(error: unknown): boolean {
  if (!(error instanceof ApiError) || error.status === null) return false;
  if (error.status < 400 || error.status >= 500) return false;
  // 408 Request Timeout has an uncertain server outcome — keep the key so retry is idempotent.
  if (error.status === 408) return false;
  // Preserve the key on 409 only when an identical payout is actively in flight.
  if (error.status === 409 && error.code === 'PAYOUT_IN_PROGRESS') return false;
  // All other 4xx business rejections (409 INSUFFICIENT_BALANCE, BANK_NOT_VERIFIED,
  // PAYOUT_LIMIT_REACHED, 422 BELOW_MINIMUM_WITHDRAWAL / BELOW_MINIMUM_PAYOUT /
  // IDEMPOTENCY_KEY_REUSED, 429, etc.) mean no payout was created — release the lock.
  return true;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Formats "YYYY-MM-DD" → "11 Dec" cleanly without timezone shift. */
function formatIsoDayLabel(isoDay: string): string {
  const parts = isoDay.split('-');
  if (parts.length !== 3) return isoDay.slice(5);
  const monthIdx = Number(parts[1]) - 1;
  const dayNum = Number(parts[2]);
  if (!Number.isFinite(dayNum) || monthIdx < 0 || monthIdx > 11) return isoDay.slice(5);
  return `${dayNum} ${MONTHS[monthIdx]}`;
}

/** Converts an ISO timestamp to local YYYY-MM-DD for matching summary date ranges. */
function toLocalIsoDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Completed trips, newest first: up to two pages of 100, as many as the earnings list holds. */
async function completedTrips(signal?: AbortSignal): Promise<any[]> {
  const items: any[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < 2; page++) {
    const res: any = await request<any>({
      url: '/partner/trips',
      params: { status: 'COMPLETED', limit: 100, ...(cursor ? { cursor } : {}) },
      signal,
    });
    items.push(...(res.items ?? []));
    cursor = res.next_cursor ?? null;
    if (!cursor) break;
  }
  return items;
}

export const earningsApi = {
  getSummary: async (period: EarningsPeriod, signal?: AbortSignal): Promise<EarningsSummary> => {
    const res = await request<any>({
      url: '/partner/earnings',
      params: { period, limit: 200 },
      signal,
    });
    const summary = res.summary;
    const fromDate = String(summary.from_date ?? '');
    const toDate = String(summary.to_date ?? '');
    // `summary.total_net_earnings` is the sum of per-trip net_amount; wallet incentives and
    // referral credits are returned separately and are NOT included inside total_net_earnings.
    const tripEarnings = Math.max(0, Number(summary.total_net_earnings) || 0);
    const incentives = Math.max(0, Number(summary.incentives) || 0);
    const referralEarnings = Math.max(0, Number(summary.referral_earnings) || 0);
    const totalEarnings = tripEarnings + incentives + referralEarnings;

    // `res.items` is unfiltered by period on the backend; clip to summary.from_date..to_date
    // when computing fallback tip/priority totals.
    const periodItems = ((res.items ?? []) as any[]).filter((item) => {
      if (!fromDate || !toDate || !item.calculated_at) return true;
      const day = toLocalIsoDay(String(item.calculated_at));
      return day >= fromDate && day <= toDate;
    });
    const sumItems = (field: 'priority_earning' | 'tip_earning') =>
      periodItems.reduce((total, item) => total + (Number(item[field]) || 0), 0);

    return {
      period,
      from: fromDate,
      to: toDate,
      trips: Number(summary.trips_count) || 0,
      totalEarnings,
      tripEarnings,
      incentives,
      referralEarnings,
      cashCollected: Math.max(0, Number(summary.cash_collected) || 0),
      paidToFleet: Math.max(0, Number(summary.paid_to_fleet ?? 0) || 0),
      priorityEarnings:
        Number(summary.priority_earning ?? summary.total_priority_earning ?? 0) ||
        sumItems('priority_earning'),
      tipEarnings:
        Number(summary.tip_earning ?? summary.total_tip_earning ?? 0) || sumItems('tip_earning'),
      onlineMinutes: summary.online_minutes ?? null,
      buckets: (summary.daily ?? []).map((day: { date: string; amount: string | number }) => ({
        label: formatIsoDayLabel(String(day.date)),
        amount: Math.max(0, Number(day.amount) || 0),
      })),
    };
  },

  getRateCard: async (signal?: AbortSignal): Promise<DriverRateCard> => {
    const res = await request<any>({ url: '/partner/rate-card', signal });
    const rawItems: any[] = Array.isArray(res?.items) ? res.items : [];
    const rates: RateCardDetailItem[] = rawItems.map((item) => {
      const distanceSlabs: RateCardDistanceSlab[] = Array.isArray(item.distance_slabs)
        ? item.distance_slabs.map((slab: any) => ({
            fromKm: Number(slab.from_km) || 0,
            toKm: slab.to_km != null ? Number(slab.to_km) : null,
            perKm: Number(slab.per_km) || 0,
          }))
        : [];
      const night: RateCardNightWindow | null = item.night
        ? {
            start: String(item.night.start ?? ''),
            end: String(item.night.end ?? ''),
            percent: Number(item.night.percent) || 0,
          }
        : null;
      const priorityPercent = toOptionalNumber(item.priority_percent);
      const commissionBase: RateCardCommissionBase | null = item.commission_base
        ? {
            included: Array.isArray(item.commission_base.included)
              ? item.commission_base.included.map(String)
              : [],
            excluded: Array.isArray(item.commission_base.excluded)
              ? item.commission_base.excluded.map(String)
              : [],
            neverDriver: Array.isArray(item.commission_base.never_driver)
              ? item.commission_base.never_driver.map(String)
              : [],
          }
        : null;
      const commissionSlabs: RateCardCommissionSlab[] = Array.isArray(item.commission_slabs)
        ? item.commission_slabs.map((slab: any) => ({
            fromAmount: Number(slab.from_amount) || 0,
            toAmount: slab.to_amount != null ? Number(slab.to_amount) : null,
            percent: Number(slab.percent) || 0,
          }))
        : [];
      const rawCommissionType = String(item.commission_type ?? '').toUpperCase();
      const commissionType: CommissionType | null =
        rawCommissionType === 'PERCENT' ||
        rawCommissionType === 'FIXED' ||
        rawCommissionType === 'PERCENT_PLUS_FIXED' ||
        rawCommissionType === 'PERCENT_MIN_MAX' ||
        rawCommissionType === 'SLABS'
          ? rawCommissionType
          : null;
      const commissionFormulaText =
        typeof item.commission_formula_text === 'string' && item.commission_formula_text.trim()
          ? item.commission_formula_text.trim()
          : null;
      return {
        vehicleTypeCode: String(item.vehicle_type_code ?? ''),
        vehicleTypeName: String(item.vehicle_type ?? item.vehicle_type_code ?? ''),
        baseFare: Number(item.base_fare ?? 0) || 0,
        baseDistanceKm: Number(item.km_included_in_base ?? 0) || 0,
        perKmRate: distanceSlabs[0]?.perKm ?? 0,
        perMinuteRate: toOptionalNumber(item.per_minute),
        minimumFare: Number(item.minimum_fare ?? 0) || 0,
        freeWaitingMinutes: Number(item.waiting?.free_minutes ?? 0) || 0,
        waitingRatePerMinute: Number(item.waiting?.per_minute ?? 0) || 0,
        commissionPercent: toOptionalNumber(item.commission_percent),
        commissionType,
        commissionFixedAmount: toOptionalNumber(item.commission_fixed_amount),
        commissionMinAmount: toOptionalNumber(item.commission_min_amount),
        commissionMaxAmount: toOptionalNumber(item.commission_max_amount),
        commissionSlabs,
        commissionFormulaText,
        nightMultiplier: night ? night.percent : null,
        priorityFee: priorityPercent,
        gstPercent: toOptionalNumber(item.gst_percent),
        handlingFee: toOptionalNumber(item.handling_fee),
        distanceSlabs,
        extraStopFee: toOptionalNumber(item.extra_stop_fee),
        night,
        priorityPercent,
        cancellationCompPerKm: toOptionalNumber(item.cancellation?.driver_compensation_per_km),
        commissionFreeComponents: Array.isArray(item.commission_free_components)
          ? item.commission_free_components.map(String)
          : [],
        commissionBase,
        cardVersion: toOptionalNumber(item.card_version),
        effectiveFrom: item.effective_from ? String(item.effective_from) : null,
      };
    });
    return {
      marketCode: res?.market_code ?? null,
      cityName: res?.city_name ?? null,
      currency: rawItems[0]?.currency ?? 'INR',
      rates,
    };
  },

  getWallet: async (source: WalletSource, signal?: AbortSignal): Promise<DriverWallet> => {
    const base = source === 'fleet' ? '/fleet/wallet' : '/wallet';
    const [res, txs] = await Promise.all([
      request<any>({ url: base, signal }),
      request<any[]>({ url: `${base}/transactions`, signal }),
    ]);
    const balance = Number(res.balance) || 0;
    const amountDue =
      res.amount_due != null && Number.isFinite(Number(res.amount_due))
        ? Math.max(0, Number(res.amount_due))
        : Math.max(0, -balance);
    return {
      balance,
      amountDue,
      ...(res.on_hold != null ? { onHold: Number(res.on_hold) || 0 } : {}),
      ...(res.available_balance != null
        ? { availableBalance: Number(res.available_balance) || 0 }
        : {}),
      ...(res.minimum_balance != null ? { minimumBalance: Number(res.minimum_balance) } : {}),
      transactions: (txs ?? []).map((t: any) => ({
        id: t.id,
        kind: t.kind,
        title: t.title,
        amount: Number(t.amount),
        balanceAfter: t.balance_after != null ? Number(t.balance_after) : null,
        createdAt: t.created_at,
        // The backend's own transaction title already names the order; never invent a number from the id.
        orderNumber: null,
        orderId: t.order_id ?? null,
      })),
    };
  },

  getPayouts: (source: WalletSource, signal?: AbortSignal) =>
    request<
      {
        id: string;
        payout_reference: string;
        net_amount: string;
        status: string;
        paid_at: string | null;
        period_end: string;
      }[]
    >({ url: source === 'fleet' ? '/fleet/payouts' : '/partner/payouts', signal }),

  /** Admin-set transfer rules; each field is null when there is no such limit. */
  getPayoutLimits: async (signal?: AbortSignal): Promise<PayoutLimits> => {
    const res = await request<{
      transfers_left: number | null;
      transfers_per_week: number | null;
      renews_at: string | null;
      minimum_amount: string | null;
    }>({ url: '/partner/payouts/limits', signal });
    return {
      transfersLeft: res.transfers_left,
      transfersPerWeek: res.transfers_per_week,
      renewsAt: res.renews_at,
      minimumAmount: res.minimum_amount != null ? Number(res.minimum_amount) : null,
    };
  },

  /** Both go to the partner's own verified bank account; the fleet one draws on the fleet wallet. */
  requestPayout: async (amount: number, source: WalletSource = 'driver'): Promise<void> => {
    const user = getUser();
    if (!user) throw new ApiError('Please sign in again before withdrawing.', 'unknown');
    const storageKey =
      source === 'fleet' ? `pending_fleet_payout:${user.id}` : `pending_payout:${user.id}`;
    const saved = storage.getString(storageKey);
    const pending = saved ? (JSON.parse(saved) as { amount: number; key: string }) : null;
    if (pending && pending.amount !== amount) {
      throw new ApiError(
        'A previous withdrawal has an unknown status. Contact support before trying again.',
        'unknown',
      );
    }
    const key =
      pending?.key ??
      `payout-${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
    if (!pending) storage.set(storageKey, JSON.stringify({ amount, key }));
    try {
      await request<any>({
        method: 'POST',
        url: source === 'fleet' ? '/fleet/payouts' : '/partner/payouts',
        data: { amount },
        headers: { 'Idempotency-Key': key },
      });
      storage.remove(storageKey);
    } catch (error) {
      if (shouldClearPendingPayoutKey(error)) {
        storage.remove(storageKey);
      }
      throw error;
    }
  },

  getTrips: async (signal?: AbortSignal): Promise<TripSummary[]> => {
    // Earnings carry the money; GET /partner/trips carries the order number, route and distance.
    // Both are newest first, so the trips list's first pages cover the earnings shown.
    const [res, trips] = await Promise.all([
      request<any>({ url: '/partner/earnings', params: { limit: 200 }, signal }),
      completedTrips(signal),
    ]);
    const items: any[] = res.items ?? [];
    const byTrip = new Map(trips.map((trip) => [String(trip.trip_id), trip]));
    return items.map((item) => {
      const trip = byTrip.get(String(item.trip_id));
      const distance = trip?.distance_km == null ? NaN : Number(trip.distance_km);
      return {
        id: item.trip_id,
        orderId: String(item.order_id),
        number: String(item.trip_id).slice(0, 6).toUpperCase(),
        status: item.status,
        driverEarning: Number(item.net_amount),
        grossEarning: Number(item.gross_amount),
        commissionRate: Number(item.commission_rate),
        commission: Number(item.commission_deduction),
        priorityEarning: Number(item.priority_earning ?? 0) || 0,
        tipEarning: Number(item.tip_earning ?? 0) || 0,
        endedAt: item.calculated_at,
        paidTo: item.paid_to,
        fleetName: item.fleet_name,
        orderNumber: trip?.order_number ?? null,
        pickupLabel: trip?.pickup_label || null,
        dropLabel: trip?.drop_label || null,
        distanceKm: Number.isFinite(distance) ? distance : null,
      };
    });
  },

  /**
   * Cancelled trips (with failed deliveries) or missed requests, newest first. `from` and `to` are
   * days (YYYY-MM-DD, inclusive) in the driver's market timezone.
   */
  getTripOutcomes: async (
    kind: TripOutcome['kind'],
    from: string,
    to: string,
    signal?: AbortSignal,
  ): Promise<TripOutcomeDetail[]> => {
    const items: any[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < MAX_OUTCOME_PAGES; page++) {
      const res: any = await request<any>({
        url: '/partner/trips',
        params: { status: kind.toUpperCase(), from, to, limit: 100, ...(cursor ? { cursor } : {}) },
        signal,
      });
      items.push(...(res.items ?? []));
      cursor = res.next_cursor ?? null;
      if (!cursor) break;
    }
    return items.map((item) => ({
      id: String(item.trip_id ?? item.offer_id ?? `${item.order_id}-${item.ended_at}`),
      orderId: item.order_id ? String(item.order_id) : null,
      orderNumber: String(item.order_number),
      kind,
      result: item.result ?? null,
      offerOutcome:
        item.offer_outcome === 'REJECTED' || item.offer_outcome === 'EXPIRED'
          ? item.offer_outcome
          : null,
      cancelledBy: (item.cancelled_by ?? null) as TripOutcomeCancelledBy | null,
      reason: item.cancel_reason ?? null,
      endedAt: item.ended_at,
      pickupLabel: item.pickup_label,
      dropLabel: item.drop_label,
      distanceKm: toOptionalNumber(item.distance_km),
      netAmount: toOptionalNumber(item.net_amount),
    }));
  },
};
