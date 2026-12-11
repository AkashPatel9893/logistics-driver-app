import { useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Linking, Modal, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppKeyboardAvoidingView,
  AppKeyboardAwareScrollView,
  AppPressable,
  AppRefreshControl,
  AppScrollView,
  AppSpinner,
  AppText,
  AppTextInput,
  AppView,
  Button,
  FocusAwareStatusBar,
  Icon,
  LiquidGlassBackButton,
  TextField,
} from '@/components/ui';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import {
  useChooseSupportChatTopic,
  useHandoffSupportChat,
  useOpenSupportChat,
  useRaiseSupportChatTicket,
  useSendSupportChatMessage,
  useSupportChat,
} from '@/hooks/use-support';
import { getErrorMessage } from '@/lib/api/api-error';
import {
  createSupportClientMessageId,
  type SupportChatAction,
  type SupportChatSession,
  type TicketCategory,
  type TicketMessage,
} from '@/lib/api/support';
import { Alert } from '@/lib/app-alert';
import { formatDayTime } from '@/lib/format';
import { goBack } from '@/lib/go-back';

const MAX_CHAT_MESSAGE_LENGTH = 2000;

const TICKET_CATEGORIES: { value: TicketCategory; label: string }[] = [
  { value: 'ORDER', label: 'Trip / Order' },
  { value: 'EARNINGS', label: 'Earnings' },
  { value: 'PAYMENT', label: 'Payment' },
  { value: 'REFUND', label: 'Refund' },
  { value: 'DAMAGE', label: 'Damage' },
  { value: 'DRIVER_BEHAVIOUR', label: 'Behaviour' },
  { value: 'KYC', label: 'Documents' },
  { value: 'ACCOUNT', label: 'Account' },
  { value: 'OTHER', label: 'Other' },
];

function statusBadgeInfo(chat: SupportChatSession | undefined, isClosed: boolean) {
  if (!chat) return { label: 'Connecting', dotClass: 'bg-muted', pillClass: 'bg-surface-muted' };
  if (isClosed) {
    return chat.status === 'CLOSED'
      ? { label: 'Closed', dotClass: 'bg-muted', pillClass: 'bg-surface-muted' }
      : { label: 'Resolved', dotClass: 'bg-success', pillClass: 'bg-success/15' };
  }
  if (chat.channel === 'TICKET') {
    return { label: 'Ticket raised', dotClass: 'bg-brand', pillClass: 'bg-brand-soft' };
  }
  if (chat.agentJoined) {
    return { label: 'Agent connected', dotClass: 'bg-success', pillClass: 'bg-success/15' };
  }
  if (chat.handedOff) {
    return { label: 'Waiting for agent', dotClass: 'bg-accent', pillClass: 'bg-brand-soft' };
  }
  return { label: '24×7 Assistant', dotClass: 'bg-brand', pillClass: 'bg-brand-soft' };
}

function isActionVisible(
  action: SupportChatAction,
  chat: SupportChatSession,
  isClosed: boolean,
): boolean {
  const type = action.type.toUpperCase();
  if (type === 'LINK' || type === 'DEEP_LINK' || type === 'OPEN_URL') {
    return Boolean(action.url || action.route);
  }
  if (isClosed || chat.channel === 'TICKET') return false;
  if (type === 'TOPIC') return !chat.handedOff && !chat.agentJoined;
  if (type === 'HANDOFF') return !chat.handedOff && !chat.agentJoined;
  if (type === 'RAISE_TICKET' || type === 'CREATE_TICKET') return !chat.agentJoined;
  return false;
}

function actionKey(messageId: string, action: SupportChatAction, index: number): string {
  return `${messageId}:${action.type}:${action.code ?? action.label}:${index}`;
}

