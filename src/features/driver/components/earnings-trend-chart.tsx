import { useState } from 'react';

import { AppPressable, AppText, AppView } from '@/components/ui';
import { formatRupees } from '@/lib/format';

export interface EarningsTrendChartProps {
  title: string;
  buckets: { label: string; amount: number }[];
  className?: string;
}

/** Short tick text for dense 15–31 day charts ("11 Dec" → "11", "12-11" → "11"). */
function compactTickLabel(label: string): string {
  const spacePart = label.split(' ')[0];
  if (spacePart && /^\d{1,2}$/.test(spacePart)) return spacePart;
  const dashPart = label.split('-').at(-1);
  if (dashPart && /^\d{1,2}$/.test(dashPart)) return String(Number(dashPart));
  return label;
}

/** Picks ~5 evenly spaced indices (always including first and last) for dense month labels. */
function axisTickIndices(count: number): number[] {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i);
  const steps = 4;
  const set = new Set<number>([0, count - 1]);
  for (let i = 1; i < steps; i++) {
    set.add(Math.round((i * (count - 1)) / steps));
  }
  return Array.from(set).sort((a, b) => a - b);
}

export function EarningsTrendChart({ title, buckets, className = '' }: EarningsTrendChartProps) {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);
  const activeIdx =
    selectedIdx !== null && selectedIdx < buckets.length ? selectedIdx : buckets.length - 1;
  const selected = buckets[activeIdx];
  const maxAmount = Math.max(1, ...buckets.map((b) => b.amount));

  if (!selected) return null;

  const isDense = buckets.length > 7;
  const isSingle = buckets.length === 1;
  const tickIndices = axisTickIndices(buckets.length);

  return (
    <AppView className={`rounded-3xl border border-border bg-card p-4 shadow-sm ${className}`}>
      <AppView row className="items-center justify-between pb-4">
        <AppView>
          <AppText className="text-[13px] font-semibold text-muted">{title}</AppText>
          <AppText className="mt-0.5 text-[20px] font-extrabold tabular-nums text-foreground">
            {formatRupees(selected.amount)}
          </AppText>
        </AppView>
        <AppView className="rounded-full bg-brand/10 px-3 py-1">
          <AppText className="text-[12px] font-bold text-brand">{selected.label}</AppText>
        </AppView>
      </AppView>

      {/* Dedicated plot area so 100% height bars never push x-axis labels out of bounds. */}
      <AppView className="h-36 w-full flex-row items-end justify-between pt-2">
        {buckets.map((bucket, idx) => {
          const isSelected = idx === activeIdx;
          const heightPct = bucket.amount > 0 ? Math.max(8, (bucket.amount / maxAmount) * 100) : 4;
          return (
            <AppPressable
              key={`${bucket.label}-${idx}`}
              onPress={() => setSelectedIdx(idx)}
              hitSlop={isDense ? { left: 3, right: 3, top: 8, bottom: 8 } : undefined}
              accessibilityLabel={`${bucket.label}: ${formatRupees(bucket.amount)}`}
              className="h-full flex-1 items-center justify-end px-[1px]"
            >
              <AppView
                style={{ height: `${heightPct}%` }}
                className={`${
                  isSingle
                    ? 'w-12 rounded-t-xl'
                    : isDense
                      ? 'w-full max-w-[8px] rounded-t-md'
                      : 'w-6 rounded-t-xl'
                } ${isSelected ? 'bg-brand' : 'bg-surface-muted'}`}
              />
            </AppPressable>
          );
        })}
      </AppView>

      {/* X-axis labels: every bucket for <=7 days; evenly spaced date ticks for 8–31 days. */}
      {isDense ? (
        <AppView row className="mt-2 items-center justify-between px-0.5">
          {tickIndices.map((idx) => {
            const bucket = buckets[idx];
            if (!bucket) return null;
            const isSelected = idx === activeIdx;
            return (
              <AppText
                key={`${bucket.label}-${idx}`}
                numberOfLines={1}
                className={`text-[11px] tabular-nums ${
                  isSelected ? 'font-black text-brand' : 'font-semibold text-muted'
                }`}
              >
                {compactTickLabel(bucket.label)}
              </AppText>
            );
          })}
        </AppView>
      ) : (
        <AppView row className="mt-2 items-center justify-between">
          {buckets.map((bucket, idx) => {
            const isSelected = idx === activeIdx;
            return (
              <AppView key={`${bucket.label}-${idx}`} className="flex-1 items-center">
                <AppText
                  numberOfLines={1}
                  className={`text-[11px] ${
                    isSelected ? 'font-black text-brand' : 'font-semibold text-muted'
                  }`}
                >
                  {bucket.label}
                </AppText>
              </AppView>
            );
          })}
        </AppView>
      )}
    </AppView>
  );
}
