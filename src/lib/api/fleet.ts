import { getUser } from '@/lib/auth/utils';
import { storage } from '@/lib/storage';

import { ApiError } from './api-error';
import { request } from './client';
import { shouldClearPendingPayoutKey, type OrderWallet } from './earnings';
import type { FleetSetupStatus, FuelType } from './models';
import {
  isConfirmedElectric,
  submitDocument,
  type DocumentInput,
  type VehicleDetailsPatch,
} from './onboarding';

export interface CompanyCreateRequest {
  company_name: string;
  owner_name: string;
  phone: string;
  email: string;
  company_type: string;
  registered_address: string;
  /** Optional: a small fleet may not be GST registered. Send null on PATCH to clear. */
  gstin?: string | null;
}

/** Any subset of the company fields, for editing one thing at a time. */
export type CompanyUpdateRequest = Partial<CompanyCreateRequest>;

export interface CompanyResponse {
  id: string | null;
  company_name: string | null;
  owner_name: string | null;
  phone: string | null;
  email: string | null;
  company_type: string | null;
  registered_address: string | null;
  gstin: string | null;
  is_registered: boolean;
}

export interface AssignDriverRequest {
  is_owner_self?: boolean;
  driver_id?: string;
  name?: string;
  phone?: string;
  dob?: string; // YYYY-MM-DD
  dl_number?: string;
}

export interface RcLookupProblem {
  code: string;
  message: string;
  date?: string | null;
}

export interface FleetRcLookupResponse {
  lookup_id: string;
  reused: boolean;
  registration_number: string;
  owner_name: string | null;
  make: string | null;
  model: string | null;
  fuel_type: FuelType | null;
  fuel_raw: string | null;
  emission_norms: string | null;
  vehicle_class: string | null;
  vehicle_category: string | null;
  is_commercial: boolean | null;
  registration_date: string | null;
  rc_status: string | null;
  rc_expiry_date: string | null;
  insurance: {
    company: string | null;
    policy_number_masked: string | null;
    valid_till: string | null;
  };
  puc: {
    number_masked: string | null;
    valid_till: string | null;
  };
  permit: {
    type: string | null;
    number_masked: string | null;
    valid_till: string | null;
    national_valid_till: string | null;
  };
  decision: 'OK' | 'MANUAL_REVIEW' | 'REFUSED';
  problems: RcLookupProblem[];
  usable_until: string;
}

export interface FleetVehicleCreateRequest {
  registration_number: string;
  vehicle_type_code: string;
  /** Verified Easebuzz RC lookup ID (POST /fleet/vehicles/rc-lookup). */
  rc_lookup_id?: string | null;
  /** Kept optional for backwards compatibility; backend reads vehicle specs from rc_lookup_id. */
  make?: string;
  model?: string;
  fuel_type?: FuelType;
  capacity_kg?: number;
  assign_driver?: AssignDriverRequest;
}

export interface FleetSetupStatusDetail extends FleetSetupStatus {
  selfie: string;
  pan: string;
  aadhaar: string;
  bank: string;
  vehicleCount: number;
  canAddVehicle: boolean;
  canOperate: boolean;
}

export interface FleetVehicleDriver {
  id: string;
  name: string;
  phone: string;
  rating: number | null;
  is_owner_self: boolean;
  assignment_status: string;
  /** "INVITED" until an invited driver first signs in. */
  status?: string | null;
  /** Set while the driver is only invited: the id DELETE /fleet/drivers takes to cancel it. */
  invite_id?: string | null;
}

export interface DocumentState {
  verified: boolean;
  label: string;
  is_expiring_soon: boolean;
}

export interface FleetVehicleDocuments {
  rc: DocumentState;
  insurance: DocumentState;
  pollution: DocumentState;
}

export interface FleetVehicleResponse {
  id: string;
  registration_number: string;
  vehicle_type_code: string;
  vehicle_type_name: string;
  make: string | null;
  model: string | null;
  capacity_kg: number;
  fuel_type: string | null;
  color?: string | null;
  /** make / model / fuel_type not known yet; information only, never blocks approval. */
  missing_details?: string[];
  /** Driver-typed make / model / fuel_type not yet confirmed via RC lookup or admin (§12.5). */
  unconfirmed_details?: string[];
  status: string;
  driver: FleetVehicleDriver | null;
  documents: FleetVehicleDocuments;
}

