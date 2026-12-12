import { File, FileMode } from 'expo-file-system';

import { MAX_UPLOAD_BYTES, sniffMimeFromHeader } from './api/file-part';

/** Minimum width & height (in px) required for a legible driver KYC selfie. */
export const SELFIE_MIN_DIMENSION_PX = 480;

/**
 * Minimum compressed photo size (15 KB). A covered lens, blank canvas, pitch-black frame, or
 * truncated/corrupted capture compresses well below 15 KB even at 0.85 JPEG quality.
 */
export const SELFIE_MIN_BYTES = 15 * 1024;

/** Maximum upload size accepted by the backend (10 MB). */
export const SELFIE_MAX_BYTES = MAX_UPLOAD_BYTES;

const ALLOWED_SELFIE_MIMES = new Set(['image/jpeg', 'image/png']);
const EXTENSION_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
};
const MIME_TO_EXTENSION: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

/** Max header slice read when dimensions aren't supplied by the camera result. */
const HEADER_SCAN_BYTES = 64 * 1024;

export interface SelfieCaptureInput {
  uri: string;
  width?: number | null;
  height?: number | null;
}

export type SelfieQualityFailureCode =
  'UNSUPPORTED_FORMAT' | 'TOO_LARGE' | 'TOO_SMALL_OR_DARK' | 'LOW_RESOLUTION' | 'UNREADABLE_FILE';

export interface SelfieQualityMetrics {
  mimeType: string | null;
  extension?: string | null;
  sizeBytes: number | null;
  width?: number | null;
  height?: number | null;
}

export interface SelfieQualityResult {
  ok: boolean;
  code?: SelfieQualityFailureCode;
  title?: string;
  message?: string;
  mimeType?: string;
  extension?: string;
  sizeBytes?: number | null;
  width?: number | null;
  height?: number | null;
}

/**
 * Parses pixel dimensions directly from PNG (IHDR) or JPEG (SOF0/SOF1/SOF2) header bytes when the
 * camera API did not return `width` and `height`.
 */
export function parseImageDimensionsFromBytes(
  bytes: Uint8Array,
  mimeType: string | null,
): { width: number; height: number } | null {
  if (mimeType === 'image/png' && bytes.length >= 24) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    if (width > 0 && height > 0) return { width, height };
    return null;
  }

  if (mimeType === 'image/jpeg' && bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 <= bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      while (offset < bytes.length && bytes[offset] === 0xff) offset += 1;
      if (offset >= bytes.length) break;

      const marker = bytes[offset];
      offset += 1;

      // Standalone markers (TEM, RST0..RST7, SOI, EOI) carry no length field.
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) continue;
      if (offset + 2 > bytes.length) break;

      const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
      if (segmentLength < 2) break;

      // Start Of Frame markers (baseline / extended / progressive, excluding DHT/DAC/JPG).
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && offset + 7 <= bytes.length) {
        const height = (bytes[offset + 3] << 8) | bytes[offset + 4];
        const width = (bytes[offset + 5] << 8) | bytes[offset + 6];
        if (width > 0 && height > 0) return { width, height };
        return null;
      }

      offset += segmentLength;
    }
  }

  return null;
}

/** Pure quality gate evaluation — validates format, file size bounds, and minimum dimensions. */
export function evaluateSelfieQuality(metrics: SelfieQualityMetrics): SelfieQualityResult {
  const mime = metrics.mimeType?.toLowerCase() ?? null;
  const sizeBytes = metrics.sizeBytes;
  const width = metrics.width ?? null;
  const height = metrics.height ?? null;

  if (mime === 'image/webp' || metrics.extension?.toLowerCase() === 'webp') {
    return {
      ok: false,
      code: 'UNSUPPORTED_FORMAT',
      title: 'WebP photos are not supported',
      message:
        'Please retake your selfie directly with the camera so it is saved as a clear JPG or PNG photo.',
      mimeType: mime ?? 'image/webp',
      sizeBytes,
      width,
      height,
    };
  }

  if (!mime || !ALLOWED_SELFIE_MIMES.has(mime)) {
    return {
      ok: false,
      code: 'UNSUPPORTED_FORMAT',
      title: 'Unsupported photo format',
      message: 'Selfie must be a valid JPG or PNG photo. Please retake your selfie.',
      mimeType: mime ?? undefined,
      sizeBytes,
      width,
      height,
    };
  }

  if (sizeBytes !== null && sizeBytes > SELFIE_MAX_BYTES) {
    return {
      ok: false,
      code: 'TOO_LARGE',
      title: 'Photo file is too large',
      message: 'Selfie must be 10 MB or smaller. Hold the camera steady and retake your selfie.',
      mimeType: mime,
      extension: MIME_TO_EXTENSION[mime],
      sizeBytes,
      width,
      height,
    };
  }

  if (sizeBytes !== null && sizeBytes < SELFIE_MIN_BYTES) {
    return {
      ok: false,
      code: 'TOO_SMALL_OR_DARK',
      title: 'Selfie is too dark or unclear',
      message:
        'This capture looks too dark, blank, or corrupted to verify your face. Move to a well-lit area, center your face inside the oval guide, and retake.',
      mimeType: mime,
      extension: MIME_TO_EXTENSION[mime],
      sizeBytes,
      width,
      height,
    };
  }

  const hasDimension =
    (width !== null && width !== undefined) || (height !== null && height !== undefined);
  if (hasDimension) {
    const validW = typeof width === 'number' && Number.isFinite(width) ? width : 0;
    const validH = typeof height === 'number' && Number.isFinite(height) ? height : 0;
    if (validW < SELFIE_MIN_DIMENSION_PX || validH < SELFIE_MIN_DIMENSION_PX) {
      return {
        ok: false,
        code: 'LOW_RESOLUTION',
        title: 'Photo resolution is too low',
        message: `Selfie must be at least ${SELFIE_MIN_DIMENSION_PX} × ${SELFIE_MIN_DIMENSION_PX} pixels so your face is clearly visible. Move closer in good light and retake.`,
        mimeType: mime,
        extension: MIME_TO_EXTENSION[mime],
        sizeBytes,
        width: validW || null,
        height: validH || null,
      };
    }
  }

  return {
    ok: true,
    mimeType: mime,
    extension: MIME_TO_EXTENSION[mime] ?? 'jpg',
    sizeBytes,
    width,
    height,
  };
}

