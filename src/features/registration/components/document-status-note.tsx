import { AppText, AppView } from '@/components/ui';

import type { StepState } from '../registration-steps';

export function DocumentStatusNote({
  state,
  masked,
  expiry,
  reason,
  replacing,
}: {
  state: StepState;
  /** A verified document opened to be replaced. */
  replacing?: boolean;
  masked?: string | null;
  /** ISO date on file, shown as DD/MM/YYYY. */
  expiry?: string | null;
  reason?: string | null;
}) {
  if (state === 'todo' || state === 'selected') return null;
  const tone =
    state === 'verified'
      ? { box: 'border border-success/25 bg-success-soft', text: 'text-success' }
      : state === 'rejected'
        ? { box: 'border border-danger-border bg-danger-soft', text: 'text-danger' }
        : { box: 'border border-warning/25 bg-warning-soft', text: 'text-warning' };
  const message =
    state === 'verified'
      ? replacing
        ? 'Verified. A new one will be checked again.'
        : 'Verified. You do not need to upload this again.'
      : state === 'rejected'
        ? `Please upload again${reason ? `: ${reason}` : '.'}`
        : 'Under verification. What you sent is shown below: change anything and tap Update.';
  const onFile = [
    masked,
    expiry ? `valid till ${expiry.split('-').reverse().join('/')}` : null,
  ].filter(Boolean);
  return (
    <AppView className={`rounded-2xl px-4 py-3 ${tone.box}`}>
      <AppText className={`text-label-sm font-semibold ${tone.text}`}>
        {onFile.length > 0 ? `On file: ${onFile.join(' · ')}\n` : ''}
        {message}
      </AppText>
    </AppView>
  );
}
