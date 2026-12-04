import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';

import { Alert } from '@/lib/app-alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppPressable,
  AppScrollView,
  AppText,
  AppView,
  Button,
  FocusAwareStatusBar,
  Icon,
} from '@/components/ui';
import { OptionSheet } from '@/components/ui/option-sheet';
import { useCountdown } from '@/hooks/use-countdown';
import { useAcceptOffer, useOffers, useRejectOffer } from '@/hooks/use-jobs';
import { getErrorMessage } from '@/lib/api/api-error';
import type { JobOffer } from '@/lib/api/models';
import { formatDistance, formatMinutes, formatRupees } from '@/lib/format';

import { goBack } from '@/lib/go-back';
import { PriorityBadge, TipBadge } from '@/features/driver/components/delivery-request-card';

const IGNORED_REASON = 'Ignored';
const DECLINE_REASONS = ['Too far from me', 'Low fare', 'Vehicle not suitable', 'Taking a break'];

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <AppView className="flex-1 items-center">
      <AppText className="text-[16px] font-black text-foreground">{value}</AppText>
      <AppText className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-muted">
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

function OfferDetails({ offer }: { offer: JobOffer }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const secondsLeft = useCountdown(offer.expiresAt);
  // The window length isn't sent, so the first value seen on opening is the bar's full width.
  const [windowSeconds] = useState(() => Math.max(secondsLeft, 1));
  const isUrgent = secondsLeft <= 5;
  const accept = useAcceptOffer();
  const reject = useRejectOffer();
  const [declineSheetOpen, setDeclineSheetOpen] = useState(false);

  // Not accepted in time: the offer goes to the next driver, so leave this screen.
  useEffect(() => {
    if (secondsLeft === 0 && !accept.isPending) goBack(router);
  }, [secondsLeft, accept.isPending, router]);

  // mutateAsync: accepting removes this offer from the cache and unmounts the view.
  const handleAccept = async () => {
    try {
      await accept.mutateAsync(offer);
      router.replace('/active-delivery');
    } catch (error) {
      Alert.alert('Request unavailable', getErrorMessage(error));
      goBack(router);
    }
  };

  const declineWithReason = (reason: string) => {
    reject.mutate({ offerId: offer.id, reason });
    goBack(router);
  };

  // Dismisses the request with no questions; the backend records it as a rejection like any other.
  const ignoreOffer = () => {
    reject.mutate({ offerId: offer.id, reason: IGNORED_REASON });
    goBack(router);
  };

  const isCash = offer.paymentMode === 'cash';
  // Not paid online yet: the customer picked cash or UPI on booking.
  const paysByUpi = isCash && offer.chosenPaymentMethod === 'UPI';

  return (
    <AppView className="flex-1 bg-[#FBFBFC] dark:bg-background">
      <FocusAwareStatusBar />

      <AppView style={{ paddingTop: Math.max(insets.top, 12) + 8 }} className="px-5 pb-1">
        {offer.isPriority || offer.tipAmount > 0 ? (
          <AppView row className="mb-1.5 flex-wrap gap-2">
            {offer.isPriority ? <PriorityBadge /> : null}
            {offer.tipAmount > 0 ? <TipBadge /> : null}
          </AppView>
        ) : null}
        <AppText className="text-[24px] font-black tracking-tight text-foreground">
          {offer.isPriority ? 'Priority delivery request' : 'New delivery request'}
        </AppText>
        <AppText className="text-[13px] font-semibold text-muted" numberOfLines={2}>
          {[offer.vehicle.name, `Order #${offer.orderNumber}`].filter(Boolean).join(' · ')}
        </AppText>
      </AppView>

      <AppScrollView
        contentContainerClassName="px-5 pb-12 pt-4 gap-4"
        showsVerticalScrollIndicator={false}
      >
        <AppView className="overflow-hidden rounded-[28px] border border-border/80 bg-card shadow-sm">
          {/* The countdown belongs to this request, so it sits inside the same card. */}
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
                className={`text-[20px] font-black tabular-nums ${isUrgent ? 'text-red-600' : 'text-brand'}`}
              >
                {secondsLeft}s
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
            <AppView row className="items-end justify-between border-b border-border/40 pb-3">
              <AppView>
                <AppText className="text-[12px] font-semibold uppercase tracking-wider text-muted">
                  {offer.driverEarning !== null ? 'You earn' : 'Trip fare'}
                </AppText>
                {/* One figure: a tip the customer adds is counted in, live. */}
                <AppText className="text-[32px] font-black leading-tight text-foreground">
                  {formatRupees((offer.driverEarning ?? offer.fare) + offer.tipAmount)}
                </AppText>
              </AppView>
              <AppView className="items-end">
                <AppView
                  className={`rounded-full px-3 py-1 ${isCash ? 'bg-amber-500/15' : 'bg-emerald-500/15'}`}
                >
                  <AppText
                    className={`text-[12px] font-bold ${
                      isCash
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-emerald-700 dark:text-emerald-400'
                    }`}
                  >
                    {paysByUpi ? 'UPI' : isCash ? 'Cash' : 'Paid online'}
                  </AppText>
                </AppView>
                <AppText className="mt-1 text-[12px] text-muted">
                  Fare {formatRupees(offer.fare)}
                </AppText>
              </AppView>
            </AppView>

            <AppView className="my-4 gap-3">
              <StopRow
                tone="bg-emerald-500"
                title={offer.pickup.label}
                subtitle={['Pickup', offer.pickup.houseNumber].filter(Boolean).join(' · ')}
              />
              {offer.extraStops > 0 ? (
                <StopRow
                  tone="bg-neutral-500"
                  title={`${offer.extraStops} extra ${offer.extraStops === 1 ? 'stop' : 'stops'} on the way`}
                  subtitle="Multi-stop delivery, in order"
                />
              ) : null}
              <StopRow
                tone="bg-brand"
                title={offer.drop.label}
                subtitle={['Drop', offer.drop.houseNumber].filter(Boolean).join(' · ')}
              />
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
                  Collect {formatRupees(offer.fare)}{' '}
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
            onPress={() => setDeclineSheetOpen(true)}
            disabled={accept.isPending}
            pressScale={0.96}
            className="flex-1 items-center justify-center rounded-full border border-border bg-card py-4 active:bg-neutral-100"
          >
            <AppText className="text-[15px] font-bold text-foreground">Decline</AppText>
          </AppPressable>
          <Button
            label="Accept trip"
            variant="brand"
            size="lg"
            loading={accept.isPending}
            onPress={handleAccept}
            className="flex-1"
            textClassName="font-extrabold text-[15px]"
          />
        </AppView>
        <AppPressable
          onPress={ignoreOffer}
          disabled={accept.isPending}
          accessibilityLabel="Ignore this request"
          className="mt-1 items-center py-2"
        >
          <AppText className="text-[13px] font-semibold text-muted">Ignore ride</AppText>
        </AppPressable>
      </AppScrollView>

      <OptionSheet
        isPresented={declineSheetOpen}
        title="Why are you declining?"
        options={DECLINE_REASONS}
        cancelLabel="Keep request"
        onSelect={declineWithReason}
        onDismiss={() => setDeclineSheetOpen(false)}
      />
    </AppView>
  );
}

export function IncomingJobScreen() {
  const router = useRouter();
  const { offerId } = useLocalSearchParams<{ offerId?: string }>();
  const offersQuery = useOffers(true);
  const offer = offersQuery.data?.find((o) => o.id === offerId) ?? offersQuery.data?.[0];

  if (!offer) {
    return (
      <AppView className="flex-1 items-center justify-center bg-background p-6">
        <Icon name="box.truck" size={48} tone="icon-subtle" />
        <AppText className="mt-3 text-[18px] font-bold text-foreground">
          {offersQuery.isLoading ? 'Loading request…' : 'This request is no longer available'}
        </AppText>
        <Button label="Back to home" onPress={() => goBack(router)} className="mt-6" />
      </AppView>
    );
  }

  return <OfferDetails key={offer.id} offer={offer} />;
}
