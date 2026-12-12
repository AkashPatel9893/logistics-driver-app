import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import QRCode from 'react-native-qrcode-svg';

import { AppSpinner, AppText, AppView, Button, Icon } from '@/components/ui';
import { useCountdown } from '@/hooks/use-countdown';
import { usePaymentQr } from '@/hooks/use-jobs';
import { getErrorMessage } from '@/lib/api/api-error';
import { jobsApi } from '@/lib/api/jobs';
import type { DriverJob } from '@/lib/api/models';
import { haptics } from '@/lib/haptics';
import { useTranslation } from '@/lib/i18n';
import { queryKeys } from '@/lib/queries/keys';
import { BRAND_COLORS } from '@/theme/colors';

export interface PaymentQrPanelProps {
  job: DriverJob;
  /** Called immediately when manual status check confirms the customer's UPI payment settled. */
  onSettled?: (job: DriverJob) => void;
}

/**
 * Dynamic UPI QR for the amount to collect at drop-off.
 * Settlement arrives via `WS /ws/trips/{tripId}`, 4-second polling on `GET /partner/jobs/{orderId}`,
 * and the explicit "Check payment status" button below so the driver is never trapped on this screen.
 */
export function PaymentQrPanel({ job, onSettled }: PaymentQrPanelProps) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const qrQuery = usePaymentQr(job.id);
  const qr = qrQuery.data;
  const secondsLeft = useCountdown(qr?.expiresAt);
  const expired = qr != null && secondsLeft <= 0;

  const [checking, setChecking] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);

  const handleCheckStatus = async () => {
    if (checking) return;
    setChecking(true);
    setStatusNote(null);
    try {
      const fresh = await jobsApi.getJob(job.id);
      queryClient.setQueryData(queryKeys.job(job.id), fresh);
      const isPaid = fresh.status === 'delivered' || fresh.payment.status === 'collected';
      if (isPaid) {
        queryClient.setQueryData(queryKeys.activeJob, null);
        haptics.success();
        onSettled?.(fresh);
        return;
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.activeJob });
      haptics.selection();
      setStatusNote(
        'Payment not confirmed yet. Ask the customer to complete UPI payment and check again.',
      );
    } catch (error) {
      setStatusNote(getErrorMessage(error));
    } finally {
      setChecking(false);
    }
  };

  return (
    <AppView className="items-center rounded-3xl border border-divider bg-surface px-5 pb-5 pt-4 shadow-card-subtle">
      <AppView row className="w-full items-center gap-2">
        <Icon name="qrcode" size={16} tone="icon-subtle" />
        <AppText className="flex-1 text-label-sm font-semibold text-muted">
          Customer scans with any UPI app
        </AppText>
      </AppView>

      <AppView
        style={{ backgroundColor: BRAND_COLORS.qrBackground }}
        className="mt-3 size-[232px] items-center justify-center overflow-hidden rounded-2xl border border-divider p-3"
      >
        {qr && !expired ? (
          <QRCode
            value={qr.upiUri}
            size={204}
            backgroundColor={BRAND_COLORS.qrBackground}
            color={BRAND_COLORS.qrForeground}
          />
        ) : qrQuery.isError ? (
          <AppText className="text-center text-paragraph-sm text-muted">
            {getErrorMessage(qrQuery.error)}
          </AppText>
        ) : expired ? (
          <AppText className="text-center text-paragraph-sm text-muted">QR expired</AppText>
        ) : (
          <AppSpinner size="large" />
        )}
      </AppView>

      {qr ? (
        <AppText numberOfLines={1} className="mt-3 text-label-sm font-bold text-foreground">
          {qr.payeeName}
        </AppText>
      ) : null}
      {qr ? (
        <AppText numberOfLines={1} className="text-label-xs text-muted">
          Ref {qr.reference}
        </AppText>
      ) : null}

      {qrQuery.isError || expired ? (
        <Button
          variant="outline"
          shape="pill"
          label="Make a new QR"
          onPress={() => void qrQuery.refetch()}
          loading={qrQuery.isFetching}
          className="mt-3 w-full"
        />
      ) : qr ? (
        <AppView row className="mt-3 items-center gap-2">
          <AppSpinner />
          <AppText
            style={{ fontVariant: ['tabular-nums'] }}
            className="text-label-xs font-medium text-muted"
          >
            {t('trip.waitingForPayment')} · {Math.floor(secondsLeft / 60)}:
            {String(secondsLeft % 60).padStart(2, '0')}
          </AppText>
        </AppView>
      ) : null}

      <Button
        variant="outline"
        size="md"
        shape="pill"
        label={t('trip.checkPaymentStatus')}
        leftIcon={<Icon name="arrow.clockwise" size={15} tone="foreground" />}
        onPress={handleCheckStatus}
        loading={checking}
        className="mt-3 w-full"
      />

      {statusNote ? (
        <AppText className="mt-2 text-center text-paragraph-xs font-medium text-muted">
          {statusNote}
        </AppText>
      ) : null}
    </AppView>
  );
}
