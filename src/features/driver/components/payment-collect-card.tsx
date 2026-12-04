import { useState } from 'react';

import { Alert } from '@/lib/app-alert';

import { AppPressable, AppText, AppView, Button, Icon } from '@/components/ui';
import { useCollectCash } from '@/hooks/use-jobs';
import { getErrorMessage } from '@/lib/api/api-error';
import type { DriverJob } from '@/lib/api/models';
import { formatRupees } from '@/lib/format';

import { PaymentQrPanel } from './payment-qr-panel';

export interface PaymentCollectCardProps {
  job: DriverJob;
  /** Called with the updated job once cash is recorded. */
  onCollected?: (job: DriverJob) => void;
}

/**
 * Collect the way the customer chose at booking. Cash shows only the cash button (no QR); the QR
 * opens only if the customer asks to pay by UPI after all. UPI shows the QR, with cash below it.
 * Shown after the stop's code is verified.
 */
export function PaymentCollectCard({ job, onCollected }: PaymentCollectCardProps) {
  const collectCash = useCollectCash();
  const { payment } = job;
  const upiFirst = payment.chosenMethod === 'UPI';
  const [showQr, setShowQr] = useState(false);
  if (payment.status === 'collected') {
    return (
      <AppView row className="items-center gap-2 rounded-2xl bg-emerald-500/10 p-3.5">
        <Icon name="checkmark.circle.fill" size={18} color="#10b981" />
        <AppText className="text-[13px] font-bold text-emerald-700 dark:text-emerald-400">
          {formatRupees(payment.amount)} received via{' '}
          {payment.collectedVia === 'upi' ? 'UPI' : 'cash'}
        </AppText>
      </AppView>
    );
  }

  const confirmCash = () =>
    Alert.alert(
      `Received ${formatRupees(payment.amount)} in cash?`,
      'Only confirm once you have the full amount in hand.',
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
      variant={upiFirst ? 'outline' : 'brand'}
      label={collectCash.isPending ? 'Saving…' : `Cash received · ${formatRupees(payment.amount)}`}
      leftIcon={<Icon name="banknote" size={18} color={upiFirst ? undefined : '#ffffff'} />}
      onPress={confirmCash}
      disabled={collectCash.isPending}
      size="lg"
      className="rounded-full"
      textClassName="font-extrabold text-[16px]"
    />
  );

  if (!upiFirst) {
    return (
      <AppView className="gap-3">
        {cashButton}
        {showQr ? (
          <PaymentQrPanel job={job} />
        ) : (
          <AppPressable
            onPress={() => setShowQr(true)}
            accessibilityRole="button"
            hitSlop={8}
            className="self-center py-1"
          >
            <AppText className="text-[13px] font-semibold text-muted">
              Customer wants to pay by UPI?{' '}
              <AppText className="font-bold text-brand">Show QR</AppText>
            </AppText>
          </AppPressable>
        )}
      </AppView>
    );
  }

  return (
    <AppView className="gap-3">
      <PaymentQrPanel job={job} />
      <AppView row className="items-center gap-3 px-2">
        <AppView className="h-px flex-1 bg-border" />
        <AppText className="text-[12px] font-semibold text-muted">Paying cash instead?</AppText>
        <AppView className="h-px flex-1 bg-border" />
      </AppView>
      {cashButton}
    </AppView>
  );
}
