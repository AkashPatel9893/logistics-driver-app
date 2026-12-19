import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import QRCode from 'react-native-qrcode-svg';

import { AppSpinner, AppText, AppView, Button, Icon } from '@/components/ui';
import { useCountdown } from '@/hooks/use-countdown';
import { usePaymentQr } from '@/hooks/use-jobs';
import { getErrorMessage, toApiError } from '@/lib/api/api-error';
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
  const qrKey = qr ? `${job.id}:${qr.reference}:${qr.expiresAt}` : null;

  const [checking, setChecking] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [armedQrKey, setArmedQrKey] = useState<string | null>(null);
  const [checkedExpiredKey, setCheckedExpiredKey] = useState<string | null>(null);
  const handledAlreadyPaidRef = useRef(false);
  const onSettledRef = useRef(onSettled);

  useEffect(() => {
    onSettledRef.current = onSettled;
  }, [onSettled]);

  // Arm once a QR is observed live (`expired === false`) so flipping `false -> true` triggers an
  // automatic payment status check before settling on "QR expired".
  if (qrKey && !expired && armedQrKey !== qrKey) {
    setArmedQrKey(qrKey);
  }

  const awaitingExpiryCheck = Boolean(
    qrKey && expired && armedQrKey === qrKey && checkedExpiredKey !== qrKey,
  );

  useEffect(() => {
    if (!awaitingExpiryCheck || !qrKey || handledAlreadyPaidRef.current) return;
    let active = true;
    const controller = new AbortController();
    void (async () => {
      try {
        const fresh = await jobsApi.getJob(job.id, controller.signal);
        if (!active) return;
        queryClient.setQueryData(queryKeys.job(job.id), fresh);
        if (fresh.status === 'delivered' || fresh.payment.status === 'collected') {
          handledAlreadyPaidRef.current = true;
          queryClient.setQueryData(queryKeys.activeJob, null);
          haptics.success();
          onSettledRef.current?.(fresh);
          return;
        }
        void queryClient.invalidateQueries({ queryKey: queryKeys.activeJob });
        setCheckedExpiredKey(qrKey);
      } catch {
        if (!active) return;
        setCheckedExpiredKey(qrKey);
      }
    })();
    return () => {
      active = false;
      controller.abort();
    };
  }, [awaitingExpiryCheck, qrKey, job.id, queryClient]);

  const qrApiError = qrQuery.isError ? toApiError(qrQuery.error) : null;
  const isAlreadyPaidError = qrApiError?.status === 409 && qrApiError.code === 'ALREADY_PAID';
  const isProviderUnavailable =
    qrApiError?.status === 503 && qrApiError.code === 'PAYMENT_PROVIDER_UNAVAILABLE';

  // PR #34 §15.2 / §16.2: when the customer already paid online/wallet while opening the QR,
  // refetch the job and complete cleanly instead of showing a scary error.
  useEffect(() => {
    if (!isAlreadyPaidError || handledAlreadyPaidRef.current) return;
    handledAlreadyPaidRef.current = true;
    void (async () => {
      try {
        const fresh = await jobsApi.getJob(job.id);
        queryClient.setQueryData(queryKeys.job(job.id), fresh);
        queryClient.setQueryData(queryKeys.activeJob, null);
        haptics.success();
        onSettled?.({
          ...fresh,
          status: 'delivered',
          payment: { ...fresh.payment, status: 'collected' },
        });
      } catch {
        queryClient.setQueryData(queryKeys.activeJob, null);
        haptics.success();
        onSettled?.({
          ...job,
          status: 'delivered',
          payment: { ...job.payment, status: 'collected', collectedVia: 'online' },
        });
      }
    })();
  }, [isAlreadyPaidError, job, onSettled, queryClient]);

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
        ) : isAlreadyPaidError ? (
          <AppView className="items-center gap-2 px-3">
            <AppSpinner size="large" />
            <AppText className="text-center text-paragraph-xs font-medium text-muted">
              Payment confirmed, completing trip…
            </AppText>
          </AppView>
        ) : isProviderUnavailable ? (
          <AppText className="px-2 text-center text-paragraph-sm text-muted">
            {qrApiError?.message ||
              'Payment service is temporarily unavailable. Retry or check payment status below.'}
          </AppText>
        ) : qrQuery.isError ? (
          <AppText className="text-center text-paragraph-sm text-muted">
            {getErrorMessage(qrQuery.error)}
          </AppText>
        ) : awaitingExpiryCheck ? (
          <AppView className="items-center gap-2 px-3">
            <AppSpinner size="large" />
            <AppText className="text-center text-paragraph-xs font-medium text-muted">
              Checking payment status…
            </AppText>
          </AppView>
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

      {(qrQuery.isError && !isAlreadyPaidError) || (expired && !awaitingExpiryCheck) ? (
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
