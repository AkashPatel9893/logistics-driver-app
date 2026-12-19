import { AppText, AppView, Icon, StatusTag, type StatusTagTone } from '@/components/ui';
import type { TripOutcome } from '@/lib/api/models';
import { formatDayTime } from '@/lib/format';

const RESULT_TEXT: Record<NonNullable<TripOutcome['result']>, string> = {
  CANCELLED_BY_DRIVER: 'Cancelled by you',
  CANCELLED_BY_CUSTOMER: 'Cancelled by customer',
  CANCELLED_BY_OPS: 'Cancelled by Ryno',
  FAILED_DELIVERY: 'Delivery failed',
};

/** "CUSTOMER_UNREACHABLE" → "Customer unreachable"; text already written for people is kept. */
function readableReason(reason: string): string {
  if (!/^[A-Z0-9_]+$/.test(reason)) return reason;
  const words = reason.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A cancelled trip, failed delivery or missed request. No earnings, so no details screen. */
export function TripOutcomeCard({ trip }: { trip: TripOutcome }) {
  const title =
    trip.kind === 'missed'
      ? trip.offerOutcome === 'REJECTED'
        ? 'Declined by you'
        : trip.offerOutcome === 'EXPIRED'
          ? 'Offer timed out'
          : 'Not accepted'
      : trip.result
        ? RESULT_TEXT[trip.result]
        : 'Cancelled';

  const statusTone: StatusTagTone =
    trip.kind === 'missed'
      ? trip.offerOutcome === 'REJECTED'
        ? 'neutral'
        : 'warning'
      : trip.result === 'FAILED_DELIVERY' || trip.result === 'CANCELLED_BY_DRIVER'
        ? 'danger'
        : 'neutral';
  const statusLabel =
    trip.kind === 'missed'
      ? trip.offerOutcome === 'REJECTED'
        ? 'Declined'
        : trip.offerOutcome === 'EXPIRED'
          ? 'Missed'
          : 'Declined or missed'
      : trip.result === 'FAILED_DELIVERY'
        ? 'Failed'
        : 'Cancelled';

  return (
    <AppView className="overflow-hidden rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle">
      <AppView row className="items-start gap-2.5 border-b border-divider pb-3">
        <AppView className="size-9 items-center justify-center rounded-xl bg-surface-muted">
          <Icon
            name={trip.kind === 'missed' ? 'clock' : 'xmark'}
            size={16}
            tone={
              statusTone === 'warning' ? 'warning' : statusTone === 'danger' ? 'danger' : 'muted'
            }
          />
        </AppView>
        <AppView className="min-w-0 flex-1">
          <AppView row className="items-center justify-between gap-2">
            <AppText
              className="min-w-0 flex-1 text-label-sm font-bold text-foreground"
              numberOfLines={1}
            >
              {title}
            </AppText>
            <StatusTag label={statusLabel} tone={statusTone} />
          </AppView>
          <AppText className="mt-0.5 text-label-xs font-medium text-muted">
            {`${formatDayTime(trip.endedAt)} · #${trip.orderNumber}`}
          </AppText>
          {trip.reason ? (
            <AppText className="mt-1 text-paragraph-xs text-muted">
              {readableReason(trip.reason)}
            </AppText>
          ) : null}
        </AppView>
      </AppView>

      <AppView className="mt-3 gap-2">
        <AppView row className="items-center gap-2.5">
          <AppView className="size-2.5 rounded-full border-2 border-pickup bg-surface" />
          <AppText
            className="flex-1 text-paragraph-sm font-medium text-foreground"
            numberOfLines={1}
          >
            {trip.pickupLabel || '—'}
          </AppText>
        </AppView>
        <AppView row className="items-center gap-2.5">
          <AppView className="size-2.5 rounded-full bg-brand" />
          <AppText
            className="flex-1 text-paragraph-sm font-medium text-foreground"
            numberOfLines={1}
          >
            {trip.dropLabel || '—'}
          </AppText>
        </AppView>
      </AppView>
    </AppView>
  );
}
