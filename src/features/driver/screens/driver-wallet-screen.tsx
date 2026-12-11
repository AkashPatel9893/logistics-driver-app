import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Modal } from 'react-native';

import { Alert } from '@/lib/app-alert';

import {
  AppKeyboardAvoidingView,
  AppPressable,
  AppRefreshControl,
  AppScrollView,
  AppSpinner,
  AppText,
  AppView,
  Button,
  Icon,
  TextField,
} from '@/components/ui';
import { OptionSheet } from '@/components/ui/option-sheet';
import { useFleetStore } from '@/features/fleet/use-fleet-store';
import { useDriverProfile } from '@/hooks/use-driver';
import { usePayoutLimits, usePayouts, useRequestPayout, useWallet } from '@/hooks/use-earnings';
import { useFleetStats } from '@/hooks/use-fleet';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { getErrorMessage } from '@/lib/api/api-error';
import type { DriverTransaction } from '@/lib/api/models';
import { formatDayTime, formatRupees, formatShortDate } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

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

const PAYOUT_STATUS: Record<string, string> = {
  CREATED: 'Requested',
  PROCESSING: 'Processing',
  PAID: 'Paid',
  FAILED: 'Failed',
  NEEDS_ATTENTION: 'Needs attention',
  REVERSED: 'Reversed',
};