function CreateTicketModal({
  visible,
  submitting,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  submitting: boolean;
  onClose: () => void;
  onSubmit: (input: { category: TicketCategory; subject: string; description: string }) => void;
}) {
  const insets = useSafeAreaInsets();
  const [category, setCategory] = useState<TicketCategory>('OTHER');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string>();

  const handleSubmit = () => {
    const trimmedSubject = subject.trim();
    const trimmedDesc = description.trim();
    if (trimmedSubject.length < 3 || trimmedDesc.length < 10) {
      setError('Add a short title (3+ chars) and describe the issue in at least 10 characters.');
      return;
    }
    setError(undefined);
    onSubmit({ category, subject: trimmedSubject, description: trimmedDesc });
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <AppKeyboardAvoidingView className="justify-end bg-black/50">
        <AppView
          style={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
          className="max-h-[88%] rounded-t-3xl bg-background px-5 pt-5"
        >
          <AppView row className="mb-3 items-center justify-between">
            <AppView className="flex-1">
              <AppText className="text-[18px] font-extrabold text-foreground">
                Create a support ticket
              </AppText>
              <AppText className="mt-0.5 text-[12px] text-muted">
                Your chat transcript stays attached so our team has full context.
              </AppText>
            </AppView>
            <AppPressable
              onPress={onClose}
              disabled={submitting}
              className="h-9 w-9 items-center justify-center rounded-full bg-surface-muted"
              accessibilityLabel="Close"
            >
              <Icon name="xmark" size={16} tone="foreground" />
            </AppPressable>
          </AppView>

          <AppKeyboardAwareScrollView
            contentContainerClassName="gap-3.5 pb-2"
            showsVerticalScrollIndicator={false}
          >
            <AppView>
              <AppText className="mb-2 text-[12px] font-semibold text-muted">Category</AppText>
              <AppView row className="flex-wrap gap-2">
                {TICKET_CATEGORIES.map((item) => {
                  const selected = category === item.value;
                  return (
                    <AppPressable
                      key={item.value}
                      onPress={() => setCategory(item.value)}
                      accessibilityState={{ selected }}
                      className={`rounded-full border px-3 py-1.5 ${
                        selected ? 'border-brand bg-brand-soft' : 'border-border bg-surface'
                      }`}
                    >
                      <AppText
                        className={`text-[12px] font-bold ${
                          selected ? 'text-brand-strong' : 'text-foreground'
                        }`}
                      >
                        {item.label}
                      </AppText>
                    </AppPressable>
                  );
                })}
              </AppView>
            </AppView>

            <TextField
              variant="outlined"
              label="Subject"
              placeholder="Short summary of the issue"
              value={subject}
              onChangeText={setSubject}
              maxLength={200}
            />

            <TextField
              variant="outlined"
              label="Describe the problem"
              placeholder="Share details so partner care can resolve it faster"
              value={description}
              onChangeText={setDescription}
              multiline
              maxLength={2000}
              inputClassName="min-h-24 text-top"
            />

            {error ? (
              <AppText className="text-[12px] font-medium text-error">{error}</AppText>
            ) : null}

            <Button
              label="Submit ticket"
              variant="brand"
              size="lg"
              loading={submitting}
              disabled={submitting}
              onPress={handleSubmit}
            />
          </AppKeyboardAwareScrollView>
        </AppView>
      </AppKeyboardAvoidingView>
    </Modal>
  );
}

function MessageBubble({
  message,
  chat,
  isClosed,
  busyKey,
  actionsDisabled,
  onActionPress,
}: {
  message: TicketMessage;
  chat: SupportChatSession;
  isClosed: boolean;
  busyKey: string | null;
  actionsDisabled: boolean;
  onActionPress: (messageId: string, action: SupportChatAction, index: number) => void;
}) {
  if (message.senderType === 'SYSTEM') {
    return (
      <AppView className="my-1 items-center">
        <AppView className="rounded-full bg-surface-muted px-3.5 py-1.5">
          <AppText className="text-center text-[12px] font-medium text-muted">
            {message.text}
          </AppText>
        </AppView>
      </AppView>
    );
  }

  const mine = message.mine;
  const isAgent = message.senderType === 'AGENT' || message.senderType === 'ADMIN';
  const visibleActions = mine
    ? []
    : message.actions.filter((action) => isActionVisible(action, chat, isClosed));
  const topicActions = visibleActions.filter((a) => a.type.toUpperCase() === 'TOPIC');
  const cardActions = visibleActions.filter((a) => a.type.toUpperCase() !== 'TOPIC');

  return (
    <AppView className={`max-w-[86%] ${mine ? 'self-end' : 'self-start'}`}>
      {!mine ? (
        <AppView row className="mb-1 ml-1 items-center gap-1.5">
          <Icon
            name={isAgent ? 'headphones' : 'sparkles'}
            size={12}
            tone={isAgent ? 'success' : 'brand'}
          />
          <AppText className="text-[11px] font-semibold text-muted">
            {isAgent ? 'RYNO Support Agent' : 'RYNO Assistant'}
          </AppText>
        </AppView>
      ) : null}

      <AppView
        className={`rounded-2xl px-3.5 py-2.5 ${
          mine
            ? 'rounded-br-sm bg-brand'
            : isAgent
              ? 'rounded-bl-sm border border-brand-border bg-surface shadow-xs'
              : 'rounded-bl-sm border border-border bg-surface shadow-xs'
        }`}
      >
        <AppText
          className={`text-[14px] leading-5 ${mine ? 'text-brand-foreground' : 'text-foreground'}`}
        >
          {message.text}
        </AppText>
        {message.createdAt ? (
          <AppText
            className={`mt-1 text-right text-[10px] ${
              mine ? 'text-brand-foreground/80' : 'text-muted'
            }`}
          >
            {formatDayTime(message.createdAt)}
          </AppText>
        ) : null}
      </AppView>

      {topicActions.length > 0 ? (
        <AppView row className="mt-2 flex-wrap gap-2">
          {topicActions.map((action, index) => {
            const key = actionKey(message.id, action, index);
            const isBusy = busyKey === key;
            return (
              <AppPressable
                key={key}
                onPress={() => onActionPress(message.id, action, index)}
                disabled={actionsDisabled && !isBusy}
                pressScale={0.96}
                className="flex-row items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 py-2 shadow-xs"
              >
                {isBusy ? <AppSpinner size="small" /> : null}
                <AppText className="text-[12px] font-bold text-foreground">{action.label}</AppText>
              </AppPressable>
            );
          })}
        </AppView>
      ) : null}

      {cardActions.length > 0 ? (
        <AppView className="mt-2 gap-2">
          {cardActions.map((action, index) => {
            const key = actionKey(message.id, action, topicActions.length + index);
            const upper = action.type.toUpperCase();
            const isBusy = busyKey === key;
            const iconName =
              upper === 'HANDOFF'
                ? 'headphones'
                : upper === 'RAISE_TICKET' || upper === 'CREATE_TICKET'
                  ? 'doc.text.fill'
                  : 'arrow.up.right';
            return (
              <AppPressable
                key={key}
                onPress={() => onActionPress(message.id, action, topicActions.length + index)}
                disabled={actionsDisabled && !isBusy}
                pressScale={0.97}
                className="flex-row items-center gap-2.5 rounded-2xl border border-brand-border bg-brand-soft px-3.5 py-2.5"
              >
                {isBusy ? (
                  <AppSpinner size="small" tone="brand" />
                ) : (
                  <Icon name={iconName} size={15} tone="brand" />
                )}
                <AppView className="flex-1">
                  <AppText className="text-[13px] font-bold text-brand-strong">
                    {action.label}
                  </AppText>
                  {action.description ? (
                    <AppText className="text-[11px] text-muted">{action.description}</AppText>
                  ) : null}
                </AppView>
                <Icon name="chevron.right" size={14} tone="brand" />
              </AppPressable>
            );
          })}
        </AppView>
      ) : null}
    </AppView>
  );
}

export function SupportChatScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { orderId } = useLocalSearchParams<{ orderId?: string }>();
  const scrollRef = useRef<ScrollViewInstance>(null);

  const openChat = useOpenSupportChat();
  const [activeChatId, setActiveChatId] = useState<string | undefined>(undefined);
  const [draft, setDraft] = useState('');
  const [busyActionKey, setBusyActionKey] = useState<string | null>(null);
  const [ticketModalOpen, setTicketModalOpen] = useState(false);

  const startedRef = useRef(false);
  const draftClientIdRef = useRef<string>(createSupportClientMessageId());
  const lastMessageIdRef = useRef<string | null>(null);

  const startOrResume = () => {
    openChat.mutate(orderId ?? null, {
      onSuccess: (session) => {
        setActiveChatId(session.id);
      },
    });
  };

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    startOrResume();
    // Auto-start or resume once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chatQuery = useSupportChat(activeChatId);
  const chat = chatQuery.data ?? openChat.data;
  const chatId = chat?.id ?? '';
  const isClosed = chatQuery.isClosed;

  const sendMessage = useSendSupportChatMessage(chatId);
  const chooseTopic = useChooseSupportChatTopic(chatId);
  const handoff = useHandoffSupportChat(chatId);
  const raiseTicket = useRaiseSupportChatTicket(chatId);

  const { refreshing, refresh } = usePullToRefresh();
  const onRefresh = () => {
    if (!activeChatId) return;
    void refresh(() => chatQuery.refetch({ throwOnError: true }));
  };

  // Auto-scroll to bottom when a new message arrives.
  const latestMessageId = chat?.messages.at(-1)?.id ?? null;
  useEffect(() => {
    if (!latestMessageId || latestMessageId === lastMessageIdRef.current) return;
    const isInitial = lastMessageIdRef.current === null;
    lastMessageIdRef.current = latestMessageId;
    requestAnimationFrame(() => {
      scrollRef.current?.scrollToEnd({ animated: !isInitial });
    });
  }, [latestMessageId]);

  const statusMeta = statusBadgeInfo(chat, isClosed);
  const canRequestHandoff = Boolean(
    chat && !isClosed && chat.channel === 'LIVE_CHAT' && !chat.handedOff && !chat.agentJoined,
  );
  const canRaiseTicket = Boolean(
    chat && !isClosed && chat.channel === 'LIVE_CHAT' && !chat.agentJoined,
  );
  const isMutatingAction =
    chooseTopic.isPending || handoff.isPending || raiseTicket.isPending || openChat.isPending;

  const handleSend = () => {
    const body = draft.trim();
    if (!body || !chat || isClosed || sendMessage.isPending) return;
    const clientMessageId = draftClientIdRef.current;
    sendMessage.mutate(
      { body, clientMessageId },
      {
        onSuccess: () => {
          draftClientIdRef.current = createSupportClientMessageId();
          setDraft('');
        },
        onError: (error) => {
          Alert.alert('Message not sent', getErrorMessage(error));
        },
      },
    );
  };

  const handleHandoff = (chipKey?: string) => {
    if (!chat || isClosed || isMutatingAction) return;
    if (chipKey) setBusyActionKey(chipKey);
    handoff.mutate(undefined, {
      onError: (error) => {
        Alert.alert('Could not connect to team', getErrorMessage(error));
      },
      onSettled: () => setBusyActionKey(null),
    });
  };

  const handleActionPress = (messageId: string, action: SupportChatAction, index: number) => {
    if (!chat) return;
    const upper = action.type.toUpperCase();
    const key = actionKey(messageId, action, index);

    if (upper === 'LINK' || upper === 'DEEP_LINK' || upper === 'OPEN_URL') {
      const target = action.route ?? action.url;
      if (!target) return;
      if (target.startsWith('/')) {
        router.push(target as Href);
      } else {
        Linking.openURL(target).catch(() =>
          Alert.alert('Could not open link', 'Please try again later.'),
        );
      }
      return;
    }

    if (isClosed || isMutatingAction) return;

    if (upper === 'RAISE_TICKET' || upper === 'CREATE_TICKET') {
      setTicketModalOpen(true);
      return;
    }

    if (upper === 'HANDOFF') {
      handleHandoff(key);
      return;
    }

    if (upper === 'TOPIC' && action.code) {
      setBusyActionKey(key);
      chooseTopic.mutate(action.code, {
        onError: (error) => {
          Alert.alert('Could not load topic', getErrorMessage(error));
        },
        onSettled: () => setBusyActionKey(null),
      });
    }
  };

  const handleRaiseTicketSubmit = (input: {
    category: TicketCategory;
    subject: string;
    description: string;
  }) => {
    if (!chat || isClosed) return;
    raiseTicket.mutate(input, {
      onSuccess: () => {
        setTicketModalOpen(false);
      },
      onError: (error) => {
        Alert.alert('Could not create ticket', getErrorMessage(error));
      },
    });
  };

  const handleStartNewChat = () => {
    if (openChat.isPending) return;
    draftClientIdRef.current = createSupportClientMessageId();
    lastMessageIdRef.current = null;
    setDraft('');
    startOrResume();
  };

  const isInitialLoading = !chat && (openChat.isPending || chatQuery.isPending);
  const initialError = !chat && openChat.isError ? getErrorMessage(openChat.error) : null;
  const liveHoursSubtitle = chat?.liveHours
    ? chat.liveHoursOpen
      ? `Live team online · ${chat.liveHours}`
      : `Assistant 24×7 · Team ${chat.liveHours}`
    : '24×7 assistant & live partner care';

  return (
    <AppView className="flex-1 bg-background">
      <FocusAwareStatusBar />

      <AppView
        style={{ paddingTop: Math.max(insets.top, 12) + 4 }}
        className="border-b border-border/80 bg-surface px-4 pb-3 shadow-xs"
      >
        <AppView row className="items-center gap-3">
          <LiquidGlassBackButton onPress={() => goBack(router)} />
          <AppView className="flex-1">
            <AppView row className="items-center gap-2">
              <AppText
                accessibilityRole="header"
                numberOfLines={1}
                className="shrink text-[18px] font-black text-foreground"
              >
                RYNO Support
              </AppText>
              <AppView
                row
                className={`items-center gap-1.5 rounded-full px-2.5 py-0.5 ${statusMeta.pillClass}`}
              >
                <AppView className={`h-1.5 w-1.5 rounded-full ${statusMeta.dotClass}`} />
                <AppText className="text-[11px] font-bold text-foreground">
                  {statusMeta.label}
                </AppText>
              </AppView>
            </AppView>
            <AppText numberOfLines={1} className="mt-0.5 text-[12px] text-muted">
              {liveHoursSubtitle}
            </AppText>
          </AppView>
        </AppView>
      </AppView>

      <AppKeyboardAvoidingView>
        {isInitialLoading ? (
          <AppView className="flex-1 items-center justify-center gap-3 px-8">
            <AppSpinner size="large" />
            <AppText className="text-center text-[13px] text-muted">
              Connecting to RYNO Support…
            </AppText>
          </AppView>
        ) : initialError || !chat ? (
          <AppView className="flex-1 items-center justify-center gap-4 px-8">
            <AppText className="text-center text-[14px] text-muted">
              {initialError ?? 'Could not connect to RYNO Support.'}
            </AppText>
            <Button label="Try again" variant="brand" size="md" onPress={startOrResume} />
          </AppView>
        ) : (
          <>
            <AppScrollView
              ref={scrollRef}
              refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
              contentContainerClassName="flex-grow gap-3 px-4 py-4"
              showsVerticalScrollIndicator={false}
            >
              <AppView className="rounded-2xl border border-border bg-surface p-3.5 shadow-xs">
                <AppView row className="items-center justify-between gap-2">
                  <AppView row className="items-center gap-2">
                    <Icon name="clock" size={14} tone={chat.liveHoursOpen ? 'success' : 'muted'} />
                    <AppText className="text-[12px] font-bold text-foreground">
                      {chat.liveHours
                        ? `Live support hours: ${chat.liveHours}`
                        : '24×7 Support Assistant'}
                    </AppText>
                  </AppView>
                  <AppText className="text-[11px] font-semibold text-muted">
                    {chat.ticketNumber}
                  </AppText>
                </AppView>

                {chat.channel === 'TICKET' ? (
                  <AppView
                    row
                    className="mt-2.5 items-center justify-between gap-2 rounded-xl bg-brand-soft px-3 py-2"
                  >
                    <AppText className="flex-1 text-[12px] font-semibold text-brand-strong">
                      Converted to a ticket. Full transcript saved.
                    </AppText>
                    <AppPressable
                      onPress={() =>
                        router.push({
                          pathname: '/support-tickets',
                          params: { ticketId: chat.id },
                        })
                      }
                      pressScale={0.96}
                      className="rounded-full bg-brand px-3 py-1.5"
                    >
                      <AppText className="text-[11px] font-bold text-brand-foreground">
                        View ticket
                      </AppText>
                    </AppPressable>
                  </AppView>
                ) : null}
              </AppView>

              {chat.messages.length === 0 ? (
                <AppText className="mt-6 text-center text-[13px] text-muted">
                  Pick a topic or type your question below.
                </AppText>
              ) : (
                chat.messages.map((message) => (
                  <MessageBubble
                    key={message.id}
                    message={message}
                    chat={chat}
                    isClosed={isClosed}
                    busyKey={busyActionKey}
                    actionsDisabled={isClosed || isMutatingAction}
                    onActionPress={handleActionPress}
                  />
                ))
              )}
            </AppScrollView>

            {isClosed ? (
              <AppView
                style={{ paddingBottom: Math.max(insets.bottom, 12) + 4 }}
                className="gap-3 border-t border-border/80 bg-surface px-4 pt-3.5"
              >
                <AppText className="text-center text-[13px] font-medium text-muted">
                  This conversation has ended. Need more help?
                </AppText>
                <Button
                  label="Start a new chat"
                  variant="brand"
                  size="md"
                  loading={openChat.isPending}
                  onPress={handleStartNewChat}
                />
              </AppView>
            ) : (
              <>
                {canRequestHandoff || canRaiseTicket ? (
                  <AppView row className="gap-2 border-t border-border/40 bg-surface/90 px-4 py-2">
                    {canRequestHandoff ? (
                      <AppPressable
                        onPress={() => handleHandoff()}
                        disabled={isMutatingAction}
                        pressScale={0.96}
                        className="flex-1 flex-row items-center justify-center gap-1.5 rounded-full border border-brand-border bg-brand-soft px-3 py-2"
                      >
                        {handoff.isPending ? (
                          <AppSpinner size="small" tone="brand" />
                        ) : (
                          <Icon name="headphones" size={14} tone="brand" />
                        )}
                        <AppText className="text-[12px] font-bold text-brand-strong">
                          Talk to support team
                        </AppText>
                      </AppPressable>
                    ) : null}

                    {canRaiseTicket ? (
                      <AppPressable
                        onPress={() => setTicketModalOpen(true)}
                        disabled={isMutatingAction}
                        pressScale={0.96}
                        className="flex-1 flex-row items-center justify-center gap-1.5 rounded-full border border-border bg-surface-muted px-3 py-2"
                      >
                        <Icon name="doc.text.fill" size={14} tone="foreground" />
                        <AppText className="text-[12px] font-bold text-foreground">
                          Create a ticket
                        </AppText>
                      </AppPressable>
                    ) : null}
                  </AppView>
                ) : null}

                <AppView
                  style={{ paddingBottom: Math.max(insets.bottom, 12) + 4 }}
                  className="border-t border-border/80 bg-surface px-4 pt-3"
                >
                  {chat.handedOff && !chat.agentJoined ? (
                    <AppView
                      row
                      className="mb-2 items-center gap-2 rounded-xl bg-brand-soft px-3 py-1.5"
                    >
                      <AppSpinner size="small" tone="brand" />
                      <AppText className="flex-1 text-[12px] font-medium text-brand-strong">
                        Waiting for a support agent to join. You can still type details below.
                      </AppText>
                    </AppView>
                  ) : null}

                  <AppView row className="items-center gap-2.5">
                    <AppTextInput
                      value={draft}
                      onChangeText={setDraft}
                      placeholder="Write a message…"
                      accessibilityLabel="Support message"
                      maxLength={MAX_CHAT_MESSAGE_LENGTH}
                      className="flex-1 rounded-full border border-border bg-surface-muted px-5 py-3 text-[15px] text-foreground"
                      onSubmitEditing={handleSend}
                      returnKeyType="send"
                    />
                    <AppPressable
                      onPress={handleSend}
                      disabled={sendMessage.isPending || !draft.trim()}
                      pressScale={0.94}
                      className={`h-12 w-12 items-center justify-center rounded-full ${
                        draft.trim() && !sendMessage.isPending
                          ? 'bg-brand shadow-md'
                          : 'bg-brand/50'
                      }`}
                      accessibilityLabel="Send message"
                    >
                      {sendMessage.isPending ? (
                        <AppSpinner size="small" tone="brand-foreground" />
                      ) : (
                        <Icon name="paperplane.fill" size={18} tone="brand-foreground" />
                      )}
                    </AppPressable>
                  </AppView>
                </AppView>
              </>
            )}
          </>
        )}
      </AppKeyboardAvoidingView>

      <CreateTicketModal
        visible={ticketModalOpen}
        submitting={raiseTicket.isPending}
        onClose={() => setTicketModalOpen(false)}
        onSubmit={handleRaiseTicketSubmit}
      />
    </AppView>
  );
}
