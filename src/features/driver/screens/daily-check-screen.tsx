import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardController } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppImage,
  AppKeyboardAwareScrollView,
  AppPressable,
  AppSpinner,
  AppText,
  AppView,
  Button,
  EmptyState,
  Icon,
  SectionLabel,
  StatusTag,
  TextField,
  type IconName,
} from '@/components/ui';
import { useDailyCheck } from '@/hooks/use-daily-check';
import { useDriverProfile, useMyVehicles, useVehicleTypes } from '@/hooks/use-driver';
import { getErrorMessage, toApiError } from '@/lib/api/api-error';
import type { DailyCheckResult } from '@/lib/api/models';
import { Alert } from '@/lib/app-alert';
import { cn } from '@/lib/cn';
import { formatDayTime } from '@/lib/format';
import { goBack } from '@/lib/go-back';
import { haptics } from '@/lib/haptics';
import { useTranslation } from '@/lib/i18n';
import { capturePhoto, pickPhotoFromLibrary } from '@/lib/photo-capture';

import { SetupScreenLayout } from '../components/setup-screen-layout';

type ChecklistKey = 'brakesOk' | 'lightsOk' | 'tyresOk' | 'cargoDeckOk';

interface ChecklistSpec {
  key: ChecklistKey;
  icon: IconName;
  title: string;
  subtitle: string;
}

const CHECKLIST_ITEMS: ChecklistSpec[] = [
  {
    key: 'brakesOk',
    icon: 'hand.raised.fill',
    title: 'Brakes working properly',
    subtitle: 'Foot and hand brakes respond smoothly without noise',
  },
  {
    key: 'lightsOk',
    icon: 'bolt.fill',
    title: 'Headlights & indicators',
    subtitle: 'Headlights, brake lights, and turn signals work properly',
  },
  {
    key: 'tyresOk',
    icon: 'car.fill',
    title: 'Tyres & air pressure',
    subtitle: 'Tread intact with proper inflation and no visible damage',
  },
  {
    key: 'cargoDeckOk',
    icon: 'shippingbox.fill',
    title: 'Cargo deck clean & secure',
    subtitle: 'Loading bay is dry, clean, and doors/straps lock securely',
  },
];

