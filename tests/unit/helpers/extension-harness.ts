/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DEFAULT_SETTINGS, SETTINGS_VERSION } from '../../../lib/types';
import { idbFaults, installFakeIndexedDb } from './fake-indexeddb';

export type ChromeHarness = {
  local: Map<string, unknown>;
  session: Map<string, unknown>;
  managed: Record<string, unknown>;
  tabs: Map<number, chrome.tabs.Tab>;
  messages: unknown[];
  downloads: unknown[];
  openedOptions: number;
  messageListeners: Array<
    (
      msg: unknown,
      sender: chrome.runtime.MessageSender,
      sendResponse: (value?: unknown) => void,
    ) => boolean | void
  >;
  tabUpdated: Array<(tabId: number, info: chrome.tabs.OnUpdatedInfo) => void>;
  tabRemoved: Array<(tabId: number) => void>;
  commands: Array<(command: string) => void>;
  suspend: Array<() => void>;
  storageChanged: Array<
    (changes: Record<string, chrome.storage.StorageChange>, area: string) => void
  >;
  failNotes: boolean;
  captureFail: boolean;
  offscreenOpen: boolean;
  videoPingOk: boolean;
  videoStopEmpty: boolean;
  downloadSearchThrow: boolean;
};

function area(store: Map<string, unknown>) {
  return {
    async get(keys?: string | string[] | Record<string, unknown> | null) {
      if (keys == null) {
        return Object.fromEntries(store.entries());
      }
      if (typeof keys === 'string') {
        return store.has(keys) ? { [keys]: store.get(keys) } : {};
      }
      if (Array.isArray(keys)) {
        const out: Record<string, unknown> = {};
        for (const key of keys) {
          if (store.has(key)) out[key] = store.get(key);
        }
        return out;
      }
      const out: Record<string, unknown> = { ...keys };
      for (const key of Object.keys(keys)) {
        if (store.has(key)) out[key] = store.get(key);
      }
      return out;
    },
    async set(items: Record<string, unknown>) {
      const changes: Record<string, chrome.storage.StorageChange> = {};
      for (const [key, value] of Object.entries(items)) {
        changes[key] = { oldValue: store.get(key), newValue: value };
        store.set(key, value);
      }
      for (const listener of harness.storageChanged) {
        listener(changes, store === harness.local ? 'local' : 'session');
      }
    },
    async remove(keys: string | string[]) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const key of list) store.delete(key);
    },
  };
}

export const harness: ChromeHarness = {
  local: new Map(),
  session: new Map(),
  managed: {},
  tabs: new Map(),
  messages: [],
  downloads: [],
  openedOptions: 0,
  messageListeners: [],
  tabUpdated: [],
  tabRemoved: [],
  commands: [],
  suspend: [],
  storageChanged: [],
  failNotes: false,
  captureFail: false,
  offscreenOpen: false,
  videoPingOk: true,
  videoStopEmpty: false,
  downloadSearchThrow: false,
};

export function resetHarness(): void {
  harness.local.clear();
  harness.session.clear();
  harness.managed = {};
  harness.tabs.clear();
  harness.messages = [];
  harness.downloads = [];
  harness.openedOptions = 0;
  harness.messageListeners = [];
  harness.tabUpdated = [];
  harness.tabRemoved = [];
  harness.commands = [];
  harness.suspend = [];
  harness.storageChanged = [];
  harness.failNotes = false;
  harness.captureFail = false;
  harness.offscreenOpen = false;
  harness.videoPingOk = true;
  harness.videoStopEmpty = false;
  harness.downloadSearchThrow = false;
  harness.tabs.set(1, {
    id: 1,
    index: 0,
    pinned: false,
    highlighted: true,
    windowId: 1,
    active: true,
    incognito: false,
    selected: true,
    discarded: false,
    autoDiscardable: true,
    groupId: -1,
    frozen: false,
    lastAccessed: Date.now(),
    url: 'https://example.com/app',
    title: 'App',
  });
  harness.local.set('quietreplay.settings', {
    ...DEFAULT_SETTINGS,
    settingsVersion: SETTINGS_VERSION,
    privacyChoiceMade: true,
    videoEnabled: false,
  });
}

