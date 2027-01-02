/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import { base64ToBlob } from '../lib/binary';
import { CircularBuffer } from '../lib/buffer';
import {
  durableNotes,
  mergeCheckpointEvents,
  notesForTab,
  restoreBufferFromCheckpoint,
  type NotesBackup,
} from '../lib/checkpoint-notes';
import { EventGate } from '../lib/event-gate';
import {
  forgetNetworkBody,
  lookupNetworkBody,
  recordCapturedEvent,
  type CaptureRecordState,
} from '../lib/capture-record';
import {
  markBridgeAttached,
  markBridgeDetached,
  markDeniedOrigin,
  markCheckpointTail,
  markInterrupted,
  markVideoLost,
  newCoverageDraft,
  serializeCoverage,
  type CapKind,
  type CoverageDraft,
  type StopReason,
} from '../lib/coverage';
import {
  defaultZipFilename,
  hostFromUrl,
  sanitizeZipFilename,
} from '../lib/filename';
import { deleteLastExport, saveLastExport } from '../lib/last-export';
import {
  redactCapturedEvent,
  redactSessionForStore,
} from '../lib/redact-checkpoint';
import { ensureSettings, saveSettings } from '../lib/settings';
import { resolveIncludeVideo, saveNotices } from '../lib/save-options';
import {
  deleteExpiredSessions,
  deleteSession,
  loadAllSessions,
  saveSession,
  sessionExpired,
  type PersistedSession,
} from '../lib/session-store';
import type { Settings, TabStatus } from '../lib/types';
import { buildZipBlob } from '../lib/zip';

type TabState = CaptureRecordState & {
  status: TabStatus;
  eventName: string;
  lastCaptureAt: number;
  originPattern?: string;
  coverage: CoverageDraft;
  capNotice: CapKind | null;
  handshakeNonce: string;
  stopReason: StopReason;
  checkpointIssue: 'quota' | 'write' | null;
};

type PersistedArm = {
  token: string;
  eventName: string;
  originPattern?: string;
  coverage?: CoverageDraft;
  capNotice?: CapKind | null;
  handshakeNonce?: string;
};

const ARMED_KEY = 'quietreplay.armed';
const NOTES_KEY = 'quietreplay.notes';
const NOTICE_KEY = 'quietreplay.lastSaveNotice';
const LAST_SAVE_KEY = 'quietreplay.lastSave';
const VIDEO_KEY = 'quietreplay.video';
const eventGate = new EventGate<{
  msg: {
    event?: Record<string, unknown> & { kind?: string; token?: string };
  };
  sender: chrome.runtime.MessageSender;
}>();
let restoreReady: Promise<void> = Promise.resolve();
const tabs = new Map<number, TabState>();
let settingsCache: Settings | null = null;
const reinjecting = new Set<number>();
/** Whether offscreen MediaRecorder is currently capturing the tab. */
let videoActive = false;
/** Tab that owns the offscreen capture. One recording at a time. */
let videoTabId: number | null = null;
let lastVideoError: string | null = null;
const persistTimers = new Map<number, ReturnType<typeof setTimeout>>();
const PERSIST_WAIT_MS = 1500;

type LastSave = {
  filename: string;
  folder: string;
  downloadId: number | null;
  hidingOff: boolean;
  tabClosed: boolean;
  recovered: boolean;
  notices: string[];
};

const BLUR_STYLE_ID = 'quietreplay-blur-style';

function randomToken(): string {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function getSettings(): Promise<Settings> {
  if (!settingsCache) settingsCache = await ensureSettings();
  return settingsCache;
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes['quietreplay.settings']) {
    settingsCache = changes['quietreplay.settings'].newValue as Settings;
  }
});

async function readNotesBackup(): Promise<Record<string, NotesBackup>> {
  const data = await chrome.storage.session.get(NOTES_KEY);
  return (data[NOTES_KEY] ?? {}) as Record<string, NotesBackup>;
}

async function persistNotes(tabId: number) {
  const st = tabs.get(tabId);
  if (!st || st.status === 'idle') return;
  const settings = await getSettings();
  if (tabs.get(tabId) !== st) return;
  const payload = await readNotesBackup();
  payload[String(tabId)] = {
    token: st.token,
    savedAt: Date.now(),
    events: durableNotes(st.buffer.snapshot()).map((event) =>
      redactCapturedEvent(event, settings),
    ),
  };
  try {
    await chrome.storage.session.set({ [NOTES_KEY]: payload });
  } catch {
    /* session quota: IndexedDB checkpoint still runs */
  }
}

async function deleteNotes(tabId: number) {
  const payload = await readNotesBackup();
  if (!(String(tabId) in payload)) return;
  delete payload[String(tabId)];
  await chrome.storage.session.set({ [NOTES_KEY]: payload });
}

async function persistArmed() {
  const payload: Record<string, PersistedArm> = {};
  for (const [tabId, st] of tabs) {
    if (st.status === 'idle') continue;
    payload[String(tabId)] = {
      token: st.token,
      eventName: st.eventName,
      originPattern: st.originPattern,
      coverage: st.coverage,
      capNotice: st.capNotice,
      handshakeNonce: st.handshakeNonce,
    };
  }
  await chrome.storage.session.set({ [ARMED_KEY]: payload });
}

