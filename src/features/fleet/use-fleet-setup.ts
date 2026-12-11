import { useFleetCompany, useFleetDrivers, useFleetSetupStatus } from '@/hooks/use-fleet';
import type { FleetSetupStatusDetail } from '@/lib/api/fleet';

import { documentState, isStepDone, type StepState } from '../registration/registration-steps';
import { useOnboardingStatus } from '../registration/use-registration';

export interface FleetSetupStep {
  id: 'company' | 'photo' | 'identity' | 'bank';
  title: string;
  detail: string | null;
  state: StepState;
  route: string;
}

function bankState(status: string | undefined): StepState {
  switch (status) {
    case 'VERIFIED':
      return 'verified';
    case 'PENDING':
    case 'MANUAL_REVIEW':
    case 'PROCESSING':
      return 'review';
    case 'FAILED':
    case 'REJECTED':
      return 'rejected';
    default:
      return 'todo';
  }
}

function combineIdentityState(pan: string | undefined, aadhaar: string | undefined): StepState {
  const states = [documentState(pan), documentState(aadhaar)];
  if (states.every((s) => s === 'verified')) return 'verified';
  if (states.some((s) => s === 'rejected')) return 'rejected';
  if (states.some((s) => s === 'todo')) return 'todo';
  return 'review';
}

function statusDetail(state: StepState, fallback: string, reviewText: string): string {
  if (state === 'verified') return 'Verified';
  if (state === 'review') return reviewText;
  if (state === 'rejected') return 'Needs attention · tap to re-upload';
  return fallback;
}

/**
 * Authoritative fleet owner setup checklist powered by GET /fleet/setup-status.
 * Covers company registration, owner selfie, PAN/Aadhaar verification, and payout bank account;
 * also exposes `setupStatus` (`companyComplete`, `hasVehicle`, `hasDriver`, `bankComplete`,
 * `canAddVehicle`, `canOperate`) for the setup screen and fleet dashboard.
 */
export function useFleetSetup() {
  const setupQuery = useFleetSetupStatus();
  const companyQuery = useFleetCompany();
  const driversQuery = useFleetDrivers();
  const onboardingQuery = useOnboardingStatus();

  const loading = setupQuery.isPending;
  const error = setupQuery.isError;
  const rawStatus = setupQuery.data;
  const company = companyQuery.data;
  const drivers = driversQuery.data ?? [];
  const hasDriver = drivers.length > 0;

  const setupStatus: FleetSetupStatusDetail | null = rawStatus
    ? {
        ...rawStatus,
        hasDriver,
      }
    : null;

  const steps: FleetSetupStep[] = [];
  if (setupStatus) {
    const photoStepState = documentState(setupStatus.selfie);
    const identityStepState = combineIdentityState(setupStatus.pan, setupStatus.aadhaar);
    const bankStepState = bankState(setupStatus.bank);

    steps.push(
      {
        id: 'company',
        title: 'Company details',
        detail: setupStatus.companyComplete
          ? company?.companyName || 'Company registered'
          : 'Company name and address. GSTIN is optional',
        state: setupStatus.companyComplete ? 'verified' : 'todo',
        route: '/company-details',
      },
      {
        id: 'photo',
        title: 'Profile photo',
        detail: statusDetail(
          photoStepState,
          'Take a clear selfie to verify your identity',
          'Photo is under verification',
        ),
        state: photoStepState,
        route: '/register-photo',
      },
      {
        id: 'identity',
        title: 'PAN & Aadhaar',
        detail: statusDetail(
          identityStepState,
          'Verify PAN and Aadhaar to add vehicles',
          'ID documents are under verification',
        ),
        state: identityStepState,
        route: '/register-identity',
      },
      {
        id: 'bank',
        title: 'Bank account',
        detail: statusDetail(
          bankStepState,
          'Add your primary bank account for fleet payouts',
          'Bank account is under verification',
        ),
        state: bankStepState,
        route: '/setup-bank',
      },
    );
  }

  // Company, selfie and ID must be verified; bank account must be added (or verified) to open
  // the fleet dashboard, where vehicles and drivers are managed.
  const complete =
    steps.length > 0 &&
    steps.every((s) => (s.id === 'bank' ? isStepDone(s.state) : s.state === 'verified'));
  // Highlighted: the first step the owner can still act on, not one waiting for review.
  const nextStep = steps.find((s) => !isStepDone(s.state));

  const refetch = () =>
    Promise.all([
      setupQuery.refetch(),
      companyQuery.refetch(),
      driversQuery.refetch(),
      onboardingQuery.refetch(),
    ]);

  return {
    loading,
    error,
    steps,
    complete,
    nextStepId: nextStep?.id ?? null,
    setupStatus,
    /** The owner's own driver application is approved, so Rider mode is open to them. */
    riderApproved: onboardingQuery.data?.onboardingStatus === 'APPROVED',
    refetch,
  };
}
