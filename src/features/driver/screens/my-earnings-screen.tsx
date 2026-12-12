import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';

import {
  AppPressable,
  AppRefreshControl,
  AppScrollView,
  AppText,
  AppView,
  Button,
  EmptyState,
  Icon,
  SectionLabel,
  SegmentedControl,
  SkeletonCardList,
  StatusTag,
  type IconName,
} from '@/components/ui';
import { useFleetStore } from '@/features/fleet/use-fleet-store';
import { useEarnings, useTrips } from '@/hooks/use-earnings';
import { useFleetStats } from '@/hooks/use-fleet';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import type { EarningsPeriod, TripSummary } from '@/lib/api/models';
import { formatMinutes, formatRupees } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';
import { isInSlot, periodSlot } from '@/lib/trip-period';
import type { ThemeColor } from '@/theme/use-theme-color';

import { DriverPastTripCard } from '../components/driver-past-trip-card';
import { EarningsTrendChart } from '../components/earnings-trend-chart';
import { SetupScreenLayout } from '../components/setup-screen-layout';

function toLocalIsoDay(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function filterTripsByPeriod(
  trips: TripSummary[],
  period: EarningsPeriod,
  from?: string,
  to?: string,
): TripSummary[] {
  if (from && to) {
    return trips.filter((trip) => {
      const day = toLocalIsoDay(trip.endedAt);
      return day >= from && day <= to;
    });
  }
  const slot = periodSlot(period === 'today' ? 'day' : period, 0);
  return trips.filter((trip) => isInSlot(trip.endedAt, slot));
}

function LinkRow({
  icon,
  title,
  subtitle,
  first = false,
  onPress,
}: {
  icon: IconName;
  title: string;
  subtitle?: string;
  first?: boolean;
  onPress: () => void;
}) {
  return (
    <AppPressable
      onPress={onPress}
      accessibilityRole="button"
      className={`flex-row items-center gap-3 px-4 py-3.5 active:bg-surface-muted ${first ? '' : 'border-t border-divider'}`}
    >
      <AppView center className="size-10 rounded-xl bg-brand-soft">
        <Icon name={icon} size={18} tone="brand" />
      </AppView>
      <AppView className="min-w-0 flex-1">
        <AppText className="text-label-md font-bold text-foreground">{title}</AppText>
        {subtitle ? (
          <AppText className="mt-0.5 text-label-xs text-muted">{subtitle}</AppText>
        ) : null}
      </AppView>
      <Icon name="chevron.right" size={16} tone="icon-subtle" />
    </AppPressable>
  );
}

function StatCard({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <AppView className="flex-1 rounded-2xl border border-divider bg-surface p-3.5 shadow-card-subtle">
      <AppText className="text-label-xs font-medium text-muted">{label}</AppText>
      <AppText
        className={`mt-1 text-heading-xs font-extrabold tabular-nums ${accent ? 'text-brand' : 'text-foreground'}`}
      >
        {value}
      </AppText>
    </AppView>
  );
}

function BreakdownRow({
  icon,
  iconTone,
  badgeClass,
  label,
  hint,
  value,
  first = false,
}: {
  icon: IconName;
  iconTone: ThemeColor;
  badgeClass: string;
  label: string;
  hint?: string;
  value: string;
  first?: boolean;
}) {
  return (
    <AppView
      row
      className={`items-center justify-between gap-3 py-3 ${first ? '' : 'border-t border-divider'}`}
    >
      <AppView row className="min-w-0 flex-1 items-center gap-3">
        <AppView center className={`size-9 rounded-xl ${badgeClass}`}>
          <Icon name={icon} size={16} tone={iconTone} />
        </AppView>
        <AppView className="min-w-0 flex-1">
          <AppText className="text-label-sm font-semibold text-foreground">{label}</AppText>
          {hint ? <AppText className="mt-0.5 text-label-xs text-muted">{hint}</AppText> : null}
        </AppView>
      </AppView>
      <AppText className="text-label-md font-extrabold tabular-nums text-foreground">
        {value}
      </AppText>
    </AppView>
  );
}

function FleetEarningsView() {
  const router = useRouter();
  const { t } = useTranslation();
  const statsQuery = useFleetStats();
  const stats = statsQuery.data;
  const { refreshing, refresh } = usePullToRefresh();

  const onRefresh = () => void refresh(() => statsQuery.refetch({ throwOnError: true }));

  return (
    <SetupScreenLayout title="Fleet earnings" subtitle="Revenue credited to your fleet wallet">
      <AppScrollView
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerClassName="gap-5 px-5 pb-16 pt-4"
        showsVerticalScrollIndicator={false}
      >
        <AppView className="gap-2.5">
          <AppView row className="gap-2.5">
            <StatCard
              label="Total revenue"
              value={stats ? formatRupees(Number(stats.earnings.total_revenue)) : '—'}
              accent
            />
            <StatCard
              label="Wallet balance"
              value={stats ? formatRupees(Number(stats.earnings.balance)) : '—'}
            />
          </AppView>
          <AppView row className="gap-2.5">
            <StatCard
              label={t('earnings.today')}
              value={stats ? formatRupees(Number(stats.earnings.today)) : '—'}
            />
            <StatCard
              label={t('earnings.thisWeek')}
              value={stats ? formatRupees(Number(stats.earnings.this_week)) : '—'}
            />
          </AppView>
        </AppView>

        {statsQuery.isError ? (
          <EmptyState
            icon="exclamationmark.circle.fill"
            title="Could not load fleet earnings"
            description="Pull down to refresh or tap retry."
            actionLabel={t('common.retry')}
            onAction={() => void statsQuery.refetch()}
          />
        ) : null}

        <Button
          variant="primary"
          label="Open fleet wallet & payouts"
          onPress={() => router.push('/wallet')}
        />
      </AppScrollView>
    </SetupScreenLayout>
  );
}

export function MyEarningsScreen() {
  const router = useRouter();
  const { t } = useTranslation();
  const isOwner = useFleetStore((s) => s.dashboardRole) === 'owner';
  const [period, setPeriod] = useState<EarningsPeriod>('week');
  const summaryQuery = useEarnings(period, { enabled: !isOwner });
  const { data: summary } = summaryQuery;
  const tripsQuery = useTrips({ enabled: !isOwner });
  const trips = tripsQuery.data ?? [];

  const { refreshing, refresh } = usePullToRefresh();
  const onRefresh = () =>
    void refresh(() =>
      Promise.all([
        summaryQuery.refetch({ throwOnError: true }),
        tripsQuery.refetch({ throwOnError: true }),
      ]),
    );

  if (isOwner) {
    return <FleetEarningsView />;
  }

  const periods: readonly { value: EarningsPeriod; label: string }[] = [
    { value: 'today', label: t('earnings.today') },
    { value: 'week', label: t('earnings.thisWeek') },
    { value: 'month', label: t('earnings.thisMonth') },
  ];

  const periodTrips = filterTripsByPeriod(trips, period, summary?.from, summary?.to);
  const referralEarnings = summary?.referralEarnings ?? 0;
  const priorityEarnings = summary?.priorityEarnings ?? 0;
  const tipEarnings = summary?.tipEarnings ?? 0;
  const extraRows: {
    key: string;
    icon: IconName;
    iconTone: ThemeColor;
    badgeClass: string;
    label: string;
    hint?: string;
    value: string;
  }[] = [
    ...(priorityEarnings > 0
      ? [
          {
            key: 'priority',
            icon: 'bolt.fill' as IconName,
            iconTone: 'brand' as ThemeColor,
            badgeClass: 'bg-brand-soft',
            label: 'Priority bonus',
            hint: 'Extra earnings from priority deliveries',
            value: formatRupees(priorityEarnings),
          },
        ]
      : []),
    ...(tipEarnings > 0
      ? [
          {
            key: 'tips',
            icon: 'heart.fill' as IconName,
            iconTone: 'success' as ThemeColor,
            badgeClass: 'bg-success-soft',
            label: 'Customer tips',
            hint: '100% yours · no platform commission',
            value: formatRupees(tipEarnings),
          },
        ]
      : []),
    ...(referralEarnings > 0
      ? [
          {
            key: 'referrals',
            icon: 'person.badge.plus' as IconName,
            iconTone: 'brand' as ThemeColor,
            badgeClass: 'bg-brand-soft',
            label: 'Referral rewards',
            hint: 'Credited to your wallet for partner referrals',
            value: formatRupees(referralEarnings),
          },
        ]
      : []),
  ];

  return (
    <SetupScreenLayout title={t('earnings.title')} subtitle="Trips and incentives">
      <AppScrollView
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerClassName="gap-5 px-5 pb-16 pt-4"
        showsVerticalScrollIndicator={false}
      >
        <AppView className="overflow-hidden rounded-3xl border border-divider bg-surface shadow-card-subtle">
          <LinkRow
            first
            icon="box.truck"
            title="All trips"
            subtitle="Trip history and trip earnings"
            onPress={() => router.push('/(tabs)/orders')}
          />
          <LinkRow
            icon="list.bullet.rectangle"
            title={t('earnings.rateCard')}
            subtitle="Base fare, per-km and waiting rates"
            onPress={() => router.push('/rate-card' as Href)}
          />
        </AppView>

        <SegmentedControl options={periods} value={period} onChange={setPeriod} />

        <AppView className="gap-2.5">
          <AppView className="rounded-3xl border border-divider bg-surface p-5 shadow-card-subtle">
            <AppView row className="items-center justify-between gap-2">
              <AppText className="text-label-sm font-semibold text-muted">Total earned</AppText>
              {summary ? (
                <StatusTag
                  label={`${summary.trips} ${summary.trips === 1 ? 'trip' : 'trips'}`}
                  tone="brand"
                />
              ) : null}
            </AppView>
            <AppText className="mt-1.5 text-heading-lg font-black tabular-nums text-brand">
              {summary ? formatRupees(summary.totalEarnings) : '—'}
            </AppText>
            {summary && referralEarnings > 0 ? (
              <AppText className="mt-1 text-label-xs text-muted">
                Trips {formatRupees(summary.tripEarnings)} + Incentives{' '}
                {formatRupees(summary.incentives)} + Referrals {formatRupees(referralEarnings)}
              </AppText>
            ) : null}
          </AppView>

          <AppView row className="gap-2.5">
            <StatCard
              label="Trip earnings"
              value={summary ? formatRupees(summary.tripEarnings) : '—'}
            />
            <StatCard label="Incentives" value={summary ? formatRupees(summary.incentives) : '—'} />
          </AppView>
          <AppView row className="gap-2.5">
            <StatCard
              label="Online time"
              value={summary?.onlineMinutes != null ? formatMinutes(summary.onlineMinutes) : '—'}
            />
            <StatCard
              label="Cash collected"
              value={summary ? formatRupees(summary.cashCollected) : '—'}
            />
          </AppView>
        </AppView>

        {extraRows.length > 0 ? (
          <AppView>
            <SectionLabel>Included bonuses &amp; extras</SectionLabel>
            <AppView className="rounded-2xl border border-divider bg-surface px-4 py-1 shadow-card-subtle">
              {extraRows.map((row, index) => (
                <BreakdownRow
                  key={row.key}
                  first={index === 0}
                  icon={row.icon}
                  iconTone={row.iconTone}
                  badgeClass={row.badgeClass}
                  label={row.label}
                  hint={row.hint}
                  value={row.value}
                />
              ))}
            </AppView>
          </AppView>
        ) : null}

        {summary && summary.paidToFleet > 0 ? (
          <AppView
            row
            className="items-center gap-2.5 rounded-2xl border border-brand-border bg-brand-soft px-4 py-3"
          >
            <Icon name="info.circle" size={16} tone="brand-strong" />
            <AppText className="flex-1 text-paragraph-sm text-foreground-secondary">
              Includes {formatRupees(summary.paidToFleet)} settled via your fleet owner.
            </AppText>
          </AppView>
        ) : null}

        {summaryQuery.isError ? (
          <EmptyState
            icon="exclamationmark.circle.fill"
            title="Could not load earnings"
            description="Check your connection and try again."
            actionLabel={t('common.retry')}
            onAction={() => void summaryQuery.refetch()}
          />
        ) : null}

        {summary ? <EarningsTrendChart title="Daily earnings" buckets={summary.buckets} /> : null}

        <AppView>
          <AppView row className="mb-3 items-center justify-between">
            <SectionLabel className="mb-0">Recent trips</SectionLabel>
            {trips.length > 0 ? (
              <AppPressable onPress={() => router.push('/(tabs)/orders')} hitSlop={8}>
                <AppText className="text-label-sm font-bold text-brand-strong">View all</AppText>
              </AppPressable>
            ) : null}
          </AppView>
          {tripsQuery.isError ? (
            <EmptyState
              icon="exclamationmark.circle.fill"
              title="Could not load recent trips"
              actionLabel={t('common.retry')}
              onAction={() => void tripsQuery.refetch()}
            />
          ) : tripsQuery.isLoading ? (
            <SkeletonCardList count={3} />
          ) : periodTrips.length === 0 ? (
            <EmptyState
              icon="box.truck"
              title="No completed trips in this period"
              description="Completed deliveries and their earnings will appear here."
            />
          ) : (
            <AppView className="gap-3">
              {periodTrips.slice(0, 5).map((trip) => (
                <DriverPastTripCard key={trip.id} trip={trip} />
              ))}
            </AppView>
          )}
        </AppView>
      </AppScrollView>
    </SetupScreenLayout>
  );
}