async function persistVideoMeta() {
  await chrome.storage.session.set({
    [VIDEO_KEY]: { videoActive, videoTabId, lastVideoError },
  });
}

function schedulePersist(tabId: number) {
  if (persistTimers.has(tabId)) return;
  persistTimers.set(
    tabId,
    setTimeout(() => {
      persistTimers.delete(tabId);
      void persistSession(tabId);
    }, PERSIST_WAIT_MS),
  );
}

async function flushPersist(tabId: number) {
  const prev = persistTimers.get(tabId);
  if (prev) {
    clearTimeout(prev);
    persistTimers.delete(tabId);
  }
  await persistSession(tabId);
  await persistNotes(tabId);
}

async function persistSession(tabId: number) {
  const st = tabs.get(tabId);
  if (!st || st.status === 'idle') return;
  const settings = await getSettings();
  if (tabs.get(tabId) !== st) return;
  const session = redactSessionForStore(
    {
      tabId,
      token: st.token,
      eventName: st.eventName,
      originPattern: st.originPattern,
      coverage: st.coverage,
      capNotice: st.capNotice,
      lastCaptureAt: st.lastCaptureAt,
      events: st.buffer.snapshot(),
      bodies: [...st.networkBodies.entries()],
      networkBodyChars: st.networkBodyChars,
      interrupted: st.coverage.interrupted,
      videoWanted: videoTabId === tabId,
      savedAt: Date.now(),
      handshakeNonce: st.handshakeNonce,
    },
    settings,
  );
  try {
    if (tabs.get(tabId) !== st) return;
    const result = await saveSession(session);
    if (tabs.get(tabId) !== st) {
      await deleteSession(tabId);
      await deleteNotes(tabId);
      return;
    }
    void persistNotes(tabId);
    if (!result.ok) {
      st.checkpointIssue = result.quota ? 'quota' : 'write';
      void setBadge(tabId, st.status);
    } else if (result.shrunk) {
      st.checkpointIssue = 'quota';
      st.coverage.truncated = true;
      if (st.coverage.dropped !== 'start') {
        st.coverage.dropped = 'screenshots';
      }
      void setBadge(tabId, st.status);
    } else {
      st.checkpointIssue = null;
    }
  } catch {
    if (tabs.get(tabId) === st) {
      st.checkpointIssue = 'write';
      void setBadge(tabId, st.status);
    }
  }
}

function originPatternForUrl(url: string): string | undefined {
  try {
    if (!/^https?:/i.test(url)) return undefined;
    return `${new URL(url).origin}/*`;
  } catch {
    return undefined;
  }
}

/** Drop stale arms when the tab is gone or no longer matches the stored origin. */
async function tabStillMatchesArm(
  tabId: number,
  originPattern: string | undefined,
): Promise<boolean> {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab.url) return false;
    const current = originPatternForUrl(tab.url);
    if (!current) return false;
    if (originPattern && current !== originPattern) return false;
    return true;
  } catch {
    return false;
  }
}

async function exportCheckpoint(
  stored: PersistedSession,
  stopReason: StopReason,
): Promise<boolean> {
  const settings = await getSettings();
  const events = stored.events.slice();
  for (const e of events) {
    if (e.kind !== 'network') continue;
    const saved = lookupNetworkBody(stored.bodies, e);
    if (saved) {
      e.responseBody = saved.body;
      if (saved.encoding) e.responseEncoding = saved.encoding;
    }
  }
  if (stored.videoWanted) markVideoLost(stored.coverage);
  markCheckpointTail(stored.coverage);
  const coverage = serializeCoverage(stored.coverage, {
    stoppedAt: Date.now(),
    stopReason,
    videoIncluded: false,
    hidingEnabled: settings.obfuscationEnabled,
  });
  try {
    const { blob, filename: autoName } = await buildZipBlob(events, settings, {
      extensionVersion: chrome.runtime.getManifest().version,
      videoBlob: null,
      extensionId: chrome.runtime.id,
      coverage,
    });
    const filename = autoName;
    const folder =
      settings.downloadSubfolder.replace(/[/\\]/g, '') || 'quietreplay';
    const buffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
    const dataUrl = `data:application/zip;base64,${btoa(binary)}`;
    const downloadId = await chrome.downloads.download({
      url: dataUrl,
      filename: `${folder}/${filename}`,
      saveAs: false,
    });
    try {
      await saveLastExport({
        filename,
        mime: 'application/zip',
        bytes: buffer,
      });
    } catch {
      /* viewer can still open the downloaded file */
    }
    await rememberLastSave({
      filename,
      folder,
      downloadId: typeof downloadId === 'number' ? downloadId : null,
      hidingOff: !settings.obfuscationEnabled,
      tabClosed: stopReason === 'tab-closed',
      recovered: true,
      notices: saveNotices({
        hidingEnabled: settings.obfuscationEnabled,
        videoIncluded: false,
        videoWasRecording: stored.videoWanted,
        hasHar: events.some((e) => e.kind === 'network'),
      }),
    });
    return typeof downloadId === 'number';
  } catch {
    /* download can fail if the browser is shutting down */
    return false;
  }
}

