import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppPressable,
  AppScrollView,
  AppText,
  AppView,
  Button,
  EmptyState,
  FocusAwareStatusBar,
  Icon,
  ScreenHeader,
  StatusTag,
} from '@/components/ui';
import { OptionSheet } from '@/components/ui/option-sheet';
import {
  DeliveryRequestCard,
  PriorityBadge,
  TipBadge,
  offerAreaLabel,
} from '@/features/driver/components/delivery-request-card';
import { useCountdown } from '@/hooks/use-countdown';
import { useAcceptOffer, useOffers, useRejectOffer } from '@/hooks/use-jobs';
import { useNow } from '@/hooks/use-now';
import { getErrorMessage } from '@/lib/api/api-error';
import { sortOffers } from '@/lib/api/jobs';
import type { JobOffer } from '@/lib/api/models';
import { Alert } from '@/lib/app-alert';
import { formatDistance, formatMinutes, formatRupees } from '@/lib/format';
import { goBack } from '@/lib/go-back';
import { haptics } from '@/lib/haptics';
import { useTranslation } from '@/lib/i18n';
import { playRideAlert, stopRideAlert } from '@/lib/ride-alert-sound';

const IGNORED_REASON = 'Ignored';
const DECLINE_REASONS = ['Too far from me', 'Low fare', 'Vehicle not suitable', 'Taking a break'];

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <AppView className="flex-1 items-center">
      <AppText className="text-label-md font-bold text-foreground">{value}</AppText>
      <AppText className="mt-0.5 text-label-xs font-semibold uppercase tracking-wider text-muted">
        {label}
      </AppText>
    </AppView>
  );
}

function StopRow({ tone, title, subtitle }: { tone: string; title: string; subtitle: string }) {
  return (
    <AppView row className="items-start gap-3">
      <AppView className={`mt-1.5 size-3 rounded-full ${tone}`} />
      <AppView className="min-w-0 flex-1">
        <AppText className="text-label-md font-bold text-foreground" numberOfLines={2}>
          {title}
        </AppText>
        <AppText className="mt-0.5 text-label-xs text-muted" numberOfLines={1}>
          {subtitle}
        </AppText>
      </AppView>
    </AppView>
  );
}

