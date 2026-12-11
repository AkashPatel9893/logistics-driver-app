import { useMutation, useQueryClient } from '@tanstack/react-query';

import { driverApi, type SubmitDailyCheckInput } from '@/lib/api/driver';
import type { DailyCheckResult } from '@/lib/api/models';
import { uploadsApi } from '@/lib/api/uploads';
import { queryKeys } from '@/lib/queries/keys';

export interface DailyCheckMutationInput {
  vehicleId: string;
  odometerKm: number;
  /** Local image URI captured on device; uploaded via POST /uploads (kind=DAILY_CHECK) if photoUploadId is omitted. */
  localPhotoUri?: string | null;
  /** Already-uploaded upload_id for retry without re-uploading. */
  photoUploadId?: string | null;
  brakesOk: boolean;
  lightsOk: boolean;
  tyresOk: boolean;
  cargoDeckOk: boolean;
}

export interface DailyCheckMutationOutput {
  result: DailyCheckResult;
  photoUploadId: string;
}

export function useDailyCheck() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (input: DailyCheckMutationInput): Promise<DailyCheckMutationOutput> => {
      let uploadId = input.photoUploadId ?? '';
      if (!uploadId) {
        if (!input.localPhotoUri) {
          throw new Error('Take a vehicle photo before submitting.');
        }
        const uploaded = await uploadsApi.uploadPhoto(input.localPhotoUri, 'daily_check');
        uploadId = uploaded.uploadId;
      }

      const payload: SubmitDailyCheckInput = {
        vehicleId: input.vehicleId,
        odometerKm: input.odometerKm,
        photoUploadId: uploadId,
        brakesOk: input.brakesOk,
        lightsOk: input.lightsOk,
        tyresOk: input.tyresOk,
        cargoDeckOk: input.cargoDeckOk,
      };
      const result = await driverApi.submitDailyCheck(payload);
      return { result, photoUploadId: uploadId };
    },
    onSuccess: ({ result }) => {
      queryClient.setQueryData(queryKeys.dailyCheck, result);
      void queryClient.invalidateQueries({ queryKey: queryKeys.profile });
      void queryClient.invalidateQueries({ queryKey: queryKeys.onboardingStatus });
    },
  });
}