async function restoreArmed() {
  await deleteExpiredSessions();
  const data = await chrome.storage.session.get([ARMED_KEY, VIDEO_KEY]);
  const payload = (data[ARMED_KEY] ?? {}) as Record<string, PersistedArm>;
  const videoMeta = data[VIDEO_KEY] as
    | { videoActive?: boolean; videoTabId?: number | null; lastVideoError?: string | null }
    | undefined;
  if (videoMeta?.videoActive && typeof videoMeta.videoTabId === 'number') {
    try {
      const ping = (await chrome.runtime.sendMessage({
        type: 'qr:video-ping',
        target: 'offscreen',
      })) as { ok?: boolean } | undefined;
      if (ping?.ok) {
        videoActive = true;
        videoTabId = videoMeta.videoTabId;
      }
    } catch {
      videoActive = false;
      videoTabId = null;
    }
  }
  lastVideoError = videoMeta?.lastVideoError ?? null;

  const storedSessions = await loadAllSessions();
  const byTab = new Map(storedSessions.map((row) => [row.tabId, row]));
  const notesBackup = await readNotesBackup();

  // Browser restart clears chrome.storage.session. Leftover IndexedDB rows
  // must not reattach to a reused tabId.
  if (Object.keys(payload).length === 0) {
    for (const row of storedSessions) {
      if (sessionExpired(row)) {
        await deleteSession(row.tabId);
        await deleteNotes(row.tabId);
        continue;
      }
      const saved = await exportCheckpoint(row, 'interrupted');
      if (saved) {
        await deleteSession(row.tabId);
        await deleteNotes(row.tabId);
      }
    }
    return;
  }

  let changed = false;
  const ids = new Set([
    ...Object.keys(payload).map(Number),
    ...storedSessions.map((row) => row.tabId),
  ]);
  for (const tabId of ids) {
    if (!Number.isFinite(tabId) || tabs.has(tabId)) continue;
    const meta = payload[String(tabId)];
    const stored = byTab.get(tabId);
    if (stored && meta && stored.token !== meta.token) {
      changed = true;
      await deleteSession(tabId);
      await deleteNotes(tabId);
      continue;
    }
    if (stored && sessionExpired(stored)) {
      changed = true;
      await deleteSession(tabId);
      await deleteNotes(tabId);
      continue;
    }
    const originPattern = stored?.originPattern ?? meta?.originPattern;
    const ok = await tabStillMatchesArm(tabId, originPattern);
    if (!ok) {
      changed = true;
      const token = stored?.token ?? meta?.token ?? '';
      const events = mergeCheckpointEvents(
        stored?.events ?? [],
        notesForTab(notesBackup, tabId, token),
      );
      if (stored && (events.length > 0 || stored.bodies.length > 0)) {
        let tabGone = false;
        try {
          await chrome.tabs.get(tabId);
        } catch {
          tabGone = true;
        }
        const saved = await exportCheckpoint(
          { ...stored, events },
          tabGone ? 'tab-closed' : 'navigated',
        );
        if (!saved) continue;
      }
      await deleteSession(tabId);
      await deleteNotes(tabId);
      continue;
    }
    if (!meta && stored) {
      // Armed metadata is gone but the tab still matches: keep the checkpoint
      // only when the token still belongs to this browser session.
      changed = true;
      const events = mergeCheckpointEvents(
        stored.events,
        notesForTab(notesBackup, tabId, stored.token),
      );
      const saved = await exportCheckpoint({ ...stored, events }, 'interrupted');
      if (saved) {
        await deleteSession(tabId);
        await deleteNotes(tabId);
      }
      continue;
    }
    const coverage =
      stored?.coverage ?? meta?.coverage ?? newCoverageDraft(Date.now(), true);
    if (!coverage.interruptedAt) coverage.interruptedAt = null;
    markInterrupted(coverage);
    markBridgeDetached(coverage, Date.now());
    const token = stored?.token ?? meta?.token ?? randomToken();
    const mergedEvents = mergeCheckpointEvents(
      stored?.events ?? [],
      notesForTab(notesBackup, tabId, token),
    );
    if (mergedEvents.length === 0) {
      coverage.truncated = true;
      if (!coverage.dropped) coverage.dropped = 'start';
    } else {
      markCheckpointTail(coverage);
    }
    if ((stored?.videoWanted || videoMeta?.videoTabId === tabId) && videoTabId !== tabId) {
      markVideoLost(coverage);
    }
    const buffer = restoreBufferFromCheckpoint(mergedEvents);
    tabs.set(tabId, {
      status: 'armed',
      buffer,
      token,
      eventName: stored?.eventName ?? meta?.eventName ?? `qr-${randomToken().slice(0, 12)}`,
      lastCaptureAt: stored?.lastCaptureAt ?? 0,
      networkBodies: new Map(stored?.bodies ?? []),
      networkBodyChars: stored?.networkBodyChars ?? 0,
      originPattern,
      coverage,
      capNotice: stored?.capNotice ?? meta?.capNotice ?? null,
      handshakeNonce:
        stored?.handshakeNonce ?? meta?.handshakeNonce ?? randomToken(),
      stopReason: 'user',
      checkpointIssue: null,
    });
    reapplyBadge(tabId);
    const restored = tabs.get(tabId)!;
    void (async () => {
      await stopPageHooks(tabId);
      await injectCapture(tabId, restored);
    })();
    void persistSession(tabId);
    void persistNotes(tabId);
  }
  if (changed) await persistArmed();
}

