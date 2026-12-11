import { KeyboardController } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppKeyboardAwareScrollView,
  AppPressable,
  AppText,
  AppView,
  FocusAwareStatusBar,
  LiquidGlassBackButton,
  OtpInput,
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
        <AppText className="text-xs font-semibold text-brand">
          {t('auth.resendIn', { seconds: String(secondsLeft).padStart(2, '0') })}
        </AppText>
      ) : (
        <AppPressable onPress={onResend} disabled={isResending}>
          <AppText className="text-xs font-bold text-brand underline">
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
    <AppView className="flex-1 bg-canvas">
      <FocusAwareStatusBar />
      <AppKeyboardAwareScrollView
        contentContainerStyle={{
          paddingTop: Math.max(insets.top, 12) + 4,
          paddingBottom: Math.max(insets.bottom, 20) + 16,
        }}
        contentContainerClassName="px-6 pt-3"
      >
        <AppView row className="min-h-[54px] items-center gap-3">
          <LiquidGlassBackButton onPress={otp.navigateBack} />
          <AppText accessibilityRole="header" className="text-[22px] font-bold text-foreground">
            {t('auth.otpTitle')}
          </AppText>
        </AppView>

        <AppView className="mt-4">
          <AppText className="text-[15px] leading-6 text-muted">
            {t('auth.otpSubtitle', {
              length: otp.otpLength,
              phone: formatPhone(otp.phone) || `+91 ${otp.phone}`,
            })}
          </AppText>
        </AppView>

        <AppView className="mt-8 items-center">
          <OtpInput
            length={otp.otpLength}
            value={otp.code}
            onChange={otp.handleCodeChange}
            onComplete={otp.handleVerify}
          />
          {otp.validationError ? (
            <AppText className="mt-1 text-xs font-medium text-error">{otp.validationError}</AppText>
          ) : null}
          <ResendCode
            secondsLeft={otp.secondsLeft}
            isResending={otp.isResending}
            onResend={otp.handleResend}
          />
        </AppView>

        <AppView className="mt-9">
          <AppPressable
            onPress={() => {
              void KeyboardController.dismiss();
              otp.handleVerify();
            }}
            disabled={otp.code.length < otp.otpLength || otp.isVerifying}
            pressScale={0.97}
            className={`w-full items-center justify-center rounded-2xl py-4 ${
              otp.code.length < otp.otpLength || otp.isVerifying
                ? 'bg-neutral-300 opacity-60 dark:bg-neutral-700'
                : 'bg-[#1A1A1A] shadow-sm active:bg-neutral-800 dark:bg-white'
            }`}
          >
            <AppText className="text-[16px] font-bold text-white dark:text-[#1A1A1A]">
              {otp.isVerifying ? t('common.loading') : t('auth.verifyOtp')}
            </AppText>
          </AppPressable>
          <AppPressable
            onPress={otp.navigateBack}
            className="mt-5 items-center justify-center py-3"
          >
            <AppText className="text-sm font-medium text-muted">{t('auth.editPhone')}</AppText>
          </AppPressable>
        </AppView>
      </AppKeyboardAwareScrollView>
    </AppView>
  );
}
