import { useState } from 'react';
import { Share, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppImage,
  AppRefreshControl,
  AppScrollView,
  AppSpinner,
  AppText,
  AppView,
  Avatar,
  Button,
  EmptyState,
  StatusTag,
} from '@/components/ui';
import { useAuthStore } from '@/features/auth/use-auth-store';
import { readSubmittedPhoto } from '@/features/registration/drafts';
import { useDriverProfile } from '@/hooks/use-driver';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { formatPhone } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

import { SetupScreenLayout } from '../components/setup-screen-layout';

function Field({ label, value }: { label: string; value: string }) {
  // Two columns, or one per row on a narrow screen (largest display size), so a plate number or
  // phone number is never split mid-way.
  const narrow = useWindowDimensions().width < 360;
  return (
    <AppView className={narrow ? 'w-full gap-0.5' : 'min-w-[45%] flex-1 gap-0.5'}>
      <AppText className="text-label-xs font-semibold text-muted">{label}</AppText>
      <AppText className="text-label-md font-bold text-foreground">{value}</AppText>
    </AppView>
  );
}

/** Month and year, or null when there is no usable date (the row is then left out). */
function memberSince(iso: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? null
    : date.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

/** The driver's Ryno ID: who they are, what they drive and whether the admin has approved them. */
export function DriverIdCardScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { data: profile, isLoading, isError, refetch } = useDriverProfile();
  const user = useAuthStore((s) => s.user);
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);

  const approved = profile?.onboarding.status === 'approved';
  const partnerSince = memberSince(profile?.joinedAt ?? null);

  const { refreshing, refresh } = usePullToRefresh();
  const onRefresh = () => void refresh(() => Promise.all([refetch({ throwOnError: true })]));

  const formattedMobile = formatPhone(user?.phone || profile?.phone) || '—';
  const localPhoto = readSubmittedPhoto('profile.photo');
  const remotePhoto =
    profile?.selfieUrl && profile.selfieUrl !== failedPhotoUrl ? profile.selfieUrl : null;
  const photoUri = remotePhoto || localPhoto;

  const share = () => {
    if (!profile) return;
    const idPart = profile.driverNumber ? ` (Partner ID: ${profile.driverNumber})` : '';
    const vehicle = profile.vehicle
      ? ` Vehicle: ${profile.vehicle.vehicleTypeName} ${profile.vehicle.plateNumber}.`
      : '';
    void Share.share({
      message: `${profile.name}${idPart} is a Ryno delivery partner${approved ? ' (verified by Ryno)' : ''}.${vehicle}`,
    });
  };

  return (
    <SetupScreenLayout title={t('account.idCard')} subtitle="Your partner identity">
      <AppScrollView
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 24 }}
        contentContainerClassName="gap-5 px-5 pt-4"
      >
        {isLoading ? (
          <AppView className="items-center py-12">
            <AppSpinner size="large" />
          </AppView>
        ) : null}
        {isError ? (
          <EmptyState
            icon="wifi.slash"
            title="Could not load ID card"
            description="Check your connection and pull down to try again."
            actionLabel={t('common.retry')}
            onAction={() => void refetch()}
          />
        ) : null}
        {profile ? (
          <>
            <AppView className="overflow-hidden rounded-3xl border border-divider bg-surface shadow-card-subtle">
              <AppView className="h-24 bg-brand px-5 pt-4">
                <AppView row className="items-center justify-between gap-3">
                  <AppText className="shrink-0 text-label-xs font-extrabold tracking-widest text-brand-foreground/90">
                    RYNO PARTNER
                  </AppText>
                  {profile.driverNumber ? (
                    <AppText
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.7}
                      className="min-w-0 flex-1 text-right text-label-xs font-bold text-brand-foreground"
                    >
                      {profile.driverNumber}
                    </AppText>
                  ) : null}
                </AppView>
              </AppView>
              <AppView className="-mt-10 gap-4 px-5 pb-5">
                <AppView row className="items-end justify-between gap-2">
                  {photoUri ? (
                    <AppView className="size-20 overflow-hidden rounded-full border-4 border-surface bg-surface-muted">
                      <AppImage
                        source={{ uri: photoUri }}
                        contentFit="cover"
                        onError={() => {
                          if (remotePhoto && photoUri === remotePhoto)
                            setFailedPhotoUrl(remotePhoto);
                        }}
                        className="size-full"
                      />
                    </AppView>
                  ) : (
                    <Avatar name={profile.name} size="xl" className="border-4 border-surface" />
                  )}
                  <StatusTag
                    label={approved ? 'Approved' : 'Not yet approved'}
                    tone={approved ? 'success' : 'warning'}
                    icon={approved ? 'checkmark.shield.fill' : 'info.circle'}
                    className="mb-1 border border-divider bg-surface shadow-card-subtle"
                  />
                </AppView>

                <AppView className="gap-1">
                  <AppText className="text-heading-sm font-black text-foreground">
                    {profile.name}
                  </AppText>
                  {profile.driverNumber ? (
                    <AppText className="text-label-sm font-semibold text-muted">
                      Partner ID: {profile.driverNumber}
                    </AppText>
                  ) : null}
                </AppView>

                <AppView row className="flex-wrap gap-4">
                  <Field label="Mobile" value={formattedMobile} />
                  <Field label="City" value={profile.city ?? '—'} />
                  <Field
                    label="Vehicle"
                    value={
                      profile.vehicle
                        ? `${profile.vehicle.vehicleTypeName} · ${profile.vehicle.plateNumber}`
                        : '—'
                    }
                  />
                  <Field label="Licence" value={profile.kyc?.dlNumber || '—'} />
                  {profile.fleetMembership?.companyName ? (
                    <Field label="Fleet" value={profile.fleetMembership.companyName} />
                  ) : null}
                  <Field
                    label="Rating"
                    value={
                      profile.rating != null
                        ? `${profile.rating.toFixed(1)} (${profile.ratingCount})`
                        : 'No ratings yet'
                    }
                  />
                  <Field label="Trips" value={String(profile.lifetimeTrips)} />
                  {partnerSince ? <Field label="Partner since" value={partnerSince} /> : null}
                </AppView>

                <AppView
                  row
                  className="items-center justify-between gap-2 border-t border-divider pt-3.5"
                >
                  <AppView className="min-w-0 flex-1">
                    <AppText className="text-label-xs font-semibold text-muted">Email</AppText>
                    <AppText
                      className="mt-0.5 text-label-sm font-bold text-foreground"
                      numberOfLines={1}
                    >
                      {profile.email || 'Not added'}
                    </AppText>
                  </AppView>
                  <StatusTag
                    label={profile.emailVerified ? 'Verified' : 'Not verified'}
                    tone={profile.emailVerified ? 'success' : 'warning'}
                    icon={profile.emailVerified ? 'checkmark.circle.fill' : 'info.circle'}
                  />
                </AppView>
              </AppView>
            </AppView>
            <Button label="Share" variant="outline" onPress={share} />
          </>
        ) : null}
      </AppScrollView>
    </SetupScreenLayout>
  );
}
