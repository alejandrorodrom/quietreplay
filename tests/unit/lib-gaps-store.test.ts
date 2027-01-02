/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import JSZip from 'jszip';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  defaultZipFilename,
  hostFromUrl,
  sanitizeZipFilename,
} from '../../lib/filename';
import {
  isExtensionNoise,
  isExtensionUrl,
  stripExtensionFrames,
} from '../../lib/filter-extension';
import { sourceLabel } from '../../lib/console-line';
import {
  coverageBaseMs,
  coverageGaps,
  markBridgeAttached,
  markBodiesTruncated,
  markCheckpointTail,
  markPageCaptureCompromised,
  markPageCaptureCut,
  markScreenshotsDropped,
  markUnrecordedFrame,
  newCoverageDraft,
  normalizeCoverageDraft,
  serializeCoverage,
  unrecordedFrameLabel,
} from '../../lib/coverage';
import {
  bodyLookupKeys,
  forgetNetworkBody,
  lookupNetworkBody,
  recordCapturedEvent,
  trimBodiesToCap,
} from '../../lib/capture-record';
import { CircularBuffer, MAX_NETWORK_BODY_CHARS, eventBodyChars } from '../../lib/buffer';
import {
  checkpointEventKey,
  notesForTab,
  restoreBufferFromCheckpoint,
} from '../../lib/checkpoint-notes';
import {
  deleteNotesRow,
  persistNotesRow,
  readAllNotesRows,
  readNotesRow,
} from '../../lib/notes-mirror';
import { sanitizePageWorldEvent } from '../../lib/page-event';
import {
  defaultBundleFilename,
  isQuietReplayBundle,
  loadBundleZip,
  peekZipKind,
  slugifyCaseLabel,
} from '../../lib/bundle';
import { buildShareCopy, shareCopyContents } from '../../lib/share-copy';
import { buildZipBlob } from '../../lib/zip';
import { DEFAULT_SETTINGS, type CapturedEvent } from '../../lib/types';
import {
  loadLastExport,
  saveLastExport,
  deleteLastExport,
  loadReviewedExport,
  saveReviewedExport,
} from '../../lib/last-export';
import {
  clearSessionsForTests,
  deleteAllSessions,
  deleteSession,
  loadAllSessions,
  loadSession,
  saveSession,
} from '../../lib/session-store';
import {
  deleteAllShots,
  deleteExpiredShots,
  deleteShotsForTab,
  loadShotsForTab,
  mergeShots,
  saveShot,
} from '../../lib/shot-store';
import { newCoverageDraft as draft } from '../../lib/coverage';

function armedState() {
  return {
    status: 'armed',
    buffer: new CircularBuffer(),
    token: 'tok',
    networkBodies: new Map(),
    networkBodyChars: 0,
    coverage: newCoverageDraft(1_000, true),
    capNotice: null as import('../../lib/coverage').CapKind | null,
  };
}

