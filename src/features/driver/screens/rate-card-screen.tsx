import {
  AppRefreshControl,
  AppScrollView,
  AppText,
  AppView,
  EmptyState,
  SkeletonCardList,
  StatusTag,
} from '@/components/ui';
import { useWindowDimensions } from 'react-native';

import { useRateCard } from '@/hooks/use-earnings';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import type { RateCardDetailItem } from '@/lib/api/earnings';
import { formatRupees, formatShortDate } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

import { SetupScreenLayout } from '../components/setup-screen-layout';
import { VehicleImage } from '../components/vehicle-image';

function formatKm(km: number): string {
  return Number.isInteger(km) ? String(km) : km.toFixed(1);
}

function RateRow({
  label,
  value,
  hint,
  first = false,
}: {
  label: string;
  value: string;
  hint?: string;
  first?: boolean;
}) {
  return (
    <AppView
      row
      className={`items-start justify-between gap-3 py-3 ${first ? '' : 'border-t border-divider'}`}
    >
      <AppView className="min-w-0 flex-1">
        <AppText className="text-label-sm font-semibold text-foreground">{label}</AppText>
        {hint ? <AppText className="mt-0.5 text-label-xs text-muted">{hint}</AppText> : null}
      </AppView>
      <AppText className="text-right text-label-sm font-extrabold tabular-nums text-foreground">
        {value}
      </AppText>
    </AppView>
  );
}

function commissionBadgeLabel(rate: RateCardDetailItem): string | null {
  const type = rate.commissionType;
  if (type === 'FIXED') {
    return rate.commissionFixedAmount != null
      ? `${formatRupees(rate.commissionFixedAmount)}/trip fee`
      : 'Fixed fee';
  }
  if (type === 'SLABS') {
    return 'Slab fee';
  }
  if (type === 'PERCENT_PLUS_FIXED') {
    if (rate.commissionPercent != null && rate.commissionFixedAmount != null) {
      return `${rate.commissionPercent}% + ${formatRupees(rate.commissionFixedAmount)}`;
    }
    return rate.commissionPercent != null ? `${rate.commissionPercent}% + fixed` : 'Platform fee';
  }
  if (type === 'PERCENT_MIN_MAX') {
    return rate.commissionPercent != null ? `${rate.commissionPercent}% fee` : 'Platform fee';
  }
  // Default PERCENT card (or older response without commission_type):
  if (rate.commissionPercent != null) {
    return `${rate.commissionPercent}% fee`;
  }
  return null;
}

