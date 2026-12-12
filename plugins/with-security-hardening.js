// VAPT security hardening plugin for Ryno Driver:
// - Sets `android:allowBackup="false"` on `<application>` so encrypted MMKV stores, cached
//   registration drafts, and app state are never included in ADB or Android Auto Backups.
// - Intentionally preserves `SYSTEM_ALERT_WINDOW` (floating ride-offer bubble) and
//   `RECEIVE_BOOT_COMPLETED` (background GPS task persistence) which Driver App genuinely requires.
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

module.exports = function withSecurityHardening(config) {
  return withAndroidManifest(config, (mod) => {
    const mainApplication = AndroidConfig.Manifest.getMainApplicationOrThrow(mod.modResults);
    mainApplication.$['android:allowBackup'] = 'false';
    return mod;
  });
};
