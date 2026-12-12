import { AppPressable, AppSheetModal, AppText, AppView, Button, Icon } from '@/components/ui';

export interface DriverChoiceSheetProps {
  visible: boolean;
  /** e.g. "Tata Ace (KA03MX2814)": the vehicle that was just saved. */
  vehicleLabel: string;
  busy?: boolean;
  onDriveMyself: () => void;
  onAddDriver: () => void;
  onLater: () => void;
}

/** Shown right after a fleet owner saves a vehicle: who will drive it. */
export function DriverChoiceSheet({
  visible,
  vehicleLabel,
  busy = false,
  onDriveMyself,
  onAddDriver,
  onLater,
}: DriverChoiceSheetProps) {
  return (
    <AppSheetModal
      visible={visible}
      onClose={onLater}
      title="Who will drive this vehicle?"
      subtitle={`${vehicleLabel} is saved. A vehicle has one driver at a time.`}
    >
      <AppView className="gap-2.5">
        <AppPressable
          onPress={onDriveMyself}
          disabled={busy}
          pressScale={0.98}
          className="flex-row items-center justify-between rounded-2xl border border-divider bg-background p-3.5 active:bg-surface-muted"
        >
          <AppView row className="items-center gap-3">
            <Icon name="steeringwheel" size={20} tone="brand" />
            <AppView>
              <AppText className="text-label-sm font-bold text-foreground">
                {busy ? 'Assigning…' : 'I will drive myself'}
              </AppText>
              <AppText className="text-label-xs text-muted">Owner self-drive mode</AppText>
            </AppView>
          </AppView>
          <Icon name="chevron.right" size={16} tone="icon-subtle" />
        </AppPressable>

        <AppPressable
          onPress={onAddDriver}
          disabled={busy}
          pressScale={0.98}
          className="flex-row items-center justify-between rounded-2xl border border-divider bg-background p-3.5 active:bg-surface-muted"
        >
          <AppView row className="items-center gap-3">
            <Icon name="person.badge.plus" size={20} tone="foreground" />
            <AppView>
              <AppText className="text-label-sm font-bold text-foreground">Add a driver</AppText>
              <AppText className="text-label-xs text-muted">By name and mobile number</AppText>
            </AppView>
          </AppView>
          <Icon name="chevron.right" size={16} tone="icon-subtle" />
        </AppPressable>
      </AppView>

      <Button variant="outline" label="Later" className="mt-4" onPress={onLater} />
    </AppSheetModal>
  );
}
