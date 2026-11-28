import { AppText, AppView, Icon } from '@/components/ui';

export function TipsCard({ title, tips }: { title: string; tips: string[] }) {
  return (
    <AppView className="gap-2 rounded-2xl border border-border/80 bg-surface p-4">
      <AppText className="text-[13px] font-bold text-foreground">{title}</AppText>
      {tips.map((tip) => (
        <AppView key={tip} row className="items-start gap-2">
          <Icon name="checkmark.circle.fill" size={15} tone="success" />
          <AppText className="flex-1 text-[12px] leading-4 text-muted">{tip}</AppText>
        </AppView>
      ))}
    </AppView>
  );
}
