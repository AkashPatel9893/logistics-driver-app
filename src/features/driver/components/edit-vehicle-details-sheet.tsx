import { useState } from 'react';

import {
  AppScrollView,
  AppSheetModal,
  AppText,
  AppView,
  Button,
  ChoiceChip,
  StatusTag,
  TextField,
} from '@/components/ui';
import { getErrorMessage } from '@/lib/api/api-error';
import type { FuelType } from '@/lib/api/models';
import type { VehicleDetailsPatch } from '@/lib/api/onboarding';

const FUEL_OPTIONS: { value: FuelType; label: string }[] = [
  { value: 'DIESEL', label: 'Diesel' },
  { value: 'PETROL', label: 'Petrol' },
  { value: 'CNG', label: 'CNG' },
  { value: 'ELECTRIC', label: 'Electric' },
  { value: 'LPG', label: 'LPG' },
  { value: 'HYBRID', label: 'Hybrid' },
];

export interface EditVehicleDetailsSheetProps {
  visible: boolean;
  plateNumber: string;
  make: string | null;
  model: string | null;
  fuelType: string | null;
  color: string | null;
  unconfirmedDetails: string[];
  submitting: boolean;
  onSave: (patch: VehicleDetailsPatch) => Promise<void>;
  onClose: () => void;
}

/**
 * Edits vehicle details allowed by `PATCH /partner/vehicles/{id}` & `PATCH /fleet/vehicles/{id}` (§12.5):
 * - `color` (max 32): always editable
 * - `make`, `model` (max 100), `fuel_type`: editable only while still empty
 * - Displays an "Unconfirmed" badge for driver-typed values in `unconfirmed_details`.
 */
