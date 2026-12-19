import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';

import {
  AppPressable,
  AppRefreshControl,
  AppScrollView,
  AppSheetModal,
  AppSpinner,
  AppText,
  AppView,
  Button,
  ChoiceChip,
  EmptyState,
  Icon,
  SectionLabel,
  SkeletonCardList,
  StatusTag,
  TextField,
  type StatusTagTone,
} from '@/components/ui';
import { OptionSheet } from '@/components/ui/option-sheet';
import { useFleetStore } from '@/features/fleet/use-fleet-store';
import { useDriverProfile } from '@/hooks/use-driver';
import { usePayoutLimits, usePayouts, useRequestPayout, useWallet } from '@/hooks/use-earnings';
import { useFleetStats } from '@/hooks/use-fleet';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { getErrorMessage, toApiError } from '@/lib/api/api-error';
import type { DriverTransaction } from '@/lib/api/models';
import {
  clearPendingWalletTopup,
  getPendingWalletTopup,
  subscribePendingWalletTopup,
  walletTopupApi,
} from '@/lib/api/wallet-topup';
import { Alert } from '@/lib/app-alert';
import { formatDayTime, formatRupees, formatShortDate } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

import { PayDuesSheet } from '../components/pay-dues-sheet';
import { SetupScreenLayout } from '../components/setup-screen-layout';

type WalletView = 'all' | 'pending' | 'payouts';
type TxnFilter = 'all' | 'in' | 'out';

const VIEWS: { value: WalletView; label: string }[] = [
  { value: 'all', label: 'All transactions' },
  { value: 'pending', label: 'Pending' },
  { value: 'payouts', label: 'Payouts' },
];

const FILTER_OPTIONS: { value: TxnFilter; label: string }[] = [
  { value: 'all', label: 'All transactions' },
  { value: 'in', label: 'Money in' },
  { value: 'out', label: 'Money out' },
];

const PAYOUT_STATUS: Record<string, { label: string; tone: StatusTagTone }> = {
  CREATED: { label: 'Requested', tone: 'brand' },
  PROCESSING: { label: 'Processing', tone: 'brand' },
  PAID: { label: 'Paid', tone: 'success' },
  FAILED: { label: 'Failed', tone: 'danger' },
  NEEDS_ATTENTION: { label: 'Needs attention', tone: 'warning' },
  REVERSED: { label: 'Reversed', tone: 'danger' },
};

const TXN_KIND_LABEL: Record<string, string> = {
  TRIP_EARNING: 'Trip earning',
  CASH_COLLECTED: 'Cash collected',
  INCENTIVE: 'Incentive reward',
  REFERRAL: 'Referral reward',
  PAYOUT: 'Bank payout',
  PAYOUT_REVERSAL: 'Payout returned',
  TOPUP: 'Online dues payment',
  CANCELLATION_COMPENSATION: 'Cancellation compensation',
  ADJUSTMENT: 'Wallet adjustment',
};

/** Sanitizes free-form rupee input to digits + at most one dot and 2 decimal places. */
function sanitizeAmountInput(text: string): string {
  const cleaned = text.replace(/[^0-9.]/g, '');
  const dotIdx = cleaned.indexOf('.');
  if (dotIdx === -1) return cleaned;
  const whole = cleaned.slice(0, dotIdx);
  const frac = cleaned
    .slice(dotIdx + 1)
    .replace(/\./g, '')
    .slice(0, 2);
  return `${whole}.${frac}`;
}