describe('coverage, capture and checkpoint gaps', () => {
  it('marks page cuts and normalizes screenshot caps', () => {
    const coverage = newCoverageDraft(1_000, false);
    markCheckpointTail(coverage, 10);
    markCheckpointTail(coverage, 5);
    markBridgeAttached(coverage, 1_000);
    markBridgeAttached(coverage, 2_000);
    markUnrecordedFrame(coverage, '', 1);
    markUnrecordedFrame(coverage, 'https://frame.test/*', 3);
    markUnrecordedFrame(coverage, 'https://frame.test/*', 3);
    markBodiesTruncated(coverage);
    markScreenshotsDropped(coverage);
    markPageCaptureCut(coverage);
    markPageCaptureCompromised(coverage);
    coverage.dropped = 'screenshots';
    coverage.cap = 'events';
    normalizeCoverageDraft(coverage);
    expect(coverage.dropped).toBe('start');
    coverage.dropped = 'screenshots';
    coverage.cap = 'bodies';
    normalizeCoverageDraft(coverage);
    expect(coverage.dropped).toBe('bodies');
    coverage.dropped = 'screenshots';
    coverage.cap = null;
    normalizeCoverageDraft(coverage);
    expect(coverage.truncated).toBe(false);
    expect(unrecordedFrameLabel('', 1)).toBe('');
    expect(coverageBaseMs(undefined, 9)).toBe(9);
    expect(coverageGaps(undefined, '2027-01-01T00:00:00.000Z')).toEqual([]);
    const serialized = serializeCoverage(newCoverageDraft(1_000, true), {
      stoppedAt: 2_000,
      stopReason: 'user',
      videoIncluded: false,
      hidingEnabled: true,
    });
    expect(serialized.pageCaptureCut).toBeUndefined();
    const gaps = coverageGaps(
      {
        ...serialized,
        startedAt: 'bad',
        stoppedAt: 'bad',
        interrupted: true,
        interruptedAt: 'bad',
        videoLost: true,
        truncated: true,
        dropped: 'start',
        lostTailMs: 10,
        unrecordedFrames: ['https://x.test'],
        deniedOrigins: ['https://y.test'],
        bridge: [{ from: 'bad', to: null }],
      },
      'also-bad',
    );
    expect(gaps.length).toBeGreaterThan(0);
  });

  it('looks up bodies, trims event payloads and drops late bodies', () => {
    expect(lookupNetworkBody([], { method: 'GET' })).toBeUndefined();
    expect(lookupNetworkBody(new Map(), { method: 'GET' })).toBeUndefined();
    expect(bodyLookupKeys({ requestId: 'r1' })[0]).toContain('r1');
    expect(eventBodyChars({ kind: 'click', t: 1, selector: 'a' })).toBe(0);

    const st = armedState();
    recordCapturedEvent(st, {
      kind: 'network',
      t: 2,
      method: 'GET',
      url: 'https://example.com',
      status: 200,
      durationMs: 1,
      resourceType: 'fetch',
      requestBody: 'abcd',
      responseBody: 'efgh',
      token: 'tok',
    });
    st.networkBodyChars = MAX_NETWORK_BODY_CHARS + 8;
    expect(trimBodiesToCap(st)).toBe('bodies');
    const kept = st.buffer.snapshot()[0];
    expect(kept?.kind === 'network' ? kept.requestBody : 'x').toBeUndefined();

    const late = armedState();
    recordCapturedEvent(late, {
      kind: 'click',
      t: 50,
      selector: 'a',
      token: 'tok',
    });
    late.coverage.truncated = true;
    expect(
      recordCapturedEvent(late, {
        kind: 'network-body',
        t: 1,
        method: 'GET',
        url: 'https://old.test',
        responseBody: '{}',
        token: 'tok',
        pageWorld: true,
      }).accepted,
    ).toBe(false);
    expect(
      recordCapturedEvent(late, {
        kind: 'network-body',
        t: 50,
        method: 'GET',
        url: 'https://old.test',
        token: 'tok',
        pageWorld: true,
      }).accepted,
    ).toBe(false);

    const drop = armedState();
    drop.networkBodyChars = 1;
    forgetNetworkBody(drop, {
      kind: 'network',
      method: 'GET',
      url: 'https://example.com',
      t: 1,
      requestBody: 'abcdef',
    });
    expect(drop.networkBodyChars).toBe(0);

    expect(recordCapturedEvent(armedState(), { kind: 'click', token: 'nope' }).accepted).toBe(
      false,
    );
    const idle = armedState();
    idle.status = 'idle';
    expect(recordCapturedEvent(idle, { kind: 'click', token: 'tok' }).accepted).toBe(false);
  });

  it('builds checkpoint keys and restores mixed notes', () => {
    expect(
      checkpointEventKey({ kind: 'click', t: 1, selector: 'a' }),
    ).toContain('click|1|a|');
    expect(
      checkpointEventKey({
        kind: 'keydown',
        t: 1,
        selector: 'a',
      }),
    ).toContain('keydown');
    expect(
      checkpointEventKey({ kind: 'navigation', t: 1, url: '', title: '' }),
    ).toContain('navigation');
    expect(
      checkpointEventKey({
        kind: 'network',
        t: 1,
        method: 'GET',
        url: '/',
        status: 200,
        durationMs: 1,
        resourceType: 'fetch',
      }),
    ).toContain('network');
    expect(
      checkpointEventKey({ kind: 'env', t: 1, userAgent: '', viewport: [0, 0], dpr: 1, locale: '', timezone: '', url: '', title: '' }),
    ).toContain('env');
    expect(
      checkpointEventKey({
        kind: 'screenshot',
        t: 1,
        id: 's',
        mime: 'image/png',
        dataUrl: 'data:,',
      }),
    ).toContain('screenshot');
    expect(notesForTab(undefined, 1, 'tok')).toEqual([]);
    expect(
      notesForTab({ '1': { token: 'other', events: [], savedAt: 1 } }, 1, 'tok'),
    ).toEqual([]);
    const restored = restoreBufferFromCheckpoint(
      [{ kind: 'screenshot', t: 1, id: 's', mime: 'image/png', dataUrl: 'x' }],
      [{ kind: 'click', t: 2, selector: 'a' }],
      [{ kind: 'click', t: 3, selector: 'b' } as CapturedEvent],
    );
    expect(restored.size).toBe(1);
  });
});

