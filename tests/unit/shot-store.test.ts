/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  deleteAllShots,
  deleteExpiredShots,
  deleteShotsForTab,
  loadShotsForTab,
  mergeShots,
  saveShot,
} from '../../lib/shot-store';
import type { CapturedEvent } from '../../lib/types';

type ShotRow = {
  key: string;
  tabId: number;
  token: string;
  id: string;
  t: number;
  mime: string;
  dataUrl: string;
  savedAt: number;
};

function req<T>(result: T) {
  const request = {
    result,
    onsuccess: null as ((ev?: unknown) => void) | null,
    onerror: null as ((ev?: unknown) => void) | null,
  };
  queueMicrotask(() => request.onsuccess?.());
  return request;
}

function installFakeIndexedDB() {
  const data = new Map<string, ShotRow>();
  let hasStore = false;
  const storeApi = {
    indexNames: { contains: (name: string) => name === 'tabId' },
    put(row: ShotRow) {
      data.set(row.key, row);
      return req(undefined);
    },
    getAll() {
      return req([...data.values()]);
    },
    delete(key: string) {
      data.delete(key);
      return req(undefined);
    },
    clear() {
      data.clear();
      return req(undefined);
    },
    index() {
      return {
        getAll(tabId: number) {
          return req([...data.values()].filter((row) => row.tabId === tabId));
        },
      };
    },
    createIndex() {
      return {};
    },
  };
  const db = {
    objectStoreNames: { contains: (name: string) => hasStore && name === 'shots' },
    createObjectStore() {
      hasStore = true;
      return storeApi;
    },
    close() {},
    transaction() {
      return {
        objectStore() {
          return storeApi;
        },
      };
    },
  };
  (globalThis as { indexedDB: unknown }).indexedDB = {
    open() {
      const openReq = {
        result: db,
        error: null,
        onupgradeneeded: null as ((ev?: unknown) => void) | null,
        onsuccess: null as ((ev?: unknown) => void) | null,
        onerror: null as ((ev?: unknown) => void) | null,
      };
      queueMicrotask(() => {
        openReq.onupgradeneeded?.();
        openReq.onsuccess?.();
      });
      return openReq;
    },
  };
}

const shot = (
  id: string,
  t: number,
): Extract<CapturedEvent, { kind: 'screenshot' }> => ({
  kind: 'screenshot',
  t,
  id,
  mime: 'image/jpeg',
  dataUrl: `data:image/jpeg;base64,${id}`,
});

beforeEach(() => {
  installFakeIndexedDB();
});

afterEach(async () => {
  await deleteAllShots();
});

describe('shot store merge', () => {
  it('keeps existing shots and adds only missing ids', () => {
    const events: CapturedEvent[] = [shot('s-1', 1)];
    const shots: CapturedEvent[] = [shot('s-1', 1), shot('s-3', 3)];
    const merged = mergeShots(events, shots);
    expect(merged.filter((e) => e.kind === 'screenshot')).toHaveLength(2);
  });

  it('returns the original list when there are no stored shots', () => {
    const events: CapturedEvent[] = [{ kind: 'click', t: 1, selector: 'a' }];
    expect(mergeShots(events, [])).toBe(events);
  });
});

describe('shot store idb', () => {
  it('saves, loads, and deletes shots for a tab token', async () => {
    await saveShot(7, 'tok', shot('s-2', 2));
    await saveShot(7, 'tok', shot('s-1', 1));
    await saveShot(7, 'other', shot('s-9', 9));
    await saveShot(8, 'tok', shot('s-8', 8));
    const loaded = await loadShotsForTab(7, 'tok');
    expect(loaded.map((row) => row.id)).toEqual(['s-1', 's-2']);
    await deleteShotsForTab(7);
    expect(await loadShotsForTab(7, 'tok')).toEqual([]);
    expect((await loadShotsForTab(8, 'tok')).map((row) => row.id)).toEqual([
      's-8',
    ]);
    await deleteAllShots();
    expect(await loadShotsForTab(8, 'tok')).toEqual([]);
  });

  it('drops screenshots older than the recovery TTL', async () => {
    await saveShot(3, 'tok', shot('s-old', 1));
    await deleteExpiredShots(Date.now() + 1_000, 1);
    expect(await loadShotsForTab(3, 'tok')).toEqual([]);
  });

  it('no-ops when IndexedDB is missing', async () => {
    const previous = globalThis.indexedDB;
    // @ts-expect-error test removes the API
    delete globalThis.indexedDB;
    await saveShot(1, 'tok', shot('s-1', 1));
    expect(await loadShotsForTab(1, 'tok')).toEqual([]);
    await deleteShotsForTab(1);
    await deleteAllShots();
    globalThis.indexedDB = previous;
  });
});
