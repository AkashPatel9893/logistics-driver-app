import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardController } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ActionPill,
  AppKeyboardAwareScrollView,
  AppPressable,
  AppRefreshControl,
  AppSpinner,
  AppText,
  AppView,
  Button,
  FocusAwareStatusBar,
  Icon,
  OtpInput,
  ScreenHeader,
  SectionLabel,
  StatusTag,
  TextField,
} from '@/components/ui';
import { useAuthStore } from '@/features/auth/use-auth-store';
import { FleetVehiclesSection } from '@/features/fleet/components';
import { useAppRules } from '@/hooks/use-content';
import { useDriverProfile } from '@/hooks/use-driver';
import { useFleetCompany } from '@/hooks/use-fleet';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { getErrorMessage } from '@/lib/api/api-error';
import { driverApi } from '@/lib/api/driver';
import { Alert } from '@/lib/app-alert';
import { formatPhone } from '@/lib/format';
import { goBack } from '@/lib/go-back';
import { haptics } from '@/lib/haptics';
import { useTranslation } from '@/lib/i18n';
import { queryKeys } from '@/lib/queries/keys';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const EMAIL_RESEND_SECONDS = 30;

/** The fleet owner's company profile, account email verification, and fleet vehicles. */
export function DriverProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const rules = useAppRules();

  const { data: profile, refetch: refetchProfile } = useDriverProfile();
  const { data: company, refetch: refetchCompany } = useFleetCompany();
  const user = useAuthStore((s) => s.user);

  const [editingEmail, setEditingEmail] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [emailOtpSentTo, setEmailOtpSentTo] = useState<string | null>(null);
  const [emailOtpCode, setEmailOtpCode] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailResendSeconds, setEmailResendSeconds] = useState(0);

  const isCountingDown = emailResendSeconds > 0;
  useEffect(() => {
    if (!isCountingDown) return;
    const timer = setInterval(() => setEmailResendSeconds((prev) => Math.max(prev - 1, 0)), 1000);
    return () => clearInterval(timer);
  }, [isCountingDown]);

  const requestEmailOtp = useMutation({
    mutationFn: (email: string) => driverApi.requestEmailOtp(email),
    onSuccess: (res) => {
      haptics.selection();
      setEmailError(null);
      setEmailOtpSentTo(res.email);
      setEmailOtpCode('');
      setEmailResendSeconds(EMAIL_RESEND_SECONDS);
    },
    onError: (err) => setEmailError(getErrorMessage(err)),
  });

  const verifyEmailOtp = useMutation({
    mutationFn: ({ email, code }: { email: string; code: string }) =>
      driverApi.verifyEmailOtp(email, code),
    onSuccess: (res) => {
      haptics.success();
      setEditingEmail(false);
      setEmailOtpSentTo(null);
      setEmailOtpCode('');
      setEmailError(null);
      if (user) {
        useAuthStore.getState().setUser({ ...user, email: res.email });
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.profile });
      Alert.alert('Email verified', `${res.email} is now linked to your account.`);
    },
    onError: (err) => {
      setEmailError(getErrorMessage(err));
      setEmailOtpCode('');
    },
  });

  const { refreshing, refresh } = usePullToRefresh();
  const onRefresh = () =>
    void refresh(() =>
      Promise.all([refetchProfile({ throwOnError: true }), refetchCompany({ throwOnError: true })]),
    );

  if (!profile) {
    return (
      <AppView className="flex-1 bg-background">
        <FocusAwareStatusBar />
        <ScreenHeader title="My Fleet" variant="surface" onBack={() => goBack(router)} />
        <AppView className="flex-1 items-center justify-center p-6">
          <AppSpinner size="large" />
        </AppView>
      </AppView>
    );
  }

  const startEmailEdit = () => {
    setEmailInput(profile.email || company?.email || '');
    setEmailOtpSentTo(null);
    setEmailOtpCode('');
    setEmailError(null);
    setEditingEmail(true);
  };

  const handleSendEmailOtp = () => {
    const trimmed = emailInput.trim();
    if (!EMAIL_RE.test(trimmed)) {
      setEmailError('Enter a valid email address.');
      return;
    }
    void KeyboardController.dismiss();
    setEmailError(null);
    requestEmailOtp.mutate(trimmed);
  };

  const handleVerifyEmail = (codeValue = emailOtpCode) => {
    if (!emailOtpSentTo || verifyEmailOtp.isPending) return;
    if (codeValue.length < rules.otpLength) {
      setEmailError(`Enter all ${rules.otpLength} digits sent to ${emailOtpSentTo}.`);
      return;
    }
    void KeyboardController.dismiss();
    verifyEmailOtp.mutate({ email: emailOtpSentTo, code: codeValue });
  };

  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />
      <ScreenHeader
        title="My Fleet"
        subtitle={profile.driverNumber ? `Partner ID: ${profile.driverNumber}` : undefined}
        variant="surface"
        onBack={() => goBack(router)}
      />

      <AppKeyboardAwareScrollView
        bottomOffset={40}
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 28 }}
        contentContainerClassName="gap-5 px-5 pt-4"
        showsVerticalScrollIndicator={false}
      >
        {/* Company and owner */}
        <AppView className="rounded-3xl border border-divider bg-surface p-5 shadow-card-subtle">
          <AppView row className="items-center justify-between gap-3">
            <AppText className="min-w-0 flex-1 text-heading-xs font-extrabold text-foreground">
              {company?.companyName || 'Company Profile'}
            </AppText>
            <ActionPill
              label={company?.isRegistered ? 'Edit' : 'Register'}
              variant="muted"
              size="sm"
              textClassName="text-brand"
              onPress={() => router.push('/company-details' as any)}
            />
          </AppView>

          <AppText className="mt-1.5 text-label-md font-semibold text-foreground">
            {company?.ownerName || profile.name}
          </AppText>

          {user?.phone || profile.phone ? (
            <AppText className="mt-1 text-paragraph-sm font-medium text-foreground-secondary">
              Phone: {formatPhone(user?.phone || profile.phone)}
            </AppText>
          ) : null}

          {company?.registeredAddress ? (
            <AppText className="mt-0.5 text-paragraph-sm text-muted">
              Registered Address: {company.registeredAddress}
            </AppText>
          ) : null}

          {company?.phone && company.phone !== user?.phone ? (
            <AppText className="mt-0.5 text-paragraph-sm font-medium text-foreground-secondary">
              Company phone: {formatPhone(company.phone)}
            </AppText>
          ) : null}
        </AppView>

        {/* Owner Account Email OTP Verification */}
        <AppView>
          <SectionLabel className="mb-2 px-1">Account email</SectionLabel>
          <AppView className="gap-3 rounded-3xl border border-divider bg-surface p-4 shadow-card-subtle">
            <AppView row className="items-start justify-between gap-3">
              <AppView className="min-w-0 flex-1 gap-1">
                <AppView row className="flex-wrap items-center gap-2">
                  <AppText className="text-label-xs font-medium text-muted">Email address</AppText>
                  <StatusTag
                    label={profile.emailVerified ? 'Verified' : 'Not verified'}
                    tone={profile.emailVerified ? 'success' : 'warning'}
                    icon={profile.emailVerified ? 'checkmark.circle.fill' : 'info.circle'}
                  />
                </AppView>
                <AppText className="text-label-md font-bold text-foreground" numberOfLines={1}>
                  {profile.email || 'Not added yet'}
                </AppText>
              </AppView>
              {!editingEmail ? (
                <Button
                  variant="outline"
                  size="sm"
                  label={
                    profile.email ? (profile.emailVerified ? 'Update' : 'Verify') : 'Add email'
                  }
                  onPress={startEmailEdit}
                />
              ) : (
                <AppPressable
                  onPress={() => {
                    void KeyboardController.dismiss();
                    setEditingEmail(false);
                    setEmailOtpSentTo(null);
                    setEmailError(null);
                  }}
                  hitSlop={8}
                >
                  <AppText className="text-label-sm font-semibold text-muted">
                    {t('common.cancel')}
                  </AppText>
                </AppPressable>
              )}
            </AppView>

            {editingEmail ? (
              <AppView className="gap-3 border-t border-divider pt-3">
                <TextField
                  variant="outlined"
                  value={emailInput}
                  onChangeText={(text) => {
                    setEmailInput(text);
                    setEmailError(null);
                    if (
                      emailOtpSentTo &&
                      text.trim().toLowerCase() !== emailOtpSentTo.toLowerCase()
                    ) {
                      setEmailOtpSentTo(null);
                      setEmailOtpCode('');
                    }
                  }}
                  placeholder="owner@company.com"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  editable={!verifyEmailOtp.isPending}
                  leading={<Icon name="envelope" size={18} tone="icon-subtle" />}
                  inputClassName="ml-2 text-paragraph-md"
                />

                {!emailOtpSentTo ? (
                  <Button
                    variant="primary"
                    size="md"
                    label={requestEmailOtp.isPending ? t('auth.sendingOtp') : t('auth.sendOtp')}
                    loading={requestEmailOtp.isPending}
                    disabled={!EMAIL_RE.test(emailInput.trim())}
                    onPress={handleSendEmailOtp}
                  />
                ) : (
                  <AppView className="gap-2.5">
                    <AppText className="text-paragraph-xs text-muted">
                      {`Enter the ${rules.otpLength}-digit code sent to ${emailOtpSentTo}`}
                    </AppText>
                    <OtpInput
                      length={rules.otpLength}
                      value={emailOtpCode}
                      onChange={(val) => {
                        setEmailError(null);
                        setEmailOtpCode(val);
                      }}
                      onComplete={handleVerifyEmail}
                    />
                    <AppView row className="items-center justify-center">
                      {emailResendSeconds > 0 ? (
                        <AppText className="text-label-xs font-semibold text-muted">
                          {t('auth.resendIn', {
                            seconds: String(emailResendSeconds).padStart(2, '0'),
                          })}
                        </AppText>
                      ) : (
                        <AppPressable
                          onPress={handleSendEmailOtp}
                          disabled={requestEmailOtp.isPending}
                        >
                          <AppText className="text-label-xs font-bold text-brand underline">
                            {t('auth.resendNow')}
                          </AppText>
                        </AppPressable>
                      )}
                    </AppView>
                    <Button
                      variant="primary"
                      size="md"
                      label={verifyEmailOtp.isPending ? t('common.loading') : t('common.verify')}
                      loading={verifyEmailOtp.isPending}
                      disabled={emailOtpCode.length < rules.otpLength}
                      onPress={() => handleVerifyEmail()}
                    />
                  </AppView>
                )}

                {emailError ? (
                  <AppText className="text-label-xs font-medium text-danger">{emailError}</AppText>
                ) : null}
              </AppView>
            ) : null}
          </AppView>
        </AppView>

        <FleetVehiclesSection />
      </AppKeyboardAwareScrollView>
    </AppView>
  );
}
