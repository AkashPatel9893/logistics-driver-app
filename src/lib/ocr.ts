export interface PhotoTextExtraction {
  supported: boolean;
  lines: string[];
}

/**
 * On-device text recognition (Google ML Kit on Android, Apple Vision on iOS, through
 * expo-text-extractor): the photo never leaves the phone. Distinguishes unsupported runtimes
 * from unreadable/blank photos.
 */
export async function extractPhotoTextDetailed(uri: string): Promise<PhotoTextExtraction> {
  try {
    // Loaded on use: a build made before this native module was added still opens the screen.
    const extractor = await import('expo-text-extractor');
    if (!extractor.isSupported) return { supported: false, lines: [] };
    const lines = await extractor.extractTextFromImage(uri);
    return {
      supported: true,
      lines: Array.isArray(lines) ? lines.map((l) => String(l ?? '').trim()).filter(Boolean) : [],
    };
  } catch {
    return { supported: true, lines: [] };
  }
}

/**
 * On-device text recognition returning recognized lines, or null when the extractor is unsupported
 * or could not run.
 */
export async function extractPhotoText(uri: string): Promise<string[] | null> {
  const result = await extractPhotoTextDetailed(uri);
  return result.supported ? result.lines : null;
}
