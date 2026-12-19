import type { ChosenPaymentMethod, PaymentMode, PaymentSplitMode } from '@/lib/api/models';
import { formatRupees } from '@/lib/format';

export interface SplitSummaryInput {
  totalFare: number;
  walletPart: number;
  cashToCollect: number;
  paymentSplitMode: PaymentSplitMode;
  paymentMode: PaymentMode;
  chosenMethod: ChosenPaymentMethod;
}

/** Standard split breakdown line matching §16.2: "Total ₹450 · Paid from wallet ₹300 · Collect ₹150". */
export function formatWalletSplitLine(
  totalFare: number,
  walletPart: number,
  cashToCollect: number,
): string {
  return `Total ${formatRupees(totalFare)} · Paid from wallet ${formatRupees(walletPart)} · Collect ${formatRupees(cashToCollect)}`;
}

/** Payment pill badge label & tone for offers and cards. */
export function paymentBadgeInfo(input: SplitSummaryInput): {
  label: string;
  tone: 'success' | 'warning';
} {
  if (input.paymentSplitMode === 'wallet') {
    return { label: 'RYNO Wallet', tone: 'success' };
  }
  if (input.paymentSplitMode === 'split' && input.walletPart > 0) {
    const label = input.chosenMethod === 'UPI' ? 'Wallet + UPI' : 'Wallet + Cash';
    return { label, tone: 'warning' };
  }
  const isCash = input.paymentMode === 'cash';
  const paysByUpi = isCash && input.chosenMethod === 'UPI';
  return {
    label: paysByUpi ? 'UPI' : isCash ? 'Cash' : 'Paid online',
    tone: isCash ? 'warning' : 'success',
  };
}