describe('page-world, zip, bundle and share gaps', () => {
  it('rejects malformed page events and keeps truncated bodies', () => {
    expect(sanitizePageWorldEvent(null)).toBeNull();
    expect(sanitizePageWorldEvent({ kind: 'console' })).toBeNull();
    expect(sanitizePageWorldEvent({ kind: 'error', t: 1 })).toBeNull();
    expect(sanitizePageWorldEvent({ kind: 'navigation', t: 1 })).toBeNull();
    expect(sanitizePageWorldEvent({ kind: 'env', t: 1 })).toBeNull();
    const env = sanitizePageWorldEvent({
      kind: 'env',
      t: 1,
      url: 'https://example.com',
      viewport: 'nope',
    });
    expect(env?.viewport).toEqual([0, 0]);
    expect(
      sanitizePageWorldEvent({
        kind: 'network',
        t: 1,
        method: 'GET',
      }),
    ).toBeNull();
    expect(
      sanitizePageWorldEvent({
        kind: 'network-body',
        t: 1,
        method: 'GET',
        url: 'https://example.com',
      }),
    ).toBeNull();
    const headers = sanitizePageWorldEvent({
      kind: 'network',
      t: 1,
      method: 'GET',
      url: 'https://example.com',
      requestHeaders: { ok: '1', skip: 2 },
      requestBody: 'x'.repeat(2 * 1024 * 1024),
      requestEncoding: 'base64',
      resourceType: 'xhr',
    });
    expect(headers?.bodyTruncated).toBe(true);
    expect(
      sanitizePageWorldEvent({
        kind: 'console',
        t: 1,
        args: [1, 'ok'],
      })?.args,
    ).toEqual(['1', 'ok']);
  });

  it('exports optional console fields, screenshots and unknown kinds', async () => {
    const events: CapturedEvent[] = [
      {
        kind: 'console',
        t: 1,
        level: 'log',
        args: ['hi'],
        source: 'app.js',
        stack: 'stack',
        pageWorld: true,
      },
      {
        kind: 'error',
        t: 2,
        message: 'bad',
        source: 'app.js',
        stack: 'stack',
        pageWorld: true,
      },
      {
        kind: 'screenshot',
        t: 3,
        id: 'a',
        mime: 'image/png',
        dataUrl: 'not-a-data-url',
      },
      {
        kind: 'screenshot',
        t: 4,
        id: 'b',
        mime: 'image/png',
        dataUrl: 'data:image/png;base64,YQ==',
      },
      {
        kind: 'screenshot',
        t: 5,
        id: 'c',
        mime: 'image/jpeg',
        dataUrl: 'data:image/jpeg;base64,YQ==',
      },
      {
        kind: 'network',
        t: 6,
        method: 'GET',
        url: 'https://example.com',
        status: 200,
        durationMs: 1,
        resourceType: 'fetch',
        requestHeaders: { accept: 'application/json' },
        responseHeaders: { 'content-type': 'application/json' },
        requestBody: '{}',
        responseBody: '{}',
        pageWorld: true,
      },
      { kind: 'heartbeat', t: 7 } as unknown as CapturedEvent,
    ];
    const { blob } = await buildZipBlob(events, DEFAULT_SETTINGS, {
      extensionVersion: '2.1.2',
    });
    const zip = await JSZip.loadAsync(blob);
    expect(zip.file('console.json')).toBeTruthy();
    expect(zip.file('network.har')).toBeTruthy();
  });

  it('covers bundle peek failures and share-copy locales', async () => {
    expect(await peekZipKind(new Blob(['nope']))).toBe('unknown');
    const badBundle = new JSZip();
    badBundle.file('bundle.json', '{');
    expect(await peekZipKind(await badBundle.generateAsync({ type: 'blob' }))).toBe(
      'unknown',
    );
    const badReport = new JSZip();
    badReport.file('report.json', '{');
    expect(await peekZipKind(await badReport.generateAsync({ type: 'blob' }))).toBe(
      'unknown',
    );
    expect(isQuietReplayBundle(null)).toBe(false);
    expect(slugifyCaseLabel('')).toBe('case.zip');
    expect(slugifyCaseLabel('...Weird')).toMatch(/weird/);
    expect(defaultBundleFilename()).toMatch(/^quietreplay-bundle-/);

    const zip = new JSZip();
    zip.file('bundle.json', JSON.stringify({ schema: 'nope' }));
    await expect(
      loadBundleZip(await zip.generateAsync({ type: 'blob' })),
    ).rejects.toBeTruthy();

    expect(
      shareCopyContents({
        omittedVideo: false,
        hadVideo: true,
        hasHar: true,
        hasConsole: true,
        locale: 'es',
      }),
    ).toContain('lista de red');
    expect(
      shareCopyContents({
        omittedVideo: true,
        hadVideo: true,
        hasHar: false,
        hasConsole: false,
        locale: 'es',
      }),
    ).toContain('sin video');
    expect(
      shareCopyContents({
        omittedVideo: false,
        hadVideo: true,
        hasHar: true,
        hasConsole: true,
        locale: 'en',
      }),
    ).toContain('network list');

    const source = new JSZip();
    source.file('report.json', '{');
    source.file('manifest.json', '{');
    source.file('console.json', '[]');
    const copied = await buildShareCopy(await source.generateAsync({ type: 'blob' }), {
      removeVideo: false,
      locale: 'es',
    });
    const out = await JSZip.loadAsync(copied.bytes);
    expect(await out.file('report.json')!.async('string')).toContain('shareCopy');
  });
});

