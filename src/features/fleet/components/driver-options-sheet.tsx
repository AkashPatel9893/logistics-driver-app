import {
  AppPressable,
  AppSheetModal,
  AppText,
  AppView,
  Button,
  Icon,
  type IconName,
} from '@/components/ui';

export interface DriverOption {
  key: string;
  icon: IconName;
  title: string;
  detail: string;
  danger?: boolean;
  onPress: () => void;
}

export interface DriverOptionsSheetProps {
  visible: boolean;
  title: string;
  options: DriverOption[];
  busy?: boolean;
  onClose: () => void;
}

/** What the fleet owner can do about a vehicle's driver, as a bottom sheet. */
export function DriverOptionsSheet({
  visible,
  title,
  options,
  busy = false,
  onClose,
}: DriverOptionsSheetProps) {
  return (
    <AppSheetModal
      visible={visible}
      onClose={onClose}
      title={title}
      subtitle="A vehicle has one driver, and a driver has one vehicle."
    >
      <AppView className="gap-2.5">
        {options.map((option) => (
          <AppPressable
            key={option.key}
            onPress={option.onPress}
            disabled={busy}
            pressScale={0.98}
            accessibilityRole="button"
            className={`flex-row items-center gap-3 rounded-2xl border p-3.5 ${
              option.danger
                ? 'border-danger-border bg-danger-soft'
                : 'border-divider bg-background active:bg-surface-muted'
            }`}
          >
            <Icon name={option.icon} size={20} tone={option.danger ? 'danger' : 'brand'} />
            <AppView className="flex-1">
              <AppText
                className={`text-label-sm font-bold ${
                  option.danger ? 'text-danger' : 'text-foreground'
                }`}
              >
                {option.title}
              </AppText>
              <AppText className="text-label-xs text-muted">{option.detail}</AppText>
            </AppView>
          </AppPressable>
        ))}
      </AppView>

      <Button variant="outline" label="Cancel" className="mt-4" onPress={onClose} />
    </AppSheetModal>
  );
}
