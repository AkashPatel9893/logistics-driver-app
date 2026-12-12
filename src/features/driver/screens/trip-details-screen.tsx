import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import {
  AppRefreshControl,
  AppScrollView,
  AppText,
  AppView,
  Button,
  EmptyState,
  SkeletonCardList,
  StatusTag,
  type StatusTagTone,
} from '@/components/ui';
import { useFleetStore } from '@/features/fleet/use-fleet-store';
import { useTrips } from '@/hooks/use-earnings';
import { useFleetOrderWallet } from '@/hooks/use-fleet';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { Alert } from '@/lib/app-alert';
import { formatDayTime, formatDistance, formatRupees } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

import { ReportProblemSheet } from '../components/report-problem-sheet';
import { SetupScreenLayout } from '../components/setup-screen-layout';

const signed = (amount: number) =>
  amount === 0
    ? formatRupees(0)
    : `${amount < 0 ? '−' : '+'}\u2060${formatRupees(Math.abs(amount))}`;

function Line({ label, value }: { label: string; value: string }) {
  return (
    <AppView row className="mt-2.5 items-start justify-between gap-3">
      <AppView className="min-w-0 flex-1">
        <AppText className="text-label-md font-bold text-foreground">{label}</AppText>
      </AppView>
      <AppText className="text-label-lg font-black tabular-nums text-foreground">{value}</AppText>
    </AppView>
  );
}

