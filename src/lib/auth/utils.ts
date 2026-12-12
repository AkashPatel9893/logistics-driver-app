import type { User } from '../api/models';
import { kvStorage, secureStorage, STORAGE_KEYS } from '../storage';

export type TokenType = {
  accessToken: string;
  refreshToken: string;
};

const SECURE_TOKEN_KEY = 'ryno_driver_auth_token_v1';

let sessionVersion = 0;
// `undefined` = not yet loaded from SecureStore; `null` = signed out / absent.
let cachedToken: TokenType | null | undefined;

function parseToken(raw: string | null): TokenType | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<TokenType> | null;
    if (
      parsed &&
      typeof parsed.accessToken === 'string' &&
      parsed.accessToken.length > 0 &&
      typeof parsed.refreshToken === 'string' &&
      parsed.refreshToken.length > 0
    ) {
      return { accessToken: parsed.accessToken, refreshToken: parsed.refreshToken };
    }
    return null;
  } catch {
    return null;
  }
}

/** Changes whenever a session is started or ended, but not when its token is refreshed. */
export const getSessionVersion = (): number => sessionVersion;

export const setToken = (value: TokenType): void => {
  sessionVersion += 1;
  cachedToken = value;
  secureStorage.setItemSync(SECURE_TOKEN_KEY, JSON.stringify(value));
  // Ensure no legacy token key lingers in MMKV.
  kvStorage.delete(STORAGE_KEYS.TOKEN);
};

/** Store refreshed credentials only while the originating session is still active. */
export const setRefreshedToken = (value: TokenType, version: number): boolean => {
  if (version !== sessionVersion) return false;
  cachedToken = value;
  secureStorage.setItemSync(SECURE_TOKEN_KEY, JSON.stringify(value));
  kvStorage.delete(STORAGE_KEYS.TOKEN);
  return true;
};

export const getToken = (): TokenType | null => {
  if (cachedToken !== undefined) return cachedToken;

  const stored = parseToken(secureStorage.getItemSync(SECURE_TOKEN_KEY));
  if (stored) {
    cachedToken = stored;
    if (kvStorage.getString(STORAGE_KEYS.TOKEN) !== null) {
      kvStorage.delete(STORAGE_KEYS.TOKEN);
    }
    return stored;
  }

  // One-time seamless migration from legacy MMKV token storage into hardware-backed SecureStore
  // so already signed-in drivers stay authenticated after upgrading.
  const legacyRaw = kvStorage.getString(STORAGE_KEYS.TOKEN);
  const legacyToken = parseToken(legacyRaw);
  if (legacyToken) {
    secureStorage.setItemSync(SECURE_TOKEN_KEY, JSON.stringify(legacyToken));
    kvStorage.delete(STORAGE_KEYS.TOKEN);
    cachedToken = legacyToken;
    return legacyToken;
  }
  if (legacyRaw !== null) {
    kvStorage.delete(STORAGE_KEYS.TOKEN);
  }

  cachedToken = null;
  return null;
};

export const removeToken = (): void => {
  sessionVersion += 1;
  cachedToken = null;
  secureStorage.removeItemSync(SECURE_TOKEN_KEY);
  kvStorage.delete(STORAGE_KEYS.TOKEN);
};

export const getUser = (): User | null => {
  const value = kvStorage.getString(STORAGE_KEYS.USER);
  if (!value) return null;
  try {
    return JSON.parse(value) as User;
  } catch {
    return null;
  }
};

export const setUser = (value: User | null): void => {
  if (value) kvStorage.setString(STORAGE_KEYS.USER, JSON.stringify(value));
  else kvStorage.delete(STORAGE_KEYS.USER);
};
