import { useMapOverlayInset } from '@/components/layout';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Linking } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppPressable,
  AppSpinner,
  AppText,
  AppView,
  Button,
  EmptyState,
  FocusAwareStatusBar,
  Icon,
  LiquidGlassBackButton,
} from '@/components/ui';
import { OptionSheet } from '@/components/ui/option-sheet';
import { useAppRules } from '@/hooks/use-content';
import { useActiveJob, useArriveAtDrop, useArriveAtPickup, useCancelJob } from '@/hooks/use-jobs';
import { useSos } from '@/hooks/use-support';
import { getErrorMessage } from '@/lib/api/api-error';
import type { DriverJob } from '@/lib/api/models';
import type { Incident } from '@/lib/api/safety';
import { Alert } from '@/lib/app-alert';
import { formatDistance, formatRupees } from '@/lib/format';
import { distanceKm } from '@/lib/geo';
import { haptics } from '@/lib/haptics';
import { useTranslation } from '@/lib/i18n';
import { openGoogleMapsDirections } from '@/lib/navigation-apps';
import { useLocationStore } from '@/stores/location-store';

import { ReportProblemSheet } from '../components/report-problem-sheet';
import { RouteMap } from '../components/route-map';
import { useLiveChatUnread } from '../hooks/use-live-chat-unread';
import { currentStop, hasPaidWaiting } from '../job-stage';

const CANCEL_REASONS = [
  'Customer not reachable',
  'Parcel not ready',
  'Parcel too large for my vehicle',
  'Vehicle breakdown',
];

function useLeg(job: DriverJob) {
  const current = useLocationStore((s) => s.current);
  const stop = currentStop(job.status);
  const target = stop === 'pickup' ? job.pickup : job.drop;
  const straightKm = current && target.location ? distanceKm(current, target.location) : null;
  return { stop, target, driver: current, straightKm };
}

/** Everything the sender gave for this stop, so the driver can find the door without calling. */
function addressLines(job: DriverJob, stop: 'pickup' | 'drop', label: string, houseNumber: string) {
  const stops = job.stops ?? [];
  const match =
    stop === 'pickup'
      ? stops.find((s) => s.stopType === 'PICKUP')
      : (stops.find((s) => s.stopId === job.currentStopId) ??
        [...stops].reverse().find((s) => s.stopType === 'DROP' || s.stopType === 'WAYPOINT'));
  const dedupe = (text: string) =>
    text
      .split(', ')
      .filter((part, i, parts) => part !== parts[i - 1])
      .join(', ');
  return [
    houseNumber,
    dedupe(match?.addressLine1 ?? label),
    match?.addressLine2,
    match?.landmark ? `Landmark: ${match.landmark}` : null,
    match?.instruction ? `Note: ${match.instruction}` : null,
  ].filter((line, i, all): line is string => Boolean(line) && all.indexOf(line) === i);
}

/** Pending intermediate delivery & waypoint stops before the final drop, for the map. */
function viaStops(job: DriverJob) {
  const deliveryStops = (job.stops ?? []).filter(
    (s) => s.stopType === 'DROP' || s.stopType === 'WAYPOINT',
  );
  return deliveryStops
    .slice(0, -1)
    .filter(
      (s) =>
        s.status !== 'COMPLETED' &&
        s.status !== 'FAILED' &&
        s.stopId !== job.currentStopId &&
        s.location,
    )
    .map((s) => ({
      latitude: Number(s.location?.latitude),
      longitude: Number(s.location?.longitude),
    }));
}

function normalizeMethodLabel(label: string | null | undefined): string {
  const trimmed = (label ?? '').trim();
  if (!trimmed || trimmed.toUpperCase() === 'NONE' || trimmed === '—') return '';
  return trimmed;
}

