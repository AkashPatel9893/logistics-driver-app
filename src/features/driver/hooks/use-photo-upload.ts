import { useState } from 'react';

import { getErrorMessage } from '@/lib/api/api-error';
import { uploadsApi, type UploadKind } from '@/lib/api/uploads';
import { capturePhoto } from '@/lib/photo-capture';

export interface PhotoUpload {
  /** What to show: the uploaded URL, or the local preview while uploading. */
  previewUri: string | null;
  /** Hosted URL once the upload finished; send this to the API. */
  url: string | null;
  /** Backend upload UUID (`POST /uploads`), sent as `photo_upload_id` on stop verification. */
  uploadId: string | null;
  uploading: boolean;
  error: string | undefined;
  /** Opens the camera and uploads the result. */
  pick: () => Promise<void>;
  /** Clears the current upload so the driver can retake after an upload error (e.g. UPLOAD_NOT_FOUND). */
  reset: () => void;
}

/** One photo field: camera capture → upload → hosted URL. Never from the gallery. */
export function usePhotoUpload(kind: UploadKind, initialUrl: string | null = null): PhotoUpload {
  const [url, setUrl] = useState<string | null>(initialUrl);
  const [uploadId, setUploadId] = useState<string | null>(null);
  const [localUri, setLocalUri] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string>();

  const reset = () => {
    setUrl(null);
    setUploadId(null);
    setLocalUri(null);
    setError(undefined);
  };

  const pick = async () => {
    const uri = await capturePhoto();
    if (!uri) return;
    setLocalUri(uri);
    setError(undefined);
    setUploading(true);
    try {
      const uploaded = await uploadsApi.uploadPhoto(uri, kind);
      setUrl(uploaded.url);
      setUploadId(uploaded.uploadId || null);
    } catch (e) {
      setError(getErrorMessage(e));
      setUrl(null);
      setUploadId(null);
    } finally {
      setUploading(false);
    }
  };

  return { previewUri: localUri ?? url, url, uploadId, uploading, error, pick, reset };
}
