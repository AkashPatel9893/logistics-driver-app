import { ApiError } from './api-error';
import { request, uploadMultipart } from './client';
import { validateLocalUploadFile } from './file-part';
import type { FuelType, VehicleOwnerInput } from './models';
import { rejectionMessage } from './rejection-reason';

/** Must equal the backend's current partner agreement version. */
const AGREEMENT_VERSION = '2026-01';

export type DocumentStatus =
  | 'MISSING'
  | 'PENDING'
  | 'PROCESSING'
  | 'VERIFIED'
  | 'FAILED'
  | 'MANUAL_REVIEW'
  | 'REJECTED'
  | 'RESUBMISSION_REQUIRED'
  | 'EXPIRED';

export interface OnboardingChecklistStep {
  complete: boolean;
  /** False when shown for information only (e.g. a fleet member's vehicle steps). Defaults to true. */
  blocking?: boolean;
  detail: Record<string, string>;
}

export interface OnboardingFleetMembership {
  status: 'NONE' | 'REQUESTED' | 'MEMBER';
  fleetId: string | null;
  companyName: string | null;
  requestedAt: string | null;
}

/**
 * True ONLY when fuel type is confirmed ELECTRIC (via RTO RC lookup or admin approval).
 * Driver-typed `ELECTRIC` appears in `unconfirmed_details` and still requires a PUC (§12.5).
 */
export function isConfirmedElectric(
  fuelType: string | null | undefined,
  unconfirmedDetails?: readonly string[] | null,
): boolean {
  if (String(fuelType ?? '').toUpperCase() !== 'ELECTRIC') return false;
  return !(unconfirmedDetails ?? []).some((field) => field.toLowerCase() === 'fuel_type');
}

/** Editable vehicle fields accepted by `PATCH /partner/vehicles/{id}` and `PATCH /fleet/vehicles/{id}`. */
export interface VehicleDetailsPatch {
  color?: string | null;
  make?: string | null;
  model?: string | null;
  fuel_type?: FuelType | null;
}

export interface OnboardingStatus {
  onboardingStatus: string;
  canSubmit: boolean;
  rejectionReason: string | null;
  /** Checklist step → whether it is complete, blocking, plus per-document statuses. */
  steps: Record<string, OnboardingChecklistStep>;
  vehicleRequirement?: 'OWN_VEHICLE' | 'FLEET_ASSIGNED' | 'FLEET_OWNER_MIN_ONE';
  fleetMembership?: OnboardingFleetMembership;
  requiredDocuments?: string[];
  missingDocuments?: string[];
}

export interface PartnerEligibility {
  allowed: boolean;
  reasons: string[];
  /** Non-blocking compliance warnings (e.g. DRIVER_DOC_MISSING:AADHAAR before go-online enforcement). */
  warnings: string[];
  vehicleId: string | null;
}

/**
 * True when every blocking checklist step apart from AGREEMENT is complete.
 * Non-blocking steps (e.g. a fleet member's vehicle steps, `blocking: false`) never block submission.
 */
export function isReadyApartFromAgreement(status: OnboardingStatus): boolean {
  return Object.entries(status.steps).every(
    ([step, state]) => step === 'AGREEMENT' || state.blocking === false || state.complete,
  );
}

export interface DocumentInput {
  type: string;
  identifier?: string;
  /** ISO date (YYYY-MM-DD). */
  expiryDate?: string;
  /** Local file URI of the photo (front side). */
  fileUri: string;
  /** Local file URI of the back side, for two-sided cards (licence, Aadhaar, RC). */
  backFileUri?: string | null;
}

/** Shared response shape for driver and vehicle documents, including signed image URLs. */
export interface BackendDocumentRecord {
  id: string;
  document_type: string;
  identifier_masked: string | null;
  name_on_document?: string | null;
  issue_date?: string | null;
  expiry_date: string | null;
  verification_status: string;
  verification_source?: string | null;
  verified_at?: string | null;
  rejection_reason: string | null;
  has_front?: boolean;
  has_back?: boolean;
  front_url?: string | null;
  back_url?: string | null;
  urls_expire_at?: string | null;
}

