/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import { base64ToBlob } from '../lib/binary';
import { blurShotDataUrl, coverEntireShot } from '../lib/blur-shot';
import { CircularBuffer } from '../lib/buffer';
import {
  mergeCheckpointEvents,
  notesForTab,
  restoreBufferFromCheckpoint,
} from '../lib/checkpoint-notes';
import { nowMs } from '../lib/clock';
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
  markPageCaptureCut,
  markPageCaptureCompromised,
  markScreenshotsDropped,
  markUnrecordedFrame,
  markVideoLost,
  newCoverageDraft,
  normalizeCoverageDraft,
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
import {
  deleteLastExport,
  loadLastExport,
  loadReviewedExport,
  purgeExpiredLastExport,
  saveLastExport,
  saveReviewedExport,
} from '../lib/last-export';
import {
  deleteAllShots,
  deleteExpiredShots,
  deleteShotsForTab,
  loadShotsForTab,
  mergeShots,
  saveShot,
} from '../lib/shot-store';
import {
  shotCoverUntrusted,
  type SensitiveRect,
} from '../lib/sensitive-rects';
import {
  deleteNotesRow,
  notesForMirror,
  persistNotesRow,
  readAllNotesRows,
} from '../lib/notes-mirror';
import {
  redactCapturedEvent,
  redactSessionForStore,
} from '../lib/redact-checkpoint';
import {
  ensureSettings,
  loadSettingsWithManagedTimeout,
  MANAGED_BOOT_READ_MS,
  retentionMs,
  saveSettings,
  type LoadedSettings,
} from '../lib/settings';
import {
  bootHookOwned,
  bootHookStolen,
  shouldRotateCaptureChannel,
} from '../lib/inject-live';
import { savingRestoreAction } from '../lib/save-progress';
import {
  reviewedCopyMatchesOriginal,
  sha256Hex,
} from '../lib/review-bind';
import { resolveIncludeVideo, saveNotices } from '../lib/save-options';
import {
  canMarkReviewed,
  canReleaseReviewed,
  isViewerSender,
} from '../lib/review-gate';
import {
  deleteExpiredSessions,
  deleteSession,
  loadAllSessions,
  saveSession,
  SESSION_TTL_MS,
  sessionExpired,
  type PersistedSession,
} from '../lib/session-store';
import type { TabStatus } from '../lib/types';
import { buildZipBlob } from '../lib/zip';

type TabState = CaptureRecordState & {
  status: TabStatus;
  eventName: string;
  lastCaptureAt: number;
  shotsTaken: number;
  originPattern?: string;
  coverage: CoverageDraft;
  capNotice: CapKind | null;
  handshakeNonce: string;
  channelId: string;
  stopReason: StopReason;
  checkpointIssue: 'quota' | 'write' | null;
  notesIssue: boolean;
  downloadId: number | null;
  savedOk: boolean;
  saveFilename?: string;
};

type PersistedArm = {
  token: string;
  eventName: string;
  originPattern?: string;
  coverage?: CoverageDraft;
  capNotice?: CapKind | null;
  handshakeNonce?: string;
  channelId?: string;
  status?: TabStatus;
  downloadId?: number | null;
  savedOk?: boolean;
  saveFilename?: string;
};

const ARMED_KEY = 'quietreplay.armed';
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
let settingsCache: LoadedSettings | null = null;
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
  pendingReview?: boolean;
  pendingRecovered?: boolean;
  reviewed?: boolean;
  notices: string[];
};

function randomToken(): string {
  const a = new Uint8Array(16);
  crypto.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

let settingsBoot = true;

async function getSettings(opts?: { reload?: boolean }): Promise<LoadedSettings> {
  if (
    !opts?.reload &&
    settingsCache &&
    !settingsCache.managedReadFailed
  ) {
    return settingsCache;
  }
  const loaded = settingsBoot
    ? await loadSettingsWithManagedTimeout(MANAGED_BOOT_READ_MS)
    : await ensureSettings();
  settingsBoot = false;
  settingsCache = loaded.managedReadFailed ? null : loaded;
  return loaded;
}

function recoveryDisabled(settings: LoadedSettings): boolean {
  return settings.managed.disableRecoveryCopy === true;
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes['quietreplay.settings']) {
    settingsCache = null;
  }
  if (area === 'managed') settingsCache = null;
});

