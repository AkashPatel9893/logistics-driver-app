import { AppText, AppView, Button } from '@/components/ui';
import type { LinkRequestResponse } from '@/lib/api/fleet';
import { formatDayTime, formatPhone } from '@/lib/format';

export interface JoinRequestCardProps {
  request: LinkRequestResponse;
  busy: boolean;
  onApprove: () => void;
  onDecline: () => void;
}

export function JoinRequestCard({ request, busy, onApprove, onDecline }: JoinRequestCardProps) {
  return (
    <AppView className="gap-3 rounded-3xl border border-brand-border bg-surface p-4 shadow-card-subtle">
      <AppView>
        <AppView row className="items-start justify-between gap-2">
          <AppText className="flex-1 text-label-md font-black text-foreground">
            {request.driver.name}
          </AppText>
          {request.created_at ? (
            <AppText className="text-label-xs font-medium text-muted">
              {formatDayTime(request.created_at)}
            </AppText>
          ) : null}
        </AppView>
        <AppText className="mt-0.5 text-label-sm text-muted">
          {formatPhone(request.driver.phone)}
        </AppText>
        {request.note ? (
          <AppText className="mt-1 text-label-sm text-foreground-secondary">{request.note}</AppText>
        ) : null}
      </AppView>
      <AppView row className="gap-3">
        <Button
          variant="outline"
          size="sm"
          label="Decline"
          className="flex-1"
          disabled={busy}
          onPress={onDecline}
        />
        <Button
          variant="brand"
          size="sm"
          label="Approve"
          className="flex-1"
          disabled={busy}
          onPress={onApprove}
        />
      </AppView>
    </AppView>
  );
}