/** PR #31 Aadhaar via DigiLocker session state. */
export interface DigiLockerSession {
  session_id: string;
  status:
    | 'CREATED'
    | 'INITIATED'
    | 'IN_PROCESS'
    | 'VERIFIED'
    | 'MANUAL_REVIEW'
    | 'FAILED'
    | 'EXPIRED'
    | string;
  url: string | null;
  url_expires_at: string | null;
  failure_reason: string | null;
  aadhaar_document_status: string | null;
}

export interface LookupProblem {
  code: string;
  message: string;
  date: string | null;
}

export interface DlVehicleClass {
  vehicle_class: string;
  issue_date: string | null;
}

/** PR #31 Driving Licence instant lookup response (`POST /partner/driving-licence/lookup`). */
export interface DlLookupResponse {
  lookup_id: string;
  reused: boolean;
  dl_number_masked: string;
  name: string | null;
  license_status: string | null;
  date_of_issue: string | null;
  vehicle_classes: DlVehicleClass[];
  transport_validity_from: string | null;
  transport_validity_to: string | null;
  non_transport_validity_from: string | null;
  non_transport_validity_to: string | null;
  decision: 'OK' | 'MANUAL_REVIEW' | 'REFUSED';
  problems: LookupProblem[];
  document: BackendDocumentRecord;
}

/** PR #31 Vehicle RC instant lookup response (`POST /partner/vehicles/rc-lookup` & `/fleet/vehicles/rc-lookup`). */
export interface RcLookupResponse {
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
  problems: LookupProblem[];
  usable_until: string;
}

export interface SaveDriverVehicleInput {
  vehicleTypeCode: string;
  plateNumber: string;
  fuelType: FuelType | null;
  make?: string;
  model?: string;
  rcLookupId?: string | null;
  rcPhotoUri?: string | null;
  rcBackPhotoUri?: string | null;
  insurancePhotoUri?: string | null;
  insuranceExpiry?: string | null;
  pucPhotoUri?: string | null;
  pucExpiry?: string | null;
  owner?: VehicleOwnerInput;
}

/** Formats digits as DD/MM/YYYY while they are typed. */
export function formatDateInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 8);
  return [digits.slice(0, 2), digits.slice(2, 4), digits.slice(4, 8)].filter(Boolean).join('/');
}

/** "DD/MM/YYYY" (as typed) → "YYYY-MM-DD", or null when it isn't a real date. */
export function toIsoDate(text: string): string | null {
  const match = /^(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4})$/.exec(text.trim());
  if (!match) return null;
  const [, day, month, year] = match;
  const iso = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== iso ? null : iso;
}

async function uploadFile(url: string, fileUri: string, side: 'front' | 'back' = 'front') {
  const { mimeType } = await validateLocalUploadFile(fileUri);
  return uploadMultipart<any>({
    url,
    fileUri,
    mimeType,
    params: { side },
  });
}

/**
 * Creates the document, uploads its photo(s) with validated MIME type, and asks for verification.
 * Resolves with the backend's verification status (e.g. VERIFIED, PENDING, MANUAL_REVIEW) so the
 * screen can say what really happened; a refusal throws.
 */
export async function submitDocument(baseUrl: string, input: DocumentInput): Promise<string> {
  const doc = await request<any>({
    method: 'POST',
    url: baseUrl,
    data: {
      document_type: input.type,
      ...(input.identifier ? { identifier: input.identifier } : {}),
      ...(input.expiryDate ? { expiry_date: input.expiryDate } : {}),
    },
  });
  await uploadFile(`${baseUrl}/${doc.id}/files`, input.fileUri, 'front');
  if (input.backFileUri) {
    await uploadFile(`${baseUrl}/${doc.id}/files`, input.backFileUri, 'back');
  }
  const result = await request<any>({ method: 'POST', url: `${baseUrl}/${doc.id}/verify` });
  if (['FAILED', 'REJECTED', 'RESUBMISSION_REQUIRED'].includes(result.verification_status)) {
    // An ApiError, so the screen shows this text instead of the general fallback.
    throw new ApiError(
      rejectionMessage(result.rejection_reason) ??
        'This document could not be verified. Check the photo and details, then try again.',
      'unknown',
    );
  }
  return String(result.verification_status ?? 'PENDING');
}

