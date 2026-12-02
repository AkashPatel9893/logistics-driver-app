/**
 * On-device text recognition (Google ML Kit on Android, Apple Vision on iOS, through
 * expo-text-extractor): the photo never leaves the phone. Null when it can't run.
 */
export async function extractPhotoText(uri: string): Promise<string[] | null> {
  try {
    // Loaded on use: a build made before this native module was added still opens the screen.
    const extractor = await import('expo-text-extractor');
    if (!extractor.isSupported) return null;
    return await extractor.extractTextFromImage(uri);
  } catch {
    return null;
  }
}
