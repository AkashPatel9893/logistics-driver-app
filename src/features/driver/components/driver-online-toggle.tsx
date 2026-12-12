import { useState } from 'react';
import { Switch } from 'react-native';

import { AppSpinner, AppText, AppView } from '@/components/ui';
import { useThemeColors } from '@/theme/use-theme-color';

export interface DriverOnlineToggleProps {
  isOnline: boolean;
  onToggle: (next: boolean) => void;
  /** Why the driver can't go online, shown instead of the usual hint. */
  blockedReason?: string | null;
  busy?: boolean;
  className?: string;
}

export function DriverOnlineToggle({
  isOnline,
  onToggle,
  blockedReason,
  busy = false,
  className = '',
}: DriverOnlineToggleProps) {
  // Flip at once and let the server catch up, so the switch never waits on the network
  // (waiting made it snap back, then jump). It resyncs to the real state when the call ends.
  // `pending` holds the tapped value only while the request runs; afterwards the real state wins.
  const [pending, setPending] = useState<boolean | null>(null);
  const [trackOff, trackOn, thumbColor] = useThemeColors(['border-strong', 'success', 'thumb']);
  const shown = busy && pending !== null ? pending : isOnline;

  const handleChange = (next: boolean) => {
    if (busy) return;
    setPending(next);
    onToggle(next);
  };

  // Going online waits for a GPS fix (up to 10 s); say so, or taps in that time look ignored.
  const hint =
    busy && pending !== null
      ? pending
        ? 'Going online… getting your location'
        : 'Going offline…'
      : shown
        ? 'Receiving delivery requests nearby'
        : (blockedReason ?? 'Go online to receive delivery requests');

  return (
    <AppView
      className={`flex-row items-center justify-between rounded-2xl border px-4 py-3.5 shadow-card-subtle ${
        shown ? 'border-success/30 bg-success-soft' : 'border-divider bg-surface'
      } ${className}`}
    >
      <AppView className="min-w-0 flex-1 pr-3">
        <AppView row className="items-center gap-2">
          <AppView className={`size-2.5 rounded-full ${shown ? 'bg-success' : 'bg-subtle'}`} />
          <AppText
            className={`text-label-md font-bold ${shown ? 'text-success' : 'text-foreground'}`}
          >
            {shown ? "You're online" : "You're offline"}
          </AppText>
        </AppView>
        <AppText
          className={`mt-0.5 text-paragraph-xs font-medium ${shown ? 'text-success' : 'text-muted'}`}
        >
          {hint}
        </AppText>
      </AppView>

      {busy ? <AppSpinner tone={shown ? 'success' : 'muted'} style={{ marginRight: 8 }} /> : null}
      <Switch
        value={shown}
        disabled={busy}
        onValueChange={handleChange}
        accessibilityLabel={shown ? 'Go offline' : 'Go online'}
        trackColor={{ false: trackOff, true: trackOn }}
        thumbColor={thumbColor}
      />
    </AppView>
  );
}
