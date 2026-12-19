/** Requests behind driver registration. The rules that turn them into steps: registration-steps.ts. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { onboardingApi, type DocumentInput } from '@/lib/api/onboarding';
import { rejectionMessage } from '@/lib/api/rejection-reason';
import { queryKeys } from '@/lib/queries/keys';

import type { DriverDocument, FleetAssignedVehicle } from './registration-steps';

export async function fetchDriverDocuments({
  signal,
}: {
  signal?: AbortSignal;
}): Promise<DriverDocument[]> {
  const docs = await onboardingApi.listDocuments(signal);
  return (docs ?? []).map((d) => ({
    id: d.id,
    type: d.document_type,
    identifierMasked: d.identifier_masked ?? null,
    expiryDate: d.expiry_date ?? null,
    status: d.verification_status,
    rejectionReason: rejectionMessage(d.rejection_reason),
    frontUrl: d.front_url ?? null,
    backUrl: d.back_url ?? null,
    verificationSource: d.verification_source ?? null,
  }));
}

export function useDriverDocuments() {
  return useQuery({ queryKey: queryKeys.driverDocuments, queryFn: fetchDriverDocuments });
}

const ELIGIBILITY_QUERY_KEY = ['driver', 'eligibility'] as const;

/** Submits one driver document (create, upload front/back, verify), then refreshes the steps. */
export function useSubmitDriverDocument() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: DocumentInput) => onboardingApi.submitDriverDocument(input),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.driverDocuments });
      queryClient.invalidateQueries({ queryKey: queryKeys.profile });
      queryClient.invalidateQueries({ queryKey: queryKeys.onboardingStatus });
      queryClient.invalidateQueries({ queryKey: ELIGIBILITY_QUERY_KEY });
    },
  });
}

/** Starts or reuses an Easebuzz DigiLocker session for instant Aadhaar verification. */
export function useStartAadhaarDigilocker() {
  return useMutation({
    mutationFn: () => onboardingApi.startAadhaarDigilocker(),
  });
}

/** Fetches the DigiLocker outcome after the partner returns from the browser and refreshes queries. */
export function useCompleteAadhaarDigilocker() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (sessionId: string) => onboardingApi.completeAadhaarDigilocker(sessionId),
    onSuccess: (session) => {
      if (session.status === 'VERIFIED' || session.status === 'MANUAL_REVIEW') {
        queryClient.invalidateQueries({ queryKey: queryKeys.driverDocuments });
        queryClient.invalidateQueries({ queryKey: queryKeys.profile });
        queryClient.invalidateQueries({ queryKey: queryKeys.onboardingStatus });
        queryClient.invalidateQueries({ queryKey: ELIGIBILITY_QUERY_KEY });
      }
    },
  });
}

/** Instant Driving Licence verification against transport records (`POST /partner/driving-licence/lookup`). */
export function useLookupDrivingLicence() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: { dl_number: string; dob: string; consent: true }) =>
      onboardingApi.lookupDrivingLicence(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.driverDocuments });
      queryClient.invalidateQueries({ queryKey: queryKeys.profile });
      queryClient.invalidateQueries({ queryKey: queryKeys.onboardingStatus });
      queryClient.invalidateQueries({ queryKey: ELIGIBILITY_QUERY_KEY });
    },
  });
}

/** Instant Vehicle RC lookup for drivers (`POST /partner/vehicles/rc-lookup`). */
export function useLookupVehicleRc() {
  return useMutation({
    mutationFn: (data: { registration_number: string; consent: true }) =>
      onboardingApi.lookupVehicleRc(data),
  });
}

/** Instant Vehicle RC lookup for fleet owners (`POST /fleet/vehicles/rc-lookup`). */
export function useLookupFleetVehicleRc() {
  return useMutation({
    mutationFn: (data: { registration_number: string; consent: true }) =>
      onboardingApi.lookupFleetVehicleRc(data),
  });
}

export function useOnboardingStatus() {
  return useQuery({
    queryKey: queryKeys.onboardingStatus,
    queryFn: ({ signal }) => onboardingApi.getStatus(signal),
  });
}

/** Withdraws a pending fleet join request (`DELETE /partner/fleet-membership/request`, §12.9). */
export function useWithdrawFleetRequest() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => onboardingApi.withdrawFleetRequest(),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.onboardingStatus });
      void queryClient.invalidateQueries({ queryKey: queryKeys.profile });
      void queryClient.invalidateQueries({ queryKey: queryKeys.myVehicles });
      void queryClient.invalidateQueries({ queryKey: ELIGIBILITY_QUERY_KEY });
    },
  });
}

/** Partner eligibility including non-blocking compliance warnings (`GET /partner/eligibility`). */
export function usePartnerEligibility(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: ELIGIBILITY_QUERY_KEY,
    enabled: options.enabled ?? true,
    queryFn: ({ signal }) => onboardingApi.getEligibility(signal),
  });
}

/**
 * The server says how a vehicle relates to the driver (`relationship_type`); a fleet one means the
 * owner added this driver, so the driver is not asked for a vehicle of their own. The exact values
 * are not documented yet, so anything that names a fleet counts.
 */
export async function fetchFleetAssignedVehicle(): Promise<FleetAssignedVehicle | null> {
  const list = await onboardingApi.listVehicles().catch(() => []);
  const vehicle = list.find((v) => /FLEET/i.test(v.relationship_type));
  return vehicle
    ? { typeCode: vehicle.vehicle_type_code, plate: vehicle.registration_number }
    : null;
}

export function useFleetAssignedVehicle() {
  return useQuery({
    queryKey: queryKeys.fleetAssignedVehicle,
    queryFn: fetchFleetAssignedVehicle,
  });
}
