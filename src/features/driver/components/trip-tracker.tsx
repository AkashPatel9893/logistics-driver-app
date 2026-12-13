import { AppText, AppView, Icon, StatusTag } from '@/components/ui';
import type { DriverPerformance } from '@/lib/api/models';

const DEFAULT_WINDOW = 10;

export interface TripTrackerProps {
  /** Trips the driver has completed in total (fallback when `performance` is unavailable). */
  completedTrips: number;
  /** Rolling performance metrics from `GET /partner/profile`, when available. */
  performance?: DriverPerformance | null;
}

function ResultDot({ result }: { result: string | null }) {
  if (!result) {
    return <AppView className="size-6 rounded-full border border-border bg-surface-muted" />;
  }
  const normalized = result.toUpperCase();
  if (normalized === 'COMPLETED') {
    return (
      <AppView center className="size-6 rounded-full bg-success">
        <Icon name="checkmark" size={12} tone="brand-foreground" />
      </AppView>
    );
  }
  if (normalized === 'CANCELLED_BY_CUSTOMER') {
    return (
      <AppView center className="size-6 rounded-full bg-warning">
        <Icon name="xmark" size={11} tone="brand-foreground" />
      </AppView>
    );
  }
  return (
    <AppView center className="size-6 rounded-full bg-danger">
      <Icon name="xmark" size={11} tone="brand-foreground" />
    </AppView>
  );
}

const LEGEND = [
  { key: 'done', label: 'Completed', dot: 'bg-success' },
  { key: 'customer', label: 'Customer cancelled', dot: 'bg-warning' },
  { key: 'you', label: 'You cancelled or failed', dot: 'bg-danger' },
] as const;

/** What the coloured dots mean; shown once there is at least one result. */
function DotLegend() {
  return (
    <AppView row className="flex-wrap items-center gap-x-3 gap-y-1">
      {LEGEND.map((item) => (
        <AppView key={item.key} row className="items-center gap-1.5">
          <AppView className={`size-2.5 rounded-full ${item.dot}`} />
          <AppText className="text-paragraph-xs text-muted">{item.label}</AppText>
        </AppView>
      ))}
    </AppView>
  );
}

/**
 * Trip performance tracker: renders the backend's rolling `profile.performance` window
 * (`recentResults`, `completedCount`, `acceptanceRate`) when present, and falls back cleanly
 * to the driver's first-10-trips milestone using `lifetimeTrips` when `performance` is absent.
 */
export function TripTracker({ completedTrips, performance }: TripTrackerProps) {
  if (performance) {
    const windowSize = Math.max(1, Math.min(performance.window || DEFAULT_WINDOW, 12));
    // Backend sends `recentResults` newest-first; display oldest → newest left-to-right.
    const chronological = [...performance.recentResults].slice(0, windowSize).reverse();
    const slots: (string | null)[] = Array.from(
      { length: windowSize },
      (_, idx) => chronological[idx] ?? null,
    );
    const acceptancePct =
      performance.acceptanceRate != null && Number.isFinite(performance.acceptanceRate)
        ? Math.round(performance.acceptanceRate * 100)
        : null;
    const acceptanceTone =
      acceptancePct === null
        ? 'neutral'
        : acceptancePct >= 80
          ? 'success'
          : acceptancePct >= 60
            ? 'warning'
            : 'danger';

    const summaryText =
      performance.recentResults.length === 0
        ? 'Complete trips to build your track record'
        : performance.cancelledCount > 0
          ? `${performance.completedCount} completed · ${performance.cancelledCount} cancelled`
          : `${performance.completedCount} of ${performance.recentResults.length} completed`;

    return (
      <AppView
        className="gap-3 rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle"
        accessibilityLabel={`Last ${windowSize} trips: ${summaryText}${acceptancePct !== null ? `, ${acceptancePct}% acceptance rate` : ''}`}
      >
        <AppView row className="flex-wrap items-center justify-between gap-2">
          <StatusTag label={`Last ${windowSize} trips`} tone="brand" />
          {acceptancePct !== null ? (
            <StatusTag label={`${acceptancePct}% acceptance`} tone={acceptanceTone} />
          ) : null}
        </AppView>

        <AppText className="text-label-md font-bold text-foreground">{summaryText}</AppText>

        <AppView row className="items-center justify-between border-t border-divider pt-3">
          {slots.map((result, idx) => (
            <ResultDot key={idx} result={result} />
          ))}
        </AppView>
        {performance.recentResults.length > 0 ? <DotLegend /> : null}
      </AppView>
    );
  }

  // Graceful fallback when `profile.performance` is null: first-10-trips milestone.
  if (completedTrips >= DEFAULT_WINDOW) return null;
  const done = Math.max(completedTrips, 0);

  return (
    <AppView
      className="gap-3 rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle"
      accessibilityLabel={`${done} of ${DEFAULT_WINDOW} trips completed`}
    >
      <StatusTag label={`Your first ${DEFAULT_WINDOW} trips`} tone="brand" />
      <AppText className="text-label-md font-bold text-foreground">
        {done} of {DEFAULT_WINDOW} done
      </AppText>
      <AppView row className="items-center justify-between border-t border-divider pt-3">
        {Array.from({ length: DEFAULT_WINDOW }, (_, i) => (
          <ResultDot key={i} result={i < done ? 'COMPLETED' : null} />
        ))}
      </AppView>
    </AppView>
  );
}
