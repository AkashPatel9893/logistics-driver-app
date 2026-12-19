import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';
import { KeyboardController } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppKeyboardAvoidingView,
  AppPressable,
  AppScrollView,
  AppSpinner,
  AppText,
  AppView,
  Avatar,
  Button,
  EmptyState,
  FocusAwareStatusBar,
  Icon,
  OtpInput,
  ScreenHeader,
} from '@/components/ui';
import { OptionSheet } from '@/components/ui/option-sheet';
import { useTripStatusSocket } from '@/hooks/use-driver-realtime';
import {
  useActiveJob,
  useClearFinishedJob,
  useFailStop,
  useJob,
  useResendDeliveryCode,
  useVerifyDrop,
  useVerifyPickup,
} from '@/hooks/use-jobs';
import { getErrorMessage, toApiError } from '@/lib/api/api-error';
import { getPersistedTripId } from '@/lib/api/jobs';
import type { DriverJob } from '@/lib/api/models';
import { Alert } from '@/lib/app-alert';
import { formatRupees } from '@/lib/format';
import { goBack } from '@/lib/go-back';
import { useTranslation } from '@/lib/i18n';
import { queryKeys } from '@/lib/queries/keys';
import { useLocationStore } from '@/stores/location-store';

import { PaymentCollectCard } from '../components/payment-collect-card';
import { PhotoUploadBox } from '../components/photo-upload-box';
import { WaitingBar } from '../components/waiting-bar';
import { hasPaidWaiting } from '../job-stage';
import { formatWalletSplitLine } from '../payment-split';
import { usePhotoUpload } from '../hooks/use-photo-upload';

type Stop = 'pickup' | 'drop';

const PAYMENT_STATUS_POLL_MS = 4_000;

const DELIVERY_FAILED_REASONS = [
  'Receiver not reachable',
  'Receiver refused the parcel',
  'Wrong or incomplete address',
  'Receiver not available at the address',
];

/**
 * Whether a parcel / proof-of-delivery photo must be uploaded before the code is
 * accepted. Off until the backend has a photo upload endpoint — with it on today,
 * no pickup or delivery could be completed. Turn on as soon as uploads work.
 */
const PROOF_PHOTO_REQUIRED = false;

const COPY: Record<
  Stop,
  { title: string; who: 'sender' | 'receiver'; photoTitle: string; photoHint: string; cta: string }
> = {
  pickup: {
    title: 'Verify pickup',
    who: 'sender',
    photoTitle: 'Photo of the parcel',
    photoHint: 'Photograph the parcel as you receive it — it protects you in disputes.',
    cta: 'Confirm pickup',
  },
  drop: {
    title: 'Verify delivery',
    who: 'receiver',
    photoTitle: 'Proof of delivery',
    photoHint: 'Photograph the parcel handed over at the drop location.',
    cta: 'Confirm delivery',
  },
};

/** Whether the driver is expected to collect cash/UPI at the given stop (hint before verify-code). */
function isPaymentDueAt(job: DriverJob, stop: Stop): boolean {
  const { payment } = job;
  if (payment.status !== 'pending') return false;
  if (payment.timing !== (stop === 'pickup' ? 'on-pickup' : 'on-delivery')) return false;
  // Multi-stop: the fare is collected at the final drop only — never at waypoints or middle drops.
  if (stop === 'drop') {
    const current = job.stops?.find((s) => s.stopId === job.currentStopId);
    if (current?.stopType === 'WAYPOINT') return false;
    const deliveryStops = (job.stops ?? []).filter(
      (s) => s.stopType === 'DROP' || s.stopType === 'WAYPOINT',
    );
    const finalDrop = deliveryStops.at(-1);
    if (finalDrop && job.currentStopId && finalDrop.stopId !== job.currentStopId) return false;
  }
  return payment.mode === 'cash' && (payment.cashToCollect > 0 || payment.amount > 0);
}

