import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppImage,
  AppPressable,
  AppRefreshControl,
  AppScrollView,
  AppSpinner,
  AppText,
  AppView,
  Button,
  EmptyState,
  FocusAwareStatusBar,
  Icon,
  StatusTag,
} from '@/components/ui';
import { syncOnboardingStatus } from '@/features/auth/use-auth-store';
import {
  DriveVehiclePicker,
  FleetAttentionSection,
  FleetStatsRow,
  FleetVehiclesSection,
  JoinRequestsBanner,
} from '@/features/fleet/components';
import type { FleetVehicle } from '@/features/fleet/types';
import { useDriveVehicle } from '@/features/fleet/use-drive-vehicle';
import { useFleetStore } from '@/features/fleet/use-fleet-store';
import { RegistrationProgressCard } from '@/features/registration/components/registration-progress-card';
import { useDriverProfile, useMyVehicles, useSetOnline } from '@/hooks/use-driver';
import { useEarnings, useWallet } from '@/hooks/use-earnings';
import { useFleetCompany, useFleetVehicles } from '@/hooks/use-fleet';
import { useActiveJob, useOffers } from '@/hooks/use-jobs';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { getErrorMessage } from '@/lib/api/api-error';
import { eligibilityMessage } from '@/lib/api/eligibility-reason';
import type { DocumentAlert, DriverProfile, JobOffer, SetupStep } from '@/lib/api/models';
import { Alert } from '@/lib/app-alert';
import { canDrawOverlays, isBubbleSupported, openOverlaySettings } from '@/lib/driver-bubble';
import { greetingFor } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';
import { hideSplash, holdSplash } from '@/lib/splash';

import { ActiveDeliveryCard } from '../components/active-delivery-card';
import { DeliveryRequestCard } from '../components/delivery-request-card';
import { DriverOnlineToggle } from '../components/driver-online-toggle';
import { EarningsStrip } from '../components/earnings-strip';
import { HomeMenu } from '../components/home-menu';
import { TripTracker } from '../components/trip-tracker';

let overlayPromptShown = false;

/**
 * Android: ask once per launch for "Display over other apps", which powers the
 * floating bubble and lets new requests open over Google Maps.
 */
function askForOverlayPermission() {
  if (overlayPromptShown || !isBubbleSupported || canDrawOverlays()) return;
  overlayPromptShown = true;
  Alert.alert(
    "Don't miss requests while navigating",
    'Allow RYNO Partner to display over other apps. You will see a floating RYNO bubble on top of Google Maps, and new requests will pop up instantly.',
    [
      { text: 'Not now', style: 'cancel' },
      { text: 'Allow', onPress: openOverlaySettings },
    ],
  );
}

const STEP_LABEL: Record<SetupStep, string> = {
  vehicle: 'vehicle',
  kyc: 'KYC',
  bank: 'bank details',
};

const DOCUMENT_LABEL: Record<string, string> = {
  DRIVING_LICENCE: 'Driving licence',
  RC: 'RC',
  INSURANCE: 'Vehicle insurance',
  PUC: 'PUC certificate',
  PERMIT: 'Permit',
  FITNESS: 'Fitness certificate',
  FITNESS_CERTIFICATE: 'Fitness certificate',
};

const VEHICLE_DOCUMENT_TYPES = new Set([
  'RC',
  'INSURANCE',
  'PUC',
  'PERMIT',
  'FITNESS',
  'FITNESS_CERTIFICATE',
]);

function isVehicleDocumentAlert(alert: DocumentAlert): boolean {
  if (alert.scope === 'VEHICLE') return true;
  if (alert.scope === 'DRIVER') return false;
  if (alert.vehicleId) return true;
  return VEHICLE_DOCUMENT_TYPES.has(alert.documentType.toUpperCase());
}

function alertText(alert: DocumentAlert) {
  if (alert.message) return alert.message;
  const name = DOCUMENT_LABEL[alert.documentType] ?? alert.documentType.replace(/_/g, ' ');
  if (alert.expired) return `Your ${name} has expired. Upload a new one to go online.`;
  if (alert.daysLeft !== null)
    return `Your ${name} expires in ${alert.daysLeft} ${alert.daysLeft === 1 ? 'day' : 'days'}. Upload the new one in time.`;
  return `Your ${name} expires soon. Upload the new one in time.`;
}