export interface UnassignResponse {
  vehicle_id: string;
  status: 'UNASSIGNED';
}

export interface FleetEarnings {
  currency: string;
  timezone: string;
  total_revenue: number | string;
  this_week: number | string;
  today: number | string;
  balance: number | string;
}

export interface FleetStatsResponse {
  total_vehicles: number;
  active_on_road: number;
  unassigned_vehicles: number;
  earnings: FleetEarnings;
  expiring_documents_count: number;
}

export interface LinkRequestCreate {
  owner_phone: string;
  note?: string;
}

export interface LinkRequestCreated {
  request_id: string;
  status: string;
  owner_phone_masked: string;
}

export interface LinkRequestDriver {
  id: string;
  name: string;
  phone: string;
}

export interface LinkRequestResponse {
  request_id: string;
  status: string;
  note: string | null;
  created_at: string;
  decided_at: string | null;
  driver: LinkRequestDriver;
}

/** One row of GET /fleet/drivers: members, pending invites, and the owner while they drive. */
export interface FleetMemberResponse {
  /** The driver's id, or the invite's while `invite_id` is set. Both work with removeDriver. */
  id: string;
  name: string;
  phone: string;
  assignment_status: 'ACTIVE' | 'PENDING' | 'UNASSIGNED';
  vehicle: { id: string; registration_number: string } | null;
  last_active_at: string | null;
  is_owner_self: boolean;
  status?: 'INVITED' | 'ONBOARDING' | 'PENDING_APPROVAL' | 'ACTIVE' | 'UNASSIGNED';
  invite_id?: string | null;
}

export interface FleetWalletResponse {
  owner_type: string;
  balance: number | string;
  currency: string;
  minimum_balance: number | string;
  amount_due?: number | string;
}

export interface FleetWalletTransactionResponse {
  id: string;
  kind: string;
  title: string;
  amount: number | string;
  balance_after: number | string;
  order_id: string | null;
  created_at: string;
}

export interface FleetVehicleDocumentResponse {
  id: string;
  vehicle_id: string;
  document_type: string;
  identifier_masked: string | null;
  name_on_document: string | null;
  has_front: boolean;
  has_back: boolean;
  front_url: string | null;
  back_url: string | null;
  urls_expire_at: string | null;
  issue_date: string | null;
  expiry_date: string | null;
  verification_status: string;
  verification_source: string | null;
  rejection_reason: string | null;
}

export interface FleetPayoutResponse {
  id: string;
  payout_reference: string;
  driver_id: string;
  cadence: string;
  period_start: string;
  period_end: string;
  net_amount: number | string;
  currency: string;
  status: string;
  paid_at: string | null;
  wallet: string;
}

