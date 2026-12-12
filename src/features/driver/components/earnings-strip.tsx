import { useRouter } from 'expo-router';
import { useState } from 'react';

import { AppPressable, AppText, AppView, Icon } from '@/components/ui';
import { useFleetStore } from '@/features/fleet/use-fleet-store';
import { useTrips } from '@/hooks/use-earnings';
import { formatRupees } from '@/lib/format';

export interface EarningsStripProps {
  earningsToday?: number;
  tripsToday?: number;
  walletBalance?: number;
}

function Figure({ label, value, onPress }: { label: string; value: string; onPress?: () => void }) {
  return (
    <AppPressable
      onPress={onPress}
      disabled={!onPress}
      pressScale={0.98}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${label} ${value}`}
      className="flex-1 gap-1 rounded-2xl border border-divider bg-surface-muted px-3.5 py-3 active:bg-border/40"
    >
      <AppText numberOfLines={1} className="text-label-xs font-medium text-muted">
        {label}
      </AppText>
      <AppText
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.6}
        className="text-heading-xs font-extrabold tabular-nums text-foreground"
      >
        {value}
      </AppText>
    </AppPressable>
  );
}

/** Today's earnings in one line; tap to open wallet balance and the last trip. */
export function EarningsStrip({ earningsToday, tripsToday, walletBalance }: EarningsStripProps) {
  const router = useRouter();
  const isOwner = useFleetStore((s) => s.dashboardRole) === 'owner';
  const [open, setOpen] = useState(false);
  // The last trip needs the trip list, so it is only fetched once the strip is opened.
  const trips = useTrips({ enabled: open && !isOwner });
  const last = trips.data
    ?.slice()
    .sort((a, b) => new Date(b.endedAt).getTime() - new Date(a.endedAt).getTime())[0];
  const money = (value?: number) => (value == null ? '—' : formatRupees(value));

  return (
    <AppView className="overflow-hidden rounded-3xl border border-divider bg-surface shadow-card-subtle">
      <AppPressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Today's earnings ${money(earningsToday)}`}
        className="flex-row items-center justify-between px-4 py-3.5"
      >
        <AppView className="flex-1 pr-3">
          <AppText className="text-label-md font-bold text-foreground">
            Today&apos;s earnings
          </AppText>
          {tripsToday != null ? (
            <AppText className="mt-0.5 text-label-xs font-medium text-muted">
              {tripsToday} {tripsToday === 1 ? 'trip' : 'trips'} today
            </AppText>
          ) : null}
        </AppView>
        <AppView row className="items-center gap-2">
          <AppText className="text-heading-xs font-black tabular-nums text-foreground">
            {money(earningsToday)}
          </AppText>
          <AppView center className="size-7 rounded-full bg-surface-muted">
            <Icon name={open ? 'chevron.up' : 'chevron.down'} size={14} tone="icon-strong" />
          </AppView>
        </AppView>
      </AppPressable>

      {open ? (
        <AppView className="gap-3 border-t border-divider px-3.5 pb-3.5 pt-3">
          <AppView row className="gap-2.5">
            <Figure
              label={isOwner ? 'Fleet wallet' : 'Wallet balance'}
              value={money(walletBalance)}
              onPress={() => router.push('/wallet')}
            />
            {!isOwner ? (
              <Figure
                label="Last trip"
                value={trips.isLoading ? '…' : last ? formatRupees(last.driverEarning) : '—'}
                onPress={() => router.push('/(tabs)/orders')}
              />
            ) : null}
          </AppView>
          <AppPressable
            onPress={() => router.push(isOwner ? '/wallet' : '/earnings')}
            className="flex-row items-center justify-center gap-1 py-1"
            accessibilityRole="link"
          >
            <AppText className="text-label-sm font-bold text-brand-strong">
              {isOwner ? 'View fleet wallet' : 'View earnings'}
            </AppText>
            <Icon name="chevron.right" size={13} tone="brand-strong" />
          </AppPressable>
        </AppView>
      ) : null}
    </AppView>
  );
}
