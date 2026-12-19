import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';

import { ApiError } from '@/lib/api/api-error';
import { safetyApi, type Incident, type IncidentType, type SosInput } from '@/lib/api/safety';
import {
  isSupportChatClosed,
  mergeSupportMessages,
  subscribeSupportChat,
  supportApi,
  type SupportChatSession,
  type TicketCategory,
  type TicketMessage,
} from '@/lib/api/support';
import { queryKeys } from '@/lib/queries/keys';

/** Fallback poll interval ONLY when the live WebSocket is not connected and the thread is still open. */
const SUPPORT_FALLBACK_POLL_MS = 30_000;
/** Poll active SOS incident status every 15s while focused and not resolved/closed. */
const INCIDENT_STATUS_POLL_MS = 15_000;

export function useTickets() {
  return useQuery({
    queryKey: queryKeys.tickets,
    queryFn: ({ signal }) => supportApi.listTickets(signal),
  });
}

export function useCreateTicket() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      category: TicketCategory;
      subject: string;
      description: string;
      orderId?: string | null;
    }) => supportApi.createTicket(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: queryKeys.tickets }),
  });
}

/**
 * Ticket message thread backed by live `WS /ws/support/chats/{ticketId}`.
 * Stops WS and fallback polling once `chat_closed` arrives (or the ticket is RESOLVED/CLOSED).
 * Re-subscribes automatically if a RESOLVED ticket is reopened by replying.
 */
export function useTicketMessages(ticketId: string, enabled: boolean, status?: string) {
  const queryClient = useQueryClient();
  const isFocused = useIsFocused();
  const [wsLive, setWsLive] = useState(false);
  const [socketClosed, setSocketClosed] = useState(false);
  const [trackedId, setTrackedId] = useState(ticketId);
  const [prevStatus, setPrevStatus] = useState(status);

  if (ticketId !== trackedId) {
    setTrackedId(ticketId);
    setSocketClosed(false);
    setWsLive(false);
  }
  if (status !== prevStatus) {
    setPrevStatus(status);
    if (status && !isSupportChatClosed(status)) {
      setSocketClosed(false);
    }
  }

  const isSettled = socketClosed || isSupportChatClosed(status);

  useEffect(() => {
    if (!enabled || !ticketId || !isFocused || isSettled) return;
    const key = queryKeys.ticketMessages(ticketId);
    const unsubscribe = subscribeSupportChat(ticketId, {
      onSnapshot: (session) => {
        queryClient.setQueryData<TicketMessage[]>(key, session.messages);
        if (isSupportChatClosed(session.status)) {
          setSocketClosed(true);
          void queryClient.invalidateQueries({ queryKey: queryKeys.tickets });
        }
      },
      onMessage: (message) => {
        queryClient.setQueryData<TicketMessage[]>(key, (prev) =>
          mergeSupportMessages(prev ?? [], [message]),
        );
      },
      onClosed: () => {
        setSocketClosed(true);
        void queryClient.invalidateQueries({ queryKey: queryKeys.tickets });
      },
      onLiveChange: setWsLive,
    });
    return () => {
      unsubscribe();
      setWsLive(false);
    };
  }, [enabled, ticketId, isFocused, isSettled, queryClient]);

  return useQuery({
    queryKey: queryKeys.ticketMessages(ticketId),
    queryFn: ({ signal }) => supportApi.getMessages(ticketId, signal),
    enabled,
    subscribed: isFocused,
    refetchInterval: enabled && !wsLive && !isSettled ? SUPPORT_FALLBACK_POLL_MS : false,
  });
}

export function useSendTicketMessage(ticketId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (message: string) => supportApi.sendMessage(ticketId, message),
    onSuccess: (message) => {
      queryClient.setQueryData<TicketMessage[]>(queryKeys.ticketMessages(ticketId), (prev) =>
        mergeSupportMessages(prev ?? [], [message]),
      );
      void queryClient.invalidateQueries({ queryKey: queryKeys.ticketMessages(ticketId) });
      void queryClient.invalidateQueries({ queryKey: queryKeys.tickets });
    },
  });
}

