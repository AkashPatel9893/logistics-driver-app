import { useState } from 'react';

import { AppPressable, AppText, AppView, Button, Icon } from '@/components/ui';
import { useCountdown } from '@/hooks/use-countdown';
import type { JobOffer } from '@/lib/api/models';
import { formatDistance, formatMinutes, formatRupees, placeName } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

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
  return (
    <AppView
      row
      className={`items-center gap-1 rounded-full px-2.5 py-0.5 ${onDark ? 'bg-white' : 'bg-brand'}`}
    >
      <Icon name="bolt.fill" size={11} color={onDark ? '#FF5A1F' : '#ffffff'} />
      <AppText
        className={`text-[10.5px] font-extrabold uppercase tracking-wide ${onDark ? 'text-brand' : 'text-white'}`}
      >
        {t('offer.priority')}
      </AppText>
    </AppView>
  );
}

/** The customer added a tip. The amount is folded into the single Total fare figure. */
export function TipBadge({ onDark = false }: { onDark?: boolean }) {
  return (
    <AppView
      row
      className={`items-center gap-1 rounded-full px-2.5 py-0.5 ${onDark ? 'bg-white/20' : 'bg-emerald-500/15'}`}
    >
      <Icon name="gift.fill" size={11} color={onDark ? '#ffffff' : '#059669'} />
      <AppText
        className={`text-[10.5px] font-extrabold ${onDark ? 'text-white' : 'text-emerald-700 dark:text-emerald-400'}`}
      >
        Tip included
      </AppText>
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
  const totalFare = offer.fare + offer.tipAmount;
  const pickupArea = offerAreaLabel(offer.pickupAreaLabel, offer.pickup.label);
  const dropArea = offerAreaLabel(offer.dropAreaLabel, offer.drop.label);
  const isCash = offer.paymentMode === 'cash';
  const paysByUpi = isCash && offer.chosenPaymentMethod === 'UPI';
  const paymentLabel = paysByUpi ? 'UPI' : isCash ? 'Cash' : 'Paid online';
  const progressPct = Math.min(100, Math.max(0, (secondsLeft / windowSeconds) * 100));

  const cardBody = (
    <AppView
      className={`overflow-hidden rounded-[22px] border bg-card shadow-sm ${
        offer.isPriority ? 'border-2 border-brand' : 'border-border/80'
      } ${className}`}
    >
      {/* Inline countdown bar pinned inside the top edge of this card */}
      <AppView className="h-1 w-full bg-border/60">
        <AppView
          style={{ width: `${progressPct}%` }}
          className={`h-full ${isUrgent ? 'bg-red-500' : 'bg-brand'}`}
        />
      </AppView>

      <AppView className={compact ? 'px-3.5 pb-3 pt-2.5' : 'px-4 pb-3.5 pt-3'}>
        {/* Top row: badges + order meta on left, countdown pill + Total fare on right */}
        <AppView row className="items-start justify-between gap-2">
          <AppView className="flex-1 gap-1">
            <AppView row className="flex-wrap items-center gap-1.5">
              {offer.isPriority ? <PriorityBadge /> : null}
              {offer.tipAmount > 0 ? <TipBadge /> : null}
              <AppView
                row
                className={`items-center gap-1 rounded-full px-2 py-0.5 ${
                  isUrgent ? 'bg-red-500/15' : 'bg-brand-soft'
                }`}
              >
                <Icon name="clock" size={11} color={isUrgent ? '#dc2626' : '#ea580c'} />
                <AppText
                  style={{ fontVariant: ['tabular-nums'] }}
                  className={`text-[11px] font-extrabold ${isUrgent ? 'text-red-600' : 'text-brand'}`}
                >
                  {t('offer.expiresIn', { seconds: secondsLeft })}
                </AppText>
              </AppView>
            </AppView>
            <AppText className="text-[12.5px] font-semibold text-muted" numberOfLines={1}>
              {[offer.vehicle.name, `#${offer.orderNumber}`].filter(Boolean).join(' · ')}
            </AppText>
          </AppView>

          <AppView className="items-end">
            <AppText className="text-[10px] font-bold uppercase tracking-wider text-muted">
              {t('offer.totalFare')}
            </AppText>
            <AppText
              className={`${compact ? 'text-[22px]' : 'text-[24px]'} font-black leading-tight text-foreground`}
            >
              {formatRupees(totalFare)}
            </AppText>
          </AppView>
        </AppView>

        {/* Compact route: neighbourhood / area privacy labels only */}
        <AppView className={compact ? 'my-2 gap-1.5' : 'my-2.5 gap-2'}>
          <AppView row className="items-center gap-2.5">
            <AppView className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
            <AppText className="flex-1 text-[13.5px] font-bold text-foreground" numberOfLines={1}>
              {pickupArea}
            </AppText>
          </AppView>
          <AppView row className="items-center gap-2.5">
            <AppView className="h-2.5 w-2.5 rounded-full bg-brand" />
            <AppText className="flex-1 text-[13.5px] font-bold text-foreground" numberOfLines={1}>
              {dropArea}
            </AppText>
            {offer.extraStops > 0 ? (
              <AppView className="rounded-full bg-surface-muted px-2 py-0.5">
                <AppText className="text-[10.5px] font-bold text-muted">
                  +{offer.extraStops} {offer.extraStops === 1 ? 'stop' : 'stops'}
                </AppText>
              </AppView>
            ) : null}
          </AppView>
        </AppView>

        {/* Meta strip: distances + payment mode pill */}
        <AppView row className="items-center justify-between gap-2">
          <AppText className="flex-1 text-[12px] font-medium text-muted" numberOfLines={1}>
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
          <AppView
            className={`rounded-full px-2.5 py-0.5 ${isCash ? 'bg-amber-500/15' : 'bg-emerald-500/15'}`}
          >
            <AppText
              className={`text-[11px] font-bold ${
                isCash
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {paymentLabel}
            </AppText>
          </AppView>
          {!onAccept && onOpen ? (
            <AppView row className="items-center gap-0.5">
              <AppText className="text-[12.5px] font-bold text-brand">View</AppText>
              <Icon name="chevron.right" size={13} tone="brand" />
            </AppView>
          ) : null}
        </AppView>

        {/* Direct queue actions when rendered inside IncomingJobScreen */}
        {onAccept && onDecline ? (
          <AppView row className="mt-2.5 gap-2">
            <AppPressable
              onPress={() => onDecline(offer)}
              disabled={accepting}
              pressScale={0.96}
              accessibilityRole="button"
              accessibilityLabel={`${t('offer.decline')} order ${offer.orderNumber}`}
              className="items-center justify-center rounded-full border border-border bg-background px-4 py-2.5 active:bg-neutral-100 dark:active:bg-neutral-800"
            >
              <AppText className="text-[13px] font-bold text-foreground">
                {t('offer.decline')}
              </AppText>
            </AppPressable>
            <Button
              label={t('offer.accept')}
              variant="brand"
              size="sm"
              loading={accepting}
              onPress={() => onAccept(offer)}
              className="flex-1 rounded-full"
              textClassName="font-extrabold text-[13.5px]"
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
