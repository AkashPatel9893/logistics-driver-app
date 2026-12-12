/**
 * Why the backend will not let a driver go online (`GET /partner/eligibility` reasons, or the
 * `DRIVER_NOT_ELIGIBLE` error), in words for the driver.
 */

const DOC_NAMES: Record<string, string> = {
  DRIVING_LICENCE: 'driving licence',
  PAN: 'PAN card',
  AADHAAR: 'Aadhaar',
  SELFIE: 'profile photo',
  PROFILE_PHOTO: 'profile photo',
  RC: 'RC',
  INSURANCE: 'insurance',
  PUC: 'pollution certificate',
  FITNESS: 'fitness certificate',
  STATE_PERMIT: 'permit',
  NATIONAL_PERMIT: 'permit',
  TAX_RECEIPT: 'tax receipt',
};

const FIXED: Record<string, string | null> = {
  // Shown by the application status instead.
  ONBOARDING_NOT_APPROVED: null,
  DRIVER_NOT_FOUND: 'Complete your partner profile before going online.',
  BANK_ACCOUNT_NOT_VERIFIED: 'Your bank account is not verified yet. Check Bank details.',
  NO_BANK_ACCOUNT: 'Add your bank account in Bank details before going online.',
  BANK_NOT_VERIFIED: 'Your bank account is not verified yet. Check Bank details.',
  NO_VEHICLE: 'Add a vehicle before going online.',
  NO_ACTIVE_VEHICLE_ASSIGNMENT:
    'You have no vehicle to drive yet. Add your vehicle, or ask your fleet owner to assign one.',
  VEHICLE_ASSIGNMENT_NOT_IN_VALIDITY:
    'Your vehicle assignment is not active right now. Ask your fleet owner.',
  VEHICLE_NOT_ACTIVE: 'Your vehicle is waiting for approval by Ryno.',
  VEHICLE_DETAILS_MISSING:
    'Ryno is filling in your vehicle details from the RC. You can go online once that is done.',
  VEHICLE_TYPE_INACTIVE: 'Ryno is not taking bookings for your vehicle type right now.',
  VEHICLE_CHANGED: 'Your active vehicle changed. Refresh and try again.',
  OWNER_AUTHORIZATION_INCOMPLETE:
    "The vehicle owner's permission is not complete yet. Open My vehicle.",
  OWNER_AUTHORIZATION_EXPIRED:
    "The vehicle owner's permission has expired. Open My vehicle to renew it.",
  DRIVER_SUSPENDED: 'Your account is suspended. Contact support.',
  DRIVER_ACCOUNT_NOT_ACTIVE: 'Your account is not active. Contact support.',
  USER_ACCOUNT_NOT_ACTIVE: 'Your account is not active. Contact support.',
  MARKET_INACTIVE: 'Ryno is not running in your city yet.',

  // PR #31 KYC, DL, RC, Daily Check & Wallet eligibility reasons
  INVALID_PAN_FORMAT: 'Your PAN card number is invalid. Open My documents to update it.',
  PAN_NOT_VERIFIED: 'Your PAN card is not verified yet. Open My documents.',
  SELFIE_NOT_VERIFIED: 'Your profile photo is not verified yet. Open My documents.',
  AADHAAR_NOT_VERIFIED: 'Your Aadhaar is not verified yet. Open My documents to verify it.',
  DL_EXPIRED: 'Your driving licence has expired. Open My documents to update it.',
  DL_SUSPENDED: 'Your driving licence is suspended. Contact support.',
  DL_NOT_ACTIVE: 'Your driving licence is not active. Open My documents.',
  DL_VALIDITY_EXPIRED: 'Your driving licence validity has ended. Open My documents to update it.',
  DL_NAME_MISMATCH:
    'The name on your driving licence differs from your profile. Our team is reviewing it.',
  DL_CLASS_NOT_COVERED:
    'Your driving licence does not cover this vehicle type. Update your licence or vehicle.',
  DL_TRANSPORT_ENDORSEMENT_MISSING:
    'This vehicle requires a driving licence with a valid commercial (transport) endorsement.',
  RC_NAME_MISMATCH: 'The owner name on your vehicle RC is under review.',
  RC_OWNER_NAME_MISMATCH: 'The owner name on your vehicle RC is under review.',
  RC_INACTIVE: "Your vehicle's RC is not active. Check My vehicle.",
  RC_NOT_ACTIVE: "Your vehicle's RC is not active. Check My vehicle.",
  RC_EXPIRED: "Your vehicle's RC has expired. Check My vehicle.",
  RC_BLACKLISTED: 'This vehicle is blacklisted at the RTO and cannot go online.',
  RC_LOOKUP_REQUIRED: 'Verify your vehicle RC number in My vehicle before going online.',
  DAILY_CHECK_REQUIRED: 'Complete your daily vehicle check before going online.',
  NEGATIVE_WALLET_BALANCE:
    'Your wallet balance is below the minimum required. Contact RYNO Support to settle your wallet balance (online recharge coming soon).',
  WALLET_LIMIT_REACHED:
    'Your wallet balance is below the minimum required to take orders. Contact RYNO Support to settle your wallet balance (online recharge coming soon).',
  FLEET_WALLET_LOW:
    "Your fleet's wallet balance is below the minimum required. Contact RYNO Support to settle your wallet balance (online recharge coming soon).",
  COMPANY_NOT_REGISTERED: 'Complete your fleet company registration first.',
};

