import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { createMMKV, existsMMKV, type MMKV } from 'react-native-mmkv';

const STORAGE_ID = 'logistics_driver_app_storage';
const MMKV_KEY_ALIAS = 'ryno_driver_mmkv_key_v1';
const LEGACY_SECURE_TOKEN_KEY = 'auth_session_token';
const SECURE_STORE_SERVICE = 'com.ryno.driver.app.secure';

/**
 * URL-safe 64-character alphabet (`2^6` symbols -> zero modulo bias when indexing with `byte & 63`).
 * `react-native-mmkv` v4 enforces `encryptionKey.size() <= 32` UTF-8 bytes for `AES-256`
 * (`HybridMMKV.cpp`). A 32-character ASCII base64url key fills the entire 32-byte AES-256 key slot
 * with 192 bits of uniform entropy and zero risk of exceeding MMKV's 32-byte C++ limit.
 */
const KEY_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const MMKV_AES256_KEY_BYTES = 32;

const SECURE_STORE_OPTIONS: SecureStore.SecureStoreOptions = {
  keychainService: SECURE_STORE_SERVICE,
  // Driver App runs background GPS telemetry while the screen may be locked;
  // AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY keeps hardware protection & disables cloud/device backup
  // while allowing authenticated background location uploads after initial unlock.
  ...(SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY !== undefined
    ? { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }
    : {}),
};

/**
 * Reads `count` cryptographically secure random bytes.
 * Prefers `expo-crypto` (native OS CSPRNG via `SecRandomCopyBytes` / `SecureRandom`, loaded lazily
 * so pre-rebuild dev binaries without `ExpoCrypto` linked yet still boot), then Web Crypto, and
 * finally a mixed PRNG fallback for bare JS runtimes.
 */
function readRandomBytes(count: number): Uint8Array {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const expoCrypto = require('expo-crypto') as typeof import('expo-crypto');
    if (typeof expoCrypto.getRandomValues === 'function') {
      return expoCrypto.getRandomValues(new Uint8Array(count));
    }
    if (typeof expoCrypto.getRandomBytes === 'function') {
      const random = expoCrypto.getRandomBytes(count);
      if (random instanceof Uint8Array && random.length === count) return random;
    }
  } catch {
    // Older pre-rebuild binary without ExpoCrypto linked yet, or bare Node test runtime.
  }

  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.getRandomValues === 'function') {
    return webCrypto.getRandomValues(new Uint8Array(count));
  }

  // Fallback for bare JS engines lacking native & Web Crypto; never crashes on test runtimes.
  const bytes = new Uint8Array(count);
  let seed = (Date.now() ^ Math.floor((globalThis.performance?.now?.() ?? 0) * 1000)) >>> 0;
  for (let i = 0; i < bytes.length; i += 1) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const mixed = (seed >>> 16) ^ Math.floor(Math.random() * 256);
    bytes[i] = mixed & 0xff;
  }
  return bytes;
}

/** Generates a 32-byte (32 ASCII character) cryptographic key for MMKV AES-256 encryption. */
export function generateEncryptionKey(): string {
  const bytes = readRandomBytes(MMKV_AES256_KEY_BYTES);

  let key = '';
  for (let i = 0; i < bytes.length; i += 1) {
    key += KEY_ALPHABET[bytes[i] & 0x3f];
  }
  return key;
}

function isNativeSecureStoreAvailable(): boolean {
  if (Platform.OS === 'web') return false;
  return (
    typeof SecureStore.getItem === 'function' &&
    typeof SecureStore.setItem === 'function' &&
    typeof SecureStore.deleteItemAsync === 'function'
  );
}

function createMemoryMMKV(): MMKV {
  const memoryStore = new Map<string, string>();
  return {
    id: STORAGE_ID,
    length: 0,
    size: 0,
    byteSize: 0,
    isReadOnly: false,
    isEncrypted: false,
    getString: (key: string) => memoryStore.get(key),
    set: (key: string, value: string | boolean | number | ArrayBuffer) => {
      memoryStore.set(key, String(value));
    },
    remove: (key: string) => memoryStore.delete(key),
    clearAll: () => memoryStore.clear(),
    getAllKeys: () => Array.from(memoryStore.keys()),
    getBoolean: (key: string) => {
      const v = memoryStore.get(key);
      return v === undefined ? undefined : v === 'true';
    },
    getNumber: (key: string) => {
      const v = memoryStore.get(key);
      return v === undefined ? undefined : Number(v);
    },
    getBuffer: () => undefined,
    contains: (key: string) => memoryStore.has(key),
    addOnValueChangedListener: () => ({ remove: () => {} }),
    recrypt: () => {},
    encrypt: () => {},
    decrypt: () => {},
    trim: () => {},
    checkContentChanged: () => {},
    importAllFrom: () => 0,
  } as unknown as MMKV;
}

