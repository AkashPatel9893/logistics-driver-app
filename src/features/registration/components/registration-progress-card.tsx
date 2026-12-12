import { useRouter } from 'expo-router';

import { AppPressable, AppText, AppView, Icon } from '@/components/ui';
import { useVehicleTypes } from '@/hooks/use-driver';
import { eligibilityMessage, eligibilityMessages } from '@/lib/api/eligibility-reason';
import type { DriverProfile } from '@/lib/api/models';

import { StepStatusIcon } from './step-row';
import {
  buildRegistrationSteps,
  isStepBlocking,
  isStepDone,
  snapshotFromProfile,
} from '../registration-steps';
import {
  useDriverDocuments,
  useFleetAssignedVehicle,
  usePartnerEligibility,
} from '../use-registration';
import { useRegistrationStore } from '../use-registration-store';

/** Home card for a driver who cannot go online yet: progress plus a link to the Documents screen. */
export function RegistrationProgressCard({ profile }: { profile: DriverProfile }) {
  const router = useRouter();
  const { data: docs } = useDriverDocuments();
  const { data: vehicleTypes = [] } = useVehicleTypes();
  const { data: fleetVehicle = null } = useFleetAssignedVehicle();
  const { data: eligibility } = usePartnerEligibility();
  const pickedTypeId = useRegistrationStore((s) => s.vehicleTypeId);
  const fleetDriver = useRegistrationStore((s) => s.fleetDriver);
  const steps = buildRegistrationSteps(
    snapshotFromProfile(profile),
    docs,
    vehicleTypes,
    pickedTypeId,
    fleetDriver,
    fleetVehicle,
  );
  const blockingSteps = steps.filter(isStepBlocking);
  const done = blockingSteps.filter((s) => isStepDone(s.state)).length;
  const next = blockingSteps.find((s) => !isStepDone(s.state));
  const { onboarding } = profile;

  const warningMessages = eligibilityMessages(eligibility?.warnings ?? [], {
    fleetVehicle: profile.vehicle?.isFleet === true,
  });

  // Approved but blocked: say what blocks it, not "under verification".
  const blocked =
    onboarding.status === 'approved'
      ? (eligibilityMessage(onboarding.blockers, {
          fleetVehicle: profile.vehicle?.isFleet === true,
        }) ?? 'You cannot go online right now. Contact support.')
      : null;

  const headline = blocked
    ? "You can't go online yet"
    : onboarding.status === 'rejected'
      ? 'Some documents need changes'
      : onboarding.status === 'submitted'
        ? 'Documents under verification'
        : next
          ? 'Complete your registration'
          : onboarding.canSubmit
            ? 'Ready to submit'
            : 'Documents under verification';
  const body = blocked
    ? blocked
    : onboarding.status === 'rejected'
      ? (onboarding.rejectionReason ?? 'Fix the marked documents and submit again.')
      : onboarding.status === 'submitted'
        ? 'This may take up to 24 hours. You can go online once approved.'
        : next
          ? `Next: ${next.title}`
          : onboarding.canSubmit
            ? 'All documents are uploaded. Submit your application for review.'
            : 'This may take up to 24 hours.';

  return (
    <AppPressable
      onPress={() => router.push('/registration')}
      pressScale={0.98}
      accessibilityRole="button"
      className="gap-3 rounded-[24px] border border-divider bg-surface p-4 shadow-card-subtle"
    >
      <AppView row className="items-start gap-3">
        <AppView className="h-12 w-12 items-center justify-center rounded-2xl bg-brand-soft">
          <Icon name="doc.text.fill" size={22} tone="brand" />
        </AppView>
        <AppView className="flex-1">
          <AppText className="text-label-md font-extrabold text-foreground">{headline}</AppText>
          <AppText className="mt-0.5 text-label-sm text-muted" numberOfLines={blocked ? 4 : 2}>
            {body}
          </AppText>
        </AppView>
        <AppText className="text-label-sm font-bold text-brand">
          {done}/{blockingSteps.length}
        </AppText>
      </AppView>

      {warningMessages.length > 0 ? (
        <AppView
          row
          className="items-start gap-2 rounded-2xl border border-warning/25 bg-warning-soft px-3 py-2"
        >
          <Icon name="exclamationmark.triangle.fill" size={14} tone="warning" />
          <AppText className="flex-1 text-paragraph-xs font-medium text-warning">
            {warningMessages[0]}
          </AppText>
        </AppView>
      ) : null}

      <AppView row className="gap-1.5">
        {blockingSteps.map((s) => (
          <AppView
            key={s.id}
            className={`h-1.5 flex-1 rounded-full ${
              s.state === 'rejected'
                ? 'bg-danger'
                : s.state === 'verified' || s.state === 'selected'
                  ? 'bg-success'
                  : s.state === 'review'
                    ? 'bg-warning'
                    : 'bg-border'
            }`}
          />
        ))}
      </AppView>

      <AppView row className="items-center justify-between rounded-full bg-brand px-4 py-2.5">
        <AppView row className="gap-2">
          {next ? null : <StepStatusIcon state="review" />}
          <AppText className="text-label-sm font-bold text-brand-foreground">
            {next ? 'Continue registration' : 'View documents'}
          </AppText>
        </AppView>
        <Icon name="chevron.right" size={16} tone="brand-foreground" />
      </AppView>
    </AppPressable>
  );
}
