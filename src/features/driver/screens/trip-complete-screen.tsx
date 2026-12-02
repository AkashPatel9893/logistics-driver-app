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
  type IconName,
} from '@/components/ui';
import { useDriverProfile } from '@/hooks/use-driver';
import { useTrips } from '@/hooks/use-earnings';
import { useJob } from '@/hooks/use-jobs';
import { earningsApi } from '@/lib/api/earnings';
import type { DriverJob } from '@/lib/api/models';
import { formatDayTime, formatDistance, formatMinutes, formatRupees } from '@/lib/format';

const ORDER_WALLET_LABEL: Record<string, string> = {
  TRIP_EARNING: 'Trip earning',
  CASH_COLLECTED: 'Cash collected',
};

/** What happened to the customer's money, in the driver's words. */
function paymentSummary(job: DriverJob): { title: string; detail: string; icon: IconName } {
  const { payment } = job;
  const amount = formatRupees(payment.amount);
  if (payment.collectedVia === 'upi') {
    return {
      title: `${amount} received by UPI`,
      detail: 'Paid to Ryno · nothing to hand over',
      icon: 'qrcode',
    };
  }
  if (payment.collectedVia === 'cash') {
    return {
      title: `${amount} collected in cash`,
      detail: "You keep the cash · it's settled in your wallet",
      icon: 'banknote',
    };
  }
  return {
    title: 'Paid online by customer',
    detail:
      payment.methodLabel && payment.methodLabel !== '—'
        ? payment.methodLabel
        : 'Nothing to collect',
    icon: 'creditcard',
  };
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <AppView row className="items-center justify-between py-1.5">
      <AppText
        className={strong ? 'text-[15px] font-bold text-foreground' : 'text-[14px] text-muted'}
      >
        {label}
      </AppText>
      <AppText
        className={
          strong
            ? 'text-[15px] font-black tabular-nums text-foreground'
            : 'text-[14px] font-semibold tabular-nums text-foreground'
        }
      >
        {value}
      </AppText>
    </AppView>
  );
}

const signed = (amount: number) => `${amount < 0 ? '−' : '+'}${formatRupees(Math.abs(amount))}`;

