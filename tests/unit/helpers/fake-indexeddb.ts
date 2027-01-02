/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

type Row = unknown;

type StoreState = {
  keyPath?: string;
  rows: Map<string, Row>;
  indexes: Map<string, string>;
};

type DbState = {
  stores: Map<string, StoreState>;
};

const databases = new Map<string, DbState>();

export const idbFaults = {
  put: null as null | 'quota' | 'write',
};

export function resetIdbFaults(): void {
  idbFaults.put = null;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function keyOf(value: unknown): string {
  return String(value);
}

function makeRequest<T>(run: () => T): IDBRequest<T> {
  const req = {
    result: undefined as unknown as T,
    error: null as DOMException | null,
    onsuccess: null as ((ev?: unknown) => void) | null,
    onerror: null as ((ev?: unknown) => void) | null,
  };
  queueMicrotask(() => {
    try {
      req.result = run();
      req.onsuccess?.();
    } catch (err) {
      req.error = err instanceof DOMException ? err : new DOMException(String(err));
      req.onerror?.();
    }
  });
  return req as unknown as IDBRequest<T>;
}

function storeApi(state: StoreState) {
  return {
    indexNames: {
      contains: (name: string) => state.indexes.has(name),
    },
    createIndex(name: string, keyPath: string) {
      state.indexes.set(name, keyPath);
      return {};
    },
    put(value: Row, key?: IDBValidKey) {
      const resolved =
        key != null
          ? keyOf(key)
          : state.keyPath
            ? keyOf((value as Record<string, unknown>)[state.keyPath])
            : '';
      return makeRequest(() => {
        if (idbFaults.put === 'quota') {
          throw new DOMException('quota exceeded', 'QuotaExceededError');
        }
        if (idbFaults.put === 'write') {
          throw new Error('idb-write');
        }
        state.rows.set(resolved, clone(value));
        return resolved;
      });
    },
    get(key: IDBValidKey) {
      return makeRequest(() => {
        const row = state.rows.get(keyOf(key));
        return row == null ? undefined : clone(row);
      });
    },
    getAll() {
      return makeRequest(() => [...state.rows.values()].map((row) => clone(row)));
    },
    delete(key: IDBValidKey) {
      state.rows.delete(keyOf(key));
      return makeRequest(() => undefined);
    },
    clear() {
      state.rows.clear();
      return makeRequest(() => undefined);
    },
    index(name: string) {
      const keyPath = state.indexes.get(name);
      return {
        getAll(query?: IDBValidKey) {
          return makeRequest(() => {
            const rows = [...state.rows.values()];
            if (query == null || !keyPath) return rows.map((row) => clone(row));
            return rows
              .filter(
                (row) =>
                  keyOf((row as Record<string, unknown>)[keyPath]) === keyOf(query),
              )
              .map((row) => clone(row));
          });
        },
      };
    },
  };
}

function dbApi(state: DbState) {
  return {
    objectStoreNames: {
      contains: (name: string) => state.stores.has(name),
    },
    createObjectStore(name: string, opts?: { keyPath?: string }) {
      const store: StoreState = {
        keyPath: opts?.keyPath,
        rows: new Map(),
        indexes: new Map(),
      };
      state.stores.set(name, store);
      return storeApi(store);
    },
    transaction(storeName: string | string[]) {
      const name = Array.isArray(storeName) ? storeName[0]! : storeName;
      const store = state.stores.get(name);
      if (!store) throw new Error(`missing store ${name}`);
      return {
        objectStore() {
          return storeApi(store);
        },
      };
    },
    close() {},
  };
}

export function resetFakeIndexedDb(): void {
  databases.clear();
  resetIdbFaults();
}

export function installFakeIndexedDb(): void {
  resetFakeIndexedDb();
  const indexedDB = {
    open(name: string) {
      const req = {
        result: undefined as unknown,
        error: null as DOMException | null,
        onupgradeneeded: null as ((ev?: unknown) => void) | null,
        onsuccess: null as ((ev?: unknown) => void) | null,
        onerror: null as ((ev?: unknown) => void) | null,
      };
      queueMicrotask(() => {
        let state = databases.get(name);
        const created = !state;
        if (!state) {
          state = { stores: new Map() };
          databases.set(name, state);
        }
        const db = dbApi(state);
        req.result = db;
        if (created) req.onupgradeneeded?.();
        req.onsuccess?.();
      });
      return req;
    },
  };
  Object.defineProperty(globalThis, 'indexedDB', {
    configurable: true,
    writable: true,
    value: indexedDB,
  });
}
