/**
 * Live dispatch offers over the backend's Server-Sent Events stream (`GET /partner/offers/stream`).
 * Read with Expo's native streaming fetch, so no SSE library is needed. Events land in the same
 * React Query cache that polling fills, and polling stays on as a slow safety net: delivery is
 * best-effort and the stream can drop at any time.
 */
import { fetch } from 'expo/fetch';
import { AppState, type AppStateStatus } from 'react-native';

import { withoutDismissed } from './dismissed-offers';

import { queryClient } from '@/lib/api/api-provider';
import { renewSession } from '@/lib/api/client';
import { API_BASE_URL } from '@/lib/api/config';
import { mapJobOffer, sortOffers } from '@/lib/api/jobs';
import type { JobOffer } from '@/lib/api/models';
import { noteServerDate } from '@/lib/api/server-clock';
import { getToken } from '@/lib/auth/utils';
import { queryKeys } from '@/lib/queries/keys';

/** Waits between reconnect attempts; the last one repeats. */
const RECONNECT_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000];
/**
 * The server pings every 15 s. Silence for longer means the connection stalled without closing,
 * so it is dropped: polling speeds up and a fresh stream is opened.
 */
const STALL_TIMEOUT_MS = 35_000;

let subscribers = 0;
let controller: AbortController | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let failures = 0;
let live = false;
/** Set by an `error` event (session revoked / token expired): renew, then reconnect at once. */
let authFailed = false;
let appStateSub: { remove: () => void } | null = null;
const liveListeners = new Set<() => void>();

function setLive(next: boolean) {
  if (live === next) return;
  live = next;
  liveListeners.forEach((listener) => listener());
}

export function isOfferStreamLive(): boolean {
  return live;
}

export function onOfferStreamLiveChange(listener: () => void): () => void {
  liveListeners.add(listener);
  return () => liveListeners.delete(listener);
}

/** Bad offer data is skipped rather than breaking the whole list. */
function toOffer(raw: unknown): JobOffer | null {
  try {
    return mapJobOffer(raw);
  } catch {
    return null;
  }
}

function handleEvent(event: string, data: string, activeAbort: AbortController) {
  const payload = JSON.parse(data);
  if (event === 'snapshot' && Array.isArray(payload)) {
    // A fresh snapshot is the source of truth after every (re)connect.
    queryClient.setQueryData<JobOffer[]>(
      queryKeys.offers,
      sortOffers(withoutDismissed(payload.flatMap((raw) => toOffer(raw) ?? []))),
    );
    failures = 0;
    setLive(true);
  } else if (event === 'offer_created') {
    const offer = toOffer(payload);
    if (!offer || withoutDismissed([offer]).length === 0) return;
    // Events can arrive twice, so offers are keyed by id.
    queryClient.setQueryData<JobOffer[]>(queryKeys.offers, (current = []) =>
      sortOffers([offer, ...current.filter((o) => o.id !== offer.id)]),
    );
  } else if (event === 'offer_updated') {
    // The customer added a tip: update that offer card in place.
    const full = toOffer(payload);
    const id = String(full?.id ?? payload?.offer_id ?? payload?.id ?? '');
    const tip = payload?.tip_amount;
    queryClient.setQueryData<JobOffer[]>(queryKeys.offers, (current = []) =>
      sortOffers(
        current.map((o) =>
          o.id !== id
            ? o
            : (full ?? { ...o, tipAmount: tip == null ? o.tipAmount : Number(tip) || 0 }),
        ),
      ),
    );
  } else if (event === 'error') {
    // SESSION_REVOKED / TOKEN_EXPIRED: immediately abort the stream rather than hanging until the 35s stall timeout.
    const code = String(payload?.code ?? payload?.error ?? payload?.error_code ?? '').toUpperCase();
    if (code === 'SESSION_REVOKED' || code === 'TOKEN_EXPIRED' || code === '') {
      authFailed = true;
      activeAbort.abort();
    }
  } else if (event === 'offer_closed' && payload?.offer_id) {
    queryClient.setQueryData<JobOffer[]>(queryKeys.offers, (current = []) =>
      current.filter((o) => o.id !== String(payload.offer_id)),
    );
  }
}

/** Splits the text stream into SSE events: blocks separated by a blank line. */
function consume(buffer: string, activeAbort: AbortController): string {
  const blocks = buffer.split(/\r?\n\r?\n/);
  const rest = blocks.pop() ?? '';
  for (const block of blocks) {
    if (activeAbort.signal.aborted) break;
    let event = 'message';
    const data: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith(':')) continue; // keep-alive ping
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).trimStart());
    }
    if (data.length === 0) continue;
    try {
      handleEvent(event, data.join('\n'), activeAbort);
    } catch {
      // A malformed event is dropped; the next snapshot resyncs.
    }
  }
  return rest;
}

