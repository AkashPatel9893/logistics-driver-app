import { useState } from 'react';
import { Modal } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppKeyboardAwareScrollView,
  AppPressable,
  AppSpinner,
  AppText,
  AppView,
  Button,
  Icon,
  TextField,
} from '@/components/ui';
import { VehicleImage } from '@/features/driver/components/vehicle-image';
import { useVehicleTypes } from '@/hooks/use-driver';
import { useAddFleetVehicle, useFleetRcLookup } from '@/hooks/use-fleet';
import { ApiError, getErrorMessage } from '@/lib/api/api-error';
import type { FleetRcLookupResponse, FleetVehicleResponse } from '@/lib/api/fleet';
import { formatShortDate } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

export interface AddFleetVehicleSheetProps {
  visible: boolean;
  onClose: () => void;
  onAdded?: (vehicle: FleetVehicleResponse) => void;
}

function decisionStyle(decision: FleetRcLookupResponse['decision']) {
  if (decision === 'OK') {
    return {
      label: 'RC verified',
      badgeClass: 'bg-emerald-500/15',
      textClass: 'text-emerald-700 dark:text-emerald-400',
      borderClass: 'border-emerald-500/40',
    };
  }
  if (decision === 'MANUAL_REVIEW') {
    return {
      label: 'Manual review',
      badgeClass: 'bg-amber-500/15',
      textClass: 'text-amber-700 dark:text-amber-400',
      borderClass: 'border-amber-500/40',
    };
  }
  return {
    label: 'Cannot add vehicle',
    badgeClass: 'bg-red-500/15',
    textClass: 'text-red-700 dark:text-red-400',
    borderClass: 'border-red-500/40',
  };
}

function DetailLine({ label, value }: { label: string; value: string }) {
  return (
    <AppView row className="items-center justify-between gap-2 py-1">
      <AppText className="text-[12px] text-muted">{label}</AppText>
      <AppText
        className="flex-1 text-right text-[13px] font-bold text-foreground"
        numberOfLines={1}
      >
        {value}
      </AppText>
    </AppView>
  );
}

/**
 * Fleet Owner "Add vehicle" sheet powered by Easebuzz RC Lookup (`POST /fleet/vehicles/rc-lookup`).
 * Auto-fills make, model, fuel type (including ELECTRIC so no PUC is required), insurance and PUC
 * from government RC records and submits `rc_lookup_id` to `POST /fleet/vehicles`.
 */
