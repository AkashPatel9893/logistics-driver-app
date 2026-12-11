import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Alert } from '@/lib/app-alert';

import {
  AppRefreshControl,
  AppScrollView,
  AppSpinner,
  AppText,
  AppView,
  Button,
} from '@/components/ui';
import { useFleetStore } from '@/features/fleet/use-fleet-store';
import { useTrips } from '@/hooks/use-earnings';
import { useFleetOrderWallet } from '@/hooks/use-fleet';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { formatDayTime, formatDistance, formatRupees } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

import { ReportProblemSheet } from '../components/report-problem-sheet';
import { SetupScreenLayout } from '../components/setup-screen-layout';

const ORDER_WALLET_KIND_LABEL: Record<string, string> = {
  TRIP_EARNING: 'Trip earning',
  CASH_COLLECTED: 'Cash collected by driver',
  CANCELLATION_COMPENSATION: 'Cancellation compensation',
  ADJUSTMENT: 'Adjustment',
};

const signed = (amount: number) => `${amount < 0 ? '−' : '+'}${formatRupees(Math.abs(amount))}`;

function Line({
  label,
  value,
  strong = false,
}: {
  label: string;
  value: string;
  strong?: boolean;
}) {
  return (
    <AppView row className="mt-2 justify-between gap-3">
      <AppText
        className={strong ? 'text-[15px] font-bold text-foreground' : 'text-[14px] text-muted'}
      >
        {label}
      </AppText>
      <AppText
        className={
          strong
            ? 'text-[15px] font-black tabular-nums text-foreground'
            : 'text-[14px] font-semibold tabular-nums text-foreground'
        }
      >
        {value}
      </AppText>
    </AppView>
  );
}

