import {
  AppPressable,
  AppScrollView,
  AppSheetModal,
  AppText,
  AppView,
  Button,
  Icon,
  SectionLabel,
  StatusTag,
} from '@/components/ui';

import type { PartnerVehicle } from '@/lib/api/onboarding';
import { vehicleName } from '@/lib/format';

import { vehicleDocumentsReady, type FleetVehicle } from '../types';

export interface DriveVehiclePickerProps {
  visible: boolean;
  vehicles: FleetVehicle[];
  /** Id of the vehicle being assigned right now; its row shows a pending state. */
  assigningVehicleId?: string | null;
  onSelect: (vehicle: FleetVehicle) => void;
  /** The vehicle used to go online now (the driver profile's vehicle). */
  activeVehicleId?: string | null;
  /** The owner's own (non-fleet) vehicles they are approved to drive. */
  ownVehicles?: PartnerVehicle[];
  onSelectOwn?: (vehicleId: string) => void;
  onAddVehicle: () => void;
  onClose: () => void;
  title?: string;
  subtitle?: string;
}

/** The vehicles the owner can drive: no driver yet, and the vehicle's documents verified. */
const isFree = (vehicle: FleetVehicle) => vehicle.driver == null && vehicleDocumentsReady(vehicle);
const needsVerification = (vehicle: FleetVehicle) =>
  vehicle.driver == null && !vehicleDocumentsReady(vehicle);

