/**
 * Offer and QR deadlines come from the server's clock but count down on the phone's. A phone whose
 * clock is a few seconds off would show too little time (or hide a live offer as expired), or show
 * time left after the server has closed it. The gap is learned from each API response's `Date`
 * header, and deadlines are moved onto the phone's clock when they are read.
 */

/** A round trip slower than this says too little about when the server stamped its reply. */
const MAX_SAMPLE_ROUND_TRIP_MS = 3_000;
/** `Date` is in whole seconds, so smaller gaps are within its precision and are left alone. */
const MIN_CORRECTION_MS = 1_500;

/** Server clock minus phone clock. */
let offsetMs = 0;
let hasSample = false;

/** Records one response's `Date` header, with the phone times the request left and the reply came back. */
export function noteServerDate(
  dateHeader: string | null,
  sentAt: number,
  receivedAt: number,
): void {
  if (!dateHeader || receivedAt - sentAt > MAX_SAMPLE_ROUND_TRIP_MS) return;
  const serverMs = Date.parse(dateHeader);
  if (Number.isNaN(serverMs)) return;
  // The header drops the milliseconds, so the server's time lies in [serverMs, serverMs + 1000).
  const sample = serverMs + 500 - (sentAt + receivedAt) / 2;
  // Smooth out network jitter; the first sample is taken as it is.
  offsetMs = hasSample ? offsetMs * 0.8 + sample * 0.2 : sample;
  hasSample = true;
}

/** A server timestamp (ISO) moved onto the phone's clock. */
export function toDeviceTime(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms) || Math.abs(offsetMs) < MIN_CORRECTION_MS) return iso;
  return new Date(ms - offsetMs).toISOString();
}
