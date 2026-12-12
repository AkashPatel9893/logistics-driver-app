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
        <AppView row className="items-center gap-2 rounded-2xl bg-success-soft p-3">
          <Icon name="tag.fill" size={16} tone="success" />
          <AppText className="flex-1 text-label-sm font-semibold text-success">
            Includes a {formatRupees(discount)} coupon discount
          </AppText>
        </AppView>
      ) : null}
      {waitingCharge > 0 ? (
        <AppView row className="items-center gap-2 rounded-2xl bg-warning-soft p-3">
          <Icon name="clock" size={16} tone="warning" />
          <AppText className="flex-1 text-label-sm font-semibold text-warning">
            Includes {formatRupees(waitingCharge)} waiting charge
          </AppText>
        </AppView>
      ) : null}
    </AppView>
  );
}
