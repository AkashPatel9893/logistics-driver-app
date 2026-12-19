import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { AppPressable, AppText, AppView, Button, Icon } from '@/components/ui';
import { useCollectCash } from '@/hooks/use-jobs';
import { getErrorMessage, toApiError } from '@/lib/api/api-error';
import { jobsApi } from '@/lib/api/jobs';
import type { DriverJob } from '@/lib/api/models';
import { Alert } from '@/lib/app-alert';
import { formatRupees } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { useTranslation } from '@/lib/i18n';
import { queryKeys } from '@/lib/queries/keys';

import { PaymentQrPanel } from './payment-qr-panel';

export interface PaymentCollectCardProps {
  job: DriverJob;
  /** Called with the updated job once cash is recorded or UPI settlement is confirmed. */
  onCollected?: (job: DriverJob) => void;
}

/**
 * Collect the way the customer chose at booking. Cash shows the cash button and lets the driver
 * open the UPI QR if the customer prefers UPI; UPI shows the QR first with cash below it.
 * Also supports manual payment status verification if the customer paid online.
 */
export function PaymentCollectCard({ job, onCollected }: PaymentCollectCardProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const collectCash = useCollectCash();
  const { payment } = job;
  const collectAmount = payment.cashToCollect > 0 ? payment.cashToCollect : payment.amount;
  const upiFirst = payment.chosenMethod === 'UPI';
  const customerPayingInApp = payment.pendingVia === 'app';
  // If a dynamic UPI QR was already opened before an app restart, reopen it automatically.
  const [showQr, setShowQr] = useState(() => payment.pendingVia === 'upi_qr');
  const [checkingStatus, setCheckingStatus] = useState(false);

  if (payment.status === 'collected') {
    const isOnline = payment.collectedVia === 'online' || payment.collectedVia === 'upi';
    const isWalletOnly = payment.paymentSplitMode === 'wallet';
    const paidAmount = isWalletOnly
      ? payment.totalFare
      : collectAmount > 0
        ? collectAmount
        : job.fare;
    const methodText = isWalletOnly
      ? 'RYNO Wallet'
      : isOnline
        ? payment.methodLabel && payment.methodLabel.toUpperCase() !== 'NONE'
          ? payment.methodLabel
          : 'UPI'
        : 'cash';
    return (
      <AppView row className="items-center gap-2 rounded-2xl bg-success-soft p-3.5">
        <Icon name="checkmark.circle.fill" size={18} tone="success" />
        <AppText className="text-label-sm font-bold text-success">
          {formatRupees(paidAmount)} received via {methodText}
        </AppText>
      </AppView>
    );
  }

  /** Settles cleanly when backend responds `409 ALREADY_PAID` (customer already paid online or via wallet, §15.2). */
  const settleAlreadyPaid = async () => {
    setCheckingStatus(true);
    try {
      const fresh = await jobsApi.getJob(job.id);
      queryClient.setQueryData(queryKeys.job(job.id), fresh);
      queryClient.setQueryData(queryKeys.activeJob, null);
      haptics.success();
      onCollected?.({
        ...fresh,
        status: 'delivered',
        payment: { ...fresh.payment, status: 'collected' },
      });
    } catch {
      queryClient.setQueryData(queryKeys.activeJob, null);
      haptics.success();
      onCollected?.({
        ...job,
        status: 'delivered',
        payment: { ...job.payment, status: 'collected', collectedVia: 'online' },
      });
    } finally {
      setCheckingStatus(false);
    }
  };

  const handleCheckStatus = async () => {
    if (checkingStatus) return;
    setCheckingStatus(true);
    try {
      const fresh = await jobsApi.getJob(job.id);
      queryClient.setQueryData(queryKeys.job(job.id), fresh);
      if (fresh.status === 'delivered' || fresh.payment.status === 'collected') {
        queryClient.setQueryData(queryKeys.activeJob, null);
        haptics.success();
        onCollected?.(fresh);
        return;
      }
      Alert.alert(
        'Payment still pending',
        'No online payment has been confirmed yet. Collect cash (or to your own UPI) or show the RYNO UPI QR.',
      );
    } catch (error) {
      Alert.alert('Could not check status', getErrorMessage(error));
    } finally {
      setCheckingStatus(false);
    }
  };

  const confirmCash = () =>
    Alert.alert(
      t('trip.cashConfirmTitle', { amount: formatRupees(collectAmount) }),
      t('trip.cashConfirmBody'),
      [
        { text: 'Not yet', style: 'cancel' },
        {
          text: 'Yes, received',
          onPress: () =>
            collectCash.mutate(job, {
              onSuccess: onCollected,
              onError: (error) => {
                const apiErr = toApiError(error);
                if (apiErr.status === 409 && apiErr.code === 'ALREADY_PAID') {
                  void settleAlreadyPaid();
                  return;
                }
                if (apiErr.status === 503 && apiErr.code === 'PAYMENT_PROVIDER_UNAVAILABLE') {
                  Alert.alert(
                    'Payment service busy',
                    apiErr.message ||
                      'We could not verify the open QR with the payment provider right now. Try again or check payment status.',
                    [
                      { text: t('common.ok'), style: 'cancel' },
                      {
                        text: t('trip.checkPaymentStatus'),
                        onPress: () => void handleCheckStatus(),
                      },
                    ],
                  );
                  return;
                }
                Alert.alert('Could not record payment', getErrorMessage(error));
              },
            }),
        },
      ],
    );

  const inAppPaymentBanner = customerPayingInApp ? (
    <AppView
      row
      className="items-start gap-2.5 rounded-2xl border border-brand-border bg-brand-soft px-3.5 py-3"
    >
      <Icon name="info.circle" size={17} tone="brand" />
      <AppText className="flex-1 text-label-xs font-semibold text-brand-strong">
        {t('trip.customerPayingInApp')}
      </AppText>
    </AppView>
  ) : null;

  const cashButton = (
    <Button
      variant={upiFirst ? 'outline' : 'primary'}
      shape="pill"
      label={
        collectCash.isPending
          ? 'Saving…'
          : `${t('trip.markCashCollected')} · ${formatRupees(collectAmount)}`
      }
      leftIcon={
        <Icon name="banknote" size={18} tone={upiFirst ? 'foreground' : 'brand-foreground'} />
      }
      onPress={confirmCash}
      loading={collectCash.isPending}
      size="lg"
    />
  );

  if (!upiFirst) {
    return (
      <AppView className="gap-3">
        {inAppPaymentBanner}
        {cashButton}
        {showQr ? (
          <PaymentQrPanel job={job} onSettled={onCollected} />
        ) : (
          <AppView className="items-center gap-2">
            <AppPressable
              onPress={() => setShowQr(true)}
              accessibilityRole="button"
              hitSlop={8}
              className="py-1"
            >
              <AppText className="text-paragraph-sm font-medium text-muted">
                Customer wants to pay via RYNO UPI?{' '}
                <AppText className="font-bold text-brand">{t('trip.showQr')}</AppText>
              </AppText>
            </AppPressable>
            <Button
              variant="outline"
              size="sm"
              shape="pill"
              label={t('trip.checkPaymentStatus')}
              leftIcon={<Icon name="arrow.clockwise" size={14} tone="foreground" />}
              onPress={handleCheckStatus}
              loading={checkingStatus}
            />
          </AppView>
        )}
      </AppView>
    );
  }

  return (
    <AppView className="gap-3">
      {inAppPaymentBanner}
      <PaymentQrPanel job={job} onSettled={onCollected} />
      <AppView row className="items-center gap-3 px-2">
        <AppView className="h-hairline flex-1 bg-divider" />
        <AppText className="text-label-xs font-semibold text-muted">
          Collecting cash or your own UPI instead?
        </AppText>
        <AppView className="h-hairline flex-1 bg-divider" />
      </AppView>
      {cashButton}
    </AppView>
  );
}
