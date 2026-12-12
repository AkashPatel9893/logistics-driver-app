import { useQuery } from '@tanstack/react-query';

import { incentivesApi, type IncentiveType } from '@/lib/api/incentives';
import { queryKeys } from '@/lib/queries/keys';

export function useIncentives(type: IncentiveType) {
  return useQuery({
    queryKey: queryKeys.incentives(type),
    queryFn: ({ signal }) => incentivesApi.list(type, signal),
  });
}