async function persistNotes(tabId: number) {
  const st = tabs.get(tabId);
  if (!st || st.status === 'idle') return;
  const settings = await getSettings();
  if (recoveryDisabled(settings)) return;
  if (tabs.get(tabId) !== st) return;
  try {
    await persistNotesRow(tabId, {
      token: st.token,
      savedAt: nowMs(),
      events: notesForMirror(st.buffer.snapshot()).map((event) =>
        redactCapturedEvent(event, settings),
      ),
    });
    st.notesIssue = false;
  } catch {
    st.notesIssue = true;
    st.checkpointIssue = st.checkpointIssue ?? 'write';
    void setBadge(tabId, st.status);
  }
}

async function deleteNotes(tabId: number) {
  try {
    await deleteNotesRow(tabId);
  } catch {
    const st = tabs.get(tabId);
    if (st) {
      st.notesIssue = true;
      st.checkpointIssue = st.checkpointIssue ?? 'write';
    }
  }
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
      channelId: st.channelId,
      status: st.status,
      downloadId: st.downloadId,
      savedOk: st.savedOk,
      saveFilename: st.saveFilename,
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
  if (recoveryDisabled(settings)) return;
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
      shotsTaken: st.shotsTaken,
      events: st.buffer.snapshot().filter((event) => event.kind !== 'screenshot'),
      bodies: [...st.networkBodies.entries()],
      networkBodyChars: st.networkBodyChars,
      interrupted: st.coverage.interrupted,
      videoWanted: videoTabId === tabId,
      savedAt: nowMs(),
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
        st.coverage.dropped = 'bodies';
      }
      if (!st.coverage.cap) st.coverage.cap = 'bodies';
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
  opts?: { holdDownload?: boolean },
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
  const shots = await loadShotsForTab(stored.tabId, stored.token);
  const taken = stored.shotsTaken ?? 0;
  if (taken > shots.length) {
    markScreenshotsDropped(stored.coverage);
  }
  const merged = mergeShots(events, shots);
  stored.events = merged;
  const coverage = serializeCoverage(stored.coverage, {
    stoppedAt: nowMs(),
    stopReason,
    videoIncluded: false,
    hidingEnabled: settings.obfuscationEnabled,
  });
  try {
    const { blob, filename: autoName } = await buildZipBlob(merged, settings, {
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
    const hold =
      settings.managed.requireReviewBeforeShare === true ||
      opts?.holdDownload === true;
    const downloadId = hold
      ? null
      : await chrome.downloads.download({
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
      pendingReview: settings.managed.requireReviewBeforeShare === true,
      pendingRecovered: opts?.holdDownload === true,
      notices: saveNotices({
        hidingEnabled: settings.obfuscationEnabled,
        videoIncluded: false,
        videoWasRecording: stored.videoWanted,
        hasHar: events.some((e) => e.kind === 'network'),
        captureBodies: settings.captureBodies,
        recovered: true,
      }),
    });
    return hold || typeof downloadId === 'number';

  } catch {
    /* download can fail if the browser is shutting down */
    return false;
  }
}

async function restoreArmed() {
  const bootSettings = await getSettings();
  const ttl = retentionMs(bootSettings.managed, SESSION_TTL_MS);
  const expired = await deleteExpiredSessions(nowMs(), ttl);
  for (const tabId of expired) await deleteShotsForTab(tabId);
  await deleteExpiredShots(nowMs(), ttl);
  await purgeExpiredLastExport(ttl, nowMs());
  if (recoveryDisabled(bootSettings)) {
    await deleteLastExport();
    await deleteAllShots();
  }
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
  const notesBackup = await readAllNotesRows([
    ...Object.keys(payload).map(Number),
    ...storedSessions.map((row) => row.tabId),
  ]);

  // Browser restart clears chrome.storage.session. Leftover IndexedDB rows
  // must not reattach to a reused tabId.
  if (Object.keys(payload).length === 0) {
    for (const row of storedSessions) {
      if (sessionExpired(row)) {
        await deleteSession(row.tabId);
        await deleteNotes(row.tabId);
        await deleteShotsForTab(row.tabId);
        continue;
      }
      const saved = await exportCheckpoint(row, 'interrupted', {
        holdDownload: true,
      });
      if (saved) {
        await deleteSession(row.tabId);
        await deleteNotes(row.tabId);
        await deleteShotsForTab(row.tabId);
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
      await deleteShotsForTab(tabId);
      continue;
    }
    if (stored && sessionExpired(stored)) {
      changed = true;
      await deleteSession(tabId);
      await deleteNotes(tabId);
      await deleteShotsForTab(tabId);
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
      await deleteShotsForTab(tabId);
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
        await deleteShotsForTab(tabId);
      }
      continue;
    }
    const coverage = normalizeCoverageDraft(
      stored?.coverage ?? meta?.coverage ?? newCoverageDraft(nowMs(), true),
    );
    if (coverage.truncated && !coverage.dropped && coverage.lostTailMs) {
      coverage.truncated = false;
    }
    if (!coverage.interruptedAt) coverage.interruptedAt = null;
    markInterrupted(coverage);
    markBridgeDetached(coverage, nowMs());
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
    if (meta?.status === 'saving') {
      let downloadState: string | null = null;
      if (meta.downloadId != null) {
        try {
          const found = await chrome.downloads.search({ id: meta.downloadId });
          downloadState = found[0]?.state ?? null;
        } catch {
          downloadState = null;
        }
      }
      if (
        savingRestoreAction({
          savedOk: meta.savedOk,
          downloadId: meta.downloadId,
          downloadState,
        }) === 'already-saved'
      ) {
        await deleteSession(tabId);
        await deleteNotes(tabId);
        await deleteShotsForTab(tabId);
        continue;
      }
      const events = mergeShots(
        mergedEvents,
        await loadShotsForTab(tabId, token),
      );
      markInterrupted(coverage, nowMs());
      const saved = await exportCheckpoint(
        {
          ...(stored ?? {
            tabId,
            token,
            eventName: meta.eventName ?? `qr-${token.slice(0, 12)}`,
            originPattern,
            coverage,
            capNotice: meta.capNotice ?? null,
            lastCaptureAt: 0,
            shotsTaken: 0,
            events,
            bodies: [],
            networkBodyChars: 0,
            interrupted: true,
            videoWanted: false,
            savedAt: nowMs(),
          }),
          events,
          coverage,
        },
        'interrupted',
      );
      if (saved) {
        await deleteSession(tabId);
        await deleteNotes(tabId);
        await deleteShotsForTab(tabId);
      }
      continue;
    }
    if ((stored?.videoWanted || videoMeta?.videoTabId === tabId) && videoTabId !== tabId) {
      markVideoLost(coverage);
    }
    const restoredShots = await loadShotsForTab(tabId, token);
    const taken = stored?.shotsTaken ?? 0;
    if (taken > restoredShots.length) {
      markScreenshotsDropped(coverage);
    }
    const buffer = restoreBufferFromCheckpoint(mergedEvents, [], restoredShots);
    tabs.set(tabId, {
      status: 'armed',
      buffer,
      token,
      eventName: stored?.eventName ?? meta?.eventName ?? `qr-${randomToken().slice(0, 12)}`,
      lastCaptureAt: stored?.lastCaptureAt ?? 0,
      shotsTaken: stored?.shotsTaken ?? restoredShots.length,
      networkBodies: new Map(stored?.bodies ?? []),
      networkBodyChars: stored?.networkBodyChars ?? 0,
      originPattern,
      coverage,
      capNotice: stored?.capNotice ?? meta?.capNotice ?? null,
      handshakeNonce: randomToken(),
      channelId: randomToken().slice(0, 16),
      stopReason: 'user',
      checkpointIssue: null,
      notesIssue: false,
      downloadId: meta?.downloadId ?? null,
      savedOk: meta?.savedOk ?? false,
      saveFilename: meta?.saveFilename,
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
        st?.capNotice ||
        st?.coverage.interrupted ||
        st?.checkpointIssue ||
        st?.notesIssue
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

async function collectShotRects(
  tabId: number,
  extra: string[],
  passwordsOnly = false,
): Promise<{
  rects: SensitiveRect[];
  cssWidth: number;
  cssHeight: number;
  ok: boolean;
  collectorPresent: boolean;
  hasFields: boolean;
}> {
  try {
    const frames = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      world: 'ISOLATED',
      func: (selectors: string[], onlyPasswords: boolean) => {
        const collect = (
          window as unknown as {
            __quietreplay_collect_rects?: (
              extra?: string[],
              passwordsOnly?: boolean,
            ) => SensitiveRect[];
            __quietreplay_has_fields?: (passwordsOnly?: boolean) => boolean;
          }
        ).__quietreplay_collect_rects;
        const hasFieldsFn = (
          window as unknown as {
            __quietreplay_has_fields?: (passwordsOnly?: boolean) => boolean;
          }
        ).__quietreplay_has_fields;
        const collectorPresent = typeof collect === 'function';
        const rects = collectorPresent ? collect(selectors, onlyPasswords) : [];
        const isTop = window === window.top;
        const fieldSelector = onlyPasswords
          ? 'input[type=password],[type=password]'
          : 'input,textarea,select,[contenteditable],[type=password],[data-private]';
        const hasFields =
          typeof hasFieldsFn === 'function'
            ? hasFieldsFn(onlyPasswords)
            : Boolean(document.querySelector(fieldSelector));
        return {
          // Same-origin frames are walked from the top document so rects stay in
          // tab CSS pixels. Child-frame rects are local and must not be flattened.
          rects: isTop ? rects : [],
          cssWidth: isTop ? window.innerWidth : 0,
          cssHeight: isTop ? window.innerHeight : 0,
          isTop,
          collectorPresent,
          hasFields: isTop ? hasFields : false,
        };
      },
      args: [extra, passwordsOnly],
    });
    const top = frames.find((row) => row.result?.isTop)?.result ?? frames[0]?.result;
    const missingCollector = frames.some(
      (row) => row.result && row.result.collectorPresent === false,
    );
    return {
      rects: top?.rects ?? [],
      cssWidth: top?.cssWidth ?? 0,
      cssHeight: top?.cssHeight ?? 0,
      ok: Boolean(top) && !missingCollector,
      collectorPresent: Boolean(top?.collectorPresent) && !missingCollector,
      hasFields: Boolean(top?.hasFields),
    };
  } catch {
    return {
      rects: [],
      cssWidth: 0,
      cssHeight: 0,
      ok: false,
      collectorPresent: false,
      hasFields: false,
    };
  }
}

async function captureShot(
  tabId: number,
  st: TabState,
  opts?: { force?: boolean },
) {
  const now = nowMs();
  if (!opts?.force && now - st.lastCaptureAt < 2000) return;
  const settings = await getSettings();
  try {
    let windowId: number | undefined;
    try {
      const tab = await chrome.tabs.get(tabId);
      windowId = tab.windowId;
    } catch {
      windowId = undefined;
    }
    const shotOpts = { format: 'jpeg' as const, quality: 80 };
    let dataUrl =
      typeof windowId === 'number'
        ? await chrome.tabs.captureVisibleTab(windowId, shotOpts)
        : await chrome.tabs.captureVisibleTab(shotOpts);
    const passwordsOnly = !settings.obfuscationEnabled;
    const collected = await collectShotRects(
      tabId,
      settings.obfuscationEnabled ? settings.customBlurSelectors : [],
      passwordsOnly,
    );
    const mustCover =
      settings.obfuscationEnabled || collected.rects.length > 0 || collected.hasFields;
    if (mustCover) {
      try {
        if (
          shotCoverUntrusted({
            collectorPresent: collected.collectorPresent,
            rects: collected.rects,
            hasFields: collected.hasFields,
            cssWidth: collected.cssWidth,
            cssHeight: collected.cssHeight,
          }) ||
          !collected.ok
        ) {
          dataUrl = await coverEntireShot(
            dataUrl,
            collected.cssWidth || 1,
            collected.cssHeight || 1,
          );
        } else {
          dataUrl = await blurShotDataUrl(
            dataUrl,
            collected.rects,
            collected.cssWidth,
            collected.cssHeight,
          );
        }
      } catch {
        try {
          dataUrl = await coverEntireShot(
            dataUrl,
            collected.cssWidth || 1280,
            collected.cssHeight || 720,
          );
        } catch {
          markScreenshotsDropped(st.coverage);
          return;
        }
      }
    }
    const shot = {
      kind: 'screenshot' as const,
      t: now,
      id: `s-${now}`,
      mime: 'image/jpeg',
      dataUrl,
    };
    const outcome = st.buffer.push(shot);
    let shotStored = false;
    try {
      if (!recoveryDisabled(settings)) {
        await saveShot(tabId, st.token, shot);
        shotStored = true;
      }
    } catch {
      markScreenshotsDropped(st.coverage);
    }
    st.lastCaptureAt = now;
    if (shotStored) st.shotsTaken += 1;
    if (outcome.dropped) forgetNetworkBody(st, outcome.dropped);
    if (outcome.result === 'trimmed') {
      if (shot.kind === 'screenshot') {
        markScreenshotsDropped(st.coverage);
      } else {
        st.coverage.truncated = true;
        st.coverage.dropped = 'start';
        if (!st.coverage.cap) st.coverage.cap = 'events';
        if (!st.capNotice) st.capNotice = 'events';
      }
    }
    schedulePersist(tabId);
  } catch {
    /* capture can fail if the tab is not visible */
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

async function noteUnrecordedFrames(tabId: number, st: TabState) {
  try {
    const listed = await chrome.scripting.executeScript({
      target: { tabId, allFrames: true },
      world: 'ISOLATED',
      func: () => {
        const recorded = Boolean(
          (window as unknown as { __quietreplay_bridge?: boolean })
            .__quietreplay_bridge,
        );
        const children: string[] = [];
        for (const frame of Array.from(document.querySelectorAll('iframe'))) {
          try {
            children.push(new URL(frame.src || 'about:blank', location.href).origin);
          } catch {
            if (frame.src) children.push(frame.src);
          }
        }
        return {
          origin: location.origin,
          recorded,
          children,
        };
      },
    });
    const childOrigins = new Set<string>();
    st.coverage.unrecordedFrames = [];
    const listedOrigins = new Set<string>();
    for (const row of listed) {
      const result = row.result;
      if (!result) continue;
      if (result.origin) listedOrigins.add(result.origin);
      if (!result.recorded && result.origin && row.frameId !== 0) {
        markUnrecordedFrame(st.coverage, result.origin, row.frameId);
      }
      for (const origin of result.children ?? []) childOrigins.add(origin);
    }
    for (const origin of childOrigins) {
      if (!origin || origin === 'null' || origin === 'about:') continue;
      if (!listedOrigins.has(origin)) markUnrecordedFrame(st.coverage, origin);
    }
  } catch {
    /* listing frames is best effort */
  }
}

async function injectCapture(
  tabId: number,
  st: TabState,
  mode: 'all' | 'new' = 'all',
): Promise<boolean> {
  if (reinjecting.has(tabId)) return false;
  reinjecting.add(tabId);
  try {
    const settings = await getSettings();
    let mainAlive = false;
    let bridgeAlive = false;
    let bootExists = false;
    try {
      const live = await chrome.scripting.executeScript({
        target: { tabId, frameIds: [0] },
        world: 'ISOLATED',
        func: () =>
          Boolean(
            (window as unknown as { __quietreplay_bridge?: boolean })
              .__quietreplay_bridge,
          ),
      });
      bridgeAlive = live[0]?.result === true;
      const main = await chrome.scripting.executeScript({
        target: { tabId, frameIds: [0] },
        world: 'MAIN',
        func: () => {
          const w = window as unknown as {
            __quietreplay_main?: boolean;
            __quietreplay_boot?: unknown;
          };
          return {
            main: Boolean(w.__quietreplay_main),
            boot: Object.prototype.hasOwnProperty.call(window, '__quietreplay_boot'),
          };
        },
      });
      mainAlive = main[0]?.result?.main === true;
      bootExists = main[0]?.result?.boot === true;
    } catch {
      mainAlive = false;
      bridgeAlive = false;
    }
    if (bootHookStolen({ bootExists, mainAlive })) {
      markPageCaptureCompromised(st.coverage);
    }
    if (shouldRotateCaptureChannel({ mode, mainAlive, bridgeAlive })) {
      st.handshakeNonce = randomToken();
      st.channelId = randomToken().slice(0, 16);
    }
    let frames: chrome.scripting.InjectionTarget = {
      tabId,
      allFrames: true,
    };
    if (mode === 'new') {
      try {
        const listed = await chrome.scripting.executeScript({
          target: { tabId, allFrames: true },
          world: 'ISOLATED',
          func: () =>
            Boolean(
              (window as unknown as { __quietreplay_bridge?: boolean })
                .__quietreplay_bridge,
            ),
        });
        const frameIds = listed
          .filter((row) => row.result !== true && typeof row.frameId === 'number')
          .map((row) => row.frameId as number);
        if (!frameIds.length) {
          await noteUnrecordedFrames(tabId, st);
          return true;
        }
        frames = { tabId, frameIds };
      } catch {
        frames = { tabId, allFrames: true };
      }
    }
    await chrome.scripting.executeScript({
      target: frames,
      world: 'ISOLATED',
      func: (
        token,
        tabIdArg,
        captureBodies,
        handshakeNonce,
        channelId,
        onlyNew,
        keepLive,
      ) => {
        const w = window as unknown as {
          __quietreplay_bridge?: boolean;
          __quietreplay_bridge_cfg: unknown;
        };
        if (onlyNew && w.__quietreplay_bridge) return;
        w.__quietreplay_bridge_cfg = {
          token,
          tabId: tabIdArg,
          captureBodies,
          handshakeNonce,
          channelId,
        };
        if (!onlyNew && !keepLive) w.__quietreplay_bridge = false;
      },
      args: [
        st.token,
        tabId,
        settings.captureBodies,
        st.handshakeNonce,
        st.channelId,
        mode === 'new',
        mode === 'all' && mainAlive && bridgeAlive,
      ],
    });
    if (!st.coverage.pageCaptureCompromised) {
      await chrome.scripting.executeScript({
        target: frames,
        world: 'MAIN',
        files: ['recorder-main.js'],
      });
    }
    // Isolated listener must be installed before MAIN emits env.
    await chrome.scripting.executeScript({
      target: frames,
      world: 'ISOLATED',
      files: ['bridge.js'],
    });
    if (!st.coverage.pageCaptureCompromised) {
      const owned = await chrome.scripting.executeScript({
        target: { tabId, frameIds: [0] },
        world: 'MAIN',
        func: () => {
          const w = window as unknown as {
            __quietreplay_boot_ok?: boolean;
            __quietreplay_main?: boolean;
          };
          const desc = Object.getOwnPropertyDescriptor(window, '__quietreplay_boot');
          return {
            bootOk: w.__quietreplay_boot_ok === true,
            mainAlive: w.__quietreplay_main === true,
            configurable: desc?.configurable,
            isFunction: typeof desc?.value === 'function',
          };
        },
      });
      const top = owned[0]?.result;
      if (
        !top ||
        !bootHookOwned({
          bootOk: top.bootOk === true,
          mainAlive: top.mainAlive === true,
          configurable: top.configurable,
          isFunction: top.isFunction === true,
        })
      ) {
        markPageCaptureCompromised(st.coverage);
      } else {
        await chrome.scripting.executeScript({
          target: frames,
          world: 'MAIN',
          func: (handshakeKey: string, captureBodies: boolean, channelId: string) => {
            const w = window as unknown as { __quietreplay_boot_ok?: boolean };
            const desc = Object.getOwnPropertyDescriptor(window, '__quietreplay_boot');
            if (
              w.__quietreplay_boot_ok !== true ||
              !desc ||
              desc.configurable !== false ||
              typeof desc.value !== 'function'
            ) {
              return;
            }
            (desc.value as (key: string, bodies: boolean, channel?: string) => void)(
              handshakeKey,
              captureBodies,
              channelId,
            );
          },
          args: [st.handshakeNonce, settings.captureBodies, st.channelId],
        });
      }
    }
    if (mode === 'all') markBridgeAttached(st.coverage, nowMs());
    await noteUnrecordedFrames(tabId, st);
    void persistArmed();
    schedulePersist(tabId);
    return true;
  } catch {
    /* navigation race / no permission */
    if (mode === 'all') markBridgeDetached(st.coverage, nowMs());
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
  const channelId = randomToken().slice(0, 16);
  const eventName = `qr-${token.slice(0, 12)}`;
  const origin = await requestTabOrigin(tabId);
  const originPattern = origin.granted ? origin.originPattern : undefined;
  const coverage = newCoverageDraft(nowMs(), settings.captureBodies);
  if (origin.originPattern && !origin.granted) {
    markDeniedOrigin(coverage, origin.originPattern);
  }
  const st: TabState = {
    status: 'armed',
    buffer: new CircularBuffer(),
    token,
    eventName,
    lastCaptureAt: 0,
    shotsTaken: 0,
    networkBodies: new Map(),
    networkBodyChars: 0,
    originPattern,
    coverage,
    capNotice: null,
    handshakeNonce,
    channelId,
    stopReason: 'user',
    checkpointIssue: null,
    notesIssue: false,
    downloadId: null,
    savedOk: false,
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
      target: { tabId, allFrames: true },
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
  await deleteNotes(tabId);
  tabs.delete(tabId);
  await deleteSession(tabId);
  await deleteShotsForTab(tabId);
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

async function startVideo(tabId: number, _settings: LoadedSettings) {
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
  st.savedOk = false;
  st.downloadId = null;
  await persistArmed();
  await setBadge(tabId, 'saving');
  await flushPersist(tabId);
  const settings = await getSettings();
  const wantVideo = resolveIncludeVideo(includeVideo, settings);
  const videoWasRecording = videoTabId === tabId;
  const videoPromise =
    videoTabId === tabId ? stopVideo() : Promise.resolve(null);
  let exported = false;
  try {
    const stillOnOrigin = await tabStillMatchesArm(tabId, st.originPattern);
    if (stopReason !== 'tab-closed' && stillOnOrigin) {
      try {
        const tab = await chrome.tabs.get(tabId);
        if (typeof tab.windowId === 'number') {
          await chrome.windows.update(tab.windowId, { focused: true });
        }
        await chrome.tabs.update(tabId, { active: true });
      } catch {
        /* the tab may already be gone */
      }
      await captureShot(tabId, st, { force: true });
    }
    await stopPageHooks(tabId);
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
    const coverage = serializeCoverage(st.coverage, {
      stoppedAt: nowMs(),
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
    const hold = settings.managed.requireReviewBeforeShare === true;
    await persistArmed();
    const downloadId = hold
      ? null
      : await chrome.downloads.download({
          url: dataUrl,
          filename: `${folder}/${filename}`,
          saveAs: false,
        });
    st.downloadId = typeof downloadId === 'number' ? downloadId : null;
    st.saveFilename = filename;
    await persistArmed();
    exported = true;
    try {
      if (!recoveryDisabled(settings) || hold) {
        await saveLastExport({
          filename,
          mime: 'application/zip',
          bytes: buffer,
        });
      } else {
        await deleteLastExport();
      }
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
      pendingReview: hold,
      notices: saveNotices({
        hidingEnabled: settings.obfuscationEnabled,
        videoIncluded: Boolean(videoBlob && videoBlob.size > 0),
        videoWasRecording,
        hasHar: events.some((e) => e.kind === 'network'),
        captureBodies: settings.captureBodies,
      }),
    });
    st.savedOk = true;
    await persistArmed();
  } finally {
    await videoPromise;
    await stopPageHooks(tabId);
    if (videoTabId === tabId) await stopVideo();
    await deleteNotes(tabId);
    tabs.delete(tabId);
    await deleteSession(tabId);
    await deleteShotsForTab(tabId);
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
  const frameId = sender.frameId;
  const outcome = recordCapturedEvent(
    st,
    { ...msg.event, frameId },
    chrome.runtime.id,
  );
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
    if (msg?.type === 'qr:page-cut') {
      const tabId = sender.tab?.id;
      const st = tabId != null ? tabs.get(tabId) : undefined;
      if (st?.status === 'armed') markPageCaptureCut(st.coverage);
      return false;
    }
    if (msg?.type === 'qr:frames-changed') {
      const tabId = sender.tab?.id;
      const st = tabId != null ? tabs.get(tabId) : undefined;
      if (tabId != null && st?.status === 'armed') {
        void injectCapture(tabId, st, 'new');
      }
      return false;
    }
    void (async () => {
      await restoreReady;
      if (msg?.type === 'qr:focus-tab') {
        const focusId = Number(msg.tabId);
        if (Number.isFinite(focusId)) {
          try {
            const tab = await chrome.tabs.get(focusId);
            if (tab.windowId != null) {
              await chrome.windows.update(tab.windowId, { focused: true });
            }
            await chrome.tabs.update(focusId, { active: true });
          } catch {
            /* tab may be gone */
          }
        }
        sendResponse({ ok: true });
        return;
      }
      if (msg?.type === 'qr:get-status') {
        const settingsForTtl = await getSettings({ reload: true });
        const ttl = retentionMs(settingsForTtl.managed, SESSION_TTL_MS);
        await purgeExpiredLastExport(ttl, nowMs());
        await deleteExpiredShots(nowMs(), ttl);
        const tabId = (msg.tabId as number) || (await activeTabId());
        const st = tabId ? tabs.get(tabId) : undefined;
        const settings = await getSettings();
        const saved = await readLastSave();
        const lastSave = saved.lastSave;
        const otherRecording = [...tabs.entries()].find(
          ([id, row]) =>
            id !== tabId && (row.status === 'armed' || row.status === 'saving'),
        );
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
          checkpointIssue: st?.checkpointIssue ?? (st?.notesIssue ? 'write' : null),
          captureBodies: settings.captureBodies,
          locked: settings.locked,
          managed: settings.managed,
          managedReadFailed: settings.managedReadFailed,
          recordingTabId: otherRecording?.[0] ?? null,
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
      if (msg?.type === 'qr:mark-reviewed' || msg?.type === 'qr:release-reviewed') {
        const viewerUrl = chrome.runtime.getURL('viewer.html');
        if (!isViewerSender(sender.url, viewerUrl)) {
          sendResponse({ ok: false });
          return;
        }
        const saved = await readLastSave();
        const lastSave = saved.lastSave;
        const settings = await getSettings();
        const fromCheckbox = msg?.type === 'qr:mark-reviewed';
        if (fromCheckbox && !canMarkReviewed(msg.confirmed)) {
          sendResponse({ ok: false });
          return;
        }
        const held = Boolean(lastSave?.pendingReview || lastSave?.pendingRecovered);
        let reviewedRow = held ? ((await loadReviewedExport()) ?? null) : null;
        if (held && lastSave && reviewedRow) {
          const original = await loadLastExport();
          if (!original) {
            sendResponse({ ok: false });
            return;
          }
          const originalSha256 = await sha256Hex(original.bytes);
          if (
            !reviewedCopyMatchesOriginal({
              originalFilename: lastSave.filename,
              originalSha256,
              reviewedSourceFilename: reviewedRow.sourceFilename,
              reviewedSourceSha256: reviewedRow.sourceSha256,
            })
          ) {
            // Bind on first confirm if the viewer stored the copy without hashes.
            if (
              fromCheckbox &&
              !reviewedRow.sourceSha256 &&
              original.filename === lastSave.filename
            ) {
              reviewedRow = {
                ...reviewedRow,
                sourceFilename: lastSave.filename,
                sourceSha256: originalSha256,
              };
              await saveReviewedExport(reviewedRow);
            } else {
              sendResponse({ ok: false });
              return;
            }
          }
        }
        if (
          held &&
          !canReleaseReviewed({
            confirmed: msg.confirmed,
            alreadyReviewed: lastSave?.reviewed === true,
            hasReviewedExport: Boolean(reviewedRow),
            fromCheckbox,
          })
        ) {
          sendResponse({ ok: false });
          return;
        }
        if (lastSave && held && reviewedRow) {
          const bytes = new Uint8Array(reviewedRow.bytes);
          let binary = '';
          for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
          const mime = reviewedRow.mime || 'application/zip';
          const dataUrl = `data:${mime};base64,${btoa(binary)}`;
          const downloadId = await chrome.downloads.download({
            url: dataUrl,
            filename: `${lastSave.folder}/${reviewedRow.filename}`,
            saveAs: false,
          });
          await rememberLastSave({
            ...lastSave,
            downloadId: typeof downloadId === 'number' ? downloadId : null,
            pendingReview: false,
            pendingRecovered: false,
            reviewed: true,
          });
          if (recoveryDisabled(settings)) await deleteLastExport();
        } else if (lastSave && fromCheckbox) {
          await rememberLastSave({ ...lastSave, reviewed: true });
        } else if (!fromCheckbox) {
          sendResponse({ ok: false });
          return;
        }
        sendResponse({ ok: true });
        return;
      }
      if (msg?.type === 'qr:save-recovered') {
        const saved = await readLastSave();
        const lastSave = saved.lastSave;
        if (lastSave?.pendingReview) {
          sendResponse({ ok: false });
          return;
        }
        if (lastSave?.pendingRecovered) {
          const row = await loadLastExport();
          if (row) {
            const bytes = new Uint8Array(row.bytes);
            let binary = '';
            for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
            const dataUrl = `data:application/zip;base64,${btoa(binary)}`;
            const downloadId = await chrome.downloads.download({
              url: dataUrl,
              filename: `${lastSave.folder}/${lastSave.filename}`,
              saveAs: false,
            });
            await rememberLastSave({
              ...lastSave,
              downloadId: typeof downloadId === 'number' ? downloadId : null,
              pendingRecovered: false,
            });
          }
        }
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