async function setBadge(tabId: number, status: TabStatus) {
  const st = tabs.get(tabId);
  const map: Record<TabStatus, { text: string; color: string }> = {
    idle: { text: '', color: '#5c5a55' },
    armed: {
      text:
        st?.capNotice || st?.coverage.interrupted || st?.checkpointIssue
          ? 'REC!'
          : 'REC',
      color: '#9b1c1c',
    },
    saving: { text: '…', color: '#9a3412' },
    ready: { text: '✓', color: '#0f6b4c' },
  };
  const m = map[status];
  try {
    await chrome.action.setBadgeText({ tabId, text: m.text });
    await chrome.action.setBadgeBackgroundColor({ tabId, color: m.color });
    await chrome.action.setBadgeTextColor?.({ tabId, color: '#ffffff' });
  } catch {
    /* tab may be gone */
  }
}

/**
 * Chrome drops the per-tab toolbar badge when the document navigates, even
 * though the capture session is still in memory. Apply it now and again
 * shortly after, so a reload cannot leave the tab recording with no REC.
 * The delayed pass also covers the case where this runs before restoreArmed
 * has put the tab back into `tabs`.
 */
function reapplyBadge(tabId: number) {
  const apply = () => {
    const st = tabs.get(tabId);
    if (!st || st.status === 'idle') return;
    void setBadge(tabId, st.status);
  };
  apply();
  setTimeout(apply, 200);
}

async function injectBlur(tabId: number, settings: Settings) {
  if (!settings.obfuscationEnabled) return;
  const extra = settings.customBlurSelectors.join(',');
  const selectors = [
    'input',
    'textarea',
    '[contenteditable]',
    '[type=password]',
    '[data-private]',
    extra,
  ]
    .filter(Boolean)
    .join(',');
  await chrome.scripting.executeScript({
    target: { tabId },
    func: (sel, id) => {
      let style = document.getElementById(id) as HTMLStyleElement | null;
      if (!style) {
        style = document.createElement('style');
        style.id = id;
        document.documentElement.appendChild(style);
      }
      style.textContent = `${sel}{filter:blur(8px)!important}`;
    },
    args: [selectors, BLUR_STYLE_ID],
  });
}

async function removeBlur(tabId: number) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: (id) => {
        document.getElementById(id)?.remove();
      },
      args: [BLUR_STYLE_ID],
    });
  } catch {
    /* tab may be gone */
  }
}

async function captureShot(tabId: number, st: TabState) {
  const now = Date.now();
  if (now - st.lastCaptureAt < 2000) return;
  st.lastCaptureAt = now;
  const settings = await getSettings();
  try {
    await injectBlur(tabId, settings);
    if (settings.obfuscationEnabled) {
      await new Promise((r) => setTimeout(r, 50));
    }
    // Chrome can only capture the focused tab in a window. Bind windowId to
    // the armed tab's window (best effort); keep that tab visible while recording.
    let windowId: number | undefined;
    try {
      const tab = await chrome.tabs.get(tabId);
      windowId = tab.windowId;
    } catch {
      windowId = undefined;
    }
    const shotOpts = { format: 'jpeg' as const, quality: 80 };
    const dataUrl =
      typeof windowId === 'number'
        ? await chrome.tabs.captureVisibleTab(windowId, shotOpts)
        : await chrome.tabs.captureVisibleTab(shotOpts);
    await removeBlur(tabId);
    const outcome = st.buffer.push({
      kind: 'screenshot',
      t: now,
      id: `s-${now}`,
      mime: 'image/jpeg',
      dataUrl,
    });
    if (outcome.dropped) forgetNetworkBody(st, outcome.dropped);
    if (outcome.result === 'trimmed') {
      st.coverage.truncated = true;
      st.coverage.dropped = 'start';
      if (!st.coverage.cap) st.coverage.cap = 'events';
      if (!st.capNotice) st.capNotice = 'events';
    }
    schedulePersist(tabId);
  } catch {
    try {
      await removeBlur(tabId);
    } catch {
      /* ignore */
    }
  }
}

async function requestTabOrigin(
  tabId: number,
): Promise<{ originPattern?: string; granted: boolean }> {
  try {
    const tab = await chrome.tabs.get(tabId);
    if (!tab.url || !/^https?:/i.test(tab.url)) {
      return { granted: false };
    }
    const originPattern = `${new URL(tab.url).origin}/*`;
    const has = await chrome.permissions.contains({
      origins: [originPattern],
    });
    if (has) return { originPattern, granted: true };
    const granted = await chrome.permissions.request({
      origins: [originPattern],
    });
    return { originPattern, granted };
  } catch {
    return { granted: false };
  }
}