/** The alert after a paper is sent, worded from the status the backend returned. */
export function documentSentMessage(status: string): { title: string; body: string } {
  if (status === 'VERIFIED') return { title: 'Verified', body: 'This document is verified.' };
  return {
    title: 'Sent for verification',
    body: 'Ryno checks it, usually within a day. We will let you know once it is verified.',
  };
}

export interface RejectedVehicleDocument {
  document_type: string;
  /** REJECTED | RESUBMISSION_REQUIRED | FAILED */
  verification_status: string;
  rejection_reason: string | null;
}

/** One row of GET /partner/vehicles. */
export interface PartnerVehicle {
  id: string;
  registration_number: string;
  vehicle_type_code: string;
  make: string | null;
  model: string | null;
  fuel_type: string | null;
  color?: string | null;
  /** make / model / fuel_type not known yet; Ryno fills them before approval. */
  missing_details?: string[];
  /** Driver-typed make / model / fuel_type awaiting RC lookup or admin confirmation (§12.5). */
  unconfirmed_details?: string[];
  /** Vehicle status (e.g. PENDING_VERIFICATION, ACTIVE, INACTIVE). */
  status: string;
  /** "OWNER_DRIVER", "AUTHORIZED_DRIVER" or "FLEET_DRIVER". */
  relationship_type: string;
  /** "PENDING" until an admin approves the assignment, then "ACTIVE". */
  assignment_status: string;
  /** Rolled up over the vehicle's required documents: VERIFIED | PENDING | INCOMPLETE | REJECTED | EXPIRED. */
  verification_status: string;
  rejected_documents: RejectedVehicleDocument[];
  fleet?: { fleet_id: string; company_name: string } | null;
  /** Only when someone else owns the vehicle: their NOC and OTP consent. */
  owner_authorization?: OwnerAuthorization | null;
}

/** The owner's permission for a driver who does not own the vehicle: a NOC and the owner's OTP. */
export interface OwnerAuthorization {
  id: string;
  /** "PENDING" until both parts are done, then "ACTIVE"; "REJECTED", "REVOKED" or "EXPIRED" end it. */
  status: string;
  noc_uploaded: boolean;
  owner_otp_verified: boolean;
  owner_phone_masked: string;
  valid_until: string | null;
}

