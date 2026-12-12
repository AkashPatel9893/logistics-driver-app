import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import {
  AppRefreshControl,
  AppScrollView,
  AppSpinner,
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
import { earningsApi } from '@/lib/api/earnings';
import { Alert } from '@/lib/app-alert';
import { formatDayTime, formatDistance, formatRupees } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

import { ReportProblemSheet } from '../components/report-problem-sheet';
import { SetupScreenLayout } from '../components/setup-screen-layout';

const ORDER_WALLET_KIND_LABEL: Record<string, string> = {
  TRIP_EARNING: 'Trip earning',
  CASH_COLLECTED: 'Cash collected by driver',
  CANCELLATION_COMPENSATION: 'Cancellation compensation',
  INCENTIVE: 'Incentive reward',
  REFERRAL: 'Referral reward',
  TIP: 'Customer tip',
  ADJUSTMENT: 'Adjustment',
};

const signed = (amount: number) => `${amount < 0 ? '−' : '+'}${formatRupees(Math.abs(amount))}`;

function Line({
  label,
  hint,
  value,
  strong = false,
  positive = false,
}: {
  label: string;
  hint?: string;
  value: string;
  strong?: boolean;
  positive?: boolean;
}) {
  return (
    <AppView row className="mt-2.5 items-start justify-between gap-3">
      <AppView className="min-w-0 flex-1">
        <AppText
          className={
            strong
              ? 'text-label-md font-bold text-foreground'
              : 'text-paragraph-sm font-medium text-muted'
          }
        >
          {label}
        </AppText>
        {hint ? <AppText className="mt-0.5 text-label-xs text-muted">{hint}</AppText> : null}
      </AppView>
      <AppText
        className={
          strong
            ? 'text-label-lg font-black tabular-nums text-foreground'
            : `text-label-sm font-bold tabular-nums ${positive ? 'text-success' : 'text-foreground'}`
        }
      >
        {value}
      </AppText>
    </AppView>
  );
}

/** One past trip: route, net earning, and exact wallet settlement entries (Driver & Fleet modes). */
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

  const trip = tripsQuery.data?.find(
    (entry) =>
      (tripId != null && entry.id === tripId) ||
      (paramOrderId != null && (entry.orderId === paramOrderId || entry.id === paramOrderId)),
  );
  const resolvedOrderId = trip?.orderId ?? paramOrderId;

  const fleetWalletQuery = useFleetOrderWallet(resolvedOrderId, {
    enabled: isOwner && Boolean(resolvedOrderId),
  });
  const driverWalletQuery = useQuery({
    queryKey: ['driver', 'order-wallet', resolvedOrderId ?? ''],
    queryFn: ({ signal }) => earningsApi.getOrderWallet(resolvedOrderId!, signal),
    enabled: !isOwner && Boolean(resolvedOrderId),
  });

  const orderWalletQuery = isOwner ? fleetWalletQuery : driverWalletQuery;
  const orderWallet = orderWalletQuery.data;

  const { refreshing, refresh } = usePullToRefresh();
  const onRefresh = () =>
    void refresh(() =>
      Promise.all([
        ...(!isOwner ? [tripsQuery.refetch({ throwOnError: true })] : []),
        ...(resolvedOrderId ? [orderWalletQuery.refetch({ throwOnError: true })] : []),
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

  const loading =
    (!isOwner && tripsQuery.isLoading && !orderWallet) || (!trip && orderWalletQuery.isLoading);
  const hasContent = Boolean(trip || orderWallet);

  const subtitle = trip
    ? `#${trip.orderNumber ?? trip.number}`
    : resolvedOrderId
      ? `Order #${resolvedOrderId.slice(0, 8).toUpperCase()}`
      : 'Past trip';

  const isFleetWallet = isOwner || orderWallet?.ownerType === 'FLEET';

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
                if (!isOwner) void tripsQuery.refetch();
                if (resolvedOrderId) void orderWalletQuery.refetch();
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

                <Line label="Net earning" value={formatRupees(trip.driverEarning)} strong />

                {trip.priorityEarning > 0 || trip.tipEarning > 0 ? (
                  <AppView className="mt-3 border-t border-divider pt-1">
                    {trip.priorityEarning > 0 ? (
                      <Line
                        label="Priority bonus"
                        hint="Included in your net trip earning"
                        value={formatRupees(trip.priorityEarning)}
                      />
                    ) : null}
                    {trip.tipEarning > 0 ? (
                      <Line
                        label="Customer tip"
                        hint="100% yours · no commission"
                        value={formatRupees(trip.tipEarning)}
                        positive
                      />
                    ) : null}
                  </AppView>
                ) : null}
              </AppView>
            </>
          ) : null}

          {resolvedOrderId ? (
            <AppView className="rounded-3xl border border-divider bg-surface p-4 shadow-card-subtle">
              <AppView row className="items-center justify-between gap-2">
                <AppText className="text-label-md font-bold text-foreground">
                  {isFleetWallet ? 'Fleet wallet settlement' : 'Wallet settlement'}
                </AppText>
                {orderWallet ? (
                  <StatusTag
                    label={orderWallet.complete ? 'Settled' : 'In progress'}
                    tone={orderWallet.complete ? 'success' : 'warning'}
                  />
                ) : null}
              </AppView>

              {orderWalletQuery.isLoading ? (
                <AppView className="items-center py-4">
                  <AppSpinner size="small" />
                </AppView>
              ) : orderWallet ? (
                <>
                  {orderWallet.entries.length === 0 ? (
                    <AppText className="mt-2.5 text-paragraph-sm text-muted">
                      No wallet postings recorded for this order.
                    </AppText>
                  ) : (
                    <>
                      {orderWallet.entries.map((entry) => (
                        <Line
                          key={entry.id}
                          label={
                            ORDER_WALLET_KIND_LABEL[entry.kind] ??
                            entry.kind.replace(/_/g, ' ').toLowerCase()
                          }
                          value={signed(entry.amount)}
                          positive={entry.amount > 0}
                        />
                      ))}
                      <AppView className="mt-3 border-t border-dashed border-divider pt-1">
                        <Line
                          label={isFleetWallet ? 'Net to fleet wallet' : 'Net to your wallet'}
                          value={signed(orderWallet.netAmount)}
                          strong
                        />
                      </AppView>
                    </>
                  )}
                </>
              ) : (
                <AppText className="mt-2.5 text-paragraph-sm text-muted">
                  {isFleetWallet
                    ? 'Fleet settlement details are unavailable for this order.'
                    : 'Wallet settlement details are unavailable for this order.'}
                </AppText>
              )}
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
