import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardController } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppImage,
  AppKeyboardAwareScrollView,
  AppPressable,
  AppRefreshControl,
  AppSpinner,
  AppText,
  AppView,
  Avatar,
  Button,
  ChoiceChip,
  EmptyState,
  Icon,
  OtpInput,
  SectionLabel,
  StatusTag,
  TextField,
} from '@/components/ui';
import { useAuthStore } from '@/features/auth/use-auth-store';
import { readSubmittedPhoto } from '@/features/registration/drafts';
import { documentState, findDocument } from '@/features/registration/registration-steps';
import { useDriverDocuments } from '@/features/registration/use-registration';
import { useAppRules } from '@/hooks/use-content';
import { useDriverProfile, useUpdateGender } from '@/hooks/use-driver';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { getErrorMessage } from '@/lib/api/api-error';
import { driverApi } from '@/lib/api/driver';
import type { Gender } from '@/lib/api/models';
import { Alert } from '@/lib/app-alert';
import { cn } from '@/lib/cn';
import { formatPhone } from '@/lib/format';
import { haptics } from '@/lib/haptics';
import { useTranslation } from '@/lib/i18n';
import { queryKeys } from '@/lib/queries/keys';

import { SetupScreenLayout } from '../components/setup-screen-layout';

const GENDERS: { value: Gender; label: string }[] = [
  { value: 'MALE', label: 'Male' },
  { value: 'FEMALE', label: 'Female' },
  { value: 'OTHER', label: 'Other' },
];

