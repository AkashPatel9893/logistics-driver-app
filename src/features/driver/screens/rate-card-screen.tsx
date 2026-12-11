import {
  AppRefreshControl,
  AppScrollView,
  AppSpinner,
  AppText,
  AppView,
  Button,
  Icon,
} from '@/components/ui';
import { useRateCard } from '@/hooks/use-earnings';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import type { RateCardDetailItem } from '@/lib/api/earnings';
import { formatRupees, formatShortDate } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

import { SetupScreenLayout } from '../components/setup-screen-layout';
import { VehicleImage } from '../components/vehicle-image';

const COMPONENT_LABEL: Record<string, string> = {
  TIP: 'tips',
  TOLL: 'tolls',
  PARKING: 'parking',
  WAITING_CHARGE: 'waiting',
};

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
      className={`items-start justify-between gap-3 py-3 ${first ? '' : 'border-t border-border/60'}`}
    >
      <AppView className="flex-1">
        <AppText className="text-[14px] font-medium text-foreground">{label}</AppText>
        {hint ? <AppText className="mt-0.5 text-[12px] text-muted">{hint}</AppText> : null}
      </AppView>
      <AppText className="text-right text-[14px] font-extrabold tabular-nums text-foreground">
        {value}
      </AppText>
    </AppView>
  );
}

function RateCardVehicleCard({ rate }: { rate: RateCardDetailItem }) {
  const freeItems = rate.commissionFreeComponents
    .map((c) => COMPONENT_LABEL[c] ?? c.replace(/_/g, ' ').toLowerCase())
    .filter(Boolean);

  return (
    <AppView className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
      <AppView
        row
        className="items-center gap-3.5 border-b border-border/70 bg-surface-muted px-4 py-4"
      >
        <AppView className="h-14 w-18 items-center justify-center overflow-hidden rounded-2xl border border-border/40 bg-card px-1.5">
          <VehicleImage
            imageUrl={null}
            type={rate.vehicleTypeCode || rate.vehicleTypeName}
            className="h-12 w-16"
          />
        </AppView>
        <AppView className="flex-1">
          <AppText className="text-[18px] font-black text-foreground">
            {rate.vehicleTypeName}
          </AppText>
          {rate.effectiveFrom ? (
            <AppText className="mt-0.5 text-[12px] text-muted">
              Effective from {formatShortDate(rate.effectiveFrom)}
            </AppText>
          ) : null}
        </AppView>
        {rate.commissionPercent != null ? (
          <AppView className="rounded-full bg-brand/10 px-3 py-1">
            <AppText className="text-[12px] font-extrabold text-brand">
              {rate.commissionPercent}% fee
            </AppText>
          </AppView>
        ) : null}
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

        {rate.commissionPercent != null ? (
          <RateRow
            label="Platform commission"
            hint={freeItems.length > 0 ? `No commission on ${freeItems.join(' and ')}` : undefined}
            value={`${rate.commissionPercent}%`}
          />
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
        {query.isLoading ? (
          <AppView className="items-center py-12">
            <AppSpinner size="large" />
          </AppView>
        ) : null}

        {query.isError ? (
          <AppView className="items-center gap-3 rounded-3xl border border-border bg-card p-6">
            <AppText className="text-center text-[14px] text-muted">
              Could not load your rate card.
            </AppText>
            <Button
              label={t('common.retry')}
              variant="outline"
              size="sm"
              onPress={() => void query.refetch()}
            />
          </AppView>
        ) : null}

        {query.isSuccess && rates.length === 0 ? (
          <AppView className="items-center rounded-3xl border border-dashed border-border bg-card p-8">
            <AppView className="h-16 w-16 items-center justify-center rounded-2xl bg-brand/10">
              <Icon name="list.bullet.rectangle" size={30} tone="brand" />
            </AppView>
            <AppText className="mt-4 text-center text-[16px] font-extrabold text-foreground">
              No active rate card yet
            </AppText>
            <AppText className="mt-1 text-center text-[13px] leading-5 text-muted">
              Your city&apos;s fare card will appear here once your vehicle is approved and active.
            </AppText>
          </AppView>
        ) : null}

        {rates.map((rate) => (
          <RateCardVehicleCard key={rate.vehicleTypeCode || rate.vehicleTypeName} rate={rate} />
        ))}
      </AppScrollView>
    </SetupScreenLayout>
  );
}
