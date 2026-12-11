import { Platform, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppPressable, AppText, AppView, Icon, type IconName } from '@/components/ui';
import type { ThemeColor } from '@/hooks/use-theme-color';
import { cn } from '@/lib/cn';
import { haptics } from '@/lib/haptics';
import { useTranslation, type TranslationKey } from '@/lib/i18n';

export type TabName = 'home' | 'orders' | 'account';

interface TabConfig {
  name: TabName;
  labelKey: TranslationKey;
  icon: IconName;
  activeIcon: IconName;
  inactiveIconTone: ThemeColor;
  inactiveLabelClassName: string;
}

const TABS: readonly TabConfig[] = [
  {
    name: 'home',
    labelKey: 'tabs.home',
    icon: 'house',
    activeIcon: 'house.fill',
    inactiveIconTone: 'icon-strong',
    inactiveLabelClassName: 'font-semibold text-foreground-secondary',
  },
  {
    name: 'orders',
    labelKey: 'tabs.orders',
    icon: 'box.truck',
    activeIcon: 'box.truck.fill',
    inactiveIconTone: 'foreground-emphasis',
    inactiveLabelClassName: 'font-medium text-foreground-emphasis',
  },
  {
    name: 'account',
    labelKey: 'tabs.account',
    icon: 'person.fill',
    activeIcon: 'person.fill',
    inactiveIconTone: 'foreground-emphasis',
    inactiveLabelClassName: 'font-medium text-foreground-emphasis',
  },
];

const DOCK_HEIGHT = 68;
const DOCK_GAP = 8;

function useDockBottom() {
  const insets = useSafeAreaInsets();
  if (Platform.OS === 'android') {
    // Keep clear spacing above Android 3-button and gesture system navigation bars.
    return Math.max(insets.bottom, 16) + 12;
  }
  return Math.max(insets.bottom, 12) + 6;
}

/** Reserves exactly the space the floating bar covers, so tab content never slips under it. */
export function FloatingTabBarSpacer() {
  const bottom = useDockBottom();
  return <AppView style={{ height: bottom + DOCK_HEIGHT + DOCK_GAP }} />;
}

interface TabButtonProps {
  tab: TabConfig;
  label: string;
  isActive: boolean;
  onPress: () => void;
}

function TabButton({ tab, label, isActive, onPress }: TabButtonProps) {
  return (
    <AppPressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityLabel={label}
      accessibilityState={{ selected: isActive }}
      pressScale={0.94}
      className={cn(
        'h-12 flex-1 items-center justify-center rounded-full',
        isActive && 'bg-brand/10 dark:bg-brand/20',
      )}
    >
      <Icon
        name={isActive ? tab.activeIcon : tab.icon}
        size={20}
        tone={isActive ? 'brand' : tab.inactiveIconTone}
      />
      <AppText
        numberOfLines={1}
        maxFontSizeMultiplier={1.1}
        className={cn(
          'mt-0.5 text-[11px]',
          isActive ? 'font-semibold text-brand' : tab.inactiveLabelClassName,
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

export function FloatingTabBar({ activeTab, onTabChange }: FloatingTabBarProps) {
  const { t } = useTranslation();
  const bottom = useDockBottom();

  return (
    <AppView
      pointerEvents="box-none"
      accessibilityRole="tablist"
      className="absolute left-6 right-6 z-30"
      style={{ bottom }}
    >
      <AppView
        row
        className="h-[68px] w-full justify-around rounded-full border border-divider bg-surface px-3"
        style={styles.dockShadow}
      >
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

// Native shadow values kept exactly as designed.
const styles = StyleSheet.create({
  dockShadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 14,
    elevation: 8,
  },
});
