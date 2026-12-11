import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardController } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppKeyboardAwareScrollView,
  AppPressable,
  AppRefreshControl,
  AppSpinner,
  AppText,
  AppView,
  Button,
  Icon,
  OtpInput,
  TextField,
  type IconName,
} from '@/components/ui';
import { signOut } from '@/features/auth/use-auth-store';
import { useAppRules } from '@/hooks/use-content';
import { useConfirmDeletion, useDeletionStatus, useRequestDeletionOtp } from '@/hooks/use-deletion';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { getErrorMessage, toApiError } from '@/lib/api/api-error';
import { createDeletionIdempotencyKey, type DeletionOtpChallenge } from '@/lib/api/deletion';
import type { DeletionBlocker } from '@/lib/api/models';
import { Alert } from '@/lib/app-alert';
import { cn } from '@/lib/cn';
import { formatRupees } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { useTranslation } from '@/lib/i18n';

import { SetupScreenLayout } from '../components/setup-screen-layout';

const RESEND_COOLDOWN_SECONDS = 30;

interface BlockerPresentation {
  icon: IconName;
  title: string;
  description: string;
  detailBadge?: string;
  ctaLabel?: string;
  onPress?: () => void;
}

function readAmount(details: Record<string, unknown> | null, key: string): number | null {
  const raw = details?.[key];
  if (raw == null) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function readCount(details: Record<string, unknown> | null, key: string): number | null {
  const raw = details?.[key];
  if (raw == null) return null;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? Math.max(0, Math.round(parsed)) : null;
}

function buildBlockerPresentation(
  blocker: DeletionBlocker,
  router: ReturnType<typeof useRouter>,
): BlockerPresentation {
  const details = blocker.details;

  switch (blocker.code) {
    case 'DRIVER_ON_TRIP':
      return {
        icon: 'box.truck.fill',
        title: 'Active delivery in progress',
        description:
          blocker.message || 'Complete your current delivery before deleting your account.',
        ctaLabel: 'Open active trip',
        onPress: () => router.push('/active-delivery'),
      };

    case 'DRIVER_ONLINE':
      return {
        icon: 'power',
        title: 'You are currently online',
        description:
          blocker.message || 'Switch offline on Home so you stop receiving new delivery requests.',
        ctaLabel: 'Go to Home & go offline',
        onPress: () => router.navigate('/home'),
      };

    case 'PAYOUT_IN_FLIGHT':
      return {
        icon: 'clock',
        title: 'Withdrawal in progress',
        description:
          blocker.message ||
          'A bank payout is currently being processed. Try again once it completes.',
        ctaLabel: 'View wallet',
        onPress: () => router.push('/wallet'),
      };

    case 'RIDER_WALLET_NEGATIVE': {
      const amount = readAmount(details, 'amount');
      return {
        icon: 'exclamationmark.triangle.fill',
        title: 'Wallet dues pending',
        description:
          blocker.message ||
          'Your wallet has a negative balance from cash collections. Settle the outstanding dues before closing your account.',
        detailBadge: amount != null ? `Dues: ${formatRupees(Math.abs(amount))}` : undefined,
        ctaLabel: 'Open wallet',
        onPress: () => router.push('/wallet'),
      };
    }

    case 'RIDER_WALLET_WITHDRAW_FIRST': {
      const amount = readAmount(details, 'amount');
      const maxBalance = readAmount(details, 'max_balance') ?? 100;
      const summary =
        amount != null
          ? `Balance ${formatRupees(amount)} · Must be below ${formatRupees(maxBalance)}`
          : `Withdraw until balance is below ${formatRupees(maxBalance)}`;
      return {
        icon: 'indianrupeesign.circle',
        title: 'Withdraw wallet balance first',
        description:
          blocker.message ||
          `Withdraw your available earnings to your bank account before closing your account (maximum allowed balance: ${formatRupees(maxBalance)}).`,
        detailBadge: summary,
        ctaLabel: 'Withdraw from wallet',
        onPress: () => router.push('/wallet'),
      };
    }

    case 'LINKED_DRIVERS_EXIST':
    case 'FLEET_HAS_DRIVERS': {
      const drivers = readCount(details, 'drivers') ?? readCount(details, 'count');
      const invites = readCount(details, 'pending_invites');
      const parts: string[] = [];
      if (drivers != null && drivers > 0) {
        parts.push(`${drivers} ${drivers === 1 ? 'driver' : 'drivers'}`);
      }
      if (invites != null && invites > 0) {
        parts.push(`${invites} pending ${invites === 1 ? 'invite' : 'invites'}`);
      }
      return {
        icon: 'person.2.fill',
        title:
          blocker.code === 'LINKED_DRIVERS_EXIST'
            ? 'Drivers linked to your vehicle'
            : 'Fleet drivers or pending invites',
        description:
          blocker.message ||
          'Remove assigned drivers and cancel any pending invites before closing your account.',
        detailBadge: parts.length > 0 ? parts.join(' · ') : undefined,
        ctaLabel: 'Manage drivers',
        onPress: () => router.push('/fleet-drivers'),
      };
    }

    case 'FLEET_HAS_VEHICLES': {
      const count = readCount(details, 'count');
      return {
        icon: 'box.truck',
        title: 'Fleet vehicles still registered',
        description:
          blocker.message || 'Remove all vehicles from your fleet before deleting your account.',
        detailBadge:
          count != null && count > 0
            ? `${count} ${count === 1 ? 'vehicle' : 'vehicles'} in fleet`
            : undefined,
        ctaLabel: 'View fleet vehicles',
        onPress: () => router.navigate('/home'),
      };
    }

    case 'FLEET_WALLET_NOT_ZERO': {
      const amount = readAmount(details, 'amount');
      return {
        icon: 'wallet.pass.fill',
        title: 'Fleet wallet balance not zero',
        description:
          blocker.message ||
          'Your fleet wallet must be settled to ₹0 before deleting your account.',
        detailBadge: amount != null ? `Fleet balance: ${formatRupees(amount)}` : undefined,
        ctaLabel: 'Open fleet wallet',
        onPress: () => router.push('/wallet'),
      };
    }

    default:
      return {
        icon: 'exclamationmark.circle.fill',
        title: 'Action required',
        description: blocker.message || 'Resolve this item before deleting your account.',
      };
  }
}

/** Self-service partner account deletion (`GET /me/deletion`, `POST /me/deletion/otp`, `POST /me/deletion`). */
export function DeleteAccountScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const rules = useAppRules();

  const statusQuery = useDeletionStatus();
  const requestOtp = useRequestDeletionOtp();
  const confirmDeletion = useConfirmDeletion();
  const { refreshing, refresh } = usePullToRefresh();

  const [reason, setReason] = useState('');
  const [ackForfeit, setAckForfeit] = useState(false);
  const [otpChallenge, setOtpChallenge] = useState<DeletionOtpChallenge | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [otpError, setOtpError] = useState<string | null>(null);
  const [resendSeconds, setResendSeconds] = useState(0);

  // Reuse the same Idempotency-Key only when retrying the exact same payload; regenerate when inputs change.
  const idempotencyRef = useRef<{ signature: string; key: string } | null>(null);

  // Re-check eligibility whenever the user returns after clearing a blocker (wallet, home, drivers, etc.).
  const refetchStatus = statusQuery.refetch;
  useFocusEffect(
    useCallback(() => {
      void refetchStatus();
    }, [refetchStatus]),
  );

  const isCountingDown = resendSeconds > 0;
  useEffect(() => {
    if (!isCountingDown) return;
    const timer = setInterval(() => setResendSeconds((prev) => Math.max(prev - 1, 0)), 1000);
    return () => clearInterval(timer);
  }, [isCountingDown]);

  const onRefresh = () =>
    void refresh(() => Promise.all([statusQuery.refetch({ throwOnError: true })]));

  const status = statusQuery.data;
  const otpLength = rules.otpLength;

  const getIdempotencyKey = (otp: string, reasonText: string, forfeit: boolean) => {
    const signature = `${otp}|${reasonText.trim()}|${forfeit ? '1' : '0'}`;
    if (idempotencyRef.current?.signature === signature) {
      return idempotencyRef.current.key;
    }
    const key = createDeletionIdempotencyKey();
    idempotencyRef.current = { signature, key };
    return key;
  };

  const handleSendOtp = () => {
    if (requestOtp.isPending) return;
    void KeyboardController.dismiss();
    setOtpError(null);
    requestOtp.mutate(undefined, {
      onSuccess: (challenge) => {
        haptics.selection();
        setOtpChallenge(challenge);
        setOtpCode('');
        setResendSeconds(RESEND_COOLDOWN_SECONDS);
      },
      onError: (err) => {
        const apiErr = toApiError(err);
        if (apiErr.status === 409 || apiErr.code === 'ACCOUNT_DELETION_BLOCKED') {
          setOtpChallenge(null);
        }
        Alert.alert('Could not send OTP', getErrorMessage(err));
      },
    });
  };

  const executeConfirmDeletion = () => {
    const trimmedOtp = otpCode.trim();
    if (trimmedOtp.length !== otpLength) {
      setOtpError(`Enter all ${otpLength} digits of the verification code.`);
      return;
    }
    const forfeit = status?.walletAckRequired ? ackForfeit : false;
    const idempotencyKey = getIdempotencyKey(trimmedOtp, reason, forfeit);

    confirmDeletion.mutate(
      {
        otp: trimmedOtp,
        reason: reason.trim() || undefined,
        idempotencyKey,
        acknowledgeWalletForfeit: forfeit,
      },
      {
        onSuccess: (result) => {
          haptics.success();
          const graceDays = result.gracePeriodDays ?? status?.gracePeriodDays;
          const message =
            graceDays && graceDays > 0
              ? `Your account has been scheduled for permanent deletion after ${graceDays} days and signed out on all devices. Sign in again before then if you change your mind.`
              : 'Your partner account deletion has been scheduled and all devices have been signed out.';
          signOut();
          router.replace('/');
          Alert.alert('Account deletion scheduled', message);
        },
        onError: (err) => {
          const apiErr = toApiError(err);
          if (
            apiErr.status === 422 &&
            (apiErr.code === 'OTP_INVALID' ||
              apiErr.code === 'OTP_EXPIRED' ||
              apiErr.code === 'OTP_ATTEMPTS_EXCEEDED')
          ) {
            setOtpError(apiErr.message);
            setOtpCode('');
            return;
          }
          if (apiErr.status === 409 || apiErr.code === 'ACCOUNT_DELETION_BLOCKED') {
            setOtpChallenge(null);
            setOtpCode('');
            Alert.alert('Cannot delete right now', apiErr.message);
            return;
          }
          Alert.alert('Deletion failed', getErrorMessage(err));
        },
      },
    );
  };

  const handleConfirmPrompt = () => {
    if (confirmDeletion.isPending) return;
    void KeyboardController.dismiss();
    if (otpCode.trim().length !== otpLength) {
      setOtpError(`Enter all ${otpLength} digits of the verification code.`);
      return;
    }
    if (status?.walletAckRequired && !ackForfeit) {
      Alert.alert(
        'Confirm wallet balance',
        'Please confirm that you acknowledge forfeiting your remaining wallet balance.',
      );
      return;
    }
    const graceDays = status?.gracePeriodDays;
    Alert.alert(
      t('delete.confirmTitle'),
      graceDays && graceDays > 0
        ? `All your active sessions will be signed out immediately and your partner account will be permanently deleted after ${graceDays} days.`
        : 'Your partner account will be scheduled for permanent deletion and all devices will be signed out.',
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('delete.confirmButton'),
          style: 'destructive',
          onPress: executeConfirmDeletion,
        },
      ],
    );
  };

  return (
    <SetupScreenLayout
      title={t('delete.title')}
      subtitle="Permanently close your RYNO partner account"
    >
      <AppKeyboardAwareScrollView
        bottomOffset={40}
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 28 }}
        contentContainerClassName="gap-5 px-5 pt-5"
      >
        {/* Warning header banner */}
        <AppView className="rounded-3xl border border-danger/25 bg-danger/5 p-4">
          <AppView row className="items-start gap-3">
            <AppView className="mt-0.5 size-10 items-center justify-center rounded-2xl bg-danger/15">
              <Icon name="exclamationmark.triangle.fill" size={20} tone="danger" />
            </AppView>
            <AppView className="flex-1 gap-1">
              <AppText className="text-[15px] font-bold text-foreground">
                Before you close your account
              </AppText>
              <AppText className="text-[13px] leading-5 text-muted">{t('delete.subtitle')}</AppText>
            </AppView>
          </AppView>
        </AppView>

        {statusQuery.isLoading ? (
          <AppView className="items-center justify-center gap-3 py-12">
            <AppSpinner size="large" />
            <AppText className="text-[13px] text-muted">{t('common.loading')}</AppText>
          </AppView>
        ) : statusQuery.isError ? (
          <AppView className="items-center gap-3 rounded-3xl border border-border bg-card p-6">
            <Icon name="wifi.slash" size={28} tone="muted" />
            <AppText className="text-center text-[14px] text-muted">
              {getErrorMessage(statusQuery.error)}
            </AppText>
            <Button
              label={t('common.retry')}
              variant="outline"
              size="md"
              onPress={() => void statusQuery.refetch()}
            />
          </AppView>
        ) : status && !status.canDelete ? (
          /* Blocked state — actionable cards for every partner/fleet blocker */
          <AppView className="gap-3.5">
            <AppView className="px-1">
              <AppText className="text-[16px] font-extrabold text-foreground">
                {t('delete.cannotDeleteTitle')}
              </AppText>
              <AppText className="mt-0.5 text-[13px] text-muted">
                Resolve each item below, then pull down or tap Re-check eligibility.
              </AppText>
            </AppView>

            {status.blockers.map((blocker, index) => {
              const item = buildBlockerPresentation(blocker, router);
              return (
                <AppView
                  key={`${blocker.code}-${index}`}
                  className="gap-3 rounded-3xl border border-border bg-card p-4 shadow-sm"
                >
                  <AppView row className="items-start gap-3">
                    <AppView className="size-10 shrink-0 items-center justify-center rounded-2xl bg-amber-500/15">
                      <Icon name={item.icon} size={18} color="#d97706" />
                    </AppView>
                    <AppView className="min-w-0 flex-1 gap-1">
                      <AppText className="text-[15px] font-bold text-foreground">
                        {item.title}
                      </AppText>
                      <AppText className="text-[13px] leading-5 text-muted">
                        {item.description}
                      </AppText>
                      {item.detailBadge ? (
                        <AppView className="mt-1 self-start rounded-full bg-surface-muted px-2.5 py-1">
                          <AppText className="text-[12px] font-semibold text-foreground-secondary">
                            {item.detailBadge}
                          </AppText>
                        </AppView>
                      ) : null}
                    </AppView>
                  </AppView>

                  {item.ctaLabel && item.onPress ? (
                    <Button
                      label={item.ctaLabel}
                      variant="outline"
                      size="sm"
                      rightIcon={<Icon name="arrow.right" size={14} tone="foreground" />}
                      onPress={item.onPress}
                    />
                  ) : null}
                </AppView>
              );
            })}

            <Button
              label="Re-check eligibility"
              variant="secondary"
              size="md"
              loading={statusQuery.isFetching}
              leftIcon={<Icon name="arrow.clockwise" size={16} tone="foreground" />}
              onPress={() => void statusQuery.refetch()}
              className="mt-1"
            />
          </AppView>
        ) : status && status.canDelete ? (
          /* Eligible state */
          <AppView className="gap-5">
            <AppView className="rounded-3xl border border-emerald-500/25 bg-emerald-500/10 p-4">
              <AppView row className="items-start gap-3">
                <AppView className="mt-0.5 size-9 items-center justify-center rounded-xl bg-emerald-500/20">
                  <Icon name="checkmark.circle.fill" size={18} color="#059669" />
                </AppView>
                <AppView className="flex-1 gap-1">
                  <AppText className="text-[15px] font-bold text-foreground">
                    {t('delete.readyTitle')}
                  </AppText>
                  <AppText className="text-[13px] leading-5 text-foreground-secondary">
                    {t('delete.readyBody')}
                  </AppText>
                  {status.gracePeriodDays && status.gracePeriodDays > 0 ? (
                    <AppText className="mt-1 text-[12px] leading-4 text-muted">
                      {`Grace period: ${status.gracePeriodDays} days. You will be signed out of all devices immediately, and signing back in within ${status.gracePeriodDays} days cancels deletion.`}
                    </AppText>
                  ) : null}
                </AppView>
              </AppView>
            </AppView>

            {/* Small wallet balance notice */}
            {status.walletBalance != null && status.walletBalance > 0 ? (
              <AppView className="gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
                <AppView row className="items-start gap-2.5">
                  <Icon name="info.circle" size={18} color="#b45309" />
                  <AppText className="flex-1 text-[13px] leading-5 text-foreground">
                    {t('delete.pendingSettlementNote', {
                      amount: formatRupees(status.walletBalance),
                    })}
                  </AppText>
                </AppView>

                {status.walletAckRequired ? (
                  <AppPressable
                    onPress={() => setAckForfeit((prev) => !prev)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: ackForfeit }}
                    className="flex-row items-center gap-2.5 pt-1"
                  >
                    <AppView
                      center
                      className={cn(
                        'size-5 rounded-[5px] border-2',
                        ackForfeit ? 'border-brand bg-brand' : 'border-border-strong bg-surface',
                      )}
                    >
                      {ackForfeit ? (
                        <Icon name="checkmark" size={12} tone="brand-foreground" />
                      ) : null}
                    </AppView>
                    <AppText className="flex-1 text-[13px] font-medium text-foreground">
                      {`I understand my remaining ${formatRupees(status.walletBalance)} balance will be forfeited on closure.`}
                    </AppText>
                  </AppPressable>
                ) : null}
              </AppView>
            ) : null}

            {/* Optional exit reason */}
            <TextField
              variant="filled"
              label={t('delete.reasonLabel')}
              value={reason}
              onChangeText={setReason}
              placeholder={t('delete.reasonPlaceholder')}
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              maxLength={500}
              editable={!confirmDeletion.isPending}
              inputClassName="min-h-[84px] text-[14px]"
            />

            {!otpChallenge ? (
              <Button
                variant="destructive"
                size="lg"
                label={t('delete.sendOtp')}
                loading={requestOtp.isPending}
                disabled={status.walletAckRequired && !ackForfeit}
                onPress={handleSendOtp}
              />
            ) : (
              /* Step 2: OTP verification + destructive final confirmation */
              <AppView className="gap-4 rounded-3xl border border-border bg-card p-5 shadow-sm">
                <AppView className="gap-1">
                  <AppText className="text-[16px] font-bold text-foreground">
                    Enter verification code
                  </AppText>
                  <AppText className="text-[13px] leading-5 text-muted">
                    {otpChallenge.phoneMasked
                      ? t('auth.otpSubtitle', {
                          length: otpLength,
                          phone: otpChallenge.phoneMasked,
                        })
                      : `Enter the ${otpLength}-digit verification code sent to your registered mobile number.`}
                  </AppText>
                </AppView>

                <OtpInput
                  length={otpLength}
                  value={otpCode}
                  onChange={(val) => {
                    setOtpError(null);
                    setOtpCode(val);
                  }}
                />

                {otpError ? (
                  <AppText className="text-center text-[13px] font-medium text-danger">
                    {otpError}
                  </AppText>
                ) : null}

                <AppView row className="items-center justify-center gap-1.5">
                  {resendSeconds > 0 ? (
                    <AppText className="text-[12px] font-semibold text-muted">
                      {t('auth.resendIn', {
                        seconds: String(resendSeconds).padStart(2, '0'),
                      })}
                    </AppText>
                  ) : (
                    <AppPressable onPress={handleSendOtp} disabled={requestOtp.isPending}>
                      <AppText className="text-[13px] font-bold text-brand underline">
                        {t('auth.resendNow')}
                      </AppText>
                    </AppPressable>
                  )}
                </AppView>

                <Button
                  variant="destructive"
                  size="lg"
                  label={t('delete.confirmButton')}
                  loading={confirmDeletion.isPending}
                  disabled={
                    otpCode.trim().length < otpLength || (status.walletAckRequired && !ackForfeit)
                  }
                  onPress={handleConfirmPrompt}
                />
              </AppView>
            )}
          </AppView>
        ) : null}
      </AppKeyboardAwareScrollView>
    </SetupScreenLayout>
  );
}
