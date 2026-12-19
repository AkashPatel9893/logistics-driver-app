import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';

import {
  AppPressable,
  AppScrollView,
  AppSheetModal,
  AppSpinner,
  AppText,
  AppView,
  Button,
  ChoiceChip,
  Icon,
  TextField,
} from '@/components/ui';
import { getErrorMessage, toApiError } from '@/lib/api/api-error';
import type { WalletSource } from '@/lib/api/models';
import {
  clearPendingWalletTopup,
  getPendingWalletTopup,
  makePaymentIdempotencyKey,
  PAYMENT_RETURN_URL,
  savePendingWalletTopup,
  VPA_PATTERN,
  walletTopupApi,
  type CheckoutOption,
  type NextAction,
  type PendingWalletTopup,
  type TopupPaymentRecord,
  type WalletTopupMethod,
  type WalletTopupMethodKind,
} from '@/lib/api/wallet-topup';
import { Alert } from '@/lib/app-alert';
import { formatRupees } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { useTranslation } from '@/lib/i18n';
import { queryKeys } from '@/lib/queries/keys';

const POLL_FAST_MS = 3_000;
const POLL_MEDIUM_MS = 5_000;
const POLL_SLOW_MS = 10_000;
const POLL_FAST_WINDOW_MS = 30_000;
const POLL_MEDIUM_WINDOW_MS = 2 * 60_000;
const POLL_MAX_WINDOW_MS = 5 * 60_000;
const START_PENDING_SYNC_WINDOW_MS = 30_000;
const MIN_PARTIAL_TOPUP = 10;
const MAX_ONLINE_TOPUP = 10_000;
const DEFAULT_VISIBLE_BANKS = 8;

function nextPollDelayMs(elapsedMs: number): number | null {
  if (elapsedMs >= POLL_MAX_WINDOW_MS) return null;
  if (elapsedMs < POLL_FAST_WINDOW_MS) return POLL_FAST_MS;
  if (elapsedMs < POLL_MEDIUM_WINDOW_MS) return POLL_MEDIUM_MS;
  return POLL_SLOW_MS;
}

function recordFromPending(saved: PendingWalletTopup): TopupPaymentRecord {
  return {
    id: saved.paymentId,
    paymentReference: null,
    amount: saved.amount,
    status: 'PENDING',
    state: 'open',
    paidAt: null,
    failureCode: null,
  };
}

export interface PayDuesSheetProps {
  visible: boolean;
  source: WalletSource;
  /** Current wallet balance (e.g. -350). */
  balance: number;
  /** Authoritative `amount_due` from `GET /wallet` or `GET /fleet/wallet` (§9.7). */
  amountDue?: number;
  onPaid: (amount: number) => void;
  onClose: () => void;
}

function sanitizeWholeRupees(text: string): string {
  return text.replace(/[^0-9]/g, '');
}

function sortPopularFirst(items: CheckoutOption[]): CheckoutOption[] {
  return [...items].sort((a, b) => Number(b.popular) - Number(a.popular));
}