export function TripCompleteScreen() {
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

  // The job response may not carry the accept time; pickup to drop is then the trip.
  const startedAt = job.acceptedAt ?? job.pickedUpAt;
  const tripMinutes =
    job.deliveredAt && startedAt
      ? (Date.parse(job.deliveredAt) - Date.parse(startedAt)) / 60_000
      : null;
  const firstName = profile?.name.split(' ')[0];
  const receiver = job.drop.contact?.name ?? 'the receiver';
  const pay = paymentSummary(job);
  const settledNote = earning
    ? earning.paidTo === 'FLEET' && earning.status === 'FLEET_SETTLED'
      ? `Paid to ${earning.fleetName || 'your fleet owner'}`
      : earning.status === 'WALLET_SETTLED'
        ? 'Added to your wallet'
        : 'Being processed'
    : null;

  return (
    <AppView className="flex-1 bg-[#FBFBFC] dark:bg-background">
      <FocusAwareStatusBar />

      <AppScrollView
        contentContainerStyle={{ paddingTop: Math.max(insets.top, 12) + 12 }}
        contentContainerClassName="gap-4 px-5 pb-6"
        showsVerticalScrollIndicator={false}
      >
        {/* Hero: done, for whom, when. */}
        <AppView className="items-center pb-1">
          <AppView className="size-20 items-center justify-center rounded-full bg-[#E8F8EE] dark:bg-emerald-950/40">
            <Icon name="checkmark" size={34} color="#16a34a" weight="bold" />
          </AppView>
          <AppText className="mt-3 text-center text-[26px] font-black tracking-tight text-foreground">
            Delivery complete
          </AppText>
          <AppText className="mt-0.5 text-center text-[14px] font-medium text-muted">
            {firstName ? `Great work, ${firstName}. ` : ''}Delivered to {receiver}
            {job.deliveredAt ? ` · ${formatDayTime(job.deliveredAt)}` : ''}
          </AppText>
        </AppView>

        {/* Payment: what used to be its own "Payment received" screen. */}
        <AppView row className="items-center gap-3 rounded-[22px] bg-emerald-500/10 p-4">
          <AppView className="size-10 items-center justify-center rounded-full bg-emerald-500/15">
            <Icon name={pay.icon} size={18} color="#059669" />
          </AppView>
          <AppView className="flex-1">
            <AppText className="text-[15px] font-bold text-emerald-800 dark:text-emerald-300">
              {pay.title}
            </AppText>
            <AppText className="mt-0.5 text-[12.5px] text-emerald-700/80 dark:text-emerald-400/80">
              {pay.detail}
            </AppText>
          </AppView>
        </AppView>

        {/* Earnings, with the wallet maths as aligned rows. */}
        <AppView className="rounded-[24px] border border-border/80 bg-card p-5 shadow-sm">
          <AppView row className="items-end justify-between">
            <AppView>
              <AppText className="text-[13px] font-semibold text-muted">You earned</AppText>
              <AppText className="text-[36px] font-black leading-tight tracking-tight text-brand">
                {job.driverEarning !== null ? formatRupees(job.driverEarning) : '—'}
              </AppText>
            </AppView>
            {settledNote ? (
              <AppView className="mb-2 rounded-full bg-surface-muted px-2.5 py-1">
                <AppText className="text-[11.5px] font-semibold text-muted">{settledNote}</AppText>
              </AppView>
            ) : null}
          </AppView>
          {orderWallet && orderWallet.entries.length > 0 ? (
            <AppView className="mt-3 border-t border-border/60 pt-2">
              {orderWallet.entries.map((entry) => (
                <Row
                  key={entry.id}
                  label={ORDER_WALLET_LABEL[entry.kind] ?? entry.kind}
                  value={signed(entry.amount)}
                />
              ))}
              {orderWallet.entries.length > 1 ? (
                <AppView className="mt-1 border-t border-dashed border-border/80 pt-1">
                  <Row label="Net to your wallet" value={signed(orderWallet.netAmount)} strong />
                </AppView>
              ) : null}
            </AppView>
          ) : null}
        </AppView>

        {/* The trip itself. */}
        <AppView className="rounded-[24px] border border-border/80 bg-card p-5 shadow-sm">
          {[
            { label: 'Pickup', tone: 'bg-emerald-500', stop: job.pickup },
            { label: 'Drop', tone: 'bg-brand', stop: job.drop },
          ].map(({ label, tone, stop }, index) => (
            <AppView key={label} row className="gap-3">
              <AppView className="w-2.5 items-center pt-1.5">
                <AppView className={`size-2.5 rounded-full ${tone}`} />
                {index === 0 ? <AppView className="mt-1 w-px flex-1 bg-border" /> : null}
              </AppView>
              <AppView className={index === 0 ? 'flex-1 pb-3' : 'flex-1'}>
                <AppText className="text-[11px] font-bold uppercase tracking-wider text-muted">
                  {label}
                </AppText>
                <AppText
                  numberOfLines={2}
                  className="mt-0.5 text-[15px] font-semibold text-foreground"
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
              <AppText className="text-[14px] font-bold text-foreground">
                {formatDistance(job.tripDistanceKm)}
              </AppText>
            </AppView>
            <AppView
              row
              className="flex-1 items-center gap-2 rounded-2xl bg-surface-muted px-3 py-2.5"
            >
              <Icon name="clock" size={14} tone="icon-subtle" />
              <AppText className="text-[14px] font-bold text-foreground">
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
        style={{ paddingBottom: Math.max(insets.bottom, 12) }}
        className="gap-1 border-t border-border/60 bg-[#FBFBFC] px-5 pt-3 dark:bg-background"
      >
        <Button
          variant="brand"
          label="Find next trip"
          onPress={() => router.replace('/home')}
          size="lg"
          className="rounded-full shadow-lg shadow-brand/25"
          textClassName="font-extrabold text-[16px]"
        />
        <AppPressable
          onPress={() => router.push('/earnings')}
          accessibilityRole="button"
          className="min-h-11 items-center justify-center"
        >
          <AppText className="text-[14px] font-semibold text-brand">View earnings</AppText>
        </AppPressable>
      </AppView>
    </AppView>
  );
}
