import { request } from './client';
import type { SupportInfo } from './models';

/** Server rules the app must follow (GET /config, public). */
export interface AppRules {
  /** Arrival is refused further than this from the stop. */
  arrivalGeofenceMeters: number;
  /** Digits in the login and owner-permission codes the backend texts. */
  otpLength: number;
}

export const DEFAULT_APP_RULES: AppRules = { arrivalGeofenceMeters: 200, otpLength: 6 };

export const contentApi = {
  getRules: async (signal?: AbortSignal): Promise<AppRules> => {
    const res = await request<any>({ url: '/config', signal });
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
};
