import { useEffect } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimatedView, AppPressable, AppText, AppView, Icon, type IconName } from '@/components/ui';
import { cn } from '@/lib/cn';
import { haptics } from '@/lib/haptics';
import { useTranslation, type TranslationKey } from '@/lib/i18n';
import {
  DURATION,
  ENTER_EASE_OUT,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from '@/theme/motion';

export type TabName = 'home' | 'orders' | 'account';

interface TabConfig {
  name: TabName;
  labelKey: TranslationKey;
  icon: IconName;
  activeIcon: IconName;
}

const TABS: readonly TabConfig[] = [
  {
    name: 'home',
    labelKey: 'tabs.home',
    icon: 'house',
    activeIcon: 'house.fill',
  },
  {
    name: 'orders',
    labelKey: 'tabs.orders',
    icon: 'box.truck',
    activeIcon: 'box.truck.fill',
  },
  {
    name: 'account',
    labelKey: 'tabs.account',
    icon: 'person',
    activeIcon: 'person.fill',
  },
];

/** Bar height above the device home-indicator / 3-button nav inset (matches Customer App). */
const BAR_HEIGHT = 60;
const DOCK_GAP = 8;

function useBarBottomInset() {
  const insets = useSafeAreaInsets();
  return insets.bottom;
}

/** Total height reserved at the bottom of tab screens so content never slides under the bar. */
export function useFloatingTabBarInset() {
  return useBarBottomInset() + BAR_HEIGHT + DOCK_GAP;
}

/** Reserves the exact space the docked bar covers, so tab screens never clip behind it. */
export function FloatingTabBarSpacer() {
  const bottom = useBarBottomInset();
  return <AppView style={{ height: bottom + BAR_HEIGHT }} />;
}

interface TabButtonProps {
  tab: TabConfig;
  label: string;
  isActive: boolean;
  onPress: () => void;
}

function TabButton({ tab, label, isActive, onPress }: TabButtonProps) {
  const reducedMotion = useReducedMotion();
  const iconScale = useSharedValue(1);

  useEffect(() => {
    if (!isActive || reducedMotion) return;
    iconScale.set(1.14);
    iconScale.set(withTiming(1, { duration: DURATION.enter, easing: ENTER_EASE_OUT }));
  }, [isActive, reducedMotion, iconScale]);

  const iconStyle = useAnimatedStyle(() => ({
    transform: [{ scale: iconScale.get() }],
  }));

  return (
    <AppPressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: isActive }}
      pressScale={0.92}
      className="h-full flex-1 items-center justify-center"
    >
      <AnimatedView
        style={iconStyle}
        className={cn(
          'items-center justify-center rounded-full px-4 py-1',
          isActive && 'bg-brand-soft',
        )}
      >
        <Icon
          name={isActive ? tab.activeIcon : tab.icon}
          size={21}
          tone={isActive ? 'brand' : 'muted'}
        />
      </AnimatedView>
      <AppText
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.85}
        maxFontSizeMultiplier={1.1}
        className={cn(
          'mt-0.5 text-label-xs',
          isActive ? 'font-bold text-brand' : 'font-medium text-muted',
        )}
      >
        {label}
      </AppText>
    </AppPressable>
  );
}

export interface FloatingTabBarProps {
  activeTab: TabName;
  onTabChange: (tab: TabName) => void;
}

/**
 * Full-width docked bottom tab bar matching the Customer App: crisp white `bg-surface` with a
 * subtle top divider, orange active icon pill (`bg-brand-soft`), uniform `muted` inactive tone,
 * and automatic Android 3-button / iOS home-indicator inset padding.
 */
export function FloatingTabBar({ activeTab, onTabChange }: FloatingTabBarProps) {
  const bottomInset = useBarBottomInset();
  const { t } = useTranslation();

  return (
    <AppView
      accessibilityRole="tablist"
      className="absolute inset-x-0 bottom-0 z-30 border-t border-divider bg-surface"
      style={{ paddingBottom: bottomInset }}
    >
      <AppView row className="items-stretch" style={{ minHeight: BAR_HEIGHT }}>
        {TABS.map((tab) => (
          <TabButton
            key={tab.name}
            tab={tab}
            label={t(tab.labelKey)}
            isActive={activeTab === tab.name}
            onPress={() => {
              if (activeTab !== tab.name) haptics.selection();
              onTabChange(tab.name);
            }}
          />
        ))}
      </AppView>
    </AppView>
  );
}
