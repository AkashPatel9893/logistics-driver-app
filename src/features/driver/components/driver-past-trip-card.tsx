import { useRouter } from 'expo-router';

import {
  AppPressable,
  AppText,
  AppView,
  Icon,
  StatusTag,
  type StatusTagTone,
} from '@/components/ui';
import type { TripSummary } from '@/lib/api/models';
import { formatDayTime, formatDistance, formatRupees } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

function formatSettlementBadge(
  status: string,
  t: ReturnType<typeof useTranslation>['t'],
): { label: string; tone: StatusTagTone } {
  switch (status) {
    case 'FLEET_SETTLED':
      return { label: t('wallet.fleetSettled'), tone: 'brand' };
    case 'WALLET_SETTLED':
      return { label: t('wallet.walletSettled'), tone: 'success' };
    case 'PAID':
      return { label: 'Paid', tone: 'success' };
    case 'PENDING':
    case 'PAYABLE':
    case 'IN_PAYOUT':
      return { label: 'Processing', tone: 'warning' };
    case 'ON_HOLD':
      return { label: 'On hold', tone: 'warning' };
    default: {
      const clean = status.replace(/_/g, ' ').toLowerCase();
      return {
        label: clean ? `${clean[0].toUpperCase()}${clean.slice(1)}` : 'Completed',
        tone: 'neutral',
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
      className="overflow-hidden rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle"
    >
      <AppView row className="items-center justify-between gap-3 border-b border-divider pb-3">
        <AppView row className="min-w-0 flex-1 items-center gap-2.5">
          <AppView center className="size-9 rounded-xl bg-brand-soft">
            <Icon name="box.truck.fill" size={16} tone="brand" />
          </AppView>
          <AppView className="min-w-0 flex-1">
            <AppText className="text-label-xs font-semibold text-muted" numberOfLines={1}>
              {formatDayTime(trip.endedAt)}
            </AppText>
            <AppText
              className="mt-0.5 text-label-xs font-medium text-foreground-secondary"
              numberOfLines={1}
            >
              {[
                `#${trip.orderNumber ?? trip.number}`,
                trip.distanceKm != null ? formatDistance(trip.distanceKm) : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </AppText>
            {trip.paidTo === 'FLEET' ? (
              <AppText className="mt-0.5 text-label-xs text-muted" numberOfLines={1}>
                Paid to {trip.fleetName || 'fleet'}
              </AppText>
            ) : null}
          </AppView>
        </AppView>
        <AppView className="items-end gap-1.5">
          <AppText className="text-label-lg font-extrabold tabular-nums text-foreground">
            {formatRupees(trip.driverEarning)}
          </AppText>
          <StatusTag label={badge.label} tone={badge.tone} />
        </AppView>
      </AppView>

      <AppView className="mt-3 gap-2">
        <AppView row className="items-start gap-2.5">
          <AppView className="mt-1.5 size-2.5 rounded-full border-2 border-pickup bg-surface" />
          <AppText
            className="flex-1 text-paragraph-sm font-medium text-foreground"
            numberOfLines={1}
          >
            {trip.pickupLabel ?? '—'}
          </AppText>
        </AppView>
        <AppView row className="items-start gap-2.5">
          <AppView className="mt-1.5 size-2.5 rounded-full bg-brand" />
          <AppText
            className="flex-1 text-paragraph-sm font-medium text-foreground"
            numberOfLines={1}
          >
            {trip.dropLabel ?? '—'}
          </AppText>
        </AppView>
      </AppView>
    </AppPressable>
  );
}