// ─── 24×7 Live Support Chat ───────────────────────────────────────────────────

export function useOpenSupportChat() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (orderId?: string | null) => supportApi.openChat(orderId),
    onSuccess: (session) => {
      if (session.id) {
        queryClient.setQueryData<SupportChatSession>(queryKeys.supportChat(session.id), session);
        void queryClient.invalidateQueries({ queryKey: queryKeys.tickets });
      }
    },
  });
}

/** Materializes a draft chat with the driver's first typed message (§12.4). */
export function useSendDraftSupportMessage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { body: string; clientMessageId: string; orderId?: string | null }) =>
      supportApi.sendDraftMessage(input),
    onSuccess: (session) => {
      if (session.id) {
        queryClient.setQueryData<SupportChatSession>(queryKeys.supportChat(session.id), session);
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.tickets });
    },
  });
}

/** Materializes a draft chat by tapping a greeting topic (§12.4). */
export function useSelectDraftSupportTopic() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ code, orderId }: { code: string; orderId?: string | null }) =>
      supportApi.selectDraftTopic(code, orderId),
    onSuccess: (session) => {
      if (session.id) {
        queryClient.setQueryData<SupportChatSession>(queryKeys.supportChat(session.id), session);
      }
      void queryClient.invalidateQueries({ queryKey: queryKeys.tickets });
    },
  });
}

/**
 * Live 24×7 support chat session synced via `WS /ws/support/chats/{chatId}`.
 * Never polls or opens a socket while `chatId` is null/empty (draft state, §12.4).
 * Tears down permanently on `chat_closed` (`isFinal`) so fallback polling stops completely.
 */
export function useSupportChat(chatId: string | null | undefined) {
  const queryClient = useQueryClient();
  const isFocused = useIsFocused();
  const validChatId = chatId && chatId !== 'null' ? chatId : null;
  const [wsLive, setWsLive] = useState(false);
  const [socketClosed, setSocketClosed] = useState(false);
  const [trackedId, setTrackedId] = useState<string | null>(validChatId);

  if (validChatId !== trackedId) {
    setTrackedId(validChatId);
    setSocketClosed(false);
    setWsLive(false);
  }

  const query = useQuery({
    queryKey: queryKeys.supportChat(validChatId ?? 'draft'),
    queryFn: ({ signal }) => supportApi.getChat(validChatId!, signal),
    enabled: Boolean(validChatId),
    subscribed: isFocused,
    refetchInterval: (q) => {
      if (!validChatId || wsLive || socketClosed || isSupportChatClosed(q.state.data?.status)) {
        return false;
      }
      return SUPPORT_FALLBACK_POLL_MS;
    },
  });

  const isClosed = socketClosed || isSupportChatClosed(query.data?.status);

  useEffect(() => {
    if (!validChatId || !isFocused || isClosed) return;
    const key = queryKeys.supportChat(validChatId);
    const unsubscribe = subscribeSupportChat(validChatId, {
      onSnapshot: (session) => {
        queryClient.setQueryData<SupportChatSession>(key, session);
        if (isSupportChatClosed(session.status)) {
          setSocketClosed(true);
        }
      },
      onMessage: (message) => {
        queryClient.setQueryData<SupportChatSession>(key, (prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            agentJoined: prev.agentJoined || message.senderType === 'AGENT',
            messages: mergeSupportMessages(prev.messages, [message]),
          };
        });
        if (message.senderType === 'AGENT' || message.senderType === 'SYSTEM') {
          void queryClient.invalidateQueries({ queryKey: key, exact: true });
        }
      },
      onClosed: () => {
        setSocketClosed(true);
        queryClient.setQueryData<SupportChatSession>(key, (prev) =>
          prev
            ? {
                ...prev,
                status: isSupportChatClosed(prev.status) ? prev.status : 'RESOLVED',
              }
            : prev,
        );
        void queryClient.invalidateQueries({ queryKey: queryKeys.tickets });
      },
      onLiveChange: setWsLive,
    });
    return () => {
      unsubscribe();
      setWsLive(false);
    };
  }, [validChatId, isFocused, isClosed, queryClient]);

  return { ...query, isLive: wsLive, isClosed };
}

