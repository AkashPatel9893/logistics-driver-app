import { AppPressable, AppText, AppView, Icon } from '@/components/ui';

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

export interface StepRowProps {
  title: string;
  detail: string | null;
  state: StepState;
  /** The next step to do: drawn filled so the driver knows where to tap. */
  highlighted?: boolean;
  optional?: boolean;
  onPress: () => void;
}

export function StepRow({ title, detail, state, highlighted, optional, onPress }: StepRowProps) {
  const detailColor =
    state === 'review'
      ? 'text-amber-600 dark:text-amber-400'
      : state === 'rejected'
        ? 'text-red-600 dark:text-red-400'
        : state === 'verified'
          ? 'text-emerald-600 dark:text-emerald-400'
          : 'text-muted';

  return (
    <AppPressable
      onPress={onPress}
      pressScale={0.98}
      accessibilityRole="button"
      accessibilityLabel={`${title}${detail ? `, ${detail}` : ''}`}
      className={`flex-row items-center gap-3 rounded-2xl px-4 py-4 ${
        highlighted ? 'bg-brand shadow-md' : 'border border-border/80 bg-surface shadow-sm'
      }`}
    >
      <StepStatusIcon state={state} />
      <AppView className="flex-1">
        <AppText
          className={`text-[15px] font-bold ${highlighted ? 'text-brand-foreground' : 'text-foreground'}`}
        >
          {title}
          {optional ? (
            <AppText
              className={`text-[13px] font-medium ${highlighted ? 'text-brand-foreground' : 'text-muted'}`}
            >
              {' '}
              (optional)
            </AppText>
          ) : null}
        </AppText>
        {detail ? (
          <AppText
            numberOfLines={2}
            className={`mt-0.5 text-[12px] font-medium ${highlighted ? 'text-brand-foreground/90' : detailColor}`}
          >
            {detail}
          </AppText>
        ) : null}
      </AppView>
      {state === 'todo' || state === 'rejected' || highlighted ? (
        <Icon
          name="chevron.right"
          size={16}
          tone={highlighted ? 'brand-foreground' : 'icon-subtle'}
        />
      ) : null}
    </AppPressable>
  );
}
