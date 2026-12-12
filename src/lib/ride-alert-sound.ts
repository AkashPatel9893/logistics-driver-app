import { Vibration } from 'react-native';

import {
  isRideAlertSoundNativeAvailable,
  playNativeRideAlert,
  stopNativeRideAlert,
} from '../../modules/ride-alert-sound';
import { haptics } from '@/lib/haptics';
import { kvStorage, STORAGE_KEYS } from '@/lib/storage';

export interface RideAlertOptions {
  /** Priority booking uses an urgent double-chime cadence. */
  priority?: boolean;
  /** Repeat the chime periodically while an offer awaits response (auto-stops after ~15s). */
  repeat?: boolean;
}

/** Whether audible incoming-ride chimes are enabled on this phone (default true). */
export function isRideAlertSoundEnabled(): boolean {
  const stored = kvStorage.getBoolean(STORAGE_KEYS.OFFER_SOUND_ENABLED);
  return stored ?? true;
}

export function setRideAlertSoundEnabled(enabled: boolean): void {
  kvStorage.setBoolean(STORAGE_KEYS.OFFER_SOUND_ENABLED, enabled);
  if (!enabled) stopRideAlert();
}

export const hasNativeRideAlertAudio = isRideAlertSoundNativeAvailable;

let hapticPulseTimer: ReturnType<typeof setInterval> | null = null;
let lastPlayedAt = 0;

function clearHapticFallback() {
  if (hapticPulseTimer) {
    clearInterval(hapticPulseTimer);
    hapticPulseTimer = null;
  }
  try {
    Vibration.cancel();
  } catch {
    // Ignore on platforms without vibration permission.
  }
}

/**
 * Plays the Ryno incoming-ride bell chime + distinct vibration pattern when a new offer arrives.
 * Safe on both newly built native binaries (full synthesized chime) and older dev APKs (falls back
 * cleanly to rhythmic haptic + vibration pulses without throwing).
 */
export function playRideAlert(options?: RideAlertOptions): void {
  const priority = Boolean(options?.priority);
  const repeat = Boolean(options?.repeat);

  // Deduplicate simultaneous triggers from SSE + query effect + IncomingJobScreen.
  const now = Date.now();
  if (now - lastPlayedAt < 700) return;
  lastPlayedAt = now;

  clearHapticFallback();
  haptics.success();
  try {
    Vibration.vibrate(priority ? [0, 220, 120, 220, 120, 300] : [0, 240, 140, 240]);
  } catch {
    // Ignore if vibration is unavailable.
  }

  if (!isRideAlertSoundEnabled()) return;

  const playedNative = playNativeRideAlert(priority, repeat);
  if (!playedNative && repeat) {
    // Rhythmic haptic pulse fallback when running JS against a pre-rebuild APK.
    let remaining = 4;
    hapticPulseTimer = setInterval(() => {
      remaining -= 1;
      if (remaining <= 0) {
        clearHapticFallback();
        return;
      }
      haptics.tap();
    }, 2_200);
  }
}

/** Immediately silences any active incoming-ride chime (call on accept, decline, expire, unmount). */
export function stopRideAlert(): void {
  clearHapticFallback();
  stopNativeRideAlert();
}

/** Plays a single preview chime (used by the "Test sound" button on Account). */
export function playTestRideAlert(): void {
  clearHapticFallback();
  haptics.success();
  try {
    Vibration.vibrate([0, 140, 90, 180]);
  } catch {
    // Ignore.
  }
  playNativeRideAlert(false, false);
}