export function PayDuesSheet({
  visible,
  source,
  balance,
  amountDue,
  onPaid,
  onClose,
}: PayDuesSheetProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const owedExact = amountDue != null ? Math.max(0, amountDue) : Math.max(0, -balance);
  const isSmallExactWholeDebt =
    owedExact >= 1 && owedExact < MIN_PARTIAL_TOPUP && Number.isInteger(owedExact);
  // Backend requires whole rupees capped at ₹10,000 per online top-up (§9.7).
  const maxPayable = Math.min(Math.floor(owedExact), MAX_ONLINE_TOPUP);
  const fullText = String(maxPayable);
  const halfAmount = Math.floor(maxPayable / 2);
  const showHalfChip =
    !isSmallExactWholeDebt && maxPayable >= 200 && halfAmount >= MIN_PARTIAL_TOPUP;

  const [initialPending] = useState<PendingWalletTopup | null>(() =>
    visible ? getPendingWalletTopup(source) : null,
  );
  const [amountText, setAmountText] = useState(() =>
    initialPending ? String(Math.round(initialPending.amount)) : fullText,
  );
  const [selectedKind, setSelectedKind] = useState<WalletTopupMethodKind | null>(
    () => initialPending?.methodKind ?? null,
  );
  const [vpa, setVpa] = useState('');
  const [selectedBankCode, setSelectedBankCode] = useState<string | null>(null);
  const [selectedWalletCode, setSelectedWalletCode] = useState<string | null>(null);
  const [bankSearch, setBankSearch] = useState('');
  const [showAllBanks, setShowAllBanks] = useState(false);

  const [starting, setStarting] = useState(false);
  // Keeps the existing open top-up payment across "Change payment method" & sheet restarts so we
  // NEVER create a second in-flight top-up (which triggers a 30-min `422 TOPUP_NOT_NEEDED` lockout).
  const [activePayment, setActivePayment] = useState<TopupPaymentRecord | null>(() =>
    initialPending ? recordFromPending(initialPending) : null,
  );
  const [inPendingView, setInPendingView] = useState(() => Boolean(initialPending));
  const [pendingAction, setPendingAction] = useState<NextAction | null>(null);
  const [startPending, setStartPending] = useState(false);
  const [startPendingTimedOut, setStartPendingTimedOut] = useState(false);
  const [pollTimedOut, setPollTimedOut] = useState(false);
  const [lastStartedMethodKind, setLastStartedMethodKind] = useState<WalletTopupMethodKind | null>(
    () => initialPending?.methodKind ?? null,
  );
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const settledRef = useRef(false);
  const mountedRef = useRef(true);
  const syncInFlightRef = useRef(false);
  const pendingFollowUpSyncRef = useRef(false);
  const pendingFollowUpManualRef = useRef(false);
  const pendingFollowUpPaymentIdRef = useRef<string | null>(null);
  const hydratedPaymentIdRef = useRef<string | null>(null);
  const onPaidRef = useRef(onPaid);

  useEffect(() => {
    onPaidRef.current = onPaid;
  }, [onPaid]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      pendingFollowUpSyncRef.current = false;
      pendingFollowUpManualRef.current = false;
      pendingFollowUpPaymentIdRef.current = null;
    };
  }, []);

  const optionsQuery = useQuery({
    queryKey: ['payments', 'easebuzz', 'options'] as const,
    queryFn: ({ signal }) => walletTopupApi.getOptions(signal),
    enabled: visible,
    staleTime: 5 * 60_000,
  });

  const options = optionsQuery.data;
  const netbankingOptions = useMemo(
    () => sortPopularFirst(options?.netbanking ?? []),
    [options?.netbanking],
  );
  const walletOptions = useMemo(() => sortPopularFirst(options?.wallets ?? []), [options?.wallets]);

  const filteredBanks = useMemo(() => {
    const query = bankSearch.trim().toLowerCase();
    if (!query) return netbankingOptions;
    return netbankingOptions.filter(
      (bank) => bank.label.toLowerCase().includes(query) || bank.code.toLowerCase().includes(query),
    );
  }, [bankSearch, netbankingOptions]);

  const visibleBanks = useMemo(() => {
    if (bankSearch.trim().length > 0 || showAllBanks) return filteredBanks;
    const popular = filteredBanks.filter((b) => b.popular);
    if (popular.length >= 4) {
      const rest = filteredBanks.filter((b) => !b.popular).slice(0, DEFAULT_VISIBLE_BANKS - 4);
      return [...popular, ...rest];
    }
    return filteredBanks.slice(0, DEFAULT_VISIBLE_BANKS);
  }, [bankSearch, filteredBanks, showAllBanks]);

  const defaultKind: WalletTopupMethodKind | null = useMemo(() => {
    if (!options) return null;
    if (options.upiIntent) return 'UPI_INTENT';
    if (options.upiCollect) return 'UPI_COLLECT';
    if (options.cards) return 'CARD';
    if (options.netbanking.length > 0) return 'NETBANKING';
    if (options.wallets.length > 0) return 'WALLET';
    return null;
  }, [options]);

  const effectiveKind = selectedKind ?? defaultKind;
  const effectiveBankCode =
    selectedBankCode && netbankingOptions.some((b) => b.code === selectedBankCode)
      ? selectedBankCode
      : (netbankingOptions[0]?.code ?? null);
  const effectiveWalletCode =
    selectedWalletCode && walletOptions.some((w) => w.code === selectedWalletCode)
      ? selectedWalletCode
      : (walletOptions[0]?.code ?? null);

  const invalidateWalletQueries = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.wallet });
    void queryClient.invalidateQueries({ queryKey: queryKeys.fleet.wallet });
    void queryClient.invalidateQueries({ queryKey: queryKeys.fleet.stats });
    void queryClient.invalidateQueries({ queryKey: queryKeys.profile });
    void queryClient.invalidateQueries({ queryKey: ['driver', 'earnings'] });
  }, [queryClient]);

  const handleSettled = useCallback(
    (record: TopupPaymentRecord) => {
      if (settledRef.current) return;
      settledRef.current = true;
      clearPendingWalletTopup(source);
      haptics.success();
      invalidateWalletQueries();
      onPaidRef.current(record.amount);
    },
    [invalidateWalletQueries, source],
  );

  const checkPaymentStatusRef = useRef<
    | ((
        paymentId: string,
        opts?: { syncFirst?: boolean; manual?: boolean; queueIfInFlight?: boolean },
      ) => Promise<void>)
    | null
  >(null);

  const checkPaymentStatus = useCallback(
    async (
      paymentId: string,
      { syncFirst = true, manual = false, queueIfInFlight = false } = {},
    ) => {
      if (settledRef.current || !mountedRef.current) return;
      if (syncInFlightRef.current) {
        // Never send overlapping `/sync` requests; queue a follow-up for foreground returns / manual taps.
        if (manual || queueIfInFlight) {
          pendingFollowUpSyncRef.current = true;
          pendingFollowUpPaymentIdRef.current = paymentId;
          if (manual) {
            pendingFollowUpManualRef.current = true;
            setCheckingStatus(true);
          }
        }
        return;
      }

      syncInFlightRef.current = true;
      if (manual) setCheckingStatus(true);
      let allowFollowUp = false;
      try {
        const record = syncFirst
          ? await walletTopupApi.syncPayment(paymentId)
          : await walletTopupApi.getPayment(paymentId);
        if (!mountedRef.current) return;
        setActivePayment((prev) =>
          prev &&
          prev.id === record.id &&
          prev.state === record.state &&
          prev.status === record.status &&
          prev.amount === record.amount &&
          prev.failureCode === record.failureCode
            ? prev
            : record,
        );
        if (record.state === 'paid') {
          pendingFollowUpSyncRef.current = false;
          pendingFollowUpManualRef.current = false;
          handleSettled(record);
          return;
        }
        if (record.state === 'failed') {
          pendingFollowUpSyncRef.current = false;
          pendingFollowUpManualRef.current = false;
          clearPendingWalletTopup(source);
          setStatusError(
            record.failureCode
              ? `Payment failed (${record.failureCode}). Please try again.`
              : 'Payment did not complete. Please try again.',
          );
          setActivePayment(null);
          setInPendingView(false);
          setPendingAction(null);
          setStartPending(false);
          setStartPendingTimedOut(false);
          return;
        }
        allowFollowUp = true;
        if (manual && !pendingFollowUpSyncRef.current) {
          Alert.alert(
            'Payment still pending',
            'We have not received confirmation from the bank yet. Complete the payment in your app and check again.',
          );
        }
      } catch (error) {
        if (!mountedRef.current) return;
        const apiErr = toApiError(error);
        if ((apiErr.status === 409 && apiErr.code === 'PAYMENT_NOT_DUE') || apiErr.status === 404) {
          pendingFollowUpSyncRef.current = false;
          pendingFollowUpManualRef.current = false;
          clearPendingWalletTopup(source);
          setActivePayment(null);
          setInPendingView(false);
          setPendingAction(null);
          setStartPending(false);
          setStartPendingTimedOut(false);
          invalidateWalletQueries();
          setStatusError('This payment is no longer open. Wallet has been refreshed.');
          return;
        }
        allowFollowUp = true;
        // Transient provider unconfirmed errors during PAYMENT_START_PENDING keep waiting cleanly.
        if (
          manual &&
          apiErr.code !== 'PAYMENT_STATUS_UNCONFIRMED' &&
          apiErr.code !== 'PAYMENT_PROVIDER_UNAVAILABLE'
        ) {
          Alert.alert('Could not check status', getErrorMessage(error));
        } else if (manual) {
          Alert.alert(
            'Still checking',
            'Easebuzz has not confirmed this payment yet. Wait a moment or try another method.',
          );
        }
      } finally {
        syncInFlightRef.current = false;
        const runFollowUp =
          allowFollowUp &&
          mountedRef.current &&
          !settledRef.current &&
          pendingFollowUpSyncRef.current;
        const followUpPaymentId = pendingFollowUpPaymentIdRef.current ?? paymentId;
        const followUpManual = pendingFollowUpManualRef.current;
        pendingFollowUpSyncRef.current = false;
        pendingFollowUpManualRef.current = false;
        pendingFollowUpPaymentIdRef.current = null;

        if (runFollowUp) {
          if (manual && !followUpManual && mountedRef.current) {
            setCheckingStatus(false);
          }
          void checkPaymentStatusRef.current?.(followUpPaymentId, {
            syncFirst: true,
            manual: followUpManual,
          });
        } else if (mountedRef.current && (manual || followUpManual)) {
          setCheckingStatus(false);
        }
      }
    },
    [handleSettled, invalidateWalletQueries, source],
  );

  useEffect(() => {
    checkPaymentStatusRef.current = checkPaymentStatus;
  }, [checkPaymentStatus]);

  // Hydrate any non-expired persisted open top-up when the sheet opens and sync immediately.
  useEffect(() => {
    if (!visible) {
      hydratedPaymentIdRef.current = null;
      return;
    }
    const saved = getPendingWalletTopup(source);
    if (!saved || hydratedPaymentIdRef.current === saved.paymentId) return;
    hydratedPaymentIdRef.current = saved.paymentId;
    settledRef.current = false;
    setActivePayment((prev) => (prev?.id === saved.paymentId ? prev : recordFromPending(saved)));
    setAmountText(String(Math.round(saved.amount)));
    setSelectedKind((prev) => prev ?? saved.methodKind);
    setLastStartedMethodKind(saved.methodKind);
    setInPendingView(true);
    setStatusError(null);
    void checkPaymentStatus(saved.paymentId, {
      syncFirst: true,
      manual: false,
      queueIfInFlight: true,
    });
  }, [visible, source, checkPaymentStatus]);

  const activePaymentId = activePayment?.id ?? null;
  const activePaymentState = activePayment?.state ?? null;

  // Sync via `POST /payments/{id}/sync` with controlled backoff (3s for 30s -> 5s up to 2 min -> 10s).
  // Keyed on primitive `activePaymentId`/`activePaymentState` so poll updates never tear down the timer.
  useEffect(() => {
    if (!visible || !inPendingView || !activePaymentId || activePaymentState !== 'open') return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const startedAt = Date.now();

    const scheduleNext = () => {
      if (cancelled || settledRef.current) return;
      const delay = nextPollDelayMs(Date.now() - startedAt);
      if (delay === null) {
        setPollTimedOut(true);
        return;
      }
      timer = setTimeout(() => {
        timer = null;
        if (cancelled || settledRef.current) return;
        if (startPending && Date.now() - startedAt >= START_PENDING_SYNC_WINDOW_MS) {
          setStartPendingTimedOut(true);
          return;
        }
        void checkPaymentStatus(activePaymentId, { syncFirst: true, manual: false }).finally(() => {
          scheduleNext();
        });
      }, delay);
    };

    scheduleNext();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [
    visible,
    inPendingView,
    activePaymentId,
    activePaymentState,
    startPending,
    checkPaymentStatus,
  ]);

  // Sync immediately when returning from a UPI app or browser (queued if a poll tick is in-flight).
  useEffect(() => {
    if (!visible || !inPendingView || !activePaymentId || activePaymentState !== 'open') return;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void checkPaymentStatus(activePaymentId, {
          syncFirst: true,
          manual: false,
          queueIfInFlight: true,
        });
      }
    });
    return () => sub.remove();
  }, [visible, inPendingView, activePaymentId, activePaymentState, checkPaymentStatus]);

  const parsedAmount = Number(amountText);
  const isWholeRupee = Number.isInteger(parsedAmount) && parsedAmount >= 1;

  let amountError: string | undefined;
  if (amountText.trim().length > 0) {
    if (!isWholeRupee) {
      amountError = 'Enter a whole rupee amount.';
    } else if (parsedAmount > MAX_ONLINE_TOPUP) {
      amountError = `Maximum single online payment is ${formatRupees(MAX_ONLINE_TOPUP)}.`;
    } else if (parsedAmount > maxPayable) {
      amountError = `Maximum payable amount is ${formatRupees(maxPayable)}.`;
    } else if (owedExact >= MIN_PARTIAL_TOPUP && parsedAmount < MIN_PARTIAL_TOPUP) {
      amountError = `Minimum online payment is ${formatRupees(MIN_PARTIAL_TOPUP)}.`;
    } else if (owedExact < MIN_PARTIAL_TOPUP && parsedAmount !== owedExact) {
      amountError = `Dues below ${formatRupees(MIN_PARTIAL_TOPUP)} must be paid in full.`;
    }
  }

  const trimmedVpa = vpa.trim();
  const vpaError =
    effectiveKind === 'UPI_COLLECT' && trimmedVpa.length > 0 && !VPA_PATTERN.test(trimmedVpa)
      ? 'Enter a valid UPI ID (for example, name@okhdfcbank).'
      : undefined;

  const selectedMethod: WalletTopupMethod | null = useMemo(() => {
    if (!effectiveKind) return null;
    switch (effectiveKind) {
      case 'UPI_INTENT':
        return { kind: 'UPI_INTENT' };
      case 'UPI_COLLECT':
        return VPA_PATTERN.test(trimmedVpa) ? { kind: 'UPI_COLLECT', vpa: trimmedVpa } : null;
      case 'CARD':
        return { kind: 'CARD' };
      case 'NETBANKING': {
        const bank = netbankingOptions.find((b) => b.code === effectiveBankCode);
        return bank ? { kind: 'NETBANKING', bankCode: bank.code, label: bank.label } : null;
      }
      case 'WALLET': {
        const walletOpt = walletOptions.find((w) => w.code === effectiveWalletCode);
        return walletOpt
          ? { kind: 'WALLET', bankCode: walletOpt.code, label: walletOpt.label }
          : null;
      }
    }
  }, [
    effectiveKind,
    trimmedVpa,
    netbankingOptions,
    effectiveBankCode,
    walletOptions,
    effectiveWalletCode,
  ]);

  const canPay =
    !starting &&
    maxPayable >= 1 &&
    amountText.trim().length > 0 &&
    isWholeRupee &&
    !amountError &&
    selectedMethod !== null;

  const handleStartPayment = async () => {
    if (!canPay || !selectedMethod) return;
    setStarting(true);
    setStatusError(null);
    setStartPending(false);
    setStartPendingTimedOut(false);
    setPollTimedOut(false);
    settledRef.current = false;

    let currentPayment: TopupPaymentRecord | null = null;
    try {
      // Reuse existing open top-up when switching methods for the same amount (§9.2 / §9.7).
      const canReuseExisting =
        activePayment !== null &&
        activePayment.state === 'open' &&
        Math.round(activePayment.amount) === parsedAmount;

      currentPayment = canReuseExisting
        ? activePayment
        : await walletTopupApi.createTopup(
            source,
            parsedAmount,
            selectedMethod,
            makePaymentIdempotencyKey('dues-topup'),
          );

      setActivePayment(currentPayment);
      if (currentPayment.state === 'paid') {
        clearPendingWalletTopup(source);
        setStarting(false);
        handleSettled(currentPayment);
        return;
      }
      if (currentPayment.state === 'failed') {
        clearPendingWalletTopup(source);
        setActivePayment(null);
        setStarting(false);
        setStatusError(
          currentPayment.failureCode
            ? `Payment failed (${currentPayment.failureCode}). Please try again.`
            : 'Payment did not complete. Please try again.',
        );
        return;
      }

      const existingSaved = getPendingWalletTopup(source);
      const pendingCreatedAt =
        existingSaved && existingSaved.paymentId === currentPayment.id
          ? existingSaved.createdAt
          : Date.now();
      hydratedPaymentIdRef.current = currentPayment.id;
      savePendingWalletTopup(source, {
        paymentId: currentPayment.id,
        amount: currentPayment.amount > 0 ? currentPayment.amount : parsedAmount,
        methodKind: selectedMethod.kind,
        createdAt: pendingCreatedAt,
      });

      setLastStartedMethodKind(selectedMethod.kind);
      const nextAction = await walletTopupApi.startCheckout(
        currentPayment.id,
        selectedMethod,
        makePaymentIdempotencyKey('dues-start'),
      );
      savePendingWalletTopup(source, {
        paymentId: currentPayment.id,
        amount: currentPayment.amount > 0 ? currentPayment.amount : parsedAmount,
        methodKind: selectedMethod.kind,
        createdAt: pendingCreatedAt,
      });
      setPendingAction(nextAction);
      setInPendingView(true);
      setStarting(false);

      if (nextAction.type === 'upi_intent') {
        try {
          await Linking.openURL(nextAction.upiUri);
        } catch {
          setStatusError(
            'Could not open a UPI app on this device. Tap "Change payment method" to pay with UPI ID, Card, or Netbanking.',
          );
        }
      } else if (nextAction.type === 'redirect') {
        await WebBrowser.openAuthSessionAsync(nextAction.url, PAYMENT_RETURN_URL);
        await checkPaymentStatus(currentPayment.id, {
          syncFirst: true,
          manual: false,
          queueIfInFlight: true,
        });
      }
    } catch (error) {
      setStarting(false);
      const apiErr = toApiError(error);

      // §9.2: Easebuzz start timed out — DO NOT show payment failed; stay on activePayment and sync every 3s for ~30s!
      if (apiErr.status === 503 && apiErr.code === 'PAYMENT_START_PENDING' && currentPayment) {
        setActivePayment(currentPayment);
        setPendingAction(null);
        setStartPending(true);
        setStartPendingTimedOut(false);
        setInPendingView(true);
        setStatusError(null);
        void checkPaymentStatus(currentPayment.id, {
          syncFirst: true,
          manual: false,
          queueIfInFlight: true,
        });
        return;
      }

      if (apiErr.status === 409 && apiErr.code === 'PAYMENT_ALREADY_PAID' && currentPayment) {
        await checkPaymentStatus(currentPayment.id, {
          syncFirst: true,
          manual: false,
          queueIfInFlight: true,
        });
        return;
      }

      if (apiErr.status === 409 && apiErr.code === 'PAYMENT_NOT_DUE') {
        clearPendingWalletTopup(source);
        setActivePayment(null);
        setInPendingView(false);
        invalidateWalletQueries();
        setStatusError('This payment is no longer open. Wallet has been refreshed.');
        return;
      }

      if (apiErr.code === 'TOPUP_NOT_NEEDED') {
        const amountDueDetail = Number(apiErr.details?.amount_due);
        const inProgressDetail = Number(apiErr.details?.in_progress);
        const hasOpenInProgress = Number.isFinite(inProgressDetail) && inProgressDetail > 0;
        const noDebtRemaining =
          (Number.isFinite(amountDueDetail) && amountDueDetail <= 0) || !hasOpenInProgress;
        if (noDebtRemaining) {
          clearPendingWalletTopup(source);
          setActivePayment(null);
        }
        setInPendingView(false);
        invalidateWalletQueries();
        setStatusError(
          apiErr.message ||
            'No dues left to pay, or another payment is already in progress. Wallet refreshed.',
        );
        return;
      }

      if (apiErr.code === 'TOPUP_TOO_LARGE') {
        const serverMax = Number(apiErr.details?.max);
        if (Number.isFinite(serverMax) && serverMax >= 1) {
          const clamped = Math.floor(serverMax);
          setAmountText(String(clamped));
          setStatusError(`Maximum payable right now is ${formatRupees(clamped)}.`);
        } else {
          setStatusError(getErrorMessage(error));
        }
        return;
      }

      if (apiErr.code === 'TOPUP_TOO_SMALL') {
        setStatusError(
          apiErr.message ||
            `Minimum online payment is ${formatRupees(MIN_PARTIAL_TOPUP)}, unless paying your full balance owed.`,
        );
        return;
      }

      if (apiErr.code === 'METHOD_UNAVAILABLE') {
        void optionsQuery.refetch();
        setStatusError(
          'This payment option is currently unavailable. Options refreshed — choose another method.',
        );
        return;
      }

      setStatusError(getErrorMessage(error));
    }
  };

  const methodTabs: { kind: WalletTopupMethodKind; label: string }[] = useMemo(() => {
    if (!options) return [];
    const tabs: { kind: WalletTopupMethodKind; label: string }[] = [];
    if (options.upiIntent) tabs.push({ kind: 'UPI_INTENT', label: 'UPI app' });
    if (options.upiCollect) tabs.push({ kind: 'UPI_COLLECT', label: 'UPI ID' });
    if (options.cards) tabs.push({ kind: 'CARD', label: 'Card' });
    if (options.netbanking.length > 0) tabs.push({ kind: 'NETBANKING', label: 'Netbanking' });
    if (options.wallets.length > 0) tabs.push({ kind: 'WALLET', label: 'Wallets' });
    return tabs;
  }, [options]);

  const isPendingStep = inPendingView && activePayment !== null && activePayment.state === 'open';

  const handleRequestClose = () => {
    if (starting) return;
    if (isPendingStep && activePayment) {
      const paymentId = activePayment.id;
      Alert.alert(
        'Payment is still being verified',
        'If you already completed UPI payment, your wallet will update automatically once confirmed. Leaving keeps this payment saved so you can check status anytime.',
        [
          {
            text: 'Keep checking',
            style: 'cancel',
            onPress: () => {
              void checkPaymentStatus(paymentId, {
                syncFirst: true,
                manual: false,
                queueIfInFlight: true,
              });
            },
          },
          {
            text: 'Change payment method',
            onPress: () => {
              // Keep `activePayment` intact so switching method reuses the same payment ID!
              setInPendingView(false);
              setPendingAction(null);
              setStartPending(false);
              setStartPendingTimedOut(false);
              setPollTimedOut(false);
              setStatusError(null);
            },
          },
          {
            text: 'Minimize',
            onPress: onClose,
          },
        ],
      );
      return;
    }
    onClose();
  };

  const pendingCopy = startPending
    ? startPendingTimedOut
      ? lastStartedMethodKind === 'UPI_COLLECT'
        ? 'Check your UPI app for a pending request from RYNO, or try another payment method below.'
        : 'Still waiting for confirmation from Easebuzz. You can check status again or try another method.'
      : lastStartedMethodKind === 'UPI_COLLECT'
        ? 'Checking your payment… Also check your UPI app for a pending collect request from RYNO.'
        : 'Checking your payment…'
    : pendingAction?.type === 'upi_collect' ||
        (!pendingAction && lastStartedMethodKind === 'UPI_COLLECT')
      ? 'Approve the collect request in your UPI app. Your wallet will update as soon as it is confirmed.'
      : pendingAction?.type === 'upi_intent' ||
          (!pendingAction && lastStartedMethodKind === 'UPI_INTENT')
        ? 'Complete the payment in your UPI app, then return here to confirm.'
        : 'Waiting for payment confirmation from your bank…';

  return (
    <AppSheetModal
      visible={visible}
      onClose={handleRequestClose}
      title={t('wallet.payDuesTitle')}
      subtitle={
        source === 'fleet'
          ? `Fleet dues: ${formatRupees(owedExact)}`
          : `Wallet dues: ${formatRupees(owedExact)}`
      }
      keyboardAware
    >
      {isPendingStep ? (
        <AppView className="gap-4">
          <AppView className="items-center gap-2 rounded-2xl border border-divider bg-surface-muted px-4 py-5">
            <AppSpinner size="small" />
            <AppText className="text-label-lg font-extrabold tabular-nums text-foreground">
              {formatRupees(activePayment.amount)}
            </AppText>
            <AppText className="text-center text-paragraph-sm text-muted">{pendingCopy}</AppText>
          </AppView>

          {statusError ? (
            <AppView row className="items-start gap-2 rounded-2xl bg-danger-soft px-3.5 py-2.5">
              <Icon name="exclamationmark.circle.fill" size={16} tone="danger" />
              <AppText className="flex-1 text-label-xs font-medium text-danger">
                {statusError}
              </AppText>
            </AppView>
          ) : null}

          <Button
            variant="primary"
            size="lg"
            label={checkingStatus ? 'Checking…' : t('trip.checkPaymentStatus')}
            leftIcon={<Icon name="arrow.clockwise" size={16} tone="brand-foreground" />}
            loading={checkingStatus}
            disabled={checkingStatus}
            onPress={() =>
              void checkPaymentStatus(activePayment.id, { syncFirst: true, manual: true })
            }
          />
          {startPendingTimedOut || pollTimedOut || Boolean(statusError) ? (
            <Button
              variant="outline"
              label="Try again / Change method"
              disabled={checkingStatus}
              onPress={() => {
                // Keep `activePayment` intact so switching method reuses the same payment ID!
                setInPendingView(false);
                setPendingAction(null);
                setStartPending(false);
                setStartPendingTimedOut(false);
                setPollTimedOut(false);
                setStatusError(null);
              }}
            />
          ) : null}
        </AppView>
      ) : (
        <AppScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          className="flex-initial max-h-[500px]"
          contentContainerClassName="gap-4 pb-1"
        >
          <AppView className="gap-2.5">
            <TextField
              variant="outlined"
              label="Amount to pay (whole rupees)"
              value={amountText}
              editable={!isSmallExactWholeDebt}
              onChangeText={(text) => setAmountText(sanitizeWholeRupees(text))}
              keyboardType="number-pad"
              placeholder={fullText}
              error={amountError}
              hint={
                isSmallExactWholeDebt
                  ? `Dues under ${formatRupees(MIN_PARTIAL_TOPUP)} must be paid in full.`
                  : owedExact > MAX_ONLINE_TOPUP
                    ? `Up to ${formatRupees(MAX_ONLINE_TOPUP)} per online payment (total dues: ${formatRupees(owedExact)})`
                    : `Up to ${formatRupees(maxPayable)}`
              }
              leading={
                <AppText className="text-label-md font-extrabold text-foreground-secondary">
                  ₹
                </AppText>
              }
              inputClassName="ml-2 text-heading-xs font-bold"
            />
            {!isSmallExactWholeDebt ? (
              <AppView row className="flex-wrap gap-2">
                <ChoiceChip
                  size="sm"
                  label={
                    owedExact > MAX_ONLINE_TOPUP
                      ? `Max (${formatRupees(maxPayable)})`
                      : `Full dues (${formatRupees(maxPayable)})`
                  }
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
            ) : null}
          </AppView>

          <AppView className="gap-2.5">
            <AppText className="text-label-sm font-bold text-foreground">Payment method</AppText>
            {optionsQuery.isLoading ? (
              <AppView row className="items-center gap-2 py-2">
                <AppSpinner size="small" />
                <AppText className="text-paragraph-sm text-muted">Loading payment options…</AppText>
              </AppView>
            ) : optionsQuery.isError ? (
              <AppView className="gap-2 rounded-2xl bg-danger-soft p-3">
                <AppText className="text-label-xs font-medium text-danger">
                  {getErrorMessage(optionsQuery.error)}
                </AppText>
                <Button
                  variant="outline"
                  size="sm"
                  label={t('common.retry')}
                  onPress={() => void optionsQuery.refetch()}
                />
              </AppView>
            ) : methodTabs.length === 0 ? (
              <AppText className="text-paragraph-sm text-muted">
                No online payment methods are enabled right now.
              </AppText>
            ) : (
              <>
                <AppView row className="flex-wrap gap-2">
                  {methodTabs.map((tab) => (
                    <ChoiceChip
                      key={tab.kind}
                      size="sm"
                      label={tab.label}
                      selected={effectiveKind === tab.kind}
                      onPress={() => {
                        setSelectedKind(tab.kind);
                        setStatusError(null);
                      }}
                    />
                  ))}
                </AppView>

                {effectiveKind === 'UPI_INTENT' ? (
                  <AppText className="text-paragraph-xs text-muted">
                    Opens your installed UPI app (GPay, PhonePe, Paytm, BHIM) to pay directly.
                  </AppText>
                ) : null}

                {effectiveKind === 'UPI_COLLECT' ? (
                  <TextField
                    variant="outlined"
                    label="Your UPI ID (VPA)"
                    value={vpa}
                    onChangeText={setVpa}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="email-address"
                    placeholder="name@okhdfcbank"
                    error={vpaError}
                    hint="We will send a collect request to this UPI ID."
                  />
                ) : null}

                {effectiveKind === 'CARD' ? (
                  <AppText className="text-paragraph-xs text-muted">
                    Opens a secure checkout page to pay with debit or credit card.
                  </AppText>
                ) : null}

                {effectiveKind === 'NETBANKING' ? (
                  <AppView className="gap-2.5">
                    <AppText className="text-label-xs font-semibold text-muted">
                      Select bank ({netbankingOptions.length} available)
                    </AppText>
                    {netbankingOptions.length > DEFAULT_VISIBLE_BANKS ? (
                      <TextField
                        variant="outlined"
                        value={bankSearch}
                        onChangeText={setBankSearch}
                        placeholder="Search bank name…"
                        autoCapitalize="none"
                        autoCorrect={false}
                        leading={<Icon name="magnifyingglass" size={16} tone="icon-subtle" />}
                      />
                    ) : null}
                    {visibleBanks.length === 0 ? (
                      <AppText className="text-paragraph-xs text-muted">
                        No matching banks found.
                      </AppText>
                    ) : (
                      <AppView row className="flex-wrap gap-2">
                        {visibleBanks.map((bank) => (
                          <ChoiceChip
                            key={bank.code}
                            size="sm"
                            label={bank.label}
                            selected={effectiveBankCode === bank.code}
                            onPress={() => setSelectedBankCode(bank.code)}
                          />
                        ))}
                      </AppView>
                    )}
                    {bankSearch.trim().length === 0 &&
                    filteredBanks.length > DEFAULT_VISIBLE_BANKS ? (
                      <AppPressable
                        onPress={() => setShowAllBanks((prev) => !prev)}
                        accessibilityRole="button"
                        className="self-start py-1"
                      >
                        <AppText className="text-label-xs font-bold text-brand">
                          {showAllBanks
                            ? 'Show fewer banks'
                            : `Show all ${filteredBanks.length} banks`}
                        </AppText>
                      </AppPressable>
                    ) : null}
                  </AppView>
                ) : null}

                {effectiveKind === 'WALLET' ? (
                  <AppView className="gap-2">
                    <AppText className="text-label-xs font-semibold text-muted">
                      Select wallet
                    </AppText>
                    <AppView row className="flex-wrap gap-2">
                      {walletOptions.map((w) => (
                        <ChoiceChip
                          key={w.code}
                          size="sm"
                          label={w.label}
                          selected={effectiveWalletCode === w.code}
                          onPress={() => setSelectedWalletCode(w.code)}
                        />
                      ))}
                    </AppView>
                  </AppView>
                ) : null}
              </>
            )}
          </AppView>

          {statusError ? (
            <AppView row className="items-start gap-2 rounded-2xl bg-danger-soft px-3.5 py-2.5">
              <Icon name="exclamationmark.circle.fill" size={16} tone="danger" />
              <AppText className="flex-1 text-label-xs font-medium text-danger">
                {statusError}
              </AppText>
            </AppView>
          ) : null}

          <AppView className="gap-2.5 pt-1">
            <Button
              variant="primary"
              size="lg"
              label={
                starting
                  ? 'Starting payment…'
                  : canPay
                    ? `Pay ${formatRupees(parsedAmount)}`
                    : t('wallet.payDuesOnline')
              }
              disabled={!canPay}
              loading={starting}
              onPress={() => void handleStartPayment()}
            />
            <Button
              variant="outline"
              label={t('common.cancel')}
              disabled={starting}
              onPress={onClose}
            />
          </AppView>
        </AppScrollView>
      )}
    </AppSheetModal>
  );
}
