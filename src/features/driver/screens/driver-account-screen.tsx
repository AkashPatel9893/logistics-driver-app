import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppImage,
  AppPressable,
  AppRefreshControl,
  AppScrollView,
  AppText,
  AppView,
  Button,
  FocusAwareStatusBar,
  Icon,
  LanguageSheet,
  type IconName,
} from '@/components/ui';
import { logOut, useAuthStore } from '@/features/auth/use-auth-store';
import { DriveVehiclePicker, RoleSwitcher } from '@/features/fleet/components';
import {
  modeSwitchState,
  registrationLinkLabel,
  showsDriverId,
} from '@/features/fleet/mode-switch';
import { switchDashboardRole } from '@/features/fleet/switch-role';
import type { DashboardRole, FleetVehicle } from '@/features/fleet/types';
import { useDriveVehicle } from '@/features/fleet/use-drive-vehicle';
import { useFleetStore } from '@/features/fleet/use-fleet-store';
import { useDriverProfile, useSetOnline } from '@/hooks/use-driver';
import { useWallet } from '@/hooks/use-earnings';
import { useFleetCompany, useFleetLinkRequests, useFleetVehicles } from '@/hooks/use-fleet';
import { useActiveJob } from '@/hooks/use-jobs';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { Alert } from '@/lib/app-alert';
import { formatPhone, formatRupees } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

interface MenuItem {
  id: string;
  icon: IconName;
  label: string;
  sublabel?: string;
  route?: string;
  badge?: string;
  trailingLabel?: string;
  danger?: boolean;
  onPress?: () => void;
}

const NEEDS_ATTENTION = 'Needs attention';

