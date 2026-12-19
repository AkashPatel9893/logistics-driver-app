import { useState } from 'react';

import { AppPressable, AppText, AppView, Button, Icon, StatusTag } from '@/components/ui';
import { useCountdown } from '@/hooks/use-countdown';
import type { JobOffer } from '@/lib/api/models';
import { formatDistance, formatMinutes, formatRupees, placeName } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

import { formatWalletSplitLine, paymentBadgeInfo } from '../payment-split';

export interface DeliveryRequestCardProps {
  offer: JobOffer;
  onOpen?: (offer: JobOffer) => void;
  /** Optional quick actions for the multi-offer queue screen. */
  onAccept?: (offer: JobOffer) => void;
  onDecline?: (offer: JobOffer) => void;
  accepting?: boolean;
  /** Compact mode fits 3+ cards cleanly in one viewport. */
  compact?: boolean;
  className?: string;
}

/** Pre-acceptance privacy label: locality/area only, falling back to `placeName(label)`. */
export function offerAreaLabel(areaLabel: string | null | undefined, fullLabel: string): string {
  const trimmed = areaLabel?.trim();
  return trimmed || placeName(fullLabel);
}

/** Priority booking: pinned at top of offer lists with a crisp orange badge. */
export function PriorityBadge({ onDark = false }: { onDark?: boolean }) {
  const { t } = useTranslation();
  if (!onDark) {
    return <StatusTag label={t('offer.priority')} tone="brand" emphasis="solid" icon="bolt.fill" />;
  }
  return (
    <AppView row className="items-center gap-1 rounded-full bg-surface px-2.5 py-0.5">
      <Icon name="bolt.fill" size={11} tone="brand" />
      <AppText className="text-label-xs font-bold uppercase tracking-wide text-brand">
        {t('offer.priority')}
      </AppText>
    </AppView>
  );
}

/** The customer added a tip. The amount is folded into the single Total fare figure. */
export function TipBadge({ onDark = false }: { onDark?: boolean }) {
  if (!onDark) {
    return <StatusTag label="Tip included" tone="success" icon="gift.fill" />;
  }
  return (
    <AppView row className="items-center gap-1 rounded-full bg-white/20 px-2.5 py-0.5">
      <Icon name="gift.fill" size={11} tone="brand-foreground" />
      <AppText className="text-label-xs font-bold text-brand-foreground">Tip included</AppText>
    </AppView>
  );
}

/**
 * Compact offer card used both on Driver Home and in the Incoming Job multi-offer queue.
 * Displays ONE single "Total fare", countdown inside the card, priority badge, and area-only labels.
 */
