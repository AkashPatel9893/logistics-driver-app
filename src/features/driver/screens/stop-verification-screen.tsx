import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking } from 'react-native';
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
  FocusAwareStatusBar,
  Icon,
  LiquidGlassBackButton,
  OtpInput,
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
import { getErrorMessage } from '@/lib/api/api-error';
import { getPersistedTripId } from '@/lib/api/jobs';
import type { DriverJob } from '@/lib/api/models';
import { Alert } from '@/lib/app-alert';
import { formatRupees } from '@/lib/format';
import { goBack } from '@/lib/go-back';
import { useTranslation } from '@/lib/i18n';
import { useLocationStore } from '@/stores/location-store';

import { CollectionBreakdownCard } from '../components/collection-breakdown';
import { PaymentCollectCard } from '../components/payment-collect-card';
import { PhotoUploadBox } from '../components/photo-upload-box';
import { WaitingBar } from '../components/waiting-bar';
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

/** Whether the driver collects this job's fare at the given stop. */
function isPaymentDueAt(job: DriverJob, stop: Stop): boolean {
  const { payment } = job;
  if (payment.status !== 'pending') return false;
  if (payment.mode !== 'cash') return false;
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
  return true;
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
      .mutateAsync({ id: job.id, otp: isWaypoint ? '' : code, photoUrl: photo.url ?? undefined })
      .then((updated) => {
        if (paymentDue && updated.payment.status !== 'collected') {
          onPaymentDue({
            ...job,
            tripId: updated.tripId ?? job.tripId,
            status: updated.status,
            payment: updated.payment,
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
    <AppView className="flex-1 bg-[#FBFBFC] dark:bg-background">
      <FocusAwareStatusBar />

      <AppView style={{ paddingTop: Math.max(insets.top, 12) + 4 }} className="px-5 pb-3">
        <AppView row className="items-center gap-3">
          <LiquidGlassBackButton onPress={() => goBack(router)} />
          <AppView className="flex-1">
            <AppText className="text-[22px] font-black tracking-tight text-foreground">
              {isWaypoint ? 'Complete waypoint' : copy.title}
            </AppText>
            <AppText className="text-[13px] font-medium text-muted">Order #{job.number}</AppText>
          </AppView>
        </AppView>
      </AppView>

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
            className="items-center gap-3 rounded-2xl border border-border/80 bg-card p-3.5"
          >
            <Avatar name={contact.name} size="md" />
            <AppView className="flex-1">
              <AppText numberOfLines={1} className="text-[15px] font-bold text-foreground">
                {contact.name}
              </AppText>
              <AppText numberOfLines={1} className="text-[12px] text-muted">
                {stop === 'pickup' ? 'Sender' : 'Receiver'} ·{' '}
                {stop === 'pickup' ? job.pickup.label : job.drop.label}
              </AppText>
            </AppView>
            <AppPressable
              onPress={() => Linking.openURL(`tel:${contact.phone}`)}
              accessibilityLabel={`Call ${contact.name}`}
              className="size-11 items-center justify-center rounded-full bg-brand"
            >
              <Icon name="phone.fill" size={18} color="#ffffff" />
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
            <AppView className="items-center gap-2.5 rounded-[24px] border border-border/80 bg-card px-5 py-5 shadow-sm">
              <AppView className="size-12 items-center justify-center rounded-full bg-brand-soft">
                <Icon name="checkmark.circle.fill" size={24} tone="brand" />
              </AppView>
              <AppText className="text-center text-[17px] font-black text-foreground">
                Intermediate stop handover
              </AppText>
              <AppText className="text-center text-[13px] leading-5 text-muted">
                No OTP or payment is collected at this waypoint. Confirm once loading or unloading
                at this stop is finished.
              </AppText>
              <AppPressable
                onPress={() => setFailSheetOpen(true)}
                disabled={failStop.isPending}
                className="min-h-11 justify-center px-2"
              >
                <AppText className="text-[13px] font-semibold text-error">
                  {failStop.isPending ? 'Updating…' : "Can't complete this stop?"}
                </AppText>
              </AppPressable>
            </AppView>
          ) : (
            <AppView className="items-center gap-3 rounded-[24px] border border-border/80 bg-card px-4 py-5 shadow-sm">
              <AppText className="text-center text-[17px] font-black text-foreground">
                Enter {stop === 'pickup' ? 'pickup' : 'delivery'} code
              </AppText>
              <AppText className="text-center text-[13px] leading-5 text-muted">
                {stop === 'pickup'
                  ? `Ask ${firstName} for the 4-digit code in their RYNO app.`
                  : `Ask ${firstName} for the 4-digit delivery code. The sender shares it in their RYNO app or by message.`}
              </AppText>
              {otpError ? (
                <AppText className="text-center text-[13px] font-medium text-error">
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
                <AppText className="text-[13px] font-semibold text-brand">
                  Customer can&apos;t find the code?
                </AppText>
              </AppPressable>
              {stop === 'drop' ? (
                <AppPressable
                  onPress={handleResend}
                  disabled={resend.isPending}
                  className="min-h-11 justify-center px-2"
                >
                  <AppText className="text-[13px] font-semibold text-brand">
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
                  <AppText className="text-[13px] font-semibold text-error">
                    {failStop.isPending ? 'Updating…' : "Can't deliver this parcel?"}
                  </AppText>
                </AppPressable>
              ) : null}
            </AppView>
          )}

          <AppView className="gap-2">
            <AppText className="px-1 text-[12px] font-bold uppercase tracking-wider text-muted">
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
          className="gap-2 border-t border-border/60 bg-[#FBFBFC] px-5 pt-3 dark:bg-background"
        >
          {paymentDue ? (
            <AppView row className="items-center justify-center gap-1.5">
              <Icon
                name={job.payment.chosenMethod === 'UPI' ? 'qrcode' : 'banknote'}
                size={14}
                tone="icon-subtle"
              />
              <AppText className="text-[12px] font-semibold text-muted">
                Next: collect {formatRupees(job.payment.amount)}{' '}
                {job.payment.chosenMethod === 'UPI' ? 'by UPI' : 'in cash'}
              </AppText>
            </AppView>
          ) : null}
          <Button
            variant="brand"
            label={isWaypoint ? 'Complete stop' : paymentDue ? 'Verify code' : copy.cta}
            onPress={() => handleConfirm()}
            loading={verify.isPending}
            disabled={photo.uploading || (!isWaypoint && otp.length < 4)}
            size="lg"
            className="rounded-full shadow-lg shadow-brand/25"
            textClassName="font-extrabold text-[16px]"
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
  const displayAmount = current.payment.amount > 0 ? current.payment.amount : current.fare;

  return (
    <AppView className="flex-1 bg-[#FBFBFC] dark:bg-background">
      <FocusAwareStatusBar />

      <AppView style={{ paddingTop: Math.max(insets.top, 12) + 4 }} className="px-5 pb-3">
        <AppText className="text-[22px] font-black tracking-tight text-foreground">
          {t('trip.collectPayment')}
        </AppText>
        <AppText className="text-[13px] font-medium text-muted">Order #{job.number}</AppText>
      </AppView>

      <AppScrollView
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 24 }}
        contentContainerClassName="gap-4 px-5 pt-1"
        showsVerticalScrollIndicator={false}
      >
        <AppView row className="items-center gap-2 rounded-2xl bg-emerald-500/10 px-3.5 py-3">
          <Icon name="checkmark.circle.fill" size={16} color="#10b981" />
          <AppText className="text-[13px] font-bold text-emerald-700 dark:text-emerald-400">
            {stop === 'pickup' ? 'Pickup' : 'Delivery'} code verified
          </AppText>
        </AppView>

        <AppView className="items-center rounded-[24px] border border-border/80 bg-card px-5 py-6 shadow-sm">
          {isCollected ? (
            <AppView className="mb-3 size-14 items-center justify-center rounded-full bg-emerald-500/15">
              <Icon name="checkmark" size={26} color="#10b981" />
            </AppView>
          ) : null}
          <AppText className="text-[13px] font-semibold text-muted">
            {isCollected
              ? `Received from ${payerName} via ${collectedOnline ? 'UPI / online' : 'cash'}`
              : `Collect from ${payerName}`}
          </AppText>
          <AppText className="mt-1 text-[40px] font-black tracking-tight text-foreground">
            {formatRupees(displayAmount)}
          </AppText>
          {isCollected ? null : (
            <AppText className="mt-2 text-center text-[12px] text-muted">
              {current.payment.chosenMethod === 'UPI'
                ? 'Customer chose UPI: the QR is below.'
                : 'Count the cash before you confirm.'}
            </AppText>
          )}
        </AppView>

        {isCollected || !current.payment.breakdown ? null : (
          <CollectionBreakdownCard breakdown={current.payment.breakdown} />
        )}

        {isCollected ? null : <PaymentCollectCard job={current} onCollected={setPaidJob} />}
        {isCollected ? null : (
          <AppPressable
            onPress={() => router.push('/support')}
            className="min-h-11 items-center justify-center"
          >
            <AppText className="text-[14px] font-semibold text-brand">
              Having trouble collecting payment? Get help
            </AppText>
          </AppPressable>
        )}
      </AppScrollView>

      {isCollected ? (
        <AppView className="absolute inset-0 items-center justify-center bg-[#FBFBFC] dark:bg-background">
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
          <>
            <AppText className="text-center text-[16px] font-bold text-foreground">
              Nothing to verify here right now.
            </AppText>
            <Button
              label="Back to trip"
              className="mt-5"
              onPress={() => router.replace(job ? '/active-delivery' : '/home')}
            />
          </>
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
