import * as SplashScreen from 'expo-splash-screen';

// Keep the native splash up until the first screen has drawn, so the app never shows a blank
// window between the splash and its first screen.
void SplashScreen.preventAutoHideAsync().catch(() => {});
SplashScreen.setOptions({ duration: 250, fade: true });

/** Never hold the splash longer than this, even when the first screen still waits on the network. */
const MAX_SPLASH_MS = 4000;

let hidden = false;
let held = false;

export function hideSplash(): void {
  if (hidden) return;
  hidden = true;
  void SplashScreen.hideAsync().catch(() => {});
}

/**
 * A first screen that would only show a spinner calls this (in an effect) to keep the splash up
 * until its data is in; it then calls hideSplash().
 */
export function holdSplash(): void {
  held = true;
}

/** Called by the root layout once the first screen has drawn. */
export function hideSplashUnlessHeld(): void {
  if (!held) hideSplash();
}

setTimeout(hideSplash, MAX_SPLASH_MS);
