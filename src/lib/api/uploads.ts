import { request, uploadMultipart } from './client';
import { validateLocalUploadFile } from './file-part';

/** What a photo is for — aligned with the backend `UploadKind` enum. */
export type UploadKind =
  'pickup_photo' | 'drop_photo' | 'pod' | 'daily_check' | 'vehicle_rc' | 'kyc_dl' | 'claim_photo';

/** The backend's exact names for `POST /uploads` (`UploadKind` enum). */
const BACKEND_KIND: Record<UploadKind, string> = {
  pickup_photo: 'PICKUP_PHOTO',
  drop_photo: 'DROP_PHOTO',
  pod: 'POD',
  daily_check: 'DAILY_CHECK',
  vehicle_rc: 'RC',
  kyc_dl: 'DL',
  claim_photo: 'CLAIM_PHOTO',
};

export interface UploadedFile {
  id: string;
  uploadId: string;
  url: string;
  kind: string;
  sizeBytes: number | null;
}

export const uploadsApi = {
  /** Uploads a photo from a local file URI and returns its upload_id and hosted URL. */
  uploadPhoto: async (localUri: string, kind: UploadKind): Promise<UploadedFile> => {
    const { mimeType } = await validateLocalUploadFile(localUri);
    const res = await uploadMultipart<any>({
      url: '/uploads',
      fileUri: localUri,
      mimeType,
      fields: { kind: BACKEND_KIND[kind] },
    });
    const uploadId = String(res?.upload_id ?? res?.id ?? '');
    return {
      id: uploadId,
      uploadId,
      url: String(res?.url ?? ''),
      kind: String(res?.kind ?? BACKEND_KIND[kind]),
      sizeBytes: typeof res?.size_bytes === 'number' ? res.size_bytes : null,
    };
  },

  /** Refreshes a signed read URL for a previously uploaded file (`GET /uploads/{upload_id}`). */
  getSignedUrl: async (uploadId: string, signal?: AbortSignal): Promise<string> => {
    const res = await request<any>({ url: `/uploads/${uploadId}`, signal });
    return String(res?.url ?? '');
  },
};
