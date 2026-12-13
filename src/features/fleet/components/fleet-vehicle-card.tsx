import { AppPressable, AppText, AppView } from '@/components/ui';
import { VehicleImage } from '@/features/driver/components/vehicle-image';
import { vehicleName } from '@/lib/format';

import type { FleetVehicle } from '../types';

export interface FleetVehicleCardProps {
  vehicle: FleetVehicle;
  onPress?: () => void;
  className?: string;
}

export function FleetVehicleCard({ vehicle, onPress, className = '' }: FleetVehicleCardProps) {
  const driverName = vehicle.driver
    ? `${vehicle.driver.name}${vehicle.driver.isInvited ? ' (invited)' : ''}`
    : 'Unassigned';

  return (
    <AppPressable
      onPress={onPress}
      pressScale={0.98}
      className={`rounded-[24px] border border-divider bg-surface p-3.5 shadow-card-subtle active:bg-surface-muted ${className}`}
    >
      <AppView row className="items-center gap-3">
        {/* Vehicle Thumbnail */}
        <AppView className="h-20 w-24 items-center justify-center overflow-hidden rounded-2xl border border-divider bg-surface-muted">
          <VehicleImage
            imageUrl={vehicle.imageUrl}
            type={vehicle.vehicleTypeCode || vehicle.vehicleTypeName}
            style={{ width: '92%', height: '92%' }}
          />
        </AppView>

        {/* Vehicle Info */}
        <AppView className="flex-1 justify-center">
          <AppText className="text-label-xs font-semibold text-muted">
            {vehicle.vehicleTypeName || 'Mini truck'}
          </AppText>

          <AppText className="text-label-md font-black text-foreground">
            {vehicleName(vehicle.make, vehicle.model)}
          </AppText>

          <AppText className="mt-0.5 text-label-sm font-bold text-foreground-secondary">
            Driver: {driverName}
            {vehicle.driver?.isOwnerSelf ? ' (You)' : ''}
          </AppText>

          <AppView row className="mt-1 items-center gap-2">
            <AppText className="text-label-xs font-medium text-muted">
              {vehicle.plateNumber}
            </AppText>
            <AppText className="text-label-xs text-muted">•</AppText>
            <AppView className="rounded-md bg-surface-muted px-2 py-0.5">
              <AppText className="text-label-xs font-bold text-foreground">
                {vehicle.capacityKg} kg
              </AppText>
            </AppView>
          </AppView>
        </AppView>
      </AppView>
    </AppPressable>
  );
}
