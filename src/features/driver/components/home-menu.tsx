import { useRouter, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, StyleSheet, useWindowDimensions } from 'react-native';
import { interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import {
  AnimatedView,
  AppPressable,
  AppScrollView,
  AppText,
  AppView,
  Avatar,
  Icon,
} from '@/components/ui';
import { showsDriverId } from '@/features/fleet/mode-switch';
import { useFleetStore } from '@/features/fleet/use-fleet-store';
import { useDriverProfile } from '@/hooks/use-driver';
import { useRewards } from '@/hooks/use-growth';
import { useTranslation } from '@/lib/i18n';
import { DURATION, ENTER_EASE_OUT, SHEET_EASE } from '@/lib/motion';

type MenuIcon = Parameters<typeof Icon>[0]['name'];

interface MenuItem {
  id: string;
  icon: MenuIcon;
  label: string;
  sublabel: string;
  route: Href;
  /** Only for someone driving: left out of a fleet owner's menu. */
  driverOnly?: boolean;
  badge?: string;
}

/** The panel takes this share of the screen, up to a fixed width on large phones and tablets. */
const PANEL_SHARE = 0.82;
const PANEL_MAX_WIDTH = 340;

export interface HomeMenuProps {
  visible: boolean;
  onClose: () => void;
}

/** Side menu opened from Home: profile on top, then the main places a driver goes to. */
export function HomeMenu({ visible, onClose }: HomeMenuProps) {
  const router = useRouter();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { data: profile } = useDriverProfile();
  const isOwner = useFleetStore((s) => s.dashboardRole) === 'owner';
  // Rewards show only when perks exist. Driver referrals are NOT polled on launch (501 by default):
  // the row stays visible with a clean "Soon" badge and only checks availability if opened.
  const { data: rewards } = useRewards({ enabled: !isOwner });
  const hasRewards = rewards?.available === true && rewards.data.length > 0;
  const { width } = useWindowDimensions();
  const panelWidth = Math.min(width * PANEL_SHARE, PANEL_MAX_WIDTH);
  // 0 closed, 1 open. One value drives the panel and the dimming, so they always move together.
  const progress = useSharedValue(0);
  // The modal outlives `visible` until the panel has slid out; hiding it at once would cut that off.
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);

  const open = () => {
    progress.set(withTiming(1, { duration: DURATION.sheet, easing: SHEET_EASE }));
  };

  useEffect(() => {
    if (visible || !mounted) return;
    progress.set(
      withTiming(0, { duration: DURATION.small, easing: ENTER_EASE_OUT }, (finished) => {
        'worklet';
        if (finished) scheduleOnRN(setMounted, false);
      }),
    );
  }, [visible, mounted, progress]);

  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(progress.get(), [0, 1], [-panelWidth, 0]) }],
  }));
  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.get() }));

  const go = (route: Href) => {
    onClose();
    router.push(route);
  };

  const items: MenuItem[] = [
    {
      id: 'earnings',
      icon: 'wallet.pass.fill',
      label: isOwner ? 'Fleet earnings' : t('tabs.earnings'),
      sublabel: isOwner ? 'Fleet revenue and payouts' : 'Trips, incentives and history',
      route: isOwner ? '/wallet' : '/earnings',
    },
    {
      id: 'rate-card',
      icon: 'list.bullet.rectangle',
      label: t('account.rateCard'),
      sublabel: 'Base fare, per-km and waiting rates',
      route: '/rate-card' as Href,
    },
    {
      id: 'incentives',
      icon: 'gift.fill',
      label: 'Incentives',
      driverOnly: true,
      sublabel: 'Daily, weekly and bonus rewards',
      route: '/incentives',
    },
    {
      id: 'rewards',
      icon: 'tag.fill',
      label: 'Rewards',
      driverOnly: true,
      sublabel: 'Insurance and discounts',
      route: '/rewards',
    },
    {
      id: 'trips',
      icon: 'box.truck',
      label: 'My trips',
      driverOnly: true,
      sublabel: 'Your trips by day, week or month',
      route: '/(tabs)/orders',
    },
    {
      id: 'wallet',
      icon: 'banknote',
      label: t('wallet.title'),
      sublabel: isOwner ? 'Fleet wallet balance and transfers' : 'Balance and transactions',
      route: '/wallet',
    },
    {
      id: 'id-card',
      icon: 'person.text.rectangle',
      label: t('account.idCard'),
      sublabel: 'Your partner identity',
      route: '/driver-id-card',
    },
    {
      id: 'support',
      icon: 'questionmark.circle',
      label: t('account.support'),
      sublabel: 'Get support, SOS and safety',
      route: '/support',
    },
    {
      id: 'refer',
      icon: 'person.badge.plus',
      label: 'Refer friends',
      driverOnly: true,
      sublabel: 'Partner referral bonuses',
      route: '/refer',
      badge: t('common.soon'),
    },
  ];

  const visibleItems = items.filter((item) => {
    if (item.id === 'id-card') return showsDriverId(profile, isOwner);
    if (item.id === 'rewards' && !hasRewards) return false;
    return !(isOwner && item.driverOnly);
  });

  return (
    <Modal
      visible={mounted}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="none"
      // Starts once the modal window is up, so no frames of the slide are lost.
      onShow={open}
      onRequestClose={onClose}
    >
      <AppView className="flex-1">
        {/* Dims the whole screen, behind the panel. */}
        <AnimatedView style={[StyleSheet.absoluteFill, backdropStyle]} className="bg-black/40">
          <AppPressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close menu"
            className="flex-1"
          />
        </AnimatedView>

        <AnimatedView
          style={[
            {
              width: panelWidth,
              paddingTop: Math.max(insets.top, 12),
              paddingBottom: Math.max(insets.bottom, 12),
            },
            panelStyle,
          ]}
          className="flex-1 bg-background"
        >
          <AppPressable
            onPress={() => go(isOwner ? '/driver-profile' : '/my-profile')}
            accessibilityRole="button"
            accessibilityLabel={t('account.profile')}
            className="flex-row items-center gap-3.5 border-b border-border/70 bg-surface-muted px-5 py-5"
          >
            <Avatar name={profile?.name} size="lg" />
            <AppView className="flex-1">
              <AppText numberOfLines={1} className="text-[17px] font-black text-foreground">
                {profile?.name ?? t('account.profile')}
              </AppText>
              {profile?.rating != null ? (
                <AppView row className="items-center gap-1">
                  <AppText className="text-[13px] font-semibold text-muted">
                    {profile.rating.toFixed(1)}
                  </AppText>
                  <Icon name="star.fill" size={12} color="#f59e0b" />
                </AppView>
              ) : null}
            </AppView>
            <Icon name="chevron.right" size={16} tone="icon-subtle" />
          </AppPressable>

          <AppScrollView showsVerticalScrollIndicator={false} className="flex-1">
            {visibleItems.map((item) => (
              <AppPressable
                key={item.id}
                onPress={() => go(item.route)}
                accessibilityRole="button"
                className="flex-row items-center gap-4 border-b border-border/60 px-5 py-4"
              >
                <AppView className="size-10 items-center justify-center rounded-full bg-surface-muted">
                  <Icon name={item.icon} size={18} tone="icon-strong" />
                </AppView>
                <AppView className="flex-1">
                  <AppView row className="items-center gap-2">
                    <AppText className="text-[16px] font-bold text-foreground">
                      {item.label}
                    </AppText>
                    {item.badge ? (
                      <AppView className="rounded-full bg-brand/15 px-2 py-0.5">
                        <AppText className="text-[10px] font-extrabold uppercase tracking-wide text-brand">
                          {item.badge}
                        </AppText>
                      </AppView>
                    ) : null}
                  </AppView>
                  <AppText className="text-[12px] text-muted">{item.sublabel}</AppText>
                </AppView>
              </AppPressable>
            ))}
          </AppScrollView>

          <AppView className="border-t border-border/60 px-5 pb-2 pt-3">
            <AppText className="text-center text-[11px] font-medium text-muted">
              {t('common.proudlyMadeInIndia')}
            </AppText>
          </AppView>
        </AnimatedView>
      </AppView>
    </Modal>
  );
}