/** True when this is the final drop of a full-wallet order (`paymentSplitMode === 'wallet'`). */
function isFullWalletFinalDrop(job: DriverJob, stop: Stop): boolean {
  if (stop !== 'drop' || job.payment.paymentSplitMode !== 'wallet') return false;
  const current = job.stops?.find((s) => s.stopId === job.currentStopId);
  if (current?.stopType === 'WAYPOINT') return false;
  const deliveryStops = (job.stops ?? []).filter(
    (s) => s.stopType === 'DROP' || s.stopType === 'WAYPOINT',
  );
  const finalDrop = deliveryStops.at(-1);
  return !(finalDrop && job.currentStopId && finalDrop.stopId !== job.currentStopId);
}

function leaveStop(router: ReturnType<typeof useRouter>, stop: Stop, jobId: string) {
  if (stop === 'pickup') router.replace('/active-delivery');
  else router.replace({ pathname: '/trip-complete', params: { id: jobId } });
}

interface StopVerificationProps {
  job: DriverJob;
  stop: Stop;
  /** Code accepted and a payment is still due — hand over to the payment step. */
  onPaymentDue: (job: DriverJob) => void;
}

function StopVerification({ job, stop, onPaymentDue }: StopVerificationProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const copy = COPY[stop];
  const photo = usePhotoUpload(stop === 'pickup' ? 'pickup_photo' : 'drop_photo');
  const verifyPickup = useVerifyPickup();
  const verifyDrop = useVerifyDrop();
  const resend = useResendDeliveryCode();
  const failStop = useFailStop();
  const [failSheetOpen, setFailSheetOpen] = useState(false);
  const verify = stop === 'pickup' ? verifyPickup : verifyDrop;
  const [otp, setOtp] = useState('');
  const [otpError, setOtpError] = useState<string>();
  const [otpAttempt, setOtpAttempt] = useState(0);

  const contact = stop === 'pickup' ? job.sender : (job.drop.contact ?? job.sender);
  const waitingStop =
    stop === 'pickup'
      ? job.stops?.find((s) => s.stopType === 'PICKUP')
      : job.stops?.find((s) => s.stopId === job.currentStopId);
  const isWaypoint = stop === 'drop' && waitingStop?.stopType === 'WAYPOINT';
  const arrivedAt =
    waitingStop?.arrivedAt ?? (stop === 'pickup' ? job.arrivedAtPickupAt : job.arrivedAtDropAt);
  const paymentDue = isPaymentDueAt(job, stop);
  const fullWalletDrop = isFullWalletFinalDrop(job, stop);
  const preVerifyCollectAmount =
    job.payment.cashToCollect > 0 ? job.payment.cashToCollect : job.payment.amount;

  /** `code` comes straight from the boxes on the fourth digit, before `otp` state catches up. */
  const handleConfirm = (code: string = otp) => {
    if (verify.isPending) return;
    if (PROOF_PHOTO_REQUIRED && !photo.url) {
      Alert.alert(
        stop === 'pickup' ? 'Photo of the parcel needed' : 'Proof of delivery needed',
        'Take the photo before confirming.',
      );
      return;
    }
    if (!isWaypoint && code.length < 4) {
      setOtpError(`Enter the 4-digit code from the ${copy.who}.`);
      return;
    }
    // mutateAsync: the updated job no longer matches this screen, which unmounts it.
    verify
      .mutateAsync({
        id: job.id,
        otp: isWaypoint ? '' : code,
        photoUrl: photo.url ?? undefined,
        photoUploadId: photo.uploadId ?? undefined,
      })
      .then((updated) => {
        // Re-evaluate payment requirement strictly from the POST-VERIFY response (§16.2):
        // - Full wallet covered fare (`status === 'delivered'` / `cashToCollect === 0`) -> straight to `/trip-complete`.
        // - Waiting charges pushed full-wallet over hold (`status === 'awaiting_payment'` & `cashToCollect > 0`) -> open `PaymentStep`!
        const postVerifyCollect =
          updated.payment.cashToCollect > 0
            ? updated.payment.cashToCollect
            : updated.payment.amount;
        const needsPaymentAfterVerify =
          updated.status !== 'delivered' &&
          updated.payment.status !== 'collected' &&
          ((stop === 'drop' && updated.status === 'awaiting_payment' && postVerifyCollect > 0) ||
            (stop === 'pickup' &&
              updated.payment.timing === 'on-pickup' &&
              updated.payment.mode === 'cash' &&
              postVerifyCollect > 0));
        if (needsPaymentAfterVerify) {
          onPaymentDue({
            ...job,
            ...updated,
            tripId: updated.tripId ?? job.tripId,
          });
          return;
        }
        // More stops to deliver: back to the trip for the next one.
        if (stop === 'drop' && updated.status !== 'delivered') {
          router.replace('/active-delivery');
          return;
        }
        leaveStop(router, stop, updated.id);
      })
      .catch((error: unknown) => {
        const apiErr = toApiError(error);
        if (apiErr.code === 'UPLOAD_NOT_FOUND' || apiErr.code === 'INVALID_UPLOAD_KIND') {
          photo.reset();
          Alert.alert(
            'Proof photo expired',
            'Your proof photo could not be used. Retake the photo or confirm without it, then enter the code again.',
          );
          return;
        }
        const message = getErrorMessage(error);
        if (/invalid/i.test(message) && /otp|code/i.test(message)) {
          setOtp('');
          setOtpAttempt((attempt) => attempt + 1);
          setOtpError(`That code is not right. Check it with the ${copy.who} and try again.`);
        } else if (message.toLowerCase().includes('code')) setOtpError(message);
        else Alert.alert('Could not verify', message);
      });
  };

  const firstName =
    contact.name.split(' ')[0] || (stop === 'pickup' ? 'the sender' : 'the receiver');
  const showCodeHelp = () =>
    Alert.alert(
      "Customer can't find the code?",
      stop === 'pickup'
        ? 'The sender sees the pickup code on the order tracking screen in their RYNO app, under the order number.'
        : 'The sender sees the delivery code on the order tracking screen and can share it with the receiver using "Share code".',
      [
        { text: 'OK', style: 'cancel' },
        { text: 'Get help', onPress: () => router.push('/support') },
        { text: 'Call sender', onPress: () => Linking.openURL(`tel:${job.sender.phone}`) },
      ],
    );

  const reportFailedDelivery = (reason: string) => {
    setFailSheetOpen(false);
    Alert.alert(
      'Mark delivery as failed?',
      `Reason: ${reason}. This stop will be closed and you cannot undo it.`,
      [
        { text: 'Go back', style: 'cancel' },
        {
          text: 'Mark failed',
          style: 'destructive',
          onPress: () =>
            failStop
              .mutateAsync(reason)
              .then((next) => router.replace(next ? '/active-delivery' : '/home'))
              .catch((error: unknown) =>
                Alert.alert('Could not update trip', getErrorMessage(error)),
              ),
        },
      ],
    );
  };

  const handleResend = () =>
    Alert.alert('Send the code again?', `${contact.name} gets the delivery code by SMS.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Send code', onPress: sendCodeAgain },
    ]);

  const sendCodeAgain = () => {
    resend.mutate(job.id, {
      onSuccess: (remaining) =>
        Alert.alert(
          'Code queued',
          `The code has been queued for SMS to the receiver. ${remaining} resends remaining in this window.`,
        ),
      onError: (error) => Alert.alert('Could not resend code', getErrorMessage(error)),
    });
  };

  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />

      <ScreenHeader
        title={isWaypoint ? 'Complete waypoint' : copy.title}
        subtitle={`Order #${job.number}`}
        onBack={() => goBack(router)}
        variant="transparent"
      />

      <AppKeyboardAvoidingView>
        <AppScrollView
          contentContainerClassName="gap-4 px-5 pb-6 pt-1"
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          {/* Who the driver is meeting, with the call one tap away. */}
          <AppView
            row
            className="items-center gap-3 rounded-2xl border border-divider bg-surface p-3.5 shadow-card-subtle"
          >
            <Avatar name={contact.name} size="md" />
            <AppView className="min-w-0 flex-1">
              <AppText numberOfLines={1} className="text-label-md font-bold text-foreground">
                {contact.name}
              </AppText>
              <AppText numberOfLines={1} className="text-label-xs text-muted">
                {stop === 'pickup' ? 'Sender' : 'Receiver'} ·{' '}
                {stop === 'pickup' ? job.pickup.label : job.drop.label}
              </AppText>
            </AppView>
            <AppPressable
              onPress={() => Linking.openURL(`tel:${contact.phone}`)}
              accessibilityLabel={`Call ${contact.name}`}
              pressScale={0.94}
              className="size-11 items-center justify-center rounded-full bg-brand"
            >
              <Icon name="phone.fill" size={18} tone="brand-foreground" />
            </AppPressable>
          </AppView>

          {arrivedAt ? (
            <WaitingBar
              arrivedAt={arrivedAt}
              freeWaitingUntil={waitingStop?.freeWaitingUntil}
              freeWaitingMinutesTotal={waitingStop?.freeWaitingMinutesTotal}
              freeWaitingMinutesUsed={waitingStop?.freeWaitingMinutesUsed}
              ratePerMinute={waitingStop?.waitingRatePerMinute}
              stopType={stop}
            />
          ) : null}

          {isWaypoint ? (
            <AppView className="items-center gap-2.5 rounded-3xl border border-divider bg-surface px-5 py-5 shadow-card-subtle">
              <AppView className="size-12 items-center justify-center rounded-full bg-brand-soft">
                <Icon name="checkmark.circle.fill" size={24} tone="brand" />
              </AppView>
              <AppText className="text-center text-label-lg font-bold text-foreground">
                Intermediate stop handover
              </AppText>
              <AppText className="text-center text-paragraph-sm text-muted">
                No OTP or payment is collected at this waypoint. Confirm once loading or unloading
                at this stop is finished.
              </AppText>
              <AppPressable
                onPress={() => setFailSheetOpen(true)}
                disabled={failStop.isPending}
                className="min-h-11 justify-center px-2"
              >
                <AppText className="text-label-sm font-semibold text-danger">
                  {failStop.isPending ? 'Updating…' : "Can't complete this stop?"}
                </AppText>
              </AppPressable>
            </AppView>
          ) : (
            <AppView className="items-center gap-3 rounded-3xl border border-divider bg-surface px-4 py-5 shadow-card-subtle">
              <AppText className="text-center text-label-lg font-bold text-foreground">
                Enter {stop === 'pickup' ? 'pickup' : 'delivery'} code
              </AppText>
              <AppText className="text-center text-paragraph-sm text-muted">
                {stop === 'pickup'
                  ? `Ask ${firstName} for the 4-digit code in their RYNO app.`
                  : `Ask ${firstName} for the 4-digit delivery code. The sender shares it in their RYNO app or by message.`}
              </AppText>
              {otpError ? (
                <AppText className="text-center text-paragraph-sm font-medium text-danger">
                  {otpError}
                </AppText>
              ) : null}
              <OtpInput
                key={otpAttempt}
                length={4}
                value={otp}
                onChange={(value) => {
                  setOtp(value);
                  setOtpError(undefined);
                }}
                onComplete={(code) => {
                  KeyboardController.dismiss();
                  handleConfirm(code);
                }}
              />
              <AppPressable onPress={showCodeHelp} hitSlop={8} className="py-1">
                <AppText className="text-label-sm font-semibold text-brand">
                  Customer can&apos;t find the code?
                </AppText>
              </AppPressable>
              {stop === 'drop' ? (
                <AppPressable
                  onPress={handleResend}
                  disabled={resend.isPending}
                  className="min-h-11 justify-center px-2"
                >
                  <AppText className="text-label-sm font-semibold text-brand">
                    {resend.isPending ? 'Sending…' : 'Resend code to receiver'}
                  </AppText>
                </AppPressable>
              ) : null}
              {stop === 'drop' ? (
                <AppPressable
                  onPress={() => setFailSheetOpen(true)}
                  disabled={failStop.isPending}
                  className="min-h-11 justify-center px-2"
                >
                  <AppText className="text-label-sm font-semibold text-danger">
                    {failStop.isPending ? 'Updating…' : "Can't deliver this parcel?"}
                  </AppText>
                </AppPressable>
              ) : null}
            </AppView>
          )}

          <AppView className="gap-2">
            <AppText className="px-1 text-label-xs font-bold uppercase tracking-wider text-muted">
              Optional · recommended
            </AppText>
            <PhotoUploadBox
              variant="compact"
              title={copy.photoTitle}
              hint={copy.photoHint}
              photoUri={photo.previewUri}
              uploading={photo.uploading}
              error={photo.error}
              onSelectPhoto={photo.pick}
            />
          </AppView>
        </AppScrollView>

        {/* Pinned footer with Android 3-button nav safe-area clearance */}
        <AppView
          style={{ paddingBottom: Math.max(insets.bottom, 20) + 12 }}
          className="gap-2 border-t border-divider bg-background px-5 pt-3"
        >
          {paymentDue ? (
            <AppView className="items-center gap-0.5">
              {job.payment.paymentSplitMode === 'split' && job.payment.walletPart > 0 ? (
                <AppText className="text-center text-label-xs font-semibold text-muted">
                  {formatWalletSplitLine(
                    job.payment.totalFare,
                    job.payment.walletPart,
                    preVerifyCollectAmount,
                  )}
                </AppText>
              ) : null}
              <AppView row className="items-center justify-center gap-1.5">
                <Icon
                  name={job.payment.chosenMethod === 'UPI' ? 'qrcode' : 'banknote'}
                  size={14}
                  tone="icon-subtle"
                />
                <AppText className="text-label-xs font-semibold text-muted">
                  Next: collect {formatRupees(preVerifyCollectAmount)}
                  {!job.payment.hasFinalAmount && hasPaidWaiting(job)
                    ? ' + waiting charge'
                    : ''}{' '}
                  {job.payment.chosenMethod === 'UPI' ? 'via RYNO UPI' : 'in cash or own UPI'}
                </AppText>
              </AppView>
            </AppView>
          ) : fullWalletDrop ? (
            <AppView row className="items-center justify-center gap-1.5">
              <Icon name="wallet.pass.fill" size={14} tone="success" />
              <AppText className="text-label-xs font-semibold text-success">
                Paid via RYNO Wallet
                {!job.payment.hasFinalAmount && hasPaidWaiting(job)
                  ? ' · waiting charges settle on verify'
                  : ' · nothing to collect'}
              </AppText>
            </AppView>
          ) : null}
          <Button
            variant="primary"
            shape="pill"
            label={isWaypoint ? 'Complete stop' : paymentDue ? 'Verify code' : copy.cta}
            onPress={() => handleConfirm()}
            loading={verify.isPending}
            disabled={photo.uploading || (!isWaypoint && otp.length < 4)}
            size="lg"
          />
        </AppView>
      </AppKeyboardAvoidingView>

      <OptionSheet
        isPresented={failSheetOpen}
        title="Why can't you deliver?"
        message="Try calling the receiver first. This closes the stop."
        options={DELIVERY_FAILED_REASONS}
        cancelLabel="Keep trying"
        destructive
        onSelect={reportFailedDelivery}
        onDismiss={() => setFailSheetOpen(false)}
      />
    </AppView>
  );
}

