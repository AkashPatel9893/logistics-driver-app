import { useState } from 'react';

import {
  AppRefreshControl,
  AppScrollView,
  AppText,
  AppView,
  EmptyState,
  Icon,
  SectionLabel,
  SegmentedControl,
  SkeletonCardList,
  StatusTag,
  type StatusTagTone,
} from '@/components/ui';
import { useEarnings } from '@/hooks/use-earnings';
import { useIncentives } from '@/hooks/use-incentives';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import type {
  Incentive,
  IncentiveClaim,
  IncentiveTier,
  IncentiveType,
  IncentiveUnit,
} from '@/lib/api/incentives';
import { formatRupees, formatShortDate } from '@/lib/format';

import { SetupScreenLayout } from '../components/setup-screen-layout';

const TABS = [
  { value: 'DAILY', label: 'Daily' },
  { value: 'WEEKLY', label: 'Weekly' },
  { value: 'BONUS', label: 'Bonus' },
] as const satisfies readonly { value: IncentiveType; label: string }[];

const STATUS_BADGE: Record<Incentive['status'], { label: string; tone: StatusTagTone }> = {
  ACTIVE: { label: 'In progress', tone: 'brand' },
  ACHIEVED: { label: 'Achieved', tone: 'success' },
  EXPIRED: { label: 'Ended', tone: 'neutral' },
  UPCOMING: { label: 'Starts soon', tone: 'warning' },
};

const CLAIM_BADGE: Record<string, { label: string; tone: StatusTagTone }> = {
  PENDING: { label: 'Under review', tone: 'warning' },
  APPROVED: { label: 'Approved', tone: 'success' },
  REJECTED: { label: 'Not paid', tone: 'danger' },
  CAPPED: { label: 'Partially paid', tone: 'brand' },
  CREDITED: { label: 'Paid to wallet', tone: 'success' },
};

const CLAIM_NOTE_COPY: Record<string, string> = {
  STACKING: 'A higher overlapping incentive programme already paid out for this period.',
  CAP_REACHED: 'Daily or weekly incentive payout cap was reached for this period.',
};

function formatProgress({ current, target, unit }: Incentive['progress']): string {
  if (unit === 'EARNINGS') return `${formatRupees(current)} of ${formatRupees(target)}`;
  return `${current} of ${target} ${target === 1 ? 'trip' : 'trips'}`;
}

function formatTierTarget(target: number, unit: IncentiveUnit): string {
  if (unit === 'EARNINGS') return formatRupees(target);
  return `${target} ${target === 1 ? 'trip' : 'trips'}`;
}

function formatClaimNote(note: string): string {
  return CLAIM_NOTE_COPY[note] ?? note;
}

function TierChip({
  tier,
  unit,
  isNext,
}: {
  tier: IncentiveTier;
  unit: IncentiveUnit;
  isNext: boolean;
}) {
  const containerClass = tier.reached
    ? 'border-success/30 bg-success-soft'
    : isNext
      ? 'border-brand bg-brand-soft'
      : 'border-divider bg-surface-muted';
  const textClass = tier.reached ? 'text-success' : isNext ? 'text-brand-strong' : 'text-muted';

  return (
    <AppView
      row
      className={`items-center gap-1.5 rounded-full border px-3 py-1.5 ${containerClass}`}
    >
      {tier.reached ? <Icon name="checkmark.circle.fill" size={14} tone="success" /> : null}
      <AppText className={`text-label-xs font-bold tabular-nums ${textClass}`}>
        {formatTierTarget(tier.target, unit)} · {formatRupees(tier.rewardAmount)}
      </AppText>
    </AppView>
  );
}

