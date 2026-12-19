import { useState } from 'react';
import Svg, { Circle } from 'react-native-svg';

import { AppPressable, AppText, AppView, Button, Icon, StatusTag } from '@/components/ui';
import { useCountdown } from '@/hooks/use-countdown';
import { useThemeColor } from '@/hooks/use-theme-color';
import type { JobOffer } from '@/lib/api/models';
import { formatDistance, formatMinutes, formatRupees } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

import { PriorityBadge, TipBadge, offerAreaLabel } from './delivery-request-card';
import { formatWalletSplitLine, paymentBadgeInfo } from '../payment-split';

const RING_SIZE = 56;
const RING_STROKE = 4;

/** Round decline button whose ring drains as the offer's time runs out. */
function DeclineTimerButton({
  secondsLeft,
  windowSeconds,
  disabled,
  orderNumber,
  onPress,
}: {
  secondsLeft: number;
  windowSeconds: number;
  disabled: boolean;
  orderNumber: string;
  onPress: () => void;
}) {
  const isUrgent = secondsLeft <= 5;
  const track = useThemeColor('divider');
  const brand = useThemeColor('brand');
  const danger = useThemeColor('danger');
  const radius = (RING_SIZE - RING_STROKE) / 2;
  const circumference = 2 * Math.PI * radius;
  const left = Math.min(1, Math.max(0, secondsLeft / windowSeconds));

  return (
    <AppPressable
      onPress={onPress}
      disabled={disabled}
      pressScale={0.92}
      accessibilityRole="button"
      accessibilityLabel={`Skip order ${orderNumber}, ${secondsLeft} seconds left`}
      className="items-center justify-center"
      style={{ width: RING_SIZE, height: RING_SIZE }}
    >
      <Svg width={RING_SIZE} height={RING_SIZE} style={{ position: 'absolute' }}>
        <Circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={radius}
          stroke={track}
          strokeWidth={RING_STROKE}
          fill="none"
        />
        <Circle
          cx={RING_SIZE / 2}
          cy={RING_SIZE / 2}
          r={radius}
          stroke={isUrgent ? danger : brand}
          strokeWidth={RING_STROKE}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={circumference * (1 - left)}
          // Start the ring at 12 o'clock and drain anticlockwise.
          transform={`rotate(-90 ${RING_SIZE / 2} ${RING_SIZE / 2})`}
        />
      </Svg>
      <AppView className="items-center">
        <Icon name="xmark" size={18} tone={isUrgent ? 'danger' : 'muted'} />
        <AppText
          style={{ fontVariant: ['tabular-nums'] }}
          className={`text-label-xs font-bold ${isUrgent ? 'text-danger' : 'text-muted'}`}
        >
          {secondsLeft}s
        </AppText>
      </AppView>
    </AppPressable>
  );
}

/** One stop on the route: a distance headline over the area name. */
function RouteStop({
  dot,
  headline,
  area,
  trailing,
}: {
  dot: string;
  headline: string;
  area: string;
  trailing?: React.ReactNode;
}) {
  return (
    <AppView row className="items-start gap-3">
      <AppView className="w-3 items-center pt-1.5">
        <AppView className={`size-3 rounded-full border-2 border-surface ${dot}`} />
      </AppView>
      <AppView className="min-w-0 flex-1">
        <AppView row className="items-center gap-2">
          <AppText
            style={{ fontVariant: ['tabular-nums'] }}
            className="text-label-lg font-extrabold text-foreground"
          >
            {headline}
          </AppText>
          {trailing}
        </AppView>
        <AppText className="mt-0.5 text-paragraph-sm text-muted" numberOfLines={2}>
          {area}
        </AppText>
      </AppView>
    </AppView>
  );
}

export interface RideOfferCardProps {
  offer: JobOffer;
  accepting: boolean;
  /** Another offer is being accepted: lock this card's buttons. */
  locked: boolean;
  onAccept: (offer: JobOffer) => void;
  /** The round X: skip this ride at once, no reason asked. */
  onIgnore: (offer: JobOffer) => void;
  /** The small link: pick a reason, then decline. */
  onDecline: (offer: JobOffer) => void;
}

/**
 * A ride request in the incoming list: big total fare, the route as distance + area, a round
 * decline button whose ring is the countdown, and a large Accept. Shows only the total fare and
 * area names (no street address) before the driver accepts.
 */
