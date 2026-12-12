import { subscribeAuthedSocket } from '@/lib/realtime/authed-socket';

import { request } from './client';

export type TicketCategory =
  | 'ORDER'
  | 'PAYMENT'
  | 'REFUND'
  | 'DRIVER_BEHAVIOUR'
  | 'DAMAGE'
  | 'ACCOUNT'
  | 'KYC'
  | 'EARNINGS'
  | 'OTHER';

export type TicketPriority = 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';

export type SupportSenderType = 'DRIVER' | 'CUSTOMER' | 'AGENT' | 'BOT' | 'SYSTEM' | string;

export interface SupportTicket {
  id: string;
  number: string;
  category: string;
  priority: string;
  status: string;
  channel: 'TICKET' | 'LIVE_CHAT';
  subject: string;
  orderId: string | null;
  resolutionNote: string | null;
  createdAt: string;
}

export interface SupportChatAction {
  type: string;
  label: string;
  code?: string | null;
  url?: string | null;
  route?: string | null;
  description?: string | null;
}

export interface TicketMessage {
  id: string;
  /** True ONLY when the driver/partner wrote it — never BOT, AGENT, or SYSTEM. */
  mine: boolean;
  senderType: SupportSenderType;
  text: string;
  actions: SupportChatAction[];
  clientMessageId: string | null;
  createdAt: string;
}

export interface SupportChatSession {
  id: string;
  ticketNumber: string;
  channel: 'LIVE_CHAT' | 'TICKET';
  status: string;
  orderId: string | null;
  handedOff: boolean;
  agentJoined: boolean;
  liveHoursOpen: boolean;
  liveHours: string;
  messages: TicketMessage[];
}

interface RawSupportAction {
  type?: string | null;
  label?: string | null;
  code?: string | null;
  url?: string | null;
  route?: string | null;
  deep_link?: string | null;
  description?: string | null;
}

interface RawSupportMessage {
  id: string | number;
  sender_type?: string | null;
  message?: string | null;
  is_internal?: boolean;
  actions?: RawSupportAction[] | null;
  client_message_id?: string | null;
  created_at?: string | null;
}

interface RawSupportChat {
  id: string | number;
  ticket_number?: string | null;
  channel?: string | null;
  status?: string | null;
  order_id?: string | number | null;
  handed_off?: boolean;
  agent_joined?: boolean;
  live_hours_open?: boolean;
  live_hours?: string | null;
  messages?: RawSupportMessage[] | null;
}

type SupportChatSocketEvent =
  | ({ type: 'snapshot' } & RawSupportChat)
  | ({ type: 'message' } & RawSupportMessage)
  | { type: 'chat_closed' };

export interface SupportChatSocketHandlers {
  onSnapshot?: (session: SupportChatSession) => void;
  onMessage?: (message: TicketMessage) => void;
  onClosed?: () => void;
  onLiveChange?: (live: boolean) => void;
}

/** Only the partner's own sender types render on the right (`mine: true`). */
const PARTNER_SENDER_TYPES = new Set(['DRIVER', 'PARTNER', 'USER']);

export function isPartnerMessage(senderType: string | null | undefined): boolean {
  return PARTNER_SENDER_TYPES.has(String(senderType ?? '').toUpperCase());
}

/** Live chat sessions end on either RESOLVED or CLOSED (matching backend `LiveChatService`). */
export function isSupportChatClosed(status: string | null | undefined): boolean {
  const upper = String(status ?? '').toUpperCase();
  return upper === 'RESOLVED' || upper === 'CLOSED';
}

/** Support tickets are only read-only when CLOSED; RESOLVED tickets can be reopened by replying. */
export function isTicketPermanentlyClosed(status: string | null | undefined): boolean {
  return String(status ?? '').toUpperCase() === 'CLOSED';
}

/**
 * Draft-stable idempotency key matching backend `^[A-Za-z0-9_-]+$` (8..64 chars).
 * Keep one per unsent draft and rotate only after send succeeds.
 */
export function createSupportClientMessageId(): string {
  const rand = Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  return `sc_${Date.now().toString(36)}_${rand}`;
}