function initEncryptedStorage(): { instance: MMKV; encrypted: boolean } {
  if (Platform.OS === 'web' || !isNativeSecureStoreAvailable()) {
    return { instance: createMemoryMMKV(), encrypted: false };
  }

  try {
    const existingKey = SecureStore.getItem(MMKV_KEY_ALIAS, SECURE_STORE_OPTIONS);
    if (existingKey && existingKey.length > 0 && existingKey.length <= MMKV_AES256_KEY_BYTES) {
      const instance = createMMKV({
        id: STORAGE_ID,
        encryptionKey: existingKey,
        encryptionType: 'AES-256',
      });
      return { instance, encrypted: true };
    }

    const newKey = generateEncryptionKey();
    const hadLegacyStore = existsMMKV(STORAGE_ID);

    if (hadLegacyStore) {
      // Seamless upgrade: open the pre-existing unencrypted MMKV file, persist the new key in
      // hardware-backed SecureStore, then re-key MMKV in place so active drivers keep their cached
      // profile, registration drafts, language, and pending payout state without losing data.
      const legacy = createMMKV({ id: STORAGE_ID });
      SecureStore.setItem(MMKV_KEY_ALIAS, newKey, SECURE_STORE_OPTIONS);
      try {
        legacy.encrypt(newKey, 'AES-256');
      } catch (encryptError) {
        void SecureStore.deleteItemAsync(MMKV_KEY_ALIAS, SECURE_STORE_OPTIONS).catch(() => {});
        throw encryptError;
      }
      return { instance: legacy, encrypted: true };
    }

    SecureStore.setItem(MMKV_KEY_ALIAS, newKey, SECURE_STORE_OPTIONS);
    const instance = createMMKV({
      id: STORAGE_ID,
      encryptionKey: newKey,
      encryptionType: 'AES-256',
    });
    return { instance, encrypted: true };
  } catch {
    // Never fall back to unencrypted disk persistence on native; use volatile memory so Web, Node,
    // test runners, or broken keystore states never crash or leak plaintext to disk.
    return { instance: createMemoryMMKV(), encrypted: false };
  }
}

const initialized = initEncryptedStorage();

export const storage: MMKV = initialized.instance;

/** True when MMKV is backed by AES-256 encryption with a SecureStore-persisted key. */
export function isStorageEncrypted(): boolean {
  return initialized.encrypted;
}

export function getItem<T>(key: string): T | null {
  const value = storage.getString(key);
  return value ? JSON.parse(value) || null : null;
}

export async function setItem<T>(key: string, value: T): Promise<void> {
  storage.set(key, JSON.stringify(value));
}

export async function removeItem(key: string): Promise<void> {
  storage.remove(key);
}

export const kvStorage = {
  getString: (key: string): string | null => {
    try {
      return storage.getString(key) ?? null;
    } catch {
      return null;
    }
  },

  setString: (key: string, value: string): void => {
    try {
      storage.set(key, value);
    } catch {}
  },

  delete: (key: string): void => {
    try {
      storage.remove(key);
    } catch {}
  },

  getBoolean: (key: string): boolean | undefined => {
    try {
      return storage.getBoolean(key);
    } catch {
      return undefined;
    }
  },

  setBoolean: (key: string, value: boolean): void => {
    try {
      storage.set(key, value);
    } catch {}
  },

  getAllKeys: (): string[] => {
    try {
      return storage.getAllKeys();
    } catch {
      return [];
    }
  },

  clearAll: (): void => {
    try {
      storage.clearAll();
    } catch {}
  },
};

// Volatile JS-heap secret store used ONLY on Web / Node / tests where native Keychain/Keystore is
// unavailable. Native iOS/Android never fall back to plaintext disk or MMKV for auth tokens.
const memorySecrets = new Map<string, string>();
const secretWriteSeq = new Map<string, number>();
const pendingSecretDeletes = new Map<string, Promise<void>>();

function bumpSecretSeq(key: string): number {
  const next = (secretWriteSeq.get(key) ?? 0) + 1;
  secretWriteSeq.set(key, next);
  return next;
}

/**
 * Hardware-backed credential storage powered by `expo-secure-store` (iOS Keychain / Android
 * Keystore) with zero plaintext disk fallback.
 */