/** Daily vehicle inspection screen wired to POST /partner/daily-check and POST /uploads (DAILY_CHECK). */
export function DailyCheckScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();

  const profileQuery = useDriverProfile();
  const vehiclesQuery = useMyVehicles();
  const { data: vehicleTypes } = useVehicleTypes();
  const submitCheck = useDailyCheck();

  const vehicles = vehiclesQuery.data ?? [];
  const defaultVehicleId = profileQuery.data?.vehicle?.id ?? vehicles[0]?.id ?? '';
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const activeVehicleId = selectedVehicleId || defaultVehicleId;

  const [odometerText, setOdometerText] = useState('');
  const [checklist, setChecklist] = useState<Record<ChecklistKey, boolean>>({
    // Unticked to start: the driver confirms each item, not just submits.
    brakesOk: false,
    lightsOk: false,
    tyresOk: false,
    cargoDeckOk: false,
  });
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [uploadedPhotoId, setUploadedPhotoId] = useState<string | null>(null);
  const [completedResult, setCompletedResult] = useState<DailyCheckResult | null>(null);
  const [alreadyDoneToday, setAlreadyDoneToday] = useState(false);

  const toggleItem = (key: ChecklistKey) => {
    haptics.selection();
    setChecklist((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleCapturePhoto = async () => {
    void KeyboardController.dismiss();
    const uri = await capturePhoto();
    if (!uri) return;
    setPhotoUri(uri);
    setUploadedPhotoId(null);
  };

  const handlePickPhoto = async () => {
    void KeyboardController.dismiss();
    const uri = await pickPhotoFromLibrary();
    if (!uri) return;
    setPhotoUri(uri);
    setUploadedPhotoId(null);
  };

  const odometerDigits = odometerText.replace(/\D/g, '');
  const odometerKm = odometerDigits ? Number(odometerDigits) : NaN;
  const isOdometerValid =
    Number.isInteger(odometerKm) && odometerKm >= 0 && odometerKm <= 9_999_999;
  const allItemsChecked = Object.values(checklist).every(Boolean);

  const canSubmit = Boolean(activeVehicleId && isOdometerValid && photoUri);

  const handleSubmit = () => {
    if (submitCheck.isPending) return;
    void KeyboardController.dismiss();

    if (!activeVehicleId) {
      Alert.alert('Vehicle required', 'Add or activate a vehicle before submitting a daily check.');
      return;
    }
    if (!isOdometerValid) {
      Alert.alert(
        'Odometer reading required',
        'Enter your current odometer reading in kilometres.',
      );
      return;
    }
    if (!photoUri) {
      Alert.alert(
        'Vehicle photo required',
        'Take a quick photo of your vehicle to submit today’s check.',
      );
      return;
    }

    submitCheck.mutate(
      {
        vehicleId: activeVehicleId,
        odometerKm,
        localPhotoUri: photoUri,
        photoUploadId: uploadedPhotoId,
        brakesOk: checklist.brakesOk,
        lightsOk: checklist.lightsOk,
        tyresOk: checklist.tyresOk,
        cargoDeckOk: checklist.cargoDeckOk,
      },
      {
        onSuccess: ({ result, photoUploadId }) => {
          haptics.success();
          setUploadedPhotoId(photoUploadId);
          setCompletedResult(result);
        },
        onError: (err) => {
          const apiErr = toApiError(err);
          if (apiErr.code === 'DAILY_CHECK_ALREADY_DONE') {
            setAlreadyDoneToday(true);
            return;
          }
          if (apiErr.code === 'UPLOAD_ALREADY_USED') {
            setUploadedPhotoId(null);
            setPhotoUri(null);
            Alert.alert(
              'New photo needed',
              'This photo was already used. Please capture a fresh vehicle photo.',
            );
            return;
          }
          Alert.alert('Could not submit check', getErrorMessage(err));
        },
      },
    );
  };

  const isLoadingVehicles = profileQuery.isLoading || vehiclesQuery.isLoading;
  const checkFlagged = Boolean(completedResult && !completedResult.passed);

  return (
    <SetupScreenLayout title={t('home.dailyCheckTitle')} subtitle={t('home.dailyCheckSubtitle')}>
      <AppKeyboardAwareScrollView
        bottomOffset={36}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 28 }}
        contentContainerClassName="gap-5 px-5 pt-5"
      >
        {completedResult || alreadyDoneToday ? (
          <AppView className="items-center gap-4 rounded-3xl border border-divider bg-surface p-6 shadow-card-subtle">
            <AppView
              className={cn(
                'size-16 items-center justify-center rounded-full',
                checkFlagged ? 'bg-warning-soft' : 'bg-success-soft',
              )}
            >
              <Icon
                name={checkFlagged ? 'exclamationmark.triangle.fill' : 'checkmark.seal.fill'}
                size={34}
                tone={checkFlagged ? 'warning' : 'success'}
              />
            </AppView>
            <StatusTag
              label={
                alreadyDoneToday
                  ? 'Completed today'
                  : completedResult?.passed
                    ? 'Passed'
                    : 'Flagged for attention'
              }
              tone={checkFlagged ? 'warning' : 'success'}
            />
            <AppText className="text-center text-heading-xs font-extrabold text-foreground">
              {alreadyDoneToday
                ? 'Today’s check already completed'
                : completedResult?.passed
                  ? 'Vehicle check passed!'
                  : 'Vehicle check recorded'}
            </AppText>
            <AppText className="text-center text-paragraph-sm text-muted">
              {alreadyDoneToday
                ? 'You have already submitted today’s daily vehicle inspection. You are good to drive!'
                : completedResult?.passed
                  ? `Recorded ${formatDayTime(completedResult.checkedAt)}. Drive safely today!`
                  : 'We logged the items you flagged for attention. Please get them inspected soon — you can still go online.'}
            </AppText>
            <Button
              variant="primary"
              size="lg"
              label={t('common.done')}
              onPress={() => goBack(router)}
              className="mt-2 w-full"
            />
          </AppView>
        ) : isLoadingVehicles ? (
          <AppView className="items-center justify-center gap-3 py-16">
            <AppSpinner size="large" />
            <AppText className="text-paragraph-sm text-muted">{t('common.loading')}</AppText>
          </AppView>
        ) : !activeVehicleId ? (
          <EmptyState
            icon="box.truck.fill"
            title="No vehicle linked yet"
            description="Add your vehicle details first before submitting a daily safety check."
            actionLabel="Set up vehicle"
            onAction={() => router.push('/setup-vehicle')}
          />
        ) : (
          <>
            {/* Vehicle selection */}
            <AppView className="gap-2.5">
              <SectionLabel className="mb-0 px-1">Vehicle</SectionLabel>
              <AppView className="gap-2">
                {(vehicles.length > 0
                  ? vehicles
                  : profileQuery.data?.vehicle
                    ? [
                        {
                          id: profileQuery.data.vehicle.id,
                          registration_number: profileQuery.data.vehicle.plateNumber,
                          vehicle_type_code: profileQuery.data.vehicle.vehicleTypeName,
                        },
                      ]
                    : []
                ).map((vehicle) => {
                  const selected = vehicle.id === activeVehicleId;
                  return (
                    <AppPressable
                      key={vehicle.id}
                      onPress={() => {
                        haptics.selection();
                        setSelectedVehicleId(vehicle.id);
                      }}
                      className={cn(
                        'flex-row items-center gap-3 rounded-2xl border p-3.5 shadow-card-subtle',
                        selected
                          ? 'border-brand bg-brand-soft'
                          : 'border-divider bg-surface active:bg-surface-muted',
                      )}
                    >
                      <AppView
                        className={cn(
                          'size-10 items-center justify-center rounded-xl',
                          selected ? 'bg-brand' : 'bg-surface-muted',
                        )}
                      >
                        <Icon
                          name="box.truck.fill"
                          size={18}
                          tone={selected ? 'brand-foreground' : 'foreground'}
                        />
                      </AppView>
                      <AppView className="min-w-0 flex-1">
                        <AppText className="text-label-md font-extrabold text-foreground">
                          {vehicle.registration_number}
                        </AppText>
                        <AppText className="text-label-xs text-muted">
                          {vehicleTypes?.find((type) => type.code === vehicle.vehicle_type_code)
                            ?.name ?? vehicle.vehicle_type_code}
                        </AppText>
                      </AppView>
                      {selected ? (
                        <Icon name="checkmark.circle.fill" size={20} tone="brand" />
                      ) : null}
                    </AppPressable>
                  );
                })}
              </AppView>
            </AppView>

            {/* Odometer reading */}
            <TextField
              variant="outlined"
              label="Odometer reading (km)"
              required
              value={odometerText}
              onChangeText={(text) => setOdometerText(text.replace(/\D/g, '').slice(0, 7))}
              placeholder="e.g. 42580"
              hint="Enter your current dashboard odometer reading in kilometres."
              keyboardType="number-pad"
              returnKeyType="done"
              leading={<Icon name="car" size={18} tone="icon-subtle" />}
              inputClassName="ml-2 text-paragraph-md"
            />

            {/* Safety Checklist */}
            <AppView className="gap-2.5">
              <SectionLabel className="mb-0 px-1">Safety checklist</SectionLabel>
              <AppView className="overflow-hidden rounded-3xl border border-divider bg-surface shadow-card-subtle">
                {CHECKLIST_ITEMS.map((item, idx) => {
                  const checked = checklist[item.key];
                  return (
                    <AppPressable
                      key={item.key}
                      onPress={() => toggleItem(item.key)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked }}
                      className={cn(
                        'flex-row items-center gap-3.5 px-4 py-3.5 active:bg-surface-muted',
                        idx < CHECKLIST_ITEMS.length - 1 && 'border-b border-divider',
                      )}
                    >
                      <AppView
                        className={cn(
                          'size-10 shrink-0 items-center justify-center rounded-xl',
                          checked ? 'bg-success-soft' : 'bg-surface-muted',
                        )}
                      >
                        <Icon name={item.icon} size={18} tone={checked ? 'success' : 'muted'} />
                      </AppView>
                      <AppView className="min-w-0 flex-1">
                        <AppText className="text-label-sm font-bold text-foreground">
                          {item.title}
                        </AppText>
                        <AppText className="mt-0.5 text-paragraph-xs text-muted">
                          {item.subtitle}
                        </AppText>
                      </AppView>
                      <AppView
                        center
                        className={cn(
                          'size-6 rounded-lg border-2',
                          checked ? 'border-success bg-success' : 'border-border-strong bg-surface',
                        )}
                      >
                        {checked ? (
                          <Icon name="checkmark" size={13} tone="brand-foreground" />
                        ) : null}
                      </AppView>
                    </AppPressable>
                  );
                })}
              </AppView>

              {!allItemsChecked ? (
                <AppView
                  row
                  className="items-center gap-2 rounded-2xl border border-warning/25 bg-warning-soft px-3.5 py-2.5"
                >
                  <Icon name="info.circle" size={16} tone="warning" />
                  <AppText className="flex-1 text-paragraph-xs text-foreground-secondary">
                    Unchecked items are recorded for safety follow-up and will not block you from
                    going online.
                  </AppText>
                </AppView>
              ) : null}
            </AppView>

            {/* Vehicle photo */}
            <AppView className="gap-2.5">
              <AppText className="px-1 text-label-sm font-semibold text-muted">
                Vehicle photo <AppText className="text-brand">*</AppText>
              </AppText>
              {photoUri ? (
                <AppView className="overflow-hidden rounded-3xl border border-divider bg-surface shadow-card-subtle">
                  <AppImage
                    source={{ uri: photoUri }}
                    contentFit="cover"
                    className="h-48 w-full bg-surface-muted"
                  />
                  <AppView row className="gap-2.5 p-3">
                    <Button
                      variant="outline"
                      size="sm"
                      label={t('ocr.retakePhoto')}
                      leftIcon={<Icon name="camera" size={15} tone="foreground" />}
                      onPress={() => void handleCapturePhoto()}
                      className="flex-1"
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      label="Gallery"
                      leftIcon={<Icon name="photo.on.rectangle" size={15} tone="muted" />}
                      onPress={() => void handlePickPhoto()}
                    />
                  </AppView>
                </AppView>
              ) : (
                <AppView className="gap-2.5 rounded-3xl border border-dashed border-border-strong bg-surface p-5">
                  <AppView className="items-center gap-1.5">
                    <AppView className="size-12 items-center justify-center rounded-2xl bg-brand-soft">
                      <Icon name="camera.fill" size={22} tone="brand" />
                    </AppView>
                    <AppText className="text-label-sm font-bold text-foreground">
                      Add a clear photo of your vehicle
                    </AppText>
                    <AppText className="text-center text-paragraph-xs text-muted">
                      Show the front or side with your registration plate visible.
                    </AppText>
                  </AppView>
                  <AppView row className="mt-1 gap-2.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      label="Take photo"
                      leftIcon={<Icon name="camera" size={15} tone="foreground" />}
                      onPress={() => void handleCapturePhoto()}
                      className="flex-1"
                    />
                    <Button
                      variant="outline"
                      size="sm"
                      label="Gallery"
                      leftIcon={<Icon name="photo.on.rectangle" size={15} tone="foreground" />}
                      onPress={() => void handlePickPhoto()}
                      className="flex-1"
                    />
                  </AppView>
                </AppView>
              )}
            </AppView>

            <Button
              variant="primary"
              size="lg"
              label={submitCheck.isPending ? 'Submitting…' : t('common.submit')}
              loading={submitCheck.isPending}
              disabled={!canSubmit}
              onPress={handleSubmit}
            />
          </>
        )}
      </AppKeyboardAwareScrollView>
    </SetupScreenLayout>
  );
}