const TXN_KIND_LABEL: Record<string, string> = {
  TRIP_EARNING: 'Trip earning',
  CASH_COLLECTED: 'Cash collected',
  INCENTIVE: 'Incentive reward',
  REFERRAL: 'Referral reward',
  PAYOUT: 'Bank payout',
  PAYOUT_REVERSAL: 'Payout returned',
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
  emptyText,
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
  emptyText: string;
}) {
  if (loading) return <AppSpinner />;
  if (error) {
    return (
      <AppPressable onPress={onRetry} className="min-h-11 justify-center">
        <AppText className="text-muted">Could not load transfers. Tap to retry.</AppText>
      </AppPressable>
    );
  }
  if (items.length === 0) {
    return (
      <AppView className="items-center gap-2 py-8">
        <Icon name="banknote" size={30} tone="icon-subtle" />
        <AppText className="text-center text-[13px] text-muted">{emptyText}</AppText>
      </AppView>
    );
  }
  return (
    <>
      {items.map((item) => (
        <AppView key={item.id} className="rounded-2xl border border-border bg-card p-4">
          <AppView row className="justify-between">
            <AppText className="font-bold tabular-nums text-foreground">
              {formatRupees(Number(item.net_amount))}
            </AppText>
            <AppText className="font-semibold text-foreground">
              {PAYOUT_STATUS[item.status] ?? item.status}
            </AppText>
          </AppView>
          <AppText className="mt-1 text-[12px] text-muted">
            {item.payout_reference} · {item.paid_at ? 'Paid' : 'Period ending'}{' '}
            {formatDayTime(item.paid_at ?? item.period_end)}
          </AppText>
        </AppView>
      ))}
    </>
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
    <AppView className="flex-row items-center justify-between rounded-2xl border border-border bg-card p-3.5 shadow-sm">
      <AppView row className="flex-1 items-center gap-3">
        <AppView
          className={`h-10 w-10 items-center justify-center rounded-xl ${isCredit ? 'bg-emerald-500/10' : 'bg-neutral-500/10'}`}
        >
          <Icon
            name={isCredit ? 'arrow.down.left' : 'arrow.up.right'}
            size={16}
            color={isCredit ? '#10b981' : '#6b7280'}
          />
        </AppView>
        <AppView className="flex-1 pr-2">
          <AppText className="text-[14px] font-bold text-foreground" numberOfLines={1}>
            {title}
          </AppText>
          <AppText className="text-[11px] text-muted">{formatDayTime(txn.createdAt)}</AppText>
        </AppView>
      </AppView>
      <AppView row className="items-center gap-2">
        <AppView className="items-end">
          <AppText
            className={`text-[15px] font-black tabular-nums ${isCredit ? 'text-emerald-600 dark:text-emerald-400' : 'text-foreground'}`}
          >
            {isCredit ? '+' : ''}
            {formatRupees(txn.amount)}
          </AppText>
          {txn.balanceAfter != null ? (
            <AppText className="text-[11px] tabular-nums text-muted">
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
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <AppKeyboardAvoidingView className="justify-end bg-black/40">
        <AppView className="rounded-t-3xl bg-background px-5 pb-8 pt-5">
          <AppView row className="items-center justify-between">
            <AppText className="text-[18px] font-extrabold text-foreground">
              {t('wallet.withdraw')}
            </AppText>
            <AppPressable
              onPress={onClose}
              disabled={submitting}
              hitSlop={10}
              accessibilityLabel={t('common.close')}
            >
              <Icon name="xmark" size={18} tone="icon-subtle" />
            </AppPressable>
          </AppView>
          <AppText className="mt-1 text-[13px] text-muted">{bankSummary}</AppText>

          <AppView className="mt-4 gap-2">
            <TextField
              variant="outlined"
              label={t('wallet.amountLabel')}
              value={amountText}
              onChangeText={(text) => setAmountText(sanitizeAmountInput(text))}
              keyboardType="decimal-pad"
              placeholder={formatInitialAmount(balance)}
              error={validationError}
              hint={
                minimumAmount != null
                  ? `Available ${formatRupees(maxRounded)} · Minimum ${formatRupees(minimumAmount)}`
                  : `Available ${formatRupees(maxRounded)}`
              }
              leading={
                <AppText className="text-[16px] font-extrabold text-foreground-secondary">
                  ₹
                </AppText>
              }
              inputClassName="ml-2 text-[18px] font-bold"
            />

            <AppView row className="flex-wrap gap-2">
              <AppPressable
                onPress={() => setAmountText(formatInitialAmount(balance))}
                accessibilityRole="button"
                className="rounded-full bg-surface-muted px-3 py-1.5"
              >
                <AppText className="text-[12px] font-bold text-foreground">
                  Full balance ({formatRupees(maxRounded)})
                </AppText>
              </AppPressable>
              {maxRounded >= 400 &&
              (minimumAmount == null || Math.floor(maxRounded / 2) >= minimumAmount) ? (
                <AppPressable
                  onPress={() => setAmountText(String(Math.floor(maxRounded / 2)))}
                  accessibilityRole="button"
                  className="rounded-full bg-surface-muted px-3 py-1.5"
                >
                  <AppText className="text-[12px] font-bold text-foreground">
                    Half ({formatRupees(Math.floor(maxRounded / 2))})
                  </AppText>
                </AppPressable>
              ) : null}
            </AppView>
          </AppView>

          <Button
            variant="brand"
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
            className="mt-2"
            disabled={submitting}
            onPress={onClose}
          />
        </AppView>
      </AppKeyboardAvoidingView>
    </Modal>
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
          <AppView className="flex-1 rounded-2xl border border-border bg-card p-3.5 shadow-sm">
            <AppText className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              {t('earnings.today')}
            </AppText>
            <AppText className="mt-1 text-[17px] font-black tabular-nums text-foreground">
              {formatRupees(Number(fleetEarnings.today))}
            </AppText>
          </AppView>
          <AppView className="flex-1 rounded-2xl border border-border bg-card p-3.5 shadow-sm">
            <AppText className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              {t('earnings.thisWeek')}
            </AppText>
            <AppText className="mt-1 text-[17px] font-black tabular-nums text-foreground">
              {formatRupees(Number(fleetEarnings.this_week))}
            </AppText>
          </AppView>
          <AppView className="flex-1 rounded-2xl border border-border bg-card p-3.5 shadow-sm">
            <AppText className="text-[11px] font-semibold uppercase tracking-wider text-muted">
              All time
            </AppText>
            <AppText className="mt-1 text-[17px] font-black tabular-nums text-brand">
              {formatRupees(Number(fleetEarnings.total_revenue))}
            </AppText>
          </AppView>
        </AppView>
      ) : null}

      <AppView className="items-center gap-2 rounded-2xl border border-border bg-card px-5 py-5">
        <AppText className="text-[14px] font-medium text-foreground-secondary">
          {isFleet ? 'Fleet wallet balance' : t('wallet.availableBalance')}
        </AppText>
        <AppText
          className={`text-[36px] font-black tabular-nums ${wallet && wallet.balance < 0 ? 'text-red-600' : 'text-foreground'}`}
        >
          {wallet ? formatRupees(wallet.balance) : '—'}
        </AppText>
        <AppPressable
          onPress={handleOpenWithdraw}
          disabled={payout.isPending || !wallet}
          accessibilityRole="button"
          className="mt-1 flex-row items-center gap-2 rounded-full border border-foreground/60 px-6 py-2.5"
        >
          <Icon name="banknote" size={16} tone="icon-strong" />
          <AppText className="text-[14px] font-bold text-foreground">
            {payout.isPending ? 'Processing…' : t('wallet.withdraw')}
          </AppText>
        </AppPressable>
        {limitsText ? (
          <AppText className="text-center text-[12px] text-muted">{limitsText}</AppText>
        ) : null}
        <AppPressable
          onPress={() => router.push('/setup-bank')}
          accessibilityRole="button"
          className="py-1"
        >
          <AppText className="text-[12px] text-muted">
            {profile?.bank
              ? `To ${profile.bank.bankName} · ${profile.bank.accountLast4}${bankVerified ? '' : ' (in review)'}  ·  `
              : 'No bank account yet  ·  '}
            <AppText className="text-[12px] font-bold text-brand">
              {profile?.bank ? 'Change' : 'Add bank'}
            </AppText>
          </AppText>
        </AppPressable>
        {wallet && wallet.balance < 0 ? (
          <AppText className="text-center text-[12px] text-amber-700 dark:text-amber-400">
            {isFleet
              ? `${t('wallet.cashDue')}. Settled automatically from your fleet's next online-paid trips.`
              : `${t('wallet.cashDue')}. Settled automatically from your next online-paid trips.`}
          </AppText>
        ) : null}
        {belowMinimum && wallet?.minimumBalance != null ? (
          <AppText className="text-center text-[12px] font-semibold text-red-600">
            {isFleet
              ? `Your drivers get no new trips while the balance is ${formatRupees(wallet.minimumBalance)} or lower.`
              : `You won't receive new orders while your balance is ${formatRupees(wallet.minimumBalance)} or lower.`}
          </AppText>
        ) : wallet?.minimumBalance != null ? (
          <AppText className="text-center text-[11px] text-muted">
            {t('wallet.minBalanceNote', { amount: formatRupees(wallet.minimumBalance) })}
          </AppText>
        ) : null}
      </AppView>

      <AppView className="gap-3">
        <AppView row className="items-center justify-between px-1">
          <AppText className="text-[16px] font-extrabold text-foreground">
            Transaction history
          </AppText>
          {view === 'all' ? (
            <AppPressable
              onPress={() => setFilterOpen(true)}
              accessibilityRole="button"
              hitSlop={8}
            >
              <AppText className="text-[14px] font-bold text-brand">
                Filter{filter === 'all' ? '' : ` · ${filter === 'in' ? 'Money in' : 'Money out'}`}
              </AppText>
            </AppPressable>
          ) : null}
        </AppView>

        <AppView row className="gap-2">
          {VIEWS.map((v) => {
            const selected = view === v.value;
            return (
              <AppPressable
                key={v.value}
                onPress={() => setView(v.value)}
                accessibilityState={{ selected }}
                className={`rounded-full px-4 py-2 ${selected ? 'bg-brand' : 'bg-surface-muted'}`}
              >
                <AppText
                  className={`text-[13px] font-bold ${selected ? 'text-white' : 'text-muted'}`}
                >
                  {v.label}
                </AppText>
              </AppPressable>
            );
          })}
        </AppView>

        {view === 'all' ? (
          <>
            {walletQuery.isLoading ? <AppSpinner /> : null}
            {walletQuery.isError ? (
              <AppText className="text-muted">Could not load wallet. Pull to retry.</AppText>
            ) : null}
            {wallet && transactions.length === 0 ? (
              <AppView className="items-center gap-2 py-8">
                <Icon name="banknote" size={30} tone="icon-subtle" />
                <AppText className="text-center text-[13px] text-muted">
                  No transactions yet
                </AppText>
              </AppView>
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
            emptyText={view === 'pending' ? 'No pending transfers' : 'No payouts yet'}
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