async function injectCapture(tabId: number, st: TabState): Promise<boolean> {
  if (reinjecting.has(tabId)) return false;
  reinjecting.add(tabId);
  try {
    const settings = await getSettings();
    await chrome.scripting.executeScript({
      target: { tabId },
      world: 'ISOLATED',
      func: (token, tabIdArg, captureBodies, handshakeNonce) => {
        (
          window as unknown as { __quietreplay_bridge_cfg: unknown }
        ).__quietreplay_bridge_cfg = {
          token,
          tabId: tabIdArg,
          captureBodies,
          handshakeNonce,
        };
        (
          window as unknown as { __quietreplay_bridge?: boolean }
        ).__quietreplay_bridge = false;
      },
      args: [st.token, tabId, settings.captureBodies, st.handshakeNonce],
    });
    await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      files: ['recorder-main.js'],
    });
    await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      func: (handshakeKey: string, captureBodies: boolean) => {
        const boot = (
          window as unknown as {
            __quietreplay_boot?: (key: string, bodies: boolean) => void;
          }
        ).__quietreplay_boot;
        try {
          delete (window as unknown as { __quietreplay_boot?: unknown })
            .__quietreplay_boot;
        } catch {
          /* ignore */
        }
        if (typeof boot === 'function') boot(handshakeKey, captureBodies);
      },
      args: [st.handshakeNonce, settings.captureBodies],
    });
    await chrome.scripting.executeScript({
      target: { tabId },
      world: 'ISOLATED',
      files: ['bridge.js'],
    });
    markBridgeAttached(st.coverage, Date.now());
    st.coverage.captureBodies = settings.captureBodies;
    void persistArmed();
    schedulePersist(tabId);
    return true;
  } catch {
    /* navigation race / no permission */
    markBridgeDetached(st.coverage, Date.now());
    return false;
  } finally {
    reinjecting.delete(tabId);
  }
}

async function armTab(tabId: number) {
  const existing = tabs.get(tabId);
  if (existing && existing.status !== 'idle') return;

  const settings = await getSettings();
  if (!settings.privacyChoiceMade) return;
  const token = randomToken();
  const handshakeNonce = randomToken();
  const eventName = `qr-${token.slice(0, 12)}`;
  const origin = await requestTabOrigin(tabId);
  const originPattern = origin.granted ? origin.originPattern : undefined;
  const coverage = newCoverageDraft(Date.now(), settings.captureBodies);
  if (origin.originPattern && !origin.granted) {
    markDeniedOrigin(coverage, origin.originPattern);
  }
  const st: TabState = {
    status: 'armed',
    buffer: new CircularBuffer(),
    token,
    eventName,
    lastCaptureAt: 0,
    networkBodies: new Map(),
    networkBodyChars: 0,
    originPattern,
    coverage,
    capNotice: null,
    handshakeNonce,
    stopReason: 'user',
    checkpointIssue: null,
  };
  tabs.set(tabId, st);
  await persistArmed();
  await persistSession(tabId);
  await persistNotes(tabId);
  await chrome.storage.session.remove([NOTICE_KEY, LAST_SAVE_KEY]);
  await chrome.storage.local.remove([NOTICE_KEY, LAST_SAVE_KEY]);
  await deleteLastExport();
  await setBadge(tabId, 'armed');

  // Start video before heavy script injection so the stream ID is
  // obtained/redeemed while the extension invocation is still fresh.
  if (settings.videoEnabled) {
    await startVideo(tabId, settings);
  }

  await injectCapture(tabId, st);
  await captureShot(tabId, st);
}

/** Restore page hooks and stop forwarding events for this tab. */
async function stopPageHooks(tabId: number) {
  const call = (world: 'ISOLATED' | 'MAIN', name: string) =>
    chrome.scripting.executeScript({
      target: { tabId },
      world,
      func: (fnName: string) => {
        const stop = (window as unknown as Record<string, unknown>)[fnName];
        if (typeof stop === 'function') (stop as () => void)();
      },
      args: [name],
    });
  try {
    await call('ISOLATED', '__quietreplay_stop_bridge');
    await call('MAIN', '__quietreplay_stop_main');
  } catch {
    /* tab gone or page not scriptable */
  }
}

async function clearTabCapture(tabId: number) {
  await stopPageHooks(tabId);
  if (videoTabId === tabId) await stopVideo();
  try {
    await removeBlur(tabId);
  } catch {
    /* ignore */
  }
  tabs.delete(tabId);
  await deleteSession(tabId);
  await deleteNotes(tabId);
  await persistArmed();
  await setBadge(tabId, 'idle');
}

/** Stop without exporting (e.g. user discards). */
async function disarmTab(tabId: number) {
  if (!tabs.has(tabId)) return;
  await clearTabCapture(tabId);
}

async function suggestedFilenameForTab(tabId: number): Promise<string> {
  try {
    const tab = await chrome.tabs.get(tabId);
    const settings = await getSettings();
    return defaultZipFilename(hostFromUrl(tab.url), {
      hideHost: settings.obfuscationEnabled,
    });
  } catch {
    return defaultZipFilename('page');
  }
}

let creatingOffscreen: Promise<void> | null = null;