export function AddFleetVehicleSheet({ visible, onClose, onAdded }: AddFleetVehicleSheetProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { data: vehicleTypes = [], isLoading: typesLoading } = useVehicleTypes();
  const rcLookup = useFleetRcLookup();
  const addVehicle = useAddFleetVehicle();

  const [selectedTypeId, setSelectedTypeId] = useState<string>('');
  const [plateNumber, setPlateNumber] = useState('');
  const [consent, setConsent] = useState(false);
  const [lookupResult, setLookupResult] = useState<FleetRcLookupResponse | null>(null);
  const [providerUnavailable, setProviderUnavailable] = useState(false);
  const [error, setError] = useState<string>();

  const activeType =
    vehicleTypes.find((type) => type.id === selectedTypeId) ?? vehicleTypes[0] ?? null;
  const cleanPlate = plateNumber.replace(/[^A-Z0-9]/gi, '').toUpperCase();

  const handleClose = () => {
    if (addVehicle.isPending || rcLookup.isPending) return;
    setError(undefined);
    onClose();
  };

  const handlePlateChange = (text: string) => {
    setPlateNumber(text.toUpperCase());
    setLookupResult(null);
    setProviderUnavailable(false);
    setError(undefined);
  };

  const handleLookup = async () => {
    if (cleanPlate.length < 6) {
      setError('Enter the vehicle registration number (at least 6 characters).');
      return;
    }
    if (!consent) {
      setError('Tick the consent box above to verify RC details.');
      return;
    }
    setError(undefined);
    setProviderUnavailable(false);
    try {
      const result = await rcLookup.mutateAsync({
        registrationNumber: cleanPlate,
        consent: true,
      });
      setLookupResult(result);
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === 'KYC_PROVIDER_UNAVAILABLE' || err.status === 503)
      ) {
        setProviderUnavailable(true);
        setLookupResult(null);
        setError(
          'RC verification service is temporarily unavailable. You can still add this vehicle and upload its documents manually.',
        );
        return;
      }
      setLookupResult(null);
      setError(getErrorMessage(err));
    }
  };

  const canSubmit =
    Boolean(activeType) &&
    cleanPlate.length >= 6 &&
    !addVehicle.isPending &&
    !rcLookup.isPending &&
    ((lookupResult !== null && lookupResult.decision !== 'REFUSED') || providerUnavailable);

  const handleSubmit = async () => {
    if (!activeType || !canSubmit) return;
    setError(undefined);
    try {
      const created = await addVehicle.mutateAsync({
        registration_number: cleanPlate,
        vehicle_type_code: activeType.code,
        ...(lookupResult ? { rc_lookup_id: lookupResult.lookup_id } : {}),
        ...(activeType.capacityKg != null ? { capacity_kg: activeType.capacityKg } : {}),
      });
      setPlateNumber('');
      setConsent(false);
      setLookupResult(null);
      setProviderUnavailable(false);
      onClose();
      onAdded?.(created);
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  const style = lookupResult ? decisionStyle(lookupResult.decision) : null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={handleClose}
    >
      <AppView className="flex-1 bg-background" style={{ paddingTop: Math.max(insets.top, 12) }}>
        <AppView
          row
          className="items-center justify-between border-b border-border/70 px-5 pb-3 pt-2"
        >
          <AppView className="flex-1">
            <AppText className="text-[20px] font-black text-foreground">Add fleet vehicle</AppText>
            <AppText className="text-[12px] text-muted">
              Verify RC to auto-fill make, model, fuel and documents
            </AppText>
          </AppView>
          <AppPressable
            onPress={handleClose}
            disabled={addVehicle.isPending || rcLookup.isPending}
            hitSlop={10}
            accessibilityLabel={t('common.close')}
            className="h-9 w-9 items-center justify-center rounded-full bg-surface-muted"
          >
            <Icon name="xmark" size={16} tone="icon-strong" />
          </AppPressable>
        </AppView>

        <AppKeyboardAwareScrollView
          contentContainerClassName="gap-5 px-5 pb-12 pt-4"
          showsVerticalScrollIndicator={false}
        >
          {/* Vehicle Type */}
          <AppView className="gap-2">
            <AppText className="text-[13px] font-bold uppercase tracking-wider text-muted">
              1. Vehicle type
            </AppText>
            {typesLoading ? (
              <AppSpinner size="small" />
            ) : (
              <AppView className="gap-2">
                {vehicleTypes.map((type) => {
                  const selected = activeType?.id === type.id;
                  return (
                    <AppPressable
                      key={type.id}
                      onPress={() => setSelectedTypeId(type.id)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      className={`flex-row items-center justify-between rounded-2xl border px-3.5 py-2.5 ${
                        selected ? 'border-brand bg-brand/10' : 'border-border bg-card'
                      }`}
                    >
                      <AppView row className="flex-1 items-center gap-3">
                        <VehicleImage
                          imageUrl={type.imageUrl}
                          type={type.code || type.name}
                          className="h-9 w-12"
                        />
                        <AppText
                          className={`text-[14px] ${
                            selected ? 'font-extrabold text-brand' : 'font-semibold text-foreground'
                          }`}
                        >
                          {type.name}
                        </AppText>
                      </AppView>
                      <AppText className="text-[12px] font-semibold text-muted">
                        {type.capacityKg != null ? `${type.capacityKg} kg` : '—'}
                      </AppText>
                    </AppPressable>
                  );
                })}
              </AppView>
            )}
          </AppView>

          {/* RC Number & Lookup */}
          <AppView className="gap-3">
            <AppText className="text-[13px] font-bold uppercase tracking-wider text-muted">
              2. Verify RC number
            </AppText>

            <TextField
              variant="outlined"
              label="Registration number"
              required
              value={plateNumber}
              onChangeText={handlePlateChange}
              placeholder="e.g. MH 01 AB 1234"
              autoCapitalize="characters"
              autoCorrect={false}
              leading={<Icon name="tag.fill" size={18} tone="icon-subtle" />}
              inputClassName="ml-2 text-[15px] font-bold"
            />

            <AppPressable
              onPress={() => {
                setConsent((prev) => !prev);
                setError(undefined);
              }}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: consent }}
              className="flex-row items-start gap-3 rounded-2xl border border-border bg-card p-3.5"
            >
              <AppView
                className={`mt-0.5 h-5 w-5 items-center justify-center rounded-md border ${
                  consent ? 'border-brand bg-brand' : 'border-border bg-background'
                }`}
              >
                {consent ? <Icon name="checkmark" size={12} color="#ffffff" /> : null}
              </AppView>
              <AppText className="flex-1 text-[12.5px] leading-5 text-foreground-secondary">
                {t('kyc.consentLabel')}
              </AppText>
            </AppPressable>

            <Button
              variant={lookupResult ? 'outline' : 'brand'}
              label={rcLookup.isPending ? 'Checking RC record…' : t('kyc.rcLookupAction')}
              loading={rcLookup.isPending}
              disabled={rcLookup.isPending || addVehicle.isPending || cleanPlate.length < 6}
              onPress={() => void handleLookup()}
            />
          </AppView>

          {/* Lookup Result Preview */}
          {lookupResult && style ? (
            <AppView className={`gap-2 rounded-3xl border bg-card p-4 ${style.borderClass}`}>
              <AppView row className="items-center justify-between gap-2">
                <AppText className="text-[15px] font-extrabold text-foreground">
                  {lookupResult.registration_number}
                </AppText>
                <AppView className={`rounded-full px-2.5 py-1 ${style.badgeClass}`}>
                  <AppText className={`text-[11px] font-extrabold ${style.textClass}`}>
                    {style.label}
                  </AppText>
                </AppView>
              </AppView>

              <AppView className="border-t border-border/60 pt-2">
                {lookupResult.make || lookupResult.model ? (
                  <DetailLine
                    label="Make & model"
                    value={[lookupResult.make, lookupResult.model].filter(Boolean).join(' ')}
                  />
                ) : null}
                {lookupResult.fuel_type || lookupResult.fuel_raw ? (
                  <DetailLine
                    label="Fuel type"
                    value={lookupResult.fuel_type ?? lookupResult.fuel_raw ?? '—'}
                  />
                ) : null}
                {lookupResult.owner_name ? (
                  <DetailLine label="RC owner" value={lookupResult.owner_name} />
                ) : null}
                {lookupResult.insurance?.valid_till ? (
                  <DetailLine
                    label="Insurance valid till"
                    value={formatShortDate(lookupResult.insurance.valid_till)}
                  />
                ) : null}
                {lookupResult.fuel_type === 'ELECTRIC' ? (
                  <AppText className="mt-1 text-[12px] font-semibold text-emerald-700 dark:text-emerald-400">
                    Electric vehicle detected — no PUC certificate required.
                  </AppText>
                ) : lookupResult.puc?.valid_till ? (
                  <DetailLine
                    label="PUC valid till"
                    value={formatShortDate(lookupResult.puc.valid_till)}
                  />
                ) : null}
              </AppView>

              {lookupResult.problems.length > 0 ? (
                <AppView className="mt-1 gap-1 rounded-2xl bg-surface-muted p-3">
                  {lookupResult.problems.map((problem, index) => (
                    <AppText
                      key={`${problem.code}-${index}`}
                      className={`text-[12px] leading-4 ${
                        lookupResult.decision === 'REFUSED'
                          ? 'font-semibold text-red-600 dark:text-red-400'
                          : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      • {problem.message}
                    </AppText>
                  ))}
                </AppView>
              ) : null}
            </AppView>
          ) : null}

          {error ? <AppText className="text-[13px] font-medium text-error">{error}</AppText> : null}

          <AppView className="pt-2" style={{ paddingBottom: Math.max(insets.bottom, 12) }}>
            <Button
              variant="brand"
              size="lg"
              label={
                addVehicle.isPending
                  ? 'Adding vehicle…'
                  : providerUnavailable
                    ? 'Add vehicle without RC check'
                    : 'Add vehicle to fleet'
              }
              loading={addVehicle.isPending}
              disabled={!canSubmit}
              onPress={() => void handleSubmit()}
            />
          </AppView>
        </AppKeyboardAwareScrollView>
      </AppView>
    </Modal>
  );
}
