import type { ExpoConfig, ConfigContext } from 'expo/config';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'Ryno Driver',
  slug: 'ryno-driver',
  version: '1.0.0',
  orientation: 'portrait',
  icon: './assets/images/icon.png',
  scheme: 'ryno-driver',
  userInterfaceStyle: 'automatic',
  // Window colour between the splash and the first screen (app background; dark one in the plugin).
  backgroundColor: '#f9f8f5',
  ios: {
    bundleIdentifier: 'com.ryno.driver.app',
    config: {
      googleMapsApiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY,
    },
    infoPlist: {
      // Lets the app check which navigation apps are installed (src/lib/navigation-apps.ts).
      LSApplicationQueriesSchemes: ['comgooglemaps', 'waze'],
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
    config: {
      googleMaps: {
        apiKey: process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY,
      },
    },
    // expo-task-manager persists the background location job across reboots;
    // SYSTEM_ALERT_WINDOW powers the floating bubble overlay while driving.
    permissions: [
      'android.permission.RECEIVE_BOOT_COMPLETED',
      'android.permission.SYSTEM_ALERT_WINDOW',
    ],
  },
  web: {
    output: 'static',
    favicon: './assets/images/favicon.png',
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        // Same colour as the app background, so the splash fades straight into the first screen.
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
    'expo-secure-store',
    [
      'expo-location',
      {
        locationWhenInUsePermission:
          'Ryno Driver uses your location to show nearby delivery requests and share your live position with the customer during a trip.',
        // Keeps location running while you're online and in another app (e.g. Google Maps).
        // iOS: background mode with the blue location pill. Android: a foreground
        // service with a persistent notification, which needs no "all the time" permission.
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
        // Photos are always taken with the camera; the app never reads the photo library.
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
        android: {
          // R8 code shrinking plus unused-resource removal for a smaller release APK.
          enableMinifyInReleaseBuilds: true,
          enableShrinkResourcesInReleaseBuilds: true,
          // Room instantiates WorkManager's generated database through reflection.
          extraProguardRules: `-keep class androidx.work.impl.WorkDatabase_Impl {
    public <init>();
}`,
        },
        ios: {
          deploymentTarget: '17.0',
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