function SingleOfferView({
  offer,
  accepting,
  onAccept,
  onOpenDecline,
  onIgnore,
}: {
  offer: JobOffer;
  accepting: boolean;
  onAccept: (offer: JobOffer) => void;
  onOpenDecline: (offer: JobOffer) => void;
  onIgnore: (offer: JobOffer) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const secondsLeft = useCountdown(offer.expiresAt);
  const [windowSeconds] = useState(() => Math.max(secondsLeft, 1));
  const isUrgent = secondsLeft <= 5;

  useEffect(() => {
    if (secondsLeft === 0 && !accepting) {
      stopRideAlert();
      goBack(router);
    }
  }, [secondsLeft, accepting, router]);

  const totalFare = offer.fare + offer.tipAmount;
  const collectAmount = offer.amountToCollect ?? totalFare;
  const isCash = offer.paymentMode === 'cash';
  const paysByUpi = isCash && offer.chosenPaymentMethod === 'UPI';
  const paymentLabel = paysByUpi ? 'UPI' : isCash ? 'Cash' : 'Paid online';
  const pickupArea = offerAreaLabel(offer.pickupAreaLabel, offer.pickup.label);
  const dropArea = offerAreaLabel(offer.dropAreaLabel, offer.drop.label);

  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />

      <ScreenHeader
        title={offer.isPriority ? 'Priority delivery request' : 'New delivery request'}
        subtitle={[offer.vehicle.name, `Order #${offer.orderNumber}`].filter(Boolean).join(' · ')}
        onBack={() => {
          stopRideAlert();
          goBack(router);
        }}
        variant="transparent"
      />

      <AppScrollView
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 16 }}
        contentContainerClassName="gap-4 px-5 pt-2"
        showsVerticalScrollIndicator={false}
      >
        {offer.isPriority || offer.tipAmount > 0 ? (
          <AppView row className="flex-wrap gap-1.5">
            {offer.isPriority ? <PriorityBadge /> : null}
            {offer.tipAmount > 0 ? <TipBadge /> : null}
          </AppView>
        ) : null}

        <AppView
          className={`overflow-hidden rounded-3xl border bg-surface shadow-card ${
            offer.isPriority ? 'border-2 border-brand' : 'border-divider'
          }`}
        >
          {/* Countdown sits cleanly inside the offer card */}
          <AppView
            accessibilityLabel={`${secondsLeft} seconds left to accept`}
            className={
              isUrgent ? 'bg-danger-soft px-4 pb-3 pt-3.5' : 'bg-brand-soft px-4 pb-3 pt-3.5'
            }
          >
            <AppView row className="items-center justify-between">
              <AppView row className="items-center gap-2">
                <Icon name="clock" size={16} tone={isUrgent ? 'danger' : 'brand-strong'} />
                <AppText className="text-label-sm font-bold text-foreground">Accept within</AppText>
              </AppView>
              <AppText
                style={{ fontVariant: ['tabular-nums'] }}
                className={`text-heading-xs font-extrabold ${isUrgent ? 'text-danger' : 'text-brand'}`}
              >
                {t('offer.expiresIn', { seconds: secondsLeft })}
              </AppText>
            </AppView>
            <AppView className="mt-2 h-1.5 overflow-hidden rounded-full bg-border">
              <AppView
                style={{ width: `${Math.min(100, (secondsLeft / windowSeconds) * 100)}%` }}
                className={`h-full rounded-full ${isUrgent ? 'bg-danger' : 'bg-brand'}`}
              />
            </AppView>
          </AppView>

          <AppView className="p-4">
            {/* Single clean Total fare — no "You earn" and no duplicate secondary fare line */}
            <AppView row className="items-end justify-between border-b border-divider pb-3">
              <AppView>
                <AppText className="text-label-xs font-semibold uppercase tracking-wider text-muted">
                  {t('offer.totalFare')}
                </AppText>
                <AppText
                  style={{ fontVariant: ['tabular-nums'] }}
                  className="text-heading-xl font-extrabold text-foreground"
                >
                  {formatRupees(totalFare)}
                </AppText>
              </AppView>
              <StatusTag
                label={paymentLabel}
                tone={isCash ? 'warning' : 'success'}
                className="mb-1"
              />
            </AppView>

            {/* Area / neighbourhood privacy labels only before acceptance */}
            <AppView className="my-4 gap-3">
              <StopRow tone="bg-pickup" title={pickupArea} subtitle="Pickup area" />
              {offer.extraStops > 0 ? (
                <StopRow
                  tone="bg-subtle"
                  title={`${offer.extraStops} extra ${offer.extraStops === 1 ? 'stop' : 'stops'} on the way`}
                  subtitle="Multi-stop delivery, in order"
                />
              ) : null}
              <StopRow tone="bg-brand" title={dropArea} subtitle="Drop area" />
            </AppView>

            <AppView row className="rounded-2xl bg-surface-muted py-3">
              <Stat
                label="To pickup"
                value={
                  offer.pickupDistanceKm !== null ? formatDistance(offer.pickupDistanceKm) : '—'
                }
              />
              <Stat label="Trip" value={formatDistance(offer.tripDistanceKm)} />
              <Stat label="Est. time" value={formatMinutes(offer.estimatedMinutes)} />
            </AppView>

            {isCash ? (
              <AppView row className="mt-3 items-center gap-2 rounded-2xl bg-warning-soft p-3">
                <Icon name="banknote" size={16} tone="warning" />
                <AppText className="flex-1 text-paragraph-xs font-semibold text-warning">
                  Collect {formatRupees(collectAmount)}{' '}
                  {offer.paymentTiming === 'on-pickup'
                    ? 'from the sender at pickup'
                    : 'from the receiver at drop'}
                  {paysByUpi ? ' · customer chose UPI, show your QR' : ''}
                </AppText>
              </AppView>
            ) : null}
          </AppView>
        </AppView>

        <AppView row className="gap-3 pt-1">
          <Button
            variant="outline"
            size="lg"
            shape="pill"
            label={t('offer.decline')}
            disabled={accepting}
            onPress={() => onOpenDecline(offer)}
            className="flex-1"
          />
          <Button
            label={t('offer.accept')}
            variant="primary"
            size="lg"
            shape="pill"
            loading={accepting}
            onPress={() => onAccept(offer)}
            className="flex-1"
          />
        </AppView>

        <AppPressable
          onPress={() => onIgnore(offer)}
          disabled={accepting}
          accessibilityLabel="Ignore this request"
          className="mt-1 min-h-11 items-center justify-center py-2"
        >
          <AppText className="text-label-sm font-semibold text-muted">Ignore ride</AppText>
        </AppPressable>
      </AppScrollView>
    </AppView>
  );
}

