import { Location, LocationProfile } from 'expo-location/next';
import { bankNameFor } from '@/lib/bank-name';
import { Platform } from 'react-native';

import { useLocationStore } from '@/stores/location-store';

import { ApiError, toApiError } from './api-error';
import { eligibilityMessage } from './eligibility-reason';
import { request } from './client';
import {
  isReadyApartFromAgreement,
  onboardingApi,
  vehicleDocumentStatuses,
  type OnboardingStatus,
} from './onboarding';
import type {
  BankDetails,
  BankInput,
  DailyCheckResult,
  DocumentAlert,
  DriverPerformance,
  DriverProfile,
  FleetMembership,
  FuelType,
  Gender,
  GeoPoint,
  KycDetails,
  OnboardingState,
  SetupStep,
  VehicleDetails,
  VehicleInput,
  VehicleTypeOption,
  VerificationStatus,
} from './models';

export interface DailyCheckSubmissionResult extends DailyCheckResult {
  /** Bonus credited for the daily check, or null when no reward applies. */
  rewardCredited: number | null;
}

export interface SubmitDailyCheckInput {
  vehicleId: string;
  odometerKm: number;
  photoUploadId: string;
  brakesOk: boolean;
  lightsOk: boolean;
  tyresOk: boolean;
  cargoDeckOk: boolean;
}

export interface LocationUpdate extends GeoPoint {
  heading?: number | null;
  speedKmph?: number | null;
  speedKph?: number | null;
  accuracyMeters?: number | null;
  tripId?: string | null;
  recordedAt?: string;
}

const VALID_FUEL_TYPES: readonly FuelType[] = [
  'PETROL',
  'DIESEL',
  'CNG',
  'ELECTRIC',
  'LPG',
  'HYBRID',
];

/**
 * The vehicle in use, or null when the driver has none. `activeId` is the profile's active vehicle;
 * the server names one only once it is approved, so until then the newest one stands in.
 */
async function activeVehicle(
  activeId: string | undefined,
  signal?: AbortSignal,
): Promise<VehicleDetails | null> {
  const [vehicles, types] = await Promise.all([
    onboardingApi.listVehicles(signal),
    request<any[]>({ url: '/vehicle-types', signal }),
  ]);
  const v = vehicles.find((item) => item.id === activeId) ?? vehicles[0];
  if (!v) return null;
  const type = (types ?? []).find((t) => t.code === v.vehicle_type_code);
  const fuel = String(v.fuel_type ?? '').toUpperCase();
  return {
    id: v.id,
    vehicleTypeId: type?.id ?? '',
    vehicleTypeName: type?.display_name ?? v.vehicle_type_code,
    // Until Ryno fills make and model from the RC, the type name stands in.
    model:
      [v.make, v.model].filter(Boolean).join(' ') || (type?.display_name ?? v.vehicle_type_code),
    makeName: v.make ?? '',
    modelName: v.model ?? '',
    fuelType: VALID_FUEL_TYPES.includes(fuel as FuelType) ? (fuel as FuelType) : null,
    color: typeof v.color === 'string' && v.color.trim() ? v.color.trim() : null,
    missingDetails: Array.isArray(v.missing_details) ? v.missing_details : [],
    unconfirmedDetails: Array.isArray(v.unconfirmed_details) ? v.unconfirmed_details : [],
    plateNumber: v.registration_number,
    isFleet: v.relationship_type === 'FLEET_DRIVER',
    fleetName: v.fleet?.company_name ?? null,
    rcPhotoUrl: '',
    frontPhotoUrl: '',
    status: 'under_review',
    submittedAt: '',
  };
}

/** Whether the backend currently has this driver online (anything but OFFLINE). */
async function isAvailable(signal?: AbortSignal): Promise<boolean> {
  const res = await request<any>({ url: '/partner/availability', signal });
  if (!res?.status) throw new ApiError('Availability is unavailable. Please try again.', 'unknown');
  return res.status !== 'OFFLINE';
}

const DOCUMENT_NAMES: Record<string, string> = {
  DRIVING_LICENCE: 'Driving licence',
  PAN: 'PAN',
  SELFIE: 'Selfie',
  RC: 'RC',
  INSURANCE: 'Insurance',
  PUC: 'Pollution certificate',
};

