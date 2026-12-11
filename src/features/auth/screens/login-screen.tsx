import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardController } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppKeyboardAwareScrollView,
  AppPressable,
  AppText,
  AppView,
  FocusAwareStatusBar,
  LanguagePill,
  LanguageSheet,
  TextField,
} from '@/components/ui';
import { useTranslation } from '@/lib/i18n';

import { HeroBanner } from '../components/hero-banner';
import { useLoginForm } from '../hooks/use-login-form';

export function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const form = useLoginForm();
  const [langSheetOpen, setLangSheetOpen] = useState(false);

  const handleSubmit = () => {
    void KeyboardController.dismiss();
    form.handleContinue();
  };

  return (
    <AppView className="flex-1 bg-canvas">
      <FocusAwareStatusBar />
      <AppKeyboardAwareScrollView
        // Keeps Continue (below the phone field) above the keyboard too.
        bottomOffset={96}
        contentContainerStyle={{
          paddingTop: Math.max(insets.top, 12) + 4,
          paddingBottom: Math.max(insets.bottom, 20) + 12,
        }}
      >
        {/* Top bar with RYNO Partner branding and 5-language selector before sign-in */}
        <AppView row className="items-center justify-between px-5 pb-2">
          <AppView row className="items-center gap-2">
            <AppView className="size-2.5 rounded-full bg-brand" />
            <AppText className="text-[15px] font-black tracking-tight text-foreground">
              RYNO Partner
            </AppText>
          </AppView>
          <LanguagePill onPress={() => setLangSheetOpen(true)} />
        </AppView>

        <HeroBanner />

        <AppView className="px-6 pb-4 pt-20">
          <AppText className="text-2xl font-bold text-foreground">{t('auth.welcomeTitle')}</AppText>
          <AppText className="mt-1 text-sm font-normal text-muted">
            {t('auth.welcomeSubtitle')}
          </AppText>

          <TextField
            variant="outlined"
            value={form.phone}
            onChangeText={form.handlePhoneChange}
            placeholder={t('auth.phonePlaceholder')}
            accessibilityLabel={t('auth.phoneLabel')}
            keyboardType="number-pad"
            autoComplete="tel"
            textContentType="telephoneNumber"
            leading={
              <AppView row className="mr-2 items-center gap-1.5">
                <AppText allowFontScaling={false} className="text-[18px]">
                  🇮🇳
                </AppText>
                <AppText className="text-[15px] font-bold text-foreground">+91</AppText>
              </AppView>
            }
            returnKeyType="done"
            onSubmitEditing={handleSubmit}
            error={form.validationError ?? undefined}
            hint={form.phoneHint ?? undefined}
            className="mt-4"
            inputClassName="text-[16px]"
          />

          <AppView className="mt-4">
            <AppPressable
              onPress={handleSubmit}
              disabled={!form.isPhoneValid || form.isLoading}
              pressScale={0.97}
              className={`w-full items-center justify-center rounded-2xl py-4 ${
                !form.isPhoneValid || form.isLoading
                  ? 'bg-neutral-300 opacity-60 dark:bg-neutral-700'
                  : 'bg-[#1A1A1A] shadow-sm active:bg-neutral-800 dark:bg-white'
              }`}
            >
              <AppText className="text-[16px] font-bold text-white dark:text-[#1A1A1A]">
                {form.isLoading ? t('auth.sendingOtp') : t('auth.sendOtp')}
              </AppText>
            </AppPressable>
          </AppView>

          {/* Clickable Partner Agreement link */}
          <AppView row className="mt-5 flex-wrap items-center justify-center gap-x-1">
            <AppText className="text-center text-[12px] text-muted">
              {t('auth.termsPrefix')}
            </AppText>
            <AppPressable
              onPress={() => {
                void KeyboardController.dismiss();
                router.push('/partner-agreement' as any);
              }}
              hitSlop={6}
              accessibilityRole="link"
            >
              <AppText className="text-[12px] font-bold text-brand underline">
                {t('auth.partnerAgreement')}
              </AppText>
            </AppPressable>
          </AppView>
        </AppView>
      </AppKeyboardAwareScrollView>

      <LanguageSheet visible={langSheetOpen} onClose={() => setLangSheetOpen(false)} />
    </AppView>
  );
}
