/**
 * Bank name from the first four letters of an IFSC code (RBI's bank code), for when the server
 * sends no bank name. Only well-known banks are listed; anything else falls back to the code.
 */
const BANKS_BY_IFSC: Record<string, string> = {
  SBIN: 'State Bank of India',
  HDFC: 'HDFC Bank',
  ICIC: 'ICICI Bank',
  UTIB: 'Axis Bank',
  KKBK: 'Kotak Mahindra Bank',
  PUNB: 'Punjab National Bank',
  BARB: 'Bank of Baroda',
  CNRB: 'Canara Bank',
  UBIN: 'Union Bank of India',
  IDIB: 'Indian Bank',
  BKID: 'Bank of India',
  YESB: 'Yes Bank',
  INDB: 'IndusInd Bank',
  IDFB: 'IDFC First Bank',
  FDRL: 'Federal Bank',
  AIRP: 'Airtel Payments Bank',
  PYTM: 'Paytm Payments Bank',
};

export function bankNameFor(bankName: string | null | undefined, ifsc: string | null | undefined) {
  const named = bankName?.trim();
  if (named) return named;
  const code = (ifsc ?? '').trim().toUpperCase();
  const known = BANKS_BY_IFSC[code.slice(0, 4)];
  if (known) return known;
  return code ? `Bank (${code})` : 'Bank account';
}