/** One status for a group of documents: any problem wins, then anything still pending. */
export function groupStatus(statuses: string[]): VerificationStatus {
  if (statuses.some((s) => ['FAILED', 'REJECTED', 'RESUBMISSION_REQUIRED', 'EXPIRED'].includes(s)))
    return 'rejected';
  return statuses.length > 0 && statuses.every((s) => s === 'VERIFIED')
    ? 'verified'
    : 'under_review';
}

export function toOnboardingState(status: OnboardingStatus, blockers: string[]): OnboardingState {
  const raw = status.onboardingStatus;
  // The backend only reports "can submit" once the agreement is accepted, and
  // the app accepts it as part of submitting — so ignore that one step here (and non-blocking steps).
  const readyApartFromAgreement = isReadyApartFromAgreement(status);
  const editable = raw === 'IN_PROGRESS' || raw === 'REJECTED';
  const ownerAuth = status.steps.OWNER_AUTHORIZATION;
  return {
    status:
      raw === 'APPROVED'
        ? 'approved'
        : raw === 'REJECTED'
          ? 'rejected'
          : raw === 'SUBMITTED' || raw === 'UNDER_REVIEW'
            ? 'submitted'
            : 'in_progress',
    canSubmit: status.canSubmit || (editable && readyApartFromAgreement),
    rejectionReason: status.rejectionReason,
    blockers,
    ownerPermissionPending: ownerAuth?.complete === false && ownerAuth.blocking !== false,
  };
}

/** Setup steps the backend's checklist still reports as incomplete and blocking. */
function pendingSteps(status: OnboardingStatus): SetupStep[] {
  const doneOrNonBlocking = (step: string) =>
    status.steps[step]?.complete === true || status.steps[step]?.blocking === false;
  const steps: SetupStep[] = [];
  if (!doneOrNonBlocking('VEHICLE') || !doneOrNonBlocking('VEHICLE_DOCUMENTS')) {
    steps.push('vehicle');
  } else if (status.steps.OWNER_AUTHORIZATION && !doneOrNonBlocking('OWNER_AUTHORIZATION')) {
    steps.push('vehicle');
  }
  if (!doneOrNonBlocking('DRIVER_DOCUMENTS')) steps.push('kyc');
  if (!doneOrNonBlocking('BANK_ACCOUNT')) steps.push('bank');
  return steps;
}

function toKyc(status: OnboardingStatus, documents: any[]): KycDetails | null {
  const detail = status.steps.DRIVER_DOCUMENTS?.detail ?? {};
  const submitted = Object.entries(detail).filter(([, state]) => state !== 'MISSING');
  if (submitted.length === 0) return null;
  const masked = (type: string) =>
    documents.find((d) => d.document_type === type)?.identifier_masked ?? '';
  return {
    panNumber: masked('PAN'),
    dlNumber: masked('DRIVING_LICENCE'),
    status: groupStatus(submitted.map(([, state]) => state)),
    missing: Object.entries(detail)
      .filter(([, state]) => state === 'MISSING')
      .map(([type]) => DOCUMENT_NAMES[type] ?? type),
  };
}

function toBank(accounts: any[]): BankDetails | null {
  const account = accounts.find((a) => a.is_primary) ?? accounts[0];
  if (!account) return null;
  return {
    holderName: account.holder_name,
    accountLast4: account.account_number_last4,
    ifscCode: account.ifsc,
    bankName: bankNameFor(account.bank_name, account.ifsc),
    chequePhotoUrl: '',
    status: groupStatus([account.verification_status]),
    rejectionReason:
      typeof account.rejection_reason === 'string' && account.rejection_reason.trim()
        ? account.rejection_reason.trim()
        : null,
    submittedAt: '',
  };
}

/** Parses raw GET /partner/onboarding/status payload into OnboardingStatus. */
function parseOnboardingStatus(res: any): OnboardingStatus {
  const steps: OnboardingStatus['steps'] = {};
  for (const item of res?.checklist ?? []) {
    steps[item.step] = {
      complete: Boolean(item.complete),
      blocking: item.blocking !== false,
      detail: item.detail ?? {},
    };
  }
  return {
    onboardingStatus: res?.onboarding_status ?? 'IN_PROGRESS',
    canSubmit: Boolean(res?.can_submit),
    rejectionReason: res?.rejection_reason ?? null,
    steps,
  };
}

