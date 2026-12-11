import { useQuery } from '@tanstack/react-query';

import { growthApi } from '@/lib/api/growth';
import { queryKeys } from '@/lib/queries/keys';

export function useRewards(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.rewards,
    enabled: options.enabled ?? true,
    queryFn: ({ signal }) => growthApi.getRewards(signal),
  });
}

/**
 * GET /partner/referral returns 501 REFERRAL_NOT_AVAILABLE while driver referrals are switched off.
 * Disabled retry and long staleTime avoid spamming 501 requests; call only on the Refer screen.
 */
export function useReferral(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.referral,
    enabled: options.enabled ?? true,
    retry: false,
    staleTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: ({ signal }) => growthApi.getReferral(signal),
  });
}
