import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppPressable,
  AppScrollView,
  AppText,
  AppView,
  EmptyState,
  FocusAwareStatusBar,
  Icon,
  ScreenHeader,
} from '@/components/ui';
import { OptionSheet } from '@/components/ui/option-sheet';
import { RideOfferCard } from '@/features/driver/components/ride-offer-card';
import { useAcceptOffer, useCacheJob, useOffers, useRejectOffer } from '@/hooks/use-jobs';
import { useNow } from '@/hooks/use-now';
import { getErrorMessage, toApiError } from '@/lib/api/api-error';
import { jobsApi, sortOffers } from '@/lib/api/jobs';
import type { JobOffer } from '@/lib/api/models';
import { Alert } from '@/lib/app-alert';
import { goBack } from '@/lib/go-back';
import { haptics } from '@/lib/haptics';
import { useTranslation } from '@/lib/i18n';
import {
  isRideAlertSoundEnabled,
  playRideAlert,
  setRideAlertSoundEnabled,
  stopRideAlert,
} from '@/lib/ride-alert-sound';

const IGNORED_REASON = 'Ignored';
const DECLINE_REASONS = ['Too far from me', 'Low fare', 'Vehicle not suitable', 'Taking a break'];

/** Ride alert sound on/off, like the switch on the Account screen; turning it off silences now. */
function SoundToggle() {
  const [on, setOn] = useState(() => isRideAlertSoundEnabled());
  const toggle = () => {
    const next = !on;
    setOn(next);
    setRideAlertSoundEnabled(next);
    if (!next) stopRideAlert();
    haptics.selection();
  };
  return (
    <AppPressable
      onPress={toggle}
      accessibilityRole="switch"
      accessibilityState={{ checked: on }}
      accessibilityLabel="Ride alert sound"
      hitSlop={8}
      className={`min-h-9 flex-row items-center gap-1.5 rounded-full px-3 ${
        on ? 'bg-success' : 'bg-surface-muted'
      }`}
    >
      <AppText className={`text-label-sm font-bold ${on ? 'text-brand-foreground' : 'text-muted'}`}>
        {on ? 'ON' : 'OFF'}
      </AppText>
      <Icon
        name={on ? 'speaker.wave.2.fill' : 'speaker.slash.fill'}
        size={16}
        tone={on ? 'brand-foreground' : 'muted'}
      />
    </AppPressable>
  );
}

export function IncomingJobScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { offerId: deepLinkOfferId } = useLocalSearchParams<{ offerId?: string }>();
  const insets = useSafeAreaInsets();
  const offersQuery = useOffers(true);
  const now = useNow(1_000);
  const accept = useAcceptOffer();
  const cacheJob = useCacheJob();
  const reject = useRejectOffer();
  const [acceptingId, setAcceptingId] = useState<string | null>(null);
  const [declineTarget, setDeclineTarget] = useState<JobOffer | null>(null);

  // If opened via floating-bubble deep link (`incoming-job?offerId=...`), pin that offer first.
  const liveOffers = useMemo(() => {
    const sortedLive = sortOffers(
      (offersQuery.data ?? []).filter((o) => Date.parse(o.expiresAt) > now || o.id === acceptingId),
    );
    if (!deepLinkOfferId || !sortedLive.some((o) => o.id === deepLinkOfferId)) {
      return sortedLive;
    }
    return [
      ...sortedLive.filter((o) => o.id === deepLinkOfferId),
      ...sortedLive.filter((o) => o.id !== deepLinkOfferId),
    ];
  }, [offersQuery.data, now, acceptingId, deepLinkOfferId]);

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

  const handleIgnore = (offer: JobOffer) => {
    stopRideAlert();
    haptics.selection();
    reject.mutate({ offerId: offer.id, reason: IGNORED_REASON });
  };

  // Every request ran out while the list was open: go back rather than show an empty page.
  const hadOffersRef = useRef(false);
  useEffect(() => {
    if (liveOffers.length > 0) hadOffersRef.current = true;
    else if (hadOffersRef.current && acceptingId === null) goBack(router);
  }, [liveOffers.length, acceptingId, router]);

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
      const apiErr = toApiError(error);
      // §11.3 race: two accepts raced and the driver already won another offer -> open active delivery!
      if (apiErr.status === 409 && apiErr.code === 'DRIVER_NOT_AVAILABLE') {
        const active = await jobsApi.getActiveJob().catch(() => null);
        if (active) {
          cacheJob(active);
          haptics.success();
          router.replace('/active-delivery');
          return;
        }
      }
      const isTransient = apiErr.kind === 'network' || apiErr.kind === 'timeout';
      Alert.alert(isTransient ? 'Connection issue' : 'Request unavailable', getErrorMessage(error));
      if (!isTransient && liveOffers.length <= 1) goBack(router);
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

  // Every live request as a card (priority first); accept or decline straight from the list.
  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />

      <ScreenHeader
        title={
          liveOffers.length === 1
            ? 'New delivery request'
            : t('offer.newRequests', { count: liveOffers.length })
        }
        subtitle="Accept before the ring runs out"
        onBack={() => {
          stopRideAlert();
          goBack(router);
        }}
        variant="surface"
        right={<SoundToggle />}
      />

      <AppScrollView
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 16 }}
        contentContainerClassName="gap-3 px-4 pt-3"
        showsVerticalScrollIndicator={false}
      >
        {liveOffers.map((offer) => (
          <RideOfferCard
            key={offer.id}
            offer={offer}
            accepting={acceptingId === offer.id}
            locked={acceptingId !== null}
            onAccept={handleAccept}
            onIgnore={handleIgnore}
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
