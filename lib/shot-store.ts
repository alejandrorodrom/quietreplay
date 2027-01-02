/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import { nowMs } from './clock';
import type { CapturedEvent } from './types';

export type StoredShot = {
  key: string;
  tabId: number;
  token: string;
  id: string;
  t: number;
  mime: string;
  dataUrl: string;
  savedAt: number;
};

const DB_NAME = 'quietreplay-shots';
const STORE = 'shots';

function hasIdb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'key' });
        store.createIndex('tabId', 'tabId', { unique: false });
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

function shotKey(tabId: number, id: string): string {
  return `${tabId}:${id}`;
}

export async function saveShot(
  tabId: number,
  token: string,
  shot: Extract<CapturedEvent, { kind: 'screenshot' }>,
): Promise<void> {
  if (!hasIdb()) return;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const row: StoredShot = {
      key: shotKey(tabId, shot.id),
      tabId,
      token,
      id: shot.id,
      t: shot.t,
      mime: shot.mime,
      dataUrl: shot.dataUrl,
      savedAt: nowMs(),
    };
    await idbReq(tx.objectStore(STORE).put(row));
  } finally {
    db.close();
  }
}

export async function loadShotsForTab(
  tabId: number,
  token: string,
): Promise<Extract<CapturedEvent, { kind: 'screenshot' }>[]> {
  if (!hasIdb()) return [];
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readonly');
    const store = tx.objectStore(STORE);
    const index = store.indexNames.contains('tabId')
      ? store.index('tabId')
      : null;
    const rows = index
      ? ((await idbReq(index.getAll(tabId))) as StoredShot[])
      : ((await idbReq(store.getAll())) as StoredShot[]).filter(
          (row) => row.tabId === tabId,
        );
    return rows
      .filter((row) => row.token === token)
      .sort((a, b) => a.t - b.t)
      .map((row) => ({
        kind: 'screenshot' as const,
        t: row.t,
        id: row.id,
        mime: row.mime,
        dataUrl: row.dataUrl,
      }));
  } finally {
    db.close();
  }
}

export async function deleteShotsForTab(tabId: number): Promise<void> {
  if (!hasIdb()) return;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const rows = store.indexNames.contains('tabId')
      ? ((await idbReq(store.index('tabId').getAll(tabId))) as StoredShot[])
      : ((await idbReq(store.getAll())) as StoredShot[]).filter(
          (row) => row.tabId === tabId,
        );
    for (const row of rows) {
      await idbReq(store.delete(row.key));
    }
  } finally {
    db.close();
  }
}

export async function deleteAllShots(): Promise<void> {
  if (!hasIdb()) return;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    await idbReq(tx.objectStore(STORE).clear());
  } finally {
    db.close();
  }
}

/** Drop screenshots older than the recovery TTL. */
export async function deleteExpiredShots(
  now = nowMs(),
  ttlMs = 24 * 60 * 60 * 1000,
): Promise<void> {
  if (!hasIdb()) return;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const rows = (await idbReq(store.getAll())) as StoredShot[];
    for (const row of rows) {
      if (!row.savedAt || now - row.savedAt > ttlMs) {
        await idbReq(store.delete(row.key));
      }
    }
  } finally {
    db.close();
  }
}

/** Merge stored screenshots into a checkpoint event list, keeping time order. */
export function mergeShots(
  events: CapturedEvent[],
  shots: CapturedEvent[],
): CapturedEvent[] {
  if (!shots.length) return events;
  const seen = new Set(
    events
      .filter((event) => event.kind === 'screenshot')
      .map((event) => (event.kind === 'screenshot' ? event.id : '')),
  );
  const extra = shots.filter(
    (shot) => shot.kind === 'screenshot' && !seen.has(shot.id),
  );
  return [...events, ...extra].sort((a, b) => a.t - b.t);
}
