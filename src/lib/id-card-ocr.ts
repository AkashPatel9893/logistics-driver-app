import { extractPhotoText } from './ocr';

// OCR mixes up these characters; each map turns a misread into what that position must hold.
const AS_DIGIT: Record<string, string> = {
  O: '0',
  D: '0',
  Q: '0',
  I: '1',
  L: '1',
  Z: '2',
  S: '5',
  B: '8',
  G: '6',
};
const AS_LETTER: Record<string, string> = {
  '0': 'O',
  '1': 'I',
  '2': 'Z',
  '5': 'S',
  '8': 'B',
  '6': 'G',
};
const digitsOnly = (text: string) => text.replace(/[ODQILZSBG]/g, (c) => AS_DIGIT[c]);
const lettersOnly = (text: string) => text.replace(/[012586]/g, (c) => AS_LETTER[c]);

/**
 * PAN: 5 letters, 4 digits, 1 letter (e.g. ABCPE1234F). The 4th letter is the holder type; P
 * (a person) wins when several PAN-shaped strings are on the card.
 */
export function parsePanText(lines: readonly string[]): string | null {
  const text = lines.join('\n').toUpperCase();
  const found: string[] = [];
  for (const match of text.matchAll(/\b([A-Z0-9]{5})\s?([A-Z0-9]{4})\s?([A-Z0-9])\b/g)) {
    const pan = lettersOnly(match[1]) + digitsOnly(match[2]) + lettersOnly(match[3]);
    if (/^[A-Z]{3}[ABCFGHLJPT][A-Z][0-9]{4}[A-Z]$/.test(pan)) found.push(pan);
  }
  return found.find((pan) => pan[3] === 'P') ?? found[0] ?? null;
}

// Verhoeff check digit, which every Aadhaar number carries: rules out a random 12-digit string.
const D = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 2, 3, 4, 0, 6, 7, 8, 9, 5],
  [2, 3, 4, 0, 1, 7, 8, 9, 5, 6],
  [3, 4, 0, 1, 2, 8, 9, 5, 6, 7],
  [4, 0, 1, 2, 3, 9, 5, 6, 7, 8],
  [5, 9, 8, 7, 6, 0, 4, 3, 2, 1],
  [6, 5, 9, 8, 7, 1, 0, 4, 3, 2],
  [7, 6, 5, 9, 8, 2, 1, 0, 4, 3],
  [8, 7, 6, 5, 9, 3, 2, 1, 0, 4],
  [9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
];
const P = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  [1, 5, 7, 6, 2, 8, 3, 0, 9, 4],
  [5, 8, 0, 3, 7, 9, 6, 1, 4, 2],
  [8, 9, 1, 6, 0, 4, 3, 5, 2, 7],
  [9, 4, 5, 3, 1, 2, 6, 8, 7, 0],
  [4, 2, 8, 6, 5, 7, 3, 9, 0, 1],
  [2, 7, 9, 3, 8, 0, 6, 4, 1, 5],
  [7, 0, 4, 6, 9, 1, 3, 2, 5, 8],
];

export function isValidAadhaar(digits: string): boolean {
  if (!/^[2-9]\d{11}$/.test(digits)) return false;
  let c = 0;
  digits
    .split('')
    .reverse()
    .forEach((d, i) => {
      c = D[c][P[i % 8][Number(d)]];
    });
  return c === 0;
}

export interface AadhaarRead {
  /** 12 digits, or null. */
  number: string | null;
  /** The card shows only the last four digits (a masked Aadhaar): the driver types the rest. */
  masked: boolean;
  /** Last 4 digits when a masked Aadhaar (`XXXX XXXX 1234`) is clearly readable. */
  maskedLast4: string | null;
}

/**
 * Aadhaar: 12 digits printed in groups of four, or masked `XXXX XXXX 1234`.
 * A 16-digit Virtual ID (4 groups) is skipped, and so is anything that fails the Verhoeff checksum.
 */
export function parseAadhaarText(lines: readonly string[]): AadhaarRead {
  const text = lines.join('\n').toUpperCase();
  for (const match of text.matchAll(
    /(?<![0-9A-Z])([0-9ODQILZSBG]{4})[ \t-]?([0-9ODQILZSBG]{4})[ \t-]?([0-9ODQILZSBG]{4})(?![ \t-]?[0-9])/g,
  )) {
    const digits = digitsOnly(match[1] + match[2] + match[3]);
    if (isValidAadhaar(digits)) return { number: digits, masked: false, maskedLast4: null };
  }
  const maskedMatch = /[X*×]{4}[ \t-]?[X*×]{4}[ \t-]?([0-9ODQILZSBG]{4})(?![ \t-]?[0-9])/.exec(
    text,
  );
  if (maskedMatch) {
    const last4 = digitsOnly(maskedMatch[1]);
    if (/^\d{4}$/.test(last4)) {
      return { number: null, masked: true, maskedLast4: last4 };
    }
  }
  return { number: null, masked: false, maskedLast4: null };
}

export async function readPanPhoto(uri: string): Promise<string | null | undefined> {
  const lines = await extractPhotoText(uri);
  return lines ? parsePanText(lines) : undefined;
}

export async function readAadhaarPhoto(uri: string): Promise<AadhaarRead | undefined> {
  const lines = await extractPhotoText(uri);
  return lines ? parseAadhaarText(lines) : undefined;
}