function scheduleReconnect() {
  setLive(false);
  if (subscribers === 0) return;
  const delay = RECONNECT_DELAYS_MS[Math.min(failures, RECONNECT_DELAYS_MS.length - 1)];
  failures += 1;
  clearTimeout(reconnectTimer);
  reconnectTimer = setTimeout(() => {
    reconnectTimer = undefined;
    void connect();
  }, delay);
}

async function connect() {
  const token = getToken()?.accessToken;
  if (!token || subscribers === 0) return;
  const abort = new AbortController();
  controller = abort;
  authFailed = false;
  try {
    const sentAt = Date.now();
    const res = await fetch(`${API_BASE_URL}/partner/offers/stream`, {
      headers: {
        Accept: 'text/event-stream',
        Authorization: `Bearer ${token}`,
        'X-Client-App': 'driver',
      },
      signal: abort.signal,
    });
    // The snapshot that follows may hold offers, so learn the clock gap before reading it.
    noteServerDate(res.headers.get('date'), sentAt, Date.now());
    if (res.status === 401) authFailed = true;
    if (authFailed) throw new Error('unauthorized');
    if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    // Aborting expo/fetch does not settle a pending read() on Android, so race against both
    // the stall timer and abort.signal so SESSION_REVOKED / TOKEN_EXPIRED breaks out immediately.
    const readOrStall = () =>
      new Promise<Awaited<ReturnType<typeof reader.read>>>((resolve, reject) => {
        if (abort.signal.aborted) {
          reject(new Error('aborted'));
          return;
        }
        const onAbort = () => {
          clearTimeout(stallTimer);
          reject(new Error('aborted'));
        };
        const stallTimer = setTimeout(() => {
          abort.signal.removeEventListener('abort', onAbort);
          reject(new Error('stalled'));
        }, STALL_TIMEOUT_MS);
        abort.signal.addEventListener('abort', onAbort, { once: true });
        reader.read().then(
          (result) => {
            clearTimeout(stallTimer);
            abort.signal.removeEventListener('abort', onAbort);
            resolve(result);
          },
          (error: unknown) => {
            clearTimeout(stallTimer);
            abort.signal.removeEventListener('abort', onAbort);
            reject(error);
          },
        );
      });
    try {
      for (;;) {
        if (abort.signal.aborted || authFailed) break;
        const { value, done } = await readOrStall();
        if (done) break;
        buffer = consume(buffer + decoder.decode(value, { stream: true }), abort);
        if (abort.signal.aborted || authFailed) {
          abort.abort();
          break;
        }
      }
    } finally {
      abort.abort();
      reader.cancel().catch(() => undefined);
    }
  } catch {
    // Closed, offline, aborted or refused: handled below.
  }
  if (controller !== abort || subscribers === 0) return;
  if (authFailed) {
    // New token first (or the session ends and the login screen shows), then reconnect at once.
    authFailed = false;
    setLive(false);
    if (await renewSession()) {
      if (controller === abort && subscribers > 0) void connect();
      return;
    }
  }
  // A stall aborts this request while it is still the current one; a disconnect replaces it.
  if (controller === abort && subscribers > 0) scheduleReconnect();
}

function handleAppStateChange(nextState: AppStateStatus) {
  if (nextState !== 'active' || subscribers === 0) return;
  if (live) return;
  // Stream dropped in background or waiting on backoff: recover immediately and refresh offers.
  failures = 0;
  clearTimeout(reconnectTimer);
  reconnectTimer = undefined;
  const previous = controller;
  controller = null;
  previous?.abort();
  void connect();
  void queryClient.invalidateQueries({ queryKey: queryKeys.offers });
}

function disconnect() {
  appStateSub?.remove();
  appStateSub = null;
  clearTimeout(reconnectTimer);
  reconnectTimer = undefined;
  controller?.abort();
  controller = null;
  failures = 0;
  authFailed = false;
  setLive(false);
}

/** Keeps one shared stream open while anything subscribes; returns the unsubscribe. */
export function subscribeToOfferStream(): () => void {
  subscribers += 1;
  if (subscribers === 1) {
    if (typeof AppState?.addEventListener === 'function') {
      appStateSub = AppState.addEventListener('change', handleAppStateChange);
    }
    void connect();
  }
  return () => {
    subscribers = Math.max(0, subscribers - 1);
    if (subscribers === 0) disconnect();
  };
}
