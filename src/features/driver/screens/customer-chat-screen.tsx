import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  ActionPill,
  AppKeyboardAvoidingView,
  AppPressable,
  AppRefreshControl,
  AppScrollView,
  AppSpinner,
  AppText,
  AppTextInput,
  AppView,
  EmptyState,
  FocusAwareStatusBar,
  Icon,
  ScreenHeader,
  StatusTag,
} from '@/components/ui';
import { env } from '@/env';
import { useActiveJob } from '@/hooks/use-jobs';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import { getErrorMessage, toApiError } from '@/lib/api/api-error';
import type { DriverJob } from '@/lib/api/models';
import {
  createOrderClientMessageId,
  fetchOrderMessages,
  markOrderMessagesRead,
  mergeOrderMessages,
  sendOrderMessage,
  subscribeOrderChat,
  type OrderChatMessage,
  type OrderChatPage,
} from '@/lib/api/order-chat';
import { Alert } from '@/lib/app-alert';
import { cn } from '@/lib/cn';
import { formatTime } from '@/lib/format';
import { goBack } from '@/lib/go-back';
import { queryKeys } from '@/lib/queries/keys';
import { useLocationStore } from '@/stores/location-store';

import { currentStop, JOB_STAGE_LABEL } from '../job-stage';

const QUICK_REPLIES = ["I've reached", '5 mins away', 'Stuck in traffic', 'Share my location'];
const ORDER_CHAT_FALLBACK_POLL_MS = 10_000;
const MAX_MESSAGE_LENGTH = 1000;

function orderChatThreadKey(orderId: string) {
  return [...queryKeys.messages(orderId), 'thread'] as const;
}

function latestMessageCursor(messages: OrderChatMessage[]): string | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const cursor = messages[i]?.cursor;
    if (cursor) return cursor;
  }
  return null;
}