const PHOTO_STATUS: Record<string, { label: string; tone: 'success' | 'warning' | 'danger' }> = {
  verified: { label: 'Photo verified', tone: 'success' },
  review: { label: 'New photo in review', tone: 'warning' },
  rejected: { label: 'Photo needs to be taken again', tone: 'danger' },
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const EMAIL_RESEND_SECONDS = 30;

/** ISO (YYYY-MM-DD) → DD/MM/YYYY. */
function formatDate(iso: string | null): string {
  return iso ? iso.split('-').reverse().join('/') : '—';
}

function DetailRow({
  label,
  value,
  note,
  isLast = false,
}: {
  label: string;
  value: string;
  note?: string;
  isLast?: boolean;
}) {
  return (
    <AppView className={cn('gap-0.5 px-4 py-3.5', !isLast && 'border-b border-divider')}>
      <AppText className="text-label-xs font-medium text-muted">{label}</AppText>
      <AppText className="text-label-md font-bold text-foreground">{value}</AppText>
      {note ? <AppText className="text-paragraph-xs text-muted">{note}</AppText> : null}
    </AppView>
  );
}

/** A rider's personal details, remote/local profile photo, gender, and email OTP verification. */
export function MyProfileScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const rules = useAppRules();

  const { data: profile, isError, error, refetch } = useDriverProfile();
  const { data: docs, refetch: refetchDocs } = useDriverDocuments();

  const { refreshing, refresh } = usePullToRefresh();
  const onRefresh = () =>
    void refresh(() =>
      Promise.all([refetch({ throwOnError: true }), refetchDocs({ throwOnError: true })]),
    );

  const updateGender = useUpdateGender();
  // Null until a different option is tapped.
  const [picked, setPicked] = useState<Gender | null>(null);
  const [failedPhotoUrl, setFailedPhotoUrl] = useState<string | null>(null);

  // Email verification state
  const [editingEmail, setEditingEmail] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [emailOtpSentTo, setEmailOtpSentTo] = useState<string | null>(null);
  const [emailOtpCode, setEmailOtpCode] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [emailResendSeconds, setEmailResendSeconds] = useState(0);

  // Single-field Zustand selector.
  const signedInUser = useAuthStore((s) => s.user);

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
      if (signedInUser) {
        useAuthStore.getState().setUser({ ...signedInUser, email: res.email });
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.profile });
      Alert.alert('Email verified', `${res.email} is now linked to your account.`);
    },
    onError: (err) => {
      setEmailError(getErrorMessage(err));
      setEmailOtpCode('');
    },
  });

  if (!profile) {
    return (
      <SetupScreenLayout title={t('account.profile')} subtitle="Your personal details">
        <AppView className="flex-1 items-center justify-center p-6">
          {isError ? (
            <EmptyState
              icon="wifi.slash"
              title="Could not load profile"
              description={getErrorMessage(error)}
              actionLabel={t('common.retry')}
              onAction={() => void refetch()}
              className="w-full"
            />
          ) : (
            <AppSpinner size="large" />
          )}
        </AppView>
      </SetupScreenLayout>
    );
  }

  const loginPhone = signedInUser?.phone || profile.phone;
  const formattedPhone = formatPhone(loginPhone) || '—';
  const photoState = documentState(findDocument(docs, 'SELFIE')?.status);
  const photoMeta = PHOTO_STATUS[photoState];
  const localPhoto = readSubmittedPhoto('profile.photo');
  const remotePhoto =
    profile.selfieUrl && profile.selfieUrl !== failedPhotoUrl ? profile.selfieUrl : null;
  const photoUri = remotePhoto || localPhoto;

  const gender = picked ?? profile.gender;
  const genderChanged = picked !== null && picked !== profile.gender;
  const isLocked = (field: string) => profile.lockedFields.includes(field);
  const nameLocked = isLocked('first_name') || isLocked('last_name');
  const dobLocked = isLocked('date_of_birth');

  const openPhoto = () => router.push('/register-photo');
  const changePhoto = () => {
    if (photoState !== 'verified') return openPhoto();
    Alert.alert(
      'Change your photo?',
      'The new one has to be verified again. You may not be able to go online until it is.',
      [
        { text: t('common.cancel'), style: 'cancel' },
        { text: 'Change', onPress: openPhoto },
      ],
    );
  };

  const saveGender = () => {
    if (!picked) return;
    updateGender.mutate(picked, {
      onSuccess: () => setPicked(null),
      onError: (e) => Alert.alert('Could not save', getErrorMessage(e)),
    });
  };

  const startEmailEdit = () => {
    setEmailInput(profile.email || '');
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
    <SetupScreenLayout title={t('account.profile')} subtitle="Your personal details">
      <AppKeyboardAwareScrollView
        bottomOffset={40}
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 24 }}
        contentContainerClassName="gap-5 px-5 pt-5"
      >
        {/* Profile Photo (remote signed URL first, then local submitted fallback) */}
        <AppView className="items-center gap-2.5">
          {photoUri ? (
            <AppImage
              source={{ uri: photoUri }}
              contentFit="cover"
              onError={() => {
                if (remotePhoto && photoUri === remotePhoto) setFailedPhotoUrl(remotePhoto);
              }}
              className="size-28 rounded-full border-2 border-divider bg-surface-muted"
            />
          ) : (
            <Avatar name={profile.name} size="xl" />
          )}
          {profile.driverNumber ? (
            <AppText className="text-label-sm font-semibold text-muted">
              Partner ID: {profile.driverNumber}
            </AppText>
          ) : null}
          {photoMeta ? <StatusTag label={photoMeta.label} tone={photoMeta.tone} /> : null}
          <Button variant="outline" size="sm" label="Change photo" onPress={changePhoto} />
        </AppView>

        {/* Core Identity Details */}
        <AppView>
          <SectionLabel className="mb-2 px-1">Identity</SectionLabel>
          <AppView className="overflow-hidden rounded-3xl border border-divider bg-surface shadow-card-subtle">
            {profile.driverNumber ? (
              <DetailRow label="Partner ID" value={profile.driverNumber} />
            ) : null}
            <DetailRow
              label="Full name"
              value={profile.name || '—'}
              note={nameLocked ? 'Locked after your application was submitted' : undefined}
            />
            <DetailRow
              label="Date of birth"
              value={formatDate(profile.dob)}
              note={dobLocked ? 'Locked after your application was submitted' : undefined}
            />
            <DetailRow
              label={t('auth.phoneLabel')}
              value={formattedPhone}
              note="You log in with it"
              isLast={!profile.fleetMembership?.companyName}
            />
            {profile.fleetMembership?.companyName ? (
              <DetailRow
                label="Fleet partner"
                value={profile.fleetMembership.companyName}
                note={
                  profile.fleetMembership.status === 'REQUESTED'
                    ? 'Link request pending fleet owner approval'
                    : 'Active fleet membership'
                }
                isLast
              />
            ) : null}
          </AppView>
        </AppView>

        {/* Email & OTP Verification */}
        <AppView>
          <SectionLabel className="mb-2 px-1">Email</SectionLabel>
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
                  placeholder="name@example.com"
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

        {/* Gender */}
        <AppView className="gap-2.5">
          <SectionLabel className="mb-0 px-1">Gender</SectionLabel>
          <AppView row className="gap-2.5">
            {GENDERS.map((g) => (
              <ChoiceChip
                key={g.value}
                label={g.label}
                selected={gender === g.value}
                disabled={updateGender.isPending}
                accessibilityRole="radio"
                onPress={() => setPicked(g.value)}
                className="flex-1"
              />
            ))}
          </AppView>
          {genderChanged ? (
            <Button
              variant="primary"
              label={t('common.save')}
              loading={updateGender.isPending}
              onPress={saveGender}
            />
          ) : null}
        </AppView>
      </AppKeyboardAwareScrollView>
    </SetupScreenLayout>
  );
}
