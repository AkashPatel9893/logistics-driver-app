import { useRouter } from 'expo-router';
import { useState } from 'react';

import { ActionPill, AppSpinner, AppView, EmptyState, SectionLabel } from '@/components/ui';
import { useFleetSetupStatus, useFleetVehicles } from '@/hooks/use-fleet';
import { Alert } from '@/lib/app-alert';

import { useFleetStore } from '../use-fleet-store';
import { AddFleetVehicleSheet } from './add-fleet-vehicle-sheet';
import { FleetVehicleCard } from './fleet-vehicle-card';

export interface FleetVehiclesSectionProps {
  className?: string;
  showAddButton?: boolean;
}

export function FleetVehiclesSection({
  className = '',
  showAddButton = true,
}: FleetVehiclesSectionProps) {
  const router = useRouter();
  const { data: vehicles = [], isLoading } = useFleetVehicles();
  const { data: setupStatus } = useFleetSetupStatus();
  const setSelectedVehicleId = useFleetStore((s) => s.setSelectedVehicleId);
  const [addOpen, setAddOpen] = useState(false);

  const handleOpenVehicle = (id: string) => {
    setSelectedVehicleId(id);
    router.push({
      pathname: '/vehicle-details' as any,
      params: { vehicleId: id },
    });
  };

  const handleAddVehicle = () => {
    if (setupStatus && !setupStatus.canAddVehicle) {
      Alert.alert(
        'Complete fleet KYC first',
        'Verify your company profile, selfie and PAN before adding vehicles to your fleet.',
        [
          { text: 'Not now', style: 'cancel' },
          { text: 'View setup', onPress: () => router.push('/fleet-setup') },
        ],
      );
      return;
    }
    setAddOpen(true);
  };

  return (
    <AppView className={`gap-3 ${className}`}>
      <AppView row className="items-center justify-between px-1">
        <SectionLabel className="mb-0">My Vehicles</SectionLabel>
        {/* While the fleet is empty, the empty state card below has the one add button. */}
        {showAddButton && vehicles.length > 0 ? (
          <ActionPill
            label="Add vehicle"
            icon="plus"
            variant="brand"
            size="xs"
            onPress={handleAddVehicle}
          />
        ) : null}
      </AppView>

      {isLoading ? (
        <AppView className="items-center justify-center p-8">
          <AppSpinner size="small" />
        </AppView>
      ) : vehicles.length === 0 ? (
        <EmptyState
          icon="box.truck.fill"
          title="No vehicles in fleet yet"
          description="Add your first vehicle with instant RC verification and assign drivers or drive yourself."
          actionLabel="Add your first vehicle"
          onAction={handleAddVehicle}
        />
      ) : (
        <AppView className="gap-3">
          {vehicles.map((vehicle) => (
            <FleetVehicleCard
              key={vehicle.id}
              vehicle={vehicle}
              onPress={() => handleOpenVehicle(vehicle.id)}
            />
          ))}
        </AppView>
      )}

      <AddFleetVehicleSheet
        visible={addOpen}
        onClose={() => setAddOpen(false)}
        onAdded={(created) => handleOpenVehicle(created.id)}
      />
    </AppView>
  );
}
