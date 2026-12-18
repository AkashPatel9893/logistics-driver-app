import { PermissionsAndroid, Platform } from 'react-native';

type MessagingModule = typeof import('@react-native-firebase/messaging');
type MessagingInstance = ReturnType<MessagingModule['getMessaging']>;

const MAX_PUSH_TOKEN_LENGTH = 512;

let cachedModule: MessagingModule | null | undefined;
let cachedToken: string | null = null;

function normalizeToken(token: string | null | undefined): string | null {
  const trimmed = token?.trim();
  if (!trimmed || trimmed.length > MAX_PUSH_TOKEN_LENGTH) return null;
  return trimmed;
}

/**
 * Loads `@react-native-firebase/messaging` lazily so older dev client binaries
 * built before `RNFBApp`/`RNFBMessaging` were linked degrade gracefully instead of crashing.
 */
function loadMessagingModule(): MessagingModule | null {
  if (cachedModule !== undefined) return cachedModule;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cachedModule = require('@react-native-firebase/messaging') as MessagingModule;
  } catch {
    cachedModule = null;
  }
  return cachedModule;
}

function getSafeMessaging(): { mod: MessagingModule; messaging: MessagingInstance } | null {
  const mod = loadMessagingModule();
  if (!mod) return null;
  try {
    return { mod, messaging: mod.getMessaging() };
  } catch {
    return null;
  }
}

/** Last FCM token observed in this process, if any. */
export function getCachedPushToken(): string | null {
  return cachedToken;
}

/**
 * Best-effort, non-prompting FCM token lookup for `POST /auth/otp/verify`.
 * Never blocks login for long and returns `null` if permissions/native modules are unavailable.
 */
export async function getPushTokenIfAvailable(timeoutMs = 1500): Promise<string | null> {
  if (cachedToken) return cachedToken;

  const ctx = getSafeMessaging();
  if (!ctx) return null;

  try {
    if (Platform.OS === 'ios') {
      const authStatus = await ctx.mod.hasPermission(ctx.messaging);
      const authorized =
        authStatus === ctx.mod.AuthorizationStatus.AUTHORIZED ||
        authStatus === ctx.mod.AuthorizationStatus.PROVISIONAL;
      if (!authorized || !ctx.mod.isDeviceRegisteredForRemoteMessages(ctx.messaging)) {
        return null;
      }
    }

    const tokenPromise = ctx.mod
      .getToken(ctx.messaging)
      .then((raw) => normalizeToken(raw))
      .catch(() => null);

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeoutPromise = new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), timeoutMs);
    });

    const token = await Promise.race([tokenPromise, timeoutPromise]);
    if (timer) clearTimeout(timer);
    if (token) cachedToken = token;
    return token;
  } catch {
    return null;
  }
}

/**
 * Requests OS notification permission when needed (Android 13+ `POST_NOTIFICATIONS`,
 * iOS `requestPermission` + `registerDeviceForRemoteMessages`) and returns the FCM token.
 */
export async function requestPushToken(): Promise<string | null> {
  const ctx = getSafeMessaging();
  if (!ctx) return null;

  try {
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      const permission = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
      if (permission) {
        try {
          await PermissionsAndroid.request(permission);
        } catch {
          // Permission dialog failed or unavailable; continue best-effort token lookup.
        }
      }
    } else if (Platform.OS === 'ios') {
      const authStatus = await ctx.mod.requestPermission(ctx.messaging);
      const authorized =
        authStatus === ctx.mod.AuthorizationStatus.AUTHORIZED ||
        authStatus === ctx.mod.AuthorizationStatus.PROVISIONAL;
      if (!authorized) return null;

      if (!ctx.mod.isDeviceRegisteredForRemoteMessages(ctx.messaging)) {
        await ctx.mod.registerDeviceForRemoteMessages(ctx.messaging);
      }
    }

    const token = normalizeToken(await ctx.mod.getToken(ctx.messaging));
    if (token) cachedToken = token;
    return token;
  } catch {
    return null;
  }
}

/**
 * Subscribes to FCM token rotation events. Returns an unsubscribe callback (no-op if unavailable).
 */
export function subscribePushTokenRefresh(onToken: (token: string) => void): () => void {
  const ctx = getSafeMessaging();
  if (!ctx) return () => {};

  try {
    return ctx.mod.onTokenRefresh(ctx.messaging, (rawToken) => {
      const token = normalizeToken(rawToken);
      if (!token) return;
      cachedToken = token;
      onToken(token);
    });
  } catch {
    return () => {};
  }
}
