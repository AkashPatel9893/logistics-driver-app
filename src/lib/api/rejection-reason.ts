/** Why the verification provider or ops reviewer refused a document, in words for the driver. */
const PROVIDER_REASONS: Record<string, string> = {
  // General verification outcomes
  MISMATCH: "The details don't match the document. Check the number and your name.",
  EXPIRED: 'This document has expired. Upload a valid one.',
  INVALID_INPUT: 'The number you entered is not valid. Check it and try again.',
  DOCUMENT_NOT_FOUND: 'No record was found for this number. Check it and try again.',
  PROVIDER_UNAVAILABLE:
    'Verification service was temporarily unavailable. Our team will review this document.',

  // PAN / Aadhaar / DigiLocker
  INVALID_PAN_FORMAT: 'Enter a valid PAN number (5 letters, 4 digits, 1 letter, e.g. ABCDE1234F).',
  PAN_NAME_MISMATCH: 'The name on your PAN card differs from your profile.',
  AADHAAR_NOT_VERIFIED:
    'Your Aadhaar is not verified yet. Verify via DigiLocker or upload a clear photo.',
  NAME_MISMATCH: 'The name on this document does not match your profile.',
  BIRTH_YEAR_MISMATCH: 'The year of birth on this document does not match your profile.',
  BIRTH_YEAR_UNAVAILABLE:
    'We could not confirm your year of birth from DigiLocker; our team will review it.',
  NOT_VALID: 'This document could not be validated. Try again or upload a clearer photo.',
  GENERATE_NOT_COMPLETED: 'The verification session did not complete. Please try again.',
  PROVIDER_REJECTED:
    'Verification was refused by the provider. Retry or upload your document manually.',
  LINK_EXPIRED: 'The DigiLocker link expired. Start verification again.',
  PROVIDER_NOT_FOUND: 'The verification session expired. Please try again.',

  // PR #31 Driving Licence lookup & rules
  DL_EXPIRED: 'Your driving licence has expired. Renew it, then verify again.',
  DL_SUSPENDED: 'Your driving licence is suspended.',
  DL_NOT_ACTIVE: 'Your driving licence is not active.',
  DL_VALIDITY_EXPIRED: 'Your driving licence validity has ended. Renew it, then verify again.',
  DL_TRANSPORT_ENDORSEMENT_MISSING:
    'This vehicle needs a licence with a valid transport (commercial) endorsement.',
  DL_CLASS_NOT_COVERED: "Your driving licence doesn't cover this vehicle type.",
  DL_CLASS_UNKNOWN:
    "We couldn't confirm the vehicle classes on your licence; our team will review it.",
  DL_CATEGORY_UNMAPPED: 'Our team will confirm your licence covers this vehicle type.',
  DL_VALIDITY_UNKNOWN: "We couldn't read your licence validity; our team will review it.",
  DL_NAME_MISMATCH: 'The name on your driving licence differs from your profile.',
  DL_DETAILS_MISMATCH: "The licence number and date of birth don't match a driving licence.",
  DL_NOT_FOUND: 'No driving licence was found with this number.',
  INVALID_DL_NUMBER: 'Enter your driving licence number as printed on the card.',
  DOB_MISMATCH:
    "The date of birth doesn't match your profile. Contact support if your profile date of birth is wrong.",

  // PR #31 Vehicle RC lookup & compliance
  RC_BLACKLISTED: "This vehicle is blacklisted at the RTO, so it can't be registered.",
  RC_EXPIRED: "This vehicle's registration (RC) has expired.",
  RC_NOT_ACTIVE: "This vehicle's registration (RC) is not active.",
  RC_INACTIVE: "This vehicle's registration (RC) is not active.",
  RC_NAME_MISMATCH:
    'The owner name on the RC differs from the declared owner; our team will review it.',
  RC_OWNER_NAME_MISMATCH:
    'The owner name on the RC differs from the declared owner; our team will review it.',
  RC_FUEL_UNKNOWN: "We couldn't read the vehicle's fuel type; our team will fill it in.",
  RC_LOOKUP_REQUIRED: 'Verify your vehicle RC number first before submitting.',
  RC_NOT_FOUND: 'No vehicle was found with this registration number.',
  INVALID_REGISTRATION_NUMBER: 'Enter a valid vehicle registration number as printed on the RC.',
  VEHICLE_NON_USE: 'The owner has declared this vehicle off the road (non-use).',
  VEHICLE_NOT_COMMERCIAL: "This goods vehicle isn't registered for commercial use.",
  INSURANCE_EXPIRED: 'The insurance on record has expired. Upload a renewed policy.',
  PUC_EXPIRED: 'The pollution certificate (PUC) on record has expired. Upload a renewed PUC.',
  INSURANCE_NOT_ON_RECORD: 'No insurance found on record. Upload a clear photo of your policy.',
  PUC_NOT_ON_RECORD: 'No PUC found on record. Upload a clear photo of your pollution certificate.',

  // Common manual-review rejection codes
  BLURRY: 'The photo is too blurry to read. Take a clearer photo in bright light.',
  BLURRY_IMAGE: 'The photo is too blurry to read. Take a clearer photo in bright light.',
  UNREADABLE: 'The details on this document are not readable. Retake in bright light.',
  INCOMPLETE: 'Part of the document is cut off. Keep all four corners inside the frame.',
  WRONG_DOCUMENT: 'This looks like the wrong document. Upload the requested document.',
  TAMPERED: 'This document could not be accepted. Upload an original, unaltered copy.',
  DUPLICATE: 'This document is already registered on another partner account.',
  DOCUMENT_ALREADY_REGISTERED: 'This document is already registered to another partner.',
};

/** A machine code such as INVALID_INPUT, as opposed to a sentence typed by a reviewer. */
const CODE_PATTERN = /^[A-Z0-9]+(_[A-Z0-9]+)*$/;

/**
 * The backend's `rejection_reason` as text to show: single or comma-joined PR #31 codes are
 * translated into readable sentences, a reviewer's own words are kept as-is, and unknown machine
 * codes return null so the screen uses its general fallback.
 */
export function rejectionMessage(reason: string | null | undefined): string | null {
  const text = reason?.trim();
  if (!text) return null;

  if (text in PROVIDER_REASONS) return PROVIDER_REASONS[text];

  if (text.includes(',')) {
    const parts = text
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length > 0 && parts.every((part) => CODE_PATTERN.test(part))) {
      const translated: string[] = [];
      for (const code of parts) {
        const message = PROVIDER_REASONS[code];
        if (message && !translated.includes(message)) translated.push(message);
      }
      return translated.length > 0 ? translated.join(' ') : null;
    }
  }

  return CODE_PATTERN.test(text) ? null : text;
}
