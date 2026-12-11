import { useRouter, type Href } from 'expo-router';
import { useState } from 'react';

import {
  AppPressable,
  AppRefreshControl,
  AppScrollView,
  AppText,
  AppView,
  Button,
  Icon,
  SegmentedControl,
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
      className={`flex-row items-center gap-3 px-4 py-3.5 ${first ? '' : 'border-t border-border/60'}`}
    >
      <AppView className="size-9 items-center justify-center rounded-full bg-surface-muted">
        <Icon name={icon} size={16} tone="brand" />
      </AppView>
      <AppView className="flex-1">
        <AppText className="text-[15px] font-bold text-foreground">{title}</AppText>
        {subtitle ? <AppText className="text-[12px] text-muted">{subtitle}</AppText> : null}
      </AppView>
      <Icon name="chevron.right" size={16} tone="icon-subtle" />
    </AppPressable>
  );
}

function StatCard({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <AppView className="flex-1 rounded-2xl border border-border bg-card p-3.5 shadow-sm">
      <AppText className="text-[12px] font-medium text-muted">{label}</AppText>
      <AppText
        className={`mt-1 text-[20px] font-black tabular-nums ${accent ? 'text-brand' : 'text-foreground'}`}
      >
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
          <AppText className="text-muted">Could not load fleet earnings. Try again later.</AppText>
        ) : null}

        <Button
          variant="brand"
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

  return (
    <SetupScreenLayout title={t('earnings.title')} subtitle="Trips and incentives">
      <AppScrollView
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerClassName="gap-5 px-5 pb-16 pt-4"
        showsVerticalScrollIndicator={false}
      >
        <AppView className="overflow-hidden rounded-2xl border border-border bg-card">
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
          <AppView row className="gap-2.5">
            <StatCard
              label="Total earned"
              value={summary ? formatRupees(summary.totalEarnings) : '—'}
              accent
            />
            <StatCard label="Trips" value={summary ? String(summary.trips) : '—'} />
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

        {summary && summary.paidToFleet > 0 ? (
          <AppText className="text-[13px] text-muted">
            Includes {formatRupees(summary.paidToFleet)} settled via your fleet owner.
          </AppText>
        ) : null}
        {summaryQuery.isError ? (
          <AppText className="text-muted">Could not load earnings. Try again later.</AppText>
        ) : null}
        {summary ? <EarningsTrendChart title="Daily earnings" buckets={summary.buckets} /> : null}

        <AppView className="gap-3">
          <AppView row className="items-center justify-between px-1">
            <AppText className="text-[16px] font-extrabold text-foreground">Recent trips</AppText>
            {trips.length > 0 ? (
              <AppPressable onPress={() => router.push('/(tabs)/orders')}>
                <AppText className="text-[13px] font-bold text-brand">View all</AppText>
              </AppPressable>
            ) : null}
          </AppView>
          {tripsQuery.isError ? (
            <AppText className="px-1 text-muted">Could not load recent trips.</AppText>
          ) : tripsQuery.isLoading ? (
            <AppText className="px-1 text-muted">Loading trips…</AppText>
          ) : periodTrips.length === 0 ? (
            <AppText className="px-1 text-[13px] text-muted">
              No completed trips in this period yet.
            </AppText>
          ) : (
            periodTrips.slice(0, 5).map((trip) => <DriverPastTripCard key={trip.id} trip={trip} />)
          )}
        </AppView>
      </AppScrollView>
    </SetupScreenLayout>
  );
}
