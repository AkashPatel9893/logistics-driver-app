import { useCanGoBack, useRouter } from 'expo-router';
import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppPressable,
  AppScrollView,
  AppText,
  AppView,
  FocusAwareStatusBar,
  Icon,
  LiquidGlassBackButton,
} from '@/components/ui';
import { switchDashboardRole } from '@/features/fleet/switch-role';
import { useFleetStore } from '@/features/fleet/use-fleet-store';
import { goBack } from '@/lib/go-back';
import { useTranslation } from '@/lib/i18n';

export type RoleType = 'driver' | 'owner';

export function ChooseRoleScreen() {
  const router = useRouter();
  // This screen's own stack: no back button when it is the first screen (e.g. after a restart).
  const canGoBack = useCanGoBack();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const currentRole = useFleetStore((s) => s.dashboardRole);

  const [selectedRole, setSelectedRole] = useState<RoleType>(currentRole || 'driver');

  const handleContinue = () => {
    switchDashboardRole(selectedRole);

    if (selectedRole === 'driver') {
      // Rider: vehicle type first, then driver details.
      router.push('/(auth)/select-vehicle');
    } else {
      // Fleet: owner profile and company details on the sign-up screen (creates the profile too).
      router.push('/(auth)/onboarding');
    }
  };

  const isRider = selectedRole === 'driver';
  const isFleet = selectedRole === 'owner';

  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />
      <AppView
        style={{
          paddingTop: Math.max(insets.top, 12) + 4,
          paddingBottom: Math.max(insets.bottom, 16) + 8,
        }}
        className="flex-1 justify-between px-6"
      >
        <AppScrollView showsVerticalScrollIndicator={false} contentContainerClassName="pb-6">
          {/* Header with back button */}
          <AppView row className="mb-2 min-h-[48px] items-center gap-3">
            {canGoBack ? <LiquidGlassBackButton onPress={() => goBack(router)} /> : null}
            <AppText className="flex-1 text-[22px] font-black text-foreground">
              {t('auth.roleTitle')}
            </AppText>
          </AppView>

          {/* Subtitle */}
          <AppText className="mt-2 text-[15px] leading-5 text-muted">
            {t('auth.roleSubtitle')}
          </AppText>

          {/* Role Cards List */}
          <AppView className="mt-6 gap-4">
            {/* 1. Rider Card */}
            <AppPressable
              onPress={() => setSelectedRole('driver')}
              pressScale={0.98}
              accessibilityRole="radio"
              accessibilityState={{ selected: isRider }}
              className={`rounded-[18px] border-2 p-5 shadow-sm transition-colors ${
                isRider
                  ? 'border-[#FF5722] bg-card'
                  : 'border-border/80 bg-card active:bg-neutral-100 dark:active:bg-neutral-800'
              }`}
            >
              <AppView row className="items-center justify-between">
                <AppText className="text-[18px] font-black text-foreground">
                  {t('auth.roleDriverTitle')}
                </AppText>
                {isRider ? <Icon name="check" size={18} tone="brand" /> : null}
              </AppView>
              <AppText className="mt-1.5 text-[13px] leading-5 text-muted">
                {t('auth.roleDriverDesc')}
              </AppText>
            </AppPressable>

            {/* 2. Owner of Multiple Vehicles (Fleet) Card */}
            <AppPressable
              onPress={() => setSelectedRole('owner')}
              pressScale={0.98}
              accessibilityRole="radio"
              accessibilityState={{ selected: isFleet }}
              className={`rounded-[18px] border-2 p-5 shadow-sm transition-colors ${
                isFleet
                  ? 'border-[#FF5722] bg-card'
                  : 'border-border/80 bg-card active:bg-neutral-100 dark:active:bg-neutral-800'
              }`}
            >
              <AppView row className="items-center justify-between">
                <AppText className="text-[17px] font-black text-foreground">
                  {t('auth.roleFleetTitle')}
                </AppText>
                {isFleet ? <Icon name="check" size={18} tone="brand" /> : null}
              </AppView>
              <AppText className="mt-1.5 text-[13px] leading-5 text-muted">
                {t('auth.roleFleetDesc')}
              </AppText>
            </AppPressable>
          </AppView>
        </AppScrollView>

        {/* Bottom Button */}
        <AppView className="pt-3">
          <AppPressable
            onPress={handleContinue}
            pressScale={0.97}
            className="w-full items-center justify-center rounded-2xl bg-[#1A1A1A] py-4 shadow-sm dark:bg-white"
          >
            <AppText className="text-[16px] font-bold text-white dark:text-[#1A1A1A]">
              {t('common.continue')}
            </AppText>
          </AppPressable>
        </AppView>
      </AppView>
    </AppView>
  );
}