export function RideOfferCard({
  offer,
  accepting,
  locked,
  onAccept,
  onIgnore,
  onDecline,
}: RideOfferCardProps) {
  const { t } = useTranslation();
  const secondsLeft = useCountdown(offer.expiresAt);
  const [windowSeconds] = useState(() => Math.max(secondsLeft, 1));

  if (secondsLeft <= 0 && !accepting) return null;

  const totalFare = offer.totalFare > 0 ? offer.totalFare : offer.fare + offer.tipAmount;
  const collectAmount =
    offer.paymentSplitMode === 'wallet'
      ? 0
      : offer.cashToCollect > 0 || offer.paymentSplitMode === 'split'
        ? offer.cashToCollect
        : (offer.amountToCollect ?? totalFare);
  const isWalletOnly = offer.paymentSplitMode === 'wallet';
  const isSplit = offer.paymentSplitMode === 'split' && offer.walletPart > 0;
  const isCash = offer.paymentMode === 'cash';
  const paysByUpi = isCash && offer.chosenPaymentMethod === 'UPI';
  const badge = paymentBadgeInfo({
    totalFare,
    walletPart: offer.walletPart,
    cashToCollect: collectAmount,
    paymentSplitMode: offer.paymentSplitMode,
    paymentMode: offer.paymentMode,
    chosenMethod: offer.chosenPaymentMethod,
  });
  const pickupArea = offerAreaLabel(offer.pickupAreaLabel, offer.pickup.label);
  const dropArea = offerAreaLabel(offer.dropAreaLabel, offer.drop.label);

  return (
    <AppView
      className={`rounded-3xl bg-surface p-4 shadow-card ${
        offer.isPriority ? 'border-2 border-brand' : 'border border-divider'
      }`}
    >
      {/* Fare first: the number drivers decide on. */}
      <AppView row className="items-start justify-between gap-3">
        <AppView className="min-w-0 flex-1">
          <AppText
            style={{ fontVariant: ['tabular-nums'] }}
            className="text-heading-lg font-extrabold text-foreground"
            accessibilityLabel={`${t('offer.totalFare')} ${formatRupees(totalFare)}`}
          >
            {formatRupees(totalFare)}
          </AppText>
          <AppText className="text-label-xs font-semibold text-muted" numberOfLines={1}>
            {[offer.vehicle.name, `#${offer.orderNumber}`, formatMinutes(offer.estimatedMinutes)]
              .filter(Boolean)
              .join(' · ')}
          </AppText>
        </AppView>
        <AppView className="items-end gap-1.5">
          <StatusTag label={badge.label} tone={badge.tone} />
          {offer.isPriority ? <PriorityBadge /> : null}
          {offer.tipAmount > 0 ? <TipBadge /> : null}
        </AppView>
      </AppView>

      {/* Route: a line joins pickup and drop. */}
      <AppView className="mt-4">
        <AppView className="absolute bottom-6 left-[5px] top-4 w-0.5 rounded-full bg-divider" />
        <AppView className="gap-4">
          <RouteStop
            dot="bg-pickup"
            headline={
              offer.pickupDistanceKm !== null
                ? `${formatDistance(offer.pickupDistanceKm)} away`
                : 'Pickup'
            }
            area={pickupArea}
          />
          <RouteStop
            dot="bg-brand"
            headline={`${formatDistance(offer.tripDistanceKm)} trip`}
            area={dropArea}
            trailing={
              offer.extraStops > 0 ? (
                <StatusTag
                  label={`+${offer.extraStops} ${offer.extraStops === 1 ? 'stop' : 'stops'}`}
                  tone="neutral"
                />
              ) : null
            }
          />
        </AppView>
      </AppView>

      {/* Wallet split, full-wallet, or special collection note */}
      {isWalletOnly ? (
        <AppView row className="mt-4 items-center gap-2 rounded-2xl bg-success-soft px-3 py-2.5">
          <Icon name="wallet.pass.fill" size={15} tone="success" />
          <AppText className="flex-1 text-paragraph-xs font-semibold text-success">
            Paid via RYNO Wallet · nothing to collect
          </AppText>
        </AppView>
      ) : isSplit ? (
        <AppView row className="mt-4 items-center gap-2 rounded-2xl bg-warning-soft px-3 py-2.5">
          <Icon name="wallet.pass.fill" size={15} tone="warning" />
          <AppText className="flex-1 text-paragraph-xs font-semibold text-warning">
            {formatWalletSplitLine(totalFare, offer.walletPart, collectAmount)}
            {paysByUpi ? ' · show your UPI QR' : ''}
          </AppText>
        </AppView>
      ) : isCash &&
        (offer.paymentTiming === 'on-pickup' || collectAmount !== totalFare || paysByUpi) ? (
        <AppView row className="mt-4 items-center gap-2 rounded-2xl bg-warning-soft px-3 py-2.5">
          <Icon name="banknote" size={15} tone="warning" />
          <AppText className="flex-1 text-paragraph-xs font-semibold text-warning">
            Collect {formatRupees(collectAmount)}{' '}
            {offer.paymentTiming === 'on-pickup' ? 'at pickup' : 'at drop'}
            {paysByUpi ? ' · show your UPI QR' : ''}
          </AppText>
        </AppView>
      ) : null}

      <AppView row className="mt-4 items-center gap-3">
        <DeclineTimerButton
          secondsLeft={secondsLeft}
          windowSeconds={windowSeconds}
          disabled={accepting || locked}
          orderNumber={offer.orderNumber}
          onPress={() => onIgnore(offer)}
        />
        <Button
          label={t('offer.accept')}
          variant="primary"
          size="lg"
          shape="pill"
          loading={accepting}
          disabled={locked && !accepting}
          accessibilityLabel={`${t('offer.accept')} order ${offer.orderNumber}, ${formatRupees(totalFare)}`}
          onPress={() => onAccept(offer)}
          className="flex-1"
        />
      </AppView>

      <AppPressable
        onPress={() => onDecline(offer)}
        disabled={accepting || locked}
        accessibilityRole="button"
        className="mt-1 min-h-11 items-center justify-center"
      >
        <AppText className="text-label-sm font-semibold text-muted">Decline with a reason</AppText>
      </AppPressable>
    </AppView>
  );
}
