/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

export type LastExport = {
  filename: string;
  mime: string;
  bytes: ArrayBuffer;
  savedAt?: number;
};

/** Default lifetime of the IndexedDB copy used by Open in viewer. */
export const LAST_EXPORT_TTL_MS = 24 * 60 * 60 * 1000;

const DB_NAME = 'quietreplay-export';
const STORE = 'last';
const KEY = 'current';

function hasIdb(): boolean {
  return typeof indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE);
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

export async function saveLastExport(row: LastExport): Promise<void> {
  if (!hasIdb()) return;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    await idbReq(
      tx.objectStore(STORE).put({ ...row, savedAt: row.savedAt ?? Date.now() }, KEY),
    );
  } finally {
    db.close();
  }
}

export async function loadLastExport(
  ttlMs = LAST_EXPORT_TTL_MS,
  now = Date.now(),
): Promise<LastExport | undefined> {
  if (!hasIdb()) return undefined;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readonly');
    const row = (await idbReq(tx.objectStore(STORE).get(KEY))) as
      | LastExport
      | undefined;
    if (!row) return undefined;
    if (row.savedAt && now - row.savedAt > ttlMs) {
      await deleteLastExport();
      return undefined;
    }
    return row;
  } finally {
    db.close();
  }
}

export async function deleteLastExport(): Promise<void> {
  if (!hasIdb()) return;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    await idbReq(tx.objectStore(STORE).delete(KEY));
  } finally {
    db.close();
  }
}