function IncentiveCard({ incentive }: { incentive: Incentive }) {
  const { current, target, unit } = incentive.progress;
  const tiers = incentive.tiers;
  const hasMultipleTiers = tiers.length > 1;
  const maxTarget = hasMultipleTiers ? tiers[tiers.length - 1].target : target;
  const ratio = maxTarget > 0 ? Math.min(current / maxTarget, 1) : 0;
  const achieved = incentive.status === 'ACHIEVED';
  const badge = STATUS_BADGE[incentive.status];
  const nextTierIdx = tiers.findIndex((tier) => !tier.reached);

  const periodRange = `${formatShortDate(incentive.startsAt)} – ${formatShortDate(incentive.endsAt)}`;
  const programRange =
    incentive.programStartsAt && incentive.programEndsAt
      ? `${formatShortDate(incentive.programStartsAt)} – ${formatShortDate(incentive.programEndsAt)}`
      : null;
  const showProgramSchedule = Boolean(programRange && programRange !== periodRange);

  return (
    <AppView className="gap-3 rounded-3xl border border-divider bg-surface p-4 shadow-card-subtle">
      <AppView row className="items-start justify-between gap-3">
        <AppView className="min-w-0 flex-1">
          <AppText className="text-label-md font-extrabold text-foreground">
            {incentive.title}
          </AppText>
          <AppText className="mt-0.5 text-label-xs text-muted">{periodRange}</AppText>
          {showProgramSchedule && programRange ? (
            <AppText className="mt-0.5 text-label-xs text-subtle">
              Programme runs {programRange}
            </AppText>
          ) : null}
        </AppView>
        <AppView className="items-end gap-1.5">
          <AppText className="text-heading-xs font-black tabular-nums text-brand">
            {hasMultipleTiers
              ? `Up to ${formatRupees(incentive.rewardAmount)}`
              : formatRupees(incentive.rewardAmount)}
          </AppText>
          <StatusTag label={badge.label} tone={badge.tone} />
        </AppView>
      </AppView>

      {incentive.description ? (
        <AppText className="text-paragraph-sm text-muted">{incentive.description}</AppText>
      ) : null}

      {maxTarget > 0 ? (
        <AppView className="gap-2">
          <AppView className="h-2.5 overflow-hidden rounded-full bg-surface-muted">
            <AppView
              className={`h-2.5 rounded-full ${achieved ? 'bg-success' : 'bg-brand'}`}
              style={{ width: `${Math.round(ratio * 100)}%` }}
            />
          </AppView>
          <AppView row className="items-center justify-between gap-2">
            <AppText className="text-label-xs font-semibold tabular-nums text-foreground-secondary">
              {hasMultipleTiers && !achieved
                ? `Next milestone: ${formatProgress(incentive.progress)}`
                : formatProgress(incentive.progress)}
            </AppText>
            <AppText className="text-label-xs font-bold tabular-nums text-muted">
              {Math.round(ratio * 100)}%
            </AppText>
          </AppView>
        </AppView>
      ) : null}

      {tiers.length > 0 ? (
        <AppView className="gap-2 border-t border-divider pt-3">
          <AppText className="text-label-xs font-semibold text-muted">
            {hasMultipleTiers ? 'Milestone tiers' : 'Target milestone'}
          </AppText>
          <AppView row className="flex-wrap gap-2">
            {tiers.map((tier, index) => (
              <TierChip
                key={`${tier.target}-${tier.rewardAmount}-${index}`}
                tier={tier}
                unit={unit}
                isNext={index === nextTierIdx}
              />
            ))}
          </AppView>
        </AppView>
      ) : null}

      {incentive.conditions.length > 0 ? (
        <AppView className="gap-1 border-t border-divider pt-3">
          {incentive.conditions.map((condition) => (
            <AppText key={condition} className="text-label-xs text-muted">
              • {condition}
            </AppText>
          ))}
        </AppView>
      ) : null}
    </AppView>
  );
}

