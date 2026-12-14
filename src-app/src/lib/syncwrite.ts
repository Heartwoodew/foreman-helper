import type { AppState } from './state.ts';

/**
 * The account document is the whole app state. Firestore rejects `undefined`,
 * and normaliseState leaves optional diary fields (heights, attendance,
 * delivery lines, pin coordinates) as undefined. That throw is client-side,
 * so it happens on a PC that is online. Strip those keys before setDoc.
 */
export function stripUndefined<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export type SyncQueue = {
  pending: AppState | null;
  inflight: boolean;
};

export function queueSync(queue: SyncQueue, state: AppState): { queue: SyncQueue; send: AppState | null } {
  if (queue.inflight) return { queue: { ...queue, pending: state }, send: null };
  return { queue: { pending: null, inflight: true }, send: state };
}

/**
 * A failed send goes back on the queue. A newer edit that arrived during the
 * attempt is sent next. The failed snapshot is not dropped when nothing newer exists.
 */
export function finishSync(queue: SyncQueue, ok: boolean, sent: AppState): { queue: SyncQueue; send: AppState | null } {
  if (!ok) {
    if (queue.pending && queue.pending !== sent) {
      return { queue: { pending: null, inflight: true }, send: queue.pending };
    }
    return { queue: { pending: queue.pending ?? sent, inflight: false }, send: null };
  }
  if (queue.pending) return { queue: { pending: null, inflight: true }, send: queue.pending };
  return { queue: { pending: null, inflight: false }, send: null };
}

/** Send the queued snapshot once the connection is back. Never drop it. */
export function wakeSync(queue: SyncQueue): { queue: SyncQueue; send: AppState | null } {
  if (queue.inflight || !queue.pending) return { queue, send: null };
  return { queue: { pending: null, inflight: true }, send: queue.pending };
}

function errorCode(error: unknown): string {
  if (!error || typeof error !== 'object' || !('code' in error)) return '';
  return String((error as { code?: string }).code).replace(/^firestore\//, '');
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) return String((error as { message?: string }).message);
  return '';
}

function shortReason(message: string): string {
  const text = message.replace(/^FirebaseError:\s*/i, '').replace(/\s+/g, ' ').trim();
  return text.length > 180 ? `${text.slice(0, 177)}…` : text;
}

/**
 * The banner used to blame the signal for every failure. Permission, a rejected
 * document, and a real offline write are different, and the device is not always a phone.
 */
export function syncFailureNote(error: unknown, online: boolean): string {
  const code = errorCode(error);
  const message = errorText(error);
  const offline =
    !online ||
    code === 'unavailable' ||
    code === 'deadline-exceeded' ||
    code === 'cancelled' ||
    /client is offline|network|unavailable|failed to fetch|connection/i.test(message);
  if (offline) return 'No connection. This change stays on this device and will sync when the signal returns.';
  if (code === 'permission-denied' || code === 'unauthenticated') {
    return 'The account refused that change (permission). It stays on this device.';
  }
  const reason = shortReason(message) || code || 'unknown error';
  if (code === 'invalid-argument' || /unsupported field value/i.test(message)) {
    return `That change was rejected: ${reason} It stays on this device.`;
  }
  return `Could not sync that change (${reason}). It stays on this device.`;
}