export function EditVehicleDetailsSheet({
  visible,
  plateNumber,
  make,
  model,
  fuelType,
  color,
  unconfirmedDetails,
  submitting,
  onSave,
  onClose,
}: EditVehicleDetailsSheetProps) {
  const initialMake = make?.trim() ?? '';
  const initialModel = model?.trim() ?? '';
  const initialFuel = fuelType?.trim().toUpperCase() ?? '';
  const initialColor = color?.trim() ?? '';

  const canEditMake = initialMake.length === 0;
  const canEditModel = initialModel.length === 0;
  const canEditFuel = initialFuel.length === 0;

  const [nextColor, setNextColor] = useState(initialColor);
  const [nextMake, setNextMake] = useState(initialMake);
  const [nextModel, setNextModel] = useState(initialModel);
  const [nextFuel, setNextFuel] = useState<FuelType | ''>(
    (FUEL_OPTIONS.find((f) => f.value === initialFuel)?.value ?? '') as FuelType | '',
  );
  const [error, setError] = useState<string | null>(null);

  const unconfirmedSet = new Set(unconfirmedDetails.map((f) => f.toLowerCase()));

  const handleSubmit = async () => {
    if (submitting) return;
    const patch: VehicleDetailsPatch = {};
    const trimmedColor = nextColor.trim();
    if (trimmedColor !== initialColor) {
      patch.color = trimmedColor.length > 0 ? trimmedColor : null;
    }
    if (canEditMake && nextMake.trim()) {
      patch.make = nextMake.trim();
    }
    if (canEditModel && nextModel.trim()) {
      patch.model = nextModel.trim();
    }
    if (canEditFuel && nextFuel) {
      patch.fuel_type = nextFuel;
    }

    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }

    setError(null);
    try {
      await onSave(patch);
      onClose();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  };

  return (
    <AppSheetModal
      visible={visible}
      onClose={() => {
        if (!submitting) onClose();
      }}
      title="Edit vehicle details"
      subtitle={plateNumber}
      keyboardAware
      className="max-h-[88%]"
    >
      <AppScrollView
        className="flex-initial"
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-4 pb-2"
      >
        <TextField
          variant="outlined"
          label="Vehicle colour"
          placeholder="e.g. White, Silver, Yellow"
          value={nextColor}
          onChangeText={(text) => setNextColor(text.slice(0, 32))}
          maxLength={32}
          autoCapitalize="words"
          hint="You can update your vehicle colour anytime."
        />

        <AppView className="gap-1.5">
          <AppView row className="items-center justify-between gap-2">
            <AppText className="text-label-sm font-semibold text-foreground">Make</AppText>
            {unconfirmedSet.has('make') ? <StatusTag label="Unconfirmed" tone="warning" /> : null}
          </AppView>
          <TextField
            variant="outlined"
            placeholder="e.g. Tata"
            value={nextMake}
            editable={canEditMake}
            onChangeText={(text) => setNextMake(text.slice(0, 100))}
            maxLength={100}
            autoCapitalize="words"
            hint={
              canEditMake
                ? 'Can be filled in once while empty; confirmed via RC or RYNO review.'
                : unconfirmedSet.has('make')
                  ? 'Pending RC or RYNO confirmation.'
                  : 'Confirmed from RC / RYNO review.'
            }
          />
        </AppView>

        <AppView className="gap-1.5">
          <AppView row className="items-center justify-between gap-2">
            <AppText className="text-label-sm font-semibold text-foreground">Model</AppText>
            {unconfirmedSet.has('model') ? <StatusTag label="Unconfirmed" tone="warning" /> : null}
          </AppView>
          <TextField
            variant="outlined"
            placeholder="e.g. Ace Gold"
            value={nextModel}
            editable={canEditModel}
            onChangeText={(text) => setNextModel(text.slice(0, 100))}
            maxLength={100}
            autoCapitalize="words"
            hint={
              canEditModel
                ? 'Can be filled in once while empty; confirmed via RC or RYNO review.'
                : unconfirmedSet.has('model')
                  ? 'Pending RC or RYNO confirmation.'
                  : 'Confirmed from RC / RYNO review.'
            }
          />
        </AppView>

        <AppView className="gap-2">
          <AppView row className="items-center justify-between gap-2">
            <AppText className="text-label-sm font-semibold text-foreground">Fuel type</AppText>
            {unconfirmedSet.has('fuel_type') ? (
              <StatusTag label="Unconfirmed" tone="warning" />
            ) : null}
          </AppView>
          {canEditFuel ? (
            <>
              <AppView row className="flex-wrap gap-2">
                {FUEL_OPTIONS.map((option) => (
                  <ChoiceChip
                    key={option.value}
                    size="sm"
                    label={option.label}
                    selected={nextFuel === option.value}
                    onPress={() => setNextFuel(option.value)}
                  />
                ))}
              </AppView>
              <AppText className="text-label-xs text-muted">
                Note: a typed Electric fuel type still requires a PUC until confirmed by RTO/RYNO.
              </AppText>
            </>
          ) : (
            <AppView className="rounded-2xl border border-divider bg-surface-muted px-3.5 py-3">
              <AppText className="text-label-sm font-bold text-foreground">{initialFuel}</AppText>
              <AppText className="mt-0.5 text-label-xs text-muted">
                {unconfirmedSet.has('fuel_type')
                  ? 'Unconfirmed · PUC remains required until RTO/RYNO confirms.'
                  : 'Confirmed from RC / RYNO review.'}
              </AppText>
            </AppView>
          )}
        </AppView>

        {error ? (
          <AppText className="text-label-xs font-medium text-danger">{error}</AppText>
        ) : null}

        <AppView className="gap-2.5 pt-1">
          <Button
            variant="primary"
            size="lg"
            label={submitting ? 'Saving…' : 'Save changes'}
            loading={submitting}
            disabled={submitting}
            onPress={() => void handleSubmit()}
          />
          <Button variant="outline" label="Cancel" disabled={submitting} onPress={onClose} />
        </AppView>
      </AppScrollView>
    </AppSheetModal>
  );
}