function mapAction(raw: RawSupportAction): SupportChatAction | null {
  const type = typeof raw?.type === 'string' ? raw.type.trim() : '';
  const label = typeof raw?.label === 'string' ? raw.label.trim() : '';
  if (!type || !label) return null;
  return {
    type,
    label,
    code: typeof raw.code === 'string' && raw.code.trim() ? raw.code.trim() : null,
    url:
      typeof raw.url === 'string' && raw.url.trim()
        ? raw.url.trim()
        : typeof raw.deep_link === 'string' && raw.deep_link.trim()
          ? raw.deep_link.trim()
          : null,
    route: typeof raw.route === 'string' && raw.route.trim() ? raw.route.trim() : null,
    description:
      typeof raw.description === 'string' && raw.description.trim() ? raw.description.trim() : null,
  };
}

export function mapTicketMessage(
  raw: RawSupportMessage,
  fallbackClientMessageId: string | null = null,
): TicketMessage {
  const senderType = String(raw.sender_type ?? '').toUpperCase();
  const actions = (Array.isArray(raw.actions) ? raw.actions : [])
    .map(mapAction)
    .filter((item): item is SupportChatAction => item !== null);
  return {
    id: String(raw.id),
    mine: isPartnerMessage(senderType),
    senderType,
    text: String(raw.message ?? ''),
    actions,
    clientMessageId: raw.client_message_id ?? fallbackClientMessageId,
    createdAt: String(raw.created_at ?? ''),
  };
}

export function mapSupportChat(raw: RawSupportChat): SupportChatSession {
  const messages = (Array.isArray(raw.messages) ? raw.messages : [])
    .filter((m) => !m.is_internal)
    .map((m) => mapTicketMessage(m));
  return {
    id: String(raw.id),
    ticketNumber: String(raw.ticket_number ?? ''),
    channel: raw.channel === 'TICKET' ? 'TICKET' : 'LIVE_CHAT',
    status: String(raw.status ?? 'OPEN'),
    orderId: raw.order_id ? String(raw.order_id) : null,
    handedOff: Boolean(raw.handed_off),
    agentJoined: Boolean(raw.agent_joined),
    liveHoursOpen: Boolean(raw.live_hours_open),
    liveHours: String(raw.live_hours ?? '').trim(),
    messages,
  };
}

function mapTicket(raw: any): SupportTicket {
  return {
    id: String(raw.id),
    number: String(raw.ticket_number ?? ''),
    category: String(raw.category ?? 'OTHER'),
    priority: String(raw.priority ?? 'NORMAL'),
    status: String(raw.status ?? 'OPEN'),
    channel: raw.channel === 'LIVE_CHAT' ? 'LIVE_CHAT' : 'TICKET',
    subject: String(raw.subject ?? ''),
    orderId: raw.order_id ? String(raw.order_id) : null,
    resolutionNote: raw.resolution_note ?? null,
    createdAt: String(raw.created_at ?? ''),
  };
}

/** Merges support messages chronologically, deduplicating by `id` and `clientMessageId`. */
export function mergeSupportMessages(
  existing: TicketMessage[],
  incoming: TicketMessage[],
): TicketMessage[] {
  const byId = new Map<string, TicketMessage>();
  const clientIdToId = new Map<string, string>();

  const upsert = (msg: TicketMessage) => {
    let prev: TicketMessage | undefined;
    if (msg.clientMessageId) {
      const existingId = clientIdToId.get(msg.clientMessageId);
      if (existingId && existingId !== msg.id) {
        prev = byId.get(existingId);
        byId.delete(existingId);
      }
    }
    const existingSameId = byId.get(msg.id);
    const merged: TicketMessage = {
      ...(prev ?? existingSameId ?? msg),
      ...msg,
      actions:
        msg.actions.length > 0 ? msg.actions : (existingSameId?.actions ?? prev?.actions ?? []),
      clientMessageId:
        msg.clientMessageId ?? existingSameId?.clientMessageId ?? prev?.clientMessageId ?? null,
    };
    byId.set(merged.id, merged);
    if (merged.clientMessageId) {
      clientIdToId.set(merged.clientMessageId, merged.id);
    }
  };

  for (const msg of existing) upsert(msg);
  for (const msg of incoming) upsert(msg);

  return [...byId.values()].sort((a, b) => {
    const aTime = Date.parse(a.createdAt);
    const bTime = Date.parse(b.createdAt);
    if (Number.isFinite(aTime) && Number.isFinite(bTime) && aTime !== bTime) {
      return aTime - bTime;
    }
    return a.id.localeCompare(b.id);
  });
}

