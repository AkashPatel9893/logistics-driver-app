import { useCanGoBack, useRouter } from 'expo-router';
import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppPressable,
  AppScrollView,
  AppText,
  AppView,
  Button,
  FocusAwareStatusBar,
  RadioIndicator,
  ScreenHeader,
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
      <ScreenHeader
        title={t('auth.roleTitle')}
        onBack={canGoBack ? () => goBack(router) : undefined}
        variant="transparent"
      />

      <AppView
        style={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
        className="flex-1 justify-between px-5"
      >
        <AppScrollView showsVerticalScrollIndicator={false} contentContainerClassName="pb-6 pt-1">
          <AppText className="text-paragraph-md text-muted">{t('auth.roleSubtitle')}</AppText>

          <AppView className="mt-6 gap-4">
            {/* 1. Rider Card */}
            <AppPressable
              onPress={() => setSelectedRole('driver')}
              pressScale={0.98}
              accessibilityRole="radio"
              accessibilityState={{ selected: isRider, checked: isRider }}
              className={`rounded-2xl border-2 p-5 ${
                isRider
                  ? 'border-brand bg-surface shadow-card'
                  : 'border-divider bg-surface shadow-card-subtle active:bg-surface-muted'
              }`}
            >
              <AppView row className="items-center justify-between gap-3">
                <AppText className="flex-1 text-label-lg font-bold text-foreground">
                  {t('auth.roleDriverTitle')}
                </AppText>
                <RadioIndicator selected={isRider} />
              </AppView>
              <AppText className="mt-1.5 text-paragraph-sm text-muted">
                {t('auth.roleDriverDesc')}
              </AppText>
            </AppPressable>

            {/* 2. Owner of Multiple Vehicles (Fleet) Card */}
            <AppPressable
              onPress={() => setSelectedRole('owner')}
              pressScale={0.98}
              accessibilityRole="radio"
              accessibilityState={{ selected: isFleet, checked: isFleet }}
              className={`rounded-2xl border-2 p-5 ${
                isFleet
                  ? 'border-brand bg-surface shadow-card'
                  : 'border-divider bg-surface shadow-card-subtle active:bg-surface-muted'
              }`}
            >
              <AppView row className="items-center justify-between gap-3">
                <AppText className="flex-1 text-label-lg font-bold text-foreground">
                  {t('auth.roleFleetTitle')}
                </AppText>
                <RadioIndicator selected={isFleet} />
              </AppView>
              <AppText className="mt-1.5 text-paragraph-sm text-muted">
                {t('auth.roleFleetDesc')}
              </AppText>
            </AppPressable>
          </AppView>
        </AppScrollView>

        <AppView className="pt-3">
          <Button
            variant="primary"
            shape="rounded"
            size="lg"
            label={t('common.continue')}
            onPress={handleContinue}
          />
        </AppView>
      </AppView>
    </AppView>
  );
}
