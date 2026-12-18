import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as WebBrowser from 'expo-web-browser';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';

import {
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
import { getErrorMessage } from '@/lib/api/api-error';
import type { WalletSource } from '@/lib/api/models';
import {
  makePaymentIdempotencyKey,
  PAYMENT_RETURN_URL,
  VPA_PATTERN,
  walletTopupApi,
  type CheckoutOption,
  type NextAction,
  type TopupPaymentRecord,
  type WalletTopupMethod,
  type WalletTopupMethodKind,
} from '@/lib/api/wallet-topup';
import { Alert } from '@/lib/app-alert';
import { formatRupees } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { useTranslation } from '@/lib/i18n';
import { queryKeys } from '@/lib/queries/keys';

const STATUS_POLL_INTERVAL_MS = 3_000;

export interface PayDuesSheetProps {
  visible: boolean;
  source: WalletSource;
  /** Current negative wallet balance (e.g. -350). */
  balance: number;
  onPaid: (amount: number) => void;
  onClose: () => void;
}

function sanitizeWholeRupees(text: string): string {
  return text.replace(/[^0-9]/g, '');
}

function sortPopularFirst(items: CheckoutOption[]): CheckoutOption[] {
  return [...items].sort((a, b) => Number(b.popular) - Number(a.popular));
}

export function PayDuesSheet({ visible, source, balance, onPaid, onClose }: PayDuesSheetProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const owedExact = Math.max(0, Math.abs(balance));
  // Backend requires whole rupees <= amount_due (and allows clearing a small exact debt < ₹10).
  const maxPayable = Math.floor(owedExact);
  const fullText = String(maxPayable);
  const halfAmount = Math.floor(maxPayable / 2);
  const showHalfChip = maxPayable >= 200 && halfAmount >= 10;

  const [amountText, setAmountText] = useState(fullText);
  const [selectedKind, setSelectedKind] = useState<WalletTopupMethodKind | null>(null);
  const [vpa, setVpa] = useState('');
  const [selectedBankCode, setSelectedBankCode] = useState<string | null>(null);
  const [selectedWalletCode, setSelectedWalletCode] = useState<string | null>(null);

  const [starting, setStarting] = useState(false);
  const [activePayment, setActivePayment] = useState<TopupPaymentRecord | null>(null);
  const [pendingAction, setPendingAction] = useState<NextAction | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const settledRef = useRef(false);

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
  const effectiveBankCode = selectedBankCode ?? netbankingOptions[0]?.code ?? null;
  const effectiveWalletCode = selectedWalletCode ?? walletOptions[0]?.code ?? null;

  const invalidateWalletQueries = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: queryKeys.wallet });
    queryClient.invalidateQueries({ queryKey: queryKeys.fleet.wallet });
    queryClient.invalidateQueries({ queryKey: queryKeys.fleet.stats });
    queryClient.invalidateQueries({ queryKey: queryKeys.profile });
    queryClient.invalidateQueries({ queryKey: ['driver', 'earnings'] });
  }, [queryClient]);

  const handleSettled = useCallback(
    (record: TopupPaymentRecord) => {
      if (settledRef.current) return;
      settledRef.current = true;
      haptics.success();
      invalidateWalletQueries();
      onPaid(record.amount);
    },
    [invalidateWalletQueries, onPaid],
  );

  const checkPaymentStatus = useCallback(
    async (paymentId: string, { syncFirst = true, manual = false } = {}) => {
      if (settledRef.current) return;
      if (manual) setCheckingStatus(true);
      try {
        const record = syncFirst
          ? await walletTopupApi.syncPayment(paymentId)
          : await walletTopupApi.getPayment(paymentId);
        setActivePayment(record);
        if (record.state === 'paid') {
          handleSettled(record);
          return;
        }
        if (record.state === 'failed') {
          setStatusError(
            record.failureCode
              ? `Payment failed (${record.failureCode}). Please try again.`
              : 'Payment did not complete. Please try again.',
          );
          setActivePayment(null);
          setPendingAction(null);
          return;
        }
        if (manual) {
          Alert.alert(
            'Payment still pending',
            'We have not received confirmation from the bank yet. Complete the payment in your app and check again.',
          );
        }
      } catch (error) {
        if (manual) {
          Alert.alert('Could not check status', getErrorMessage(error));
        }
      } finally {
        if (manual) setCheckingStatus(false);
      }
    },
    [handleSettled],
  );

  // Poll GET /payments/{id} while a payment attempt is open.
  useEffect(() => {
    if (!visible || !activePayment || activePayment.state !== 'open') return;
    const paymentId = activePayment.id;
    const timer = setInterval(() => {
      void checkPaymentStatus(paymentId, { syncFirst: false, manual: false });
    }, STATUS_POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [visible, activePayment, checkPaymentStatus]);

  // Sync immediately when returning from a UPI app.
  useEffect(() => {
    if (!visible || !activePayment || activePayment.state !== 'open') return;
    const paymentId = activePayment.id;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void checkPaymentStatus(paymentId, { syncFirst: true, manual: false });
      }
    });
    return () => sub.remove();
  }, [visible, activePayment, checkPaymentStatus]);

  const parsedAmount = Number(amountText);
  const isWholeRupee = Number.isInteger(parsedAmount) && parsedAmount >= 1;

  let amountError: string | undefined;
  if (amountText.trim().length > 0) {
    if (!isWholeRupee) {
      amountError = 'Enter a whole rupee amount.';
    } else if (parsedAmount > maxPayable) {
      amountError = `Maximum payable amount is ${formatRupees(maxPayable)}.`;
    } else if (maxPayable >= 10 && parsedAmount < 10) {
      amountError = 'Minimum online payment is ₹10.';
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
    settledRef.current = false;

    try {
      const payment = await walletTopupApi.createTopup(
        source,
        parsedAmount,
        selectedMethod,
        makePaymentIdempotencyKey('dues-topup'),
      );
      if (payment.state === 'paid') {
        handleSettled(payment);
        return;
      }

      const nextAction = await walletTopupApi.startCheckout(
        payment.id,
        selectedMethod,
        makePaymentIdempotencyKey('dues-start'),
      );
      setActivePayment(payment);
      setPendingAction(nextAction);
      setStarting(false);

      if (nextAction.type === 'upi_intent') {
        try {
          await Linking.openURL(nextAction.upiUri);
        } catch {
          setStatusError(
            'Could not open a UPI app on this device. Try paying with your UPI ID or Card instead.',
          );
        }
      } else if (nextAction.type === 'redirect') {
        await WebBrowser.openAuthSessionAsync(nextAction.url, PAYMENT_RETURN_URL);
        await checkPaymentStatus(payment.id, { syncFirst: true, manual: false });
      }
    } catch (error) {
      setStarting(false);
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

  const isPendingStep = activePayment !== null && activePayment.state === 'open';

  return (
    <AppSheetModal
      visible={visible}
      onClose={() => {
        if (!starting) onClose();
      }}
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
            <AppText className="text-center text-paragraph-sm text-muted">
              {pendingAction?.type === 'upi_collect'
                ? 'Approve the collect request in your UPI app. Your wallet will update as soon as it is confirmed.'
                : pendingAction?.type === 'upi_intent'
                  ? 'Complete the payment in your UPI app, then return here to confirm.'
                  : 'Waiting for payment confirmation from your bank…'}
            </AppText>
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
          <Button
            variant="outline"
            label="Change payment method"
            disabled={checkingStatus}
            onPress={() => {
              setActivePayment(null);
              setPendingAction(null);
              setStatusError(null);
            }}
          />
        </AppView>
      ) : (
        <AppScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          className="max-h-[480px]"
          contentContainerClassName="gap-4 pb-1"
        >
          <AppView className="gap-2.5">
            <TextField
              variant="outlined"
              label="Amount to pay (whole rupees)"
              value={amountText}
              onChangeText={(text) => setAmountText(sanitizeWholeRupees(text))}
              keyboardType="number-pad"
              placeholder={fullText}
              error={amountError}
              hint={`Up to ${formatRupees(maxPayable)}`}
              leading={
                <AppText className="text-label-md font-extrabold text-foreground-secondary">
                  ₹
                </AppText>
              }
              inputClassName="ml-2 text-heading-xs font-bold"
            />
            <AppView row className="flex-wrap gap-2">
              <ChoiceChip
                size="sm"
                label={`Full dues (${formatRupees(maxPayable)})`}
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
                  <AppView className="gap-2">
                    <AppText className="text-label-xs font-semibold text-muted">
                      Select bank
                    </AppText>
                    <AppView row className="flex-wrap gap-2">
                      {netbankingOptions.slice(0, 12).map((bank) => (
                        <ChoiceChip
                          key={bank.code}
                          size="sm"
                          label={bank.label}
                          selected={effectiveBankCode === bank.code}
                          onPress={() => setSelectedBankCode(bank.code)}
                        />
                      ))}
                    </AppView>
                  </AppView>
                ) : null}

                {effectiveKind === 'WALLET' ? (
                  <AppView className="gap-2">
                    <AppText className="text-label-xs font-semibold text-muted">
                      Select wallet
                    </AppText>
                    <AppView row className="flex-wrap gap-2">
                      {walletOptions.slice(0, 12).map((w) => (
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