async function ensureOffscreen() {
  const offscreenUrl = chrome.runtime.getURL('offscreen.html');
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT' as chrome.runtime.ContextType],
    documentUrls: [offscreenUrl],
  });
  if (contexts.length > 0) return;

  if (creatingOffscreen) {
    await creatingOffscreen;
    return;
  }
  creatingOffscreen = (async () => {
    try {
      await chrome.offscreen.createDocument({
        url: 'offscreen.html',
        reasons: [
          'USER_MEDIA' as chrome.offscreen.Reason,
          'BLOBS' as chrome.offscreen.Reason,
        ],
        justification: 'Record tab video for QuietReplay buffer',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      // Already open from a race — fine.
      if (!/already|exists/i.test(msg)) throw err;
    } finally {
      creatingOffscreen = null;
    }
  })();
  await creatingOffscreen;
}

async function waitOffscreenReady() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = (await chrome.runtime.sendMessage({
        type: 'qr:video-ping',
        target: 'offscreen',
      })) as { ok?: boolean } | undefined;
      if (res?.ok) return;
    } catch {
      /* not ready yet */
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('offscreen-not-ready');
}

async function startVideo(tabId: number, _settings: Settings) {
  lastVideoError = null;
  try {
    await ensureOffscreen();
    await waitOffscreenReady();

    // Obtain the stream ID late, then redeem it immediately (single-use, short TTL).
    const streamId = await chrome.tabCapture.getMediaStreamId({
      targetTabId: tabId,
    });
    const res = (await chrome.runtime.sendMessage({
      type: 'qr:video-start',
      target: 'offscreen',
      streamId,
    })) as { ok?: boolean; error?: string } | undefined;
    if (!res?.ok) {
      lastVideoError = res?.error || 'start-failed';
      videoActive = false;
      videoTabId = null;
      await persistVideoMeta();
      await closeOffscreen();
      return;
    }
    videoActive = true;
    videoTabId = tabId;
    await persistVideoMeta();
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : typeof err === 'object' && err && 'message' in err
          ? String((err as { message: unknown }).message)
          : String(err);
    lastVideoError = message || 'start-failed';
    videoActive = false;
    videoTabId = null;
    await persistVideoMeta();
    await closeOffscreen();
  }
}

async function closeOffscreen() {
  try {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT' as chrome.runtime.ContextType],
    });
    if (contexts.length === 0) return;
    await chrome.offscreen.closeDocument();
  } catch {
    /* already closed */
  }
}

async function stopVideo(): Promise<Blob | null> {
  const wasActive = videoActive || videoTabId != null;
  videoActive = false;
  videoTabId = null;
  await persistVideoMeta();
  if (!wasActive) {
    await closeOffscreen();
    return null;
  }
  try {
    const res = (await chrome.runtime.sendMessage({
      type: 'qr:video-stop',
      target: 'offscreen',
    })) as
      | { ok?: boolean; base64?: string; mimeType?: string; error?: string }
      | undefined;
    await chrome.runtime
      .sendMessage({ type: 'qr:video-close', target: 'offscreen' })
      .catch(() => undefined);
    if (res?.ok && res.base64) {
      return base64ToBlob(res.base64, res.mimeType || 'video/webm');
    }
    if (!lastVideoError) lastVideoError = res?.error || 'empty-recording';
  } catch (err) {
    lastVideoError = err instanceof Error ? err.message : String(err);
  } finally {
    await closeOffscreen();
  }
  return null;
}

async function rememberLastSave(save: LastSave) {
  await chrome.storage.local.set({
    [NOTICE_KEY]: save.notices,
    [LAST_SAVE_KEY]: save,
  });
}

async function readLastSave(): Promise<{
  lastSave: LastSave | null;
  notices: string[];
}> {
  const data = await chrome.storage.local.get([NOTICE_KEY, LAST_SAVE_KEY]);
  const lastSave = (data[LAST_SAVE_KEY] ?? null) as LastSave | null;
  return {
    lastSave,
    notices: lastSave?.notices ?? (data[NOTICE_KEY] as string[] | undefined) ?? [],
  };
}