/** One past trip: route and net earning (Driver mode) or net fleet settlement (Fleet Owner mode). */
export function TripDetailsScreen() {
  const { t } = useTranslation();
  const { tripId, id, orderId } = useLocalSearchParams<{
    tripId?: string;
    id?: string;
    orderId?: string;
  }>();
  const paramOrderId = id ?? orderId;
  const isOwner = useFleetStore((s) => s.dashboardRole) === 'owner';
  const tripsQuery = useTrips({ enabled: !isOwner });

  const trip = !isOwner
    ? tripsQuery.data?.find(
        (entry) =>
          (tripId != null && entry.id === tripId) ||
          (paramOrderId != null && (entry.orderId === paramOrderId || entry.id === paramOrderId)),
      )
    : undefined;
  const resolvedOrderId = trip?.orderId ?? paramOrderId;

  const fleetWalletQuery = useFleetOrderWallet(resolvedOrderId, {
    enabled: isOwner && Boolean(resolvedOrderId),
  });
  const fleetWallet = isOwner ? fleetWalletQuery.data : undefined;

  const { refreshing, refresh } = usePullToRefresh();
  const onRefresh = () =>
    void refresh(() =>
      Promise.all([
        ...(!isOwner ? [tripsQuery.refetch({ throwOnError: true })] : []),
        ...(isOwner && resolvedOrderId ? [fleetWalletQuery.refetch({ throwOnError: true })] : []),
      ]),
    );

  const [reportOpen, setReportOpen] = useState(false);

  const settlementStatus = (
    status: string,
    paidTo: 'DRIVER' | 'FLEET',
    fleetName: string | null,
  ): { label: string; tone: StatusTagTone } => {
    if (paidTo === 'FLEET' || status === 'FLEET_SETTLED') {
      return {
        label: fleetName ? `${t('wallet.fleetSettled')} (${fleetName})` : t('wallet.fleetSettled'),
        tone: 'brand',
      };
    }
    if (status === 'WALLET_SETTLED' || status === 'PAID') {
      return { label: t('wallet.walletSettled'), tone: 'success' };
    }
    if (status === 'PENDING' || status === 'PAYABLE' || status === 'IN_PAYOUT') {
      return { label: 'Being processed', tone: 'warning' };
    }
    const clean = status.replace(/_/g, ' ').toLowerCase();
    return {
      label: clean ? `${clean[0].toUpperCase()}${clean.slice(1)}` : 'Completed',
      tone: 'neutral',
    };
  };

  const loading = isOwner ? fleetWalletQuery.isLoading : tripsQuery.isLoading;
  const hasContent = isOwner ? Boolean(fleetWallet) : Boolean(trip);

  const subtitle = trip
    ? `#${trip.orderNumber ?? trip.number}`
    : resolvedOrderId
      ? `Order #${resolvedOrderId.slice(0, 8).toUpperCase()}`
      : 'Past trip';

  return (
    <SetupScreenLayout title="Trip details" subtitle={subtitle}>
      {!hasContent ? (
        <AppView className="flex-1 p-5">
          {loading ? (
            <SkeletonCardList count={2} withBody />
          ) : (
            <EmptyState
              icon="box.truck"
              title="Trip details unavailable"
              description="This trip could not be loaded right now. Try refreshing."
              actionLabel={t('common.retry')}
              onAction={() => {
                if (isOwner) {
                  if (resolvedOrderId) void fleetWalletQuery.refetch();
                } else {
                  void tripsQuery.refetch();
                }
              }}
            />
          )}
        </AppView>
      ) : (
        <AppScrollView
          refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          contentContainerClassName="gap-4 p-5 pb-12"
          showsVerticalScrollIndicator={false}
        >
          {trip ? (
            <>
              <AppView className="rounded-3xl border border-divider bg-surface p-4 shadow-card-subtle">
                <AppText className="text-label-xs font-semibold text-muted">
                  {formatDayTime(trip.endedAt)}
                  {trip.distanceKm != null ? ` · ${formatDistance(trip.distanceKm)}` : ''}
                </AppText>
                <AppView row className="mt-3 items-start gap-2.5">
                  <AppView className="mt-1.5 size-2.5 rounded-full border-2 border-pickup bg-surface" />
                  <AppText className="flex-1 text-paragraph-sm font-semibold text-foreground">
                    {trip.pickupLabel ?? 'Pickup'}
                  </AppText>
                </AppView>
                <AppView row className="mt-2.5 items-start gap-2.5">
                  <AppView className="mt-1.5 size-2.5 rounded-full bg-brand" />
                  <AppText className="flex-1 text-paragraph-sm font-semibold text-foreground">
                    {trip.dropLabel ?? 'Drop'}
                  </AppText>
                </AppView>
              </AppView>

              <AppView className="rounded-3xl border border-divider bg-surface p-4 shadow-card-subtle">
                <AppView row className="items-center justify-between gap-2">
                  <AppText className="text-label-md font-bold text-foreground">
                    Trip earning
                  </AppText>
                  <StatusTag
                    label={settlementStatus(trip.status, trip.paidTo, trip.fleetName).label}
                    tone={settlementStatus(trip.status, trip.paidTo, trip.fleetName).tone}
                  />
                </AppView>

                <Line label="Net earning" value={formatRupees(trip.driverEarning)} />
              </AppView>
            </>
          ) : null}

          {isOwner && fleetWallet ? (
            <AppView className="rounded-3xl border border-divider bg-surface p-4 shadow-card-subtle">
              <AppView row className="items-center justify-between gap-2">
                <AppText className="text-label-md font-bold text-foreground">
                  Fleet wallet settlement
                </AppText>
                <StatusTag
                  label={fleetWallet.complete ? 'Settled' : 'In progress'}
                  tone={fleetWallet.complete ? 'success' : 'warning'}
                />
              </AppView>

              <Line label="Net to fleet wallet" value={signed(fleetWallet.netAmount)} />
            </AppView>
          ) : null}

          {resolvedOrderId ? (
            <Button
              variant="outline"
              label="Report a problem"
              onPress={() => setReportOpen(true)}
            />
          ) : null}
        </AppScrollView>
      )}
      {reportOpen && resolvedOrderId ? (
        <ReportProblemSheet
          orderId={resolvedOrderId}
          onClose={() => setReportOpen(false)}
          onSent={(incident) => {
            setReportOpen(false);
            Alert.alert(
              'Report sent',
              `Your report number is ${incident.number}. Our safety team will look into it.`,
            );
          }}
        />
      ) : null}
    </SetupScreenLayout>
  );
}
