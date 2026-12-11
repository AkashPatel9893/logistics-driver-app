import { isValidAadhaar, parseAadhaarText, parsePanText } from './id-card-ocr';
import { findDatesInText, INDIAN_STATE_CODES, parseLicenceText } from './licence-ocr';
import { extractPhotoTextDetailed } from './ocr';

export type OcrDocumentKind =
  | 'PAN'
  | 'AADHAAR'
  | 'DRIVING_LICENCE'
  | 'RC'
  | 'INSURANCE'
  | 'PUC'
  | 'FITNESS'
  | 'STATE_PERMIT'
  | 'NATIONAL_PERMIT';

export type OcrGateStatus = 'idle' | 'scanning' | 'verified' | 'unreadable' | 'mismatch';

export interface OcrScanResult {
  kind: OcrDocumentKind;
  /** Base scan outcome before comparing with an updated user-typed value. */
  readable: boolean;
  /** Primary displayable number extracted from the photo (PAN, Aadhaar, DL, plate, policy/cert). */
  detectedNumber: string | null;
  /** Normalized alphanumeric form used for exact equality comparison. */
  detectedNormalized: string | null;
  /** All valid Indian registration plates found on vehicle documents. */
  detectedPlates: string[];
  /** True when an Aadhaar photo is masked (`XXXX XXXX 1234`). */
  isMaskedAadhaar: boolean;
  /** Last 4 digits for masked Aadhaar matching against a typed 12-digit number. */
  aadhaarLast4: string | null;
  /** Optional DD/MM/YYYY expiry date parsed from DL / Insurance / PUC / Fitness / Permit. */
  expiryDate: string | null;
  /** Optional DD/MM/YYYY date of birth parsed from DL. */
  dob: string | null;
  /** Human-readable field name for unreadable guidance copy. */
  fieldLabel: string;
  /** True when the current platform does not support on-device OCR (e.g. web). */
  engineUnavailable: boolean;
}

export interface OcrGateEvaluation {
  status: OcrGateStatus;
  detectedNumber: string | null;
  enteredNumber: string | null;
  fieldLabel: string;
}

const FIELD_LABELS: Record<OcrDocumentKind, string> = {
  PAN: 'PAN number',
  AADHAAR: 'Aadhaar number',
  DRIVING_LICENCE: 'driving licence number',
  RC: 'vehicle registration number',
  INSURANCE: 'policy number or vehicle number',
  PUC: 'PUC certificate number or vehicle number',
  FITNESS: 'fitness certificate details',
  STATE_PERMIT: 'permit number or vehicle number',
  NATIONAL_PERMIT: 'permit number or vehicle number',
};

const DOC_KEYWORDS: Record<
  Extract<OcrDocumentKind, 'INSURANCE' | 'PUC' | 'FITNESS' | 'STATE_PERMIT' | 'NATIONAL_PERMIT'>,
  RegExp
> = {
  INSURANCE: /\b(?:INSURANCE|POLICY|INSURER|MOTOR|PREMIUM|LIABILITY|COVER|PACKAGE|THIRD\s*PARTY)\b/,
  PUC: /\b(?:PUC|PUCC|POLLUTION|EMISSION|UNDER\s*CONTROL|CARBON|CO2|HC|SMOKE|TEST\s*CENTRE)\b/,
  FITNESS:
    /\b(?:FITNESS|FORM\s*38|INSPECTING|ROADWORTHY|RTO|TRANSPORT|CERTIFICATE\s*OF\s*FITNESS)\b/,
  STATE_PERMIT: /\b(?:PERMIT|GOODS\s*CARRIAGE|STATE\s*TRANSPORT|RTA|STA|AUTHORIZATION|CARRIER)\b/,
  NATIONAL_PERMIT:
    /\b(?:NATIONAL\s*PERMIT|PERMIT|ALL\s*INDIA|GOODS\s*CARRIAGE|TRANSPORT|AUTHORIZATION)\b/,
};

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
const LETTER_LOOKALIKES: Record<string, string> = {
  '0': 'O',
  '1': 'I',
  '2': 'Z',
  '5': 'S',
  '8': 'B',
  '6': 'G',
};

const toDigits = (text: string) => text.replace(/[ODQILZSBG]/g, (c) => DIGIT_LOOKALIKES[c]);
const toLetters = (text: string) => text.replace(/[012586]/g, (c) => LETTER_LOOKALIKES[c]);

export function normalizeDocNumber(value: string | null | undefined): string {
  return (value ?? '').replace(/[^A-Z0-9]/gi, '').toUpperCase();
}

