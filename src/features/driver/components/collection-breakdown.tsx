import { AppText, AppView, Icon } from '@/components/ui';
import type { CollectionBreakdown } from '@/lib/api/models';
import { formatRupees } from '@/lib/format';

/**
 * The app shows one total to collect, never the fare lines. The only part named is the coupon
 * discount, so the driver knows why the amount is lower than the quoted fare.
 */
export function CollectionBreakdownCard({ breakdown }: { breakdown: CollectionBreakdown }) {
  const discount = Math.abs(breakdown.discount);
  if (discount === 0) return null;
  return (
    <AppView row className="items-center gap-2 rounded-2xl bg-emerald-500/10 p-3">
      <Icon name="tag.fill" size={16} color="#059669" />
      <AppText className="flex-1 text-[13px] font-bold text-emerald-700 dark:text-emerald-400">
        Includes a {formatRupees(discount)} coupon discount
      </AppText>
    </AppView>
  );
}