export function useSendSupportChatMessage(chatId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ body, clientMessageId }: { body: string; clientMessageId: string }) =>
      supportApi.sendChatMessage(chatId, body, clientMessageId),
    onSuccess: (message) => {
      const key = queryKeys.supportChat(chatId);
      queryClient.setQueryData<SupportChatSession>(key, (prev) =>
        prev ? { ...prev, messages: mergeSupportMessages(prev.messages, [message]) } : prev,
      );
      // Refetch so any immediate bot nudge & quick-reply actions also appear if WS is offline.
      void queryClient.invalidateQueries({ queryKey: key, exact: true });
    },
  });
}

export function useChooseSupportChatTopic(chatId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => supportApi.chooseChatTopic(chatId, code),
    onSuccess: (session) => {
      queryClient.setQueryData<SupportChatSession>(queryKeys.supportChat(chatId), session);
    },
  });
}

export function useHandoffSupportChat(chatId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => supportApi.requestChatHandoff(chatId),
    onSuccess: (session) => {
      queryClient.setQueryData<SupportChatSession>(queryKeys.supportChat(chatId), session);
      void queryClient.invalidateQueries({ queryKey: queryKeys.tickets });
    },
  });
}

export function useRaiseSupportChatTicket(chatId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { category: TicketCategory; subject: string; description: string }) =>
      supportApi.raiseChatTicket(chatId, input),
    onSuccess: (session) => {
      queryClient.setQueryData<SupportChatSession>(queryKeys.supportChat(chatId), session);
      void queryClient.invalidateQueries({ queryKey: queryKeys.tickets });
    },
  });
}

// ─── Safety ───────────────────────────────────────────────────────────────────

export function useSos() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input?: SosInput | string | void) =>
      safetyApi.sos(
        typeof input === 'string' || (input !== null && typeof input === 'object')
          ? input
          : undefined,
      ),
    onSuccess: (incident) => {
      queryClient.setQueryData<Incident>(queryKeys.incidentStatus(incident.id), incident);
      void queryClient.invalidateQueries({ queryKey: queryKeys.incidents });
    },
  });
}

export function useSafetyIncidents(options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: queryKeys.incidents,
    queryFn: ({ signal }) => safetyApi.listIncidents({ limit: 20 }, signal),
    enabled: options.enabled ?? true,
  });
}

function isIncidentTerminal(status: string | undefined): boolean {
  const upper = String(status ?? '').toUpperCase();
  return upper === 'RESOLVED' || upper === 'CLOSED';
}

export function useIncidentStatus(incidentId: string | null | undefined) {
  const isFocused = useIsFocused();
  return useQuery({
    queryKey: queryKeys.incidentStatus(incidentId ?? ''),
    queryFn: ({ signal }) => safetyApi.getIncident(incidentId!, signal),
    enabled: Boolean(incidentId),
    subscribed: isFocused,
    retry: (failureCount, error) => {
      if (
        error instanceof ApiError &&
        (error.status === 404 || error.code === 'INCIDENT_NOT_FOUND')
      ) {
        return false;
      }
      return failureCount < 2;
    },
    refetchInterval: (q) => {
      if (!incidentId || isIncidentTerminal(q.state.data?.status)) return false;
      return INCIDENT_STATUS_POLL_MS;
    },
  });
}

export function useReportIncident() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: { orderId: string; type: IncidentType; description: string }) =>
      safetyApi.reportIncident(input),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.incidents });
    },
  });
}
