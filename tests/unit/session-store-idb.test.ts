/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { newCoverageDraft } from '../../lib/coverage';
import { redactSessionForStore } from '../../lib/redact-checkpoint';
import {
  clearSessionsForTests,
  deleteAllSessions,
  deleteExpiredSessions,
  deleteSession,
  loadAllSessions,
  loadSession,
  saveSession,
  SESSION_TTL_MS,
  sessionExpired,
  type PersistedSession,
} from '../../lib/session-store';
import { DEFAULT_SETTINGS, type CapturedEvent } from '../../lib/types';
import { redactCapturedEvent } from '../../lib/redact-checkpoint';

type Row = PersistedSession;
type Req<T> = {
  result: T;
  error: DOMException | null;
  onsuccess: ((ev?: unknown) => void) | null;
  onerror: ((ev?: unknown) => void) | null;
};

function request<T>(result: T): Req<T> {
  const req: Req<T> = {
    result,
    error: null,
    onsuccess: null,
    onerror: null,
  };
  queueMicrotask(() => req.onsuccess?.());
  return req;
}

function installFakeIndexedDB(opts?: { quotaOnce?: boolean }) {
  const data = new Map<number, Row>();
  let quotaOnce = Boolean(opts?.quotaOnce);
  const db = {
    objectStoreNames: { contains: (name: string) => name === 'sessions' },
    createObjectStore() {
      return {};
    },
    close() {},
    transaction() {
      return {
        objectStore() {
          return {
            put(row: Row) {
              if (quotaOnce) {
                quotaOnce = false;
                const err = new DOMException('quota', 'QuotaExceededError');
                const req = {
                  result: undefined,
                  error: err,
                  onsuccess: null as ((ev?: unknown) => void) | null,
                  onerror: null as ((ev?: unknown) => void) | null,
                };
                queueMicrotask(() => req.onerror?.());
                return req;
              }
              data.set(row.tabId, structuredClone(row));
              return request(undefined);
            },
            get(tabId: number) {
              return request(data.get(tabId));
            },
            getAll() {
              return request([...data.values()]);
            },
            delete(tabId: number) {
              data.delete(tabId);
              return request(undefined);
            },
            clear() {
              data.clear();
              return request(undefined);
            },
          };
        },
      };
    },
  };
  (globalThis as { indexedDB: unknown }).indexedDB = {
    open() {
      const req = {
        result: db,
        error: null,
        onupgradeneeded: null as ((ev?: unknown) => void) | null,
        onsuccess: null as ((ev?: unknown) => void) | null,
        onerror: null as ((ev?: unknown) => void) | null,
      };
      queueMicrotask(() => {
        req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
}

function sample(tabId: number, savedAt = Date.now()): PersistedSession {
  return {
    tabId,
    token: 'tok',
    eventName: 'qr-test',
    originPattern: 'https://example.com/*',
    coverage: newCoverageDraft(1, true),
    capNotice: null,
    lastCaptureAt: 0,
    events: [
      {
        kind: 'network',
        t: 1,
        method: 'POST',
        url: 'https://example.com/login?token=abc',
        status: 200,
        durationMs: 1,
        resourceType: 'fetch',
        requestHeaders: { Authorization: 'Bearer secret-token' },
        requestBody: '{"password":"hunter2"}',
      },
    ],
    bodies: [],
    networkBodyChars: 0,
    interrupted: false,
    videoWanted: false,
    savedAt,
  };
}

beforeEach(() => {
  installFakeIndexedDB();
});

afterEach(async () => {
  await deleteAllSessions();
  await clearSessionsForTests();
});

describe('session store persistence', () => {
  it('round-trips a checkpoint through IndexedDB', async () => {
    await saveSession(sample(3));
    await clearSessionsForTests();
    const loaded = await loadSession(3);
    expect(loaded?.token).toBe('tok');
    expect(await loadAllSessions()).toHaveLength(1);
    await deleteSession(3);
    expect(await loadSession(3)).toBeUndefined();
  });

  it('serializes overlapping save and delete', async () => {
    const first = saveSession(sample(4));
    const second = deleteSession(4);
    await Promise.all([first, second]);
    expect(await loadSession(4)).toBeUndefined();
  });

  it('drops expired checkpoints and keeps a fresh one', async () => {
    await saveSession(sample(5, Date.now() - SESSION_TTL_MS - 10));
    await saveSession(sample(6, Date.now()));
    expect(sessionExpired(sample(5, Date.now() - SESSION_TTL_MS - 10))).toBe(
      true,
    );
    expect(sessionExpired({ ...sample(5), savedAt: 0 })).toBe(true);
    const dropped = await deleteExpiredSessions();
    expect(dropped).toContain(5);
    expect(await loadSession(6)).toBeTruthy();
  });

  it('retries a quota failure with a smaller checkpoint', async () => {
    installFakeIndexedDB({ quotaOnce: true });
    const row = sample(7);
    row.events.push({
      kind: 'screenshot',
      t: 2,
      id: 's',
      mime: 'image/jpeg',
      dataUrl: 'data:image/jpeg;base64,xx',
    });
    row.bodies = [['k', { body: '{"ok":true}' }]];
    await saveSession(row);
    await clearSessionsForTests();
    const loaded = await loadSession(7);
    expect(loaded?.events.some((e) => e.kind === 'screenshot')).toBe(false);
    expect(loaded?.bodies).toEqual([]);
    expect(loaded?.coverage.truncated).toBe(true);
  });

  it('redacts secrets before a checkpoint is stored', () => {
    const redacted = redactSessionForStore(sample(8), {
      ...DEFAULT_SETTINGS,
      obfuscationEnabled: true,
    });
    const event = redacted.events[0];
    expect(event?.kind).toBe('network');
    if (event?.kind !== 'network') throw new Error('expected network');
    expect(event.requestHeaders?.Authorization).toBe('[REDACTED]');
    expect(event.requestBody).not.toContain('hunter2');
    expect(event.url).not.toContain('token=abc');
  });

  it('redacts console, error, click, navigation, env and stored bodies', () => {
    const settings = { ...DEFAULT_SETTINGS, obfuscationEnabled: true };
    const events: CapturedEvent[] = [
      {
        kind: 'console',
        t: 1,
        level: 'log',
        args: ['token: abcdef'],
        source: 'app.js',
        stack: 'token: abcdef',
      },
      {
        kind: 'error',
        t: 2,
        message: 'password=hunter2',
        stack: 'password=hunter2',
        source: 'app.js',
      },
      { kind: 'click', t: 3, selector: 'button', text: 'Pay ana@example.com' },
      {
        kind: 'keydown',
        t: 4,
        selector: 'input',
        inputType: 'password',
        key: 'a',
      },
      {
        kind: 'navigation',
        t: 5,
        url: 'https://example.com/?token=abc',
        title: 'Hi ana@example.com',
      },
      {
        kind: 'env',
        t: 6,
        userAgent: 'ua',
        viewport: [1, 1],
        dpr: 1,
        locale: 'en',
        timezone: 'UTC',
        url: 'https://example.com/?token=abc',
        title: 'Hi',
      },
      {
        kind: 'screenshot',
        t: 7,
        id: 's',
        mime: 'image/jpeg',
        dataUrl: 'data:image/jpeg;base64,xx',
      },
    ];
    for (const event of events) {
      redactCapturedEvent(event, settings);
    }
    const session = redactSessionForStore(
      {
        ...sample(9),
        events,
        bodies: [['k', { body: '{"password":"hunter2"}' }]],
      },
      settings,
    );
    expect(session.bodies[0]?.[1].body).not.toContain('hunter2');
  });
});