/** Extracts active/requested fleet membership from /partner/profile or /partner/onboarding/status. */
function toFleetMembership(rawProfile: any, rawOnboardingStatus: any): FleetMembership | null {
  const fm = rawProfile?.fleet_membership ?? rawOnboardingStatus?.fleet_membership;
  if (
    fm &&
    typeof fm === 'object' &&
    fm.status &&
    String(fm.status).toUpperCase() !== 'NONE' &&
    (fm.fleet_company_id || fm.fleet_id || fm.company_name)
  ) {
    return {
      fleetCompanyId: String(fm.fleet_company_id ?? fm.fleet_id ?? ''),
      companyName: String(fm.company_name ?? ''),
      status: String(fm.status),
      joinedAt: typeof fm.joined_at === 'string' ? fm.joined_at : null,
      requestedAt: typeof fm.requested_at === 'string' ? fm.requested_at : null,
    };
  }
  if (rawProfile?.invited_by?.fleet_id && rawProfile?.invited_by?.company_name) {
    return {
      fleetCompanyId: String(rawProfile.invited_by.fleet_id),
      companyName: String(rawProfile.invited_by.company_name),
      status: 'INVITED',
      joinedAt: null,
      requestedAt: null,
    };
  }
  return null;
}

/** `performance` telemetry block from GET /partner/profile. */
function toPerformance(raw: unknown): DriverPerformance | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const windowVal = Number(r.window);
  if (!Number.isFinite(windowVal)) return null;
  const toNullableNumber = (value: unknown): number | null => {
    if (value == null) return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };
  const completedCount = Number(r.completed_count);
  const cancelledCount = Number(r.cancelled_count);
  const missedOfferCount = Number(r.missed_offer_count);
  return {
    window: windowVal,
    recentResults: Array.isArray(r.recent_results)
      ? r.recent_results.map((item) => String(item))
      : [],
    completedCount: Number.isFinite(completedCount) ? completedCount : 0,
    cancelledCount: Number.isFinite(cancelledCount) ? cancelledCount : 0,
    missedOfferCount: Number.isFinite(missedOfferCount) ? missedOfferCount : 0,
    acceptanceRate: toNullableNumber(r.acceptance_rate),
    cancellationRate: toNullableNumber(r.cancellation_rate),
    offerWindowDays: toNullableNumber(r.offer_window_days),
  };
}

/** `document_alerts` from GET /partner/profile; unknown entries are skipped. */
function toDocumentAlerts(raw: unknown): DocumentAlert[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((a: any) => {
    const documentType = String(a?.document_type ?? a?.type ?? '');
    if (!documentType) return [];
    const daysRaw = a.days_left ?? a.days_until_expiry ?? a.days_remaining;
    const daysLeft = daysRaw == null || !Number.isFinite(Number(daysRaw)) ? null : Number(daysRaw);
    const status = String(a.status ?? a.level ?? '').toUpperCase();
    const rawScope = String(a.scope ?? '').toUpperCase();
    const scope: 'DRIVER' | 'VEHICLE' | null =
      rawScope === 'DRIVER' || rawScope === 'VEHICLE' ? rawScope : null;
    return [
      {
        documentId: a.document_id != null ? String(a.document_id) : null,
        scope,
        vehicleId: a.vehicle_id != null ? String(a.vehicle_id) : null,
        vehicleRegistration:
          typeof a.vehicle_registration === 'string' && a.vehicle_registration
            ? a.vehicle_registration
            : null,
        documentType,
        message: typeof a.message === 'string' && a.message ? a.message : null,
        expiryDate: a.expiry_date ?? a.expires_on ?? null,
        daysLeft,
        expired: status === 'EXPIRED' || a.expired === true || (daysLeft !== null && daysLeft < 0),
      },
    ];
  });
}