export function IncomingJobScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { offerId } = useLocalSearchParams<{ offerId?: string }>();
  const offersQuery = useOffers(true);
  const now = useNow(1_000);
  const accept = useAcceptOffer();
  const reject = useRejectOffer();
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [declineTarget, setDeclineTarget] = useState<JobOffer | null>(null);

  const liveOffers = sortOffers(
    (offersQuery.data ?? []).filter((o) => Date.parse(o.expiresAt) > now || o.id === acceptingId),
  );

  // Immediately stop any active ride chime when leaving this screen.
  useEffect(() => () => stopRideAlert(), []);

  // Ring with native ride alert sound whenever a brand-new offer enters the queue; stop when empty.
  const seenOfferIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (liveOffers.length === 0) {
      stopRideAlert();
      return;
    }
    const unseen: JobOffer[] = [];
    for (const offer of liveOffers) {
      if (!seenOfferIdsRef.current.has(offer.id)) {
        seenOfferIdsRef.current.add(offer.id);
        unseen.push(offer);
      }
    }
    if (unseen.length > 0) {
      playRideAlert({
        priority: unseen.some((o) => o.isPriority),
        repeat: true,
      });
    }
  }, [liveOffers]);

  const handleAccept = async (offer: JobOffer) => {
    if (accept.isPending) return;
    stopRideAlert();
    setAcceptingId(offer.id);
    try {
      await accept.mutateAsync(offer);
      haptics.success();
      router.replace('/active-delivery');
    } catch (error) {
      setAcceptingId(null);
      Alert.alert('Request unavailable', getErrorMessage(error));
      if (liveOffers.length <= 1) goBack(router);
    }
  };

  const handleDeclineReason = (reason: string) => {
    stopRideAlert();
    const target = declineTarget;
    setDeclineTarget(null);
    if (!target) return;
    reject.mutate({ offerId: target.id, reason });
    if (liveOffers.length <= 1) goBack(router);
  };

  const handleIgnore = (offer: JobOffer) => {
    stopRideAlert();
    reject.mutate({ offerId: offer.id, reason: IGNORED_REASON });
    if (liveOffers.length <= 1) goBack(router);
  };

  if (liveOffers.length === 0) {
    return (
      <AppView
        style={{ paddingBottom: Math.max(insets.bottom, 20) + 12 }}
        className="flex-1 items-center justify-center bg-background p-6"
      >
        <EmptyState
          icon="box.truck"
          title={offersQuery.isLoading ? 'Loading request…' : 'This request is no longer available'}
          actionLabel="Back to home"
          onAction={() => goBack(router)}
        />
      </AppView>
    );
  }

  // Focused view when a single offer is live (or deep-linked to the only live offer).
  if (liveOffers.length === 1) {
    const single = liveOffers.find((o) => o.id === offerId) ?? liveOffers[0];
    return (
      <>
        <SingleOfferView
          key={single.id}
          offer={single}
          accepting={acceptingId === single.id}
          onAccept={handleAccept}
          onOpenDecline={setDeclineTarget}
          onIgnore={handleIgnore}
        />
        <OptionSheet
          isPresented={declineTarget !== null}
          title="Why are you declining?"
          options={DECLINE_REASONS}
          cancelLabel="Keep request"
          onSelect={handleDeclineReason}
          onDismiss={() => setDeclineTarget(null)}
        />
      </>
    );
  }

  // Compact multi-offer queue: fits 3+ compact offer cards cleanly in viewport, priority pinned top.
  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />

      <ScreenHeader
        title={t('offer.newRequests', { count: liveOffers.length })}
        subtitle="Priority requests pinned at top · tap Accept on your preferred order"
        onBack={() => {
          stopRideAlert();
          goBack(router);
        }}
        variant="surface"
      />

      <AppScrollView
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 16 }}
        contentContainerClassName="gap-2.5 px-4 pt-3"
        showsVerticalScrollIndicator={false}
      >
        {liveOffers.map((offer) => (
          <DeliveryRequestCard
            key={offer.id}
            offer={offer}
            compact
            accepting={acceptingId === offer.id}
            onAccept={handleAccept}
            onDecline={setDeclineTarget}
          />
        ))}
      </AppScrollView>

      <OptionSheet
        isPresented={declineTarget !== null}
        title="Why are you declining?"
        options={DECLINE_REASONS}
        cancelLabel="Keep request"
        onSelect={handleDeclineReason}
        onDismiss={() => setDeclineTarget(null)}
      />
    </AppView>
  );
}
