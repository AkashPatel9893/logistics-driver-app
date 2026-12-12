import { useRouter } from 'expo-router';
import { switchDashboardRole } from '@/features/fleet/switch-role';
import { useEffect, useState } from 'react';

import { Alert } from '@/lib/app-alert';

import {
  ActionPill,
  AppPressable,
  AppRefreshControl,
  AppScrollView,
  AppSpinner,
  AppText,
  AppView,
  Button,
  FocusAwareStatusBar,
  Icon,
  SectionLabel,
  type IconName,
} from '@/components/ui';
import { cn } from '@/lib/cn';
import {
  logOut,
  refreshOnboardingStatus,
  syncOnboardingStatus,
} from '@/features/auth/use-auth-store';
import { useFleetCompany } from '@/hooks/use-fleet';
import { SetupScreenLayout } from '@/features/driver/components/setup-screen-layout';
import { useSubmitOnboarding, useVehicleTypes } from '@/hooks/use-driver';
import { ApiError, getErrorMessage } from '@/lib/api/api-error';
import { eligibilityMessages } from '@/lib/api/eligibility-reason';

import { StepRow } from '../components';
import {
  buildRegistrationSteps,
  isStepBlocking,
  isStepDone,
  snapshotFromStatus,
  type RegistrationStep,
} from '../registration-steps';
import {
  useDriverDocuments,
  useFleetAssignedVehicle,
  useOnboardingStatus,
  usePartnerEligibility,
} from '../use-registration';
import { usePermissionStatus } from '../use-permission-status';
import { useRegistrationStore } from '../use-registration-store';
import { useAutoStartStep } from '../use-auto-start-step';

/** What each step is about, shown in its icon tile. */
const STEP_ICON: Record<string, IconName> = {
  'vehicle-type': 'car.fill',
  licence: 'person.text.rectangle',
  photo: 'camera.fill',
  vehicle: 'box.truck.fill',
  identity: 'creditcard',
  bank: 'banknote',
};

/** Under the title while there is nothing more specific to say (the status pill says the rest). */
const STEP_HINT: Record<string, string> = {
  licence: 'Front photo of your licence',
  photo: 'A clear photo of your face',
  vehicle: 'Vehicle number, RC, insurance and PUC',
  identity: 'PAN card and Aadhaar card',
  bank: 'For your trip payouts',
};
// The bare status words the step list used as details: the pill shows these now.
const STATUS_WORDS = new Set(['Selected', 'Verified', 'Under verification…', 'Needs re-upload']);

