import { Alert } from '@/lib/app-alert';

import { AppPressable, AppText, AppView, StatusTag } from '@/components/ui';
import { useSwitchVehicle } from '@/hooks/use-driver';
import { getErrorMessage } from '@/lib/api/api-error';
import type { PartnerVehicle } from '@/lib/api/onboarding';
import { rejectionMessage } from '@/lib/api/rejection-reason';

export interface OtherVehiclesCardProps {
  /** The driver's vehicles apart from the one in use. */
  vehicles: PartnerVehicle[];
}

const ownerLabel = (vehicle: PartnerVehicle) =>
  vehicle.relationship_type === 'FLEET_DRIVER'
    ? (vehicle.fleet?.company_name ?? 'Fleet vehicle')
    : 'Your vehicle';

/** Lets a rider with more than one vehicle choose which to drive. */
export function OtherVehiclesCard({ vehicles }: OtherVehiclesCardProps) {
  const switchVehicle = useSwitchVehicle();
  if (vehicles.length === 0) return null;

  const confirmSwitch = (vehicle: PartnerVehicle) =>
    Alert.alert(
      `Use ${vehicle.registration_number}?`,
      'New delivery requests will be for this vehicle. You can switch back here.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Use it',
          onPress: () =>
            switchVehicle.mutate(vehicle.id, {
              onError: (error) => Alert.alert('Could not switch vehicle', getErrorMessage(error)),
            }),
        },
      ],
    );

  return (
    <AppView className="gap-3 rounded-3xl border border-divider bg-surface p-4 shadow-card-subtle">
      <AppText className="text-label-md font-extrabold text-foreground">Other vehicles</AppText>
      {vehicles.map((vehicle) => {
        const firstRejected = vehicle.rejected_documents?.[0];
        const rejectedNote = firstRejected
          ? (rejectionMessage(firstRejected.rejection_reason) ??
            `${firstRejected.document_type} needs re-upload`)
          : null;

        return (
          <AppView key={vehicle.id} className="gap-2 border-t border-divider pt-3">
            <AppView row className="items-center justify-between gap-3">
              <AppView className="flex-1">
                <AppText className="text-label-md font-bold text-foreground">
                  {vehicle.registration_number}
                </AppText>
                <AppText className="text-label-xs text-muted">{ownerLabel(vehicle)}</AppText>
              </AppView>
              {vehicle.assignment_status === 'ACTIVE' ? (
                <AppPressable
                  onPress={() => confirmSwitch(vehicle)}
                  disabled={switchVehicle.isPending}
                  hitSlop={10}
                  accessibilityRole="button"
                >
                  <AppText className="text-label-sm font-bold text-brand">
                    {switchVehicle.isPending ? 'Switching...' : 'Use this vehicle'}
                  </AppText>
                </AppPressable>
              ) : vehicle.verification_status === 'REJECTED' ||
                vehicle.verification_status === 'EXPIRED' ? (
                <StatusTag label="Needs attention" tone="danger" />
              ) : (
                <StatusTag label="Waiting approval" tone="warning" />
              )}
            </AppView>
            {rejectedNote ? (
              <AppText className="text-label-xs font-medium text-danger">{rejectedNote}</AppText>
            ) : null}
          </AppView>
        );
      })}
    </AppView>
  );
}