/** Expiring or expired documents: routes vehicle alerts to vehicle screens and driver alerts to KYC/docs. */
function DocumentAlertsCard({
  alerts,
  fleetVehicleIds,
}: {
  alerts: DocumentAlert[];
  fleetVehicleIds: Set<string>;
}) {
  const router = useRouter();
  const anyExpired = alerts.some((a) => a.expired);

  const openAlertTarget = (alert: DocumentAlert) => {
    if (isVehicleDocumentAlert(alert)) {
      if (alert.vehicleId && fleetVehicleIds.has(alert.vehicleId)) {
        router.push({ pathname: '/vehicle-details', params: { vehicleId: alert.vehicleId } });
      } else {
        router.push('/setup-vehicle');
      }
      return;
    }
    if (alert.documentType.toUpperCase() === 'DRIVING_LICENCE') {
      router.push('/register-licence');
      return;
    }
    router.push('/registration');
  };

  return (
    <AppView
      className={`gap-2.5 rounded-2xl border p-4 shadow-card-subtle ${
        anyExpired ? 'border-danger/30 bg-danger-soft' : 'border-warning/30 bg-warning-soft'
      }`}
    >
      <AppView row className="items-center gap-2">
        <Icon name="doc.text.fill" size={16} tone={anyExpired ? 'danger' : 'warning'} />
        <AppText className="flex-1 text-label-sm font-bold text-foreground">
          {anyExpired ? 'Document expired' : 'Document expiring soon'}
        </AppText>
      </AppView>
      {alerts.map((alert) => {
        const key = `${alert.documentId ?? alert.documentType}-${alert.vehicleId ?? 'driver'}`;
        return (
          <AppPressable
            key={key}
            onPress={() => openAlertTarget(alert)}
            accessibilityRole="button"
            className="flex-row items-center gap-2 rounded-xl border border-divider bg-surface px-3 py-2.5 active:bg-surface-muted"
          >
            <AppView className="flex-1">
              <AppText className="text-paragraph-sm font-medium text-foreground-secondary">
                {alertText(alert)}
              </AppText>
              <AppText className="mt-0.5 text-label-xs font-bold text-brand">
                {isVehicleDocumentAlert(alert)
                  ? 'Update vehicle document'
                  : 'Update driver document'}
              </AppText>
            </AppView>
            <Icon name="chevron.right" size={14} tone="icon-subtle" />
          </AppPressable>
        );
      })}
    </AppView>
  );
}

/**
 * Crisp in-place Pre-KYC verification status card shown on Home instead of hard-redirecting
 * unapproved drivers out of Home.
 */
function PreKycStatusCard({ profile }: { profile: DriverProfile }) {
  const router = useRouter();
  const { t } = useTranslation();
  const { status, rejectionReason, canSubmit } = profile.onboarding;

  const isRejected = status === 'rejected';
  const isUnderReview = status === 'submitted';

  const badgeText = isRejected ? 'Action needed' : isUnderReview ? 'Under review' : 'Pending setup';
  const title = isRejected
    ? t('home.rejectedTitle')
    : isUnderReview
      ? t('home.underReviewTitle')
      : t('home.completeSetupTitle');
  const subtitle = isRejected
    ? (rejectionReason ?? 'Please review the flagged documents and upload clear replacements.')
    : isUnderReview
      ? t('home.underReviewSubtitle')
      : profile.pendingSteps.length > 0
        ? `Complete your ${profile.pendingSteps.map((s) => STEP_LABEL[s]).join(', ')} to start accepting deliveries.`
        : canSubmit
          ? 'All documents are uploaded. Submit your application for verification.'
          : 'Complete your verification steps to go online.';
  const ctaLabel = isRejected
    ? 'Fix documents'
    : isUnderReview
      ? 'View documents'
      : t('home.completeSetupAction');

  const containerStyle = isRejected
    ? 'border-danger/30 bg-danger-soft'
    : isUnderReview
      ? 'border-warning/30 bg-warning-soft'
      : 'border-brand-border bg-brand-soft';

  return (
    <AppView className={`gap-3 rounded-3xl border p-4 shadow-card-subtle ${containerStyle}`}>
      <AppView row className="items-start justify-between gap-3">
        <AppView className="min-w-0 flex-1 gap-1.5">
          <StatusTag
            label={badgeText}
            tone={isRejected ? 'danger' : isUnderReview ? 'warning' : 'brand'}
            emphasis="solid"
          />
          <AppText className="text-label-lg font-bold text-foreground">{title}</AppText>
          <AppText className="text-paragraph-sm text-foreground-secondary">{subtitle}</AppText>
        </AppView>
        <AppView className="size-11 items-center justify-center rounded-2xl border border-divider bg-surface shadow-card-subtle">
          <Icon
            name={isRejected ? 'exclamationmark.triangle.fill' : 'checkmark.shield.fill'}
            size={20}
            tone={isRejected ? 'danger' : isUnderReview ? 'warning' : 'brand'}
          />
        </AppView>
      </AppView>

      <Button
        variant={isRejected ? 'primary' : isUnderReview ? 'outline' : 'primary'}
        size="md"
        shape="pill"
        label={ctaLabel}
        onPress={() => router.push('/registration')}
      />
    </AppView>
  );
}

