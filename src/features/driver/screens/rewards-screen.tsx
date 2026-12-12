import { Linking } from 'react-native';

import {
  ActionPill,
  AppRefreshControl,
  AppScrollView,
  AppText,
  AppView,
  EmptyState,
  Icon,
  SectionLabel,
  SkeletonCardList,
  StatusTag,
  type IconName,
} from '@/components/ui';
import { useRewards } from '@/hooks/use-growth';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { useTranslation } from '@/lib/i18n';

import { SetupScreenLayout } from '../components/setup-screen-layout';

const UPCOMING_PERK_ITEMS: readonly { icon: IconName; title: string; detail: string }[] = [
  {
    icon: 'checkmark.shield.fill',
    title: 'Accidental & health cover',
    detail: 'Partner protection plans for active delivery drivers.',
  },
  {
    icon: 'bolt.fill',
    title: 'Fuel & EV charging cashback',
    detail: 'Savings at partner stations and charging hubs across your city.',
  },
  {
    icon: 'car.fill',
    title: 'Vehicle servicing discounts',
    detail: 'Preferential rates on tyres, oil changes and routine maintenance.',
  },
];

function UpcomingPartnerPerksCard() {
  const { t } = useTranslation();

  return (
    <AppView className="gap-4 rounded-3xl border border-divider bg-surface p-5 shadow-card-subtle">
      <AppView row className="items-start gap-3">
        <AppView center className="size-12 rounded-2xl bg-brand-soft">
          <Icon name="checkmark.shield.fill" size={24} tone="brand" />
        </AppView>
        <AppView className="min-w-0 flex-1 gap-1.5">
          <StatusTag label={t('common.soon')} tone="brand" />
          <AppText className="text-heading-xs font-extrabold text-foreground">
            Partner Insurance &amp; Fuel Perks
          </AppText>
          <AppText className="text-paragraph-sm text-muted">
            Exclusive protection and daily savings for active RYNO partners are launching soon in
            your city.
          </AppText>
        </AppView>
      </AppView>

      <AppView className="gap-2.5 border-t border-divider pt-3.5">
        {UPCOMING_PERK_ITEMS.map((item) => (
          <AppView key={item.title} row className="items-start gap-3">
            <AppView center className="mt-0.5 size-8 rounded-xl bg-surface-muted">
              <Icon name={item.icon} size={15} tone="brand" />
            </AppView>
            <AppView className="min-w-0 flex-1">
              <AppText className="text-label-sm font-bold text-foreground">{item.title}</AppText>
              <AppText className="mt-0.5 text-label-xs text-muted">{item.detail}</AppText>
            </AppView>
          </AppView>
        ))}
      </AppView>
    </AppView>
  );
}

export function RewardsScreen() {
  const { t } = useTranslation();
  const query = useRewards();

  const { refreshing, refresh } = usePullToRefresh();
  const onRefresh = () => void refresh(() => Promise.all([query.refetch({ throwOnError: true })]));
  const data = query.data;
  const liveRewards = data?.available ? data.data : [];

  return (
    <SetupScreenLayout title="Rewards" subtitle="Insurance and discounts for partners">
      <AppScrollView
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        contentContainerClassName="gap-5 px-5 pb-16 pt-4"
        showsVerticalScrollIndicator={false}
      >
        {query.isLoading ? <SkeletonCardList count={2} withBody /> : null}

        {query.isError ? (
          <EmptyState
            icon="exclamationmark.circle.fill"
            title="Could not load rewards"
            description="Check your connection and try again."
            actionLabel={t('common.retry')}
            onAction={() => void query.refetch()}
          />
        ) : null}

        {liveRewards.length > 0 ? (
          <AppView>
            <SectionLabel>Available for you</SectionLabel>
            <AppView className="gap-3">
              {liveRewards.map((reward) => (
                <AppView
                  key={reward.id}
                  className="gap-2 rounded-3xl border border-divider bg-surface p-4 shadow-card-subtle"
                >
                  <AppView row className="items-start gap-3">
                    <AppView center className="size-10 rounded-xl bg-brand-soft">
                      <Icon name="gift.fill" size={18} tone="brand" />
                    </AppView>
                    <AppView className="min-w-0 flex-1">
                      <AppText className="text-label-lg font-extrabold text-foreground">
                        {reward.title}
                      </AppText>
                      {reward.subtitle ? (
                        <AppText className="mt-0.5 text-label-sm font-semibold text-foreground-secondary">
                          {reward.subtitle}
                        </AppText>
                      ) : null}
                    </AppView>
                  </AppView>
                  {reward.description ? (
                    <AppText className="text-paragraph-sm text-muted">{reward.description}</AppText>
                  ) : null}
                  {reward.linkUrl ? (
                    <AppView className="mt-1 self-start">
                      <ActionPill
                        label="Know more"
                        variant="brand"
                        size="sm"
                        rightIcon="arrow.up.right"
                        accessibilityRole="link"
                        onPress={() => {
                          if (reward.linkUrl) void Linking.openURL(reward.linkUrl);
                        }}
                      />
                    </AppView>
                  ) : null}
                </AppView>
              ))}
            </AppView>
          </AppView>
        ) : null}

        {!query.isLoading ? (
          <AppView>
            <SectionLabel>
              {liveRewards.length > 0 ? 'Upcoming partner perks' : 'Partner perks'}
            </SectionLabel>
            <UpcomingPartnerPerksCard />
          </AppView>
        ) : null}

        {data && liveRewards.length === 0 ? (
          <AppText className="px-1 text-center text-label-xs text-muted">
            Active partner offers for your city and vehicle will automatically appear above when
            live.
          </AppText>
        ) : null}
      </AppScrollView>
    </SetupScreenLayout>
  );
}
