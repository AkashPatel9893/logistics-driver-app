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

const STATE_CODES = new Set(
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

/** State (2 letters) + RTO (2) + year of issue (4) + serial (7), with any spaces or dashes. */
function findNumber(text: string): string | null {
  // Letters and digits only, one licence-shaped run at a time: lets "KA05 2019 0012345" and
  // "KA-0520190012345" both match, and tolerates O for 0 in the digit part.
  const pattern =
    /\b([A-Z]{2})[\s-]*([0-9ODQILZSBG]{2})[\s-]*([0-9ODQILZSBG]{4})[\s-]*([0-9ODQILZSBG]{7})\b/g;
  for (const match of text.matchAll(pattern)) {
    const [, state, rto, year, serial] = match;
    if (!STATE_CODES.has(state)) continue;
    const issueYear = Number(toDigits(year));
    if (issueYear < 1950 || issueYear > new Date().getFullYear()) continue;
    return `${state}${toDigits(rto)}${toDigits(year)}${toDigits(serial)}`;
  }
  return null;
}

interface FoundDate {
  /** DD/MM/YYYY */
  text: string;
  time: number;
  index: number;
}

function findDates(text: string): FoundDate[] {
  const dates: FoundDate[] = [];
  for (const match of text.matchAll(/\b(\d{2})[/.-](\d{2})[/.-]((?:19|20)\d{2})\b/g)) {
    const [, day, month, year] = match;
    const time = Date.UTC(Number(year), Number(month) - 1, Number(day));
    const check = new Date(time);
    if (check.getUTCDate() !== Number(day) || check.getUTCMonth() !== Number(month) - 1) continue;
    dates.push({ text: `${day}/${month}/${year}`, time, index: match.index ?? 0 });
  }
  return dates;
}

/** The first date printed within a short distance after a label, if the label is there. */
function dateAfter(text: string, dates: FoundDate[], label: RegExp): FoundDate | null {
  const at = label.exec(text);
  if (!at) return null;
  const from = at.index + at[0].length;
  return dates.find((d) => d.index >= from && d.index - from <= 40) ?? null;
}

const YEAR_MS = 365.25 * 24 * 3600 * 1000;

export function parseLicenceText(lines: readonly string[], now = Date.now()): LicenceDetails {
  const text = lines.join('\n').toUpperCase();
  const dates = findDates(text);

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
    /\b(?:VALID(?:ITY)?\s*(?:TILL|UPTO|UP\s+TO|UNTIL)?\s*\(?\s*NT\s*\)?|VALID\s*(?:TILL|UPTO|UP\s+TO|UNTIL)|VALIDITY)\b/,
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