/** Export ZIP and end the capture session. */
async function saveAndStopTab(
  tabId: number,
  customFilename?: string,
  includeVideo?: boolean,
  stopReason: StopReason = 'user',
) {
  const st = tabs.get(tabId);
  if (!st || st.status === 'saving') return;
  st.status = 'saving';
  st.stopReason = stopReason;
  await setBadge(tabId, 'saving');
  await flushPersist(tabId);
  const settings = await getSettings();
  const wantVideo = resolveIncludeVideo(includeVideo, settings);
  const videoWasRecording = videoTabId === tabId;
  const videoPromise =
    videoTabId === tabId ? stopVideo() : Promise.resolve(null);
  await stopPageHooks(tabId);
  let exported = false;
  try {
    const stillOnOrigin = await tabStillMatchesArm(tabId, st.originPattern);
    if (stopReason !== 'tab-closed' && stillOnOrigin) {
      await captureShot(tabId, st);
    }
    const events = st.buffer.snapshot();
    for (const e of events) {
      if (e.kind === 'network') {
        const saved = lookupNetworkBody(st.networkBodies, e);
        if (saved) {
          e.responseBody = saved.body;
          if (saved.encoding) e.responseEncoding = saved.encoding;
          if (e.size == null && saved.size != null) e.size = saved.size;
        }
      }
    }
    const recordedVideo = await videoPromise;
    const videoBlob = wantVideo ? recordedVideo : null;
    if (videoWasRecording && wantVideo && !(videoBlob && videoBlob.size > 0)) {
      markVideoLost(st.coverage);
    }
    try {
      await removeBlur(tabId);
    } catch {
      /* ignore */
    }

    const coverage = serializeCoverage(st.coverage, {
      stoppedAt: Date.now(),
      stopReason,
      videoIncluded: Boolean(videoBlob && videoBlob.size > 0),
      hidingEnabled: settings.obfuscationEnabled,
    });
    const { blob, filename: autoName } = await buildZipBlob(events, settings, {
      extensionVersion: chrome.runtime.getManifest().version,
      videoBlob,
      extensionId: chrome.runtime.id,
      coverage,
    });
    const filename =
      sanitizeZipFilename(customFilename ?? '') || autoName;

    const buffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i++)
      binary += String.fromCharCode(bytes[i]!);
    const dataUrl = `data:application/zip;base64,${btoa(binary)}`;
    const folder =
      settings.downloadSubfolder.replace(/[/\\]/g, '') || 'quietreplay';
    const downloadId = await chrome.downloads.download({
      url: dataUrl,
      filename: `${folder}/${filename}`,
      saveAs: false,
    });
    exported = true;
    try {
      await saveLastExport({
        filename,
        mime: 'application/zip',
        bytes: buffer,
      });
    } catch {
      /* viewer can still ask the user to open the downloaded file */
    }
    await rememberLastSave({
      filename,
      folder,
      downloadId: typeof downloadId === 'number' ? downloadId : null,
      hidingOff: !settings.obfuscationEnabled,
      tabClosed: stopReason === 'tab-closed',
      recovered: false,
      notices: saveNotices({
        hidingEnabled: settings.obfuscationEnabled,
        videoIncluded: Boolean(videoBlob && videoBlob.size > 0),
        videoWasRecording,
        hasHar: events.some((e) => e.kind === 'network'),
      }),
    });
  } finally {
    await videoPromise;
    await stopPageHooks(tabId);
    if (videoTabId === tabId) await stopVideo();
    try {
      await removeBlur(tabId);
    } catch {
      /* tab may be gone */
    }
    tabs.delete(tabId);
    await deleteSession(tabId);
    await deleteNotes(tabId);
    await persistArmed();
    if (exported) {
      await setBadge(tabId, 'ready');
      setTimeout(() => {
        void setBadge(tabId, 'idle');
      }, 1500);
    } else {
      await setBadge(tabId, 'idle');
    }
  }
}

function recordPageEvent(
  msg: {
    event?: Record<string, unknown> & { kind?: string; token?: string };
  },
  sender: chrome.runtime.MessageSender,
): void {
  const tabId = sender.tab?.id;
  if (tabId == null) return;
  const st = tabs.get(tabId);
  if (!st || st.status !== 'armed' || !msg.event) return;
  const outcome = recordCapturedEvent(st, msg.event, chrome.runtime.id);
  if (!outcome.accepted) return;
  if (outcome.cap) void setBadge(tabId, st.status);
  schedulePersist(tabId);
  void persistNotes(tabId);
  void persistArmed();
  if (outcome.screenshot) void captureShot(tabId, st);
}

async function activeTabId(): Promise<number | undefined> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.id;
}

async function saveFromUi(
  tabId: number,
  filename: unknown,
  includeVideo: unknown,
) {
  await saveAndStopTab(
    tabId,
    typeof filename === 'string' ? filename : undefined,
    typeof includeVideo === 'boolean' ? includeVideo : undefined,
  );
}