/**
 * Second step, reached only with a verified code: collect cash or UPI QR payment, then leave.
 * Watches BOTH `WS /ws/trips/{tripId}` AND a 4-second poll on `GET /partner/jobs/{orderId}`
 * (not just `/partner/jobs/active`, which becomes `null` as soon as UPI settles to `DELIVERED`!).
 */
function PaymentStep({ job, stop }: { job: DriverJob; stop: Stop }) {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();
  const insets = useSafeAreaInsets();
  const clearFinishedJob = useClearFinishedJob();
  const storeTripId = useLocationStore((s) => s.activeTripId);

  const [paidJob, setPaidJob] = useState<DriverJob | null>(null);
  const { data: active } = useActiveJob();

  // Direct order-by-id polling catches UPI QR settlement even after /partner/jobs/active returns null.
  const settledFromActive =
    active?.id === job.id &&
    (active.payment.status === 'collected' || active.status === 'delivered')
      ? active
      : null;
  const { data: polledJob, refetch: refetchOrder } = useJob(job.id, {
    refetchInterval: paidJob || settledFromActive ? false : PAYMENT_STATUS_POLL_MS,
  });

  const tripId = job.tripId ?? active?.tripId ?? getPersistedTripId(job.id) ?? storeTripId;
  // Live WS subscription on /ws/trips/{tripId} for instant settlement wakeup.
  useTripStatusSocket(tripId, job.id, () => {
    void refetchOrder();
  });

  const settledFromPoll =
    polledJob && (polledJob.payment.status === 'collected' || polledJob.status === 'delivered')
      ? polledJob
      : null;

  const current = paidJob ?? settledFromPoll ?? settledFromActive ?? job;
  const isCollected = current.payment.status === 'collected' || current.status === 'delivered';
  const isCancelled = polledJob?.status === 'cancelled';

  // Immediately verify payment status when returning to foreground, bypassing 30s default staleTime.
  useEffect(() => {
    if (isCollected || isCancelled) return;
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        void refetchOrder();
        void queryClient.invalidateQueries({ queryKey: queryKeys.activeJob });
      }
    });
    return () => sub.remove();
  }, [isCollected, isCancelled, refetchOrder, queryClient]);

  const left = useRef(false);
  useEffect(() => {
    if (left.current) return;
    if (isCancelled) {
      left.current = true;
      clearFinishedJob(job.id);
      Alert.alert('Order cancelled', 'This order was cancelled.');
      router.replace('/home');
      return;
    }
    if (!isCollected) return;
    left.current = true;
    if (stop === 'drop') clearFinishedJob(job.id);
    leaveStop(router, stop, job.id);
  }, [isCollected, isCancelled, stop, job.id, router, clearFinishedJob]);

  const payer = stop === 'pickup' ? job.sender : (job.drop.contact ?? job.sender);
  const payerName = payer.name.split(' ')[0] || 'the customer';
  const collectedOnline =
    current.payment.collectedVia === 'online' || current.payment.collectedVia === 'upi';
  const displayAmount =
    current.payment.cashToCollect > 0
      ? current.payment.cashToCollect
      : current.payment.amount > 0
        ? current.payment.amount
        : current.fare;
  const isSplitOrder =
    current.payment.paymentSplitMode === 'split' && current.payment.walletPart > 0;

  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />

      <ScreenHeader
        title={t('trip.collectPayment')}
        subtitle={`Order #${job.number}`}
        variant="transparent"
      />

      <AppScrollView
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 24 }}
        contentContainerClassName="gap-4 px-5 pt-1"
        showsVerticalScrollIndicator={false}
      >
        <AppView row className="items-center gap-2 rounded-2xl bg-success-soft px-3.5 py-3">
          <Icon name="checkmark.circle.fill" size={16} tone="success" />
          <AppText className="text-label-sm font-bold text-success">
            {stop === 'pickup' ? 'Pickup' : 'Delivery'} code verified
          </AppText>
        </AppView>

        <AppView className="items-center rounded-3xl border border-divider bg-surface px-5 py-6 shadow-card-subtle">
          {isCollected ? (
            <AppView className="mb-3 size-14 items-center justify-center rounded-full bg-success-soft">
              <Icon name="checkmark" size={26} tone="success" />
            </AppView>
          ) : null}
          <AppText className="text-label-sm font-semibold text-muted">
            {isCollected
              ? `Received from ${payerName} via ${collectedOnline ? 'UPI / online' : 'cash'}`
              : `Collect from ${payerName}`}
          </AppText>
          <AppText
            style={{ fontVariant: ['tabular-nums'] }}
            className="mt-1 text-heading-xxl font-extrabold tracking-tight text-foreground"
          >
            {formatRupees(displayAmount)}
          </AppText>
          {isSplitOrder ? (
            <AppView className="mt-2.5 rounded-xl bg-brand-soft px-3 py-1.5">
              <AppText className="text-center text-label-xs font-semibold text-brand-strong">
                {formatWalletSplitLine(
                  current.payment.totalFare,
                  current.payment.walletPart,
                  displayAmount,
                )}
              </AppText>
            </AppView>
          ) : null}
          {isCollected ? null : (
            <AppText className="mt-2 text-center text-paragraph-xs text-muted">
              {current.payment.chosenMethod === 'UPI' ? t('trip.upiQrHint') : t('trip.cashHint')}
            </AppText>
          )}
        </AppView>

        {isCollected ? null : <PaymentCollectCard job={current} onCollected={setPaidJob} />}
        {isCollected ? null : (
          <AppPressable
            onPress={() => router.push('/support')}
            className="min-h-11 items-center justify-center"
          >
            <AppText className="text-label-sm font-semibold text-brand">
              Having trouble collecting payment? Get help
            </AppText>
          </AppPressable>
        )}
      </AppScrollView>

      {isCollected ? (
        <AppView className="absolute inset-0 items-center justify-center bg-background">
          <AppSpinner size="large" />
        </AppView>
      ) : null}
    </AppView>
  );
}