export const secureStorage = {
  /** Synchronously reads a secret from hardware-backed SecureStore (or volatile memory on Web/tests). */
  getItemSync: (key: string): string | null => {
    if (!isNativeSecureStoreAvailable()) {
      return memorySecrets.get(key) ?? null;
    }
    try {
      const value = SecureStore.getItem(key, SECURE_STORE_OPTIONS);
      return value && value.length > 0 ? value : null;
    } catch {
      return memorySecrets.get(key) ?? null;
    }
  },

  /** Synchronously persists a secret in hardware-backed SecureStore (never plaintext MMKV). */
  setItemSync: (key: string, value: string): boolean => {
    const seq = bumpSecretSeq(key);
    if (!isNativeSecureStoreAvailable()) {
      memorySecrets.set(key, value);
      return true;
    }
    try {
      SecureStore.setItem(key, value, SECURE_STORE_OPTIONS);
      memorySecrets.delete(key);
      // Guard against a rapid sign-out -> sign-in racing an in-flight native deleteItemAsync.
      const inflightDelete = pendingSecretDeletes.get(key);
      if (inflightDelete) {
        void inflightDelete.finally(() => {
          if (secretWriteSeq.get(key) === seq) {
            try {
              SecureStore.setItem(key, value, SECURE_STORE_OPTIONS);
            } catch {}
          }
        });
      }
      return true;
    } catch {
      // Keep only in volatile memory for the active session; never write plaintext to disk.
      memorySecrets.set(key, value);
      return false;
    }
  },

  /** Synchronously wipes a secret from memory & Keychain/Keystore, then removes the native entry. */
  removeItemSync: (key: string): void => {
    bumpSecretSeq(key);
    memorySecrets.delete(key);
    if (!isNativeSecureStoreAvailable()) return;
    try {
      // Overwrite synchronously first so an immediate process kill never leaves a token behind.
      SecureStore.setItem(key, '', SECURE_STORE_OPTIONS);
    } catch {}
    const deletion = SecureStore.deleteItemAsync(key, SECURE_STORE_OPTIONS).catch(() => {});
    pendingSecretDeletes.set(key, deletion);
    void deletion.finally(() => {
      if (pendingSecretDeletes.get(key) === deletion) {
        pendingSecretDeletes.delete(key);
      }
    });
  },

  setToken: async (token: string): Promise<void> => {
    bumpSecretSeq(LEGACY_SECURE_TOKEN_KEY);
    if (!isNativeSecureStoreAvailable()) {
      memorySecrets.set(LEGACY_SECURE_TOKEN_KEY, token);
      return;
    }
    try {
      await SecureStore.setItemAsync(LEGACY_SECURE_TOKEN_KEY, token, SECURE_STORE_OPTIONS);
      memorySecrets.delete(LEGACY_SECURE_TOKEN_KEY);
    } catch {
      memorySecrets.set(LEGACY_SECURE_TOKEN_KEY, token);
    }
  },

  getToken: async (): Promise<string | null> => {
    if (!isNativeSecureStoreAvailable()) {
      return memorySecrets.get(LEGACY_SECURE_TOKEN_KEY) ?? null;
    }
    try {
      const value = await SecureStore.getItemAsync(LEGACY_SECURE_TOKEN_KEY, SECURE_STORE_OPTIONS);
      return value && value.length > 0 ? value : null;
    } catch {
      return memorySecrets.get(LEGACY_SECURE_TOKEN_KEY) ?? null;
    }
  },

  removeToken: async (): Promise<void> => {
    bumpSecretSeq(LEGACY_SECURE_TOKEN_KEY);
    memorySecrets.delete(LEGACY_SECURE_TOKEN_KEY);
    if (!isNativeSecureStoreAvailable()) return;
    try {
      await SecureStore.deleteItemAsync(LEGACY_SECURE_TOKEN_KEY, SECURE_STORE_OPTIONS);
    } catch {}
  },
};

export const STORAGE_KEYS = {
  CACHED_EMAIL: 'cached_email_address',
  CACHED_PHONE: 'cached_phone_number',
  LANGUAGE_CODE: 'selected_language_code',
  SELECTED_THEME: 'selected_theme',
  IS_FIRST_TIME: 'IS_FIRST_TIME',
  /** Legacy MMKV token key — migrated to hardware-backed SecureStore and purged on read/write. */
  TOKEN: 'auth_token',
  USER: 'auth_user',
  DASHBOARD_ROLE: 'dashboard_role',
  OFFER_SOUND_ENABLED: 'offer_sound_enabled',
} as const;