export const driverApi = {
  getProfile: async (signal?: AbortSignal): Promise<DriverProfile> => {
    {
      try {
        const p = await request<any>({ url: '/partner/profile', signal });
        const vehicle = await activeVehicle(p.active_vehicle?.id, signal);
        const isOnline = await isAvailable(signal);
        // The backend's checklist and eligibility decide what is left and whether the driver may work.
        const [rawStatus, eligibility, documents, accounts, me] = await Promise.all([
          request<any>({ url: '/partner/onboarding/status', signal }),
          onboardingApi.getEligibility(signal),
          onboardingApi.listDocuments(signal),
          onboardingApi.listBankAccounts(signal),
          // The driver profile has no phone or email; the account (GET /auth/me) does.
          request<any>({ url: '/auth/me', signal }).catch(() => null),
        ]);
        const status = parseOnboardingStatus(rawStatus);
        const vehicleDocs = vehicleDocumentStatuses(status);
        const fullName = [p.first_name, p.last_name].filter(Boolean).join(' ') || '';
        const selfieDoc = (documents ?? []).find((d: any) => d?.document_type === 'SELFIE');
        const selfieUrl =
          (typeof p.selfie_url === 'string' && p.selfie_url ? p.selfie_url : null) ??
          (typeof selfieDoc?.front_url === 'string' && selfieDoc.front_url
            ? selfieDoc.front_url
            : null);
        return {
          id: p.id,
          driverNumber:
            typeof p.driver_number === 'string' && p.driver_number ? p.driver_number : null,
          name: fullName,
          phone: me?.phone ?? null,
          email: typeof me?.email === 'string' ? me.email : '',
          emailVerified: Boolean(me?.email_verified),
          accountStatus:
            (typeof p.account_status === 'string' && p.account_status ? p.account_status : null) ??
            (typeof me?.driver_account_status === 'string' && me.driver_account_status
              ? me.driver_account_status
              : null),
          complianceStatus:
            typeof p.compliance_status === 'string' && p.compliance_status
              ? p.compliance_status
              : null,
          performance: toPerformance(p.performance),
          city: p.city ?? null,
          dob: p.date_of_birth ? String(p.date_of_birth) : null,
          gender: ['MALE', 'FEMALE', 'OTHER'].includes(p.gender) ? p.gender : null,
          lockedFields: Array.isArray(p.locked_fields) ? p.locked_fields : [],
          joinedAt:
            typeof p.joined_at === 'string'
              ? p.joined_at
              : typeof p.created_at === 'string'
                ? p.created_at
                : null,
          selfieUrl,
          fleetMembership: toFleetMembership(p, rawStatus),
          rating: p.rating != null && Number.isFinite(Number(p.rating)) ? Number(p.rating) : null,
          ratingCount: p.rating_count ?? 0,
          isOnline,
          onlineSince: null,
          vehicle: vehicle
            ? {
                ...vehicle,
                status: groupStatus(vehicleDocs.length > 0 ? vehicleDocs : ['MISSING']),
              }
            : null,
          kyc: toKyc(status, documents ?? []),
          bank: toBank(accounts ?? []),
          pendingSteps: pendingSteps(status),
          canGoOnline: eligibility.allowed,
          onboarding: toOnboardingState(status, eligibility.reasons),
          lifetimeTrips: p.lifetime_trips ?? 0,
          documentAlerts: toDocumentAlerts(p.document_alerts),
        };
      } catch (error) {
        // No invented profile: the screen shows the failure and can retry.
        throw error;
      }
    }
  },

  setOnline: async (isOnline: boolean): Promise<DriverProfile> => {
    {
      try {
        if (isOnline) {
          const permission = await Location.requestForegroundPermissions();
          const granted = permission.status === 'granted';
          useLocationStore.getState().setPermission(granted ? 'granted' : 'denied');
          if (!granted) {
            throw new ApiError('Allow location access to go online.', 'unknown');
          }
          // Permission alone is not enough: with the phone's location switch off there is no fix.
          // Android shows the system "Turn on location" dialog; iOS can only be told to.
          if (!Location.hasLocationServicesEnabled()) {
            const enabled =
              Platform.OS === 'android'
                ? await Location.enableLocationServices().catch(() => false)
                : false;
            if (!enabled) {
              throw new ApiError(
                Platform.OS === 'android'
                  ? 'Turn on location to go online.'
                  : 'Turn on Location Services in Settings to go online.',
                'unknown',
              );
            }
          }
          const position = await Location.getPosition({
            maxCachedAge: 120,
            timeout: 10,
            // High accuracy asks for real GPS; balanced priority never wakes the GPS provider.
            profile: LocationProfile.AUTOMOTIVE_NAVIGATION,
          }).catch(() => null);
          // getPosition may return an older cached fix after a timeout.
          if (!position || Date.now() - position.timestamp > 120_000) {
            throw new ApiError(
              'Could not get your location. Move to an open spot and try again.',
              'unknown',
            );
          }
          const { latitude, longitude } = position.coordinates;
          useLocationStore.getState().setCurrent({
            latitude,
            longitude,
            heading: position.heading ?? null,
            speedKmph:
              position.speed != null && position.speed >= 0
                ? Math.round(position.speed * 3.6)
                : null,
          });
          await request<any>({
            method: 'POST',
            url: '/partner/availability/online',
            data: { latitude, longitude },
          }).catch((error) => {
            // The backend lists why; say it in words instead of "Driver is not eligible".
            const apiError = toApiError(error);
            const reasons = apiError.details?.reasons;
            if (apiError.code === 'DRIVER_NOT_ELIGIBLE' && Array.isArray(reasons)) {
              const message = eligibilityMessage(reasons.map(String));
              if (message) throw new ApiError(message, 'http', apiError.status, apiError.code);
            }
            throw error;
          });
        } else {
          await request<any>({
            method: 'POST',
            url: '/partner/availability/offline',
          });
        }
      } catch (error) {
        // The switch must not show "online" when the backend refused it.
        throw error;
      }
      // Re-read the real state: the backend decides whether the driver is online.
      return driverApi.getProfile();
    }
  },

  reportLocation: async (update: LocationUpdate): Promise<{ receivedAt: string }> => {
    const rawHeading = update.heading;
    const heading =
      rawHeading != null && Number.isFinite(rawHeading) && rawHeading >= 0
        ? rawHeading >= 360
          ? rawHeading % 360
          : rawHeading
        : undefined;
    const rawSpeed = update.speedKph ?? update.speedKmph;
    const speedKph =
      rawSpeed != null && Number.isFinite(rawSpeed) && rawSpeed >= 0
        ? Math.min(250, rawSpeed)
        : undefined;
    const rawAccuracy = update.accuracyMeters;
    const accuracyMeters =
      rawAccuracy != null && Number.isFinite(rawAccuracy) && rawAccuracy >= 0
        ? rawAccuracy
        : undefined;
    const recordedAt =
      typeof update.recordedAt === 'string' && update.recordedAt.trim()
        ? update.recordedAt
        : new Date().toISOString();

    await request<any>({
      method: 'POST',
      url: '/tracking/location',
      data: {
        latitude: update.latitude,
        longitude: update.longitude,
        ...(update.tripId ? { trip_id: update.tripId } : {}),
        ...(heading !== undefined ? { heading } : {}),
        ...(speedKph !== undefined ? { speed_kph: speedKph } : {}),
        ...(accuracyMeters !== undefined ? { accuracy_meters: accuracyMeters } : {}),
        recorded_at: recordedAt,
      },
    });
    return { receivedAt: new Date().toISOString() };
  },

  getVehicleTypes: async (signal?: AbortSignal): Promise<VehicleTypeOption[]> => {
    const res = await request<any[]>({ url: '/vehicle-types', signal });
    return res.map((v) => ({
      id: v.id,
      code: v.code,
      name: v.display_name ?? v.name,
      capacityKg: v.capacity_kg ?? v.max_payload_kg ?? null,
      imageKey: 'truck',
      imageUrl: v.image_url ?? null,
      requiresPermit: v.requires_commercial_permit === true,
      requiresFitness: v.requires_fitness_certificate === true,
    }));
  },

  /** Registers the vehicle (or reuses the one already on file) and submits its documents. */
  saveVehicle: async (input: VehicleInput): Promise<DriverProfile> => {
    const types = await driverApi.getVehicleTypes();
    const type = types.find((t) => t.id === input.vehicleTypeId);
    if (!type) throw new Error('Choose your vehicle type.');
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
        vehicle_type_code: type.code,
        registration_number: plate,
        is_owner: !input.owner,
        ...(input.owner ? { owner: input.owner } : {}),
        ...(input.fuelType ? { fuel_type: input.fuelType } : {}),
        ...(input.make ? { make: input.make } : {}),
        ...(input.model ? { model: input.model } : {}),
      }));
    // Only the primary vehicle counts for onboarding, and the backend makes only the first one
    // primary. If the driver corrected the number (e.g. the first RC came back expired), the new
    // vehicle must replace the old one there, or the step keeps showing the old vehicle's status.
    await onboardingApi.setActiveVehicle(vehicle.id);
    // A previous attempt may have saved the vehicle and some documents before failing.
    // Keep already-submitted documents on retry instead of superseding their review records.
    const existingDocs = existing ? await onboardingApi.listVehicleDocuments(vehicle.id) : [];
    const submitted = (type: string) =>
      existingDocs.some(
        (doc) =>
          doc.document_type === type &&
          ['VERIFIED', 'MANUAL_REVIEW'].includes(doc.verification_status),
      );
    if (!submitted('RC'))
      await onboardingApi.submitVehicleDocument(vehicle.id, {
        type: 'RC',
        identifier: plate,
        fileUri: input.rcPhotoUri,
      });
    if (!submitted('INSURANCE'))
      await onboardingApi.submitVehicleDocument(vehicle.id, {
        type: 'INSURANCE',
        expiryDate: input.insuranceExpiry,
        fileUri: input.insurancePhotoUri,
      });
    if (input.pucPhotoUri && input.pucExpiry && !submitted('PUC')) {
      await onboardingApi.submitVehicleDocument(vehicle.id, {
        type: 'PUC',
        expiryDate: input.pucExpiry,
        fileUri: input.pucPhotoUri,
      });
    }
    return driverApi.getProfile();
  },

  /** PATCH changes only what is sent, so gender stays editable after submission (PUT does not). */
  updateGender: async (gender: Gender): Promise<DriverProfile> => {
    await request<any>({ method: 'PATCH', url: '/partner/profile', data: { gender } });
    return driverApi.getProfile();
  },

  saveBank: async (input: BankInput): Promise<DriverProfile> => {
    await onboardingApi.addBankAccount({
      account_number: input.accountNumber,
      ifsc: input.ifscCode,
      holder_name: input.holderName.trim(),
    });
    return driverApi.getProfile();
  },

  /** Sends the completed application for review. */
  submitOnboarding: async (): Promise<DriverProfile> => {
    await onboardingApi.submit();
    return driverApi.getProfile();
  },

  /** POST /partner/daily-check — records today's vehicle safety inspection. */
  submitDailyCheck: async (input: SubmitDailyCheckInput): Promise<DailyCheckSubmissionResult> => {
    const res = await request<any>({
      method: 'POST',
      url: '/partner/daily-check',
      data: {
        vehicle_id: input.vehicleId,
        odometer_km: Math.max(0, Math.round(input.odometerKm)),
        photo_upload_id: input.photoUploadId,
        checklist: {
          brakes_ok: Boolean(input.brakesOk),
          lights_ok: Boolean(input.lightsOk),
          tyres_ok: Boolean(input.tyresOk),
          cargo_deck_ok: Boolean(input.cargoDeckOk),
        },
      },
    });
    const rewardRaw = res?.reward_credited;
    const rewardCredited =
      rewardRaw != null && Number.isFinite(Number(rewardRaw)) ? Number(rewardRaw) : null;
    return {
      id: String(res.id),
      passed: Boolean(res.passed),
      checkedAt: String(res.checked_at ?? new Date().toISOString()),
      validUntil: null,
      rewardCredited,
    };
  },

  /** POST /auth/email/otp/request — sends a verification OTP to add/update the partner's email. */
  requestEmailOtp: async (email: string): Promise<{ email: string; expiresInSeconds: number }> => {
    const res = await request<any>({
      method: 'POST',
      url: '/auth/email/otp/request',
      data: { email: email.trim() },
    });
    return {
      email: typeof res?.email === 'string' ? res.email : email.trim(),
      expiresInSeconds:
        typeof res?.expires_in_seconds === 'number' && res.expires_in_seconds > 0
          ? res.expires_in_seconds
          : 300,
    };
  },

  /** POST /auth/email/verify — verifies the email OTP and binds the email to the account. */
  verifyEmailOtp: async (
    email: string,
    code: string,
  ): Promise<{ email: string; emailVerified: boolean }> => {
    const res = await request<any>({
      method: 'POST',
      url: '/auth/email/verify',
      data: { email: email.trim(), code: code.trim() },
    });
    return {
      email: typeof res?.email === 'string' ? res.email : email.trim(),
      emailVerified: Boolean(res?.email_verified ?? true),
    };
  },
};
