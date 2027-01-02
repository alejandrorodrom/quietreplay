/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import { nowMs } from './clock';

export type LastExport = {
  filename: string;
  mime: string;
  bytes: ArrayBuffer;
  savedAt?: number;
  sourceFilename?: string;
  sourceSha256?: string;
};

/** Default lifetime of the IndexedDB copy used by Open in viewer. */
export const LAST_EXPORT_TTL_MS = 24 * 60 * 60 * 1000;

const DB_NAME = 'quietreplay-export';
const STORE = 'last';
const KEY = 'current';
const REVIEWED_KEY = 'reviewed';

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
      tx.objectStore(STORE).put(
        { ...row, savedAt: typeof row.savedAt === 'number' ? row.savedAt : nowMs() },
        KEY,
      ),
    );
  } finally {
    db.close();
  }
}

export async function loadLastExport(
  ttlMs = LAST_EXPORT_TTL_MS,
  now = nowMs(),
): Promise<LastExport | undefined> {
  if (!hasIdb()) return undefined;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readonly');
    const row = (await idbReq(tx.objectStore(STORE).get(KEY))) as
      | LastExport
      | undefined;
    if (!row) return undefined;
    if (!row.savedAt || now - row.savedAt > ttlMs) {
      await deleteLastExport();
      return undefined;
    }
    return row;
  } finally {
    db.close();
  }
}

/** Drop the last ZIP if it is past its TTL. Safe to call on service-worker start. */
export async function purgeExpiredLastExport(
  ttlMs = LAST_EXPORT_TTL_MS,
  now = nowMs(),
): Promise<void> {
  await loadLastExport(ttlMs, now);
}

export async function deleteLastExport(): Promise<void> {
  if (!hasIdb()) return;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    await idbReq(tx.objectStore(STORE).delete(KEY));
    await idbReq(tx.objectStore(STORE).delete(REVIEWED_KEY));
  } finally {
    db.close();
  }
}

export async function saveReviewedExport(row: LastExport): Promise<void> {
  if (!hasIdb()) return;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    await idbReq(
      tx.objectStore(STORE).put(
        { ...row, savedAt: typeof row.savedAt === 'number' ? row.savedAt : nowMs() },
        REVIEWED_KEY,
      ),
    );
  } finally {
    db.close();
  }
}

export async function loadReviewedExport(
  ttlMs = LAST_EXPORT_TTL_MS,
  now = nowMs(),
): Promise<LastExport | undefined> {
  if (!hasIdb()) return undefined;
  const db = await openDb();
  try {
    const tx = db.transaction(STORE, 'readonly');
    const row = (await idbReq(tx.objectStore(STORE).get(REVIEWED_KEY))) as
      | LastExport
      | undefined;
    if (!row) return undefined;
    if (!row.savedAt || now - row.savedAt > ttlMs) return undefined;
    return row;
  } finally {
    db.close();
  }
}