export function DriveVehiclePicker({
  visible,
  vehicles,
  assigningVehicleId = null,
  onSelect,
  activeVehicleId = null,
  ownVehicles = [],
  onSelectOwn,
  onAddVehicle,
  onClose,
  title = 'Which vehicle will you drive?',
  subtitle = 'Choose one of your verified vehicles that has no driver yet.',
}: DriveVehiclePickerProps) {
  // The owner can hold one fleet vehicle and their own vehicles at once; the active one is in use.
  const isActive = (id: string) =>
    activeVehicleId != null
      ? id === activeVehicleId
      : vehicles.some((v) => v.id === id && v.driver?.isOwnerSelf);
  const drivingFleet = vehicles.find(
    (vehicle) => vehicle.driver?.isOwnerSelf && isActive(vehicle.id),
  );
  const drivingOwn = ownVehicles.find((vehicle) => isActive(vehicle.id));
  const current = drivingFleet
    ? {
        name: vehicleName(drivingFleet.make, drivingFleet.model),
        detail: `${drivingFleet.plateNumber} • ${drivingFleet.vehicleTypeName}`,
      }
    : drivingOwn
      ? {
          name: vehicleName(drivingOwn.make, drivingOwn.model) || 'Your vehicle',
          detail: `${drivingOwn.registration_number} • Your vehicle`,
        }
      : null;
  const freeVehicles = vehicles.filter(
    (vehicle) => isFree(vehicle) || (vehicle.driver?.isOwnerSelf && !isActive(vehicle.id)),
  );
  const otherOwn = ownVehicles.filter((vehicle) => !isActive(vehicle.id));
  const unverifiedVehicles = vehicles.filter(needsVerification);
  const takenVehicles = vehicles.filter(
    (vehicle) => vehicle.driver != null && !vehicle.driver.isOwnerSelf,
  );
  const isBusy = assigningVehicleId != null;

  return (
    <AppSheetModal
      visible={visible}
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      className="max-h-[85%]"
    >
      {/* Sized to its content: the sheet has no fixed height, so flex-1 would collapse it. */}
      <AppScrollView className="flex-initial" showsVerticalScrollIndicator={false}>
        <AppView className="gap-2.5">
          {current ? (
            <AppView className="flex-row items-center justify-between gap-2 rounded-2xl border border-brand-border bg-brand-soft p-3.5">
              <AppView className="flex-1 pr-2">
                <AppText className="text-label-md font-bold text-foreground">
                  {current.name}
                </AppText>
                <AppText className="mt-0.5 text-label-xs text-muted">{current.detail}</AppText>
              </AppView>
              <StatusTag label="Driving now" tone="brand" />
            </AppView>
          ) : null}

          {freeVehicles.map((vehicle) => (
            <AppPressable
              key={vehicle.id}
              onPress={() => onSelect(vehicle)}
              disabled={isBusy}
              pressScale={0.98}
              className="flex-row items-center justify-between rounded-2xl border border-divider bg-background p-3.5 active:bg-surface-muted"
            >
              <AppView className="flex-1 pr-3">
                <AppText className="text-label-md font-bold text-foreground">
                  {vehicleName(vehicle.make, vehicle.model)}
                </AppText>
                <AppText className="mt-0.5 text-label-xs text-muted">
                  {vehicle.plateNumber} • {vehicle.vehicleTypeName}
                </AppText>
              </AppView>
              <AppText className="text-label-sm font-bold text-brand">
                {assigningVehicleId === vehicle.id ? 'Assigning…' : 'Drive this'}
              </AppText>
            </AppPressable>
          ))}

          {otherOwn.map((vehicle) => (
            <AppPressable
              key={vehicle.id}
              onPress={() => onSelectOwn?.(vehicle.id)}
              disabled={isBusy || !onSelectOwn}
              pressScale={0.98}
              className="flex-row items-center justify-between rounded-2xl border border-divider bg-background p-3.5 active:bg-surface-muted"
            >
              <AppView className="flex-1 pr-3">
                <AppText className="text-label-md font-bold text-foreground">
                  {vehicleName(vehicle.make, vehicle.model) || 'Your vehicle'}
                </AppText>
                <AppText className="mt-0.5 text-label-xs text-muted">
                  {vehicle.registration_number} • Your vehicle
                </AppText>
              </AppView>
              <AppText className="text-label-sm font-bold text-brand">
                {assigningVehicleId === vehicle.id ? 'Switching…' : 'Drive this'}
              </AppText>
            </AppPressable>
          ))}

          <AppPressable
            onPress={onAddVehicle}
            disabled={isBusy}
            pressScale={0.98}
            className="flex-row items-center gap-3 rounded-2xl border border-dashed border-brand-border bg-brand-soft p-3.5"
          >
            <Icon name="plus" size={18} tone="brand" />
            <AppText className="text-label-sm font-bold text-brand-strong">
              Add a new vehicle
            </AppText>
          </AppPressable>
        </AppView>

        {unverifiedVehicles.length > 0 ? (
          <AppView className="mt-5 gap-2">
            <SectionLabel className="mb-0 px-1">Verify documents first</SectionLabel>
            {unverifiedVehicles.map((vehicle) => (
              <AppView
                key={vehicle.id}
                accessibilityState={{ disabled: true }}
                className="flex-row items-center justify-between rounded-2xl bg-surface-muted p-3.5 opacity-75"
              >
                <AppView className="flex-1 pr-3">
                  <AppText className="text-label-sm font-semibold text-foreground">
                    {vehicleName(vehicle.make, vehicle.model)}
                  </AppText>
                  <AppText className="mt-0.5 text-label-xs text-muted">
                    {vehicle.plateNumber}
                  </AppText>
                </AppView>
                <StatusTag label="Not verified" tone="warning" />
              </AppView>
            ))}
          </AppView>
        ) : null}

        {takenVehicles.length > 0 ? (
          <AppView className="mt-5 gap-2">
            <SectionLabel className="mb-0 px-1">Already has a driver</SectionLabel>
            {takenVehicles.map((vehicle) => (
              <AppView
                key={vehicle.id}
                accessibilityState={{ disabled: true }}
                className="flex-row items-center justify-between rounded-2xl bg-surface-muted p-3.5 opacity-75"
              >
                <AppView className="flex-1 pr-3">
                  <AppText className="text-label-sm font-semibold text-foreground">
                    {vehicleName(vehicle.make, vehicle.model)}
                  </AppText>
                  <AppText className="mt-0.5 text-label-xs text-muted">
                    {vehicle.plateNumber}
                  </AppText>
                </AppView>
                <AppText className="text-label-xs font-semibold text-muted" numberOfLines={1}>
                  {vehicle.driver?.name}
                </AppText>
              </AppView>
            ))}
          </AppView>
        ) : null}
      </AppScrollView>

      <Button variant="outline" label="Cancel" className="mt-4" onPress={onClose} />
    </AppSheetModal>
  );
}
