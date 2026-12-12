import { FlashList, type FlashListProps, type FlashListRef } from '@shopify/flash-list';
import type { ReactNode, Ref } from 'react';
import { withUniwind, type ApplyUniwind } from 'uniwind';

import { cn } from '@/lib/cn';

import { AppSpinner } from './app-spinner';
import { AppText } from './app-text';
import { AppView } from './app-view';

const StyledFlashList = withUniwind(FlashList) as <T>(
  props: ApplyUniwind<FlashListProps<T>> & { ref?: Ref<FlashListRef<T>> },
) => ReactNode;

function EmptyList({ isLoading, message }: { isLoading: boolean; message: string }) {
  return (
    <AppView center className="min-h-[220px] flex-1 py-10">
      {isLoading ? (
        <AppSpinner size="large" />
      ) : (
        <AppView center className="gap-2">
          <AppText className="text-heading-lg">📦</AppText>
          <AppText className="text-center text-label-sm font-medium text-muted">{message}</AppText>
        </AppView>
      )}
    </AppView>
  );
}

export interface AppFlatListProps<T> extends FlashListProps<T> {
  ref?: Ref<FlashListRef<T>>;
  className?: string;
  /** Padding only: FlashList ignores `gap` here. Space rows with `ItemSeparatorComponent`. */
  contentContainerClassName?: string;
  emptyMessage?: string;
  isLoading?: boolean;
}

/** FlashList v2 (recycled rows) with Uniwind classes and a default empty state. */
export function AppFlatList<T>({
  className,
  emptyMessage = 'No items found',
  isLoading = false,
  ListEmptyComponent,
  keyboardShouldPersistTaps = 'handled',
  showsVerticalScrollIndicator = false,
  ...props
}: AppFlatListProps<T>) {
  return (
    <StyledFlashList<T>
      className={cn('flex-1', className)}
      keyboardShouldPersistTaps={keyboardShouldPersistTaps}
      showsVerticalScrollIndicator={showsVerticalScrollIndicator}
      ListEmptyComponent={
        ListEmptyComponent ?? <EmptyList isLoading={isLoading} message={emptyMessage} />
      }
      {...props}
    />
  );
}
