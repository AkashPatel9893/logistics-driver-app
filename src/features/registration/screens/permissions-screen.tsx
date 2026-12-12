import { Linking } from 'react-native';

import {
  AppPressable,
  AppScrollView,
  AppText,
  AppView,
  Icon,
  StatusTag,
  type IconName,
} from '@/components/ui';
import { SetupScreenLayout } from '@/features/driver/components/setup-screen-layout';

import {
  REQUIRED_PERMISSIONS,
  requestPermission,
  usePermissionStatus,
  type PermissionId,
} from '../use-permission-status';

const ITEMS: { id: PermissionId; title: string; body: string; icon: IconName }[] = [
  {
    id: 'location',
    title: 'Location',
    body: 'Find delivery requests near you',
    icon: 'location',
  },
  {
    id: 'background',
    title: 'Background location',
    body: 'Keep getting requests and share live tracking while the app is in the background',
    icon: 'location.north.fill',
  },
  {
    id: 'camera',
    title: 'Camera',
    body: 'Take document, pickup and delivery photos',
    icon: 'camera',
  },
  {
    id: 'notifications',
    title: 'Notifications',
    body: 'Get new trip requests and updates on your documents',
    icon: 'bell',
  },
];

/** Everything the app needs. Location, camera and notifications are required to use the app. */
export function PermissionsScreen() {
  const { permissions, refresh, allGranted } = usePermissionStatus();

  const request = async (id: PermissionId) => {
    const info = permissions?.[id];
    if (info?.granted) return;
    if (info && !info.canAskAgain) {
      await Linking.openSettings();
      return;
    }
    await requestPermission(id);
    await refresh();
  };

  return (
    <SetupScreenLayout title="Permissions" subtitle="Give permissions to get trips">
      <AppScrollView contentContainerClassName="gap-3 px-5 pb-10 pt-4">
        <AppView
          className={`rounded-2xl border px-4 py-3 ${
            allGranted ? 'border-success/25 bg-success-soft' : 'border-brand-border bg-brand-soft'
          }`}
        >
          <AppText
            className={`text-label-sm font-semibold ${
              allGranted ? 'text-success' : 'text-foreground-secondary'
            }`}
          >
            {allGranted
              ? 'All permissions are allowed. You are ready to take trips.'
              : 'Location, camera and notifications are required to use RYNO Partner.'}
          </AppText>
        </AppView>
        {/* A permission this phone doesn't use (null) is not shown. */}
        {ITEMS.filter((item) => permissions?.[item.id] !== null).map((item) => {
          const granted = permissions?.[item.id]?.granted === true;
          return (
            <AppPressable
              key={item.id}
              // Not `disabled`: that dims the row. Tapping an allowed one does nothing (see request).
              onPress={() => request(item.id)}
              pressScale={granted ? 1 : 0.98}
              accessibilityRole="button"
              accessibilityLabel={`${item.title}${granted ? ', allowed' : ', tap to allow'}`}
              className="flex-row items-center gap-3 rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle"
            >
              <AppView className="h-10 w-10 items-center justify-center rounded-xl bg-brand-soft">
                <Icon name={item.icon} size={19} tone="brand" />
              </AppView>
              <AppView className="flex-1">
                <AppText className="text-label-md font-bold text-foreground">
                  {item.title}
                  {REQUIRED_PERMISSIONS.includes(item.id) ? null : (
                    <AppText className="text-label-sm font-medium text-muted"> (optional)</AppText>
                  )}
                </AppText>
                <AppText className="mt-0.5 text-paragraph-xs text-muted">{item.body}</AppText>
              </AppView>
              {granted ? (
                <StatusTag label="Allowed" tone="success" icon="checkmark.circle.fill" />
              ) : (
                <StatusTag label="Allow" tone="brand" emphasis="solid" />
              )}
            </AppPressable>
          );
        })}
      </AppScrollView>
    </SetupScreenLayout>
  );
}
