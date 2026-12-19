import '@/global.css';
// Registers the background location task before anything else runs.
import '@/lib/background-location';

import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { Stack, ThemeProvider } from 'expo-router';
import { useEffect, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppVersionGate } from '@/components/app-version-gate';
import { ResponsiveColumn } from '@/components/layout/responsive';
import { LocationPermissionGate } from '@/components/location-permission-gate';
import { AppAlertHost, useThemeConfig } from '@/components/ui';
import { hydrateAuth, refreshOnboardingStatus, useAuthStore } from '@/features/auth/use-auth-store';
import { loadSelectedTheme } from '@/hooks/use-selected-theme';
import { useStackAnimation } from '@/hooks/use-stack-animation';
import { useThemeColor } from '@/hooks/use-theme-color';
import { APIProvider } from '@/lib/api';
import { authApi } from '@/lib/api/auth';
import { loadSelectedLanguage } from '@/lib/i18n';
import {
  checkPushPermissionAndToken,
  requestPushPermissionAndToken,
  subscribePushTokenRefresh,
} from '@/lib/push-notifications';
import { hideSplashUnlessHeld } from '@/lib/splash';

export { ErrorBoundary } from 'expo-router';

loadSelectedTheme();
loadSelectedLanguage();
hydrateAuth();

/** Re-reads the onboarding status (one light request) on launch and on return to the app. */
function OnboardingStatusSync() {
  useEffect(() => {
    refreshOnboardingStatus();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refreshOnboardingStatus();
    });
    return () => sub.remove();
  }, []);
  return null;
}

/**
 * Keeps this device's FCM token registered with `PUT /auth/device` while signed in (§2.5).
 * Prompts at most once on mount; on `AppState` `'active'` resume, checks permission silently
 * and clears `push_token: null` on the backend whenever OS notification permission is denied/revoked.
 */
function PushTokenSync() {
  const isSignedIn = useAuthStore((s) => s.status === 'signIn');

  useEffect(() => {
    if (!isSignedIn) return;

    let cancelled = false;
    // `undefined` = not synced yet this session; `null` = explicitly cleared on server.
    let lastSyncedValue: string | null | undefined = undefined;
    let inFlightValue: string | null | undefined = undefined;
    let syncing = false;

    const registerDeviceToken = async (token: string | null) => {
      if (cancelled || token === lastSyncedValue || token === inFlightValue) return;
      inFlightValue = token;
      try {
        await authApi.registerDevice(token);
        if (!cancelled) lastSyncedValue = token;
      } catch {
        // Offline or server error: leave lastSyncedValue unchanged so the next foreground retries.
      } finally {
        if (inFlightValue === token) inFlightValue = undefined;
      }
    };

    const syncCurrentToken = async (allowPrompt: boolean) => {
      if (cancelled || syncing) return;
      syncing = true;
      try {
        const result = allowPrompt
          ? await requestPushPermissionAndToken()
          : await checkPushPermissionAndToken();
        if (cancelled) return;
        if (result.status === 'granted') {
          await registerDeviceToken(result.token);
        } else if (result.status === 'denied') {
          await registerDeviceToken(null);
        }
      } finally {
        syncing = false;
      }
    };

    void syncCurrentToken(true);
    const unsubscribeRefresh = subscribePushTokenRefresh((token) => {
      void registerDeviceToken(token);
    });
    const appStateSub = AppState.addEventListener('change', (state) => {
      // Never re-prompt on foreground resume: silently check permission & clear token if revoked.
      if (state === 'active') void syncCurrentToken(false);
    });

    return () => {
      cancelled = true;
      unsubscribeRefresh();
      appStateSub.remove();
    };
  }, [isSignedIn]);

  return null;
}

function Providers({ children }: { children: ReactNode }) {
  const navigationTheme = useThemeConfig();

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
        <SafeAreaProvider>
          <ThemeProvider value={navigationTheme}>
            <APIProvider>{children}</APIProvider>
          </ThemeProvider>
        </SafeAreaProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
  );
}

/** Map screens keep the map edge to edge on tablets and open foldables; every other route is centred. */
const FULL_WIDTH_ROUTES: ReadonlySet<string> = new Set(['active-delivery']);

export default function RootLayout() {
  const animation = useStackAnimation();
  const backgroundColor = useThemeColor('background');
  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });

  // Tab screens mount a commit after this layout, so wait a moment: Home can then ask to keep the
  // splash up while its profile loads (holdSplash) before this hides it.
  useEffect(() => {
    if (!fontsLoaded) return;
    const timer = setTimeout(hideSplashUnlessHeld, 400);
    return () => clearTimeout(timer);
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  return (
    <Providers>
      <Stack
        screenOptions={{ headerShown: false, animation }}
        screenLayout={({ route, children }) =>
          FULL_WIDTH_ROUTES.has(route.name) ? (
            <>{children}</>
          ) : (
            <ResponsiveColumn backgroundColor={backgroundColor}>{children}</ResponsiveColumn>
          )
        }
      >
        <Stack.Screen name="(auth)" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="wallet" />
        <Stack.Screen name="support" />
        <Stack.Screen name="support-chat" />
        <Stack.Screen name="support-tickets" />
        <Stack.Screen name="earnings" />
        <Stack.Screen name="rate-card" />
        <Stack.Screen name="daily-check" />
        <Stack.Screen name="delete-account" />
        <Stack.Screen name="partner-agreement" />
        <Stack.Screen name="incentives" />
        <Stack.Screen name="rewards" />
        <Stack.Screen name="refer" />
        <Stack.Screen name="trip-details" />
        <Stack.Screen name="incoming-job" />
        <Stack.Screen name="active-delivery" />
        <Stack.Screen name="pickup-verification" />
        <Stack.Screen name="drop-verification" />
        <Stack.Screen name="trip-complete" />
        <Stack.Screen name="customer-chat" />
        <Stack.Screen name="driver-profile" />
        <Stack.Screen name="my-profile" />
        <Stack.Screen name="driver-id-card" />
        <Stack.Screen name="setup-vehicle" />
        <Stack.Screen name="owner-permission" />
        <Stack.Screen name="setup-kyc" />
        <Stack.Screen name="setup-bank" />
        <Stack.Screen name="company-details" />
        <Stack.Screen name="add-driver" />
        <Stack.Screen name="vehicle-details" />
        <Stack.Screen name="fleet-drivers" />
        <Stack.Screen name="fleet-setup" />
        <Stack.Screen name="registration" />
        <Stack.Screen name="register-vehicle-type" />
        <Stack.Screen name="register-licence" />
        <Stack.Screen name="register-photo" />
        <Stack.Screen name="register-selfie" />
        <Stack.Screen name="register-identity" />
        <Stack.Screen name="register-permissions" />
      </Stack>
      <LocationPermissionGate />
      <AppVersionGate />
      <OnboardingStatusSync />
      <PushTokenSync />
      <AppAlertHost />
    </Providers>
  );
}
