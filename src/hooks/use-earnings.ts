import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { earningsApi } from '@/lib/api/earnings';
import type { EarningsPeriod, TripOutcome, WalletSource } from '@/lib/api/models';
import { queryKeys } from '@/lib/queries/keys';

export { useReferral, useRewards } from './use-growth';
export { useIncentives } from './use-incentives';

export function useEarnings(period: EarningsPeriod, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.earnings(period),
    queryFn: ({ signal }) => earningsApi.getSummary(period, signal),
    enabled: options.enabled ?? true,
  });
}

export function useRateCard(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.rateCard,
    queryFn: ({ signal }) => earningsApi.getRateCard(signal),
    enabled: options.enabled ?? true,
  });
}

const walletKey = (source: WalletSource) =>
  source === 'fleet' ? queryKeys.fleet.wallet : queryKeys.wallet;
const payoutsKey = (source: WalletSource) =>
  source === 'fleet' ? queryKeys.fleet.payouts : (['driver', 'payouts'] as const);

export function useWallet(source: WalletSource = 'driver') {
  return useQuery({
    queryKey: walletKey(source),
    queryFn: ({ signal }) => earningsApi.getWallet(source, signal),
  });
}

export function usePayouts(source: WalletSource = 'driver') {
  return useQuery({
    queryKey: payoutsKey(source),
    queryFn: ({ signal }) => earningsApi.getPayouts(source, signal),
  });
}

export function usePayoutLimits(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.payoutLimits,
    queryFn: ({ signal }) => earningsApi.getPayoutLimits(signal),
    enabled: options.enabled ?? true,
  });
}

export function useRequestPayout(source: WalletSource = 'driver') {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (amount: number) => earningsApi.requestPayout(amount, source),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: walletKey(source) });
      queryClient.invalidateQueries({ queryKey: payoutsKey(source) });
      queryClient.invalidateQueries({ queryKey: queryKeys.fleet.stats });
      queryClient.invalidateQueries({ queryKey: queryKeys.profile });
      if (source === 'driver') {
        queryClient.invalidateQueries({ queryKey: queryKeys.payoutLimits });
      }
    },
  });
}

export function useTrips(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.trips,
    queryFn: ({ signal }) => earningsApi.getTrips(signal),
    enabled: options.enabled ?? true,
  });
}

/** Cancelled trips or missed requests between two days (YYYY-MM-DD, inclusive). */
export function useTripOutcomes(
  kind: TripOutcome['kind'],
  from: string,
  to: string,
  options: { enabled?: boolean } = {},
) {
  return useQuery({
    queryKey: queryKeys.tripOutcomes(kind, from, to),
    queryFn: ({ signal }) => earningsApi.getTripOutcomes(kind, from, to, signal),
    enabled: options.enabled ?? true,
  });
}
