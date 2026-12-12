import { useQuery } from '@tanstack/react-query';

import { ApiError } from '@/lib/api/api-error';
import { authApi } from '@/lib/api/auth';
import { contentApi, DEFAULT_APP_RULES } from '@/lib/api/content';
import { useLanguageStore } from '@/lib/i18n';
import { queryKeys } from '@/lib/queries/keys';

const STATIC_CONTENT_STALE_MS = 1000 * 60 * 60;

export function useLanguages() {
  return useQuery({
    queryKey: queryKeys.languages,
    queryFn: ({ signal }) => authApi.getLanguages(signal),
    staleTime: STATIC_CONTENT_STALE_MS,
  });
}

export function useSupportInfo() {
  return useQuery({
    queryKey: queryKeys.support,
    queryFn: ({ signal }) => contentApi.getSupport(signal),
    staleTime: STATIC_CONTENT_STALE_MS,
  });
}

/** Server rules from GET /config, with the documented defaults until they load. */
export function useAppRules() {
  const query = useQuery({
    queryKey: queryKeys.rules,
    queryFn: ({ signal }) => contentApi.getRules(signal),
    staleTime: STATIC_CONTENT_STALE_MS,
  });
  return query.data ?? DEFAULT_APP_RULES;
}

/** Public CMS content page (`GET /content/{key}`), keyed by active language. */
export function useContentPage(key: string) {
  const language = useLanguageStore((s) => s.language);
  const queryKey =
    key === 'partner_agreement'
      ? ([...queryKeys.partnerAgreement, language] as const)
      : (['content', key, language] as const);

  return useQuery({
    queryKey,
    queryFn: ({ signal }) => contentApi.getPage(key, signal),
    staleTime: STATIC_CONTENT_STALE_MS,
    retry: (count, error) => {
      // 404 CONTENT_NOT_FOUND means the app should fall back to built-in text immediately.
      if (error instanceof ApiError && error.status === 404) return false;
      return count < 1;
    },
  });
}

export function usePartnerAgreement() {
  return useContentPage('partner_agreement');
}