function ClaimCard({ claim }: { claim: IncentiveClaim }) {
  const badge = CLAIM_BADGE[claim.status] ?? {
    label: claim.status.replace(/_/g, ' '),
    tone: 'neutral' as StatusTagTone,
  };
  const isCapOrWarning = claim.status === 'CAPPED' || claim.note === 'CAP_REACHED';

  return (
    <AppView className="gap-2.5 rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle">
      <AppView row className="items-start justify-between gap-3">
        <AppView className="min-w-0 flex-1">
          <AppText className="text-label-sm font-bold text-foreground">{claim.title}</AppText>
          <AppText className="mt-0.5 text-label-xs text-muted">
            {formatShortDate(claim.createdAt)}
            {claim.tierTarget != null ? ` · Tier target ${claim.tierTarget}` : ''}
          </AppText>
        </AppView>
        <AppView className="items-end gap-1.5">
          <AppText className="text-label-md font-black tabular-nums text-foreground">
            {formatRupees(claim.amount)}
          </AppText>
          <StatusTag label={badge.label} tone={badge.tone} />
        </AppView>
      </AppView>

      {claim.note ? (
        <AppView
          row
          className={`items-start gap-2 rounded-xl px-3 py-2 ${isCapOrWarning ? 'bg-warning-soft' : 'bg-surface-muted'}`}
        >
          <Icon name="info.circle" size={14} tone={isCapOrWarning ? 'warning' : 'icon'} />
          <AppText
            className={`flex-1 text-label-xs ${isCapOrWarning ? 'font-medium text-warning' : 'text-muted'}`}
          >
            {formatClaimNote(claim.note)}
          </AppText>
        </AppView>
      ) : null}
    </AppView>
  );
}

export function IncentivesScreen() {
  const [type, setType] = useState<IncentiveType>('DAILY');
  const query = useIncentives(type);
  const earnings = useEarnings('month');

  const { refreshing, refresh } = usePullToRefresh();
  const onRefresh = () =>
    void refresh(() =>
      Promise.all([
        query.refetch({ throwOnError: true }),
        earnings.refetch({ throwOnError: true }),
      ]),
    );
  const data = query.data;

  return (
    <SetupScreenLayout title="Incentives" subtitle="Daily, weekly and bonus rewards">
      <AppScrollView
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerClassName="gap-4 px-5 pb-16 pt-4"
        showsVerticalScrollIndicator={false}
      >
        <AppView className="rounded-3xl bg-promo p-5 shadow-hero-card">
          <AppText className="text-label-sm font-semibold text-brand-foreground/70">
            Incentives earned this month
          </AppText>
          <AppText className="mt-1 text-heading-lg font-black tabular-nums text-brand-foreground">
            {earnings.data ? formatRupees(earnings.data.incentives) : '—'}
          </AppText>
        </AppView>

        <SegmentedControl options={TABS} value={type} onChange={setType} />

        {query.isLoading ? <SkeletonCardList count={2} withBody /> : null}
        {query.isError ? (
          <EmptyState
            icon="exclamationmark.circle.fill"
            title="Could not load incentives"
            description="Check your connection and try again."
            actionLabel="Try again"
            onAction={() => void query.refetch()}
          />
        ) : null}
        {data && !data.available ? (
          <EmptyState
            icon="gift.fill"
            title="Incentives are not available for now"
            description="Check again after some time. New offers will show up here."
          />
        ) : null}
        {data?.available && data.programmes.length === 0 ? (
          <EmptyState
            icon="gift.fill"
            title={`No ${type.toLowerCase()} incentives right now`}
            description="When an offer is running for your city and vehicle, you will see your progress here."
          />
        ) : null}
        {data?.programmes.map((incentive) => (
          <IncentiveCard key={incentive.id} incentive={incentive} />
        ))}

        {data?.available && data.claims.length > 0 ? (
          <AppView className="mt-1">
            <SectionLabel>Incentive payouts</SectionLabel>
            <AppView className="gap-2.5">
              {data.claims.map((claim) => (
                <ClaimCard key={claim.id} claim={claim} />
              ))}
            </AppView>
          </AppView>
        ) : null}
      </AppScrollView>
    </SetupScreenLayout>
  );
}
