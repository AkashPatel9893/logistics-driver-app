import { useCanGoBack, useRouter } from 'expo-router';
import type { ReactNode } from 'react';

import { AppView, FocusAwareStatusBar, ScreenHeader } from '@/components/ui';
import { goBack } from '@/lib/go-back';

export interface SetupScreenLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  /** Shown at the right of the header, e.g. a Help button. */
  right?: ReactNode;
}

/** Header + body shell shared by all Driver & Fleet form/detail screens (delegates to ScreenHeader). */
export function SetupScreenLayout({ title, subtitle, children, right }: SetupScreenLayoutProps) {
  const router = useRouter();
  // No back button when this is the first screen (e.g. Documents for a driver awaiting approval).
  const canGoBack = useCanGoBack();

  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />
      <ScreenHeader
        title={title}
        subtitle={subtitle}
        variant="surface"
        onBack={canGoBack ? () => goBack(router) : undefined}
        right={right}
      />
      {children}
    </AppView>
  );
}
