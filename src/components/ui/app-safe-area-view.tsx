import type { ComponentPropsWithRef } from 'react';
import { SafeAreaView } from 'react-native-safe-area-context';
import { withUniwind } from 'uniwind';

import { cn } from '@/lib/cn';

const StyledSafeAreaView = withUniwind(SafeAreaView);

export interface AppSafeAreaViewProps extends ComponentPropsWithRef<typeof StyledSafeAreaView> {
  className?: string;
}

export function AppSafeAreaView({ className, edges = [], ...props }: AppSafeAreaViewProps) {
  return (
    <StyledSafeAreaView
      edges={edges}
      className={cn('flex-1 bg-surface-muted', className)}
      {...props}
    />
  );
}