const PROBLEM: Record<string, string> = {
  MISSING: 'is missing',
  EXPIRED: 'has expired',
  NOT_VERIFIED: 'is not verified yet',
};

const GENERAL = 'You cannot go online right now. Contact support.';

function docMessage(reason: string, fleetVehicle: boolean): string | undefined {
  // DRIVER_DOC_EXPIRED:PAN, VEHICLE_DOC_MISSING:NATIONAL_PERMIT
  const match = /^(DRIVER|VEHICLE)_DOC_(MISSING|EXPIRED|NOT_VERIFIED):([A-Z_|]+)$/.exec(reason);
  if (!match) return undefined;
  const [, owner, problem, types] = match;
  const name = DOC_NAMES[types.split('|')[0]] ?? 'document';
  if (owner === 'DRIVER') return `Your ${name} ${PROBLEM[problem]}. Open My documents.`;
  return fleetVehicle
    ? `The vehicle's ${name} ${PROBLEM[problem]}. Your fleet owner looks after its papers.`
    : `Your vehicle's ${name} ${PROBLEM[problem]}. Open My vehicle.`;
}

function expandReasons(reasons: string[]): string[] {
  const expanded: string[] = [];
  for (const raw of reasons) {
    for (const part of raw.split(',')) {
      const trimmed = part.trim();
      if (trimmed) expanded.push(trimmed);
    }
  }
  return expanded;
}

/**
 * One message per reason, in the backend's order, without repeats. Unknown codes give one general
 * line, never the raw code.
 */
export function eligibilityMessages(
  reasons: string[],
  options: { fleetVehicle?: boolean } = {},
): string[] {
  const out: string[] = [];
  for (const reason of expandReasons(reasons)) {
    const text =
      reason in FIXED
        ? FIXED[reason]
        : (docMessage(reason, options.fleetVehicle === true) ?? GENERAL);
    if (text && !out.includes(text)) out.push(text);
  }
  return out;
}

/** The reasons as one short text (at most three), or null when there is nothing to say. */
export function eligibilityMessage(
  reasons: string[],
  options: { fleetVehicle?: boolean } = {},
): string | null {
  const messages = eligibilityMessages(reasons, options);
  if (messages.length === 0) return null;
  const shown = messages.slice(0, 3).join(' ');
  return messages.length > 3 ? `${shown} And ${messages.length - 3} more.` : shown;
}
