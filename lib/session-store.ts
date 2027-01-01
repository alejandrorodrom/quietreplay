/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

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
};

const DB_NAME = 'quietreplay';
const STORE = 'sessions';
const memory = new Map<number, PersistedSession>();

function hasIdb(): boolean {
  return typeof indexedDB !== 'undefined';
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

export async function saveSession(session: PersistedSession): Promise<void> {
  memory.set(session.tabId, session);
  if (!hasIdb()) return;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    await idbReq(tx.objectStore(STORE).put(session));
  } finally {
    db.close();
  }
}

export async function loadSession(
  tabId: number,
): Promise<PersistedSession | undefined> {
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
}

export async function loadAllSessions(): Promise<PersistedSession[]> {
  if (!hasIdb()) return [...memory.values()];
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readonly');
    const rows = await idbReq(tx.objectStore(STORE).getAll());
    return (rows as PersistedSession[]) ?? [];
  } finally {
    db.close();
  }
}

export async function deleteSession(tabId: number): Promise<void> {
  memory.delete(tabId);
  if (!hasIdb()) return;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    await idbReq(tx.objectStore(STORE).delete(tabId));
  } finally {
    db.close();
  }
}

export async function clearSessionsForTests(): Promise<void> {
  memory.clear();
}