export function DriverHomeScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const [menuOpen, setMenuOpen] = useState(false);
  const insets = useSafeAreaInsets();
  const { refreshing, refresh } = usePullToRefresh();

  const profileQuery = useDriverProfile();
  const profile = profileQuery.data;
  // Keep the launch splash up instead of a full-screen spinner until the profile is in.
  const profileSettled = profile != null || profileQuery.isError;
  useEffect(() => {
    if (profileSettled) hideSplash();
    else holdSplash();
  }, [profileSettled]);

  const activeJobQuery = useActiveJob();
  const activeJob = activeJobQuery.data ?? null;
  const offersQuery = useOffers(Boolean(profile?.isOnline) && !activeJob);
  const offers = offersQuery.data ?? [];
  const todayQuery = useEarnings('today');
  const walletQuery = useWallet();
  const setOnline = useSetOnline();

  // Fleet Owner & Multi-Vehicle state
  const dashboardRole = useFleetStore((s) => s.dashboardRole);
  const fleetVehiclesQuery = useFleetVehicles();
  const { data: vehicles = [] } = fleetVehiclesQuery;
  const { assigningVehicleId, driveVehicle, driveOwnVehicle } = useDriveVehicle();
  // All vehicles linked to this driver (personal + assigned), enabling active-vehicle switching
  // for BOTH fleet owners and independent drivers with 2+ personal vehicles.
  const myVehiclesQuery = useMyVehicles({ enabled: dashboardRole === 'driver' });
  const myVehicles = myVehiclesQuery.data ?? [];
  const fleetVehicleIds = new Set(vehicles.map((v) => v.id));
  const ownVehicles = myVehicles.filter(
    (v) => !fleetVehicleIds.has(v.id) && v.assignment_status === 'ACTIVE',
  );
  const [showVehiclePicker, setShowVehiclePicker] = useState(false);
  const fleetCompanyQuery = useFleetCompany();
  const { data: company } = fleetCompanyQuery;

  // Keep saved onboarding status synced with the profile without hard-redirecting out of Home.
  useEffect(() => {
    if (dashboardRole !== 'driver' || !profile) return;
    syncOnboardingStatus(profile.onboarding.status);
  }, [dashboardRole, profile]);

  if (!profile) {
    return (
      <AppView className="flex-1 items-center justify-center bg-background p-6">
        {profileQuery.isError ? (
          <EmptyState
            icon="exclamationmark.triangle.fill"
            title="Could not load profile"
            description={getErrorMessage(profileQuery.error)}
            actionLabel="Retry"
            onAction={() => void profileQuery.refetch()}
          />
        ) : (
          <AppSpinner size="large" />
        )}
      </AppView>
    );
  }

  const isPreKyc = profile.onboarding.status !== 'approved';
  const isDriverMode = dashboardRole === 'driver';
  const canSwitchVehicle = isDriverMode && (vehicles.length > 0 || ownVehicles.length >= 2);

  const blockedReason = profile.canGoOnline
    ? null
    : profile.onboarding.status === 'approved'
      ? (eligibilityMessage(profile.onboarding.blockers, {
          fleetVehicle: profile.vehicle?.isFleet === true,
        }) ?? 'You cannot go online right now. Contact support.')
      : profile.pendingSteps.length > 0
        ? `Complete your ${profile.pendingSteps.map((s) => STEP_LABEL[s]).join(', ')} to go online`
        : profile.onboarding.status === 'in_progress'
          ? 'Submit your application for review to go online.'
          : profile.onboarding.status === 'rejected'
            ? (profile.onboarding.rejectionReason ?? 'Your application needs changes.')
            : 'Your application is being reviewed. You can go online once it is approved.';

  const handleToggle = (next: boolean) => {
    if (next && !profile.canGoOnline) {
      Alert.alert('Finish setup first', blockedReason ?? undefined);
      return;
    }
    setOnline.mutate(next, {
      onSuccess: (updated) => {
        if (updated.isOnline) askForOverlayPermission();
      },
      onError: (error) => Alert.alert('Could not update status', getErrorMessage(error)),
    });
  };

  const openOffer = (offer: JobOffer) =>
    router.push({ pathname: '/incoming-job', params: { offerId: offer.id } });

  const firstName =
    profile.name.trim().split(/\s+/)[0] ||
    (company?.ownerName ? company.ownerName.trim().split(/\s+/)[0] : 'Partner');

  // The vehicle the owner is assigned to as its driver.
  const activeDriverVehicle = vehicles.find((v) => v.driver?.isOwnerSelf);

  // Fleet Owner mode is about the company, not the vehicle the owner rides as a driver.
  const vehicleSubtitle = !isDriverMode
    ? company?.companyName || 'Fleet Owner'
    : profile.vehicle
      ? `${profile.vehicle.vehicleTypeName} · ${profile.vehicle.plateNumber}`
      : activeDriverVehicle
        ? `${activeDriverVehicle.vehicleTypeName} · ${activeDriverVehicle.plateNumber}`
        : 'No vehicle assigned';

  const handleSwitchActiveVehicle = () => {
    if (profile.isOnline || activeJob) {
      Alert.alert(
        'Go offline first',
        'Finish your delivery and go offline before switching to another vehicle.',
      );
      return;
    }
    setShowVehiclePicker(true);
  };

  const handleDriveVehicle = async (vehicle: FleetVehicle) => {
    if (await driveVehicle(vehicle)) setShowVehiclePicker(false);
  };

  const handleDriveOwnVehicle = async (vehicleId: string) => {
    if (await driveOwnVehicle(vehicleId)) setShowVehiclePicker(false);
  };

  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />

      {/* Header bar — two-tier greeting + partner name wraps & scales cleanly on all font sizes */}
      <AppView
        style={{ paddingTop: Math.max(insets.top, 12) + 6 }}
        className="z-20 bg-background px-5 pb-3"
      >
        <AppView row className="items-center justify-between">
          <AppPressable
            onPress={() => setMenuOpen(true)}
            accessibilityLabel="Open menu"
            className="mr-3 size-10 items-center justify-center rounded-full border border-divider bg-surface shadow-card-subtle active:bg-surface-muted"
          >
            <Icon name="line.3.horizontal" size={20} tone="icon-strong" />
          </AppPressable>
          <AppView className="min-w-0 flex-1 pr-3">
            <AppText className="text-label-xs font-semibold text-muted" numberOfLines={1}>
              {greetingFor()},
            </AppText>
            <AppText
              className="text-heading-sm font-extrabold tracking-tight text-foreground"
              numberOfLines={2}
              adjustsFontSizeToFit
              minimumFontScale={0.8}
            >
              {firstName}
            </AppText>
            <AppPressable
              onPress={handleSwitchActiveVehicle}
              disabled={!canSwitchVehicle}
              accessibilityRole={canSwitchVehicle ? 'button' : 'text'}
              accessibilityLabel={
                canSwitchVehicle ? `Switch active vehicle: ${vehicleSubtitle}` : undefined
              }
              className="mt-0.5 flex-row items-center gap-1.5"
            >
              <AppText className="text-paragraph-sm font-medium text-muted" numberOfLines={1}>
                {vehicleSubtitle}
              </AppText>
              {canSwitchVehicle ? <Icon name="chevron.down" size={13} tone="brand" /> : null}
            </AppPressable>
          </AppView>

          <AppPressable
            onPress={() => router.push('/support')}
            accessibilityLabel="Help and support"
            className="size-10 items-center justify-center rounded-full border border-divider bg-surface shadow-card-subtle active:bg-surface-muted"
          >
            <Icon name="questionmark.circle" size={20} tone="icon-strong" />
          </AppPressable>
        </AppView>
      </AppView>

      <AppScrollView
        showsVerticalScrollIndicator={false}
        contentContainerClassName="gap-4 px-4 pb-6 pt-1"
        refreshControl={
          <AppRefreshControl
            refreshing={refreshing}
            onRefresh={() =>
              void refresh(async () => {
                await Promise.all([
                  profileQuery.refetch({ throwOnError: true }),
                  activeJobQuery.refetch({ throwOnError: true }),
                  ...(profile.isOnline && !activeJob
                    ? [offersQuery.refetch({ throwOnError: true })]
                    : []),
                  ...(isDriverMode ? [myVehiclesQuery.refetch({ throwOnError: true })] : []),
                  todayQuery.refetch({ throwOnError: true }),
                  walletQuery.refetch({ throwOnError: true }),
                  ...(dashboardRole === 'owner'
                    ? [
                        fleetVehiclesQuery.refetch({ throwOnError: true }),
                        fleetCompanyQuery.refetch({ throwOnError: true }),
                      ]
                    : []),
                ]);
              })
            }
          />
        }
      >
        {isDriverMode ? (
          /* ================= DRIVER MODE ================= */
          <>
            {isPreKyc ? <PreKycStatusCard profile={profile} /> : null}

            <DriverOnlineToggle
              isOnline={profile.isOnline}
              onToggle={handleToggle}
              blockedReason={blockedReason}
              busy={setOnline.isPending}
            />

            {activeJob ? <ActiveDeliveryCard job={activeJob} /> : null}

            {profile.isOnline && !activeJob ? (
              offers.length > 0 ? (
                <AppView className="gap-2.5">
                  <AppView row className="items-center justify-between px-1">
                    <AppText className="text-label-lg font-bold text-foreground">
                      {offers.length > 1
                        ? t('offer.newRequests', { count: offers.length })
                        : 'New delivery request'}
                    </AppText>
                    {offers.length > 1 ? (
                      <AppPressable
                        onPress={() => openOffer(offers[0])}
                        accessibilityRole="button"
                        hitSlop={8}
                      >
                        <AppText className="text-label-sm font-bold text-brand">View all</AppText>
                      </AppPressable>
                    ) : null}
                  </AppView>
                  {offers.map((offer) => (
                    <DeliveryRequestCard
                      key={offer.id}
                      offer={offer}
                      compact={offers.length > 1}
                      onOpen={openOffer}
                    />
                  ))}
                </AppView>
              ) : (
                <AppView className="items-center justify-center rounded-2xl border border-dashed border-border bg-surface p-6 shadow-card-subtle">
                  <AppSpinner />
                  <AppText className="mt-3 text-label-sm font-bold text-foreground">
                    {t('home.waitingForOrders')}
                  </AppText>
                  <AppText className="mt-1 text-center text-paragraph-xs text-muted">
                    Keep the app open. New requests appear here and ring on screen.
                  </AppText>
                </AppView>
              )
            ) : null}

            <EarningsStrip
              earningsToday={todayQuery.data?.totalEarnings}
              tripsToday={todayQuery.data?.trips}
              walletBalance={walletQuery.data?.balance}
            />

            <TripTracker completedTrips={profile.lifetimeTrips} performance={profile.performance} />

            {profile.documentAlerts.length > 0 ? (
              <DocumentAlertsCard
                alerts={profile.documentAlerts}
                fleetVehicleIds={fleetVehicleIds}
              />
            ) : null}

            {!isPreKyc && !profile.canGoOnline ? (
              <RegistrationProgressCard profile={profile} />
            ) : null}
          </>
        ) : (
          /* ================= FLEET OWNER MODE ================= */
          <>
            <JoinRequestsBanner />

            <FleetStatsRow
              vehiclesCount={vehicles.length}
              onPressVehicles={() => router.push('/driver-profile')}
            />

            {vehicles.length === 0 ? (
              <FleetVehiclesSection />
            ) : (
              <FleetAttentionSection vehicles={vehicles} />
            )}
          </>
        )}

        {/* Hero Banner */}
        <AppView className="relative overflow-hidden rounded-3xl bg-brand p-5 shadow-hero-card">
          <AppView className="max-w-[62%]">
            <AppText className="text-label-md font-bold text-brand-foreground/90">
              Delivering More
            </AppText>
            <AppText className="mt-0.5 text-heading-md font-extrabold text-brand-foreground">
              Worrying{'\n'}Less.
            </AppText>
          </AppView>
          <AppImage
            source={require('../../../../assets/images/HeroTruck.png')}
            style={{ position: 'absolute', bottom: -10, right: -15, width: 170, height: 135 }}
            contentFit="contain"
          />
        </AppView>
      </AppScrollView>

      <HomeMenu visible={menuOpen} onClose={() => setMenuOpen(false)} />

      <DriveVehiclePicker
        visible={showVehiclePicker}
        vehicles={vehicles}
        assigningVehicleId={assigningVehicleId}
        title="Switch vehicle"
        subtitle="New delivery requests will be for the vehicle you choose."
        onSelect={handleDriveVehicle}
        activeVehicleId={profile.vehicle?.id ?? null}
        ownVehicles={ownVehicles}
        onSelectOwn={handleDriveOwnVehicle}
        onAddVehicle={() => {
          setShowVehiclePicker(false);
          router.push('/setup-vehicle');
        }}
        onClose={() => setShowVehiclePicker(false)}
      />
    </AppView>
  );
}