export const onboardingApi = {
  getStatus: async (signal?: AbortSignal): Promise<OnboardingStatus> => {
    const res = await request<any>({ url: '/partner/onboarding/status', signal });
    const steps: OnboardingStatus['steps'] = {};
    for (const item of res.checklist ?? []) {
      steps[item.step] = {
        complete: Boolean(item.complete),
        blocking: item.blocking !== false,
        detail: item.detail ?? {},
      };
    }
    const rawFm = res.fleet_membership;
    const fleetMembership: OnboardingFleetMembership | undefined =
      rawFm && typeof rawFm === 'object'
        ? {
            status:
              rawFm.status === 'REQUESTED' || rawFm.status === 'MEMBER' ? rawFm.status : 'NONE',
            fleetId: typeof rawFm.fleet_id === 'string' ? rawFm.fleet_id : null,
            companyName: typeof rawFm.company_name === 'string' ? rawFm.company_name : null,
            requestedAt: typeof rawFm.requested_at === 'string' ? rawFm.requested_at : null,
          }
        : undefined;
    const rawVehicleReq = res.vehicle_requirement;
    const vehicleRequirement =
      rawVehicleReq === 'FLEET_ASSIGNED' ||
      rawVehicleReq === 'FLEET_OWNER_MIN_ONE' ||
      rawVehicleReq === 'OWN_VEHICLE'
        ? rawVehicleReq
        : undefined;

    return {
      onboardingStatus: res.onboarding_status,
      canSubmit: Boolean(res.can_submit),
      rejectionReason: res.rejection_reason ?? null,
      steps,
      vehicleRequirement,
      fleetMembership,
      requiredDocuments: Array.isArray(res.required_documents)
        ? res.required_documents.map(String)
        : undefined,
      missingDocuments: Array.isArray(res.missing_documents)
        ? res.missing_documents.map(String)
        : undefined,
    };
  },

  getEligibility: async (signal?: AbortSignal): Promise<PartnerEligibility> => {
    const res = await request<any>({ url: '/partner/eligibility', signal });
    return {
      allowed: Boolean(res.online_allowed),
      reasons: Array.isArray(res.reasons) ? res.reasons.map(String) : [],
      warnings: Array.isArray(res.warnings) ? res.warnings.map(String) : [],
      vehicleId: typeof res.vehicle_id === 'string' ? res.vehicle_id : null,
    };
  },

  /** Withdraws the driver's pending fleet join request (`DELETE /partner/fleet-membership/request`, §12.9). */
  withdrawFleetRequest: async (): Promise<OnboardingFleetMembership> => {
    const res = await request<any>({
      method: 'DELETE',
      url: '/partner/fleet-membership/request',
    });
    return {
      status: res?.status === 'REQUESTED' || res?.status === 'MEMBER' ? res.status : 'NONE',
      fleetId: typeof res?.fleet_id === 'string' ? res.fleet_id : null,
      companyName: typeof res?.company_name === 'string' ? res.company_name : null,
      requestedAt: typeof res?.requested_at === 'string' ? res.requested_at : null,
    };
  },

  listDocuments: (signal?: AbortSignal) =>
    request<BackendDocumentRecord[]>({ url: '/partner/documents', signal }),

  listBankAccounts: (signal?: AbortSignal) =>
    request<any[]>({ url: '/partner/bank-accounts', signal }),

  submitDriverDocument: (input: DocumentInput) => submitDocument('/partner/documents', input),

  submitVehicleDocument: (vehicleId: string, input: DocumentInput) =>
    submitDocument(`/partner/vehicles/${vehicleId}/documents`, input),

  // ─── PR #31 Easebuzz KYC Suite ───────────────────────────────────────────

  startAadhaarDigilocker: () =>
    request<DigiLockerSession>({
      method: 'POST',
      url: '/partner/kyc/aadhaar/digilocker',
      data: { consent: true },
    }),

  completeAadhaarDigilocker: (sessionId: string) =>
    request<DigiLockerSession>({
      method: 'POST',
      url: `/partner/kyc/aadhaar/digilocker/${sessionId}/complete`,
    }),

  getAadhaarDigilocker: (sessionId: string, signal?: AbortSignal) =>
    request<DigiLockerSession>({
      url: `/partner/kyc/aadhaar/digilocker/${sessionId}`,
      signal,
    }),

  lookupDrivingLicence: (data: { dl_number: string; dob: string; consent: true }) =>
    request<DlLookupResponse>({
      method: 'POST',
      url: '/partner/driving-licence/lookup',
      data,
    }),

  lookupVehicleRc: (data: { registration_number: string; consent: true }) =>
    request<RcLookupResponse>({
      method: 'POST',
      url: '/partner/vehicles/rc-lookup',
      data,
    }),

  lookupFleetVehicleRc: (data: { registration_number: string; consent: true }) =>
    request<RcLookupResponse>({
      method: 'POST',
      url: '/fleet/vehicles/rc-lookup',
      data,
    }),

  // ─── Vehicles & Owner Authorization ──────────────────────────────────────

  /** The vehicles the driver has now. The server also returns ended assignments (history). */
  listVehicles: async (signal?: AbortSignal): Promise<PartnerVehicle[]> => {
    const list = await request<any[]>({ url: '/partner/vehicles', signal });
    return (list ?? [])
      .filter((v) => ['PENDING', 'ACTIVE'].includes(v.assignment_status))
      .map((v) => ({
        id: String(v.id),
        registration_number: String(v.registration_number ?? ''),
        vehicle_type_code: String(v.vehicle_type_code ?? ''),
        make: v.make ?? null,
        model: v.model ?? null,
        fuel_type: v.fuel_type ?? null,
        color: typeof v.color === 'string' && v.color.trim() ? v.color.trim() : null,
        missing_details: Array.isArray(v.missing_details) ? v.missing_details.map(String) : [],
        unconfirmed_details: Array.isArray(v.unconfirmed_details)
          ? v.unconfirmed_details.map(String)
          : [],
        status: String(v.status ?? 'PENDING_VERIFICATION'),
        relationship_type: String(v.relationship_type ?? ''),
        assignment_status: String(v.assignment_status ?? ''),
        verification_status: String(v.verification_status ?? 'INCOMPLETE'),
        rejected_documents: Array.isArray(v.rejected_documents)
          ? v.rejected_documents.map((doc: any) => ({
              document_type: String(doc.document_type ?? ''),
              verification_status: String(doc.verification_status ?? 'REJECTED'),
              rejection_reason: doc.rejection_reason ?? null,
            }))
          : [],
        fleet:
          v.fleet && typeof v.fleet === 'object'
            ? {
                fleet_id: String(v.fleet.fleet_id ?? ''),
                company_name: String(v.fleet.company_name ?? ''),
              }
            : null,
        owner_authorization: v.owner_authorization ?? null,
      }));
  },

  /** Updates owner-editable vehicle details (`PATCH /partner/vehicles/{id}`, §12.5). */
  updateVehicle: (vehicleId: string, patch: VehicleDetailsPatch) =>
    request<PartnerVehicle>({
      method: 'PATCH',
      url: `/partner/vehicles/${vehicleId}`,
      data: patch,
    }),

  /** Makes this the driver's primary vehicle: the one onboarding checks and driver mode uses. */
  setActiveVehicle: (vehicleId: string) =>
    request<any>({
      method: 'POST',
      url: '/partner/active-vehicle',
      data: { vehicle_id: vehicleId },
    }),

  listVehicleDocuments: (vehicleId: string, signal?: AbortSignal) =>
    request<BackendDocumentRecord[]>({ url: `/partner/vehicles/${vehicleId}/documents`, signal }),

  registerVehicle: (data: {
    vehicle_type_code: string;
    registration_number: string;
    is_owner: boolean;
    owner?: VehicleOwnerInput;
    /** Verified Easebuzz RC lookup ID (POST /partner/vehicles/rc-lookup). */
    rc_lookup_id?: string;
    /** Optional: decides whether PUC is required. Only taken at registration. */
    fuel_type?: FuelType;
    /** 1-100 characters; optional, but without them approval waits for an admin. */
    make?: string;
    model?: string;
  }) => request<any>({ method: 'POST', url: '/partner/vehicles', data }),

  registerFleetVehicle: (data: {
    registration_number: string;
    vehicle_type_code: string;
    rc_lookup_id?: string;
    make?: string;
    model?: string;
    fuel_type?: FuelType;
    capacity_kg?: number;
  }) => request<{ id: string }>({ method: 'POST', url: '/fleet/vehicles', data }),

  /**
   * Registers (or reuses) a driver vehicle with optional `rc_lookup_id`, sets it active,
   * and uploads only the manual vehicle documents not already satisfied by the RC record.
   */
  saveDriverVehicle: async (input: SaveDriverVehicleInput): Promise<{ vehicleId: string }> => {
    const plate = input.plateNumber.replace(/[^A-Z0-9]/gi, '').toUpperCase();
    const existing = (await onboardingApi.listVehicles()).find(
      (v) =>
        String(v.registration_number)
          .replace(/[^A-Z0-9]/gi, '')
          .toUpperCase() === plate,
    );
    const vehicle =
      existing ??
      (await onboardingApi.registerVehicle({
        vehicle_type_code: input.vehicleTypeCode,
        registration_number: plate,
        is_owner: !input.owner,
        ...(input.owner ? { owner: input.owner } : {}),
        ...(input.rcLookupId ? { rc_lookup_id: input.rcLookupId } : {}),
        ...(input.fuelType ? { fuel_type: input.fuelType } : {}),
        ...(input.make ? { make: input.make } : {}),
        ...(input.model ? { model: input.model } : {}),
      }));
    await onboardingApi.setActiveVehicle(vehicle.id);

    // Always inspect current docs: when rc_lookup_id was sent, backend already created RC
    // (and Insurance / PUC if valid on RTO record). Never overwrite valid provider-verified docs.
    const docs = await onboardingApi.listVehicleDocuments(vehicle.id);
    const todayIso = new Date().toISOString().slice(0, 10);
    const isSatisfied = (type: string, checkExpiry = false) =>
      docs.some((doc) => {
        if (doc.document_type !== type) return false;
        if (!['VERIFIED', 'MANUAL_REVIEW'].includes(doc.verification_status)) return false;
        if (checkExpiry && doc.expiry_date && doc.expiry_date < todayIso) return false;
        return true;
      });

    if (!isSatisfied('RC') && input.rcPhotoUri) {
      await onboardingApi.submitVehicleDocument(vehicle.id, {
        type: 'RC',
        identifier: plate,
        fileUri: input.rcPhotoUri,
        ...(input.rcBackPhotoUri ? { backFileUri: input.rcBackPhotoUri } : {}),
      });
    }
    if (!isSatisfied('INSURANCE', true) && input.insurancePhotoUri && input.insuranceExpiry) {
      await onboardingApi.submitVehicleDocument(vehicle.id, {
        type: 'INSURANCE',
        expiryDate: input.insuranceExpiry,
        fileUri: input.insurancePhotoUri,
      });
    }
    const resolvedFuel = vehicle.fuel_type ?? input.fuelType ?? null;
    const unconfirmedDetails: string[] = Array.isArray(vehicle.unconfirmed_details)
      ? vehicle.unconfirmed_details.map(String)
      : input.rcLookupId
        ? []
        : ['fuel_type'];
    if (
      !isConfirmedElectric(resolvedFuel, unconfirmedDetails) &&
      !isSatisfied('PUC', true) &&
      input.pucPhotoUri &&
      input.pucExpiry
    ) {
      await onboardingApi.submitVehicleDocument(vehicle.id, {
        type: 'PUC',
        expiryDate: input.pucExpiry,
        fileUri: input.pucPhotoUri,
      });
    }
    return { vehicleId: vehicle.id };
  },

  /** The owner's signed NOC letter (a photo). */
  uploadOwnerNoc: async (vehicleId: string, fileUri: string) => {
    const { mimeType } = await validateLocalUploadFile(fileUri);
    return uploadMultipart<OwnerAuthorization>({
      url: `/partner/vehicles/${vehicleId}/owner-authorization/noc`,
      fileUri,
      mimeType,
    });
  },

  /** Texts a code to the owner's phone. */
  requestOwnerOtp: (vehicleId: string) =>
    request<{ owner_phone_masked: string; expires_in_seconds: number }>({
      method: 'POST',
      url: `/partner/vehicles/${vehicleId}/owner-authorization/otp/request`,
    }),

  verifyOwnerOtp: (vehicleId: string, code: string) =>
    request<OwnerAuthorization>({
      method: 'POST',
      url: `/partner/vehicles/${vehicleId}/owner-authorization/otp/verify`,
      data: { code },
    }),

  addBankAccount: (data: { account_number: string; ifsc: string; holder_name: string }) =>
    request<any>({ method: 'POST', url: '/partner/bank-accounts', data }),

  /** Accepts the partner agreement, then sends the application for review. */
  submit: async (): Promise<void> => {
    await request<null>({
      method: 'POST',
      url: '/partner/onboarding/agreement',
      data: { version: AGREEMENT_VERSION },
    });
    await request<any>({ method: 'POST', url: '/partner/onboarding/submit' });
  },
};

/**
 * Status of each required vehicle paper. The checklist also lists `VEHICLE_DETAILS: MISSING` while
 * Ryno still has to fill make, model and fuel from the RC; that is not a paper the driver can add.
 */
export function vehicleDocumentStatuses(status: OnboardingStatus): string[] {
  return Object.entries(status.steps.VEHICLE_DOCUMENTS?.detail ?? {})
    .filter(([key]) => key !== 'VEHICLE_DETAILS')
    .map(([, value]) => String(value));
}
