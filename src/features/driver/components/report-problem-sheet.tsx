import { useState } from 'react';

import { AppSheetModal, AppText, AppView, Button, ChoiceChip, TextField } from '@/components/ui';
import { useReportIncident } from '@/hooks/use-support';
import { ApiError, getErrorMessage } from '@/lib/api/api-error';
import type { Incident, IncidentType } from '@/lib/api/safety';

const TYPES: { value: IncidentType; label: string }[] = [
  { value: 'ACCIDENT', label: 'Accident' },
  { value: 'RUDE_BEHAVIOUR', label: 'Rude behaviour' },
  { value: 'OTHER', label: 'Something else' },
];

const MIN_LENGTH = 10;

function errorText(error: unknown) {
  if (error instanceof ApiError) {
    if (error.code === 'SAFETY_RATE_LIMITED') return 'Too many reports. Try again later.';
    if (error.code === 'ORDER_NOT_FOUND') return 'This trip could not be found.';
  }
  return getErrorMessage(error);
}

export interface ReportProblemSheetProps {
  orderId: string;
  visible?: boolean;
  onClose: () => void;
  onSent: (incident: Incident) => void;
}

/** Report something that happened on a trip. Mount it only while open, so it starts empty. */
export function ReportProblemSheet({
  orderId,
  visible = true,
  onClose,
  onSent,
}: ReportProblemSheetProps) {
  const report = useReportIncident();
  const [type, setType] = useState<IncidentType>();
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string>();

  const handleSend = () => {
    if (!type) return setError('Choose what happened.');
    const text = description.trim();
    if (text.length < MIN_LENGTH) return setError(`Write at least ${MIN_LENGTH} characters.`);
    setError(undefined);
    report.mutate(
      { orderId, type, description: text },
      { onSuccess: onSent, onError: (e) => setError(errorText(e)) },
    );
  };

  return (
    <AppSheetModal
      visible={visible}
      onClose={onClose}
      title="Report a problem"
      subtitle="Our safety team will look into it. In an emergency, call 112."
      keyboardAware
    >
      <AppView className="gap-4">
        <AppView row className="flex-wrap gap-2">
          {TYPES.map((option) => (
            <ChoiceChip
              key={option.value}
              label={option.label}
              selected={type === option.value}
              accessibilityRole="radio"
              onPress={() => {
                setType(option.value);
                setError(undefined);
              }}
            />
          ))}
        </AppView>
        <TextField
          variant="outlined"
          label="What happened?"
          placeholder="Tell us what happened"
          value={description}
          onChangeText={(value) => {
            setDescription(value);
            if (error) setError(undefined);
          }}
          multiline
          maxLength={2000}
          inputClassName="min-h-24 text-top"
        />
        {error ? (
          <AppText className="text-paragraph-sm font-medium text-danger">{error}</AppText>
        ) : null}
      </AppView>

      <Button
        variant="primary"
        shape="rounded"
        label={report.isPending ? 'Sending…' : 'Send report'}
        className="mt-4"
        size="lg"
        disabled={report.isPending}
        loading={report.isPending}
        onPress={handleSend}
      />
      <Button
        variant="outline"
        shape="rounded"
        label="Cancel"
        className="mt-2"
        size="md"
        disabled={report.isPending}
        onPress={onClose}
      />
    </AppSheetModal>
  );
}
