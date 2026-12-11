import { useRouter } from 'expo-router';

import { AppPressable, AppText, AppView, Icon } from '@/components/ui';
import type { TripSummary } from '@/lib/api/models';
import { formatDayTime, formatDistance, formatRupees } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

function formatSettlementBadge(
  status: string,
  t: ReturnType<typeof useTranslation>['t'],
): { label: string; toneClass: string; textClass: string } {
  switch (status) {
    case 'FLEET_SETTLED':
      return {
        label: t('wallet.fleetSettled'),
        toneClass: 'bg-brand/10',
        textClass: 'text-brand',
      };
    case 'WALLET_SETTLED':
      return {
        label: t('wallet.walletSettled'),
        toneClass: 'bg-emerald-500/10',
        textClass: 'text-emerald-700 dark:text-emerald-400',
      };
    case 'PAID':
      return {
        label: 'Paid',
        toneClass: 'bg-emerald-500/10',
        textClass: 'text-emerald-700 dark:text-emerald-400',
      };
    case 'PENDING':
    case 'PAYABLE':
    case 'IN_PAYOUT':
      return {
        label: 'Processing',
        toneClass: 'bg-amber-500/10',
        textClass: 'text-amber-700 dark:text-amber-400',
      };
    case 'ON_HOLD':
      return {
        label: 'On hold',
        toneClass: 'bg-amber-500/10',
        textClass: 'text-amber-700 dark:text-amber-400',
      };
    default: {
      const clean = status.replace(/_/g, ' ').toLowerCase();
      return {
        label: clean ? `${clean[0].toUpperCase()}${clean.slice(1)}` : 'Completed',
        toneClass: 'bg-surface-muted',
        textClass: 'text-muted',
      };
    }
  }
}

export function DriverPastTripCard({ trip }: { trip: TripSummary }) {
  const router = useRouter();
  const { t } = useTranslation();
  const badge = formatSettlementBadge(trip.status, t);

  return (
    <AppPressable
      onPress={() =>
        router.push({ pathname: '/trip-details', params: { tripId: trip.id, id: trip.orderId } })
      }
      accessibilityRole="button"
      accessibilityHint="Opens trip details"
      pressScale={0.98}
      className="overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-sm"
    >
      <AppView row className="items-center justify-between border-b border-border/60 pb-3">
        <AppView row className="flex-1 items-center gap-2">
          <AppView className="h-8 w-8 items-center justify-center rounded-xl bg-brand/10">
            <Icon name="box.truck.fill" size={16} tone="brand" />
          </AppView>
          <AppView className="flex-1">
            <AppText className="text-[12px] font-semibold text-muted">
              {formatDayTime(trip.endedAt)}
            </AppText>
            <AppText className="text-[11px] font-medium text-foreground-secondary">
              {[
                `#${trip.orderNumber ?? trip.number}`,
                trip.distanceKm != null ? formatDistance(trip.distanceKm) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
            {trip.paidTo === 'FLEET' ? (
              <AppText className="text-[11px] text-muted">
                Paid to {trip.fleetName || 'fleet'}
              </AppText>
            ) : null}
          </AppView>
        </AppView>
        <AppView className="items-end gap-1">
          <AppText className="text-[17px] font-black tabular-nums text-foreground">
            {formatRupees(trip.driverEarning)}
          </AppText>
          <AppView className={`rounded-full px-2.5 py-0.5 ${badge.toneClass}`}>
            <AppText className={`text-[10px] font-bold ${badge.textClass}`}>{badge.label}</AppText>
          </AppView>
        </AppView>
      </AppView>
      <AppView className="mt-3 gap-2">
        <AppView row className="items-start gap-2.5">
          <AppView className="mt-1 h-2.5 w-2.5 rounded-full border border-emerald-500 bg-white" />
          <AppText className="flex-1 text-[13px] font-medium text-foreground" numberOfLines={1}>
            {trip.pickupLabel ?? '—'}
          </AppText>
        </AppView>
        <AppView row className="items-start gap-2.5">
          <AppView className="mt-1 h-2.5 w-2.5 rounded-full bg-brand" />
          <AppText className="flex-1 text-[13px] font-medium text-foreground" numberOfLines={1}>
            {trip.dropLabel ?? '—'}
          </AppText>
        </AppView>
      </AppView>
    </AppPressable>
  );
}
