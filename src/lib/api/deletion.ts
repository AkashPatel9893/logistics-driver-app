import { ApiError, toApiError } from './api-error';
import { request } from './client';
import type { DeletionBlocker, DeletionStatus } from './models';

export interface DeletionOtpChallenge {
  phoneMasked: string;
  expiresInSeconds: number;
}

export interface ConfirmDeletionInput {
  otp: string;
  reason?: string;
  idempotencyKey: string;
  acknowledgeWalletForfeit?: boolean;
}

export interface ConfirmDeletionResult extends DeletionStatus {
  state: 'NONE' | 'SCHEDULED';
  requestedAt: string | null;
  scheduledFor: string | null;
}

/** Generates a 32+ char Idempotency-Key (backend requires 8–128 chars). */
export function createDeletionIdempotencyKey(): string {
  const randA = Math.random().toString(36).slice(2, 12);
  const randB = Math.random().toString(36).slice(2, 12);
  return `del-${Date.now()}-${randA}-${randB}`;
}

function toBlocker(raw: any): DeletionBlocker {
  return {
    code: String(raw?.code ?? ''),
    message: typeof raw?.message === 'string' && raw.message ? raw.message : '',
    details: raw?.details && typeof raw.details === 'object' ? raw.details : null,
  };
}

function toDeletionStatus(res: any): DeletionStatus {
  const balanceRaw = res?.wallet_balance;
  const walletBalance =
    balanceRaw == null || !Number.isFinite(Number(balanceRaw)) ? null : Number(balanceRaw);
  const graceRaw = res?.grace_days ?? res?.grace_period_days;
  const gracePeriodDays =
    graceRaw == null || !Number.isFinite(Number(graceRaw)) ? null : Number(graceRaw);
  return {
    canDelete: Boolean(res?.can_delete),
    blockers: Array.isArray(res?.blockers) ? res.blockers.map(toBlocker) : [],
    walletBalance,
    walletAckRequired: Boolean(res?.wallet_ack_required),
    gracePeriodDays,
  };
}

const DELETION_OTP_MESSAGES: Record<string, string> = {
  OTP_INVALID: 'That code is incorrect. Please check the SMS and try again.',
  OTP_EXPIRED: 'This code has expired. Tap Resend OTP to get a new one.',
  OTP_ATTEMPTS_EXCEEDED: 'Too many wrong attempts. Request a new code to try again.',
};

export const deletionApi = {
  /** GET /me/deletion — checks whether this partner account can be closed and lists blockers. */
  getStatus: async (signal?: AbortSignal): Promise<DeletionStatus> => {
    const res = await request<any>({ url: '/me/deletion', signal });
    return toDeletionStatus(res);
  },

  /** POST /me/deletion/otp — sends a deletion confirmation OTP to the account's phone. */
  requestOtp: async (): Promise<DeletionOtpChallenge> => {
    const res = await request<any>({ method: 'POST', url: '/me/deletion/otp' });
    return {
      phoneMasked: typeof res?.phone_masked === 'string' ? res.phone_masked : '',
      expiresInSeconds:
        typeof res?.expires_in_seconds === 'number' && res.expires_in_seconds > 0
          ? res.expires_in_seconds
          : 300,
    };
  },

  /**
   * POST /me/deletion — confirms permanent deletion with OTP + Idempotency-Key.
   * 422 OTP errors are surfaced cleanly without revoking the local session.
   */
  confirmDeletion: async (input: ConfirmDeletionInput): Promise<ConfirmDeletionResult> => {
    const trimmedReason = input.reason?.trim();
    try {
      const res = await request<any>({
        method: 'POST',
        url: '/me/deletion',
        headers: { 'Idempotency-Key': input.idempotencyKey },
        data: {
          otp: input.otp.trim(),
          ...(trimmedReason ? { reason: trimmedReason } : {}),
          acknowledge_wallet_forfeit: input.acknowledgeWalletForfeit === true,
        },
      });
      return {
        ...toDeletionStatus(res),
        state: res?.state === 'SCHEDULED' ? 'SCHEDULED' : 'NONE',
        requestedAt: typeof res?.requested_at === 'string' ? res.requested_at : null,
        scheduledFor: typeof res?.scheduled_for === 'string' ? res.scheduled_for : null,
      };
    } catch (error) {
      const apiError = toApiError(error);
      if (apiError.status === 422 && apiError.code && DELETION_OTP_MESSAGES[apiError.code]) {
        throw new ApiError(
          DELETION_OTP_MESSAGES[apiError.code],
          'http',
          apiError.status,
          apiError.code,
          apiError.details,
        );
      }
      throw apiError;
    }
  },
};