function RateCardVehicleCard({ rate }: { rate: RateCardDetailItem }) {
  // On a narrow screen (largest display size) the fee tag goes under the name, so the name and
  // "Effective from" keep the width instead of breaking mid-word.
  const narrow = useWindowDimensions().width < 360;
  const badgeText = commissionBadgeLabel(rate);
  const feeTag = badgeText ? <StatusTag label={badgeText} tone="brand" /> : null;
  return (
    <AppView className="overflow-hidden rounded-3xl border border-divider bg-surface shadow-card-subtle">
      <AppView
        row
        className="items-center gap-3.5 border-b border-divider bg-surface-muted px-4 py-4"
      >
        <AppView className="h-14 w-18 items-center justify-center overflow-hidden rounded-2xl border border-divider bg-surface px-1.5">
          <VehicleImage
            imageUrl={null}
            type={rate.vehicleTypeCode || rate.vehicleTypeName}
            className="h-12 w-16"
          />
        </AppView>
        <AppView className="min-w-0 flex-1">
          <AppText className="text-heading-xs font-extrabold text-foreground" numberOfLines={1}>
            {rate.vehicleTypeName}
          </AppText>
          {rate.effectiveFrom ? (
            <AppText className="mt-0.5 text-label-xs text-muted">
              Effective from {formatShortDate(rate.effectiveFrom)}
              {rate.cardVersion != null ? ` · v${rate.cardVersion}` : ''}
            </AppText>
          ) : null}
          {narrow && feeTag ? <AppView className="mt-1.5 self-start">{feeTag}</AppView> : null}
        </AppView>
        {narrow ? null : feeTag}
      </AppView>

      <AppView className="px-4 py-1">
        <RateRow
          first
          label="Base fare"
          hint={
            rate.baseDistanceKm > 0
              ? `Includes first ${formatKm(rate.baseDistanceKm)} km`
              : undefined
          }
          value={formatRupees(rate.baseFare)}
        />

        {rate.distanceSlabs.length > 1 ? (
          rate.distanceSlabs.map((slab, idx) => (
            <RateRow
              key={`${slab.fromKm}-${slab.toKm ?? 'plus'}-${idx}`}
              label={
                slab.toKm != null
                  ? `Distance (${formatKm(slab.fromKm)}–${formatKm(slab.toKm)} km)`
                  : `Distance (above ${formatKm(slab.fromKm)} km)`
              }
              value={`${formatRupees(slab.perKm)}/km`}
            />
          ))
        ) : (
          <RateRow
            label="Per-km rate"
            hint={
              rate.distanceSlabs[0]?.fromKm
                ? `After ${formatKm(rate.distanceSlabs[0].fromKm)} km`
                : undefined
            }
            value={`${formatRupees(rate.perKmRate)}/km`}
          />
        )}

        {rate.perMinuteRate != null && rate.perMinuteRate > 0 ? (
          <RateRow
            label="Ride time rate"
            hint="Charged per minute during the trip"
            value={`${formatRupees(rate.perMinuteRate)}/min`}
          />
        ) : null}

        {rate.minimumFare > 0 ? (
          <RateRow label="Minimum fare" value={formatRupees(rate.minimumFare)} />
        ) : null}

        <RateRow
          label="Free waiting time"
          hint="Shared across pickup and drop stops"
          value={`${Math.round(rate.freeWaitingMinutes)} min`}
        />

        <RateRow
          label="Waiting charge"
          hint="After free waiting time ends"
          value={`${formatRupees(rate.waitingRatePerMinute)}/min`}
        />

        {rate.extraStopFee != null && rate.extraStopFee > 0 ? (
          <RateRow label="Extra stop fee" value={formatRupees(rate.extraStopFee)} />
        ) : null}

        {rate.night ? (
          <RateRow
            label="Night charge"
            hint={`${rate.night.start} – ${rate.night.end}`}
            value={`+${rate.night.percent}%`}
          />
        ) : null}

        {rate.priorityPercent != null && rate.priorityPercent > 0 ? (
          <RateRow
            label="Priority booking"
            hint="Extra fare on priority orders"
            value={`+${rate.priorityPercent}%`}
          />
        ) : null}

        {rate.cancellationCompPerKm != null && rate.cancellationCompPerKm > 0 ? (
          <RateRow
            label="Cancel compensation"
            hint="Per km driven toward pickup if customer cancels"
            value={`${formatRupees(rate.cancellationCompPerKm)}/km`}
          />
        ) : null}

        {rate.commissionFormulaText ? (
          <AppView className="gap-1 border-t border-divider py-3">
            <AppText className="text-label-sm font-semibold text-foreground">
              Platform commission
            </AppText>
            <AppText className="text-paragraph-sm font-medium text-foreground-secondary">
              {rate.commissionFormulaText}
            </AppText>
          </AppView>
        ) : rate.commissionPercent != null ? (
          <RateRow label="Platform commission" value={`${rate.commissionPercent}%`} />
        ) : null}
      </AppView>
    </AppView>
  );
}

export function RateCardScreen() {
  const { t } = useTranslation();
  const query = useRateCard();
  const { refreshing, refresh } = usePullToRefresh();
  const onRefresh = () => void refresh(() => query.refetch({ throwOnError: true }));

  const rates = query.data?.rates ?? [];
  const subtitle = query.data?.cityName
    ? `${query.data.cityName} · Fare & payout rates`
    : 'Fare & payout rates for your vehicle';

  return (
    <SetupScreenLayout title={t('earnings.rateCard')} subtitle={subtitle}>
      <AppScrollView
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerClassName="gap-4 px-5 pb-16 pt-4"
        showsVerticalScrollIndicator={false}
      >
        {query.isLoading ? <SkeletonCardList count={2} withBody /> : null}

        {query.isError ? (
          <EmptyState
            icon="exclamationmark.circle.fill"
            title="Could not load your rate card"
            description="Check your connection and try again."
            actionLabel={t('common.retry')}
            onAction={() => void query.refetch()}
          />
        ) : null}

        {query.isSuccess && rates.length === 0 ? (
          <EmptyState
            icon="list.bullet.rectangle"
            title="No active rate card yet"
            description="Your city's fare card will appear here once your vehicle is approved and active."
          />
        ) : null}

        {rates.map((rate) => (
          <RateCardVehicleCard key={rate.vehicleTypeCode || rate.vehicleTypeName} rate={rate} />
        ))}
      </AppScrollView>
    </SetupScreenLayout>
  );
}
