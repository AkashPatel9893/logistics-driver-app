import type { ExpoConfig, ConfigContext } from 'expo/config';

declare const __dirname: string;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const fs = require('node:fs') as { existsSync: (filePath: string) => boolean };
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require('node:path') as { join: (...paths: string[]) => string };

const hasIosGoogleServicesFile = fs.existsSync(path.join(__dirname, 'GoogleService-Info.plist'));

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Ryno Driver',
  slug: 'ryno-driver',
  version: '1.0.0',
  platforms: ['ios', 'android'],
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'ryno-driver',
  userInterfaceStyle: 'automatic',
  backgroundColor: '#f9f8f5',
  ios: {
    bundleIdentifier: 'com.ryno.driver.app',
    deploymentTarget: '17.0',
    ...(hasIosGoogleServicesFile ? { googleServicesFile: './GoogleService-Info.plist' } : {}),
    infoPlist: {
      LSApplicationQueriesSchemes: ['comgooglemaps', 'waze'],
      UIBackgroundModes: ['remote-notification'],
    },
  },
  android: {
    package: 'com.ryno.driver.app',
    googleServicesFile: './google-services.json',
    adaptiveIcon: {
      backgroundColor: '#FFFFFF',
      foregroundImage: './assets/images/android-icon-foreground.png',
    },
    predictiveBackGestureEnabled: false,
    permissions: [
      'android.permission.RECEIVE_BOOT_COMPLETED',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ],
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        image: './assets/images/icon.png',
        imageWidth: 120,
        resizeMode: 'contain',
        backgroundColor: '#f9f8f5',
        dark: { image: './assets/images/icon.png', backgroundColor: '#0a0a0a' },
      },
    ],
    ['./plugins/with-dark-window-background', { color: '#0a0a0a' }],
    './plugins/with-android-config-changes',
    './plugins/with-security-hardening',
    ...(hasIosGoogleServicesFile
      ? ['@react-native-firebase/app', '@react-native-firebase/messaging']
      : ['./plugins/with-firebase-android-only']),
    'expo-secure-store',
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'Ryno Driver uses your location to show nearby delivery requests and share your live position with the customer during a trip.',
        isIosBackgroundLocationEnabled: true,
        isAndroidForegroundServiceEnabled: true,
        isAndroidBackgroundLocationEnabled: false,
      },
    ],
    [
      'expo-image-picker',
      {
        cameraPermission:
          'Ryno Driver uses the camera to photograph parcels at pickup and drop, your vehicle and your documents.',
        photosPermission: false,
        microphonePermission: false,
      },
    ],
    [
      'expo-camera',
      {
        cameraPermission:
          'Ryno Driver uses the camera to photograph parcels at pickup and drop, your vehicle and your documents.',
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
    [
      'react-native-maps',
      {
        iosGoogleMapsApiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY,
        androidGoogleMapsApiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY,
      },
    ],
    [
      'expo-build-properties',
      {
        ios: {
          useFrameworks: 'static',
          forceStaticLinking: ['RNFBApp', 'RNFBMessaging'],
        },
        android: {
          enableMinifyInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
          extraProguardRules: `-keep class androidx.work.impl.WorkDatabase_Impl {
    public <init>();
}`,
        },
      },
    ],
    [
      'expo-font',
      {
        ios: {
          fonts: [
            'node_modules/@expo-google-fonts/plus-jakarta-sans/400Regular/PlusJakartaSans_400Regular.ttf',
            'node_modules/@expo-google-fonts/plus-jakarta-sans/500Medium/PlusJakartaSans_500Medium.ttf',
            'node_modules/@expo-google-fonts/plus-jakarta-sans/600SemiBold/PlusJakartaSans_600SemiBold.ttf',
            'node_modules/@expo-google-fonts/plus-jakarta-sans/700Bold/PlusJakartaSans_700Bold.ttf',
            'node_modules/@expo-google-fonts/plus-jakarta-sans/800ExtraBold/PlusJakartaSans_800ExtraBold.ttf',
          ],
        },
        android: {
          fonts: [
            {
              fontFamily: 'Plus Jakarta Sans',
              fontDefinitions: [
                {
                  path: 'node_modules/@expo-google-fonts/plus-jakarta-sans/400Regular/PlusJakartaSans_400Regular.ttf',
                  weight: 400,
                },
                {
                  path: 'node_modules/@expo-google-fonts/plus-jakarta-sans/500Medium/PlusJakartaSans_500Medium.ttf',
                  weight: 500,
                },
                {
                  path: 'node_modules/@expo-google-fonts/plus-jakarta-sans/600SemiBold/PlusJakartaSans_600SemiBold.ttf',
                  weight: 600,
                },
                {
                  path: 'node_modules/@expo-google-fonts/plus-jakarta-sans/700Bold/PlusJakartaSans_700Bold.ttf',
                  weight: 700,
                },
                {
                  path: 'node_modules/@expo-google-fonts/plus-jakarta-sans/800ExtraBold/PlusJakartaSans_800ExtraBold.ttf',
                  weight: 800,
                },
              ],
            },
          ],
        },
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
    reactCompiler: true,
  },
});
