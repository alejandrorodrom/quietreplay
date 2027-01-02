/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  deleteLastExport,
  loadLastExport,
  purgeExpiredLastExport,
  loadReviewedExport,
  saveLastExport,
  saveReviewedExport,
} from '../../lib/last-export';

type Row = { filename: string; mime: string; bytes: ArrayBuffer };

function installFakeIndexedDB() {
  const data = new Map<string, Row>();
  const db = {
    objectStoreNames: { contains: (name: string) => name === 'last' },
    createObjectStore() {
      return {};
    },
    close() {},
    transaction() {
      return {
        objectStore() {
          return {
            put(row: Row, key: string) {
              data.set(key, row);
              const req = {
                result: undefined,
                onsuccess: null as ((ev?: unknown) => void) | null,
                onerror: null as ((ev?: unknown) => void) | null,
              };
              queueMicrotask(() => req.onsuccess?.());
              return req;
            },
            get(key: string) {
              const req = {
                result: data.get(key),
                onsuccess: null as ((ev?: unknown) => void) | null,
                onerror: null as ((ev?: unknown) => void) | null,
              };
              queueMicrotask(() => req.onsuccess?.());
              return req;
            },
            delete(key: string) {
              data.delete(key);
              const req = {
                result: undefined,
                onsuccess: null as ((ev?: unknown) => void) | null,
                onerror: null as ((ev?: unknown) => void) | null,
              };
              queueMicrotask(() => req.onsuccess?.());
              return req;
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

beforeEach(() => {
  installFakeIndexedDB();
});

afterEach(async () => {
  await deleteLastExport();
});

describe('last export store', () => {
  it('round-trips the just-saved ZIP for the viewer', async () => {
    const bytes = new TextEncoder().encode('zip-bytes').buffer;
    await saveLastExport({
      filename: 'quietreplay-page.zip',
      mime: 'application/zip',
      bytes,
    });
    const loaded = await loadLastExport();
    expect(loaded?.filename).toBe('quietreplay-page.zip');
    await deleteLastExport();
    expect(await loadLastExport()).toBeUndefined();
  });

  it('drops a stored ZIP after the TTL', async () => {
    await saveLastExport({
      filename: 'old.zip',
      mime: 'application/zip',
      bytes: new TextEncoder().encode('old').buffer,
      savedAt: 1_000,
    });
    expect(await loadLastExport(100, 2_000)).toBeUndefined();
  });

  it('treats a row without savedAt as expired', async () => {
    await saveLastExport({
      filename: 'undated.zip',
      mime: 'application/zip',
      bytes: new TextEncoder().encode('undated').buffer,
      savedAt: 0,
    });
    expect(await loadLastExport()).toBeUndefined();
  });

  it('purges an expired ZIP on service-worker start', async () => {
    await saveLastExport({
      filename: 'stale.zip',
      mime: 'application/zip',
      bytes: new TextEncoder().encode('stale').buffer,
      savedAt: 1,
    });
    await purgeExpiredLastExport(10, 100);
    expect(await loadLastExport()).toBeUndefined();
  });

  it('keeps the reviewed copy separate from the original ZIP', async () => {
    await saveLastExport({
      filename: 'original.zip',
      mime: 'application/zip',
      bytes: new TextEncoder().encode('original').buffer,
    });
    await saveReviewedExport({
      filename: 'reviewed.zip',
      mime: 'application/zip',
      bytes: new TextEncoder().encode('reviewed').buffer,
    });
    expect((await loadLastExport())?.filename).toBe('original.zip');
    expect((await loadReviewedExport())?.filename).toBe('reviewed.zip');
    await deleteLastExport();
    expect(await loadReviewedExport()).toBeUndefined();
  });
});