export function installWxtStubs(): void {
  const g = globalThis as typeof globalThis & {
    defineBackground?: (fn: () => void) => () => void;
    defineUnlistedScript?: (fn: () => void) => () => void;
  };
  g.defineBackground = (fn) => {
    fn();
    return fn;
  };
  g.defineUnlistedScript = (fn) => {
    fn();
    return fn;
  };
}

export function installChromeMock(): void {
  resetHarness();
  installFakeIndexedDb();
  const chromeMock = {
    runtime: {
      id: 'quietreplay-test',
      lastError: undefined as { message: string } | undefined,
      getManifest: () => ({ version: '2.1.2' }),
      getURL: (path: string) =>
        `chrome-extension://quietreplay-test/${path.replace(/^\//, '')}`,
      getContexts: async () =>
        harness.offscreenOpen ? [{ contextType: 'OFFSCREEN_DOCUMENT' }] : [],
      sendMessage: async (msg: unknown) => {
        harness.messages.push(msg);
        const row = msg as { type?: string; target?: string };
        if (row?.target === 'offscreen' || row?.type?.startsWith('qr:video-')) {
          if (row.type === 'qr:video-ping') {
            return { ok: harness.videoPingOk };
          }
          if (row.type === 'qr:video-stop') {
            if (harness.videoStopEmpty) return { ok: true };
            return { ok: true, base64: 'AAAA', mimeType: 'video/webm' };
          }
          return { ok: true };
        }
        return dispatchMessage(msg, {
          id: 'quietreplay-test',
          url: 'chrome-extension://quietreplay-test/popup.html',
        });
      },
      openOptionsPage: async () => {
        harness.openedOptions += 1;
      },
      onMessage: {
        addListener(listener: ChromeHarness['messageListeners'][number]) {
          harness.messageListeners.push(listener);
        },
      },
      onSuspend: {
        addListener(listener: () => void) {
          harness.suspend.push(listener);
        },
      },
    },
    storage: {
      local: area(harness.local),
      session: {
      ...area(harness.session),
      async set(items: Record<string, unknown>) {
        if (
          harness.failNotes &&
          Object.keys(items).some((key) => key.startsWith('quietreplay.notes.'))
        ) {
          throw new Error('notes-write');
        }
        return area(harness.session).set(items);
      },
      async remove(keys: string | string[]) {
        const list = Array.isArray(keys) ? keys : [keys];
        if (
          harness.failNotes &&
          list.some((key) => key.startsWith('quietreplay.notes.'))
        ) {
          throw new Error('notes-remove');
        }
        return area(harness.session).remove(keys);
      },
    },
      managed: {
        async get() {
          return { ...harness.managed };
        },
      },
      onChanged: {
        addListener(listener: ChromeHarness['storageChanged'][number]) {
          harness.storageChanged.push(listener);
        },
      },
    },
    tabs: {
      async get(tabId: number) {
        const tab = harness.tabs.get(tabId);
        if (!tab) throw new Error('no tab');
        return tab;
      },
      async query() {
        return [...harness.tabs.values()].filter((tab) => tab.active);
      },
      async update(tabId: number, patch: chrome.tabs.UpdateProperties) {
        const tab = harness.tabs.get(tabId);
        if (!tab) throw new Error('no tab');
        Object.assign(tab, patch);
        return tab;
      },
      async create(opts: { url?: string }) {
        harness.messages.push({ type: 'tabs.create', url: opts.url });
        return harness.tabs.get(1);
      },
      async captureVisibleTab() {
        if (harness.captureFail) throw new Error('capture-failed');
        return 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAQEBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkd/4HG/4QBCwgJCBBYAQAAIf8A/wAALCAAAAABAAEBAQEBAQEBAQEAAAIBAwQFBgcICQoLDA0ODxAREhMUFRYXGBkd/4QAAv/EABIQAXABAQEBAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxD/APk=';
      },
      onUpdated: {
        addListener(listener: ChromeHarness['tabUpdated'][number]) {
          harness.tabUpdated.push(listener);
        },
      },
      onRemoved: {
        addListener(listener: ChromeHarness['tabRemoved'][number]) {
          harness.tabRemoved.push(listener);
        },
      },
    },
    scripting: {
      async executeScript(opts: {
        func?: (...args: unknown[]) => unknown;
        args?: unknown[];
      }) {
        if (typeof opts.func === 'function') {
          try {
            const result = opts.args ? opts.func(...opts.args) : opts.func();
            return [{ frameId: 0, result }];
          } catch {
            return [{ frameId: 0, result: undefined }];
          }
        }
        return [{ frameId: 0, result: undefined }];
      },
    },
    permissions: {
      async contains() {
        return true;
      },
      async request() {
        return true;
      },
    },
    action: {
      async setBadgeText() {},
      async setBadgeBackgroundColor() {},
      async setBadgeTextColor() {},
      async openPopup() {},
    },
    downloads: {
      async download(opts: unknown) {
        harness.downloads.push(opts);
        return 42;
      },
      async search() {
        if (harness.downloadSearchThrow) throw new Error('download-search');
        return [{ id: 42, state: 'complete' }];
      },
      async removeFile() {},
      async erase() {},
      async show() {},
    },
    windows: {
      async update() {
        return {};
      },
    },
    commands: {
      onCommand: {
        addListener(listener: (command: string) => void) {
          harness.commands.push(listener);
        },
      },
    },
    offscreen: {
      async createDocument() {},
      async closeDocument() {},
    },
    tabCapture: {
      async getMediaStreamId() {
        return 'stream-1';
      },
    },
    i18n: {
      getUILanguage: () => 'en-US',
    },
  };
  (globalThis as { chrome: unknown }).chrome = chromeMock;
}

