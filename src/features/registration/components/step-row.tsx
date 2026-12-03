import { AppPressable, AppText, AppView, Icon, type IconName } from '@/components/ui';
import { cn } from '@/lib/cn';

import type { StepState } from '../registration-steps';

export function StepStatusIcon({ state }: { state: StepState }) {
  if (state === 'verified' || state === 'selected') {
    return <Icon name="checkmark.circle.fill" size={22} tone="success" />;
  }
  if (state === 'review') {
    return (
      <AppView className="h-[22px] w-[22px] items-center justify-center rounded-full bg-amber-500">
        <AppText className="text-[13px] font-black text-white">!</AppText>
      </AppView>
    );
  }
  if (state === 'rejected') {
    return <Icon name="exclamationmark.triangle.fill" size={20} color="#dc2626" />;
  }
  return null;
}

/** Status words and colours, shared by the pill and the icon tile. */
const LOOK: Record<StepState, { pill: string | null; tile: string; text: string; color: string }> =
  {
    todo: { pill: null, tile: 'bg-surface-muted', text: 'text-muted', color: '#78716c' },
    selected: {
      pill: 'Done',
      tile: 'bg-emerald-500/10',
      text: 'text-emerald-700 dark:text-emerald-400',
      color: '#059669',
    },
    verified: {
      pill: 'Verified',
      tile: 'bg-emerald-500/10',
      text: 'text-emerald-700 dark:text-emerald-400',
      color: '#059669',
    },
    review: {
      pill: 'In review',
      tile: 'bg-amber-500/10',
      text: 'text-amber-700 dark:text-amber-400',
      color: '#d97706',
    },
    rejected: {
      pill: 'Fix needed',
      tile: 'bg-red-500/10',
      text: 'text-red-700 dark:text-red-400',
      color: '#dc2626',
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
  onPress: () => void;
}

export function StepRow({
  title,
  detail,
  state,
  icon = 'doc.text.fill',
  highlighted,
  optional,
  onPress,
}: StepRowProps) {
  const look = LOOK[state];
  const done = state === 'verified' || state === 'selected';

  return (
    <AppPressable
      onPress={onPress}
      pressScale={0.98}
      accessibilityRole="button"
      accessibilityLabel={[title, look.pill, detail].filter(Boolean).join(', ')}
      className={cn(
        'flex-row items-center gap-3 rounded-[20px] border p-3.5',
        highlighted ? 'border-brand bg-brand-soft' : 'border-border/80 bg-surface',
      )}
    >
      <AppView
        style={{ width: 44, height: 44, borderRadius: 14 }}
        className={cn('items-center justify-center', highlighted ? 'bg-brand' : look.tile)}
      >
        {done ? (
          <Icon name="checkmark" size={20} color={look.color} />
        ) : (
          <Icon
            name={icon}
            size={20}
            {...(highlighted
              ? { tone: 'brand-foreground' as const }
              : state === 'todo'
                ? { tone: 'icon-subtle' as const }
                : { color: look.color })}
          />
        )}
      </AppView>

      <AppView className="flex-1">
        <AppText className="text-[15px] font-bold text-foreground" numberOfLines={1}>
          {title}
          {optional ? (
            <AppText className="text-[13px] font-medium text-muted"> (optional)</AppText>
          ) : null}
        </AppText>
        {detail ? (
          <AppText
            numberOfLines={2}
            className={cn(
              'mt-0.5 text-[12px] font-medium',
              state === 'rejected' ? look.text : 'text-muted',
            )}
          >
            {detail}
          </AppText>
        ) : null}
      </AppView>

      {highlighted ? (
        <AppView row className="items-center gap-1 rounded-full bg-brand px-3 py-1.5">
          <AppText className="text-[12px] font-extrabold text-brand-foreground">Start</AppText>
          <Icon name="chevron.right" size={12} tone="brand-foreground" />
        </AppView>
      ) : look.pill ? (
        <AppView className={cn('rounded-full px-2.5 py-1', look.tile)}>
          <AppText className={cn('text-[11px] font-extrabold', look.text)}>{look.pill}</AppText>
        </AppView>
      ) : (
        <Icon name="chevron.right" size={16} tone="icon-subtle" />
      )}
    </AppPressable>
  );
}
