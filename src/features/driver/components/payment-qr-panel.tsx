import QRCode from 'react-native-qrcode-svg';

import { AppSpinner, AppText, AppView, Button, Icon } from '@/components/ui';
import { useCountdown } from '@/hooks/use-countdown';
import { usePaymentQr } from '@/hooks/use-jobs';
import { getErrorMessage } from '@/lib/api/api-error';
import type { DriverJob } from '@/lib/api/models';

/**
 * The UPI QR for the amount to collect, drawn on the Collect payment screen itself (it used to be
 * a separate screen, one tap away). The gateway webhook reaches the app over the driver socket
 * (payment.received), which flips the job to collected and the screen to "Payment received".
 */
export function PaymentQrPanel({ job }: { job: DriverJob }) {
  const qrQuery = usePaymentQr(job.id);
  const qr = qrQuery.data;
  const secondsLeft = useCountdown(qr?.expiresAt);
  const expired = qr != null && secondsLeft <= 0;

  return (
    <AppView className="items-center rounded-[24px] border border-border/80 bg-card px-5 pb-5 pt-4 shadow-sm">
      <AppView row className="w-full items-center gap-2">
        <Icon name="qrcode" size={16} tone="icon-subtle" />
        <AppText className="flex-1 text-[13px] font-semibold text-muted">
          Customer scans with any UPI app
        </AppText>
      </AppView>

      <AppView className="mt-3 size-[232px] items-center justify-center overflow-hidden rounded-2xl border border-border/50 bg-white p-3">
        {qr && !expired ? (
          <QRCode value={qr.upiUri} size={204} backgroundColor="#FFFFFF" color="#111111" />
        ) : qrQuery.isError ? (
          <AppText className="text-center text-[13px] text-neutral-600">
            {getErrorMessage(qrQuery.error)}
          </AppText>
        ) : expired ? (
          <AppText className="text-center text-[13px] text-neutral-600">QR expired</AppText>
        ) : (
          <AppSpinner size="large" />
        )}
      </AppView>

      {qr ? (
        <AppText numberOfLines={1} className="mt-3 text-[13px] font-bold text-foreground">
          {qr.payeeName}
        </AppText>
      ) : null}
      {qr ? (
        <AppText numberOfLines={1} className="text-[12px] text-muted">
          Ref {qr.reference}
        </AppText>
      ) : null}

      {qrQuery.isError || expired ? (
        <Button
          variant="outline"
          label="Make a new QR"
          onPress={() => void qrQuery.refetch()}
          loading={qrQuery.isFetching}
          className="mt-3 rounded-full"
        />
      ) : qr ? (
        <AppView row className="mt-3 items-center gap-2">
          <AppSpinner />
          <AppText className="text-[12px] font-medium text-muted">
            Waiting for payment · valid for {Math.floor(secondsLeft / 60)}:
            {String(secondsLeft % 60).padStart(2, '0')}
          </AppText>
        </AppView>
      ) : null}
    </AppView>
  );
}
