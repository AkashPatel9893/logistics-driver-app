import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppImage,
  AppPressable,
  AppScrollView,
  AppSpinner,
  AppText,
  AppView,
  Button,
  FocusAwareStatusBar,
  Icon,
  StatusTag,
  type IconName,
} from '@/components/ui';
import { useDriverProfile } from '@/hooks/use-driver';
import { useTrips } from '@/hooks/use-earnings';
import { useJob } from '@/hooks/use-jobs';
import type { DriverJob } from '@/lib/api/models';
import { formatDayTime, formatDistance, formatMinutes, formatRupees } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

function cleanMethodLabel(label: string | null | undefined): string {
  const trimmed = (label ?? '').trim();
  if (!trimmed || trimmed.toUpperCase() === 'NONE' || trimmed === '—') return '';
  return trimmed;
}

/** What happened to the customer's money, in clear driver-facing terms. */
function paymentSummary(
  job: DriverJob,
  isFleetSettlement: boolean,
): { title: string; detail: string; icon: IconName } {
  const { payment } = job;
  const totalFare =
    payment.totalFare > 0
      ? payment.totalFare
      : payment.hasFinalAmount
        ? job.fare
        : job.fare + job.tipTotal;
  const walletPart = payment.walletPart;
  const cashPart = payment.cashToCollect > 0 ? payment.cashToCollect : payment.amount;
  const isWalletOnly = payment.paymentSplitMode === 'wallet' || (walletPart > 0 && cashPart === 0);
  const isSplit = payment.paymentSplitMode === 'split' && walletPart > 0;
  const paidAmount = isSplit ? cashPart : payment.amount > 0 ? payment.amount : totalFare;
  const amount = formatRupees(paidAmount);
  const method = cleanMethodLabel(payment.methodLabel);
  const collectedOnline = payment.collectedVia === 'online' || payment.collectedVia === 'upi';

  if (isWalletOnly) {
    return {
      title: `${formatRupees(totalFare)} paid via RYNO Wallet`,
      detail: 'Paid from customer wallet · nothing to collect',
      icon: 'wallet.pass.fill',
    };
  }
  if (isSplit) {
    const splitPrefix = `Total ${formatRupees(totalFare)} · Paid from wallet ${formatRupees(walletPart)}`;
    if (collectedOnline) {
      const isUpi = payment.collectedVia === 'upi' || method.toUpperCase() === 'UPI';
      return {
        title: isUpi ? `${amount} received by UPI` : `${amount} paid online`,
        detail: `${splitPrefix} · nothing to hand over`,
        icon: isUpi ? 'qrcode' : 'creditcard',
      };
    }
    return {
      title: `${amount} collected in cash`,
      detail: isFleetSettlement
        ? `${splitPrefix} · cash settled via fleet wallet`
        : `${splitPrefix} · cash settled in your wallet`,
      icon: 'banknote',
    };
  }

  if (collectedOnline) {
    const isUpi = payment.collectedVia === 'upi' || method.toUpperCase() === 'UPI';
    return {
      title: isUpi ? `${amount} received by UPI` : `${amount} paid online`,
      detail:
        method && !isUpi ? `${method} · nothing to collect` : 'Paid to RYNO · nothing to hand over',
      icon: isUpi ? 'qrcode' : 'creditcard',
    };
  }
  if (payment.collectedVia === 'cash') {
    return {
      title: `${amount} collected in cash`,
      detail: isFleetSettlement
        ? 'You keep the cash · settled via fleet wallet'
        : "You keep the cash · it's settled in your wallet",
      icon: 'banknote',
    };
  }
  return {
    title: 'Paid online by customer',
    detail: method ? `${method} · nothing to collect` : 'Prepaid · nothing to collect',
    icon: 'creditcard',
  };
}

