import { extractPhotoText } from './ocr';

/**
 * Reads an Indian driving licence photo on the phone (Google ML Kit on Android, Apple Vision on
 * iOS, through expo-text-extractor): nothing leaves the device. The parser is separate and pure so
 * it can be checked without a camera.
 */

export interface LicenceDetails {
  /** e.g. "KA0520190012345": state, RTO, year of issue, serial, without spaces or dashes. */
  number: string | null;
  /** DD/MM/YYYY, as the form takes it. */
  dob: string | null;
  /** DD/MM/YYYY: the "Valid till" (non-transport) date, or the latest date still ahead. */
  validTill: string | null;
}

export const INDIAN_STATE_CODES = new Set(
  (
    'AN AP AR AS BR CG CH DD DL DN GA GJ HP HR JH JK KA KL LA LD MH ML MN MP MZ NL OD OR PB PY RJ ' +
    'SK TN TR TS UK UA UP WB'
  ).split(' '),
);

// OCR reads these letters where the licence has digits.
const DIGIT_LOOKALIKES: Record<string, string> = {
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
const toDigits = (text: string) => text.replace(/[ODQILZSBG]/g, (c) => DIGIT_LOOKALIKES[c]);

const MONTHS: Record<string, string> = {
  JAN: '01',
  FEB: '02',
  MAR: '03',
  APR: '04',
  MAY: '05',
  JUN: '06',
  JUL: '07',
  AUG: '08',
  SEP: '09',
  OCT: '10',
  NOV: '11',
  DEC: '12',
};

/**
 * State (2 letters) + RTO (2 digits) + year/series + serial, with any spaces or dashes.
 * Matches standard 15-char Parivahan DL numbers first, then falls back to valid backend DL formats
 * (`^[A-Z]{2}[0-9]{2}[A-Z0-9]{7,16}$`) with a realistic issue year.
 */
function findNumber(text: string): string | null {
  const maxYear = new Date().getFullYear();
  const standard =
    /\b([A-Z]{2})[\s-]*([0-9ODQILZSBG]{2})[\s-]*([0-9ODQILZSBG]{4})[\s-]*([0-9ODQILZSBG]{7})\b/g;
  for (const match of text.matchAll(standard)) {
    const [, state, rto, year, serial] = match;
    if (!INDIAN_STATE_CODES.has(state)) continue;
    const issueYear = Number(toDigits(year));
    if (issueYear < 1950 || issueYear > maxYear) continue;
    return `${state}${toDigits(rto)}${toDigits(year)}${toDigits(serial)}`;
  }

  // Fallback for state formats with a letter before year (e.g. TN01Z20190012345) or 6-8 digit serial.
  const broader =
    /\b([A-Z]{2})[\s-]*([0-9ODQILZSBG]{2})[\s-]*([A-Z]?)[\s-]*((?:19|20)[0-9ODQILZSBG]{2})[\s-]*([0-9ODQILZSBG]{5,9})\b/g;
  for (const match of text.matchAll(broader)) {
    const [, state, rto, series, year, serial] = match;
    if (!INDIAN_STATE_CODES.has(state)) continue;
    const yr = Number(toDigits(year));
    if (yr < 1950 || yr > maxYear) continue;
    const candidate = `${state}${toDigits(rto)}${series}${toDigits(year)}${toDigits(serial)}`;
    if (/^[A-Z]{2}[0-9]{2}[A-Z0-9]{7,16}$/.test(candidate)) return candidate;
  }

  return null;
}

export interface ParsedDate {
  /** DD/MM/YYYY */
  text: string;
  time: number;
  index: number;
}

export function findDatesInText(text: string): ParsedDate[] {
  const dates: ParsedDate[] = [];
  const seen = new Set<string>();
  const add = (dayStr: string, monthStr: string, yearStr: string, index: number) => {
    const day = Number(dayStr);
    const month = Number(monthStr);
    const year = Number(yearStr);
    const time = Date.UTC(year, month - 1, day);
    const check = new Date(time);
    if (check.getUTCDate() !== day || check.getUTCMonth() !== month - 1) return;
    const formatted = `${dayStr.padStart(2, '0')}/${monthStr.padStart(2, '0')}/${yearStr}`;
    const key = `${index}:${formatted}`;
    if (seen.has(key)) return;
    seen.add(key);
    dates.push({ text: formatted, time, index });
  };

  for (const match of text.matchAll(/\b(\d{2})[/.-](\d{2})[/.-]((?:19|20)\d{2})\b/g)) {
    add(match[1], match[2], match[3], match.index ?? 0);
  }
  for (const match of text.matchAll(
    /\b(\d{1,2})[\s/-]+(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)[A-Z]*[\s,/-]+((?:19|20)\d{2})\b/g,
  )) {
    const month = MONTHS[match[2]];
    if (month) add(match[1], month, match[3], match.index ?? 0);
  }
  for (const match of text.matchAll(/\b((?:19|20)\d{2})[/.-](\d{2})[/.-](\d{2})\b/g)) {
    add(match[3], match[2], match[1], match.index ?? 0);
  }

  return dates.sort((a, b) => a.index - b.index);
}

/** The first date printed within a short distance after a label, if the label is there. */
function dateAfter(text: string, dates: ParsedDate[], label: RegExp): ParsedDate | null {
  const at = label.exec(text);
  if (!at) return null;
  const from = at.index + at[0].length;
  return dates.find((d) => d.index >= from && d.index - from <= 45) ?? null;
}

const YEAR_MS = 365.25 * 24 * 3600 * 1000;

export function parseLicenceText(lines: readonly string[], now = Date.now()): LicenceDetails {
  const text = lines.join('\n').toUpperCase();
  const dates = findDatesInText(text);

  const labelledDob = dateAfter(
    text,
    dates,
    /\b(?:D\.?\s?O\.?\s?B|DATE\s+OF\s+BIRTH|BIRTH\s+DATE)\b/,
  );
  // An adult's birth date: the earliest date that makes the holder 16 to 90 years old.
  const dob =
    labelledDob ??
    dates
      .filter((d) => now - d.time >= 16 * YEAR_MS && now - d.time <= 90 * YEAR_MS)
      .sort((a, b) => a.time - b.time)[0] ??
    null;

  const labelledValid = dateAfter(
    text,
    dates,
    /\b(?:VALID(?:ITY)?\s*(?:TILL|UPTO|UP\s+TO|UNTIL)?\s*\(?\s*(?:TR|NT)\s*\)?|VALID\s*(?:TILL|UPTO|UP\s+TO|UNTIL)|VALIDITY)\b/,
  );
  // Otherwise the latest date that isn't the birth date: on a licence that's the validity.
  const validTill =
    (labelledValid && labelledValid !== dob ? labelledValid : null) ??
    dates.filter((d) => d !== dob && d.time !== dob?.time).sort((a, b) => b.time - a.time)[0] ??
    null;

  return { number: findNumber(text), dob: dob?.text ?? null, validTill: validTill?.text ?? null };
}

/** Recognises the text in a local photo and picks out the licence details; null if it can't run. */
export async function readLicencePhoto(uri: string): Promise<LicenceDetails | null> {
  const lines = await extractPhotoText(uri);
  return lines ? parseLicenceText(lines) : null;
}
