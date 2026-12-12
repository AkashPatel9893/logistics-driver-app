import { useQuery } from '@tanstack/react-query';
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
import { earningsApi } from '@/lib/api/earnings';
import type { DriverJob } from '@/lib/api/models';
import { formatDayTime, formatDistance, formatMinutes, formatRupees } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

const ORDER_WALLET_LABEL: Record<string, string> = {
  TRIP_EARNING: 'Trip earning',
  CASH_COLLECTED: 'Cash collected',
};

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
  const totalFare = payment.hasFinalAmount ? job.fare : job.fare + job.tipTotal;
  const paidAmount = payment.amount > 0 ? payment.amount : totalFare;
  const amount = formatRupees(paidAmount);
  const method = cleanMethodLabel(payment.methodLabel);
  const collectedOnline = payment.collectedVia === 'online' || payment.collectedVia === 'upi';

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

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <AppView row className="items-center justify-between py-1.5">
      <AppText
        className={
          strong ? 'text-label-md font-bold text-foreground' : 'text-paragraph-sm text-muted'
        }
      >
        {label}
      </AppText>
      <AppText
        style={{ fontVariant: ['tabular-nums'] }}
        className={
          strong
            ? 'text-label-md font-extrabold text-foreground'
            : 'text-label-sm font-semibold text-foreground'
        }
      >
        {value}
      </AppText>
    </AppView>
  );
}

const signed = (amount: number) => `${amount < 0 ? '−' : '+'}${formatRupees(Math.abs(amount))}`;

export function TripCompleteScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: job } = useJob(id);
  const { data: profile } = useDriverProfile();
  const { data: trips } = useTrips();
  const earning = trips?.find((trip) => trip.orderId === id);

  // Fetched fresh so wallet data from before delivery is never presented as current.
  const { data: orderWallet } = useQuery({
    queryKey: ['driver', 'order-wallet', id],
    queryFn: ({ signal }) => earningsApi.getOrderWallet(id, signal),
    enabled: Boolean(id),
    staleTime: 0,
    gcTime: 0,
    // The ledger can lag the delivery by a moment: ask again until it says it is complete.
    refetchInterval: (query) => (query.state.data?.complete === false ? 2_000 : false),
  });

  if (!job) {
    return (
      <AppView className="flex-1 items-center justify-center bg-background">
        <AppSpinner size="large" />
      </AppView>
    );
  }

  const startedAt = job.acceptedAt ?? job.pickedUpAt;
  const tripMinutes =
    job.deliveredAt && startedAt
      ? (Date.parse(job.deliveredAt) - Date.parse(startedAt)) / 60_000
      : null;
  const firstName = profile?.name.split(' ')[0];
  const receiver = job.drop.contact?.name ?? 'the receiver';

  const isFleetSettlement =
    earning?.paidTo === 'FLEET' ||
    orderWallet?.ownerType === 'FLEET' ||
    profile?.vehicle?.isFleet === true;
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

        {/* Clean single total + wallet ledger math */}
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
          {orderWallet && orderWallet.entries.length > 0 ? (
            <AppView className="mt-3 border-t border-divider pt-2">
              {orderWallet.entries.map((entry) => (
                <Row
                  key={entry.id}
                  label={ORDER_WALLET_LABEL[entry.kind] ?? entry.kind}
                  value={signed(entry.amount)}
                />
              ))}
              {orderWallet.entries.length > 1 ? (
                <AppView className="mt-1 border-t border-dashed border-border pt-1">
                  <Row
                    label={isFleetSettlement ? 'Net to fleet wallet' : 'Net to your wallet'}
                    value={signed(orderWallet.netAmount)}
                    strong
                  />
                </AppView>
              ) : null}
            </AppView>
          ) : null}
        </AppView>

        {/* The trip itself. */}
        <AppView className="rounded-3xl border border-divider bg-surface p-5 shadow-card-subtle">
          {[
            { label: 'Pickup', tone: 'bg-pickup', stop: job.pickup },
            { label: 'Drop', tone: 'bg-brand', stop: job.drop },
          ].map(({ label, tone, stop }, index) => (
            <AppView key={label} row className="gap-3">
              <AppView className="w-2.5 items-center pt-1.5">
                <AppView className={`size-2.5 rounded-full ${tone}`} />
                {index === 0 ? <AppView className="mt-1 w-px flex-1 bg-divider" /> : null}
              </AppView>
              <AppView className={index === 0 ? 'flex-1 pb-3' : 'flex-1'}>
                <AppText className="text-label-xs font-bold uppercase tracking-wider text-muted">
                  {label}
                </AppText>
                <AppText
                  numberOfLines={2}
                  className="mt-0.5 text-label-md font-semibold text-foreground"
                >
                  {stop.label}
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
