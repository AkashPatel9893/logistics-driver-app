import { useQueryClient } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';

import type { DriverJob } from '@/lib/api/models';
import { subscribeOrderChat } from '@/lib/api/order-chat';
import { queryKeys } from '@/lib/queries/keys';

/**
 * Keeps the trip screen's unread chat badge live. Without it the badge waited for the 30 s
 * active-job refresh; this listens on the order chat socket while the screen is in front.
 */
export function useLiveChatUnread(orderId: string | null) {
  const queryClient = useQueryClient();
  const isFocused = useIsFocused();

  useEffect(() => {
    if (!orderId || !isFocused) return;
    const setUnread = (next: (current: number) => number) =>
      queryClient.setQueryData<DriverJob | null>(queryKeys.activeJob, (active) =>
        active && active.id === orderId
          ? { ...active, unreadMessages: next(active.unreadMessages ?? 0) }
          : active,
      );
    return subscribeOrderChat(orderId, {
      onSnapshot: (page) => setUnread(() => page.unreadCount),
      onMessage: (message) => {
        if (message.sender === 'customer') setUnread((count) => count + 1);
      },
      onRead: ({ readerRole }) => {
        if (readerRole.toUpperCase() === 'DRIVER') setUnread(() => 0);
      },
    });
  }, [orderId, isFocused, queryClient]);
}