function Chat({ job }: { job: DriverJob }) {
  const router = useRouter();
  const isFocused = useIsFocused();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const location = useLocationStore((s) => s.current);

  const [inputText, setInputText] = useState('');
  const [wsLive, setWsLive] = useState(false);
  const [socketClosed, setSocketClosed] = useState(false);
  const [trackedJobId, setTrackedJobId] = useState(job.id);

  if (job.id !== trackedJobId) {
    setTrackedJobId(job.id);
    setWsLive(false);
    setSocketClosed(false);
  }

  // Persisted per unsent draft; rotated ONLY after a send succeeds.
  const draftClientIdRef = useRef<string>(createOrderClientMessageId());
  const quickReplyClientIdRef = useRef<{ text: string; id: string } | null>(null);
  const lastMarkedIdRef = useRef<string | null>(null);
  const lastMessageIdRef = useRef<string | null>(null);

  const threadKey = orderChatThreadKey(job.id);

  const chatQuery = useQuery({
    queryKey: threadKey,
    queryFn: async ({ signal }) => {
      const existing = queryClient.getQueryData<OrderChatPage>(threadKey);
      const after = existing ? latestMessageCursor(existing.messages) : null;
      if (existing && after) {
        const delta = await fetchOrderMessages(job.id, { after }, signal);
        return {
          messages: mergeOrderMessages(existing.messages, delta.messages),
          olderCursor: existing.olderCursor,
          chatOpen: delta.chatOpen,
          unreadCount: delta.unreadCount,
        };
      }
      return fetchOrderMessages(job.id, undefined, signal);
    },
    subscribed: isFocused,
    refetchInterval: (q) => {
      if (wsLive || socketClosed || q.state.data?.chatOpen === false) return false;
      return ORDER_CHAT_FALLBACK_POLL_MS;
    },
  });

  const messages = chatQuery.data?.messages ?? [];
  const olderCursor = chatQuery.data?.olderCursor ?? null;
  const chatOpen = !socketClosed && chatQuery.data?.chatOpen !== false;

  useEffect(() => {
    if (!isFocused || !chatOpen) return;
    const unsubscribe = subscribeOrderChat(job.id, {
      onSnapshot: (page) => {
        queryClient.setQueryData<OrderChatPage>(threadKey, (prev) => {
          const hadEarlier = Boolean(prev && prev.messages.length > page.messages.length);
          return {
            messages:
              hadEarlier && prev ? mergeOrderMessages(prev.messages, page.messages) : page.messages,
            olderCursor: hadEarlier && prev ? prev.olderCursor : page.olderCursor,
            chatOpen: page.chatOpen,
            unreadCount: page.unreadCount,
          };
        });
        if (!page.chatOpen) setSocketClosed(true);
      },
      onMessage: (message) => {
        queryClient.setQueryData<OrderChatPage>(threadKey, (prev) => {
          const nextMessages = mergeOrderMessages(prev?.messages ?? [], [message]);
          return {
            messages: nextMessages,
            olderCursor: prev?.olderCursor ?? null,
            chatOpen: prev?.chatOpen ?? true,
            unreadCount: prev?.unreadCount ?? 0,
          };
        });
      },
      onRead: ({ readerRole }) => {
        if (readerRole.toUpperCase() === 'DRIVER') {
          queryClient.setQueryData<OrderChatPage>(threadKey, (prev) =>
            prev ? { ...prev, unreadCount: 0 } : prev,
          );
        }
      },
      onClosed: () => {
        setSocketClosed(true);
        queryClient.setQueryData<OrderChatPage>(threadKey, (prev) =>
          prev ? { ...prev, chatOpen: false } : prev,
        );
      },
      onLiveChange: setWsLive,
    });
    return () => {
      unsubscribe();
      setWsLive(false);
    };
  }, [job.id, isFocused, chatOpen, queryClient, threadKey]);

  const loadOlder = useMutation({
    mutationFn: (before: string) => fetchOrderMessages(job.id, { before }),
    onSuccess: (older) => {
      queryClient.setQueryData<OrderChatPage>(threadKey, (prev) => {
        if (!prev) return older;
        return {
          ...prev,
          messages: mergeOrderMessages(older.messages, prev.messages),
          olderCursor: older.olderCursor,
        };
      });
    },
    onError: (error) => {
      Alert.alert('Could not load older messages', getErrorMessage(error));
    },
  });

  const markRead = useMutation({
    mutationFn: (messageId: string) => markOrderMessagesRead(job.id, messageId),
    onSuccess: (unread) => {
      queryClient.setQueryData<DriverJob | null>(queryKeys.activeJob, (active) =>
        active && active.id === job.id ? { ...active, unreadMessages: unread } : active,
      );
      queryClient.setQueryData<OrderChatPage>(threadKey, (prev) =>
        prev ? { ...prev, unreadCount: unread } : prev,
      );
    },
  });

  const send = useMutation({
    mutationFn: ({ body, clientMessageId }: { body: string; clientMessageId: string }) =>
      sendOrderMessage(job.id, body, clientMessageId),
    onMutate: ({ body, clientMessageId }) => {
      const optimisticId = `optimistic-${clientMessageId}`;
      const optimistic: OrderChatMessage = {
        id: optimisticId,
        orderId: job.id,
        sender: 'driver',
        text: body,
        createdAt: new Date().toISOString(),
        cursor: null,
        clientMessageId,
      };
      queryClient.setQueryData<OrderChatPage>(threadKey, (prev) => ({
        messages: mergeOrderMessages(prev?.messages ?? [], [optimistic]),
        olderCursor: prev?.olderCursor ?? null,
        chatOpen: prev?.chatOpen ?? true,
        unreadCount: prev?.unreadCount ?? 0,
      }));
      return { optimisticId };
    },
    onSuccess: (message) => {
      queryClient.setQueryData<OrderChatPage>(threadKey, (prev) => ({
        messages: mergeOrderMessages(prev?.messages ?? [], [message]),
        olderCursor: prev?.olderCursor ?? null,
        chatOpen: prev?.chatOpen ?? true,
        unreadCount: prev?.unreadCount ?? 0,
      }));
    },
    onError: (error, _variables, context) => {
      if (context?.optimisticId) {
        queryClient.setQueryData<OrderChatPage>(threadKey, (prev) =>
          prev
            ? {
                ...prev,
                messages: prev.messages.filter((m) => m.id !== context.optimisticId),
              }
            : prev,
        );
      }
      const apiError = toApiError(error);
      if (apiError.code === 'CHAT_CLOSED') {
        setSocketClosed(true);
        queryClient.setQueryData<OrderChatPage>(threadKey, (prev) =>
          prev ? { ...prev, chatOpen: false } : prev,
        );
        Alert.alert('Conversation closed', 'This conversation is closed.');
        return;
      }
      Alert.alert('Message not sent', getErrorMessage(error));
    },
  });

  // Scroll to bottom only when a new latest message appears (never when prepending older pages).
  const latestMessageId = messages.at(-1)?.id ?? null;
  useEffect(() => {
    if (!latestMessageId || latestMessageId === lastMessageIdRef.current) return;
    const isInitial = lastMessageIdRef.current === null;
    lastMessageIdRef.current = latestMessageId;
    requestAnimationFrame(() => {
      scrollRef.current?.scrollToEnd({ animated: !isInitial });
    });
  }, [latestMessageId]);

  // Mark customer messages as read once per new customer message while the conversation is open.
  const latestFromCustomer = messages.reduce<OrderChatMessage | null>(
    (latest, m) =>
      m.sender === 'customer' && (!latest || (m.createdAt ?? '') >= (latest.createdAt ?? ''))
        ? m
        : latest,
    null,
  )?.id;

  useEffect(() => {
    if (!chatOpen || !latestFromCustomer || lastMarkedIdRef.current === latestFromCustomer) return;
    lastMarkedIdRef.current = latestFromCustomer;
    markRead.mutate(latestFromCustomer);
    // Only react to a newly arrived customer message.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [latestFromCustomer, chatOpen]);

  const { refreshing, refresh } = usePullToRefresh();
  const onRefresh = () => void refresh(() => chatQuery.refetch({ throwOnError: true }));

  const sendDraft = () => {
    if (!chatOpen || send.isPending) return;
    const text = inputText.trim();
    if (!text) return;
    const clientMessageId = draftClientIdRef.current;
    send.mutate(
      { body: text, clientMessageId },
      {
        onSuccess: () => {
          draftClientIdRef.current = createOrderClientMessageId();
          setInputText('');
        },
      },
    );
  };

  const sendQuickReply = (reply: string) => {
    if (!chatOpen || send.isPending) return;
    let text = reply.trim();
    if (text === 'Share my location') {
      if (!location) {
        Alert.alert('Location unavailable', 'Turn on location to share where you are.');
        return;
      }
      text = `My location: ${env.GOOGLE_MAPS_WEB_URL}/?q=${location.latitude.toFixed(5)},${location.longitude.toFixed(5)}`;
    }
    if (!text) return;
    const existing = quickReplyClientIdRef.current;
    const clientMessageId =
      existing && existing.text === text ? existing.id : createOrderClientMessageId();
    quickReplyClientIdRef.current = { text, id: clientMessageId };

    send.mutate(
      { body: text, clientMessageId },
      {
        onSuccess: () => {
          quickReplyClientIdRef.current = null;
        },
      },
    );
  };

  const stop = currentStop(job.status);
  const stopLabel = stop === 'pickup' ? job.pickup : job.drop;

  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />

      <ScreenHeader
        title={job.sender.name}
        subtitle={`Sender · ${JOB_STAGE_LABEL[job.status]}`}
        variant="surface"
        onBack={() => goBack(router)}
        right={
          <AppView row className="items-center gap-2">
            {chatOpen && wsLive ? <StatusTag label="Live" tone="success" dot /> : null}
            <ActionPill
              label="Call"
              icon="phone.fill"
              variant="muted"
              size="sm"
              onPress={() => Linking.openURL(`tel:${job.sender.phone}`)}
            />
          </AppView>
        }
      />

      <AppView className="border-b border-divider bg-background px-5 py-3">
        <AppText className="text-label-xs font-semibold text-muted">
          Order #{job.number} · {stop === 'pickup' ? 'Pickup point' : 'Drop point'}
        </AppText>
        <AppText className="mt-0.5 text-label-sm font-bold text-foreground" numberOfLines={1}>
          {[stopLabel.houseNumber, stopLabel.label].filter(Boolean).join(', ')}
        </AppText>
      </AppView>

      <AppKeyboardAvoidingView>
        <AppScrollView
          ref={scrollRef}
          refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          contentContainerClassName="flex-grow justify-end gap-3 px-4 py-4"
          showsVerticalScrollIndicator={false}
        >
          {olderCursor ? (
            <AppView className="items-center pb-2">
              <ActionPill
                label={loadOlder.isPending ? 'Loading older messages…' : 'Load older messages'}
                icon="arrow.clockwise"
                variant="surface"
                size="sm"
                loading={loadOlder.isPending}
                onPress={() => loadOlder.mutate(olderCursor)}
                className="border border-divider bg-surface"
              />
            </AppView>
          ) : null}

          {chatQuery.isLoading ? (
            <AppView className="items-center py-6">
              <AppSpinner />
            </AppView>
          ) : null}
          {chatQuery.isError && messages.length === 0 ? (
            <EmptyState
              icon="wifi.slash"
              title="Could not load messages"
              description="Check your connection and try again."
              actionLabel="Retry"
              onAction={() => void chatQuery.refetch()}
            />
          ) : null}
          {!chatQuery.isLoading && !chatQuery.isError && messages.length === 0 ? (
            <AppText className="text-center text-paragraph-sm text-muted">
              Messages with {job.sender.name.split(' ')[0]} appear here. Numbers stay private.
            </AppText>
          ) : null}

          {messages.map((msg) => {
            if (msg.sender === 'system') {
              return (
                <AppView key={msg.id} className="my-1 items-center">
                  <AppView className="rounded-full bg-surface-muted px-3.5 py-1.5">
                    <AppText className="text-center text-label-xs font-medium text-muted">
                      {msg.text}
                    </AppText>
                  </AppView>
                </AppView>
              );
            }
            const isDriver = msg.sender === 'driver';
            return (
              <AppView
                key={msg.id}
                className={cn(
                  'max-w-[82%] rounded-[20px] p-3.5 shadow-card-subtle',
                  isDriver
                    ? 'self-end rounded-br-sm bg-brand'
                    : 'self-start rounded-bl-sm border border-divider bg-surface',
                )}
              >
                <AppText
                  className={cn(
                    'text-paragraph-sm font-medium',
                    isDriver ? 'text-brand-foreground' : 'text-foreground',
                  )}
                >
                  {msg.text}
                </AppText>
                <AppText
                  className={cn(
                    'mt-1 text-label-xs',
                    isDriver ? 'self-end text-brand-foreground/80' : 'text-muted',
                  )}
                >
                  {msg.createdAt ? formatTime(msg.createdAt) : '—'}
                </AppText>
              </AppView>
            );
          })}
        </AppScrollView>

        {chatOpen ? (
          <>
            <AppView className="border-t border-divider bg-surface px-4 py-2">
              <AppScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerClassName="gap-2"
              >
                {QUICK_REPLIES.map((reply) => (
                  <AppPressable
                    key={reply}
                    onPress={() => sendQuickReply(reply)}
                    disabled={send.isPending}
                    pressScale={0.96}
                    className="rounded-full border border-brand-border bg-brand-soft px-3.5 py-2 active:opacity-80"
                  >
                    <AppText className="text-label-xs font-semibold text-brand-strong">
                      {reply}
                    </AppText>
                  </AppPressable>
                ))}
              </AppScrollView>
            </AppView>

            <AppView
              style={{ paddingBottom: Math.max(insets.bottom, 12) + 4 }}
              className="border-t border-divider bg-surface px-4 pt-3"
            >
              <AppView row className="items-center gap-2.5">
                <AppTextInput
                  value={inputText}
                  onChangeText={setInputText}
                  placeholder={`Message ${job.sender.name.split(' ')[0]}…`}
                  accessibilityLabel="Message"
                  maxLength={MAX_MESSAGE_LENGTH}
                  className="flex-1 rounded-full border border-border bg-surface-muted px-5 py-3 text-paragraph-md text-foreground"
                  onSubmitEditing={sendDraft}
                  returnKeyType="send"
                />
                <AppPressable
                  onPress={sendDraft}
                  disabled={send.isPending || !inputText.trim()}
                  pressScale={0.94}
                  className={cn(
                    'rounded-full px-5 py-3',
                    inputText.trim() && !send.isPending
                      ? 'bg-brand shadow-card-subtle'
                      : 'bg-disabled-bg',
                  )}
                >
                  <AppText
                    className={cn(
                      'text-label-sm font-bold',
                      inputText.trim() && !send.isPending
                        ? 'text-brand-foreground'
                        : 'text-disabled-fg',
                    )}
                  >
                    Send
                  </AppText>
                </AppPressable>
              </AppView>
            </AppView>
          </>
        ) : (
          <AppView
            style={{ paddingBottom: Math.max(insets.bottom, 12) + 4 }}
            className="border-t border-divider bg-surface px-5 pt-3.5"
          >
            <AppView
              row
              className="items-center justify-center gap-2 rounded-2xl bg-surface-muted px-4 py-3"
            >
              <Icon name="lock.fill" size={14} tone="muted" />
              <AppText className="text-label-sm font-semibold text-muted">
                This conversation is closed.
              </AppText>
            </AppView>
          </AppView>
        )}
      </AppKeyboardAvoidingView>
    </AppView>
  );
}

export function CustomerChatScreen() {
  const router = useRouter();
  const { data: job, isLoading } = useActiveJob();

  if (!job) {
    return (
      <AppView className="flex-1 bg-background">
        <FocusAwareStatusBar />
        <ScreenHeader title="Customer chat" variant="surface" onBack={() => goBack(router)} />
        <AppView className="flex-1 items-center justify-center p-6">
          {isLoading ? (
            <AppSpinner size="large" />
          ) : (
            <EmptyState
              icon="message"
              title="No active delivery"
              description="Chat with the customer is available while you are on an active trip."
              actionLabel="Back"
              onAction={() => goBack(router)}
              className="w-full"
            />
          )}
        </AppView>
      </AppView>
    );
  }
  return <Chat job={job} />;
}
