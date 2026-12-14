import { initializeApp } from 'firebase/app';
import { doc, initializeFirestore, memoryLocalCache, setDoc, terminate } from 'firebase/firestore';
import { describe, expect, it } from 'vitest';
import { emptyState, normaliseState } from './state.ts';
import { finishSync, queueSync, stripUndefined, syncFailureNote, wakeSync, type SyncQueue } from './syncwrite.ts';

const idle: SyncQueue = { pending: null, inflight: false };

describe('account sync', () => {
  it('keeps the latest edit when a write is already going, and does not drop a failed one', () => {
    const first = emptyState();
    const second = { ...emptyState(), settings: { ...emptyState().settings, name: 'Later' } };
    const started = queueSync(idle, first);
    expect(started.send).toBe(first);
    const queued = queueSync(started.queue, second);
    expect(queued.send).toBeNull();
    expect(queued.queue.pending).toBe(second);
    const failed = finishSync(queued.queue, false, first);
    expect(failed.send).toBe(second);
    expect(failed.queue.inflight).toBe(true);
    const parked = finishSync(started.queue, false, first);
    expect(parked.send).toBeNull();
    expect(parked.queue.pending).toBe(first);
    const again = wakeSync(parked.queue);
    expect(again.send).toBe(first);
    expect(wakeSync(again.queue).send).toBeNull();
  });

  it('says permission, offline, or the real rejection instead of always blaming the signal', () => {
    expect(syncFailureNote({ code: 'permission-denied', message: 'Missing or insufficient permissions.' }, true)).toBe(
      'The account refused that change (permission). It stays on this device.',
    );
    expect(syncFailureNote({ code: 'unavailable', message: 'Failed to get document because the client is offline.' }, true)).toMatch(/No connection/);
    expect(syncFailureNote({ code: 'unavailable', message: 'offline' }, true)).not.toMatch(/phone/);
    expect(syncFailureNote(new Error('socket closed'), false)).toMatch(/this device/);
    const rejected = syncFailureNote(
      { code: 'invalid-argument', message: 'Function setDoc() called with invalid data. Unsupported field value: undefined' },
      true,
    );
    expect(rejected).toMatch(/rejected/);
    expect(rejected).toMatch(/Unsupported field value: undefined/);
    expect(rejected).not.toMatch(/signal returns/);
  });

  it('drops undefined diary fields so an online Yatala save is a valid account document', async () => {
    const state = normaliseState({
      logs: {
        diary: [
          {
            id: 'diary-civcorp-yatala-2026-12-15',
            date: '2026-12-15',
            notes: 'Lime',
            photoIds: [],
            ticks: {},
            fields: { weather: 'Fine', chainage: 'Line 1A' },
            projectId: 'civcorp-yatala',
            pins: [{ photoId: 'p1' }],
          },
        ],
      },
    });
    const app = initializeApp(
      {
        apiKey: 'test',
        projectId: 'foreman-field-helper',
        appId: '1:1:web:test',
      },
      `sync-${Date.now()}`,
    );
    const database = initializeFirestore(app, { localCache: memoryLocalCache() });
    const ref = doc(database, 'users', 'probe', 'data', 'state');
    expect(() => setDoc(ref, { state, updatedAt: '2026-12-15T00:00:00.000Z' })).toThrow(/Unsupported field value: undefined/);
    const clean = stripUndefined(state);
    let accepted: Promise<unknown> = Promise.resolve();
    expect(() => {
      accepted = setDoc(ref, { state: clean, updatedAt: '2026-12-15T00:00:00.000Z' });
    }).not.toThrow();
    accepted.catch(() => undefined);
    expect(clean.logs.diary[0]?.fields.chainage).toBe('Line 1A');
    expect(clean.logs.diary[0]?.pins?.[0]).toEqual({ photoId: 'p1' });
    await terminate(database);
  });
});
