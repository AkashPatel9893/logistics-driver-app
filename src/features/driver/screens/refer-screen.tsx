import { Share } from 'react-native';

import {
  AppRefreshControl,
  AppScrollView,
  AppText,
  AppView,
  Button,
  EmptyState,
  Icon,
  SectionLabel,
  SkeletonCardList,
  StatusTag,
  type StatusTagTone,
} from '@/components/ui';
import { useReferral } from '@/hooks/use-growth';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { formatRupees, formatShortDate } from '@/lib/format';
import { useTranslation } from '@/lib/i18n';

import { SetupScreenLayout } from '../components/setup-screen-layout';

const STATUS_BADGE: Record<string, { label: string; tone: StatusTagTone }> = {
  SIGNED_UP: { label: 'Signed up', tone: 'warning' },
  ONBOARDED: { label: 'Verified', tone: 'brand' },
  REWARDED: { label: 'Reward paid', tone: 'success' },
  EXPIRED: { label: 'Expired', tone: 'neutral' },
};

export function ReferScreen() {
  const { t } = useTranslation();
  const query = useReferral();

  const { refreshing, refresh } = usePullToRefresh();
  const onRefresh = () => void refresh(() => Promise.all([query.refetch({ throwOnError: true })]));
  const data = query.data;
  const info = data?.available ? data.data : null;

  const share = () => {
    if (!info) return;
    const baseMessage =
      info.shareMessage.trim() || `Join me as a Ryno delivery partner. Use my code ${info.code}.`;
    const message =
      info.shareLink && !baseMessage.includes(info.shareLink)
        ? `${baseMessage}\n${info.shareLink}`
        : baseMessage;
    void Share.share(info.shareLink ? { message, url: info.shareLink } : { message });
  };

  return (
    <SetupScreenLayout title="Refer friends" subtitle="Earn when they start driving">
      <AppScrollView
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerClassName="gap-5 px-5 pb-16 pt-4"
        showsVerticalScrollIndicator={false}
      >
        {query.isLoading ? <SkeletonCardList count={2} withBody /> : null}

        {query.isError ? (
          <EmptyState
            icon="exclamationmark.circle.fill"
            title="Could not load referral details"
            description="Check your connection and try again."
            actionLabel={t('common.retry')}
            onAction={() => void query.refetch()}
          />
        ) : null}

        {data && !data.available ? (
          <AppView className="items-center rounded-3xl border border-divider bg-surface p-8 shadow-card-subtle">
            <AppView center className="size-16 rounded-2xl bg-brand-soft">
              <Icon name="person.badge.plus" size={30} tone="brand" />
            </AppView>
            <StatusTag label={t('common.comingSoon')} tone="brand" className="mt-4 self-center" />
            <AppText className="mt-3 text-center text-heading-xs font-extrabold text-foreground">
              {t('refer.comingSoonTitle')}
            </AppText>
            <AppText className="mt-1.5 text-center text-paragraph-sm text-muted">
              {t('refer.comingSoonBody')}
            </AppText>
          </AppView>
        ) : null}

        {info ? (
          <>
            <AppView className="rounded-3xl bg-promo p-5 shadow-hero-card">
              <AppText className="text-label-sm font-semibold text-brand-foreground/70">
                Your referral earnings
              </AppText>
              <AppText className="mt-1 text-heading-lg font-black tabular-nums text-brand-foreground">
                {formatRupees(info.totalEarned)}
              </AppText>
              {info.friendBonus || info.triggerTrips || info.deadlineDays ? (
                <AppView className="mt-3 gap-1 border-t border-brand-foreground/20 pt-3">
                  {info.friendBonus && info.friendBonus > 0 ? (
                    <AppText className="text-label-xs font-semibold text-brand-foreground/90">
                      {`Your friend also gets ${formatRupees(info.friendBonus)}`}
                    </AppText>
                  ) : null}
                  {info.triggerTrips || info.deadlineDays ? (
                    <AppText className="text-paragraph-xs text-brand-foreground/80">
                      {[
                        info.triggerTrips
                          ? `Reward unlocks after ${info.triggerTrips} completed ${info.triggerTrips === 1 ? 'trip' : 'trips'}`
                          : null,
                        info.deadlineDays ? `within ${info.deadlineDays} days` : null,
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    </AppText>
                  ) : null}
                </AppView>
              ) : null}
            </AppView>

            {info.rewards.length > 0 ? (
              <AppView>
                <SectionLabel>What you earn</SectionLabel>
                <AppView className="gap-2.5">
                  {info.rewards.map((reward) => (
                    <AppView
                      key={reward.label}
                      row
                      className="items-center justify-between rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle"
                    >
                      <AppText className="text-label-sm font-bold text-foreground">
                        {reward.label}
                      </AppText>
                      <AppText className="text-label-md font-black tabular-nums text-brand">
                        {formatRupees(reward.amount)}
                      </AppText>
                    </AppView>
                  ))}
                </AppView>
              </AppView>
            ) : null}

            {info.referrals.length > 0 ? (
              <AppView>
                <SectionLabel>Your referrals</SectionLabel>
                <AppView className="gap-2.5">
                  {info.referrals.map((r, index) => {
                    const badge = STATUS_BADGE[r.status] ?? {
                      label: r.status.replace(/_/g, ' '),
                      tone: 'neutral' as StatusTagTone,
                    };
                    return (
                      <AppView
                        key={`${r.name}-${index}`}
                        row
                        className="items-center justify-between gap-3 rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle"
                      >
                        <AppView className="min-w-0 flex-1">
                          <AppText className="text-label-sm font-bold text-foreground">
                            {r.name}
                          </AppText>
                          <AppView row className="mt-1 items-center gap-2">
                            <AppText className="text-label-xs text-muted">
                              {formatShortDate(r.createdAt)}
                            </AppText>
                            <StatusTag label={badge.label} tone={badge.tone} />
                          </AppView>
                        </AppView>
                        <AppText className="text-label-md font-black tabular-nums text-foreground">
                          {formatRupees(r.rewardAmount)}
                        </AppText>
                      </AppView>
                    );
                  })}
                </AppView>
              </AppView>
            ) : null}

            <AppView className="gap-3 rounded-3xl border border-divider bg-surface p-5 shadow-card-subtle">
              <AppText className="text-label-xs font-bold uppercase tracking-wider text-muted">
                Your referral code
              </AppText>
              <AppText
                selectable
                className="text-heading-sm font-black tracking-widest text-foreground"
              >
                {info.code}
              </AppText>
              {info.shareLink ? (
                <AppText selectable numberOfLines={2} className="text-label-xs text-muted">
                  {info.shareLink}
                </AppText>
              ) : null}
              <Button
                label="Refer friends"
                variant="primary"
                leftIcon={<Icon name="square.and.arrow.up" size={16} tone="brand-foreground" />}
                onPress={share}
              />
            </AppView>
          </>
        ) : null}
      </AppScrollView>
    </SetupScreenLayout>
  );
}