export async function dispatchMessage(
  msg: unknown,
  sender: chrome.runtime.MessageSender,
): Promise<unknown> {
  const listeners = [...harness.messageListeners];
  if (!listeners.length) return undefined;
  return await new Promise((resolve) => {
    let settled = false;
    const sendResponse = (value?: unknown) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    let asyncReply = false;
    for (const listener of listeners) {
      const keep = listener(msg, sender, sendResponse);
      if (keep === true) asyncReply = true;
    }
    if (!asyncReply && !settled) {
      settled = true;
      resolve(undefined);
    }
    setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(undefined);
      }
    }, 5000);
  });
}

export function loadExtensionHtml(rel: string): void {
  const html = readFileSync(resolve(rel), 'utf8');
  const body = html.match(/<body[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html;
  document.body.innerHTML = body.replace(
    /<script\b[^>]*>[\s\S]*?<\/script>/gi,
    '',
  );
}

export async function waitForStatus(
  expected?: string,
): Promise<{ status: string; [key: string]: unknown }> {
  for (let i = 0; i < 80; i++) {
    const status = (await dispatchMessage(
      { type: 'qr:get-status', tabId: 1 },
      { id: 'quietreplay-test' },
    )) as { status?: string; [key: string]: unknown } | undefined;
    if (status?.status && (!expected || status.status === expected)) {
      return status as { status: string; [key: string]: unknown };
    }
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`status did not become ${expected ?? 'ready'}`);
}

export async function bootBackground(
  seed?: () => void | Promise<void>,
): Promise<void> {
  installWxtStubs();
  installChromeMock();
  await seed?.();
  await import('../../../entrypoints/background');
  await waitForStatus();
}

export function pageSender(tabId = 1): chrome.runtime.MessageSender {
  return {
    id: 'quietreplay-test',
    tab: harness.tabs.get(tabId),
    url: harness.tabs.get(tabId)?.url,
    frameId: 0,
  };
}

export { idbFaults };

export function armedToken(): string | undefined {
  const session = harness.session.get('quietreplay.armed') as
    | Record<string, { token: string }>
    | undefined;
  return session?.['1']?.token;
}
