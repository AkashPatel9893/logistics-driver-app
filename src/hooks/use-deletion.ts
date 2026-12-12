import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { deletionApi, type ConfirmDeletionInput } from '@/lib/api/deletion';
import { queryKeys } from '@/lib/queries/keys';

export function useDeletionStatus() {
  return useQuery({
    queryKey: queryKeys.deletionStatus,
    queryFn: ({ signal }) => deletionApi.getStatus(signal),
    staleTime: 0,
  });
}

export function useRequestDeletionOtp() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => deletionApi.requestOtp(),
    onError: (error: any) => {
      // Refresh blockers right away if the backend reports ACCOUNT_DELETION_BLOCKED (409).
      if (error?.status === 409 || error?.code === 'ACCOUNT_DELETION_BLOCKED') {
        void queryClient.invalidateQueries({ queryKey: queryKeys.deletionStatus });
      }
    },
  });
}

export function useConfirmDeletion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ConfirmDeletionInput) => deletionApi.confirmDeletion(input),
    onError: (error: any) => {
      if (error?.status === 409 || error?.code === 'ACCOUNT_DELETION_BLOCKED') {
        void queryClient.invalidateQueries({ queryKey: queryKeys.deletionStatus });
      }
    },
  });
}
