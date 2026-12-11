import { AppText, AppView, Icon } from '@/components/ui';
import type { CollectionBreakdown } from '@/lib/api/models';
import { formatRupees } from '@/lib/format';

/**
 * Keeps collection clean with one total: only highlights adjustments (coupon discount or waiting
 * charge) that explain why the final amount differs from the initial quote.
 */
export function CollectionBreakdownCard({ breakdown }: { breakdown: CollectionBreakdown }) {
  const discount = Math.abs(Number(breakdown.discount) || 0);
  const waitingCharge = Math.max(0, Number(breakdown.waitingCharge) || 0);

  if (discount === 0 && waitingCharge === 0) return null;

  return (
    <AppView className="gap-2">
      {discount > 0 ? (
        <AppView row className="items-center gap-2 rounded-2xl bg-emerald-500/10 p-3">
          <Icon name="tag.fill" size={16} color="#059669" />
          <AppText className="flex-1 text-[13px] font-bold text-emerald-700 dark:text-emerald-400">
            Includes a {formatRupees(discount)} coupon discount
          </AppText>
        </AppView>
      ) : null}
      {waitingCharge > 0 ? (
        <AppView row className="items-center gap-2 rounded-2xl bg-amber-500/10 p-3">
          <Icon name="clock" size={16} color="#d97706" />
          <AppText className="flex-1 text-[13px] font-bold text-amber-800 dark:text-amber-300">
            Includes {formatRupees(waitingCharge)} waiting charge
          </AppText>
        </AppView>
      ) : null}
    </AppView>
  );
}