export function formatAadhaarDisplay(digits: string): string {
  const clean = digits.replace(/\D/g, '').slice(0, 12);
  return clean.replace(/(\d{4})(?=\d)/g, '$1 ');
}

/** True whenever the OCR gate must hard-block form submission. */
export function isOcrBlocking(status: OcrGateStatus): boolean {
  return status === 'scanning' || status === 'unreadable' || status === 'mismatch';
}

/** Extracts all valid Indian registration plates (standard state + Bharat Series BH) from OCR lines. */
export function parseIndianPlates(lines: readonly string[]): string[] {
  const text = lines.join('\n').toUpperCase();
  const found: string[] = [];
  const push = (plate: string) => {
    if (!found.includes(plate)) found.push(plate);
  };

  // Bharat Series: e.g. 22 BH 1234 AA
  for (const match of text.matchAll(
    /(?<![A-Z0-9])([0-9ODQILZSBG]{2})[\s-]*(BH)[\s-]*([0-9ODQILZSBG]{4})[\s-]*([A-HJ-NP-Z]{1,2})(?![A-Z0-9])/g,
  )) {
    const candidate = `${toDigits(match[1])}BH${toDigits(match[3])}${match[4]}`;
    if (/^\d{2}BH\d{4}[A-HJ-NP-Z]{1,2}$/.test(candidate)) push(candidate);
  }

  // Standard state registration: e.g. MH 01 XX 1234, DL 1C AA 1234, KA-05-MN-9876
  for (const match of text.matchAll(
    /(?<![A-Z0-9])([A-Z]{2})[\s-]*([0-9ODQILZSBG]{1,2})[\s-]*([A-Z0-9]{0,2}[\s-]?[A-Z0-9]{0,2})[\s-]*([0-9ODQILZSBG]{4})(?![0-9])/g,
  )) {
    const state = match[1];
    if (!INDIAN_STATE_CODES.has(state)) continue;
    const rto = toDigits(match[2]);
    if (!/^\d{1,2}$/.test(rto)) continue;
    const rawSeries = match[3].replace(/[\s-]+/g, '');
    if (rawSeries.length > 3) continue;
    const series = rawSeries ? toLetters(rawSeries) : '';
    if (series && !/^[A-Z]{1,3}$/.test(series)) continue;
    const num = toDigits(match[4]);
    if (!/^\d{4}$/.test(num)) continue;
    const candidate = `${state}${rto}${series}${num}`;
    if (/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/.test(candidate)) push(candidate);
  }

  return found;
}

/** Extracts the expiry/valid-until date (DD/MM/YYYY) from a vehicle document's OCR lines. */
export function parseDocumentExpiryDate(lines: readonly string[], now = Date.now()): string | null {
  const text = lines.join('\n').toUpperCase();
  const dates = findDatesInText(text);
  if (dates.length === 0) return null;

  const expiryLabel =
    /\b(?:VALID\s*(?:TILL|UPTO|UP\s+TO|UNTIL)|EXPIRY(?:\s*DATE)?|EXPIRES(?:\s*ON)?|TO\s*DATE|FITNESS\s*UPTO|PERMIT\s*VALID|INSURANCE\s*UPTO|UPTO)\b/g;
  for (const labelMatch of text.matchAll(expiryLabel)) {
    const after = (labelMatch.index ?? 0) + labelMatch[0].length;
    const near = dates.find((d) => d.index >= after && d.index - after <= 55);
    if (near) return near.text;
  }

  // Fallback: latest date in the future (or within the past 2 years so expired papers still parse).
  const minTime = now - 2 * 365.25 * 24 * 3600 * 1000;
  const maxTime = now + 25 * 365.25 * 24 * 3600 * 1000;
  const plausible = dates
    .filter((d) => d.time >= minTime && d.time <= maxTime)
    .sort((a, b) => b.time - a.time);
  return plausible[0]?.text ?? null;
}