export function DriverAccountScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t, languageOption } = useTranslation();

  const profileQuery = useDriverProfile();
  const { data: profile } = profileQuery;
  const user = useAuthStore((s) => s.user);
  const setOnline = useSetOnline();
  const companyQuery = useFleetCompany();
  const { data: company } = companyQuery;
  const vehiclesQuery = useFleetVehicles();
  const { data: vehicles = [] } = vehiclesQuery;
  const activeJobQuery = useActiveJob();
  const { data: activeJob } = activeJobQuery;
  const dashboardRole = useFleetStore((s) => s.dashboardRole);
  const isOwner = dashboardRole === 'owner';
  // An owner's trips are paid into the fleet wallet.
  const walletQuery = useWallet(isOwner ? 'fleet' : 'driver');
  const { data: wallet } = walletQuery;
  const joinRequestsQuery = useFleetLinkRequests({ enabled: isOwner });
  const { data: joinRequests = [] } = joinRequestsQuery;
  const setDashboardRole = switchDashboardRole;
  const modeSwitch = modeSwitchState(profile);
  const { assigningVehicleId, driveVehicle } = useDriveVehicle();
  const [showVehiclePicker, setShowVehiclePicker] = useState(false);
  const [languageSheetOpen, setLanguageSheetOpen] = useState(false);
  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);

  const { refreshing, refresh } = usePullToRefresh();
  const onRefresh = () =>
    void refresh(() =>
      Promise.all([
        profileQuery.refetch({ throwOnError: true }),
        activeJobQuery.refetch({ throwOnError: true }),
        walletQuery.refetch({ throwOnError: true }),
        ...(isOwner
          ? [
              companyQuery.refetch({ throwOnError: true }),
              vehiclesQuery.refetch({ throwOnError: true }),
              joinRequestsQuery.refetch({ throwOnError: true }),
            ]
          : []),
      ]),
    );

  // A Fleet Owner with no approved driver profile has no other way into driver registration.
  const openDriverRegistration = () => {
    setDashboardRole('driver');
    router.replace('/registration' as any);
  };

  const handleChangeRole = (next: DashboardRole) => {
    if (!modeSwitch.allowed || next === dashboardRole) return;
    if (activeJob) {
      Alert.alert('Finish your delivery first', 'You can switch modes once this delivery is done.');
      return;
    }
    if (profile?.isOnline && next === 'owner') {
      Alert.alert(
        'Go offline first',
        'Go offline from Home before switching to Fleet Owner mode, so you stop getting delivery requests.',
      );
      return;
    }
    // An owner who is not driving any vehicle yet picks the one to drive before entering Driver mode.
    // Their own (non-fleet) vehicle counts: it is not in the fleet list.
    const isDrivingAVehicle =
      profile?.vehicle != null || vehicles.some((vehicle) => vehicle.driver?.isOwnerSelf);
    if (next === 'driver' && !isDrivingAVehicle) {
      setShowVehiclePicker(true);
      return;
    }
    setDashboardRole(next);
    router.navigate('/home');
  };

  const handleDriveVehicle = async (vehicle: FleetVehicle) => {
    if (!(await driveVehicle(vehicle))) return;
    setShowVehiclePicker(false);
    setDashboardRole('driver');
    router.navigate('/home');
  };

  const handleAddVehicleToDrive = () => {
    setShowVehiclePicker(false);
    router.push('/setup-vehicle');
  };

  const name = (isOwner ? company?.ownerName : null) || profile?.name || '—';
  // The backend may send the rating as a string (decimal) or a number.
  const rating = profile?.rating != null ? Number(profile.rating) : NaN;
  const hasRating = Number.isFinite(rating);
  const avatarUri =
    !isOwner && profile?.selfieUrl && profile.selfieUrl !== failedAvatarUrl
      ? profile.selfieUrl
      : null;

  // Company and fleet management: only in Fleet Owner mode.
  const fleetItems: MenuItem[] = [
    {
      id: 'company-details',
      icon: 'building.2',
      label: 'Company Details',
      sublabel: company?.companyName ? 'Your company details' : 'Register company profile',
      route: '/company-details',
    },
    {
      id: 'fleet-vehicles',
      icon: 'box.truck.fill',
      label: 'My Fleet & Vehicles',
      sublabel: `${vehicles.length} ${vehicles.length === 1 ? 'vehicle' : 'vehicles'} in your fleet`,
      route: '/driver-profile',
    },
    {
      id: 'fleet-drivers',
      icon: 'person.badge.plus',
      label: t('tabs.drivers'),
      sublabel: joinRequests.length > 0 ? NEEDS_ATTENTION : 'Your drivers and join requests',
      route: '/fleet-drivers',
    },
  ];

  // Numbers and statuses are shown on their own screens; here only what needs the partner.
  const documentsNeedAttention = profile?.kyc?.status === 'rejected';

  const vehicleItem: MenuItem = {
    id: 'vehicle',
    icon: 'box.truck.fill',
    label: t('account.vehicle'),
    sublabel:
      profile?.vehicle?.status === 'rejected' ? NEEDS_ATTENTION : 'Vehicle details and papers',
    route: '/setup-vehicle',
  };

  const dailyCheckItem: MenuItem = {
    id: 'daily-check',
    icon: 'checkmark.seal.fill',
    label: t('account.dailyCheck'),
    sublabel: t('home.dailyCheckSubtitle'),
    route: '/daily-check',
  };

  const idCardItem: MenuItem = {
    id: 'id-card',
    icon: 'person.text.rectangle',
    label: t('account.idCard'),
    sublabel: 'Your partner identity and approval status',
    route: '/driver-id-card',
  };

  const primaryMenuItems: MenuItem[] = [
    ...(isOwner ? fleetItems : [vehicleItem, dailyCheckItem]),
    {
      id: 'rate-card',
      icon: 'indianrupeesign.circle',
      label: t('account.rateCard'),
      sublabel: 'Per-km fares, waiting & commission rates',
      route: '/rate-card',
    },
    {
      id: 'incentives',
      icon: 'gift.fill',
      label: 'Incentives',
      sublabel: 'Daily, weekly and bonus rewards',
      route: '/incentives',
    },
    ...(showsDriverId(profile, isOwner) ? [idCardItem] : []),
    {
      id: 'documents',
      icon: 'checkmark.shield.fill',
      label: t('account.documents'),
      sublabel: documentsNeedAttention
        ? NEEDS_ATTENTION
        : isOwner
          ? 'ID and profile photo'
          : 'Licence and ID',
      route: '/setup-kyc',
    },
    {
      id: 'bank',
      icon: 'banknote',
      label: t('account.bank'),
      sublabel:
        profile?.bank?.status === 'rejected' ? NEEDS_ATTENTION : 'Account for wallet payouts',
      route: '/setup-bank',
    },
  ];

  const preferenceMenuItems: MenuItem[] = [
    {
      id: 'language',
      icon: 'globe',
      label: t('language.rowLabel'),
      sublabel: languageOption.englishName,
      trailingLabel: languageOption.nativeName,
      onPress: () => setLanguageSheetOpen(true),
    },
    {
      id: 'partner-agreement',
      icon: 'doc.text.fill',
      label: t('account.partnerAgreement'),
      sublabel: 'Terms & conditions for RYNO partners',
      route: '/partner-agreement',
    },
    {
      id: 'delete-account',
      icon: 'trash',
      label: t('account.deleteAccount'),
      sublabel: 'Permanently close your partner account',
      route: '/delete-account',
      danger: true,
    },
  ];

  const performSignOut = async (allSessions: boolean) => {
    // Stop receiving offers before the session ends.
    if (profile?.isOnline) await setOnline.mutateAsync(false).catch(() => undefined);
    logOut(allSessions);
    router.replace('/');
  };

  const handleLogout = () => {
    Alert.alert(t('account.signOut'), 'Are you sure you want to sign out of this device?', [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('account.signOut'),
        style: 'destructive',
        onPress: () => void performSignOut(false),
      },
    ]);
  };

  const handleLogoutAll = () => {
    Alert.alert(
      t('account.signOutAll'),
      'This will sign you out on this phone and every other device logged into your partner account.',
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('account.signOutAll'),
          style: 'destructive',
          onPress: () => void performSignOut(true),
        },
      ],
    );
  };

  const renderMenuList = (items: MenuItem[]) => (
    <AppView className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
      {items.map((item, idx) => (
        <AppPressable
          key={item.id}
          onPress={() => {
            if (item.onPress) {
              item.onPress();
            } else if (item.route) {
              router.push(item.route as any);
            }
          }}
          pressScale={0.98}
          className={`flex-row items-center justify-between p-4 ${
            idx !== items.length - 1 ? 'border-b border-border/60' : ''
          } active:bg-neutral-100 dark:active:bg-neutral-800`}
        >
          <AppView row className="flex-1 items-center gap-3.5">
            <AppView
              className={`h-10 w-10 items-center justify-center rounded-xl ${
                item.danger ? 'bg-red-500/10' : 'bg-surface-muted'
              }`}
            >
              <Icon
                name={item.icon}
                size={18}
                color={item.danger ? '#ef4444' : undefined}
                tone={item.danger ? undefined : 'foreground'}
              />
            </AppView>
            <AppView className="flex-1 pr-2">
              <AppText
                className={`text-[14px] font-bold ${
                  item.danger ? 'text-red-600 dark:text-red-400' : 'text-foreground'
                }`}
              >
                {item.label}
              </AppText>
              {item.sublabel ? (
                <AppText className="text-[12px] text-muted" numberOfLines={1}>
                  {item.sublabel}
                </AppText>
              ) : null}
            </AppView>
          </AppView>

          <AppView row className="items-center gap-2">
            {item.trailingLabel ? (
              <AppView className="rounded-full bg-brand-soft px-2.5 py-1">
                <AppText className="text-[12px] font-bold text-brand-strong">
                  {item.trailingLabel}
                </AppText>
              </AppView>
            ) : null}
            {item.badge ? (
              <AppView className="rounded-full bg-brand px-2 py-0.5">
                <AppText className="text-[10px] font-black text-white">{item.badge}</AppText>
              </AppView>
            ) : null}
            <Icon name="chevron.right" size={16} tone="icon-subtle" />
          </AppView>
        </AppPressable>
      ))}
    </AppView>
  );

  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />

      {/* Top Header */}
      <AppView
        style={{ paddingTop: Math.max(insets.top, 12) + 4 }}
        className="border-b border-border/80 bg-background/95 px-5 pb-3.5 backdrop-blur-md"
      >
        <AppText className="text-[24px] font-black text-foreground">{t('account.title')}</AppText>
      </AppView>

      <AppScrollView
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 116 }}
        contentContainerClassName="gap-4 px-5 pt-4"
        showsVerticalScrollIndicator={false}
      >
        {/* Who is signed in. A rider taps through to My profile; for an owner it is information
            only, since My Fleet & Vehicles below opens the fleet profile. */}
        <AppPressable
          onPress={() => router.push('/my-profile')}
          // Not `disabled`: that fades the card.
          pointerEvents={isOwner ? 'none' : 'auto'}
          accessibilityRole={isOwner ? 'summary' : 'button'}
          pressScale={0.98}
          className="rounded-3xl border border-border bg-card p-5 shadow-sm active:bg-neutral-100 dark:active:bg-neutral-800"
        >
          <AppView row className="items-center gap-4">
            {avatarUri ? (
              <AppImage
                source={{ uri: avatarUri }}
                contentFit="cover"
                onError={() => setFailedAvatarUrl(avatarUri)}
                className="h-16 w-16 rounded-full border-2 border-brand/30 bg-surface-muted"
              />
            ) : (
              <AppView className="h-16 w-16 items-center justify-center rounded-full border-2 border-brand/30 bg-brand/10">
                <AppText className="text-[24px] font-black text-brand">
                  {name ? name.slice(0, 1).toUpperCase() : '?'}
                </AppText>
              </AppView>
            )}

            <AppView className="flex-1">
              <AppText className="text-[18px] font-black text-foreground">{name}</AppText>
              {user?.phone || profile?.phone ? (
                <AppText className="text-[13px] text-muted">
                  {formatPhone(user?.phone || profile?.phone)}
                </AppText>
              ) : null}
              {hasRating || (isOwner && vehicles.length > 0) ? (
                <AppView row className="mt-1.5 items-center gap-2">
                  {hasRating ? (
                    <AppView
                      row
                      className="items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5"
                    >
                      <Icon name="star.fill" size={12} color="#f59e0b" />
                      <AppText className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
                        {rating.toFixed(1)}
                      </AppText>
                    </AppView>
                  ) : null}
                  {isOwner && vehicles.length > 0 ? (
                    <AppText className="text-[12px] font-medium text-foreground-secondary">
                      {vehicles.length} {vehicles.length === 1 ? 'vehicle' : 'vehicles'}
                    </AppText>
                  ) : null}
                </AppView>
              ) : null}
            </AppView>

            {isOwner ? null : <Icon name="chevron.right" size={18} tone="icon-subtle" />}
          </AppView>
        </AppPressable>

        {/* Mode: Driver or Fleet Owner. Locked until the admin has verified the account. */}
        <AppView className="rounded-3xl border border-border bg-card p-4 shadow-sm">
          <AppView row className="items-center justify-between">
            <AppText className="text-[15px] font-black text-foreground">Switch mode</AppText>
            {!modeSwitch.allowed ? <Icon name="lock.fill" size={15} tone="icon-subtle" /> : null}
          </AppView>
          <AppText className="mb-3 mt-0.5 text-[12px] text-muted">
            {dashboardRole === 'driver' ? "You're in Driver mode" : "You're in Fleet Owner mode"}
          </AppText>
          <RoleSwitcher
            role={dashboardRole}
            onChangeRole={handleChangeRole}
            locked={!modeSwitch.allowed}
          />
          <DriveVehiclePicker
            visible={showVehiclePicker}
            vehicles={vehicles}
            assigningVehicleId={assigningVehicleId}
            onSelect={handleDriveVehicle}
            onAddVehicle={handleAddVehicleToDrive}
            onClose={() => setShowVehiclePicker(false)}
          />
          {modeSwitch.lockedReason ? (
            <AppText className="mt-3 text-[12px] text-muted">{modeSwitch.lockedReason}</AppText>
          ) : null}
          {!modeSwitch.allowed && profile && dashboardRole === 'owner' ? (
            <Button
              variant="outline"
              size="md"
              className="mt-3"
              label={registrationLinkLabel(profile)}
              onPress={openDriverRegistration}
            />
          ) : null}
        </AppView>

        {/* Quick Action Cards: Support & Wallet */}
        <AppView row className="gap-3">
          <AppPressable
            onPress={() => router.push('/support')}
            pressScale={0.96}
            className="flex-1 rounded-2xl border border-border bg-card p-4 shadow-sm active:bg-neutral-100 dark:active:bg-neutral-800"
          >
            <AppView className="h-10 w-10 items-center justify-center rounded-xl bg-brand/10">
              <Icon name="questionmark.circle" size={20} tone="brand" />
            </AppView>
            <AppText className="mt-2.5 text-[14px] font-bold text-foreground">
              {t('account.support')}
            </AppText>
            <AppText className="mt-0.5 text-[11px] text-muted">FAQs & partner care</AppText>
          </AppPressable>

          <AppPressable
            onPress={() => router.push('/wallet')}
            pressScale={0.96}
            className="flex-1 rounded-2xl border border-border bg-card p-4 shadow-sm active:bg-neutral-100 dark:active:bg-neutral-800"
          >
            <AppView className="h-10 w-10 items-center justify-center rounded-xl bg-emerald-500/10">
              <Icon name="banknote" size={20} color="#10b981" />
            </AppView>
            <AppText className="mt-2.5 text-[14px] font-bold text-foreground">
              {t('wallet.title')}
            </AppText>
            {/* Negative: the driver owes Ryno, so it is never shown in "money in" green. */}
            <AppText
              className={`mt-0.5 text-[11px] font-bold ${
                wallet && wallet.balance < 0
                  ? 'text-red-600 dark:text-red-400'
                  : 'text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {wallet
                ? wallet.balance < 0
                  ? `You owe ${formatRupees(-wallet.balance)}`
                  : formatRupees(wallet.balance)
                : '—'}
            </AppText>
          </AppPressable>
        </AppView>

        {/* Primary Menu Items */}
        {renderMenuList(primaryMenuItems)}

        {/* Language, Legal & Account Closure */}
        {renderMenuList(preferenceMenuItems)}

        {/* Sign Out Actions */}
        <AppView className="gap-2.5">
          <AppPressable
            onPress={handleLogout}
            pressScale={0.97}
            className="flex-row items-center justify-center gap-2 rounded-2xl border border-red-500/20 bg-red-500/10 py-3.5 active:bg-red-500/20"
          >
            <Icon name="rectangle.portrait.and.arrow.right" size={16} color="#ef4444" />
            <AppText className="text-[14px] font-bold text-red-600 dark:text-red-400">
              {t('account.signOut')}
            </AppText>
          </AppPressable>

          <AppPressable
            onPress={handleLogoutAll}
            pressScale={0.97}
            className="flex-row items-center justify-center gap-2 rounded-2xl border border-border bg-card py-3 active:bg-neutral-100 dark:active:bg-neutral-800"
          >
            <Icon name="iphone" size={15} tone="muted" />
            <AppText className="text-[13px] font-semibold text-muted">
              {t('account.signOutAll')}
            </AppText>
          </AppPressable>
        </AppView>

        {/* Version & Proudly Made in India Footer */}
        <AppView className="items-center gap-1 pt-2">
          <AppText className="text-center text-[11px] text-muted">
            RYNO Partner • Version {Constants.expoConfig?.version ?? '1.0.0'}
          </AppText>
          <AppView row className="items-center gap-1.5">
            <AppText className="text-[12px]">🇮🇳</AppText>
            <AppText className="text-center text-[12px] font-semibold text-foreground-secondary">
              {t('common.proudlyMadeInIndia')}
            </AppText>
          </AppView>
        </AppView>
      </AppScrollView>

      <LanguageSheet visible={languageSheetOpen} onClose={() => setLanguageSheetOpen(false)} />
    </AppView>
  );
}