/**
 * Subscribes to live support chat or ticket messages on `WS /ws/support/chats/{ticketId}`.
 * Closes cleanly and triggers `onClosed` when `chat_closed` arrives (or a closed snapshot lands).
 */
export function subscribeSupportChat(
  ticketId: string,
  handlers: SupportChatSocketHandlers,
): () => void {
  return subscribeAuthedSocket<SupportChatSocketEvent>(`/support/chats/${ticketId}`, {
    onEvent: (event) => {
      if (event.type === 'snapshot') {
        handlers.onSnapshot?.(mapSupportChat(event));
      } else if (event.type === 'message' && !event.is_internal) {
        handlers.onMessage?.(mapTicketMessage(event));
      }
    },
    onLiveChange: handlers.onLiveChange,
    isFinal: (event) =>
      event.type === 'chat_closed' ||
      (event.type === 'snapshot' && isSupportChatClosed(event.status)),
    onFinal: () => {
      handlers.onClosed?.();
    },
  });
}

export const supportApi = {
  // ─── Support tickets ──────────────────────────────────────────────────────

  listTickets: async (signal?: AbortSignal): Promise<SupportTicket[]> => {
    const res = await request<any>({ url: '/support/tickets', signal });
    return (Array.isArray(res) ? res : (res?.items ?? [])).map(mapTicket);
  },

  createTicket: async (input: {
    category: TicketCategory;
    subject: string;
    description: string;
    orderId?: string | null;
    priority?: TicketPriority;
  }): Promise<SupportTicket> =>
    mapTicket(
      await request<any>({
        method: 'POST',
        url: '/support/tickets',
        data: {
          category: input.category,
          subject: input.subject.trim(),
          description: input.description.trim(),
          ...(input.orderId ? { order_id: input.orderId } : {}),
          ...(input.priority ? { priority: input.priority } : {}),
        },
      }),
    ),

  getMessages: async (ticketId: string, signal?: AbortSignal): Promise<TicketMessage[]> => {
    const res = await request<RawSupportMessage[]>({
      url: `/support/tickets/${ticketId}/messages`,
      signal,
    });
    return (Array.isArray(res) ? res : [])
      .filter((m) => !m.is_internal)
      .map((m) => mapTicketMessage(m));
  },

  sendMessage: async (ticketId: string, message: string): Promise<TicketMessage> =>
    mapTicketMessage(
      await request<RawSupportMessage>({
        method: 'POST',
        url: `/support/tickets/${ticketId}/messages`,
        data: { message: message.trim() },
      }),
    ),

  // ─── 24×7 Live support chat ───────────────────────────────────────────────

  openChat: async (orderId?: string | null): Promise<SupportChatSession> =>
    mapSupportChat(
      await request<RawSupportChat>({
        method: 'POST',
        url: '/support/chats',
        data: { order_id: orderId ?? null },
      }),
    ),

  getChat: async (chatId: string, signal?: AbortSignal): Promise<SupportChatSession> =>
    mapSupportChat(
      await request<RawSupportChat>({
        url: `/support/chats/${chatId}`,
        signal,
      }),
    ),

  sendChatMessage: async (
    chatId: string,
    body: string,
    clientMessageId: string,
  ): Promise<TicketMessage> =>
    mapTicketMessage(
      await request<RawSupportMessage>({
        method: 'POST',
        url: `/support/chats/${chatId}/messages`,
        data: {
          body: body.trim(),
          client_message_id: clientMessageId,
        },
      }),
      clientMessageId,
    ),

  chooseChatTopic: async (chatId: string, code: string): Promise<SupportChatSession> =>
    mapSupportChat(
      await request<RawSupportChat>({
        method: 'POST',
        url: `/support/chats/${chatId}/topics/${encodeURIComponent(code)}`,
      }),
    ),

  requestChatHandoff: async (chatId: string): Promise<SupportChatSession> =>
    mapSupportChat(
      await request<RawSupportChat>({
        method: 'POST',
        url: `/support/chats/${chatId}/handoff`,
      }),
    ),

  raiseChatTicket: async (
    chatId: string,
    input: {
      category: TicketCategory;
      subject: string;
      description: string;
    },
  ): Promise<SupportChatSession> =>
    mapSupportChat(
      await request<RawSupportChat>({
        method: 'POST',
        url: `/support/chats/${chatId}/ticket`,
        data: {
          category: input.category,
          subject: input.subject.trim(),
          description: input.description.trim(),
        },
      }),
    ),
};
