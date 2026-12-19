import { useRouter } from 'expo-router';
import { useState } from 'react';

import { Alert } from '@/lib/app-alert';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppRefreshControl,
  AppScrollView,
  AppSpinner,
  AppText,
  AppView,
  Button,
  EmptyState,
  FocusAwareStatusBar,
  ScreenHeader,
  SectionLabel,
} from '@/components/ui';
import {
  useApproveLinkRequest,
  useAssignFleetDriver,
  useFleetCompany,
  useFleetDrivers,
  useFleetLinkRequests,
  useFleetVehicles,
  useRejectLinkRequest,
  useRemoveFleetDriver,
} from '@/hooks/use-fleet';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { getErrorMessage, toApiError } from '@/lib/api/api-error';
import type { FleetMemberResponse, LinkRequestResponse } from '@/lib/api/fleet';
import { goBack } from '@/lib/go-back';

import { AddFleetVehicleSheet } from '../components/add-fleet-vehicle-sheet';
import { DriverOptionsSheet, type DriverOption } from '../components/driver-options-sheet';
import { FleetMemberCard } from '../components/fleet-member-card';
import { shareFleetInvite } from '../share-invite';
import { JoinRequestCard } from '../components/join-request-card';

type AssignTarget = Pick<FleetMemberResponse, 'id' | 'name'>;

