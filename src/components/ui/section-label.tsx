import { cn } from '@/lib/cn';

import { AppText, type AppTextProps } from './app-text';

/** Small warm-muted heading above a group of rows or cards (matches Customer App). */
export function SectionLabel({ className, ...props }: Omit<AppTextProps, 'variant'>) {
  return (
    <AppText
      accessibilityRole="header"
      className={cn('mb-3 text-label-sm font-semibold text-muted', className)}
      {...props}
    />
  );
}