/** Extracts a policy / certificate / PUCC / permit number from OCR text. */
export function parsePolicyOrCertNumber(lines: readonly string[]): string | null {
  const text = lines.join('\n').toUpperCase();
  const labelled =
    /(?:POLICY|CERTIFICATE|CERT|PUCC?|PERMIT|FITNESS|FC|COVER\s*NOTE|RECEIPT|DOCUMENT|SL|SERIAL)\s*(?:NO\.?|NUMBER|#|:)\s*[:#-]?\s*([A-Z0-9][A-Z0-9/-]{5,27})/g;
  for (const match of text.matchAll(labelled)) {
    const value = match[1].replace(/^[/-]+|[/-]+$/g, '');
    const digits = value.replace(/\D/g, '').length;
    if (value.length >= 6 && digits >= 4) return value;
  }

  // Unlabelled policy/certificate-like structured token (e.g. OG-24-1901-1801-00012345 or 3005/12345678/00).
  for (const match of text.matchAll(/\b([A-Z0-9]{2,8}[/-][A-Z0-9/-]{5,22})\b/g)) {
    const value = match[1];
    // Skip dates like 12/05/2026 or 2026-05-12
    if (/^\d{2,4}[/-]\d{2}[/-]\d{2,4}$/.test(value)) continue;
    if (value.replace(/\D/g, '').length >= 5) return value;
  }

  // Long pure/alphanumeric certificate number (10-20 chars with at least 6 digits).
  for (const match of text.matchAll(/\b([A-Z0-9]{10,20})\b/g)) {
    const value = match[1];
    if (value.replace(/\D/g, '').length >= 6) return value;
  }

  return null;
}

/** Pure parser turning OCR text lines into a structured `OcrScanResult`. */
export function parseDocumentLines(
  lines: readonly string[],
  kind: OcrDocumentKind,
  engineUnavailable = false,
): OcrScanResult {
  const fieldLabel = FIELD_LABELS[kind];
  const base: OcrScanResult = {
    kind,
    readable: false,
    detectedNumber: null,
    detectedNormalized: null,
    detectedPlates: [],
    isMaskedAadhaar: false,
    aadhaarLast4: null,
    expiryDate: null,
    dob: null,
    fieldLabel,
    engineUnavailable,
  };

  if (lines.length === 0) return base;

  if (kind === 'PAN') {
    const pan = parsePanText(lines);
    if (!pan) return base;
    return {
      ...base,
      readable: true,
      detectedNumber: pan,
      detectedNormalized: pan,
    };
  }

  if (kind === 'AADHAAR') {
    const read = parseAadhaarText(lines);
    if (read.number && isValidAadhaar(read.number)) {
      return {
        ...base,
        readable: true,
        detectedNumber: formatAadhaarDisplay(read.number),
        detectedNormalized: read.number,
      };
    }
    if (read.masked && read.maskedLast4) {
      return {
        ...base,
        readable: true,
        detectedNumber: `XXXX XXXX ${read.maskedLast4}`,
        detectedNormalized: null,
        isMaskedAadhaar: true,
        aadhaarLast4: read.maskedLast4,
      };
    }
    return base;
  }

  if (kind === 'DRIVING_LICENCE') {
    const dl = parseLicenceText(lines);
    if (!dl.number) {
      return { ...base, expiryDate: dl.validTill, dob: dl.dob };
    }
    return {
      ...base,
      readable: true,
      detectedNumber: dl.number,
      detectedNormalized: normalizeDocNumber(dl.number),
      expiryDate: dl.validTill,
      dob: dl.dob,
    };
  }

  if (kind === 'RC') {
    const plates = parseIndianPlates(lines);
    if (plates.length === 0) return base;
    return {
      ...base,
      readable: true,
      detectedNumber: plates[0],
      detectedNormalized: plates[0],
      detectedPlates: plates,
    };
  }

  // Vehicle Insurance / PUC / Fitness / State Permit / National Permit
  const plates = parseIndianPlates(lines);
  const policyOrCert = parsePolicyOrCertNumber(lines);
  const expiryDate = parseDocumentExpiryDate(lines);
  const fullText = lines.join('\n').toUpperCase();
  const hasDocKeyword = DOC_KEYWORDS[kind].test(fullText);

  const primary =
    policyOrCert ?? plates[0] ?? (expiryDate && hasDocKeyword ? `Valid till ${expiryDate}` : null);
  const readable = Boolean(primary);

  return {
    ...base,
    readable,
    detectedNumber: primary,
    detectedNormalized: primary ? normalizeDocNumber(primary) : null,
    detectedPlates: plates,
    expiryDate,
  };
}

/**
 * Runs on-device OCR (`expo-text-extractor`) on a local document image and validates that the
 * required document number / identifier is clearly readable.
 */
export async function scanDocumentPhoto(
  uri: string,
  kind: OcrDocumentKind,
): Promise<OcrScanResult> {
  const { supported, lines } = await extractPhotoTextDetailed(uri);
  return parseDocumentLines(lines, kind, !supported);
}

/**
 * Evaluates live OCR gate status by comparing the scanned photo result against the user's currently
 * typed document number (or expected vehicle plate for vehicle papers). Re-runs cleanly on every
 * keystroke without re-invoking native OCR.
 */
export function evaluateOcrGate(
  kind: OcrDocumentKind,
  scan: OcrScanResult | null,
  isScanning: boolean,
  enteredValue?: string | null,
): OcrGateEvaluation {
  const fieldLabel = FIELD_LABELS[kind];
  if (isScanning) {
    return { status: 'scanning', detectedNumber: null, enteredNumber: null, fieldLabel };
  }
  if (!scan) {
    return { status: 'idle', detectedNumber: null, enteredNumber: null, fieldLabel };
  }
  if (!scan.readable) {
    return { status: 'unreadable', detectedNumber: null, enteredNumber: null, fieldLabel };
  }

  const normalizedEntered = normalizeDocNumber(enteredValue);

  if (kind === 'PAN') {
    if (
      normalizedEntered.length === 10 &&
      scan.detectedNormalized &&
      normalizedEntered !== scan.detectedNormalized
    ) {
      return {
        status: 'mismatch',
        detectedNumber: scan.detectedNumber,
        enteredNumber: normalizedEntered,
        fieldLabel,
      };
    }
    return {
      status: 'verified',
      detectedNumber: scan.detectedNumber,
      enteredNumber: normalizedEntered || null,
      fieldLabel,
    };
  }

  if (kind === 'AADHAAR') {
    const digits = (enteredValue ?? '').replace(/\D/g, '');
    if (scan.isMaskedAadhaar && scan.aadhaarLast4) {
      if (digits.length === 12 && digits.slice(-4) !== scan.aadhaarLast4) {
        return {
          status: 'mismatch',
          detectedNumber: scan.detectedNumber,
          enteredNumber: formatAadhaarDisplay(digits),
          fieldLabel,
        };
      }
      return {
        status: 'verified',
        detectedNumber: scan.detectedNumber,
        enteredNumber: digits ? formatAadhaarDisplay(digits) : null,
        fieldLabel,
      };
    }
    if (digits.length === 12 && scan.detectedNormalized && digits !== scan.detectedNormalized) {
      return {
        status: 'mismatch',
        detectedNumber: scan.detectedNumber,
        enteredNumber: formatAadhaarDisplay(digits),
        fieldLabel,
      };
    }
    return {
      status: 'verified',
      detectedNumber: scan.detectedNumber,
      enteredNumber: digits ? formatAadhaarDisplay(digits) : null,
      fieldLabel,
    };
  }

  if (kind === 'DRIVING_LICENCE') {
    if (
      normalizedEntered.length >= 10 &&
      scan.detectedNormalized &&
      normalizedEntered !== scan.detectedNormalized
    ) {
      return {
        status: 'mismatch',
        detectedNumber: scan.detectedNumber,
        enteredNumber: normalizedEntered,
        fieldLabel,
      };
    }
    return {
      status: 'verified',
      detectedNumber: scan.detectedNumber,
      enteredNumber: normalizedEntered || null,
      fieldLabel,
    };
  }

  if (kind === 'RC') {
    if (normalizedEntered.length >= 6 && scan.detectedPlates.length > 0) {
      if (scan.detectedPlates.includes(normalizedEntered)) {
        return {
          status: 'verified',
          detectedNumber: normalizedEntered,
          enteredNumber: normalizedEntered,
          fieldLabel,
        };
      }
      return {
        status: 'mismatch',
        detectedNumber: scan.detectedPlates[0],
        enteredNumber: normalizedEntered,
        fieldLabel,
      };
    }
    return {
      status: 'verified',
      detectedNumber: scan.detectedNumber,
      enteredNumber: normalizedEntered || null,
      fieldLabel,
    };
  }

  // Insurance / PUC / Fitness / Permit: if an expected plate is provided AND the paper clearly
  // lists Indian plate(s) none of which match, flag as mismatch (wrong vehicle paper).
  if (normalizedEntered.length >= 6 && scan.detectedPlates.length > 0) {
    if (!scan.detectedPlates.includes(normalizedEntered)) {
      return {
        status: 'mismatch',
        detectedNumber: scan.detectedPlates[0],
        enteredNumber: normalizedEntered,
        fieldLabel,
      };
    }
    return {
      status: 'verified',
      detectedNumber: scan.detectedNumber ?? normalizedEntered,
      enteredNumber: normalizedEntered,
      fieldLabel,
    };
  }

  return {
    status: 'verified',
    detectedNumber: scan.detectedNumber,
    enteredNumber: normalizedEntered || null,
    fieldLabel,
  };
}