export default defineBackground(() => {
  // Browser restart is handled in restoreArmed: leftover checkpoints are
  // exported, then deleted. Wiping IndexedDB here would race that export
  // and could drop a reused tabId session without saving it.
  restoreReady = restoreArmed()
    .catch(() => undefined)
    .then(() => {
      for (const item of eventGate.open()) {
        recordPageEvent(item.msg, item.sender);
      }
    });

  chrome.runtime.onSuspend.addListener(() => {
    for (const tabId of [...persistTimers.keys(), ...tabs.keys()]) {
      void flushPersist(tabId);
    }
  });

  chrome.commands.onCommand.addListener((command) => {
    void (async () => {
      await restoreReady;
      const tabId = await activeTabId();
      if (!tabId) return;
      if (command === 'arm' || command === 'save') {
        const st = tabs.get(tabId);
        if (st && st.status !== 'idle') await saveAndStopTab(tabId);
        else if (command === 'arm') {
          const settings = await getSettings();
          if (!settings.privacyChoiceMade) {
            try {
              await chrome.action.openPopup();
            } catch {
              /* popup can be opened by the user */
            }
            return;
          }
          await armTab(tabId);
        }
      }
    })();
  });

  chrome.tabs.onUpdated.addListener((tabId, info) => {
    if (info.status !== 'loading' && info.status !== 'complete') return;
    void restoreReady.then(() => {
      const st = tabs.get(tabId);
      if (st?.status === 'armed') {
        void (async () => {
          if (info.status === 'loading') {
            markBridgeDetached(st.coverage, Date.now());
          }
          const ok = await tabStillMatchesArm(tabId, st.originPattern);
          if (!ok) {
            // Cross-origin navigation ends the recording. Save what we have
            // so the session is not silently discarded.
            await saveAndStopTab(tabId, undefined, undefined, 'navigated');
            return;
          }
          // Same-origin navigations keep the arm; refresh pattern if missing.
          if (!st.originPattern && info.url) {
            st.originPattern = originPatternForUrl(info.url);
            await persistArmed();
          }
          await injectCapture(tabId, st);
        })();
      }
      reapplyBadge(tabId);
    });
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    void restoreReady.then(() => {
      if (!tabs.has(tabId)) return;
      void saveAndStopTab(tabId, undefined, undefined, 'tab-closed');
    });
  });

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    // Offscreen document owns video start/stop/close — do not claim the channel.
    if (
      typeof msg?.type === 'string' &&
      msg.type.startsWith('qr:video-')
    ) {
      return false;
    }
    // The page bridge does not wait for a reply. Returning true here makes
    // Chrome log "A listener indicated an asynchronous response...".
    if (msg?.type === 'qr:event') {
      for (const item of eventGate.push({ msg, sender })) {
        recordPageEvent(item.msg, item.sender);
      }
      return false;
    }
    void (async () => {
      await restoreReady;
      if (msg?.type === 'qr:get-status') {
        const tabId = (msg.tabId as number) || (await activeTabId());
        const st = tabId ? tabs.get(tabId) : undefined;
        const settings = await getSettings();
        const saved = await readLastSave();
        const lastSave = saved.lastSave;
        sendResponse({
          status: st?.status ?? 'idle',
          settings,
          videoActive,
          videoEnabled: settings.videoEnabled,
          lastVideoError,
          capNotice: st?.capNotice ?? null,
          hidingEnabled: settings.obfuscationEnabled,
          privacyChoiceMade: settings.privacyChoiceMade,
          lastSaveNotice: lastSave?.notices ?? saved.notices,
          lastSave,
          interrupted: Boolean(st?.coverage.interrupted),
          checkpointIssue: st?.checkpointIssue ?? null,
          captureBodies: settings.captureBodies,
          suggestedFilename: tabId
            ? await suggestedFilenameForTab(tabId)
            : defaultZipFilename('page'),
        });
        return;
      }
      if (msg?.type === 'qr:clear-save-notice') {
        await chrome.storage.local.remove([NOTICE_KEY, LAST_SAVE_KEY]);
        await chrome.storage.session.remove([NOTICE_KEY, LAST_SAVE_KEY]);
        sendResponse({ ok: true });
        return;
      }
      if (msg?.type === 'qr:discard-save') {
        const saved = await readLastSave();
        const lastSave = saved.lastSave ?? undefined;
        if (lastSave?.downloadId != null) {
          try {
            await chrome.downloads.removeFile(lastSave.downloadId);
          } catch {
            /* already gone */
          }
          try {
            await chrome.downloads.erase({ id: lastSave.downloadId });
          } catch {
            /* ignore */
          }
        }
        await chrome.storage.local.remove([NOTICE_KEY, LAST_SAVE_KEY]);
        await chrome.storage.session.remove([NOTICE_KEY, LAST_SAVE_KEY]);
        await deleteLastExport();
        sendResponse({ ok: true });
        return;
      }
      if (msg?.type === 'qr:show-save') {
        const saved = await readLastSave();
        const lastSave = saved.lastSave ?? undefined;
        if (lastSave?.downloadId != null) {
          try {
            await chrome.downloads.show(lastSave.downloadId);
          } catch {
            /* ignore */
          }
        }
        sendResponse({ ok: true });
        return;
      }
      if (msg?.type === 'qr:start-with-privacy') {
        settingsCache = await saveSettings({
          privacyChoiceMade: true,
          obfuscationEnabled: msg.obfuscationEnabled === true,
        });
        const tabId = (msg.tabId as number) || (await activeTabId());
        if (tabId) await armTab(tabId);
        sendResponse({ ok: true });
        return;
      }
      if (msg?.type === 'qr:arm' || msg?.type === 'qr:start') {
        const tabId = (msg.tabId as number) || (await activeTabId());
        if (tabId) await armTab(tabId);
        sendResponse({ ok: true });
        return;
      }
      if (msg?.type === 'qr:stop' || msg?.type === 'qr:save') {
        const tabId = (msg.tabId as number) || (await activeTabId());
        if (tabId) {
          await saveFromUi(tabId, msg.filename, msg.includeVideo);
        }
        sendResponse({ ok: true });
        return;
      }
      if (msg?.type === 'qr:toggle') {
        const tabId = (msg.tabId as number) || (await activeTabId());
        if (tabId) {
          const st = tabs.get(tabId);
          if (st && st.status !== 'idle') {
            await saveFromUi(tabId, msg.filename, msg.includeVideo);
          } else {
            await armTab(tabId);
          }
        }
        sendResponse({
          ok: true,
          status: tabId ? (tabs.get(tabId)?.status ?? 'idle') : 'idle',
        });
        return;
      }
      if (msg?.type === 'qr:disarm') {
        const tabId = (msg.tabId as number) || (await activeTabId());
        if (tabId) await disarmTab(tabId);
        sendResponse({ ok: true });
        return;
      }
      if (msg?.type === 'qr:save-settings') {
        settingsCache = await saveSettings(msg.patch);
        for (const [tabId, st] of tabs) {
          if (st.status === 'armed') schedulePersist(tabId);
        }
        sendResponse({ settings: settingsCache });
        return;
      }
    })();
    return true;
  });
});