function ActiveDelivery({ job }: { job: DriverJob }) {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const overlayInset = useMapOverlayInset();
  const leg = useLeg(job);
  const { arrivalGeofenceMeters } = useAppRules();
  const arriveAtPickup = useArriveAtPickup();
  const arriveAtDrop = useArriveAtDrop();
  const cancelJob = useCancelJob();
  const sos = useSos();
  const [cancelSheetOpen, setCancelSheetOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [activeSos, setActiveSos] = useState<Incident | null>(null);

  const isPickup = leg.stop === 'pickup';
  const contact = isPickup ? job.sender : (job.drop.contact ?? job.sender);
  const hasArrived =
    job.status === 'arrived_at_pickup' ||
    job.status === 'arrived_at_drop' ||
    job.status === 'awaiting_payment';
  const busy = arriveAtPickup.isPending || arriveAtDrop.isPending;

  const deliveryStops = (job.stops ?? []).filter(
    (s) => s.stopType === 'DROP' || s.stopType === 'WAYPOINT',
  );
  const activeStopDetail = job.stops?.find((s) => s.stopId === job.currentStopId) ?? null;
  const activeDeliveryIndex = activeStopDetail
    ? deliveryStops.findIndex((s) => s.stopId === activeStopDetail.stopId)
    : -1;
  const isWaypointStop = !isPickup && activeStopDetail?.stopType === 'WAYPOINT';
  const finalDrop = deliveryStops.at(-1);
  const isMiddleDrop =
    !isPickup &&
    (isWaypointStop ||
      (Boolean(finalDrop) &&
        Boolean(job.currentStopId) &&
        finalDrop?.stopId !== job.currentStopId));

  const markArrived = () => {
    const mutation = isPickup ? arriveAtPickup : arriveAtDrop;
    mutation.mutate(job.id, {
      onSuccess: () => router.push(isPickup ? '/pickup-verification' : '/drop-verification'),
      onError: (error) => Alert.alert('Could not update trip', getErrorMessage(error)),
    });
  };

  const handlePrimary = () => {
    if (hasArrived) {
      router.push(isPickup ? '/pickup-verification' : '/drop-verification');
      return;
    }
    if (leg.straightKm !== null && leg.straightKm * 1000 > arrivalGeofenceMeters) {
      Alert.alert(
        'Not at the location yet',
        `You are about ${formatDistance(leg.straightKm)} from the ${isPickup ? 'pickup' : isWaypointStop ? 'stop' : 'drop'} point. Get within ${arrivalGeofenceMeters} m to mark arrival. If you are already there, contact support.`,
        [
          { text: 'Get help', onPress: () => router.push('/support') },
          { text: 'Keep driving', style: 'cancel' },
        ],
      );
      return;
    }
    markArrived();
  };

  const handleSosPress = () => {
    Alert.alert(
      t('trip.emergencySos'),
      `Trigger an emergency SOS alert for Order #${job.number}? Our safety team will receive your live GPS location immediately.`,
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: 'Call 112', onPress: () => Linking.openURL('tel:112') },
        {
          text: 'Send SOS',
          style: 'destructive',
          onPress: () => {
            haptics.error();
            sos.mutate(undefined, {
              onSuccess: (incident) => {
                setActiveSos(incident);
                Alert.alert(
                  'SOS alert sent',
                  `Emergency incident #${incident.number} is active. Our safety team has your live location and will reach out immediately.`,
                  [
                    { text: 'Call 112', onPress: () => Linking.openURL('tel:112') },
                    { text: t('common.ok'), style: 'cancel' },
                  ],
                );
              },
              onError: (error) => {
                Alert.alert(
                  'Could not send SOS',
                  `${getErrorMessage(error)}\n\nIf you are in immediate danger, call 112 now.`,
                  [
                    {
                      text: 'Call 112',
                      style: 'destructive',
                      onPress: () => Linking.openURL('tel:112'),
                    },
                    { text: t('common.ok'), style: 'cancel' },
                  ],
                );
              },
            });
          },
        },
      ],
    );
  };

  // Cancellation is only allowed BEFORE pickup has occurred.
  const canCancel =
    !job.pickedUpAt &&
    isPickup &&
    (job.status === 'heading_to_pickup' || job.status === 'arrived_at_pickup');

  const cancelWithReason = async (reason: string) => {
    if (!canCancel) {
      Alert.alert(
        'Cannot cancel order',
        'Goods have already been picked up. Mid-ride cancellations are not permitted. Please complete the delivery.',
      );
      return;
    }
    try {
      await cancelJob.mutateAsync({ id: job.id, reason });
      router.replace('/home');
    } catch (error) {
      Alert.alert('Could not cancel', getErrorMessage(error));
    }
  };

  const primaryLabel = hasArrived
    ? isPickup
      ? t('trip.verifyPickup')
      : job.status === 'awaiting_payment'
        ? t('trip.collectPayment')
        : isWaypointStop
          ? 'Complete stop'
          : t('trip.verifyDrop')
    : isPickup
      ? t('trip.arrivedPickup')
      : isWaypointStop || isMiddleDrop
        ? t('trip.arrivedStop')
        : t('trip.arrivedDrop');

  const payment = job.payment;
  const cleanMethod = normalizeMethodLabel(payment.methodLabel);
  const collectedOnline = payment.collectedVia === 'online' || payment.collectedVia === 'upi';
  const showCollectAmount =
    payment.mode === 'cash' &&
    payment.status !== 'collected' &&
    !isMiddleDrop &&
    ((isPickup && payment.timing === 'on-pickup') ||
      (!isPickup && payment.timing === 'on-delivery'));
  // Once finalized (`hasFinalAmount`), `job.fare` already includes `job.tipTotal`.
  const totalFare = payment.hasFinalAmount ? job.fare : job.fare + job.tipTotal;

  const paymentNote =
    payment.mode === 'prepaid'
      ? cleanMethod
        ? `Paid online · ${cleanMethod}`
        : 'Prepaid · Online'
      : payment.status === 'collected'
        ? `Collected via ${collectedOnline ? cleanMethod || 'UPI' : 'cash'}`
        : isMiddleDrop
          ? 'No payment at this stop · collect at the final drop'
          : `Collect ${payment.chosenMethod === 'UPI' ? 'by UPI' : 'cash'} ${
              payment.timing === 'on-pickup' ? 'at pickup' : 'at drop'
            }${!payment.hasFinalAmount && hasPaidWaiting(job) ? ' + waiting charge' : ''}`;

  const stopStepTitle = isPickup
    ? 'Pickup address'
    : deliveryStops.length > 1 && activeDeliveryIndex >= 0
      ? isMiddleDrop
        ? `Stop ${activeDeliveryIndex + 1} of ${deliveryStops.length}${isWaypointStop ? ' · Waypoint' : ''}`
        : `Final drop (${activeDeliveryIndex + 1} of ${deliveryStops.length})`
      : 'Drop address';

  const items = job.items;
  const goodsSummaryLine = items
    ? [items.goodsTypeName, items.declaredWeightKg != null ? `${items.declaredWeightKg} kg` : null]
        .filter(Boolean)
        .join(' · ')
    : '';

  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />

      <RouteMap
        pickup={job.pickup.location}
        drop={job.drop.location}
        via={viaStops(job)}
        driver={leg.driver}
        focus={leg.stop}
        padding={{ top: insets.top + 70, right: 60, bottom: 60, left: 60 }}
      />

      <AppView
        row
        style={{ top: insets.top + 8, left: overlayInset + 16, right: overlayInset + 16 }}
        className="absolute z-20 items-center justify-between gap-2"
      >
        <LiquidGlassBackButton onPress={() => router.replace('/home')} />

        <AppView row className="items-center gap-2">
          <AppPressable
            onPress={handleSosPress}
            disabled={sos.isPending}
            pressScale={0.94}
            accessibilityRole="button"
            accessibilityLabel={t('trip.emergencySos')}
            className="flex-row items-center gap-1.5 rounded-full bg-danger px-3.5 py-2.5 shadow-floating"
          >
            {sos.isPending ? (
              <AppSpinner size="small" tone="brand-foreground" />
            ) : (
              <Icon name="exclamationmark.shield.fill" size={16} tone="brand-foreground" />
            )}
            <AppText className="text-label-sm font-bold tracking-wide text-brand-foreground">
              {t('home.sos')}
            </AppText>
          </AppPressable>

          {!hasArrived && leg.target.location ? (
            <AppPressable
              onPress={() =>
                leg.target.location &&
                openGoogleMapsDirections(leg.target.location, leg.target.label)
              }
              pressScale={0.95}
              accessibilityLabel="Open directions in Google Maps"
              className="flex-row items-center gap-2 rounded-full bg-brand px-4 py-2.5 shadow-floating"
            >
              <Icon name="location.north.fill" size={16} tone="brand-foreground" />
              <AppText className="text-label-sm font-bold text-brand-foreground">
                {t('trip.navigate')}
              </AppText>
            </AppPressable>
          ) : null}
        </AppView>
      </AppView>

      <AppView
        style={{
          paddingBottom: Math.max(insets.bottom, 20) + 12,
          marginHorizontal: overlayInset,
        }}
        className="rounded-t-3xl border-t border-divider bg-surface px-5 pt-4 shadow-sheet"
      >
        {activeSos ? (
          <AppView
            row
            className="mb-3 items-center gap-2 rounded-2xl border border-danger/30 bg-danger-soft px-3.5 py-2.5"
          >
            <Icon name="exclamationmark.shield.fill" size={16} tone="danger" />
            <AppText className="flex-1 text-label-xs font-bold text-danger">
              SOS active (#{activeSos.number}) · Safety team alerted
            </AppText>
            <AppPressable onPress={() => Linking.openURL('tel:112')} hitSlop={8}>
              <AppText className="text-label-xs font-extrabold text-danger underline">112</AppText>
            </AppPressable>
          </AppView>
        ) : null}

        <AppView row className="items-center justify-between border-b border-divider pb-3">
          <AppView row className="min-w-0 flex-1 items-center gap-3">
            <AppView className="size-10 items-center justify-center rounded-full bg-brand-soft">
              <AppText className="text-label-md font-extrabold text-brand">
                {contact.name.slice(0, 1)}
              </AppText>
            </AppView>
            <AppView className="min-w-0 flex-1">
              <AppText className="text-label-md font-bold text-foreground" numberOfLines={1}>
                {contact.name}
              </AppText>
              <AppText className="text-label-xs text-muted">
                {isPickup || !job.drop.contact ? 'Sender' : 'Receiver'} · #{job.number}
              </AppText>
            </AppView>
          </AppView>

          <AppView row className="gap-2">
            <AppPressable
              onPress={() => Linking.openURL(`tel:${contact.phone}`)}
              accessibilityLabel={`Call ${contact.name}`}
              pressScale={0.92}
              className="size-11 items-center justify-center rounded-full border border-divider bg-surface-muted active:bg-border"
            >
              <Icon name="phone.fill" size={18} tone="brand" />
            </AppPressable>
            <AppPressable
              onPress={() => router.push('/customer-chat')}
              accessibilityLabel={`Chat with ${job.sender.name}${job.unreadMessages ? `, ${job.unreadMessages} unread` : ''}`}
              pressScale={0.92}
              className="relative size-11 items-center justify-center rounded-full border border-divider bg-surface-muted active:bg-border"
            >
              <Icon name="message.fill" size={18} tone="brand" />
              {job.unreadMessages > 0 ? (
                <AppView className="absolute -right-0.5 -top-0.5 h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1">
                  <AppText className="text-label-xs font-extrabold text-brand-foreground">
                    {job.unreadMessages}
                  </AppText>
                </AppView>
              ) : null}
            </AppPressable>
          </AppView>
        </AppView>

        <AppView className="my-3 gap-1">
          <AppText className="text-label-xs font-bold uppercase tracking-wider text-muted">
            {stopStepTitle}
          </AppText>
          {addressLines(job, leg.stop, leg.target.label, leg.target.houseNumber).map((line, i) => (
            <AppText
              key={line}
              className={
                i === 0 ? 'text-label-md font-bold text-foreground' : 'text-paragraph-sm text-muted'
              }
            >
              {line}
            </AppText>
          ))}
        </AppView>

        {items ? (
          <AppView
            row
            className="mb-3 items-start gap-2.5 rounded-2xl border border-divider bg-background px-3 py-2.5"
          >
            <AppView className="mt-0.5">
              <Icon name="shippingbox.fill" size={16} tone="brand" />
            </AppView>
            <AppView className="min-w-0 flex-1 gap-0.5">
              {goodsSummaryLine ? (
                <AppText className="text-label-sm font-bold text-foreground" numberOfLines={1}>
                  {goodsSummaryLine}
                </AppText>
              ) : null}
              {items.description ? (
                <AppText className="text-paragraph-xs text-muted" numberOfLines={2}>
                  {items.description}
                </AppText>
              ) : null}
              {items.notes ? (
                <AppText className="text-label-xs font-semibold text-warning">
                  {items.notes}
                </AppText>
              ) : null}
            </AppView>
          </AppView>
        ) : null}

        <AppView
          row
          className="mb-4 items-center justify-between gap-2 rounded-2xl bg-surface-muted p-3"
        >
          <AppText className="flex-1 text-label-sm font-semibold text-foreground-secondary">
            {paymentNote}
          </AppText>
          {isMiddleDrop ? null : (
            <AppText
              style={{ fontVariant: ['tabular-nums'] }}
              className="text-label-md font-extrabold text-foreground"
            >
              {showCollectAmount ? formatRupees(payment.amount) : formatRupees(totalFare)}
            </AppText>
          )}
        </AppView>

        <Button
          label={primaryLabel}
          onPress={handlePrimary}
          loading={busy}
          variant="primary"
          shape="rounded"
          size="lg"
        />
        <AppView row className="mt-3 justify-center gap-8">
          {canCancel ? (
            <AppPressable onPress={() => setCancelSheetOpen(true)} className="py-1">
              <AppText className="text-label-sm font-semibold text-muted">Cancel trip</AppText>
            </AppPressable>
          ) : null}
          <AppPressable onPress={() => setReportOpen(true)} className="py-1">
            <AppText className="text-label-sm font-semibold text-muted">Report a problem</AppText>
          </AppPressable>
        </AppView>
      </AppView>

      {reportOpen ? (
        <ReportProblemSheet
          orderId={job.id}
          onClose={() => setReportOpen(false)}
          onSent={(incident) => {
            setReportOpen(false);
            Alert.alert(
              'Report sent',
              `Your report number is ${incident.number}. Our safety team will look into it.`,
            );
          }}
        />
      ) : null}

      <OptionSheet
        isPresented={cancelSheetOpen}
        title="Cancel this trip?"
        message="Choose a reason. Frequent cancellations lower your priority."
        options={CANCEL_REASONS}
        cancelLabel="Keep trip"
        destructive
        onSelect={cancelWithReason}
        onDismiss={() => setCancelSheetOpen(false)}
      />
    </AppView>
  );
}

export function ActiveDeliveryScreen() {
  const router = useRouter();
  const { data: job, isLoading } = useActiveJob();
  useLiveChatUnread(job?.id ?? null);
  // The trip was open on this screen and is gone: the customer (or Ryno) cancelled it. Say so
  // instead of a bare "No trip in progress".
  const [hadJob, setHadJob] = useState(false);
  if (job && !hadJob) setHadJob(true);
  const wasCancelled = !job && hadJob;

  if (!job) {
    return (
      <AppView className="flex-1 items-center justify-center bg-background p-6">
        {isLoading ? (
          <AppSpinner size="large" />
        ) : (
          <EmptyState
            icon="box.truck"
            title={wasCancelled ? 'Trip cancelled' : 'No trip in progress'}
            description={
              wasCancelled
                ? 'This trip was cancelled before pickup. You stay online for new requests.'
                : undefined
            }
            actionLabel="Go to home"
            onAction={() => router.replace('/home')}
          />
        )}
      </AppView>
    );
  }

  return <ActiveDelivery job={job} />;
}