export function TripCompleteScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: job } = useJob(id);
  const { data: profile } = useDriverProfile();
  const { data: trips } = useTrips();
  const earning = trips?.find((trip) => trip.orderId === id);

  if (!job) {
    return (
      <AppView className="flex-1 items-center justify-center bg-background">
        <AppSpinner size="large" />
      </AppView>
    );
  }

  // Trip times can be missing on the finished trip; the stops' own times fill the gap.
  const stopTimes = (job.stops ?? [])
    .flatMap((stop) => [stop.arrivedAt, stop.completedAt])
    .filter((time): time is string => Boolean(time))
    .map((time) => Date.parse(time))
    .filter(Number.isFinite);
  const startedMs = Date.parse(job.acceptedAt ?? job.pickedUpAt ?? '');
  const startMs = Number.isFinite(startedMs)
    ? startedMs
    : stopTimes.length
      ? Math.min(...stopTimes)
      : NaN;
  const deliveredMs = Date.parse(job.deliveredAt ?? '');
  const endMs = Number.isFinite(deliveredMs)
    ? deliveredMs
    : stopTimes.length
      ? Math.max(...stopTimes)
      : NaN;
  const tripMinutes =
    Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs
      ? (endMs - startMs) / 60_000
      : null;
  // Include intermediate DROP stops as well as WAYPOINT stops (excluding the final drop shown below).
  const deliveryStops = (job.stops ?? []).filter(
    (stop) => stop.stopType === 'WAYPOINT' || stop.stopType === 'DROP',
  );
  const middleStops = deliveryStops.slice(0, -1);
  const routeRows = [
    { key: 'pickup', label: 'Pickup', tone: 'bg-pickup', place: job.pickup.label },
    ...middleStops.map((stop, index) => ({
      key: `stop-${index}`,
      label: `Stop ${index + 1}`,
      tone: 'bg-border-strong',
      place: stop.label,
    })),
    { key: 'drop', label: 'Drop', tone: 'bg-brand', place: job.drop.label },
  ];
  const firstName = profile?.name.split(' ')[0];
  const receiver = job.drop.contact?.name ?? 'the receiver';

  const isFleetSettlement = earning?.paidTo === 'FLEET' || profile?.vehicle?.isFleet === true;
  const fleetName = earning?.fleetName || profile?.vehicle?.fleetName || null;

  const pay = paymentSummary(job, isFleetSettlement);
  const settledNote = isFleetSettlement
    ? earning?.status === 'FLEET_SETTLED'
      ? `${t('wallet.fleetSettled')}${fleetName ? ` · ${fleetName}` : ''}`
      : fleetName
        ? `Payable to ${fleetName}`
        : 'Net to fleet wallet'
    : earning
      ? earning.status === 'WALLET_SETTLED'
        ? t('wallet.walletSettled')
        : 'Being processed'
      : null;

  // Once finalized (`hasFinalAmount`), `job.fare` already includes `job.tipTotal`.
  const totalFare = job.payment.hasFinalAmount ? job.fare : job.fare + job.tipTotal;
  const headlineTotal = job.driverEarning !== null ? job.driverEarning : totalFare;

  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />

      <AppScrollView
        contentContainerStyle={{ paddingTop: Math.max(insets.top, 12) + 12 }}
        contentContainerClassName="gap-4 px-5 pb-6"
        showsVerticalScrollIndicator={false}
      >
        {/* Hero: done, for whom, when. */}
        <AppView className="items-center pb-1">
          <AppView className="size-20 items-center justify-center rounded-full bg-success-soft">
            <Icon name="checkmark" size={34} tone="success" weight="bold" />
          </AppView>
          <AppText className="mt-3 text-center text-heading-sm font-extrabold tracking-tight text-foreground">
            {t('trip.completeTitle')}
          </AppText>
          <AppText className="mt-0.5 text-center text-paragraph-sm font-medium text-muted">
            {firstName ? `Great work, ${firstName}. ` : ''}Delivered to {receiver}
            {job.deliveredAt ? ` · ${formatDayTime(job.deliveredAt)}` : ''}
          </AppText>
        </AppView>

        {/* Payment status summary */}
        <AppView row className="items-center gap-3 rounded-2xl bg-success-soft p-4">
          <AppView className="size-10 items-center justify-center rounded-full bg-surface shadow-card-subtle">
            <Icon name={pay.icon} size={18} tone="success" />
          </AppView>
          <AppView className="min-w-0 flex-1">
            <AppText className="text-label-md font-bold text-success">{pay.title}</AppText>
            <AppText className="mt-0.5 text-paragraph-xs text-success">{pay.detail}</AppText>
          </AppView>
        </AppView>

        {/* Fleet settlement callout when driving a fleet-assigned vehicle */}
        {isFleetSettlement ? (
          <AppView
            row
            className="items-center gap-3 rounded-2xl border border-brand-border bg-brand-soft px-4 py-3"
          >
            <Icon name="building.2" size={18} tone="brand" />
            <AppText className="flex-1 text-paragraph-sm font-semibold text-foreground">
              Fleet vehicle trip · earnings settle to{' '}
              {fleetName ? `${fleetName}'s fleet wallet` : 'the fleet wallet'}.
            </AppText>
          </AppView>
        ) : null}

        {/* Clean single total + settlement status */}
        <AppView className="rounded-3xl border border-divider bg-surface p-5 shadow-card-subtle">
          <AppView row className="items-end justify-between gap-2">
            <AppView>
              <AppText className="text-label-sm font-semibold text-muted">
                {job.driverEarning !== null
                  ? isFleetSettlement
                    ? 'Fleet trip earning'
                    : 'Trip earning'
                  : t('offer.totalFare')}
              </AppText>
              <AppText
                style={{ fontVariant: ['tabular-nums'] }}
                className="text-heading-xl font-extrabold tracking-tight text-brand"
              >
                {formatRupees(headlineTotal)}
              </AppText>
            </AppView>
            {settledNote ? (
              <StatusTag label={settledNote} tone="neutral" className="mb-1.5" />
            ) : null}
          </AppView>
        </AppView>

        {/* The trip itself. */}
        <AppView className="rounded-3xl border border-divider bg-surface p-5 shadow-card-subtle">
          {routeRows.map(({ key, label, tone, place }, index) => (
            <AppView key={key} row className="gap-3">
              <AppView className="w-2.5 items-center pt-1.5">
                <AppView className={`size-2.5 rounded-full ${tone}`} />
                {index < routeRows.length - 1 ? (
                  <AppView className="mt-1 w-px flex-1 bg-divider" />
                ) : null}
              </AppView>
              <AppView className={index < routeRows.length - 1 ? 'flex-1 pb-3' : 'flex-1'}>
                <AppText className="text-label-xs font-bold uppercase tracking-wider text-muted">
                  {label}
                </AppText>
                <AppText
                  numberOfLines={2}
                  className="mt-0.5 text-label-md font-semibold text-foreground"
                >
                  {place}
                </AppText>
              </AppView>
            </AppView>
          ))}
          <AppView row className="mt-4 gap-2">
            <AppView
              row
              className="flex-1 items-center gap-2 rounded-2xl bg-surface-muted px-3 py-2.5"
            >
              <Icon name="location.north.fill" size={14} tone="icon-subtle" />
              <AppText className="text-label-sm font-bold text-foreground">
                {formatDistance(job.tripDistanceKm)}
              </AppText>
            </AppView>
            <AppView
              row
              className="flex-1 items-center gap-2 rounded-2xl bg-surface-muted px-3 py-2.5"
            >
              <Icon name="clock" size={14} tone="icon-subtle" />
              <AppText className="text-label-sm font-bold text-foreground">
                {tripMinutes !== null ? formatMinutes(tripMinutes) : '—'}
              </AppText>
            </AppView>
          </AppView>
          {job.dropPhotoUrl ? (
            <AppImage
              source={{ uri: job.dropPhotoUrl }}
              contentFit="cover"
              className="mt-4 h-36 w-full rounded-2xl"
              accessibilityLabel="Proof of delivery photo"
            />
          ) : null}
        </AppView>
      </AppScrollView>

      <AppView
        style={{ paddingBottom: Math.max(insets.bottom, 20) + 12 }}
        className="gap-1 border-t border-divider bg-background px-5 pt-3"
      >
        <Button
          variant="primary"
          shape="pill"
          label="Find next trip"
          onPress={() => router.replace('/home')}
          size="lg"
        />
        <AppPressable
          onPress={() => router.push('/earnings')}
          accessibilityRole="button"
          className="min-h-11 items-center justify-center"
        >
          <AppText className="text-label-sm font-semibold text-brand">View earnings</AppText>
        </AppPressable>
      </AppView>
    </AppView>
  );
}
