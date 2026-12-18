import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { AppPressable, AppText, AppView, Button, Icon } from '@/components/ui';
import { useCollectCash } from '@/hooks/use-jobs';
import { getErrorMessage } from '@/lib/api/api-error';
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
  const upiFirst = payment.chosenMethod === 'UPI';
  // If a dynamic UPI QR was already opened before an app restart, reopen it automatically.
  const [showQr, setShowQr] = useState(() => payment.pendingVia === 'upi_qr');
  const [checkingStatus, setCheckingStatus] = useState(false);

  if (payment.status === 'collected') {
    const isOnline = payment.collectedVia === 'online' || payment.collectedVia === 'upi';
    const paidAmount = payment.amount > 0 ? payment.amount : job.fare;
    const methodText = isOnline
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
      t('trip.cashConfirmTitle', { amount: formatRupees(payment.amount) }),
      t('trip.cashConfirmBody'),
      [
        { text: 'Not yet', style: 'cancel' },
        {
          text: 'Yes, received',
          onPress: () =>
            collectCash.mutate(job, {
              onSuccess: onCollected,
              onError: (error) => Alert.alert('Could not record payment', getErrorMessage(error)),
            }),
        },
      ],
    );

  const cashButton = (
    <Button
      variant={upiFirst ? 'outline' : 'primary'}
      shape="pill"
      label={
        collectCash.isPending
          ? 'Saving…'
          : `${t('trip.markCashCollected')} · ${formatRupees(payment.amount)}`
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
