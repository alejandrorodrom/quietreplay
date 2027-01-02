/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import { nowMs } from './clock';
import type { CapKind, CoverageDraft } from './coverage';
import type { CapturedEvent } from './types';

export type StoredBody = {
  body: string;
  encoding?: 'base64';
  size?: number;
};

export type PersistedSession = {
  tabId: number;
  token: string;
  eventName: string;
  originPattern?: string;
  coverage: CoverageDraft;
  capNotice: CapKind | null;
  lastCaptureAt: number;
  events: CapturedEvent[];
  bodies: [string, StoredBody][];
  networkBodyChars: number;
  interrupted: boolean;
  videoWanted: boolean;
  /** Epoch ms when this checkpoint was last written. */
  savedAt: number;
  handshakeNonce?: string;
};

const DB_NAME = 'quietreplay';
const STORE = 'sessions';
/** Checkpoints older than this are treated as orphans. */
export const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const memory = new Map<number, PersistedSession>();
let chain: Promise<unknown> = Promise.resolve();

function hasIdb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function enqueue<T>(op: () => Promise<T>): Promise<T> {
  const run = chain.then(op, op);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'tabId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('idb-open'));
  });
}

function idbReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('idb-req'));
  });
}

function isQuotaError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const name = 'name' in err ? String((err as { name: unknown }).name) : '';
  const message =
    'message' in err ? String((err as { message: unknown }).message) : '';
  return (
    name === 'QuotaExceededError' ||
    name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
    /quota/i.test(message)
  );
}

function shrinkForQuota(session: PersistedSession): PersistedSession {
  const hadScreenshots = session.events.some((e) => e.kind === 'screenshot');
  const events = session.events.filter((e) => e.kind !== 'screenshot');
  const dropped =
    session.coverage.dropped === 'start'
      ? 'start'
      : hadScreenshots
        ? 'screenshots'
        : (session.coverage.dropped ?? 'bodies');
  return {
    ...session,
    events,
    bodies: [],
    networkBodyChars: 0,
    coverage: {
      ...session.coverage,
      truncated: true,
      dropped,
      cap: session.coverage.cap ?? 'bodies',
    },
  };
}

export type SaveSessionResult = {
  ok: boolean;
  shrunk: boolean;
  quota: boolean;
};

export function sessionExpired(
  session: PersistedSession,
  now = nowMs(),
  ttlMs = SESSION_TTL_MS,
): boolean {
  if (!session.savedAt) return true;
  return now - session.savedAt > ttlMs;
}

async function putSession(session: PersistedSession): Promise<void> {
  if (!hasIdb()) return;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    await idbReq(tx.objectStore(STORE).put(session));
  } finally {
    db.close();
  }
}

export async function saveSession(
  session: PersistedSession,
): Promise<SaveSessionResult> {
  return enqueue(async () => {
    const row = { ...session, savedAt: session.savedAt || nowMs() };
    memory.set(row.tabId, row);
    try {
      await putSession(row);
      return { ok: true, shrunk: false, quota: false };
    } catch (err) {
      if (!isQuotaError(err)) {
        return { ok: false, shrunk: false, quota: false };
      }
      const shrunk = shrinkForQuota(row);
      memory.set(shrunk.tabId, shrunk);
      try {
        await putSession(shrunk);
        return { ok: true, shrunk: true, quota: true };
      } catch {
        /* quota still exceeded: keep the in-memory copy */
        return { ok: false, shrunk: true, quota: true };
      }
    }
  });
}

export async function loadSession(
  tabId: number,
): Promise<PersistedSession | undefined> {
  return enqueue(async () => {
    if (memory.has(tabId)) return memory.get(tabId);
    if (!hasIdb()) return undefined;
    const db = await openDb();
    try {
      const tx = db.transaction(STORE, 'readonly');
      const row = await idbReq(tx.objectStore(STORE).get(tabId));
      return (row as PersistedSession | undefined) ?? undefined;
    } finally {
      db.close();
    }
  });
}

export async function loadAllSessions(): Promise<PersistedSession[]> {
  return enqueue(async () => {
    if (!hasIdb()) return [...memory.values()];
    const db = await openDb();
    try {
      const tx = db.transaction(STORE, 'readonly');
      const rows = await idbReq(tx.objectStore(STORE).getAll());
      return (rows as PersistedSession[]) ?? [];
    } finally {
      db.close();
    }
  });
}

export async function deleteSession(tabId: number): Promise<void> {
  return enqueue(async () => {
    memory.delete(tabId);
    if (!hasIdb()) return;
    const db = await openDb();
    try {
      const tx = db.transaction(STORE, 'readwrite');
      await idbReq(tx.objectStore(STORE).delete(tabId));
    } finally {
      db.close();
    }
  });
}

export async function deleteAllSessions(): Promise<void> {
  return enqueue(async () => {
    memory.clear();
    if (!hasIdb()) return;
    const db = await openDb();
    try {
      const tx = db.transaction(STORE, 'readwrite');
      await idbReq(tx.objectStore(STORE).clear());
    } finally {
      db.close();
    }
  });
}

export async function deleteExpiredSessions(
  now = nowMs(),
  ttlMs = SESSION_TTL_MS,
): Promise<number[]> {
  const rows = await loadAllSessions();
  const dropped: number[] = [];
  for (const row of rows) {
    if (!sessionExpired(row, now, ttlMs)) continue;
    dropped.push(row.tabId);
    await deleteSession(row.tabId);
  }
  return dropped;
}

export async function clearSessionsForTests(): Promise<void> {
  memory.clear();
  chain = Promise.resolve();
}
