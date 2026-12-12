import { getSelectedLanguage } from '../i18n/language-store';
import { request } from './client';
import type { ContentPage, SupportInfo } from './models';

/** Server rules the app must follow (GET /config, public). */
export interface AppRules {
  /** Arrival is refused further than this from the stop. */
  arrivalGeofenceMeters: number;
  /** Digits in the login and owner-permission codes the backend texts. */
  otpLength: number;
}

export const DEFAULT_APP_RULES: AppRules = { arrivalGeofenceMeters: 200, otpLength: 6 };

export interface LocalizedContentPage extends ContentPage {
  /** The language actually served by the backend (may fall back to 'en'). */
  language: string;
}

export const contentApi = {
  getRules: async (signal?: AbortSignal): Promise<AppRules> => {
    const res = await request<any>({
      url: '/config',
      params: { language: getSelectedLanguage() },
      signal,
    });
    const meters = Number(res?.arrival_geofence_meters);
    const otpLength = Number(res?.otp_length);
    return {
      arrivalGeofenceMeters:
        Number.isFinite(meters) && meters > 0 ? meters : DEFAULT_APP_RULES.arrivalGeofenceMeters,
      otpLength:
        Number.isInteger(otpLength) && otpLength >= 4 && otpLength <= 8
          ? otpLength
          : DEFAULT_APP_RULES.otpLength,
    };
  },

  getSupport: async (signal?: AbortSignal): Promise<SupportInfo> => {
    const res = await request<any>({ url: '/support', signal });
    return {
      phone: res.phone,
      email: res.email,
      whatsapp: typeof res.whatsapp === 'string' ? res.whatsapp.trim() : '',
      faqUrl: typeof res.faq_url === 'string' ? res.faq_url.trim() : '',
    };
  },

  /**
   * Public CMS content block (`GET /content/{key}?language=...`).
   * Backend returns `{ key, language, title, steps: string[], version }` (and optionally `body` / `updated_at`).
   */
  getPage: async (key: string, signal?: AbortSignal): Promise<LocalizedContentPage> => {
    const language = getSelectedLanguage();
    const res = await request<any>({
      url: `/content/${encodeURIComponent(key)}`,
      params: { language },
      signal,
    });
    const steps: string[] = Array.isArray(res?.steps)
      ? res.steps.map((s: unknown) => String(s ?? '').trim()).filter(Boolean)
      : [];
    const body =
      typeof res?.body === 'string' && res.body.trim() ? res.body.trim() : steps.join('\n\n');
    return {
      key: typeof res?.key === 'string' && res.key ? res.key : key,
      language:
        typeof res?.language === 'string' && res.language.trim() ? res.language.trim() : language,
      title: typeof res?.title === 'string' && res.title.trim() ? res.title.trim() : '',
      body,
      version: res?.version != null ? String(res.version) : null,
      updatedAt: typeof res?.updated_at === 'string' ? res.updated_at : null,
    };
  },
};
