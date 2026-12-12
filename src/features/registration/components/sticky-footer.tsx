import type { ReactNode } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppView, Button } from '@/components/ui';

export function StickyFooter({
  label,
  onPress,
  disabled,
  loading,
  children,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <AppView
      style={{ paddingBottom: Math.max(insets.bottom, 12) + 4 }}
      className="gap-2 border-t border-border/80 bg-background px-5 pt-3"
    >
      {children}
      <Button
        variant="brand"
        label={label}
        onPress={onPress}
        disabled={disabled}
        loading={loading}
        size="lg"
        textClassName="font-extrabold text-label-md"
      />
    </AppView>
  );
}