export function DeliveryRequestCard({
  offer,
  onOpen,
  onAccept,
  onDecline,
  accepting = false,
  compact = false,
  className = '',
}: DeliveryRequestCardProps) {
  const { t } = useTranslation();
  const secondsLeft = useCountdown(offer.expiresAt);
  const [windowSeconds] = useState(() => Math.max(secondsLeft, 1));

  if (secondsLeft <= 0 && !accepting) return null;

  const isUrgent = secondsLeft <= 5;
  const totalFare = offer.totalFare > 0 ? offer.totalFare : offer.fare + offer.tipAmount;
  const pickupArea = offerAreaLabel(offer.pickupAreaLabel, offer.pickup.label);
  const dropArea = offerAreaLabel(offer.dropAreaLabel, offer.drop.label);
  const isSplit = offer.paymentSplitMode === 'split' && offer.walletPart > 0;
  const badge = paymentBadgeInfo({
    totalFare,
    walletPart: offer.walletPart,
    cashToCollect: offer.cashToCollect,
    paymentSplitMode: offer.paymentSplitMode,
    paymentMode: offer.paymentMode,
    chosenMethod: offer.chosenPaymentMethod,
  });
  const progressPct = Math.min(100, Math.max(0, (secondsLeft / windowSeconds) * 100));

  const cardBody = (
    <AppView
      className={`overflow-hidden rounded-2xl border bg-surface shadow-card-subtle ${
        offer.isPriority ? 'border-2 border-brand' : 'border-divider'
      } ${className}`}
    >
      {/* Inline countdown bar pinned inside the top edge of this card */}
      <AppView className="h-1 w-full bg-surface-muted">
        <AppView
          style={{ width: `${progressPct}%` }}
          className={`h-full ${isUrgent ? 'bg-danger' : 'bg-brand'}`}
        />
      </AppView>

      <AppView className={compact ? 'px-3.5 pb-3 pt-2.5' : 'px-4 pb-3.5 pt-3'}>
        {/* Top row: badges + order meta on left, Total fare on right */}
        <AppView row className="items-start justify-between gap-2">
          <AppView className="min-w-0 flex-1 gap-1.5">
            <AppView row className="flex-wrap items-center gap-1.5">
              {offer.isPriority ? <PriorityBadge /> : null}
              {offer.tipAmount > 0 ? <TipBadge /> : null}
              <StatusTag
                label={t('offer.expiresIn', { seconds: secondsLeft })}
                tone={isUrgent ? 'danger' : 'brand'}
                icon="clock"
              />
            </AppView>
            <AppText className="text-label-xs font-semibold text-muted" numberOfLines={1}>
              {[offer.vehicle.name, `#${offer.orderNumber}`].filter(Boolean).join(' · ')}
            </AppText>
          </AppView>

          <AppView className="items-end">
            <AppText className="text-label-xs font-semibold uppercase tracking-wider text-muted">
              {t('offer.totalFare')}
            </AppText>
            <AppText
              style={{ fontVariant: ['tabular-nums'] }}
              className={`${compact ? 'text-heading-xs' : 'text-heading-sm'} font-extrabold text-foreground`}
            >
              {formatRupees(totalFare)}
            </AppText>
          </AppView>
        </AppView>

        {/* Compact route: neighbourhood / area privacy labels only */}
        <AppView className={compact ? 'my-2.5 gap-1.5' : 'my-3 gap-2'}>
          <AppView row className="items-center gap-2.5">
            <AppView className="size-2.5 rounded-full bg-pickup" />
            <AppText className="flex-1 text-label-sm font-bold text-foreground" numberOfLines={1}>
              {pickupArea}
            </AppText>
          </AppView>
          <AppView row className="items-center gap-2.5">
            <AppView className="size-2.5 rounded-full bg-brand" />
            <AppText className="flex-1 text-label-sm font-bold text-foreground" numberOfLines={1}>
              {dropArea}
            </AppText>
            {offer.extraStops > 0 ? (
              <StatusTag
                label={`+${offer.extraStops} ${offer.extraStops === 1 ? 'stop' : 'stops'}`}
                tone="neutral"
              />
            ) : null}
          </AppView>
        </AppView>

        {/* Meta strip: distances + payment mode pill */}
        <AppView row className="items-center justify-between gap-2">
          <AppText className="flex-1 text-label-xs font-medium text-muted" numberOfLines={1}>
            {[
              offer.pickupDistanceKm !== null
                ? `${formatDistance(offer.pickupDistanceKm)} away`
                : null,
              formatDistance(offer.tripDistanceKm),
              formatMinutes(offer.estimatedMinutes),
            ]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
          <StatusTag label={badge.label} tone={badge.tone} />
          {!onAccept && onOpen ? (
            <AppView row className="items-center gap-0.5">
              <AppText className="text-label-xs font-bold text-brand">View</AppText>
              <Icon name="chevron.right" size={13} tone="brand" />
            </AppView>
          ) : null}
        </AppView>

        {isSplit ? (
          <AppView className="mt-2 rounded-xl bg-warning-soft px-2.5 py-1.5">
            <AppText className="text-label-xs font-semibold text-warning">
              {formatWalletSplitLine(totalFare, offer.walletPart, offer.cashToCollect)}
            </AppText>
          </AppView>
        ) : null}

        {/* Direct queue actions when rendered inside IncomingJobScreen */}
        {onAccept && onDecline ? (
          <AppView row className="mt-3 gap-2">
            <Button
              variant="outline"
              size="sm"
              shape="pill"
              label={t('offer.decline')}
              disabled={accepting}
              accessibilityLabel={`${t('offer.decline')} order ${offer.orderNumber}`}
              onPress={() => onDecline(offer)}
            />
            <Button
              label={t('offer.accept')}
              variant="primary"
              size="sm"
              shape="pill"
              loading={accepting}
              onPress={() => onAccept(offer)}
              className="flex-1"
            />
          </AppView>
        ) : null}
      </AppView>
    </AppView>
  );

  if (onOpen && !onAccept) {
    return (
      <AppPressable
        onPress={() => onOpen(offer)}
        pressScale={0.98}
        accessibilityLabel={`${offer.isPriority ? 'Priority ' : ''}${offer.vehicle.name} request, ${t('offer.totalFare')} ${formatRupees(totalFare)}. Opens details`}
      >
        {cardBody}
      </AppPressable>
    );
  }

  return cardBody;
}
