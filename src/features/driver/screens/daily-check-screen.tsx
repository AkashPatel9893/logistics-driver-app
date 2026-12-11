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
  Icon,
  TextField,
  type IconName,
} from '@/components/ui';
import { useDailyCheck } from '@/hooks/use-daily-check';
import { useDriverProfile, useMyVehicles } from '@/hooks/use-driver';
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
  const submitCheck = useDailyCheck();

  const vehicles = vehiclesQuery.data ?? [];
  const defaultVehicleId = profileQuery.data?.vehicle?.id ?? vehicles[0]?.id ?? '';
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>('');
  const activeVehicleId = selectedVehicleId || defaultVehicleId;

  const [odometerText, setOdometerText] = useState('');
  const [checklist, setChecklist] = useState<Record<ChecklistKey, boolean>>({
    brakesOk: true,
    lightsOk: true,
    tyresOk: true,
    cargoDeckOk: true,
  });
  const [photoUri, setPhotoUri] = useState<string | null>(null);
  const [uploadedPhotoId, setUploadedPhotoId] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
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

  return (
    <SetupScreenLayout title={t('home.dailyCheckTitle')} subtitle={t('home.dailyCheckSubtitle')}>
      <AppKeyboardAwareScrollView
        bottomOffset={36}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 20) + 28 }}
        contentContainerClassName="gap-5 px-5 pt-5"
      >
        {completedResult || alreadyDoneToday ? (
          <AppView className="items-center gap-4 rounded-3xl border border-emerald-500/25 bg-card p-6 shadow-sm">
            <AppView
              className={cn(
                'size-16 items-center justify-center rounded-full',
                completedResult && !completedResult.passed
                  ? 'bg-amber-500/15'
                  : 'bg-emerald-500/15',
              )}
            >
              <Icon
                name={
                  completedResult && !completedResult.passed
                    ? 'exclamationmark.triangle.fill'
                    : 'checkmark.seal.fill'
                }
                size={34}
                color={completedResult && !completedResult.passed ? '#d97706' : '#059669'}
              />
            </AppView>
            <AppText className="text-center text-[20px] font-black text-foreground">
              {alreadyDoneToday
                ? 'Today’s check already completed'
                : completedResult?.passed
                  ? 'Vehicle check passed!'
                  : 'Vehicle check recorded'}
            </AppText>
            <AppText className="text-center text-[14px] leading-5 text-muted">
              {alreadyDoneToday
                ? 'You have already submitted today’s daily vehicle inspection. You are good to drive!'
                : completedResult?.passed
                  ? `Recorded ${formatDayTime(completedResult.checkedAt)}. Drive safely today!`
                  : 'We logged the items you flagged for attention. Please get them inspected soon — you can still go online.'}
            </AppText>
            <Button
              variant="brand"
              size="lg"
              label={t('common.done')}
              onPress={() => goBack(router)}
              className="mt-2 w-full"
            />
          </AppView>
        ) : isLoadingVehicles ? (
          <AppView className="items-center justify-center gap-3 py-16">
            <AppSpinner size="large" />
            <AppText className="text-[13px] text-muted">{t('common.loading')}</AppText>
          </AppView>
        ) : !activeVehicleId ? (
          <AppView className="items-center gap-4 rounded-3xl border border-border bg-card p-6 shadow-sm">
            <AppView className="size-14 items-center justify-center rounded-2xl bg-brand/10">
              <Icon name="box.truck.fill" size={28} tone="brand" />
            </AppView>
            <AppText className="text-center text-[17px] font-bold text-foreground">
              No vehicle linked yet
            </AppText>
            <AppText className="text-center text-[13px] leading-5 text-muted">
              Add your vehicle details first before submitting a daily safety check.
            </AppText>
            <Button
              variant="brand"
              size="md"
              label="Set up vehicle"
              onPress={() => router.push('/setup-vehicle')}
              className="w-full"
            />
          </AppView>
        ) : (
          <>
            {/* Vehicle selection */}
            <AppView className="gap-2.5">
              <AppText className="px-1 text-[13px] font-bold text-foreground-emphasis">
                Vehicle
              </AppText>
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
                        'flex-row items-center gap-3 rounded-2xl border p-3.5',
                        selected
                          ? 'border-brand bg-brand-soft'
                          : 'border-border bg-card active:bg-surface-muted',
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
                      <AppView className="flex-1">
                        <AppText className="text-[15px] font-extrabold text-foreground">
                          {vehicle.registration_number}
                        </AppText>
                        <AppText className="text-[12px] text-muted">
                          {vehicle.vehicle_type_code}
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
              inputClassName="ml-2 text-[15px]"
            />

            {/* Safety Checklist */}
            <AppView className="gap-2.5">
              <AppText className="px-1 text-[13px] font-bold text-foreground-emphasis">
                Safety checklist
              </AppText>
              <AppView className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
                {CHECKLIST_ITEMS.map((item, idx) => {
                  const checked = checklist[item.key];
                  return (
                    <AppPressable
                      key={item.key}
                      onPress={() => toggleItem(item.key)}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked }}
                      className={cn(
                        'flex-row items-center gap-3.5 px-4 py-3.5',
                        idx < CHECKLIST_ITEMS.length - 1 ? 'border-b border-border/60' : '',
                      )}
                    >
                      <AppView
                        className={cn(
                          'size-10 shrink-0 items-center justify-center rounded-xl',
                          checked ? 'bg-emerald-500/15' : 'bg-surface-muted',
                        )}
                      >
                        <Icon
                          name={item.icon}
                          size={18}
                          color={checked ? '#059669' : undefined}
                          tone={checked ? undefined : 'muted'}
                        />
                      </AppView>
                      <AppView className="min-w-0 flex-1">
                        <AppText className="text-[14px] font-bold text-foreground">
                          {item.title}
                        </AppText>
                        <AppText className="mt-0.5 text-[12px] text-muted">{item.subtitle}</AppText>
                      </AppView>
                      <AppView
                        center
                        className={cn(
                          'size-6 rounded-lg border-2',
                          checked
                            ? 'border-emerald-600 bg-emerald-600'
                            : 'border-border-strong bg-surface',
                        )}
                      >
                        {checked ? <Icon name="checkmark" size={13} color="#ffffff" /> : null}
                      </AppView>
                    </AppPressable>
                  );
                })}
              </AppView>

              {!allItemsChecked ? (
                <AppView
                  row
                  className="items-center gap-2 rounded-2xl border border-amber-500/25 bg-amber-500/10 px-3.5 py-2.5"
                >
                  <Icon name="info.circle" size={16} color="#b45309" />
                  <AppText className="flex-1 text-[12px] leading-4 text-foreground-secondary">
                    Unchecked items are recorded for safety follow-up and will not block you from
                    going online.
                  </AppText>
                </AppView>
              ) : null}
            </AppView>

            {/* Vehicle photo */}
            <AppView className="gap-2.5">
              <AppText className="px-1 text-[13px] font-bold text-foreground-emphasis">
                Vehicle photo <AppText className="text-brand">*</AppText>
              </AppText>
              {photoUri ? (
                <AppView className="overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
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
                    <AppView className="size-12 items-center justify-center rounded-2xl bg-brand/10">
                      <Icon name="camera.fill" size={22} tone="brand" />
                    </AppView>
                    <AppText className="text-[14px] font-bold text-foreground">
                      Add a clear photo of your vehicle
                    </AppText>
                    <AppText className="text-center text-[12px] text-muted">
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

            {/* Optional notes */}
            <TextField
              variant="filled"
              label={`Notes (${t('common.optional').toLowerCase()})`}
              value={notes}
              onChangeText={setNotes}
              placeholder="Any vehicle maintenance note for your record"
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              maxLength={250}
              inputClassName="min-h-[76px] text-[14px]"
            />

            <Button
              variant="brand"
              size="lg"
              label={submitCheck.isPending ? 'Submitting…' : t('common.submit')}
              loading={submitCheck.isPending}
              disabled={!canSubmit}
              onPress={handleSubmit}
              textClassName="font-extrabold text-base"
            />
          </>
        )}
      </AppKeyboardAwareScrollView>
    </SetupScreenLayout>
  );
}
