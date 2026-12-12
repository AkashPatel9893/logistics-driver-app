import { subscribeAuthedSocket } from '@/lib/realtime/authed-socket';

import { request } from './client';

export type OrderChatSender = 'driver' | 'customer' | 'system';

export interface OrderChatMessage {
  id: string;
  orderId: string;
  sender: OrderChatSender;
  text: string;
  createdAt: string | null;
  cursor: string | null;
  clientMessageId: string | null;
}

export interface OrderChatPage {
  messages: OrderChatMessage[];
  olderCursor: string | null;
  chatOpen: boolean;
  unreadCount: number;
}

export interface RawOrderChatMessage {
  id: string | number;
  sender_role?: string | null;
  is_mine?: boolean;
  body?: string | null;
  created_at?: string | null;
  cursor?: string | null;
  client_message_id?: string | null;
}

interface RawOrderChatHistory {
  items?: RawOrderChatMessage[] | null;
  older_cursor?: string | null;
  chat_open?: boolean;
  unread_count?: number;
}

type OrderChatSocketEvent =
  | ({ type: 'snapshot' } & RawOrderChatHistory)
  | ({ type: 'message' } & RawOrderChatMessage)
  | { type: 'read'; reader_role?: string | null; up_to?: string | null }
  | { type: 'chat_closed' };

export interface OrderChatSocketHandlers {
  onSnapshot?: (page: OrderChatPage) => void;
  onMessage?: (message: OrderChatMessage) => void;
  onRead?: (event: { readerRole: string; upTo: string | null }) => void;
  onClosed?: () => void;
  onLiveChange?: (live: boolean) => void;
}

/**
 * Draft-stable idempotency key matching backend `^[A-Za-z0-9_-]+$` (8..64 chars).
 * Keep one per unsent draft and rotate only after a send succeeds.
 */
export function createOrderClientMessageId(): string {
  const rand = Math.random().toString(36).slice(2, 10).padEnd(8, '0');
  return `dm_${Date.now().toString(36)}_${rand}`;
}

function resolveSender(raw: RawOrderChatMessage): OrderChatSender {
  const role = String(raw.sender_role ?? '').toUpperCase();
  if (role === 'SYSTEM') return 'system';
  if (raw.is_mine === true || role === 'DRIVER') return 'driver';
  return 'customer';
}

export function mapOrderChatMessage(
  orderId: string,
  raw: RawOrderChatMessage,
  fallbackClientMessageId: string | null = null,
): OrderChatMessage {
  return {
    id: String(raw.id),
    orderId,
    sender: resolveSender(raw),
    text: String(raw.body ?? ''),
    createdAt: raw.created_at ?? null,
    cursor: raw.cursor ?? null,
    clientMessageId: raw.client_message_id ?? fallbackClientMessageId,
  };
}

function mapOrderChatPage(
  orderId: string,
  raw: RawOrderChatHistory | null | undefined,
): OrderChatPage {
  const items = Array.isArray(raw?.items) ? raw.items : [];
  return {
    messages: items.map((item) => mapOrderChatMessage(orderId, item)),
    olderCursor: raw?.older_cursor ?? null,
    chatOpen: raw?.chat_open !== false,
    unreadCount: Math.max(0, Number(raw?.unread_count ?? 0) || 0),
  };
}

/**
 * Merges messages chronologically while deduplicating across optimistic drafts,
 * REST responses, pagination pages, and WebSocket events by both `id` and `clientMessageId`.
 */