function formatInitialAmount(balance: number): string {
  const rounded = Math.floor(balance * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
}

function PayoutList({
  items,
  loading,
  error,
  onRetry,
  emptyTitle,
  emptyDescription,
}: {
  items: {
    id: string;
    net_amount: string;
    status: string;
    payout_reference: string;
    paid_at: string | null;
    period_end: string;
  }[];
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  emptyTitle: string;
  emptyDescription: string;
}) {
  if (loading) return <SkeletonCardList count={3} />;
  if (error) {
    return (
      <EmptyState
        icon="exclamationmark.circle.fill"
        title="Could not load transfers"
        description="Tap retry to fetch your payout history."
        actionLabel="Retry"
        onAction={onRetry}
      />
    );
  }
  if (items.length === 0) {
    return <EmptyState icon="banknote" title={emptyTitle} description={emptyDescription} />;
  }
  return (
    <AppView className="gap-3">
      {items.map((item) => {
        const badge = PAYOUT_STATUS[item.status] ?? {
          label: item.status.replace(/_/g, ' '),
          tone: 'neutral' as StatusTagTone,
        };
        return (
          <AppView
            key={item.id}
            className="rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle"
          >
            <AppView row className="items-center justify-between gap-2">
              <AppText className="text-label-lg font-extrabold tabular-nums text-foreground">
                {formatRupees(Number(item.net_amount))}
              </AppText>
              <StatusTag label={badge.label} tone={badge.tone} />
            </AppView>
            <AppText className="mt-1.5 text-label-xs text-muted">
              {item.payout_reference} · {item.paid_at ? 'Paid' : 'Period ending'}{' '}
              {formatDayTime(item.paid_at ?? item.period_end)}
            </AppText>
          </AppView>
        );
      })}
    </AppView>
  );
}

function TransactionRow({
  txn,
  onPressOrder,
}: {
  txn: DriverTransaction;
  onPressOrder?: (orderId: string) => void;
}) {
  const isCredit = txn.amount >= 0;
  const title = txn.title?.trim() || TXN_KIND_LABEL[txn.kind] || txn.kind.replace(/_/g, ' ');
  const tappable = Boolean(txn.orderId && onPressOrder);

  const content = (
    <AppView className="flex-row items-center justify-between rounded-2xl border border-divider bg-surface p-3.5 shadow-card-subtle">
      <AppView row className="min-w-0 flex-1 items-center gap-3">
        <AppView
          center
          className={`size-10 rounded-xl ${isCredit ? 'bg-success-soft' : 'bg-surface-muted'}`}
        >
          <Icon
            name={isCredit ? 'arrow.down.left' : 'arrow.up.right'}
            size={16}
            tone={isCredit ? 'success' : 'icon'}
          />
        </AppView>
        <AppView className="min-w-0 flex-1 pr-2">
          <AppText className="text-label-sm font-bold text-foreground" numberOfLines={1}>
            {title}
          </AppText>
          <AppText className="mt-0.5 text-label-xs text-muted">
            {formatDayTime(txn.createdAt)}
          </AppText>
        </AppView>
      </AppView>
      <AppView row className="items-center gap-2">
        <AppView className="items-end">
          <AppText
            className={`text-label-md font-extrabold tabular-nums ${isCredit ? 'text-success' : 'text-foreground'}`}
          >
            {isCredit ? '+' : ''}
            {formatRupees(txn.amount)}
          </AppText>
          {txn.balanceAfter != null ? (
            <AppText className="mt-0.5 text-label-xs tabular-nums text-muted">
              Bal {formatRupees(txn.balanceAfter)}
            </AppText>
          ) : null}
        </AppView>
        {tappable ? <Icon name="chevron.right" size={14} tone="icon-subtle" /> : null}
      </AppView>
    </AppView>
  );

  if (!tappable || !txn.orderId || !onPressOrder) return content;

  return (
    <AppPressable
      onPress={() => onPressOrder(txn.orderId!)}
      accessibilityRole="button"
      accessibilityHint="Opens trip settlement details"
      pressScale={0.98}
    >
      {content}
    </AppPressable>
  );
}

interface WithdrawSheetProps {
  visible: boolean;
  balance: number;
  minimumAmount: number | null;
  bankSummary: string;
  submitting: boolean;
  onConfirm: (amount: number) => void;
  onClose: () => void;
}

function WithdrawAmountSheet({
  visible,
  balance,
  minimumAmount,
  bankSummary,
  submitting,
  onConfirm,
  onClose,
}: WithdrawSheetProps) {
  const { t } = useTranslation();
  const [amountText, setAmountText] = useState(() => formatInitialAmount(balance));

  const parsed = Number(amountText);
  const hasAmount = amountText.trim().length > 0 && Number.isFinite(parsed) && parsed > 0;
  const maxRounded = Math.floor(balance * 100) / 100;
  const fullText = formatInitialAmount(balance);
  const halfAmount = Math.floor(maxRounded / 2);
  const showHalfChip = maxRounded >= 400 && (minimumAmount == null || halfAmount >= minimumAmount);

  let validationError: string | undefined;
  if (amountText.trim().length > 0) {
    if (!Number.isFinite(parsed) || parsed <= 0) {
      validationError = 'Enter a valid amount greater than ₹0.';
    } else if (parsed > maxRounded + 0.001) {
      validationError = `Maximum withdrawable amount is ${formatRupees(maxRounded)}.`;
    } else if (minimumAmount != null && parsed < minimumAmount) {
      validationError = `Minimum withdrawal is ${formatRupees(minimumAmount)}.`;
    }
  }

  const canSubmit = hasAmount && !validationError && !submitting;

  return (
    <AppSheetModal
      visible={visible}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title={t('wallet.withdraw')}
      subtitle={bankSummary}
      keyboardAware
    >
      <AppView className="gap-3">
        <TextField
          variant="outlined"
          label={t('wallet.amountLabel')}
          value={amountText}
          onChangeText={(text) => setAmountText(sanitizeAmountInput(text))}
          keyboardType="decimal-pad"
          placeholder={fullText}
          error={validationError}
          hint={
            minimumAmount != null
              ? `Available ${formatRupees(maxRounded)} · Minimum ${formatRupees(minimumAmount)}`
              : `Available ${formatRupees(maxRounded)}`
          }
          leading={
            <AppText className="text-label-md font-extrabold text-foreground-secondary">₹</AppText>
          }
          inputClassName="ml-2 text-heading-xs font-bold"
        />

        <AppView row className="flex-wrap gap-2">
          <ChoiceChip
            size="sm"
            label={`Full balance (${formatRupees(maxRounded)})`}
            selected={amountText === fullText}
            onPress={() => setAmountText(fullText)}
          />
          {showHalfChip ? (
            <ChoiceChip
              size="sm"
              label={`Half (${formatRupees(halfAmount)})`}
              selected={amountText === String(halfAmount)}
              onPress={() => setAmountText(String(halfAmount))}
            />
          ) : null}
        </AppView>
      </AppView>

      <Button
        variant="primary"
        label={
          submitting
            ? 'Processing…'
            : canSubmit
              ? `Withdraw ${formatRupees(parsed)}`
              : t('wallet.withdraw')
        }
        size="lg"
        className="mt-5"
        disabled={!canSubmit}
        loading={submitting}
        onPress={() => onConfirm(Math.round(parsed * 100) / 100)}
      />
      <Button
        variant="outline"
        label={t('common.cancel')}
        className="mt-2.5"
        disabled={submitting}
        onPress={onClose}
      />
    </AppSheetModal>
  );
}

/** The wallet body: balance, payout account, payouts and transactions. */
export function WalletContent() {
  const router = useRouter();
  const { t } = useTranslation();
  // An owner sees the fleet wallet: trips in the fleet's vehicles, the owner's own included, are
  // paid there. Withdrawals from either go to the partner's own verified bank account.
  const source = useFleetStore((s) => s.dashboardRole) === 'owner' ? 'fleet' : 'driver';
  const isFleet = source === 'fleet';
  const walletQuery = useWallet(source);
  const fleetStatsQuery = useFleetStats({ enabled: isFleet });
  const { refreshing, refresh } = usePullToRefresh();
  const wallet = walletQuery.data;
  const { data: profile } = useDriverProfile();
  const payout = useRequestPayout(source);
  const payouts = usePayouts(source);
  // Weekly payout limits apply ONLY to driver wallets, NEVER to fleet owner wallets.
  const limitsQuery = usePayoutLimits({ enabled: !isFleet });
  const limits = isFleet ? undefined : limitsQuery.data;
  const bankVerified = profile?.bank?.status === 'verified';
  const [view, setView] = useState<WalletView>('all');
  const [filter, setFilter] = useState<TxnFilter>('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [payDuesOpen, setPayDuesOpen] = useState(false);

  const readPendingTopup = useCallback(() => getPendingWalletTopup(source), [source]);
  const pendingTopup = useSyncExternalStore(subscribePendingWalletTopup, readPendingTopup);

  const refetchWallet = walletQuery.refetch;
  const refetchPayouts = payouts.refetch;
  useFocusEffect(
    useCallback(() => {
      void refetchWallet();
      void refetchPayouts();
    }, [refetchWallet, refetchPayouts]),
  );

  const handleOpenWithdraw = () => {
    if (!wallet) return;
    if (!bankVerified) {
      Alert.alert('Bank account needed', 'Add and verify a bank account to withdraw.', [
        { text: 'Not now', style: 'cancel' },
        { text: 'Add bank', onPress: () => router.push('/setup-bank') },
      ]);
      return;
    }
    if (wallet.balance <= 0) {
      Alert.alert('Balance too low', 'You need a positive balance to withdraw.');
      return;
    }
    if (!isFleet && limits?.minimumAmount != null && wallet.balance < limits.minimumAmount) {
      Alert.alert(
        'Balance too low',
        `The smallest transfer is ${formatRupees(limits.minimumAmount)}. Your balance is ${formatRupees(wallet.balance)}.`,
      );
      return;
    }
    if (!isFleet && limits?.transfersLeft === 0) {
      Alert.alert(
        'No transfers left',
        limits.renewsAt
          ? `You have used this week's transfers. You can transfer again from ${formatShortDate(limits.renewsAt)}.`
          : "You have used this week's transfers.",
      );
      return;
    }
    setWithdrawOpen(true);
  };

  const handleConfirmWithdraw = (amount: number) => {
    payout.mutate(amount, {
      onSuccess: () => {
        setWithdrawOpen(false);
        Alert.alert(
          'Withdrawal initiated',
          `${formatRupees(amount)} withdrawal request was submitted.`,
        );
      },
      onError: (e) => {
        if (!isFleet) void limitsQuery.refetch();
        Alert.alert('Withdrawal failed', getErrorMessage(e));
      },
    });
  };

  // Only driver rules are shown here; fleet wallets do not have weekly driver transfer caps.
  const limitsText =
    !isFleet && limits
      ? [
          limits.minimumAmount != null ? `Minimum ${formatRupees(limits.minimumAmount)}` : null,
          limits.transfersLeft != null && limits.transfersPerWeek != null
            ? `${limits.transfersLeft} of ${limits.transfersPerWeek} transfers left this week`
            : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : '';

  const pendingPayouts = (payouts.data ?? []).filter((p) =>
    ['CREATED', 'PROCESSING', 'NEEDS_ATTENTION'].includes(p.status),
  );
  const transactions = (wallet?.transactions ?? []).filter((txn) =>
    filter === 'in' ? txn.amount >= 0 : filter === 'out' ? txn.amount < 0 : true,
  );

  const bankSummary = profile?.bank
    ? `To ${profile.bank.bankName} · ${profile.bank.accountLast4}`
    : 'To your verified bank account';

  const belowMinimum = wallet?.minimumBalance != null && wallet.balance <= wallet.minimumBalance;
  const amountDue = wallet
    ? wallet.amountDue > 0
      ? wallet.amountDue
      : Math.max(0, -wallet.balance)
    : 0;
  const hasDues = amountDue > 0;
  const payableNow = Math.min(Math.floor(amountDue), 10_000);
  const pendingTopupId = pendingTopup?.paymentId ?? null;

  // If the wallet cleared dues in the background (e.g. via webhook while minimized), confirm and
  // dismiss any stale pending dues banner cleanly.
  useEffect(() => {
    if (!wallet || hasDues || !pendingTopupId || payDuesOpen) return;
    let active = true;
    const controller = new AbortController();
    void walletTopupApi
      .getPayment(pendingTopupId, controller.signal)
      .then((record) => {
        if (!active) return;
        if (record.state === 'paid' || record.state === 'failed') {
          clearPendingWalletTopup(source);
        }
      })
      .catch((error) => {
        if (!active) return;
        const apiErr = toApiError(error);
        if ((apiErr.status === 409 && apiErr.code === 'PAYMENT_NOT_DUE') || apiErr.status === 404) {
          clearPendingWalletTopup(source);
        }
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [wallet, hasDues, pendingTopupId, payDuesOpen, source]);

  const fleetEarnings = fleetStatsQuery.data?.earnings;

  return (
    <AppScrollView
      contentContainerClassName="gap-5 px-5 pb-16 pt-4"
      showsVerticalScrollIndicator={false}
      refreshControl={
        <AppRefreshControl
          refreshing={refreshing}
          onRefresh={() =>
            void refresh(() =>
              Promise.all([
                walletQuery.refetch({ throwOnError: true }),
                payouts.refetch({ throwOnError: true }),
                ...(isFleet
                  ? [fleetStatsQuery.refetch({ throwOnError: true })]
                  : [limitsQuery.refetch({ throwOnError: true })]),
              ]),
            )
          }
        />
      }
    >
      {isFleet && fleetEarnings ? (
        <AppView row className="gap-2.5">
          <AppView className="flex-1 rounded-2xl border border-divider bg-surface p-3.5 shadow-card-subtle">
            <AppText className="text-label-xs font-semibold text-muted">
              {t('earnings.today')}
            </AppText>
            <AppText className="mt-1 text-label-lg font-extrabold tabular-nums text-foreground">
              {formatRupees(Number(fleetEarnings.today))}
            </AppText>
          </AppView>
          <AppView className="flex-1 rounded-2xl border border-divider bg-surface p-3.5 shadow-card-subtle">
            <AppText className="text-label-xs font-semibold text-muted">
              {t('earnings.thisWeek')}
            </AppText>
            <AppText className="mt-1 text-label-lg font-extrabold tabular-nums text-foreground">
              {formatRupees(Number(fleetEarnings.this_week))}
            </AppText>
          </AppView>
          <AppView className="flex-1 rounded-2xl border border-divider bg-surface p-3.5 shadow-card-subtle">
            <AppText className="text-label-xs font-semibold text-muted">All time</AppText>
            <AppText className="mt-1 text-label-lg font-extrabold tabular-nums text-brand">
              {formatRupees(Number(fleetEarnings.total_revenue))}
            </AppText>
          </AppView>
        </AppView>
      ) : null}

      <AppView className="items-center gap-2.5 rounded-3xl border border-divider bg-surface px-5 py-6 shadow-card-subtle">
        <AppText className="text-label-sm font-semibold text-muted">
          {isFleet ? 'Fleet wallet balance' : t('wallet.availableBalance')}
        </AppText>
        <AppText
          className={`text-heading-xl font-black tabular-nums ${wallet && wallet.balance < 0 ? 'text-danger' : 'text-foreground'}`}
        >
          {wallet ? formatRupees(wallet.balance) : '—'}
        </AppText>

        <Button
          variant="primary"
          size="md"
          shape="pill"
          label={payout.isPending ? 'Processing…' : t('wallet.withdraw')}
          leftIcon={<Icon name="banknote" size={16} tone="brand-foreground" />}
          disabled={payout.isPending || !wallet}
          loading={payout.isPending}
          onPress={handleOpenWithdraw}
          className="mt-1 min-w-[200px]"
        />

        {limitsText ? (
          <AppText className="text-center text-label-xs text-muted">{limitsText}</AppText>
        ) : null}

        <AppPressable
          onPress={() => router.push('/setup-bank')}
          accessibilityRole="button"
          className="py-1"
        >
          <AppText className="text-center text-label-xs text-muted">
            {profile?.bank
              ? `To ${profile.bank.bankName} · ${profile.bank.accountLast4}${bankVerified ? '' : ' (in review)'}  ·  `
              : 'No bank account yet  ·  '}
            <AppText className="text-label-xs font-bold text-brand-strong">
              {profile?.bank ? 'Change' : 'Add bank'}
            </AppText>
          </AppText>
        </AppPressable>

        {wallet && hasDues ? (
          <AppView
            row
            className="mt-1 w-full items-start gap-2 rounded-2xl bg-warning-soft px-3.5 py-2.5"
          >
            <Icon name="exclamationmark.triangle.fill" size={15} tone="warning" />
            <AppText className="flex-1 text-label-xs font-medium text-warning">
              {isFleet
                ? `${t('wallet.cashDue')}. Pay dues online below or settle automatically from your fleet's next online-paid trips.`
                : `${t('wallet.cashDue')}. Pay dues online below or settle automatically from your next online-paid trips.`}
            </AppText>
          </AppView>
        ) : null}

        {belowMinimum && wallet?.minimumBalance != null ? (
          <AppView
            row
            className="w-full items-start gap-2 rounded-2xl bg-danger-soft px-3.5 py-2.5"
          >
            <Icon name="exclamationmark.circle.fill" size={15} tone="danger" />
            <AppText className="flex-1 text-label-xs font-semibold text-danger">
              {isFleet
                ? `Your drivers get no new trips while the balance is ${formatRupees(wallet.minimumBalance)} or lower.`
                : `You won't receive new orders while your balance is ${formatRupees(wallet.minimumBalance)} or lower.`}
            </AppText>
          </AppView>
        ) : wallet?.minimumBalance != null ? (
          <AppText className="text-center text-label-xs text-muted">
            {t('wallet.minBalanceNote', { amount: formatRupees(wallet.minimumBalance) })}
          </AppText>
        ) : null}
      </AppView>

      {pendingTopup && !payDuesOpen ? (
        <AppPressable
          onPress={() => setPayDuesOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`Verifying ${formatRupees(pendingTopup.amount)} dues payment — Tap to check status`}
          pressScale={0.98}
          className="flex-row items-center gap-3 rounded-2xl border border-brand-border bg-brand-soft p-4 shadow-card-subtle"
        >
          <AppView center className="size-10 rounded-xl bg-surface">
            <AppSpinner size="small" />
          </AppView>
          <AppView className="min-w-0 flex-1 gap-0.5">
            <AppText className="text-label-sm font-bold text-brand-strong">
              Verifying {formatRupees(pendingTopup.amount)} dues payment — Tap to check status
            </AppText>
            <AppText className="text-paragraph-xs text-foreground-secondary">
              Resume verification or change payment method
            </AppText>
          </AppView>
          <Icon name="chevron.right" size={16} tone="brand" />
        </AppPressable>
      ) : null}

      {wallet && hasDues ? (
        <AppView className="gap-3 rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle">
          <AppView row className="items-start gap-3">
            <AppView center className="size-10 rounded-xl bg-brand-soft">
              <Icon name="creditcard.fill" size={18} tone="brand" />
            </AppView>
            <AppView className="min-w-0 flex-1 gap-1">
              <AppText className="text-label-md font-bold text-foreground">
                {t('wallet.payDuesOnline')}
              </AppText>
              <AppText className="text-paragraph-sm text-muted">
                {payableNow >= 1
                  ? `Settle ${formatRupees(amountDue)} owed via UPI, card, netbanking, or wallets.`
                  : 'Dues under ₹1 will be adjusted automatically from your next online-paid trip.'}
              </AppText>
            </AppView>
          </AppView>
          {payableNow >= 1 ? (
            <Button
              variant="primary"
              size="md"
              shape="pill"
              label={`${t('wallet.payDuesOnline')} · ${formatRupees(payableNow)}`}
              leftIcon={<Icon name="creditcard.fill" size={16} tone="brand-foreground" />}
              onPress={() => setPayDuesOpen(true)}
            />
          ) : null}
        </AppView>
      ) : (
        <AppView className="flex-row items-start gap-3 rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle">
          <AppView center className="size-10 rounded-xl bg-surface-muted">
            <Icon name="creditcard.fill" size={18} tone="icon" />
          </AppView>
          <AppView className="min-w-0 flex-1 gap-1">
            <AppText className="text-label-md font-bold text-foreground">
              {t('wallet.payDuesOnline')}
            </AppText>
            <AppText className="text-paragraph-sm text-muted">{t('wallet.noDuesNote')}</AppText>
          </AppView>
        </AppView>
      )}

      <AppView className="gap-3">
        <AppView row className="items-center justify-between">
          <SectionLabel className="mb-0">Transaction history</SectionLabel>
          {view === 'all' ? (
            <AppPressable
              onPress={() => setFilterOpen(true)}
              accessibilityRole="button"
              hitSlop={8}
            >
              <AppText className="text-label-sm font-bold text-brand-strong">
                Filter{filter === 'all' ? '' : ` · ${filter === 'in' ? 'Money in' : 'Money out'}`}
              </AppText>
            </AppPressable>
          ) : null}
        </AppView>

        <AppView row className="flex-wrap gap-2">
          {VIEWS.map((v) => (
            <ChoiceChip
              key={v.value}
              size="sm"
              label={v.label}
              selected={view === v.value}
              onPress={() => setView(v.value)}
            />
          ))}
        </AppView>

        {view === 'all' ? (
          <>
            {walletQuery.isLoading ? <SkeletonCardList count={4} /> : null}
            {walletQuery.isError ? (
              <EmptyState
                icon="exclamationmark.circle.fill"
                title="Could not load wallet"
                description="Pull down to refresh or tap retry."
                actionLabel={t('common.retry')}
                onAction={() => void walletQuery.refetch()}
              />
            ) : null}
            {wallet && transactions.length === 0 ? (
              <EmptyState
                icon="banknote"
                title="No transactions yet"
                description="Trip earnings, cash adjustments, incentives and bank payouts will show up here."
              />
            ) : null}
            {transactions.map((txn) => (
              <TransactionRow
                key={txn.id}
                txn={txn}
                onPressOrder={(orderId) =>
                  router.push({ pathname: '/trip-details', params: { id: orderId } })
                }
              />
            ))}
          </>
        ) : (
          <PayoutList
            items={view === 'pending' ? pendingPayouts : (payouts.data ?? [])}
            loading={payouts.isPending}
            error={payouts.isError}
            onRetry={() => void payouts.refetch()}
            emptyTitle={view === 'pending' ? 'No pending transfers' : 'No payouts yet'}
            emptyDescription={
              view === 'pending'
                ? 'Active bank withdrawal requests will appear here until settled.'
                : 'Completed bank transfers from your wallet will appear here.'
            }
          />
        )}
      </AppView>

      <OptionSheet
        isPresented={filterOpen}
        title="Filter transactions"
        options={FILTER_OPTIONS.map((o) => o.label)}
        onSelect={(label) => {
          setFilter(FILTER_OPTIONS.find((o) => o.label === label)?.value ?? 'all');
          setFilterOpen(false);
        }}
        onDismiss={() => setFilterOpen(false)}
      />

      {withdrawOpen && wallet ? (
        <WithdrawAmountSheet
          visible
          balance={wallet.balance}
          minimumAmount={!isFleet ? (limits?.minimumAmount ?? null) : null}
          bankSummary={bankSummary}
          submitting={payout.isPending}
          onConfirm={handleConfirmWithdraw}
          onClose={() => setWithdrawOpen(false)}
        />
      ) : null}

      {payDuesOpen && ((wallet && hasDues) || pendingTopup) ? (
        <PayDuesSheet
          visible
          source={source}
          balance={wallet?.balance ?? 0}
          amountDue={wallet ? amountDue : (pendingTopup?.amount ?? 0)}
          onPaid={(amount) => {
            setPayDuesOpen(false);
            Alert.alert(
              'Payment received',
              `${formatRupees(amount)} has been credited to your ${isFleet ? 'fleet ' : ''}wallet.`,
            );
          }}
          onClose={() => setPayDuesOpen(false)}
        />
      ) : null}
    </AppScrollView>
  );
}

export function DriverWalletScreen() {
  const { t } = useTranslation();
  const isOwner = useFleetStore((s) => s.dashboardRole) === 'owner';
  return (
    <SetupScreenLayout
      title={t('wallet.title')}
      subtitle={isOwner ? "Your fleet's earnings and payouts" : 'Earnings, incentives and payouts'}
    >
      <WalletContent />
    </SetupScreenLayout>
  );
}
