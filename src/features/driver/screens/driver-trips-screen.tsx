import { useState } from 'react';

import {
  AppFlatList,
  AppPressable,
  AppRefreshControl,
  AppText,
  AppView,
  ChoiceChip,
  EmptyState,
  FocusAwareStatusBar,
  Icon,
  ScreenHeader,
  SegmentedControl,
  SkeletonCardList,
} from '@/components/ui';
import { useTripOutcomes, useTrips } from '@/hooks/use-earnings';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import type { TripOutcome, TripSummary } from '@/lib/api/models';
import { formatRupees } from '@/lib/format';
import {
  isInSlot,
  MAX_OFFSET,
  periodSlot,
  slotDays,
  stripOffsets,
  type TripPeriod,
} from '@/lib/trip-period';

import { DriverPastTripCard } from '../components/driver-past-trip-card';
import { TripOutcomeCard } from '../components/trip-outcome-card';

const PERIODS = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
] as const satisfies readonly { value: TripPeriod; label: string }[];

type TripStatus = 'completed' | 'cancelled' | 'missed';

const STATUSES: { value: TripStatus; label: string }[] = [
  { value: 'completed', label: 'Completed' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'missed', label: 'Missed' },
];

const EMPTY_TITLE: Record<TripStatus, string> = {
  completed: 'You have not completed any trips in this period',
  cancelled: 'No cancelled trips in this period',
  missed: 'No missed requests in this period',
};

const EMPTY_HINT: Record<TripStatus, string> = {
  completed: 'Pick another date above, or go online from Home to get requests.',
  cancelled: 'Trips cancelled by you, the customer or Ryno, and failed deliveries, show here.',
  missed: 'Requests you declined or did not answer in time show here.',
};

type ListItem = TripSummary | TripOutcome;

function SummaryCard({ value, label }: { value: string; label: string }) {
  return (
    <AppView className="flex-1 items-center rounded-2xl border border-divider bg-surface px-3 py-3.5 shadow-card-subtle">
      <AppText
        style={{ fontVariant: ['tabular-nums'] }}
        className="text-heading-xs font-extrabold text-foreground"
      >
        {value}
      </AppText>
      <AppText className="mt-0.5 text-label-xs font-medium text-muted">{label}</AppText>
    </AppView>
  );
}

export function DriverTripsScreen() {
  const tripsQuery = useTrips();
  const { refreshing, refresh } = usePullToRefresh();
  const [period, setPeriod] = useState<TripPeriod>('day');
  const [offset, setOffset] = useState(0);
  const [status, setStatus] = useState<TripStatus>('completed');

  const allTrips = tripsQuery.data ?? [];
  const slot = periodSlot(period, offset);
  const trips = allTrips.filter((trip) => isInSlot(trip.endedAt, slot));
  const earned = trips.reduce((sum, trip) => sum + trip.driverEarning, 0);
  const offsets = stripOffsets(offset);
  const { from, to } = slotDays(slot);
  const outcomesQuery = useTripOutcomes(status === 'missed' ? 'missed' : 'cancelled', from, to, {
    enabled: status !== 'completed',
  });
  const listQuery = status === 'completed' ? tripsQuery : outcomesQuery;
  const oldest = MAX_OFFSET[period];

  const changePeriod = (next: TripPeriod) => {
    setPeriod(next);
    setOffset(0);
  };

  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />

      <ScreenHeader title="My trips" subtitle="Your trips and what you earned" variant="surface" />

      <AppFlatList
        data={(status === 'completed' ? trips : (outcomesQuery.data ?? [])) as ListItem[]}
        keyExtractor={(trip) => trip.id}
        getItemType={(item) => ('kind' in item ? 'outcome' : 'trip')}
        renderItem={({ item }) =>
          'kind' in item ? <TripOutcomeCard trip={item} /> : <DriverPastTripCard trip={item} />
        }
        ItemSeparatorComponent={TripGap}
        contentContainerClassName="px-5 pb-6 pt-4"
        refreshControl={
          <AppRefreshControl
            refreshing={refreshing}
            onRefresh={() => void refresh(() => listQuery.refetch({ throwOnError: true }))}
          />
        }
        ListHeaderComponent={
          <AppView className="mb-4 gap-4">
            <SegmentedControl options={PERIODS} value={period} onChange={changePeriod} />

            <AppView row className="items-center gap-2">
              <AppPressable
                onPress={() => setOffset((o) => Math.min(o + 1, oldest))}
                disabled={offset >= oldest}
                accessibilityLabel="Earlier"
                className={`size-9 items-center justify-center rounded-full ${offset >= oldest ? 'opacity-30' : ''}`}
              >
                <Icon name="chevron.left" size={18} tone="brand" />
              </AppPressable>
              <AppView row className="flex-1 justify-between gap-1.5">
                {offsets
                  .filter((o) => o <= oldest)
                  .map((o) => {
                    const item = periodSlot(period, o);
                    const selected = o === offset;
                    return (
                      <AppPressable
                        key={o}
                        onPress={() => setOffset(o)}
                        accessibilityState={{ selected }}
                        accessibilityLabel={`${item.label} ${item.sub}`}
                        className={`min-w-14 flex-1 items-center rounded-xl border px-2 py-2 ${
                          selected
                            ? 'border-brand bg-brand shadow-card-subtle'
                            : 'border-divider bg-surface'
                        }`}
                      >
                        <AppText
                          className={`text-label-xs font-semibold ${
                            selected ? 'text-brand-foreground/90' : 'text-muted'
                          }`}
                        >
                          {item.label}
                        </AppText>
                        <AppText
                          className={`text-label-sm font-extrabold ${
                            selected ? 'text-brand-foreground' : 'text-foreground'
                          }`}
                        >
                          {item.sub}
                        </AppText>
                      </AppPressable>
                    );
                  })}
              </AppView>
              <AppPressable
                onPress={() => setOffset((o) => Math.max(o - 1, 0))}
                disabled={offset === 0}
                accessibilityLabel="Later"
                className={`size-9 items-center justify-center rounded-full ${offset === 0 ? 'opacity-30' : ''}`}
              >
                <Icon name="chevron.right" size={18} tone="brand" />
              </AppPressable>
            </AppView>

            <AppView row className="gap-3">
              <SummaryCard value={String(trips.length)} label="Completed trips" />
              <SummaryCard value={formatRupees(earned)} label="Trip earnings" />
            </AppView>

            <AppView className="gap-2.5">
              <AppText className="text-label-md font-bold text-foreground">Trip history</AppText>
              <AppView row className="flex-wrap gap-2">
                {STATUSES.map((s) => (
                  <ChoiceChip
                    key={s.value}
                    size="sm"
                    label={s.label}
                    selected={status === s.value}
                    onPress={() => setStatus(s.value)}
                  />
                ))}
              </AppView>
            </AppView>
          </AppView>
        }
        ListEmptyComponent={
          listQuery.isLoading ? (
            <SkeletonCardList count={3} withBody />
          ) : listQuery.isError ? (
            <EmptyState
              icon="exclamationmark.triangle.fill"
              title="Could not load trips"
              description="Pull down to refresh or try again."
              actionLabel="Retry"
              onAction={() => void listQuery.refetch()}
            />
          ) : (
            <EmptyState
              icon="box.truck"
              title={EMPTY_TITLE[status]}
              description={EMPTY_HINT[status]}
            />
          )
        }
      />
    </AppView>
  );
}

function TripGap() {
  return <AppView className="h-3" />;
}