export function mergeOrderMessages(
  existing: OrderChatMessage[],
  incoming: OrderChatMessage[],
): OrderChatMessage[] {
  const byId = new Map<string, OrderChatMessage>();
  const clientIdToId = new Map<string, string>();

  const upsert = (msg: OrderChatMessage) => {
    let prev: OrderChatMessage | undefined;
    if (msg.clientMessageId) {
      const existingId = clientIdToId.get(msg.clientMessageId);
      if (existingId && existingId !== msg.id) {
        prev = byId.get(existingId);
        byId.delete(existingId);
      }
    }
    const existingSameId = byId.get(msg.id);
    const merged: OrderChatMessage = {
      ...(prev ?? existingSameId ?? msg),
      ...msg,
      cursor: msg.cursor ?? existingSameId?.cursor ?? prev?.cursor ?? null,
      clientMessageId:
        msg.clientMessageId ?? existingSameId?.clientMessageId ?? prev?.clientMessageId ?? null,
      createdAt: msg.createdAt ?? existingSameId?.createdAt ?? prev?.createdAt ?? null,
    };
    byId.set(merged.id, merged);
    if (merged.clientMessageId) {
      clientIdToId.set(merged.clientMessageId, merged.id);
    }
  };

  for (const msg of existing) upsert(msg);
  for (const msg of incoming) upsert(msg);

  return [...byId.values()].sort((a, b) => {
    const aTime = a.createdAt ? Date.parse(a.createdAt) : Number.NaN;
    const bTime = b.createdAt ? Date.parse(b.createdAt) : Number.NaN;
    if (Number.isFinite(aTime) && Number.isFinite(bTime) && aTime !== bTime) {
      return aTime - bTime;
    }
    return a.id.localeCompare(b.id);
  });
}

export interface FetchOrderMessagesOptions {
  before?: string | null;
  after?: string | null;
  limit?: number;
  signal?: AbortSignal;
}

/** Fetches a page of order chat messages (`GET /orders/{orderId}/chat/messages`). */
export async function fetchOrderMessages(
  orderId: string,
  options?: string | FetchOrderMessagesOptions | null,
  signalArg?: AbortSignal,
): Promise<OrderChatPage> {
  const normalized: FetchOrderMessagesOptions =
    typeof options === 'string' ? { before: options } : (options ?? {});
  const params: Record<string, string | number> = {};
  if (normalized.before) params.before = normalized.before;
  if (normalized.after) params.after = normalized.after;
  if (
    typeof normalized.limit === 'number' &&
    Number.isFinite(normalized.limit) &&
    normalized.limit >= 1
  ) {
    params.limit = Math.min(100, Math.round(normalized.limit));
  }
  const res = await request<RawOrderChatHistory>({
    url: `/orders/${orderId}/chat/messages`,
    params: Object.keys(params).length > 0 ? params : undefined,
    signal: signalArg ?? normalized.signal,
  });
  return mapOrderChatPage(orderId, res);
}

/** Sends a message idempotently (`POST /orders/{orderId}/chat/messages`). */
export async function sendOrderMessage(
  orderId: string,
  body: string,
  clientMessageId: string,
): Promise<OrderChatMessage> {
  const res = await request<RawOrderChatMessage>({
    method: 'POST',
    url: `/orders/${orderId}/chat/messages`,
    data: {
      body: body.trim(),
      client_message_id: clientMessageId,
    },
  });
  return mapOrderChatMessage(orderId, res, clientMessageId);
}

/** Marks customer messages read up to `messageId` (`POST /orders/{orderId}/chat/read`). */
export async function markOrderMessagesRead(orderId: string, messageId: string): Promise<number> {
  const res = await request<{ unread_count: number }>({
    method: 'POST',
    url: `/orders/${orderId}/chat/read`,
    data: { message_id: messageId },
  });
  return Math.max(0, Number(res?.unread_count ?? 0) || 0);
}

/**
 * Subscribes to live order chat events over `WS /ws/orders/{orderId}/chat`.
 * Closes permanently when `chat_closed` arrives or the initial snapshot reports `chat_open: false`.
 */
export function subscribeOrderChat(orderId: string, handlers: OrderChatSocketHandlers): () => void {
  return subscribeAuthedSocket<OrderChatSocketEvent>(`/orders/${orderId}/chat`, {
    onEvent: (event) => {
      if (event.type === 'snapshot') {
        handlers.onSnapshot?.(mapOrderChatPage(orderId, event));
      } else if (event.type === 'message') {
        handlers.onMessage?.(mapOrderChatMessage(orderId, event));
      } else if (event.type === 'read') {
        handlers.onRead?.({
          readerRole: String(event.reader_role ?? ''),
          upTo: event.up_to ?? null,
        });
      }
    },
    onLiveChange: handlers.onLiveChange,
    isFinal: (event) =>
      event.type === 'chat_closed' || (event.type === 'snapshot' && event.chat_open === false),
    onFinal: () => {
      handlers.onClosed?.();
    },
  });
}