function parseDataUri(uri: string): { mimeType: string | null; sizeBytes: number | null } | null {
  const match = /^data:([^;,]+)(;base64)?,(.*)$/i.exec(uri);
  if (!match) return null;
  const mimeType = match[1].toLowerCase();
  const isBase64 = Boolean(match[2]);
  const data = match[3];
  const sizeBytes = isBase64 ? Math.floor((data.replace(/=+$/, '').length * 3) / 4) : data.length;
  return { mimeType, sizeBytes };
}

/**
 * Validates a captured selfie before allowing review submission:
 * - Rejects WebP and non-JPG/PNG files using magic-byte inspection
 * - Rejects empty, corrupted, or pitch-black tiny captures (< 15 KB)
 * - Rejects oversize captures (> 10 MB)
 * - Enforces minimum decoded resolution (>= 480 × 480 px)
 */
export async function validateSelfiePhoto(input: SelfieCaptureInput): Promise<SelfieQualityResult> {
  const uri = input.uri?.trim();
  if (!uri) {
    return {
      ok: false,
      code: 'UNREADABLE_FILE',
      title: 'Photo could not be read',
      message: 'No selfie photo was captured. Please try taking your selfie again.',
    };
  }

  const dataUriInfo = parseDataUri(uri);
  if (dataUriInfo) {
    return evaluateSelfieQuality({
      mimeType: dataUriInfo.mimeType,
      sizeBytes: dataUriInfo.sizeBytes,
      width: input.width,
      height: input.height,
    });
  }

  const ext = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(uri)?.[1]?.toLowerCase() ?? null;
  const fallbackMime = ext ? (EXTENSION_TO_MIME[ext] ?? null) : 'image/jpeg';

  let sizeBytes: number | null = null;
  let mimeType: string | null = fallbackMime;
  let width = input.width ?? null;
  let height = input.height ?? null;

  try {
    const file = new File(uri);
    if (!file.exists) {
      return {
        ok: false,
        code: 'UNREADABLE_FILE',
        title: 'Photo could not be read',
        message: 'The captured photo could not be found on your device. Please retake your selfie.',
      };
    }

    sizeBytes = typeof file.size === 'number' && Number.isFinite(file.size) ? file.size : null;

    if (sizeBytes === 0) {
      return evaluateSelfieQuality({ mimeType, extension: ext, sizeBytes: 0, width, height });
    }

    const bytesToRead =
      width && height
        ? Math.min(sizeBytes ?? 32, 32)
        : Math.min(sizeBytes ?? HEADER_SCAN_BYTES, HEADER_SCAN_BYTES);

    if (bytesToRead > 0) {
      const handle = file.open(FileMode.ReadOnly);
      try {
        const header = await handle.readBytes(bytesToRead);
        const sniffed = sniffMimeFromHeader(header);
        if (sniffed) {
          mimeType = sniffed;
        } else if (header.length >= 4) {
          // Unknown binary header — do not assume JPEG for a corrupted or non-image file.
          mimeType = null;
        }
        if ((!width || !height) && mimeType) {
          const parsedDims = parseImageDimensionsFromBytes(header, mimeType);
          if (parsedDims) {
            width = parsedDims.width;
            height = parsedDims.height;
          }
        }
      } finally {
        handle.close();
      }
    }
  } catch {
    // Non-file URI or non-native test environment: evaluate with extension + supplied dimensions.
  }

  return evaluateSelfieQuality({
    mimeType,
    extension: ext,
    sizeBytes,
    width,
    height,
  });
}
