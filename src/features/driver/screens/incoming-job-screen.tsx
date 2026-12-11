import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppPressable,
  AppScrollView,
  AppText,
  AppView,
  Button,
  FocusAwareStatusBar,
  Icon,
  LiquidGlassBackButton,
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

const IGNORED_REASON = 'Ignored';
const DECLINE_REASONS = ['Too far from me', 'Low fare', 'Vehicle not suitable', 'Taking a break'];

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <AppView className="flex-1 items-center">
      <AppText className="text-[15px] font-black text-foreground">{value}</AppText>
      <AppText className="mt-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-muted">
        {label}
      </AppText>
    </AppView>
  );
}

function StopRow({ tone, title, subtitle }: { tone: string; title: string; subtitle: string }) {
  return (
    <AppView row className="items-start gap-3">
      <AppView className={`mt-1.5 h-3 w-3 rounded-full ${tone}`} />
      <AppView className="flex-1">
        <AppText className="text-[15px] font-bold text-foreground" numberOfLines={2}>
          {title}
        </AppText>
        <AppText className="mt-0.5 text-[12px] text-muted" numberOfLines={1}>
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
    if (secondsLeft === 0 && !accepting) goBack(router);
  }, [secondsLeft, accepting, router]);

  const totalFare = offer.fare + offer.tipAmount;
  const collectAmount = offer.amountToCollect ?? totalFare;
  const isCash = offer.paymentMode === 'cash';
  const paysByUpi = isCash && offer.chosenPaymentMethod === 'UPI';
  const paymentLabel = paysByUpi ? 'UPI' : isCash ? 'Cash' : 'Paid online';
  const pickupArea = offerAreaLabel(offer.pickupAreaLabel, offer.pickup.label);
  const dropArea = offerAreaLabel(offer.dropAreaLabel, offer.drop.label);

  return (
    <AppView className="flex-1 bg-[#FBFBFC] dark:bg-background">
      <FocusAwareStatusBar />

      <AppView style={{ paddingTop: Math.max(insets.top, 12) + 8 }} className="px-5 pb-1">
        <AppView row className="items-center gap-3">
          <LiquidGlassBackButton onPress={() => goBack(router)} />
          <AppView className="flex-1">
            {offer.isPriority || offer.tipAmount > 0 ? (
              <AppView row className="mb-1 flex-wrap gap-1.5">
                {offer.isPriority ? <PriorityBadge /> : null}
                {offer.tipAmount > 0 ? <TipBadge /> : null}
              </AppView>
            ) : null}
            <AppText className="text-[22px] font-black tracking-tight text-foreground">
              {offer.isPriority ? 'Priority delivery request' : 'New delivery request'}
            </AppText>
            <AppText className="text-[12.5px] font-semibold text-muted" numberOfLines={1}>
              {[offer.vehicle.name, `Order #${offer.orderNumber}`].filter(Boolean).join(' · ')}
            </AppText>
          </AppView>
        </AppView>
      </AppView>

      <AppScrollView
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 16 }}
        contentContainerClassName="px-5 pt-4 gap-4"
        showsVerticalScrollIndicator={false}
      >
        <AppView
          className={`overflow-hidden rounded-[26px] border bg-card shadow-sm ${
            offer.isPriority ? 'border-2 border-brand' : 'border-border/80'
          }`}
        >
          {/* Countdown sits cleanly inside the offer card */}
          <AppView
            accessibilityLabel={`${secondsLeft} seconds left to accept`}
            className={
              isUrgent ? 'bg-red-500/10 px-4 pb-3 pt-3.5' : 'bg-brand-soft px-4 pb-3 pt-3.5'
            }
          >
            <AppView row className="items-center justify-between">
              <AppView row className="items-center gap-2">
                <Icon name="clock" size={16} color={isUrgent ? '#dc2626' : '#ea580c'} />
                <AppText className="text-[13px] font-bold text-foreground">Accept within</AppText>
              </AppView>
              <AppText
                style={{ fontVariant: ['tabular-nums'] }}
                className={`text-[20px] font-black ${isUrgent ? 'text-red-600' : 'text-brand'}`}
              >
                {t('offer.expiresIn', { seconds: secondsLeft })}
              </AppText>
            </AppView>
            <AppView className="mt-2 h-1.5 overflow-hidden rounded-full bg-black/10 dark:bg-white/15">
              <AppView
                style={{ width: `${Math.min(100, (secondsLeft / windowSeconds) * 100)}%` }}
                className={`h-full rounded-full ${isUrgent ? 'bg-red-500' : 'bg-brand'}`}
              />
            </AppView>
          </AppView>

          <AppView className="p-4">
            {/* Single clean Total fare — no "You earn" and no duplicate secondary fare line */}
            <AppView row className="items-end justify-between border-b border-border/40 pb-3">
              <AppView>
                <AppText className="text-[12px] font-semibold uppercase tracking-wider text-muted">
                  {t('offer.totalFare')}
                </AppText>
                <AppText className="text-[34px] font-black leading-tight text-foreground">
                  {formatRupees(totalFare)}
                </AppText>
              </AppView>
              <AppView
                className={`mb-1 rounded-full px-3 py-1 ${isCash ? 'bg-amber-500/15' : 'bg-emerald-500/15'}`}
              >
                <AppText
                  className={`text-[12px] font-bold ${
                    isCash
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-emerald-700 dark:text-emerald-400'
                  }`}
                >
                  {paymentLabel}
                </AppText>
              </AppView>
            </AppView>

            {/* Area / neighbourhood privacy labels only before acceptance */}
            <AppView className="my-4 gap-3">
              <StopRow tone="bg-emerald-500" title={pickupArea} subtitle="Pickup area" />
              {offer.extraStops > 0 ? (
                <StopRow
                  tone="bg-neutral-500"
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
              <AppView row className="mt-3 items-center gap-2 rounded-2xl bg-amber-500/10 p-3">
                <Icon name="banknote" size={16} color="#d97706" />
                <AppText className="flex-1 text-[12px] font-medium text-amber-800 dark:text-amber-300">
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
          <AppPressable
            onPress={() => onOpenDecline(offer)}
            disabled={accepting}
            pressScale={0.96}
            className="flex-1 items-center justify-center rounded-full border border-border bg-card py-4 active:bg-neutral-100 dark:active:bg-neutral-800"
          >
            <AppText className="text-[15px] font-bold text-foreground">
              {t('offer.decline')}
            </AppText>
          </AppPressable>
          <Button
            label={t('offer.accept')}
            variant="brand"
            size="lg"
            loading={accepting}
            onPress={() => onAccept(offer)}
            className="flex-1 rounded-full"
            textClassName="font-extrabold text-[15px]"
          />
        </AppView>

        <AppPressable
          onPress={() => onIgnore(offer)}
          disabled={accepting}
          accessibilityLabel="Ignore this request"
          className="mt-1 items-center py-2"
        >
          <AppText className="text-[13px] font-semibold text-muted">Ignore ride</AppText>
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

  // Trigger haptic feedback whenever a brand new live offer arrives while this screen is open.
  const seenOfferIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    let hasNew = false;
    for (const o of liveOffers) {
      if (!seenOfferIdsRef.current.has(o.id)) {
        seenOfferIdsRef.current.add(o.id);
        hasNew = true;
      }
    }
    if (hasNew) haptics.success();
  }, [liveOffers]);

  const handleAccept = async (offer: JobOffer) => {
    if (accept.isPending) return;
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
    const target = declineTarget;
    setDeclineTarget(null);
    if (!target) return;
    reject.mutate({ offerId: target.id, reason });
    if (liveOffers.length <= 1) goBack(router);
  };

  const handleIgnore = (offer: JobOffer) => {
    reject.mutate({ offerId: offer.id, reason: IGNORED_REASON });
    if (liveOffers.length <= 1) goBack(router);
  };

  if (liveOffers.length === 0) {
    return (
      <AppView
        style={{ paddingBottom: Math.max(insets.bottom, 20) + 12 }}
        className="flex-1 items-center justify-center bg-background p-6"
      >
        <Icon name="box.truck" size={48} tone="icon-subtle" />
        <AppText className="mt-3 text-center text-[18px] font-bold text-foreground">
          {offersQuery.isLoading ? 'Loading request…' : 'This request is no longer available'}
        </AppText>
        <Button label="Back to home" onPress={() => goBack(router)} className="mt-6" />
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
    <AppView className="flex-1 bg-[#FBFBFC] dark:bg-background">
      <FocusAwareStatusBar />

      <AppView
        style={{ paddingTop: Math.max(insets.top, 12) + 6 }}
        className="border-b border-border/50 bg-[#FBFBFC] px-4 pb-3 dark:bg-background"
      >
        <AppView row className="items-center gap-3">
          <LiquidGlassBackButton onPress={() => goBack(router)} />
          <AppView className="flex-1">
            <AppText className="text-[20px] font-black tracking-tight text-foreground">
              {t('offer.newRequests', { count: liveOffers.length })}
            </AppText>
            <AppText className="text-[12px] font-medium text-muted">
              Priority requests pinned at top · tap Accept on your preferred order
            </AppText>
          </AppView>
        </AppView>
      </AppView>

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