/** The fleet owner's drivers: requests to join, invites, and everyone already in the fleet. */
export function FleetDriversScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const requests = useFleetLinkRequests();
  const drivers = useFleetDrivers();
  const { data: vehicles = [] } = useFleetVehicles();
  const { data: company } = useFleetCompany();
  const approve = useApproveLinkRequest();
  const reject = useRejectLinkRequest();
  const assign = useAssignFleetDriver();
  const remove = useRemoveFleetDriver();
  const { refreshing, refresh } = usePullToRefresh();
  const [assigning, setAssigning] = useState<AssignTarget | null>(null);
  const [addVehicleOpen, setAddVehicleOpen] = useState(false);

  // The owner appears on the vehicle they drive, not in this list.
  const members = (drivers.data ?? []).filter((member) => !member.is_owner_self);
  const pending = requests.data ?? [];
  const busy = approve.isPending || reject.isPending || assign.isPending || remove.isPending;
  const failure = drivers.error ?? requests.error;

  const reload = () =>
    Promise.all([
      drivers.refetch({ throwOnError: true }),
      requests.refetch({ throwOnError: true }),
    ]);

  const startAssigning = (driver: AssignTarget) => {
    if (vehicles.length > 0) {
      setAssigning(driver);
      return;
    }
    Alert.alert('Add a vehicle first', `Your fleet has no vehicle for ${driver.name} yet.`, [
      { text: 'Not now', style: 'cancel' },
      { text: 'Add vehicle', onPress: () => setAddVehicleOpen(true) },
    ]);
  };

  const handleLinkDecisionError = (title: string, error: unknown) => {
    const apiErr = toApiError(error);
    if (apiErr.status === 409 && apiErr.code === 'LINK_REQUEST_NOT_PENDING') {
      void reload();
      Alert.alert(
        'Request already updated',
        'This join request is no longer pending — the driver may have withdrawn it or it was already decided. Your list has been refreshed.',
      );
      return;
    }
    Alert.alert(title, getErrorMessage(error));
  };

  const handleApprove = (request: LinkRequestResponse) =>
    approve.mutate(request.request_id, {
      onSuccess: () =>
        Alert.alert('Driver added', `${request.driver.name} is now in your fleet.`, [
          { text: 'Later', style: 'cancel' },
          {
            text: 'Assign vehicle',
            onPress: () => startAssigning({ id: request.driver.id, name: request.driver.name }),
          },
        ]),
      onError: (error) => handleLinkDecisionError('Could not approve', error),
    });

  const handleDecline = (request: LinkRequestResponse) =>
    Alert.alert('Decline request?', `${request.driver.name} will not join your fleet.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Decline',
        style: 'destructive',
        onPress: () =>
          reject.mutate(request.request_id, {
            onError: (error) => handleLinkDecisionError('Could not decline', error),
          }),
      },
    ]);

  const handleRemove = (member: FleetMemberResponse) => {
    const isInvited = Boolean(member.invite_id);
    Alert.alert(
      isInvited ? 'Cancel this invite?' : 'Remove from fleet?',
      isInvited
        ? `${member.name} will not join your fleet.`
        : `${member.name} will leave your fleet.`,
      [
        { text: isInvited ? 'Keep invite' : 'Cancel', style: 'cancel' },
        {
          text: isInvited ? 'Cancel invite' : 'Remove',
          style: 'destructive',
          onPress: () =>
            remove.mutate(member.invite_id ?? member.id, {
              onError: (error) =>
                Alert.alert('Could not remove the driver', getErrorMessage(error)),
            }),
        },
      ],
    );
  };

  const assignTo = (driver: AssignTarget, vehicleId: string) =>
    assign.mutate(
      { vehicleId, body: { driver_id: driver.id } },
      {
        onSuccess: () => Alert.alert('Driver assigned', `${driver.name} now has this vehicle.`),
        onError: (error) => Alert.alert('Could not assign the driver', getErrorMessage(error)),
      },
    );

  const vehicleOptions: DriverOption[] = assigning
    ? vehicles.map((vehicle) => ({
        key: vehicle.id,
        icon: 'box.truck.fill',
        title: `${vehicle.plateNumber} · ${vehicle.model}`,
        detail: vehicle.driver
          ? `Replaces ${vehicle.driver.isOwnerSelf ? 'you' : vehicle.driver.name}`
          : 'No driver',
        onPress: () => {
          setAssigning(null);
          assignTo(assigning, vehicle.id);
        },
      }))
    : [];

  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />
      <ScreenHeader title="Drivers" variant="surface" onBack={() => goBack(router)} />
      <AppScrollView
        contentContainerClassName="gap-4 px-5 pt-4"
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 20 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <AppRefreshControl refreshing={refreshing} onRefresh={() => void refresh(reload)} />
        }
      >
        {drivers.isLoading || requests.isLoading ? <AppSpinner /> : null}

        {failure ? (
          <AppView className="items-center gap-3 rounded-3xl border border-divider bg-surface p-5 shadow-card-subtle">
            <AppText className="text-center text-label-sm text-muted">
              {getErrorMessage(failure)}
            </AppText>
            <Button variant="outline" size="sm" label="Try again" onPress={() => void reload()} />
          </AppView>
        ) : null}

        {pending.length > 0 ? (
          <AppView className="gap-3">
            <SectionLabel className="mb-0 px-1">Requests to join</SectionLabel>
            {pending.map((request) => (
              <JoinRequestCard
                key={request.request_id}
                request={request}
                busy={busy}
                onApprove={() => handleApprove(request)}
                onDecline={() => handleDecline(request)}
              />
            ))}
          </AppView>
        ) : null}

        {members.map((member) => (
          <FleetMemberCard
            key={member.id}
            member={member}
            busy={busy}
            onAssign={() => startAssigning(member)}
            onRemove={() => handleRemove(member)}
            onShareInvite={() =>
              shareFleetInvite({
                driverName: member.name,
                phone: member.phone,
                companyName: company?.companyName,
                plate: member.vehicle?.registration_number,
              })
            }
          />
        ))}

        {drivers.isSuccess && members.length === 0 && pending.length === 0 ? (
          <EmptyState
            icon="person.2.fill"
            title="No drivers yet"
            description="Add a driver from one of your vehicles. A driver who already uses Ryno asks to join from their own app, and the request shows here."
          />
        ) : null}

        <DriverOptionsSheet
          visible={assigning !== null}
          title={`Vehicle for ${assigning?.name ?? ''}`}
          options={vehicleOptions}
          busy={assign.isPending}
          onClose={() => setAssigning(null)}
        />
        <AddFleetVehicleSheet
          visible={addVehicleOpen}
          onClose={() => setAddVehicleOpen(false)}
          onAdded={(created) =>
            router.push({ pathname: '/vehicle-details' as any, params: { vehicleId: created.id } })
          }
        />
      </AppScrollView>
    </AppView>
  );
}
