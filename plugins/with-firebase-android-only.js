const path = require('node:path');
const { withPlugins } = require('expo/config-plugins');

const appPkgDir = path.dirname(require.resolve('@react-native-firebase/app/package.json'));
const android = require(path.join(appPkgDir, 'plugin/build/android'));

/**
 * Runs only the Android part of `@react-native-firebase/app` when iOS
 * `GoogleService-Info.plist` is not present yet, so `expo prebuild --platform ios`
 * succeeds without throwing while Android FCM stays fully configured.
 */
function withFirebaseAndroidOnly(config) {
  return withPlugins(config, [
    android.withBuildscriptDependency,
    android.withApplyGoogleServicesPlugin,
    android.withCopyAndroidGoogleServices,
  ]);
}

module.exports = withFirebaseAndroidOnly;
