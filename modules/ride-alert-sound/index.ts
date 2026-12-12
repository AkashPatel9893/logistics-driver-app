import { NativeModule, requireOptionalNativeModule } from 'expo';

declare class RideAlertSoundNativeModule extends NativeModule {
  play(priority: boolean, repeat: boolean): void;
  stop(): void;
}

const RideAlertSound = requireOptionalNativeModule<RideAlertSoundNativeModule>('RideAlertSound');

export const isRideAlertSoundNativeAvailable = RideAlertSound !== null;

export function playNativeRideAlert(priority = false, repeat = false): boolean {
  if (!RideAlertSound) return false;
  try {
    RideAlertSound.play(priority, repeat);
    return true;
  } catch {
    return false;
  }
}

export function stopNativeRideAlert(): void {
  try {
    RideAlertSound?.stop();
  } catch {
    // Ignore native cleanup errors.
  }
}
