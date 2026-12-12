import { useState } from 'react';

import {
  AppPressable,
  AppScrollView,
  AppSheetModal,
  AppSpinner,
  AppText,
  AppView,
  Button,
  Icon,
  RadioIndicator,
  SectionLabel,
  StatusTag,
  TextField,
  type StatusTagTone,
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

function decisionStyle(decision: FleetRcLookupResponse['decision']): {
  label: string;
  tone: StatusTagTone;
  borderClass: string;
} {
  if (decision === 'OK') {
    return {
      label: 'RC verified',
      tone: 'success',
      borderClass: 'border-success/40',
    };
  }
  if (decision === 'MANUAL_REVIEW') {
    return {
      label: 'Manual review',
      tone: 'warning',
      borderClass: 'border-warning/40',
    };
  }
  return {
    label: 'Cannot add vehicle',
    tone: 'danger',
    borderClass: 'border-danger-border',
  };
}

function DetailLine({ label, value }: { label: string; value: string }) {
  return (
    <AppView row className="items-center justify-between gap-2 py-1">
      <AppText className="text-label-xs text-muted">{label}</AppText>
      <AppText
        className="flex-1 text-right text-label-sm font-bold text-foreground"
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
    <AppSheetModal
      visible={visible}
      onClose={handleClose}
      title="Add fleet vehicle"
      subtitle="Verify RC to auto-fill make, model, fuel and documents"
      keyboardAware
      className="max-h-[90%]"
    >
      <AppScrollView
        className="flex-initial"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <AppView className="gap-5 pb-2">
          {/* Vehicle Type */}
          <AppView className="gap-2">
            <SectionLabel className="mb-0">1. Vehicle type</SectionLabel>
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
                      className={`flex-row items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 ${
                        selected ? 'border-brand bg-brand-soft' : 'border-divider bg-background'
                      }`}
                    >
                      <AppView row className="flex-1 items-center gap-3">
                        <VehicleImage
                          imageUrl={type.imageUrl}
                          type={type.code || type.name}
                          className="h-9 w-12"
                        />
                        <AppView className="flex-1">
                          <AppText
                            className={`text-label-sm ${
                              selected
                                ? 'font-extrabold text-brand-strong'
                                : 'font-semibold text-foreground'
                            }`}
                          >
                            {type.name}
                          </AppText>
                          {type.capacityKg != null ? (
                            <AppText className="text-label-xs text-muted">
                              {type.capacityKg} kg
                            </AppText>
                          ) : null}
                        </AppView>
                      </AppView>
                      <RadioIndicator selected={selected} />
                    </AppPressable>
                  );
                })}
              </AppView>
            )}
          </AppView>

          {/* RC Number & Lookup */}
          <AppView className="gap-3">
            <SectionLabel className="mb-0">2. Verify RC number</SectionLabel>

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
              inputClassName="ml-2 text-label-md font-bold"
            />

            <AppPressable
              onPress={() => {
                setConsent((prev) => !prev);
                setError(undefined);
              }}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: consent }}
              className="flex-row items-start gap-3 rounded-2xl border border-divider bg-background p-3.5"
            >
              <AppView
                className={`mt-0.5 h-5 w-5 items-center justify-center rounded-md border-2 ${
                  consent ? 'border-brand bg-brand' : 'border-border-strong bg-surface'
                }`}
              >
                {consent ? <Icon name="checkmark" size={12} tone="brand-foreground" /> : null}
              </AppView>
              <AppText className="flex-1 text-paragraph-xs text-foreground-secondary">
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
            <AppView className={`gap-2 rounded-3xl border bg-background p-4 ${style.borderClass}`}>
              <AppView row className="items-center justify-between gap-2">
                <AppText className="text-label-md font-extrabold text-foreground">
                  {lookupResult.registration_number}
                </AppText>
                <StatusTag label={style.label} tone={style.tone} />
              </AppView>

              <AppView className="border-t border-divider pt-2">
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
                  <AppText className="mt-1 text-label-xs font-semibold text-success">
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
                      className={`text-paragraph-xs ${
                        lookupResult.decision === 'REFUSED'
                          ? 'font-semibold text-danger'
                          : 'text-warning'
                      }`}
                    >
                      • {problem.message}
                    </AppText>
                  ))}
                </AppView>
              ) : null}
            </AppView>
          ) : null}

          {error ? (
            <AppText className="text-label-sm font-medium text-danger">{error}</AppText>
          ) : null}
        </AppView>
      </AppScrollView>

      <Button
        variant="brand"
        size="lg"
        className="mt-4"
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
    </AppSheetModal>
  );
}
