import { KeyboardController } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppKeyboardAwareScrollView,
  AppPressable,
  AppText,
  AppView,
  Button,
  FocusAwareStatusBar,
  OtpInput,
  ScreenHeader,
} from '@/components/ui';
import { formatPhone } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

import { useOtpVerification } from '../hooks/use-otp-verification';

interface ResendCodeProps {
  secondsLeft: number;
  isResending: boolean;
  onResend: () => void;
}

function ResendCode({ secondsLeft, isResending, onResend }: ResendCodeProps) {
  const { t } = useTranslation();
  return (
    <AppView row className="mt-7 justify-center">
      {secondsLeft > 0 ? (
        <AppText className="text-label-xs font-semibold text-brand">
          {t('auth.resendIn', { seconds: String(secondsLeft).padStart(2, '0') })}
        </AppText>
      ) : (
        <AppPressable onPress={onResend} disabled={isResending} hitSlop={8}>
          <AppText className="text-label-xs font-bold text-brand underline">
            {t('auth.resendNow')}
          </AppText>
        </AppPressable>
      )}
    </AppView>
  );
}

export function OtpVerificationScreen() {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const otp = useOtpVerification();

  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />
      <ScreenHeader title={t('auth.otpTitle')} onBack={otp.navigateBack} variant="transparent" />

      <AppKeyboardAwareScrollView
        contentContainerStyle={{
          paddingBottom: Math.max(insets.bottom, 20) + 16,
        }}
        contentContainerClassName="px-6 pt-2"
      >
        <AppText className="text-paragraph-md text-muted">
          {t('auth.otpSubtitle', {
            length: otp.otpLength,
            phone: formatPhone(otp.phone) || `+91 ${otp.phone}`,
          })}
        </AppText>

        <AppView className="mt-8 items-center">
          <OtpInput
            length={otp.otpLength}
            value={otp.code}
            onChange={otp.handleCodeChange}
            onComplete={otp.handleVerify}
          />
          {otp.validationError ? (
            <AppText className="mt-2 text-label-xs font-medium text-danger">
              {otp.validationError}
            </AppText>
          ) : null}
          <ResendCode
            secondsLeft={otp.secondsLeft}
            isResending={otp.isResending}
            onResend={otp.handleResend}
          />
        </AppView>

        <AppView className="mt-9">
          <Button
            variant="primary"
            shape="rounded"
            size="lg"
            label={otp.isVerifying ? t('common.loading') : t('auth.verifyOtp')}
            onPress={() => {
              void KeyboardController.dismiss();
              otp.handleVerify();
            }}
            disabled={otp.code.length < otp.otpLength}
            loading={otp.isVerifying}
          />
          <AppPressable
            onPress={otp.navigateBack}
            className="mt-4 min-h-11 items-center justify-center py-2"
          >
            <AppText className="text-label-sm font-semibold text-muted">
              {t('auth.editPhone')}
            </AppText>
          </AppPressable>
        </AppView>
      </AppKeyboardAwareScrollView>
    </AppView>
  );
}
