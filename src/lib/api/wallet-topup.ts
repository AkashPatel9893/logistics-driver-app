import { request } from './client';
import type { WalletSource } from './models';

/**
 * Backend Easebuzz upstream timeout is 20s and `start_seamless` makes two sequential Easebuzz
 * calls (`initiateLink` + `initiate_seamless_payment`), so payment calls need >40s headroom.
 */
const PAYMENT_TIMEOUT_MS = 45_000;

/** Deep link the backend's Easebuzz return page redirects back to. */
export const PAYMENT_RETURN_URL = 'ryno://payments/return';

/** UPI ID pattern matching backend `payment/checkout.py` VPA_PATTERN. */
export const VPA_PATTERN = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/;

export type WalletTopupMethod =
  | { kind: 'UPI_INTENT' }
  | { kind: 'UPI_COLLECT'; vpa: string }
  | { kind: 'CARD' }
  | { kind: 'NETBANKING'; bankCode: string; label: string }
  | { kind: 'WALLET'; bankCode: string; label: string };

export type WalletTopupMethodKind = WalletTopupMethod['kind'];

export interface CheckoutOption {
  code: string;
  label: string;
  popular: boolean;
}

export interface CheckoutOptions {
  upiIntent: boolean;
  upiCollect: boolean;
  cards: boolean;
  netbanking: CheckoutOption[];
  wallets: CheckoutOption[];
}

export type NextAction =
  | { type: 'upi_intent'; upiUri: string }
  | { type: 'upi_collect'; expiresAt: string | null }
  | { type: 'redirect'; url: string };

export type PaymentState = 'open' | 'paid' | 'failed';

export interface TopupPaymentRecord {
  id: string;
  paymentReference: string | null;
  amount: number;
  status: string;
  state: PaymentState;
  paidAt: string | null;
  failureCode: string | null;
}

interface RawOption {
  code: string;
  label?: string | null;
  popular?: boolean | null;
}

interface RawOptions {
  upi_intent?: boolean | null;
  upi_collect?: boolean | null;
  cards?: boolean | null;
  netbanking?: RawOption[] | null;
  wallets?: RawOption[] | null;
}

interface RawPayment {
  id: string;
  payment_reference?: string | null;
  amount: number | string;
  status: string;
  paid_at?: string | null;
  failure_code?: string | null;
}

interface RawStart {
  next_action?: {
    type?: string;
    upi_uri?: string | null;
    url?: string | null;
    expires_at?: string | null;
  } | null;
}

const PAID_STATUSES = new Set(['SUCCESS', 'CAPTURED', 'PAID', 'PARTIALLY_REFUNDED', 'REFUNDED']);
const FAILED_STATUSES = new Set(['FAILED', 'CANCELLED']);

function stateOf(status: string): PaymentState {
  const upper = status.toUpperCase();
  if (PAID_STATUSES.has(upper)) return 'paid';
  if (FAILED_STATUSES.has(upper)) return 'failed';
  return 'open';
}

function mapPayment(raw: RawPayment): TopupPaymentRecord {
  const status = String(raw.status ?? '');
  return {
    id: String(raw.id),
    paymentReference: raw.payment_reference ? String(raw.payment_reference) : null,
    amount: Number(raw.amount) || 0,
    status,
    state: stateOf(status),
    paidAt: raw.paid_at ?? null,
    failureCode: raw.failure_code ?? null,
  };
}

function mapOptions(list: RawOption[] | null | undefined): CheckoutOption[] {
  return (list ?? [])
    .filter((o) => typeof o.code === 'string' && o.code.length > 0)
    .map((o) => ({ code: o.code, label: o.label?.trim() || o.code, popular: o.popular === true }));
}

function mapNextAction(raw: RawStart): NextAction {
  const action = raw.next_action;
  if (action?.type === 'upi_intent' && action.upi_uri) {
    return { type: 'upi_intent', upiUri: action.upi_uri };
  }
  if (action?.type === 'upi_collect') {
    return { type: 'upi_collect', expiresAt: action.expires_at ?? null };
  }
  if (action?.type === 'redirect' && action.url) {
    return { type: 'redirect', url: action.url };
  }
  throw new Error('The payment could not be started. Please try another method.');
}

/** Backend `payment_method_type` accepted by `/partner/wallet/topups/online` and `/fleet/wallet/topups/online`. */
function topupMethodType(method: WalletTopupMethod): 'UPI' | 'CARD' | 'NETBANKING' {
  if (method.kind === 'CARD') return 'CARD';
  if (method.kind === 'UPI_INTENT' || method.kind === 'UPI_COLLECT') return 'UPI';
  return 'NETBANKING';
}

/** Body sent to `POST /payments/{id}/easebuzz/start`. */
function startMethodBody(method: WalletTopupMethod): Record<string, string> {
  switch (method.kind) {
    case 'UPI_INTENT':
      return { method: 'UPI_INTENT' };
    case 'UPI_COLLECT':
      return { method: 'UPI_COLLECT', vpa: method.vpa.trim() };
    case 'CARD':
      return { method: 'CARD' };
    case 'NETBANKING':
      return { method: 'NETBANKING', bank_code: method.bankCode };
    case 'WALLET':
      return { method: 'WALLET', bank_code: method.bankCode };
  }
}

export function makePaymentIdempotencyKey(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const walletTopupApi = {
  getOptions: async (signal?: AbortSignal): Promise<CheckoutOptions> => {
    const raw = await request<RawOptions>({ url: '/payments/easebuzz/options', signal });
    return {
      upiIntent: raw.upi_intent !== false,
      upiCollect: raw.upi_collect !== false,
      cards: raw.cards === true,
      netbanking: mapOptions(raw.netbanking),
      wallets: mapOptions(raw.wallets),
    };
  },

  createTopup: async (
    source: WalletSource,
    amount: number,
    method: WalletTopupMethod,
    idempotencyKey: string,
  ): Promise<TopupPaymentRecord> =>
    mapPayment(
      await request<RawPayment>({
        method: 'POST',
        url: source === 'fleet' ? '/fleet/wallet/topups/online' : '/partner/wallet/topups/online',
        headers: { 'Idempotency-Key': idempotencyKey },
        data: { amount, payment_method_type: topupMethodType(method) },
        timeout: PAYMENT_TIMEOUT_MS,
      }),
    ),

  startCheckout: async (
    paymentId: string,
    method: WalletTopupMethod,
    idempotencyKey: string,
  ): Promise<NextAction> =>
    mapNextAction(
      await request<RawStart>({
        method: 'POST',
        url: `/payments/${paymentId}/easebuzz/start`,
        headers: { 'Idempotency-Key': idempotencyKey },
        data: { ...startMethodBody(method), return_url: PAYMENT_RETURN_URL },
        timeout: PAYMENT_TIMEOUT_MS,
      }),
    ),

  syncPayment: async (paymentId: string): Promise<TopupPaymentRecord> =>
    mapPayment(
      await request<RawPayment>({
        method: 'POST',
        url: `/payments/${paymentId}/sync`,
        timeout: PAYMENT_TIMEOUT_MS,
      }),
    ),

  getPayment: async (paymentId: string, signal?: AbortSignal): Promise<TopupPaymentRecord> =>
    mapPayment(await request<RawPayment>({ url: `/payments/${paymentId}`, signal })),
};
