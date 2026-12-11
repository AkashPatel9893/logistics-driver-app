import { File } from 'expo-file-system';

import { ApiError } from './api-error';

/** Maximum upload size accepted by the backend (10 MB). */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

/** MIME types the backend accepts, keyed by file extension. */
const MIME_BY_EXTENSION: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
};

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

/** Inspects magic bytes so a PNG/WebP/PDF copied from the gallery never uploads as JPEG. */
export function sniffMimeFromHeader(bytes: Uint8Array): string | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46
  ) {
    return 'application/pdf';
  }
  return null;
}

/**
 * Reads the file's leading magic bytes and size to determine its true MIME type and extension.
 * Falls back cleanly to extension-based detection if the URI is not a readable local file.
 */
export async function detectLocalFileInfo(
  uri: string,
): Promise<{ mimeType: string; extension: string; sizeBytes: number | null }> {
  const fallbackExt = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(uri)?.[1]?.toLowerCase() ?? 'jpg';
  const fallbackMime = MIME_BY_EXTENSION[fallbackExt] ?? 'image/jpeg';
  try {
    const file = new File(uri);
    const sizeBytes = typeof file.size === 'number' && file.size > 0 ? file.size : null;
    const handle = file.open();
    try {
      const header = await handle.readBytes(16);
      const sniffed = sniffMimeFromHeader(header);
      if (sniffed) {
        return {
          mimeType: sniffed,
          extension: EXTENSION_BY_MIME[sniffed] ?? fallbackExt,
          sizeBytes,
        };
      }
    } finally {
      handle.close();
    }
    return { mimeType: fallbackMime, extension: fallbackExt, sizeBytes };
  } catch {
    return { mimeType: fallbackMime, extension: fallbackExt, sizeBytes: null };
  }
}

/**
 * Validates that a local photo/document is supported and within the backend's 10 MB limit,
 * returning its verified MIME type for multipart upload.
 */
export async function validateLocalUploadFile(
  uri: string,
): Promise<{ mimeType: string; extension: string }> {
  const info = await detectLocalFileInfo(uri);
  if (info.sizeBytes !== null && info.sizeBytes > MAX_UPLOAD_BYTES) {
    throw new ApiError('File is larger than 10 MB. Retake or pick a smaller photo.', 'unknown');
  }
  if (!EXTENSION_BY_MIME[info.mimeType]) {
    throw new ApiError(
      'Unsupported file format. Please upload a JPG, PNG, WebP, or PDF.',
      'unknown',
    );
  }
  return { mimeType: info.mimeType, extension: info.extension };
}

/**
 * A React Native FormData file part whose name and type match the file itself.
 * The backend checks the bytes against the declared type, so a PNG from the gallery
 * must not be labelled as a JPEG.
 */
export function filePart(
  uri: string,
  baseName: string,
  mimeOverride?: string,
): { uri: string; name: string; type: string } {
  const extension = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(uri)?.[1]?.toLowerCase() ?? 'jpg';
  const type = mimeOverride ?? MIME_BY_EXTENSION[extension] ?? 'image/jpeg';
  const resolvedExt = EXTENSION_BY_MIME[type] ?? (type === 'image/jpeg' ? 'jpg' : extension);
  const name = `${baseName}.${resolvedExt}`;
  return { uri, name, type };
}
