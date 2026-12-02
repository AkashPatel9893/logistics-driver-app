// The window behind the app shows for a moment between the launch splash and the first screen.
// `backgroundColor` in app.config.ts sets its light colour; this sets the dark-mode one, so that
// moment matches the app background instead of flashing black or white.
const { AndroidConfig, withAndroidColorsNight } = require('expo/config-plugins');

module.exports = function withDarkWindowBackground(config, { color }) {
  return withAndroidColorsNight(config, (mod) => {
    mod.modResults = AndroidConfig.Colors.assignColorValue(mod.modResults, {
      name: 'activityBackground',
      value: color,
    });
    return mod;
  });
};