/** One past trip: where it went, its earning, and (in Fleet Owner mode) fleet wallet settlement. */
export function TripDetailsScreen() {
  const { t } = useTranslation();
  const { tripId, id, orderId } = useLocalSearchParams<{
    tripId?: string;
    id?: string;
    orderId?: string;
  }>();
  const paramOrderId = id ?? orderId;
  const isOwner = useFleetStore((s) => s.dashboardRole) === 'owner';
  const tripsQuery = useTrips();

  const trip = tripsQuery.data?.find(
    (entry) =>
      (tripId != null && entry.id === tripId) ||
      (paramOrderId != null && (entry.orderId === paramOrderId || entry.id === paramOrderId)),
  );
  const resolvedOrderId = trip?.orderId ?? paramOrderId;

  const fleetWalletQuery = useFleetOrderWallet(resolvedOrderId, {
    enabled: isOwner && Boolean(resolvedOrderId),
  });
  const fleetOrderWallet = fleetWalletQuery.data;

  const { refreshing, refresh } = usePullToRefresh();
  const onRefresh = () =>
    void refresh(() =>
      Promise.all([
        tripsQuery.refetch({ throwOnError: true }),
        ...(isOwner && resolvedOrderId ? [fleetWalletQuery.refetch({ throwOnError: true })] : []),
      ]),
    );

  const [reportOpen, setReportOpen] = useState(false);

  const statusText = (status: string, paidTo: 'DRIVER' | 'FLEET', fleetName: string | null) => {
    if (paidTo === 'FLEET' || status === 'FLEET_SETTLED') {
      return fleetName ? `${t('wallet.fleetSettled')} (${fleetName})` : t('wallet.fleetSettled');
    }
    if (status === 'WALLET_SETTLED') return t('wallet.walletSettled');
    if (status === 'PENDING') return 'Being processed';
    const clean = status.replace(/_/g, ' ').toLowerCase();
    return clean ? `${clean[0].toUpperCase()}${clean.slice(1)}` : 'Completed';
  };

  const loading = tripsQuery.isLoading || (isOwner && !trip && fleetWalletQuery.isLoading);
  const hasContent = Boolean(trip || (isOwner && fleetOrderWallet));

  const subtitle = trip
    ? `#${trip.orderNumber ?? trip.number}`
    : resolvedOrderId
      ? `Order #${resolvedOrderId.slice(0, 8).toUpperCase()}`
      : 'Past trip';

  return (
    <SetupScreenLayout title="Trip details" subtitle={subtitle}>
      {!hasContent ? (
        <AppView className="flex-1 items-center justify-center p-8">
          {loading ? (
            <AppSpinner />
          ) : (
            <AppText className="text-center text-muted">This trip could not be loaded.</AppText>
          )}
        </AppView>
      ) : (
        <AppScrollView
          refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          contentContainerClassName="gap-4 p-5 pb-12"
        >
          {trip ? (
            <>
              <AppView className="rounded-2xl border border-border bg-card p-4">
                <AppText className="text-[12px] font-semibold text-muted">
                  {formatDayTime(trip.endedAt)}
                  {trip.distanceKm != null ? ` · ${formatDistance(trip.distanceKm)}` : ''}
                </AppText>
                <AppView row className="mt-3 items-start gap-2.5">
                  <AppView className="mt-1 h-2.5 w-2.5 rounded-full border border-emerald-500 bg-white" />
                  <AppText className="flex-1 text-[14px] font-semibold text-foreground">
                    {trip.pickupLabel ?? 'Pickup'}
                  </AppText>
                </AppView>
                <AppView row className="mt-2 items-start gap-2.5">
                  <AppView className="mt-1 h-2.5 w-2.5 rounded-full bg-brand" />
                  <AppText className="flex-1 text-[14px] font-semibold text-foreground">
                    {trip.dropLabel ?? 'Drop'}
                  </AppText>
                </AppView>
              </AppView>

              <AppView className="rounded-2xl border border-border bg-card p-4">
                <AppText className="text-[15px] font-bold text-foreground">Trip earning</AppText>
                <Line label="Net earning" value={formatRupees(trip.driverEarning)} strong />
                <AppView className="mt-3 self-start rounded-full bg-surface-muted px-2.5 py-1">
                  <AppText className="text-[12px] font-semibold text-muted">
                    {statusText(trip.status, trip.paidTo, trip.fleetName)}
                  </AppText>
                </AppView>
              </AppView>
            </>
          ) : null}

          {isOwner && resolvedOrderId ? (
            <AppView className="rounded-2xl border border-border bg-card p-4">
              <AppView row className="items-center justify-between gap-2">
                <AppText className="text-[15px] font-bold text-foreground">
                  Fleet wallet settlement
                </AppText>
                {fleetOrderWallet ? (
                  <AppView
                    className={`rounded-full px-2.5 py-0.5 ${
                      fleetOrderWallet.complete ? 'bg-emerald-500/10' : 'bg-amber-500/10'
                    }`}
                  >
                    <AppText
                      className={`text-[11px] font-bold ${
                        fleetOrderWallet.complete
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {fleetOrderWallet.complete ? 'Settled' : 'In progress'}
                    </AppText>
                  </AppView>
                ) : null}
              </AppView>

              {fleetWalletQuery.isLoading ? (
                <AppView className="py-4">
                  <AppSpinner size="small" />
                </AppView>
              ) : fleetOrderWallet ? (
                <>
                  {fleetOrderWallet.entries.length === 0 ? (
                    <AppText className="mt-2 text-[13px] text-muted">
                      No wallet postings recorded for this order.
                    </AppText>
                  ) : (
                    <>
                      {fleetOrderWallet.entries.map((entry) => (
                        <Line
                          key={entry.id}
                          label={
                            ORDER_WALLET_KIND_LABEL[entry.kind] ??
                            entry.kind.replace(/_/g, ' ').toLowerCase()
                          }
                          value={signed(entry.amount)}
                        />
                      ))}
                      <AppView className="mt-2 border-t border-dashed border-border pt-1">
                        <Line
                          label="Net to fleet wallet"
                          value={signed(fleetOrderWallet.netAmount)}
                          strong
                        />
                      </AppView>
                    </>
                  )}
                </>
              ) : (
                <AppText className="mt-2 text-[13px] text-muted">
                  Fleet settlement details are unavailable for this order.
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