describe('filename, extension noise and source labels', () => {
  it('sanitizes empty names and hidden hosts', () => {
    expect(sanitizeZipFilename('???')).toBe('-.zip');
    expect(sanitizeZipFilename('')).toBe('');
    expect(defaultZipFilename('example.com', { hideHost: true })).toContain(
      '-page.zip',
    );
    expect(hostFromUrl(undefined)).toBe('page');
    expect(hostFromUrl('not a url')).toBe('page');
    expect(isExtensionUrl('')).toBe(false);
    expect(isExtensionUrl('https://x.test/chrome-extension://abc', 'abc')).toBe(
      true,
    );
    expect(
      isExtensionNoise({ kind: 'console', args: 'nope' }, 'abc'),
    ).toBe(false);
    expect(
      isExtensionNoise(
        { kind: 'error', message: 'ok', source: 'chrome-extension://abc/x' },
        'abc',
      ),
    ).toBe(true);
    expect(stripExtensionFrames(undefined)).toBeUndefined();
    expect(
      stripExtensionFrames('ok\nchrome-extension://abc/x\nid-line abc', 'abc'),
    ).toBe('ok');
    expect(sourceLabel('http://[bad', 3)).toContain('http://[bad');
  });
});

describe('notes mirror default store', () => {
  const session = new Map<string, unknown>();

  beforeEach(() => {
    session.clear();
    vi.stubGlobal('chrome', {
      storage: {
        session: {
          async get(keys: string | string[]) {
            const list = Array.isArray(keys) ? keys : [keys];
            const out: Record<string, unknown> = {};
            for (const key of list) {
              if (session.has(key)) out[key] = session.get(key);
            }
            return out;
          },
          async set(items: Record<string, unknown>) {
            for (const [key, value] of Object.entries(items)) session.set(key, value);
          },
          async remove(keys: string | string[]) {
            const list = Array.isArray(keys) ? keys : [keys];
            for (const key of list) session.delete(key);
          },
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads and deletes rows through chrome.storage.session', async () => {
    await persistNotesRow(4, {
      token: 'tok',
      events: [{ kind: 'click', t: 1, selector: 'a' }],
      savedAt: 1,
    });
    expect((await readNotesRow(4))?.token).toBe('tok');
    expect(await readNotesRow(9)).toBeUndefined();
    expect(await readAllNotesRows([])).toEqual({});
    expect((await readAllNotesRows([4, 9]))['4']?.token).toBe('tok');
    await deleteNotesRow(4);
    expect(await readNotesRow(4)).toBeUndefined();
  });
});

describe('IndexedDB missing and error paths', () => {
  afterEach(async () => {
    await clearSessionsForTests();
  });

  it('no-ops last export, sessions and shots when IndexedDB is missing', async () => {
    const previous = globalThis.indexedDB;
    // @ts-expect-error test removes the API
    delete globalThis.indexedDB;
    await saveLastExport({
      filename: 'a.zip',
      mime: 'application/zip',
      bytes: new ArrayBuffer(0),
    });
    expect(await loadLastExport()).toBeUndefined();
    await saveReviewedExport({
      filename: 'b.zip',
      mime: 'application/zip',
      bytes: new ArrayBuffer(0),
    });
    expect(await loadReviewedExport()).toBeUndefined();
    await deleteLastExport();
    expect(await loadSession(1)).toBeUndefined();
    expect(await loadAllSessions()).toEqual([]);
    await deleteSession(1);
    await deleteAllSessions();
    await saveShot(1, 'tok', {
      kind: 'screenshot',
      t: 1,
      id: 's',
      mime: 'image/png',
      dataUrl: 'data:,',
    });
    expect(await loadShotsForTab(1, 'tok')).toEqual([]);
    await deleteShotsForTab(1);
    await deleteAllShots();
    await deleteExpiredShots();
    globalThis.indexedDB = previous;
  });

  it('merges screenshots and drops undated shot rows', async () => {
    const events: CapturedEvent[] = [
      {
        kind: 'screenshot',
        t: 1,
        id: 'keep',
        mime: 'image/png',
        dataUrl: 'a',
      },
    ];
    expect(mergeShots(events, [])).toBe(events);
    const merged = mergeShots(events, [
      {
        kind: 'screenshot',
        t: 2,
        id: 'keep',
        mime: 'image/png',
        dataUrl: 'a',
      },
      {
        kind: 'screenshot',
        t: 3,
        id: 'extra',
        mime: 'image/png',
        dataUrl: 'b',
      },
      { kind: 'click', t: 4, selector: 'a' },
    ]);
    expect(merged).toHaveLength(2);
  });
});

describe('session save without IndexedDB memory path', () => {
  it('keeps a checkpoint in memory when IndexedDB rejects a non-quota error', async () => {
    const previous = globalThis.indexedDB;
    (globalThis as { indexedDB: unknown }).indexedDB = {
      open() {
        const req = {
          result: {
            objectStoreNames: { contains: () => true },
            createObjectStore() {
              return {};
            },
            close() {},
            transaction() {
              return {
                objectStore() {
                  return {
                    put() {
                      const reqPut = {
                        result: undefined,
                        error: new Error('disk'),
                        onsuccess: null as ((ev?: unknown) => void) | null,
                        onerror: null as ((ev?: unknown) => void) | null,
                      };
                      queueMicrotask(() => reqPut.onerror?.());
                      return reqPut;
                    },
                    get() {
                      const reqGet = {
                        result: undefined,
                        error: null,
                        onsuccess: null as ((ev?: unknown) => void) | null,
                        onerror: null as ((ev?: unknown) => void) | null,
                      };
                      queueMicrotask(() => reqGet.onsuccess?.());
                      return reqGet;
                    },
                    getAll() {
                      const reqAll = {
                        result: undefined,
                        error: null,
                        onsuccess: null as ((ev?: unknown) => void) | null,
                        onerror: null as ((ev?: unknown) => void) | null,
                      };
                      queueMicrotask(() => reqAll.onsuccess?.());
                      return reqAll;
                    },
                    delete() {
                      const reqDel = {
                        result: undefined,
                        error: null,
                        onsuccess: null as ((ev?: unknown) => void) | null,
                        onerror: null as ((ev?: unknown) => void) | null,
                      };
                      queueMicrotask(() => reqDel.onsuccess?.());
                      return reqDel;
                    },
                    clear() {
                      const reqClear = {
                        result: undefined,
                        error: null,
                        onsuccess: null as ((ev?: unknown) => void) | null,
                        onerror: null as ((ev?: unknown) => void) | null,
                      };
                      queueMicrotask(() => reqClear.onsuccess?.());
                      return reqClear;
                    },
                  };
                },
              };
            },
          },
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
    const result = await saveSession({
      tabId: 11,
      token: 'tok',
      eventName: 'qr',
      coverage: draft(1, true),
      capNotice: null,
      lastCaptureAt: 0,
      events: [],
      bodies: [],
      networkBodyChars: 0,
      interrupted: false,
      videoWanted: false,
      savedAt: Date.now(),
    });
    expect(result.ok).toBe(false);
    expect(await loadAllSessions()).toEqual([]);
    globalThis.indexedDB = previous;
    await clearSessionsForTests();
  });
});