function StopVerificationScreen({ stop }: { stop: Stop }) {
  const router = useRouter();
  const { data: job, isLoading } = useActiveJob();
  const [awaitingPayment, setAwaitingPayment] = useState<DriverJob | null>(null);
  const expected = stop === 'pickup' ? 'arrived_at_pickup' : 'arrived_at_drop';

  // Keep PaymentStep mounted with its own snapshot even if /partner/jobs/active flips to null on UPI settlement!
  if (awaitingPayment) return <PaymentStep job={awaitingPayment} stop={stop} />;

  // Code already verified earlier (e.g. app killed & reopened at drop): hand off directly to PaymentStep.
  if (stop === 'drop' && job?.status === 'awaiting_payment') {
    return <PaymentStep job={job} stop={stop} />;
  }

  if (!job || job.status !== expected) {
    return (
      <AppView className="flex-1 items-center justify-center bg-background p-6">
        {isLoading ? (
          <AppSpinner size="large" />
        ) : (
          <EmptyState
            icon="checkmark.circle.fill"
            title="Nothing to verify here right now."
            actionLabel="Back to trip"
            onAction={() => router.replace(job ? '/active-delivery' : '/home')}
          />
        )}
      </AppView>
    );
  }
  return <StopVerification job={job} stop={stop} onPaymentDue={setAwaitingPayment} />;
}

export function PickupVerificationScreen() {
  return <StopVerificationScreen stop="pickup" />;
}

export function DropVerificationScreen() {
  return <StopVerificationScreen stop="drop" />;
}
