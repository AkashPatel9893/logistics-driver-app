import { useRouter } from 'expo-router';

import { AppPressable, AppText, AppView, Icon, SectionLabel } from '@/components/ui';
import { useFleetDrivers, useFleetSetupStatus } from '@/hooks/use-fleet';
import { vehicleName } from '@/lib/format';

import type { FleetVehicle } from '../types';
import { useFleetStore } from '../use-fleet-store';
import { vehicleAttention } from '../vehicle-attention';

interface ChecklistChip {
  key: string;
  label: string;
  done: boolean;
  route: string;
}

/**
 * Owner Home: fleet setup readiness from GET /fleet/setup-status plus only the vehicles that need
 * something (papers, a driver, an invite not accepted). The full list stays behind the Vehicles
 * tile, so nothing is shown twice.
 */
export function FleetAttentionSection({ vehicles }: { vehicles: FleetVehicle[] }) {
  const router = useRouter();
  const setSelectedVehicleId = useFleetStore((s) => s.setSelectedVehicleId);
  const { data: setupStatus } = useFleetSetupStatus();
  const { data: drivers = [] } = useFleetDrivers();

  const hasDriver = drivers.length > 0 || vehicles.some((v) => v.driver != null);
  const checklist: ChecklistChip[] = setupStatus
    ? [
        {
          key: 'company',
          label: 'Company',
          done: setupStatus.companyComplete,
          route: '/company-details',
        },
        {
          key: 'vehicle',
          label:
            setupStatus.hasVehicle && !setupStatus.hasApprovedVehicle
              ? 'Vehicle (review)'
              : 'Vehicle',
          done: setupStatus.hasApprovedVehicle,
          route: '/driver-profile',
        },
        {
          key: 'driver',
          label: 'Driver',
          done: hasDriver,
          route: '/fleet-drivers',
        },
        {
          key: 'bank',
          label: setupStatus.bankComplete && !setupStatus.bankVerified ? 'Bank (review)' : 'Bank',
          done: setupStatus.bankVerified,
          route: '/setup-bank',
        },
      ]
    : [];
  const showSetupBanner = checklist.length > 0 && checklist.some((item) => !item.done);

  const rows = vehicles
    .map((vehicle) => ({ vehicle, attention: vehicleAttention(vehicle) }))
    .filter((row) => row.attention !== null)
    // What the owner must do comes before what they wait for.
    .sort((a, b) => Number(a.attention?.tone === 'wait') - Number(b.attention?.tone === 'wait'));

  if (!showSetupBanner && rows.length === 0) return null;

  const open = (id: string) => {
    setSelectedVehicleId(id);
    router.push({ pathname: '/vehicle-details' as any, params: { vehicleId: id } });
  };

  return (
    <AppView className="gap-3">
      {showSetupBanner ? (
        <AppView className="gap-2.5 rounded-3xl border border-divider bg-surface p-4 shadow-card-subtle">
          <AppView row className="items-center justify-between">
            <AppText className="text-label-md font-extrabold text-foreground">
              Fleet readiness
            </AppText>
            <AppText className="text-label-xs font-bold text-muted">
              {checklist.filter((c) => c.done).length}/{checklist.length} ready
            </AppText>
          </AppView>
          <AppView row className="flex-wrap gap-2">
            {checklist.map((item) => (
              <AppPressable
                key={item.key}
                onPress={() => router.push(item.route as any)}
                accessibilityRole="button"
                className={`flex-row items-center gap-1.5 rounded-full border px-3 py-1.5 ${
                  item.done
                    ? 'border-success/30 bg-success-soft'
                    : 'border-warning/40 bg-warning-soft'
                }`}
              >
                <Icon
                  name={item.done ? 'checkmark.circle.fill' : 'clock'}
                  size={13}
                  tone={item.done ? 'success' : 'warning'}
                />
                <AppText
                  className={`text-label-xs font-bold ${item.done ? 'text-success' : 'text-warning'}`}
                >
                  {item.label}
                </AppText>
              </AppPressable>
            ))}
          </AppView>
        </AppView>
      ) : null}

      {rows.length > 0 ? (
        <AppView className="gap-2.5">
          <SectionLabel className="mb-0 px-1">Needs your attention</SectionLabel>
          {rows.map(({ vehicle, attention }) => (
            <AppPressable
              key={vehicle.id}
              onPress={() => open(vehicle.id)}
              pressScale={0.98}
              accessibilityRole="button"
              className="flex-row items-center gap-3 rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle"
            >
              <Icon
                name={
                  attention?.tone === 'action' ? 'exclamationmark.triangle.fill' : 'info.circle'
                }
                size={20}
                tone={attention?.tone === 'action' ? 'brand' : 'icon-subtle'}
              />
              <AppView className="flex-1">
                <AppText className="text-label-sm font-bold text-foreground">
                  {vehicle.plateNumber}
                  <AppText className="text-label-sm font-normal text-muted">
                    {` · ${vehicleName(vehicle.make, vehicle.model)}`}
                  </AppText>
                </AppText>
                <AppText className="mt-0.5 text-label-sm text-muted">{attention?.text}</AppText>
              </AppView>
              <Icon name="chevron.right" size={16} tone="icon-subtle" />
            </AppPressable>
          ))}
        </AppView>
      ) : null}
    </AppView>
  );
}
