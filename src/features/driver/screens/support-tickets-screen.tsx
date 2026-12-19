import { useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  AppKeyboardAwareScrollView,
  AppPressable,
  AppRefreshControl,
  AppScrollView,
  AppSpinner,
  AppText,
  AppView,
  Button,
  ChoiceChip,
  EmptyState,
  Icon,
  StatusTag,
  TextField,
  type StatusTagTone,
} from '@/components/ui';
import { useTrips } from '@/hooks/use-earnings';
import { useActiveJob } from '@/hooks/use-jobs';
import { usePullToRefresh } from '@/hooks/use-pull-to-refresh';
import {
  useCreateTicket,
  useSendTicketMessage,
  useTicketMessages,
  useTickets,
} from '@/hooks/use-support';
import { getErrorMessage } from '@/lib/api/api-error';
import {
  isTicketPermanentlyClosed,
  type SupportTicket,
  type TicketCategory,
} from '@/lib/api/support';
import { Alert } from '@/lib/app-alert';
import { cn } from '@/lib/cn';
import { formatDayTime } from '@/lib/format';
import { queryKeys } from '@/lib/queries/keys';

import { SetupScreenLayout } from '../components/setup-screen-layout';

const CATEGORIES: { value: TicketCategory; label: string }[] = [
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

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function statusLabel(status: string): string {
  const text = status.replace(/_/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function statusTone(status: string): StatusTagTone {
  const upper = status.toUpperCase();
  if (upper === 'RESOLVED') return 'success';
  if (upper === 'CLOSED') return 'neutral';
  if (upper === 'ESCALATED' || upper === 'WAITING_FOR_USER') return 'warning';
  return 'brand';
}

interface OrderOption {
  orderId: string;
  label: string;
  sublabel: string;
}

function NewRequestForm({ onDone }: { onDone: () => void }) {
  const create = useCreateTicket();
  const { data: activeJob } = useActiveJob();
  const { data: trips } = useTrips();

  const [category, setCategory] = useState<TicketCategory>('OTHER');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [orderIdInput, setOrderIdInput] = useState('');

  const orderOptions: OrderOption[] = [];
  const seenOrderIds = new Set<string>();
  if (activeJob?.id) {
    seenOrderIds.add(activeJob.id);
    orderOptions.push({
      orderId: activeJob.id,
      label: `Active #${activeJob.number}`,
      sublabel: activeJob.pickup.label || 'Current trip',
    });
  }
  for (const trip of trips ?? []) {
    if (!trip.orderId || seenOrderIds.has(trip.orderId)) continue;
    seenOrderIds.add(trip.orderId);
    orderOptions.push({
      orderId: trip.orderId,
      label: `#${trip.orderNumber ?? trip.number}`,
      sublabel: trip.dropLabel ?? trip.pickupLabel ?? formatDayTime(trip.endedAt),
    });
    if (orderOptions.length >= 6) break;
  }

  const submit = () => {
    if (subject.trim().length < 3 || description.trim().length < 10) {
      Alert.alert(
        'Add a few more details',
        'Give the request a short title and describe the problem in at least 10 characters.',
      );
      return;
    }
    const trimmedOrderId = orderIdInput.trim();
    if (trimmedOrderId && !UUID_PATTERN.test(trimmedOrderId)) {
      Alert.alert(
        'Invalid Order ID',
        'Pick one of your recent trips or paste a valid order UUID (or leave it blank).',
      );
      return;
    }

    create.mutate(
      {
        category,
        subject,
        description,
        orderId: trimmedOrderId || null,
      },
      {
        onSuccess: (ticket) => {
          Alert.alert('Request sent', `Your reference is ${ticket.number}. We will reply here.`);
          onDone();
        },
        onError: (error) => Alert.alert('Could not send request', getErrorMessage(error)),
      },
    );
  };

  return (
    <AppView className="gap-3.5 rounded-3xl border border-brand-border bg-surface p-5 shadow-card-subtle">
      <AppView row className="items-center justify-between">
        <AppText className="text-label-md font-extrabold text-foreground">
          What do you need help with?
        </AppText>
        <AppPressable onPress={onDone} hitSlop={8} className="px-2 py-1">
          <AppText className="text-label-xs font-bold text-muted">Cancel</AppText>
        </AppPressable>
      </AppView>

      <AppView row className="flex-wrap gap-2">
        {CATEGORIES.map((c) => (
          <ChoiceChip
            key={c.value}
            label={c.label}
            size="sm"
            selected={category === c.value}
            onPress={() => setCategory(c.value)}
          />
        ))}
      </AppView>

      <AppView className="gap-2">
        <AppView row className="items-center justify-between">
          <AppText className="text-label-xs font-semibold text-muted">
            Related order (optional)
          </AppText>
          {orderIdInput.trim() ? (
            <AppPressable onPress={() => setOrderIdInput('')} hitSlop={8}>
              <AppText className="text-label-xs font-bold text-brand">Clear</AppText>
            </AppPressable>
          ) : null}
        </AppView>

        {orderOptions.length > 0 ? (
          <AppScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-2"
          >
            {orderOptions.map((opt) => {
              const selected = orderIdInput.trim() === opt.orderId;
              return (
                <AppPressable
                  key={opt.orderId}
                  onPress={() => setOrderIdInput(selected ? '' : opt.orderId)}
                  pressScale={0.96}
                  className={cn(
                    'max-w-[200px] rounded-2xl border px-3 py-2',
                    selected ? 'border-brand bg-brand-soft' : 'border-divider bg-surface-muted',
                  )}
                >
                  <AppText
                    numberOfLines={1}
                    className={cn(
                      'text-label-xs font-bold',
                      selected ? 'text-brand-strong' : 'text-foreground',
                    )}
                  >
                    {opt.label}
                  </AppText>
                  <AppText numberOfLines={1} className="text-label-xs text-muted">
                    {opt.sublabel}
                  </AppText>
                </AppPressable>
              );
            })}
          </AppScrollView>
        ) : null}

        <TextField
          value={orderIdInput}
          onChangeText={setOrderIdInput}
          placeholder="Order ID (optional UUID)"
          autoCapitalize="none"
          autoCorrect={false}
        />
      </AppView>

      <TextField label="Title" value={subject} onChangeText={setSubject} maxLength={200} />
      <TextField
        label="Describe the problem"
        value={description}
        onChangeText={setDescription}
        multiline
        maxLength={2000}
        textAlignVertical="top"
        inputClassName="min-h-24 text-paragraph-sm"
      />
      <Button label="Send request" variant="primary" onPress={submit} loading={create.isPending} />
    </AppView>
  );
}

function TicketThread({ ticket }: { ticket: SupportTicket }) {
  const messages = useTicketMessages(ticket.id, true, ticket.status);
  const send = useSendTicketMessage(ticket.id);
  const [text, setText] = useState('');
  const [reopening, setReopening] = useState(false);

  const isClosed = isTicketPermanentlyClosed(ticket.status);
  const isResolved = ticket.status.toUpperCase() === 'RESOLVED';
  const [prevResolved, setPrevResolved] = useState(isResolved);

  if (isResolved !== prevResolved) {
    setPrevResolved(isResolved);
    if (!isResolved) setReopening(false);
  }

  const reply = () => {
    const body = text.trim();
    if (!body || send.isPending) return;
    send.mutate(body, {
      onSuccess: () => {
        setText('');
        setReopening(false);
      },
      onError: (error) => Alert.alert('Could not send', getErrorMessage(error)),
    });
  };

  return (
    <AppView className="mt-3 gap-2.5 border-t border-divider pt-3">
      {messages.isLoading ? <AppSpinner /> : null}
      {messages.data?.map((m, index) => {
        const msgKey = m.id ?? `msg-${index}`;
        if (m.senderType === 'SYSTEM') {
          return (
            <AppView key={msgKey} className="my-0.5 items-center">
              <AppView className="rounded-full bg-surface-muted px-3 py-1">
                <AppText className="text-center text-label-xs font-medium text-muted">
                  {m.text}
                </AppText>
              </AppView>
            </AppView>
          );
        }

        const isBot = m.senderType === 'BOT';
        const isAgent = m.senderType === 'AGENT' || m.senderType === 'ADMIN';

        return (
          <AppView key={msgKey} className={cn('max-w-[85%]', m.mine ? 'self-end' : 'self-start')}>
            {!m.mine ? (
              <AppView row className="mb-1 ml-1 items-center gap-1">
                <Icon
                  name={isBot ? 'sparkles' : 'headphones'}
                  size={11}
                  tone={isBot ? 'brand' : 'success'}
                />
                <AppText className="text-label-xs font-semibold text-muted">
                  {isBot ? 'RYNO Assistant' : isAgent ? 'Support Agent' : 'RYNO Support'}
                </AppText>
              </AppView>
            ) : null}
            <AppView
              className={cn(
                'rounded-2xl px-3.5 py-2.5',
                m.mine ? 'rounded-br-sm bg-brand' : 'rounded-bl-sm bg-surface-muted',
              )}
            >
              <AppText
                className={cn(
                  'text-paragraph-sm',
                  m.mine ? 'text-brand-foreground' : 'text-foreground',
                )}
              >
                {m.text}
              </AppText>
              {m.createdAt ? (
                <AppText
                  className={cn(
                    'mt-1 text-right text-label-xs',
                    m.mine ? 'text-brand-foreground/80' : 'text-muted',
                  )}
                >
                  {formatDayTime(m.createdAt)}
                </AppText>
              ) : null}
            </AppView>
          </AppView>
        );
      })}

      {ticket.resolutionNote ? (
        <AppView className="rounded-xl bg-surface-muted px-3 py-2">
          <AppText className="text-label-xs font-semibold text-foreground">
            Resolution:{' '}
            <AppText className="font-normal text-muted">{ticket.resolutionNote}</AppText>
          </AppText>
        </AppView>
      ) : null}

      {isClosed ? (
        <AppText className="text-paragraph-xs text-muted">This request is closed.</AppText>
      ) : isResolved && !reopening ? (
        <AppView className="gap-2 pt-1">
          <AppText className="text-paragraph-xs text-muted">
            This request was marked resolved. Need more help with it?
          </AppText>
          <Button
            label="Reopen ticket"
            variant="secondary"
            size="sm"
            onPress={() => setReopening(true)}
          />
        </AppView>
      ) : (
        <AppView row className="items-end gap-2 pt-1">
          <TextField
            className="flex-1"
            value={text}
            onChangeText={setText}
            placeholder={isResolved ? 'Add a message to reopen this request…' : 'Write a reply…'}
            multiline
            maxLength={2000}
          />
          <Button
            label={isResolved ? 'Reopen' : 'Send'}
            variant="primary"
            size="sm"
            onPress={reply}
            loading={send.isPending}
          />
        </AppView>
      )}
    </AppView>
  );
}

export function SupportTicketsScreen() {
  const insets = useSafeAreaInsets();
  const { ticketId } = useLocalSearchParams<{ ticketId?: string }>();
  const tickets = useTickets();
  const [showForm, setShowForm] = useState(false);
  const [openId, setOpenId] = useState<string | null>(ticketId ?? null);
  const [lastParamTicketId, setLastParamTicketId] = useState(ticketId);
  const queryClient = useQueryClient();
  const { refreshing, refresh } = usePullToRefresh();

  if (ticketId !== lastParamTicketId) {
    setLastParamTicketId(ticketId);
    if (ticketId) setOpenId(ticketId);
  }

  // Pull to refresh: the request list and the open thread's replies, now.
  const onRefresh = () =>
    void refresh(() =>
      Promise.all([
        tickets.refetch({ throwOnError: true }),
        ...(openId
          ? [
              queryClient.refetchQueries(
                { queryKey: queryKeys.ticketMessages(openId) },
                { throwOnError: true },
              ),
            ]
          : []),
      ]),
    );

  return (
    <SetupScreenLayout title="My tickets" subtitle="Questions you sent to partner care">
      <AppKeyboardAwareScrollView
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 24) + 32 }}
        contentContainerClassName="gap-4 px-5 pt-4"
        refreshControl={<AppRefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
      >
        {showForm ? (
          <NewRequestForm onDone={() => setShowForm(false)} />
        ) : (
          <Button label="New ticket" variant="primary" onPress={() => setShowForm(true)} />
        )}

        {tickets.isLoading ? (
          <AppView className="items-center py-8">
            <AppSpinner size="large" />
          </AppView>
        ) : null}
        {tickets.isError ? (
          <EmptyState
            icon="wifi.slash"
            title="Could not load tickets"
            description="Check your connection and try again."
            actionLabel="Retry"
            onAction={() => void tickets.refetch()}
          />
        ) : null}
        {tickets.data?.length === 0 && !showForm ? (
          <EmptyState
            icon="doc.text.fill"
            title="No support tickets yet"
            description="When you raise a request with partner care, you can track and reply to it here."
          />
        ) : null}
        {tickets.data?.map((ticket) => {
          const isOpen = openId === ticket.id;
          return (
            <AppView
              key={ticket.id}
              className="rounded-2xl border border-divider bg-surface p-4 shadow-card-subtle"
            >
              <AppPressable
                onPress={() => setOpenId(isOpen ? null : ticket.id)}
                accessibilityState={{ expanded: isOpen }}
              >
                <AppView row className="items-center justify-between gap-3">
                  <AppView className="min-w-0 flex-1">
                    <AppText numberOfLines={2} className="text-label-sm font-bold text-foreground">
                      {ticket.subject}
                    </AppText>
                    <AppText className="mt-0.5 text-label-xs text-muted">
                      {ticket.number} · {formatDayTime(ticket.createdAt)}
                    </AppText>
                  </AppView>
                  <StatusTag label={statusLabel(ticket.status)} tone={statusTone(ticket.status)} />
                  <Icon
                    name={isOpen ? 'chevron.up' : 'chevron.down'}
                    size={16}
                    tone="icon-subtle"
                  />
                </AppView>
              </AppPressable>
              {isOpen ? <TicketThread ticket={ticket} /> : null}
            </AppView>
          );
        })}
      </AppKeyboardAwareScrollView>
    </SetupScreenLayout>
  );
}