export const fleetApi = {
  /** Creates one of the vehicle's documents, uploads its photo and sends it for verification. */
  submitVehicleDocument: (vehicleId: string, input: DocumentInput) =>
    submitDocument(`/fleet/vehicles/${vehicleId}/documents`, input),

  /** Every current paper of a fleet vehicle (RC, insurance, PUC, fitness, permits) with signed URLs and review metadata. */
  listVehicleDocuments: async (
    vehicleId: string,
    signal?: AbortSignal,
  ): Promise<FleetVehicleDocumentResponse[]> => {
    const list = await request<any[]>({
      url: `/fleet/vehicles/${vehicleId}/documents`,
      signal,
    });
    return (list ?? []).map((d) => ({
      id: String(d.id ?? ''),
      vehicle_id: String(d.vehicle_id ?? vehicleId),
      document_type: String(d.document_type ?? ''),
      identifier_masked: d.identifier_masked ?? null,
      name_on_document: d.name_on_document ?? null,
      has_front: Boolean(d.has_front),
      has_back: Boolean(d.has_back),
      front_url: d.front_url ?? null,
      back_url: d.back_url ?? null,
      urls_expire_at: d.urls_expire_at ?? null,
      issue_date: d.issue_date ?? null,
      expiry_date: d.expiry_date ?? null,
      verification_status: String(d.verification_status ?? 'PENDING'),
      verification_source: d.verification_source ?? null,
      rejection_reason: d.rejection_reason ?? null,
    }));
  },

  getCompany: (signal?: AbortSignal) =>
    request<CompanyResponse>({
      url: '/fleet/company',
      signal,
    }),

  registerCompany: (body: CompanyCreateRequest) =>
    request<CompanyResponse>({
      url: '/fleet/company',
      method: 'POST',
      data: body,
    }),

  /** PATCH /fleet/company: change only the fields sent. Send `gstin: null` to clear GSTIN. */
  updateCompany: (body: CompanyUpdateRequest) =>
    request<CompanyResponse>({
      url: '/fleet/company',
      method: 'PATCH',
      data: body,
    }),

  /** GET /fleet/setup-status: authoritative fleet owner checklist in one call. */
  getSetupStatus: async (signal?: AbortSignal): Promise<FleetSetupStatusDetail> => {
    const res = await request<{
      company_registered: boolean;
      selfie: string;
      pan: string;
      aadhaar: string;
      bank: string;
      vehicle_count: number;
      approved_vehicle_count?: number;
      can_add_vehicle: boolean;
      can_operate: boolean;
      blocking_reasons: string[];
    }>({
      url: '/fleet/setup-status',
      signal,
    });
    const vehicleCount = Number(res.vehicle_count) || 0;
    const blockingReasons = Array.isArray(res.blocking_reasons) ? res.blocking_reasons : [];

    // GET /fleet/setup-status counts any non-INACTIVE vehicle in `vehicle_count` (including
    // PENDING_VERIFICATION), so absence of NO_VEHICLE does NOT mean a vehicle is approved.
    let hasApprovedVehicle = false;
    let hasDriver = false;
    if (typeof res.approved_vehicle_count === 'number') {
      hasApprovedVehicle = res.approved_vehicle_count > 0;
    } else if (
      vehicleCount > 0 &&
      res.company_registered &&
      !blockingReasons.includes('NO_VEHICLE') &&
      !blockingReasons.includes('VEHICLE_NOT_ACTIVE')
    ) {
      const vehicles = await fleetApi.listVehicles(signal).catch(() => null);
      if (Array.isArray(vehicles)) {
        hasApprovedVehicle = vehicles.some((v) => {
          if (v.status === 'ACTIVE') return true;
          if (v.status !== 'UNASSIGNED') return false;
          const rcOk = v.documents?.rc?.verified === true;
          const insOk = v.documents?.insurance?.verified === true;
          const pucOk =
            isConfirmedElectric(v.fuel_type, v.unconfirmed_details) ||
            v.documents?.pollution?.verified === true;
          return rcOk && insOk && pucOk;
        });
        hasDriver = vehicles.some((v) => v.driver != null);
      }
    }

    return {
      companyComplete: Boolean(res.company_registered),
      hasVehicle: vehicleCount > 0,
      hasApprovedVehicle,
      hasDriver,
      bankComplete: Boolean(res.bank) && res.bank !== 'NOT_ADDED',
      bankVerified: res.bank === 'VERIFIED',
      ready: Boolean(res.can_operate),
      missingSteps: blockingReasons,
      selfie: res.selfie ?? 'NOT_UPLOADED',
      pan: res.pan ?? 'NOT_UPLOADED',
      aadhaar: res.aadhaar ?? 'NOT_UPLOADED',
      bank: res.bank ?? 'NOT_ADDED',
      vehicleCount,
      canAddVehicle: Boolean(res.can_add_vehicle),
      canOperate: Boolean(res.can_operate),
    };
  },

  getStats: (signal?: AbortSignal) =>
    request<FleetStatsResponse>({
      url: '/fleet/stats',
      signal,
    }),

  listVehicles: (signal?: AbortSignal) =>
    request<FleetVehicleResponse[]>({
      url: '/fleet/vehicles',
      signal,
    }),

  /** POST /fleet/vehicles/rc-lookup: Easebuzz RC record lookup before adding a fleet vehicle. */
  rcLookup: (registrationNumber: string, consent: boolean) =>
    request<FleetRcLookupResponse>({
      url: '/fleet/vehicles/rc-lookup',
      method: 'POST',
      data: {
        registration_number: registrationNumber,
        consent,
      },
    }),

  addVehicle: (body: FleetVehicleCreateRequest) =>
    request<FleetVehicleResponse>({
      url: '/fleet/vehicles',
      method: 'POST',
      data: body,
    }),

  /** Updates fleet-owner editable vehicle details (`PATCH /fleet/vehicles/{id}`, §12.5). */
  updateVehicle: (vehicleId: string, patch: VehicleDetailsPatch) =>
    request<FleetVehicleResponse>({
      url: `/fleet/vehicles/${vehicleId}`,
      method: 'PATCH',
      data: patch,
    }),

  listDrivers: (signal?: AbortSignal) =>
    request<FleetMemberResponse[]>({
      url: '/fleet/drivers',
      signal,
    }),

  assignDriver: (vehicleId: string, body: AssignDriverRequest) =>
    request<FleetVehicleResponse>({
      url: `/fleet/vehicles/${vehicleId}/drivers`,
      method: 'POST',
      data: body,
    }),

  unassignDriver: (vehicleId: string) =>
    request<UnassignResponse>({
      url: `/fleet/vehicles/${vehicleId}/drivers`,
      method: 'DELETE',
    }),

  /**
   * Takes a driver out of the fleet and off its vehicles. Given an invite id, cancels the invite.
   * Unassigning does not do that: a pending invite stays on the vehicle.
   */
  removeDriver: (driverId: string) =>
    request<void>({ url: `/fleet/drivers/${driverId}`, method: 'DELETE' }),

  removeVehicle: (vehicleId: string) =>
    request<void>({
      url: `/fleet/vehicles/${vehicleId}`,
      method: 'DELETE',
    }),

  requestLink: (body: LinkRequestCreate) =>
    request<LinkRequestCreated>({
      url: '/fleet/link-requests',
      method: 'POST',
      data: body,
    }),

  listPendingLinkRequests: (signal?: AbortSignal) =>
    request<LinkRequestResponse[]>({
      url: '/fleet/link-requests',
      signal,
    }),

  approveLinkRequest: (requestId: string) =>
    request<LinkRequestResponse>({
      url: `/fleet/link-requests/${requestId}/approve`,
      method: 'POST',
    }),

  rejectLinkRequest: (requestId: string) =>
    request<LinkRequestResponse>({
      url: `/fleet/link-requests/${requestId}/reject`,
      method: 'POST',
    }),

  getWallet: (signal?: AbortSignal) =>
    request<FleetWalletResponse>({
      url: '/fleet/wallet',
      signal,
    }),

  getWalletTransactions: (limit = 50, signal?: AbortSignal) =>
    request<FleetWalletTransactionResponse[]>({
      url: '/fleet/wallet/transactions',
      params: { limit },
      signal,
    }),

  /** GET /fleet/wallet/orders/{orderId}: exact fleet wallet postings for one order. */
  getOrderWalletBreakdown: async (orderId: string, signal?: AbortSignal): Promise<OrderWallet> => {
    const res = await request<any>({
      url: `/fleet/wallet/orders/${orderId}`,
      signal,
    });
    return {
      ownerType: res.wallet_owner_type ?? 'FLEET',
      netAmount: Number(res.net_amount) || 0,
      complete: Boolean(res.complete),
      entries: ((res.entries ?? []) as any[]).map((entry, index) => ({
        id: `${entry.kind}-${index}`,
        kind: String(entry.kind),
        amount: Number(entry.amount) || 0,
        createdAt: String(entry.created_at),
      })),
    };
  },

  listPayouts: (signal?: AbortSignal) =>
    request<FleetPayoutResponse[]>({
      url: '/fleet/payouts',
      signal,
    }),

  withdraw: async (amount: number, idempotencyKey?: string): Promise<FleetPayoutResponse> => {
    const user = getUser();
    const storageKey = user ? `pending_fleet_payout:${user.id}` : null;
    const saved = storageKey ? storage.getString(storageKey) : null;
    const pending = saved ? (JSON.parse(saved) as { amount: number; key: string }) : null;
    if (!idempotencyKey && pending && pending.amount !== amount) {
      throw new ApiError(
        'A previous withdrawal has an unknown status. Contact support before trying again.',
        'unknown',
      );
    }
    const key =
      idempotencyKey ??
      pending?.key ??
      `fleet-payout-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    if (!idempotencyKey && storageKey && !pending) {
      storage.set(storageKey, JSON.stringify({ amount, key }));
    }
    try {
      const res = await request<FleetPayoutResponse>({
        url: '/fleet/payouts',
        method: 'POST',
        data: { amount },
        headers: { 'Idempotency-Key': key },
      });
      if (!idempotencyKey && storageKey) storage.remove(storageKey);
      return res;
    } catch (error) {
      if (!idempotencyKey && storageKey && shouldClearPendingPayoutKey(error)) {
        storage.remove(storageKey);
      }
      throw error;
    }
  },
};
