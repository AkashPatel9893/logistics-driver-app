import {
  AppPressable,
  AppText,
  AppView,
  Icon,
  StatusTag,
  type IconName,
  type StatusTagTone,
} from '@/components/ui';
import { cn } from '@/lib/cn';
import type { ThemeColor } from '@/theme/use-theme-color';

import type { StepState } from '../registration-steps';

export function StepStatusIcon({ state }: { state: StepState }) {
  if (state === 'verified' || state === 'selected') {
    return <Icon name="checkmark.circle.fill" size={22} tone="success" />;
  }
  if (state === 'review') {
    return (
      <AppView className="h-[22px] w-[22px] items-center justify-center rounded-full bg-warning">
        <AppText className="text-label-sm font-black text-brand-foreground">!</AppText>
      </AppView>
    );
  }
  if (state === 'rejected') {
    return <Icon name="exclamationmark.triangle.fill" size={20} tone="danger" />;
  }
  return null;
}

/** Status words and semantic tokens, shared by the StatusTag pill and the icon tile. */
const LOOK: Record<
  StepState,
  {
    pill: string | null;
    pillTone: StatusTagTone;
    tile: string;
    text: string;
    iconTone: ThemeColor;
  }
> = {
  todo: {
    pill: null,
    pillTone: 'neutral',
    tile: 'bg-surface-muted',
    text: 'text-muted',
    iconTone: 'icon-subtle',
  },
  selected: {
    pill: 'Done',
    pillTone: 'success',
    tile: 'bg-success-soft',
    text: 'text-success',
    iconTone: 'success',
  },
  verified: {
    pill: 'Verified',
    pillTone: 'success',
    tile: 'bg-success-soft',
    text: 'text-success',
    iconTone: 'success',
  },
  review: {
    pill: 'In review',
    pillTone: 'warning',
    tile: 'bg-warning-soft',
    text: 'text-warning',
    iconTone: 'warning',
  },
  rejected: {
    pill: 'Fix needed',
    pillTone: 'danger',
    tile: 'bg-danger-soft',
    text: 'text-danger',
    iconTone: 'danger',
  },
};

export interface StepRowProps {
  title: string;
  detail: string | null;
  state: StepState;
  /** What the step is about, drawn in a tile on the left. */
  icon?: IconName;
  /** The next step to do: outlined in the brand colour with a Start pill. */
  highlighted?: boolean;
  optional?: boolean;
  /** False when informational only (e.g. fleet-owner-managed vehicle steps). */
  blocking?: boolean;
  onPress: () => void;
}

export function StepRow({
  title,
  detail,
  state,
  icon = 'doc.text.fill',
  highlighted,
  optional,
  blocking = true,
  onPress,
}: StepRowProps) {
  const look = LOOK[state];
  const done = state === 'verified' || state === 'selected';
  const isNonBlockingInfo = !blocking && state === 'todo';
  const showHighlight = Boolean(highlighted && blocking);
  const pillLabel = isNonBlockingInfo ? 'Fleet managed' : look.pill;
  const pillTone: StatusTagTone = isNonBlockingInfo ? 'neutral' : look.pillTone;

  return (
    <AppPressable
      onPress={onPress}
      pressScale={0.98}
      accessibilityRole="button"
      accessibilityLabel={[title, pillLabel, detail].filter(Boolean).join(', ')}
      className={cn(
        'flex-row items-center gap-3 rounded-[20px] border p-3.5 shadow-card-subtle',
        showHighlight ? 'border-brand bg-brand-soft' : 'border-divider bg-surface',
      )}
    >
      <AppView
        style={{ width: 44, height: 44, borderRadius: 14 }}
        className={cn('items-center justify-center', showHighlight ? 'bg-brand' : look.tile)}
      >
        {done ? (
          <Icon name="checkmark" size={20} tone={look.iconTone} />
        ) : (
          <Icon name={icon} size={20} tone={showHighlight ? 'brand-foreground' : look.iconTone} />
        )}
      </AppView>

      <AppView className="flex-1">
        <AppText className="text-label-md font-bold text-foreground" numberOfLines={1}>
          {title}
          {optional ? (
            <AppText className="text-label-sm font-medium text-muted"> (optional)</AppText>
          ) : null}
        </AppText>
        {detail ? (
          <AppText
            numberOfLines={2}
            className={cn(
              'mt-0.5 text-label-xs font-medium',
              state === 'rejected' ? look.text : 'text-muted',
            )}
          >
            {detail}
          </AppText>
        ) : null}
      </AppView>

      {showHighlight ? (
        <AppView row className="items-center gap-1 rounded-full bg-brand px-3 py-1.5">
          <AppText className="text-label-xs font-extrabold text-brand-foreground">Start</AppText>
          <Icon name="chevron.right" size={12} tone="brand-foreground" />
        </AppView>
      ) : pillLabel ? (
        <StatusTag label={pillLabel} tone={pillTone} />
      ) : (
        <Icon name="chevron.right" size={16} tone="icon-subtle" />
      )}
    </AppPressable>
  );
}