/** The driver's registration checklist: one row per document, each with its own status. */
export function RegistrationHubScreen() {
  const router = useRouter();
  // Only the onboarding status, eligibility warnings, and documents: light requests, not the full profile.
  const statusQuery = useOnboardingStatus();
  const docsQuery = useDriverDocuments();
  const eligibilityQuery = usePartnerEligibility();
  const { data: vehicleTypes = [] } = useVehicleTypes();
  const { data: fleetVehicle = null } = useFleetAssignedVehicle();
  const pickedTypeId = useRegistrationStore((s) => s.vehicleTypeId);
  const fleetDriver = useRegistrationStore((s) => s.fleetDriver);
  const submit = useSubmitOnboarding();
  const permissionStatus = usePermissionStatus();
  // A fleet owner who switched to Rider lands here (their own driver application isn't approved):
  // give them a way back to the fleet dashboard instead of trapping them in driver onboarding.
  const { data: company } = useFleetCompany();
  const isFleetOwner = company?.isRegistered === true;
  const backToFleet = () => {
    switchDashboardRole('owner');
    router.replace('/home');
  };
  // Pull down to check whether documents have been verified since.
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        statusQuery.refetch(),
        docsQuery.refetch(),
        eligibilityQuery.refetch(),
        permissionStatus.refresh(),
        refreshOnboardingStatus(),
      ]);
    } finally {
      setRefreshing(false);
    }
  };
  const snapshot = statusQuery.data ? snapshotFromStatus(statusQuery.data) : null;
  const onboardingStatus = snapshot?.onboarding.status;
  // Once approved, the app opens on Home again (see the tabs layout).
  useEffect(() => {
    if (onboardingStatus) syncOnboardingStatus(onboardingStatus);
  }, [onboardingStatus]);

  const steps = snapshot
    ? buildRegistrationSteps(
        snapshot,
        docsQuery.data,
        vehicleTypes,
        pickedTypeId,
        fleetDriver,
        fleetVehicle,
      )
    : [];
  const blockingSteps = steps.filter(isStepBlocking);
  const nextStep = blockingSteps.find((s) => !isStepDone(s.state));
  const warningMessages = eligibilityMessages(eligibilityQuery.data?.warnings ?? [], {
    fleetVehicle: Boolean(fleetVehicle) || snapshot?.isFleetAssigned === true,
  });
  // Right after sign-up the first pending step opens by itself.
  const holding = useAutoStartStep(snapshot !== null && !docsQuery.isPending, nextStep?.route);

  // About to open the first step: a plain spinner, without the Documents header, so sign-up goes
  // from Driver details to that step with no other screen showing in between.
  if (holding && !statusQuery.isError) {
    return (
      <AppView className="flex-1 items-center justify-center bg-background">
        <FocusAwareStatusBar />
        <AppSpinner size="large" />
      </AppView>
    );
  }

  // Spinner while loading.
  if (!snapshot || holding) {
    return (
      <SetupScreenLayout title="Documents" subtitle="Driver registration">
        <AppView className="flex-1 items-center justify-center p-6">
          {statusQuery.isError ? (
            <>
              <AppText className="text-center text-label-md text-muted">
                {getErrorMessage(statusQuery.error)}
              </AppText>
              <Button label="Retry" className="mt-4" onPress={() => statusQuery.refetch()} />
            </>
          ) : (
            <AppSpinner size="large" />
          )}
        </AppView>
      </SetupScreenLayout>
    );
  }

  const doneCount = blockingSteps.filter((s) => isStepDone(s.state)).length;
  const { onboarding } = snapshot;
  const allSubmitted = !nextStep;
  // While steps are left: a count and a bar; the next step's row (Start) is the way in.
  const inProgress = onboarding.status === 'in_progress' && !allSubmitted;

  const banner =
    onboarding.status === 'approved'
      ? {
          title: 'You are approved',
          body: 'All set. Go online from Home to start taking trips.',
          className: 'border border-success/25 bg-success-soft',
          icon: 'checkmark.shield.fill' as const,
          iconTone: 'success' as const,
        }
      : onboarding.status === 'rejected'
        ? {
            title: 'Some documents need changes',
            body: onboarding.rejectionReason ?? 'Fix the steps marked below and submit again.',
            className: 'border border-danger-border bg-danger-soft',
            icon: 'exclamationmark.triangle.fill' as const,
            iconTone: 'danger' as const,
          }
        : onboarding.status === 'in_progress' && allSubmitted && onboarding.canSubmit
          ? {
              // Nothing is with the team until the driver submits: don't ask them to wait.
              title: 'Ready to submit',
              body: 'All steps are done. Tap Submit for review below to send your application.',
              className: 'border border-brand-border bg-brand-soft',
              icon: 'doc.text.fill' as const,
              iconTone: 'brand' as const,
            }
          : onboarding.status === 'submitted' || allSubmitted
            ? {
                title: 'Documents under verification',
                body: 'This may take up to 24 hours. Please wait!',
                className: 'border border-brand-border bg-brand-soft',
                icon: 'clock' as const,
                iconTone: 'brand' as const,
              }
            : {
                title: 'Complete your registration',
                body: 'Finish each step to start driving with RYNO.',
                className: 'border border-brand-border bg-brand-soft',
                icon: 'doc.text.fill' as const,
                iconTone: 'brand' as const,
              };

  // Every step opens its screen, showing what was sent (to look at or update) once submitted.
  // A submitted profile photo opens Profile information (photo + details), not the camera.
  const openStep = (step: RegistrationStep) => {
    if (step.id === 'photo' && step.state !== 'todo') router.push('/register-photo');
    else router.push(step.route);
  };

  const handleSubmit = () =>
    Alert.alert(
      'Submit your application?',
      'By submitting you accept the RYNO partner agreement. Our team will review your documents.',
      [
        { text: 'Not yet', style: 'cancel' },
        {
          text: 'Accept and submit',
          onPress: () =>
            submit.mutate(undefined, {
              onError: (error) =>
                // The app sends a fixed agreement version; the backend refuses an old one.
                error instanceof ApiError && error.code === 'AGREEMENT_VERSION_MISMATCH'
                  ? Alert.alert(
                      'Update the app',
                      'The partner agreement has changed. Update the Ryno Partner app, then submit again.',
                    )
                  : Alert.alert('Could not submit', getErrorMessage(error)),
            }),
        },
      ],
    );

  // Clears the stack first: replacing only the top screen left the earlier copies of Home and
  // Documents underneath, adding another each time.
  const goHome = () => {
    if (router.canDismiss()) router.dismissAll();
    router.replace('/home');
  };

  const handleLogOut = () =>
    Alert.alert('Log out?', 'Your uploaded documents stay saved. Log in again to continue.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Log out',
        style: 'destructive',
        onPress: () => {
          logOut();
          router.replace('/');
        },
      },
    ]);

  const helpButton = (
    <ActionPill
      label="Help"
      icon="questionmark.circle"
      variant="muted"
      size="sm"
      onPress={() => router.push('/support')}
    />
  );

  return (
    <SetupScreenLayout title="Documents" subtitle="Driver registration" right={helpButton}>
      <AppScrollView
        contentContainerClassName="gap-3 px-5 pb-16 pt-4"
        showsVerticalScrollIndicator={false}
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={handleRefresh} />}
      >
        {isFleetOwner ? (
          <AppView className="gap-3 rounded-3xl border border-divider bg-surface p-4 shadow-card-subtle">
            <AppView row className="items-start gap-3">
              <Icon name="building.2" size={22} tone="brand" />
              <AppText className="flex-1 text-paragraph-sm text-foreground-secondary">
                <AppText className="font-bold text-foreground">Rider mode.</AppText> To drive trips
                yourself, finish these steps. Your fleet keeps working meanwhile.
              </AppText>
            </AppView>
            <Button
              variant="outline"
              label="Back to Fleet dashboard"
              onPress={backToFleet}
              size="md"
              textClassName="font-bold"
            />
          </AppView>
        ) : null}

        <AppView className={cn('gap-3 rounded-3xl p-5', banner.className)}>
          <AppView row className="items-start gap-3">
            {inProgress ? null : <Icon name={banner.icon} size={26} tone={banner.iconTone} />}
            <AppView className="flex-1">
              <AppText className="text-label-lg font-extrabold text-foreground">
                {banner.title}
              </AppText>
              <AppText className="mt-1 text-paragraph-sm text-foreground-secondary">
                {banner.body}
              </AppText>
            </AppView>
            {inProgress ? (
              <AppText className="text-label-md font-extrabold text-brand">
                {doneCount}/{blockingSteps.length}
              </AppText>
            ) : null}
          </AppView>
          {inProgress ? (
            <AppView row className="gap-1.5">
              {blockingSteps.map((s) => (
                <AppView
                  key={s.id}
                  className={cn(
                    'h-1.5 flex-1 rounded-full',
                    s.state === 'rejected'
                      ? 'bg-danger'
                      : s.state === 'verified' || s.state === 'selected'
                        ? 'bg-success'
                        : s.state === 'review'
                          ? 'bg-warning'
                          : 'bg-border-strong/50',
                  )}
                />
              ))}
            </AppView>
          ) : null}
        </AppView>

        {warningMessages.length > 0 ? (
          <AppView className="gap-2 rounded-2xl border border-warning/30 bg-warning-soft p-4">
            <AppView row className="items-center gap-2">
              <Icon name="exclamationmark.triangle.fill" size={16} tone="warning" />
              <AppText className="text-label-sm font-extrabold text-warning">
                Upcoming requirement
              </AppText>
            </AppView>
            {warningMessages.map((msg) => (
              <AppText key={msg} className="text-paragraph-xs text-foreground-secondary">
                • {msg}
              </AppText>
            ))}
          </AppView>
        ) : null}

        <SectionLabel className="mb-0 mt-3 px-1">Your steps</SectionLabel>
        {steps.map((step) => {
          // "Vehicle - 2 Wheeler" reads as a heading plus the choice.
          const typeName =
            step.id === 'vehicle-type' ? /^Vehicle - (.+)$/.exec(step.title)?.[1] : null;
          return (
            <StepRow
              key={step.id}
              title={typeName ? 'Vehicle type' : step.title}
              detail={
                typeName ??
                (step.detail && !STATUS_WORDS.has(step.detail)
                  ? step.detail
                  : (STEP_HINT[step.id] ?? null))
              }
              icon={STEP_ICON[step.id]}
              state={step.state}
              optional={step.optional}
              blocking={step.blocking}
              highlighted={step.id === nextStep?.id}
              onPress={() => openStep(step)}
            />
          );
        })}

        <StepRow
          title="Permissions"
          detail={
            permissionStatus.allGranted
              ? 'All allowed'
              : permissionStatus.total > 0
                ? `${permissionStatus.grantedCount} of ${permissionStatus.total} allowed`
                : 'Location and camera access'
          }
          icon="location"
          state={permissionStatus.allGranted ? 'selected' : 'todo'}
          onPress={() => router.push('/register-permissions')}
        />

        {onboarding.status === 'approved' ? (
          <Button
            variant="brand"
            label="Go to Home"
            className="mt-3"
            onPress={goHome}
            size="lg"
            textClassName="font-extrabold text-label-md"
          />
        ) : null}

        {onboarding.canSubmit && allSubmitted ? (
          <Button
            variant="brand"
            label="Submit for review"
            className="mt-3"
            loading={submit.isPending}
            onPress={handleSubmit}
            size="lg"
            textClassName="font-extrabold text-label-md"
          />
        ) : null}

        <AppView row className="mt-3 items-center justify-center gap-1.5">
          <Icon name="lock.fill" size={13} tone="icon-subtle" />
          <AppText className="text-label-xs text-muted">
            Your documents are encrypted and only used for verification.
          </AppText>
        </AppView>

        <AppPressable onPress={handleLogOut} className="mt-2 self-center px-4 py-2">
          <AppText className="text-label-sm font-semibold text-muted underline">Log out</AppText>
        </AppPressable>
      </AppScrollView>
    </SetupScreenLayout>
  );
}
