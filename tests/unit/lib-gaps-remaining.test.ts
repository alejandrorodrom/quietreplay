/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
/** @vitest-environment happy-dom */
import JSZip from 'jszip';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MAX_SCREENSHOTS, CircularBuffer } from '../../lib/buffer';
import { recordCapturedEvent } from '../../lib/capture-record';
import { notesForTab } from '../../lib/checkpoint-notes';
import { newCoverageDraft } from '../../lib/coverage';
import {
  describeClickTarget,
  describeControl,
  keydownFieldType,
} from '../../lib/describe-target';
import { defaultZipFilename } from '../../lib/filename';
import { buildHar } from '../../lib/har';
import { loadQuietReplayCase } from '../../lib/load-case';
import {
  loadReviewedExport,
  saveReviewedExport,
} from '../../lib/last-export';
import { redactCapturedEvent, redactSessionForStore } from '../../lib/redact-checkpoint';
import { renderReportMarkdown, type ReportJson } from '../../lib/report';
import { buildShareCopy } from '../../lib/share-copy';
import {
  deleteShotsForTab,
  loadShotsForTab,
  saveShot,
} from '../../lib/shot-store';
import { DEFAULT_SETTINGS, type CapturedEvent } from '../../lib/types';
import { buildZipBlob } from '../../lib/zip';
import { buildBundleZip, defaultBundleFilename } from '../../lib/bundle';

function armedState() {
  return {
    status: 'armed',
    buffer: new CircularBuffer(),
    token: 'tok',
    networkBodies: new Map(),
    networkBodyChars: 0,
    coverage: newCoverageDraft(1_000, true),
    capNotice: null as 'events' | 'bodies' | null,
  };
}

describe('remaining lib gaps', () => {
  it('redacts checkpoint events that omit optional fields', () => {
    const settings = { ...DEFAULT_SETTINGS, obfuscationEnabled: true };
    const events: CapturedEvent[] = [
      { kind: 'console', t: 1, level: 'log', args: ['ok'] },
      { kind: 'error', t: 2, message: 'bad' },
      {
        kind: 'network',
        t: 3,
        method: 'GET',
        url: 'https://example.com',
        status: 200,
        durationMs: 1,
        resourceType: 'fetch',
        requestHeaders: { Accept: 'application/json', 'Content-Type': '' },
        responseHeaders: { 'content-type': 'application/json' },
      },
      { kind: 'click', t: 4, selector: 'button' },
    ];
    for (const event of events) {
      redactCapturedEvent(event, settings);
    }
    const session = redactSessionForStore(
      {
        tabId: 1,
        token: 'tok',
        eventName: 'qr',
        coverage: newCoverageDraft(1, true),
        capNotice: null,
        lastCaptureAt: 0,
        events,
        bodies: [['k', { body: 'plain' }]],
        networkBodyChars: 5,
        interrupted: false,
        videoWanted: false,
        savedAt: 1,
      },
      { ...DEFAULT_SETTINGS, obfuscationEnabled: false },
    );
    expect(session.bodies[0]?.[0]).toBe('k');
    expect(notesForTab({ '1': { token: 'tok', savedAt: 1 } as never }, 1, 'tok')).toEqual(
      [],
    );
  });

  it('drops the oldest screenshot when the shot cap is hit', () => {
    const st = armedState();
    for (let i = 0; i < MAX_SCREENSHOTS + 1; i++) {
      recordCapturedEvent(st, {
        kind: 'screenshot',
        t: i + 1,
        id: `s${i}`,
        mime: 'image/png',
        dataUrl: 'data:image/png;base64,YQ==',
        token: 'tok',
      });
    }
    expect(st.coverage.screenshotsDropped).toBe(true);
    expect(
      recordCapturedEvent(st, {
        kind: 'network-body',
        t: 1,
        method: 'GET',
        url: 'https://example.com',
        token: 'tok',
      }).accepted,
    ).toBe(false);
  });

  it('labels wrapping fields that only have a select and empty labels', () => {
    document.body.innerHTML = `<label>   <select id="kind"></select></label>`;
    expect(describeControl(document.getElementById('kind') as HTMLSelectElement)).toBe(
      'kind',
    );
    document.body.innerHTML = `<div class="form-field"><select id="inner" name="planName"></select></div>`;
    expect(describeClickTarget(document.querySelector('select'))).toBe('plan Name');

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const foreign = document.createElementNS('http://www.w3.org/2000/svg', 'foreignObject');
    svg.append(foreign);
    document.body.replaceChildren(svg);

    const host = document.createElement('div');
    host.setAttribute('contenteditable', 'true');
    const child = document.createElement('span');
    host.append(child);
    document.body.append(host);
    Object.defineProperty(child, 'isContentEditable', { value: false });
    expect(keydownFieldType(child)).toBe('contenteditable');
  });

  it('loads a case whose console and events files are missing', async () => {
    const report: ReportJson = {
      schema: 'quietreplay/v1',
      createdAt: '2027-01-01T00:00:00.000Z',
      extensionVersion: '2.1.2',
      page: { url: 'https://example.com', title: 'T' },
      environment: {
        userAgent: 'ua',
        viewport: [1, 1],
        dpr: 1,
        locale: 'en',
        timezone: 'UTC',
      },
      window: {
        from: '2027-01-01T00:00:00.000Z',
        to: '2027-01-01T00:00:01.000Z',
        seconds: 1,
      },
      summary: { errors: 0, failedRequests: 0, clicks: 0, screenshots: 0 },
      errors: [],
      failedRequests: [],
      steps: [],
      files: {
        har: null,
        console: 'console.json',
        events: 'events.json',
        screenshots: ['missing.png'],
        video: 'missing.webm',
      },
      redaction: { version: 1, enabled: false, customRules: 0 },
    };
    const zip = new JSZip();
    zip.file('report.json', JSON.stringify(report));
    const loaded = await loadQuietReplayCase(await zip.generateAsync({ type: 'blob' }));
    expect(loaded.console).toEqual([]);
    expect(loaded.events).toEqual([]);
    expect(loaded.screenshots).toEqual([]);
    expect(loaded.video).toBeNull();
  });

  it('rewrites a share copy that drops video notes and keeps a report without page', async () => {
    const zip = new JSZip();
    zip.file('video.webm', new Uint8Array([1]));
    zip.file(
      'report.json',
      JSON.stringify({
        locale: 'en',
        files: { video: 'video.webm' },
        coverage: { videoIncluded: true },
        notHidden: ['A video is included.', 'Screenshots stay visible.'],
        page: { url: 'https://example.com', title: 'T' },
        redaction: { enabled: false },
        steps: [],
        errors: [],
        failedRequests: [],
        environment: {
          userAgent: 'ua',
          viewport: [1, 1],
          dpr: 1,
          locale: 'en',
          timezone: 'UTC',
        },
        createdAt: '2027-01-01T00:00:00.000Z',
      }),
    );
    zip.file('manifest.json', JSON.stringify({ extensionVersion: '2.1.2' }));
    const copied = await buildShareCopy(await zip.generateAsync({ type: 'blob' }), {
      removeVideo: true,
    });
    expect(copied.omittedVideo).toBe(true);

    const bare = new JSZip();
    bare.file('report.json', JSON.stringify({ locale: 'fr', shareCopy: false }));
    const rewritten = await buildShareCopy(await bare.generateAsync({ type: 'blob' }), {
      removeVideo: false,
      locale: 'es',
    });
    const out = await JSZip.loadAsync(rewritten.bytes);
    expect(await out.file('report.json')!.async('string')).toContain('shareCopy');
  });

  it('builds a ZIP when the env URL is invalid and optional fields are absent', async () => {
    const { filename } = await buildZipBlob(
      [
        {
          kind: 'env',
          t: 1,
          userAgent: 'ua',
          viewport: [1, 1],
          dpr: 1,
          locale: 'en',
          timezone: 'UTC',
          url: 'http://[bad',
          title: 'T',
        },
        { kind: 'console', t: 2, level: 'log', args: ['x'] },
        { kind: 'error', t: 3, message: 'e' },
        {
          kind: 'navigation',
          t: 4,
          url: 'https://example.com',
          title: 'T',
        },
        { kind: 'click', t: 5, selector: 'a', text: 'Go' },
      ],
      { ...DEFAULT_SETTINGS, obfuscationEnabled: true },
      { extensionVersion: '2.1.2' },
    );
    expect(filename).toContain('-page.zip');
    expect(defaultZipFilename('')).toContain('-page.zip');
  });

  it('covers HAR cookie flags without values and empty bundle names', async () => {
    const har = buildHar([
      {
        kind: 'network',
        t: 1,
        method: 'GET',
        url: 'https://example.com/?q=1',
        status: 200,
        durationMs: 1,
        resourceType: 'fetch',
        responseHeaders: {
          'set-cookie': 'sid=abc; Path=; Domain=; Expires=; Secure',
        },
        responseBody: 'YQ',
        responseEncoding: 'base64',
      },
    ]) as {
      log: {
        entries: { response: { cookies: { path?: string; secure?: boolean }[] } }[];
      };
    };
    expect(har.log.entries[0]?.response.cookies[0]?.secure).toBe(true);

    const empty = await buildBundleZip({
      title: '   ',
      filename: '',
      cases: [
        {
          label: '  ',
          zipBlob: await (async () => {
            const inner = new JSZip();
            inner.file(
              'report.json',
              JSON.stringify({
                schema: 'quietreplay/v1',
                createdAt: '2027-01-01T00:00:00.000Z',
                extensionVersion: '2.1.2',
                page: { url: 'https://example.com', title: 'T' },
                environment: {
                  userAgent: 'ua',
                  viewport: [1, 1],
                  dpr: 1,
                  locale: 'en',
                  timezone: 'UTC',
                },
                window: {
                  from: '2027-01-01T00:00:00.000Z',
                  to: '2027-01-01T00:00:01.000Z',
                  seconds: 1,
                },
                summary: {
                  errors: 0,
                  failedRequests: 0,
                  clicks: 0,
                  screenshots: 0,
                },
                errors: [],
                failedRequests: [],
                steps: [],
                files: {
                  har: null,
                  console: 'console.json',
                  events: 'events.json',
                  screenshots: [],
                  video: null,
                },
                redaction: { version: 1, enabled: false, customRules: 0 },
              }),
            );
            inner.file('console.json', '[]');
            inner.file('events.json', '[]');
            return inner.generateAsync({ type: 'blob' });
          })(),
        },
      ],
    });
    expect(empty.bundle.title).toBe('QuietReplay bundle');
    expect(defaultBundleFilename('')).toMatch(/^quietreplay-bundle-/);

    const markdown = renderReportMarkdown(
      {
        schema: 'quietreplay/v2',
        createdAt: '2027-01-01T00:00:00.000Z',
        extensionVersion: '2.1.2',
        page: { url: 'https://example.com', title: 'T' },
        environment: {
          userAgent: 'ua',
          viewport: [1, 1],
          dpr: 1,
          locale: 'en',
          timezone: 'UTC',
        },
        window: {
          from: '2027-01-01T00:00:00.000Z',
          to: '2027-01-01T00:00:01.000Z',
          seconds: 1,
        },
        summary: { errors: 0, failedRequests: 0, clicks: 0, screenshots: 1 },
        errors: [],
        failedRequests: [],
        steps: [],
        files: {
          har: null,
          console: 'console.json',
          events: 'events.json',
          screenshots: ['a.jpg'],
          video: null,
        },
        redaction: { version: 1, enabled: true, customRules: 0 },
        coverage: {
          startedAt: '2027-01-01T00:00:00.000Z',
          stoppedAt: '2027-01-01T00:00:01.000Z',
          stopReason: 'tab-closed',
          truncated: false,
          dropped: null,
          cap: null,
          bridge: [],
          deniedOrigins: [],
          network: 'page-fetch-xhr',
          videoIncluded: false,
          videoRedacted: false,
          hidingEnabled: true,
          interrupted: false,
          videoLost: false,
          pageWorldUntrusted: true,
          unrecordedFrames: ['https://frame.test'],
        },
      },
      'en',
    );
    expect(markdown).toContain('https://frame.test');
  });
});

describe('shot and reviewed-export store fallbacks', () => {
  const data = new Map<string, Record<string, unknown>>();

  function req<T>(result: T) {
    const request = {
      result,
      error: null,
      onsuccess: null as ((ev?: unknown) => void) | null,
      onerror: null as ((ev?: unknown) => void) | null,
    };
    queueMicrotask(() => request.onsuccess?.());
    return request;
  }

  beforeEach(() => {
    data.clear();
    const storeApi = {
      indexNames: { contains: () => false },
      put(row: Record<string, unknown>) {
        data.set(String(row.key), row);
        return req(undefined);
      },
      getAll() {
        return req([...data.values()]);
      },
      get(key: string) {
        return req(data.get(key));
      },
      delete(key: string) {
        data.delete(key);
        return req(undefined);
      },
      clear() {
        data.clear();
        return req(undefined);
      },
    };
    const db = {
      objectStoreNames: { contains: () => true },
      createObjectStore() {
        return storeApi;
      },
      close() {},
      transaction() {
        return { objectStore: () => storeApi };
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
  });

  afterEach(async () => {
    await deleteShotsForTab(8);
  });

  it('loads and deletes shots without a tabId index', async () => {
    await saveShot(8, 'tok', {
      kind: 'screenshot',
      t: 2,
      id: 'b',
      mime: 'image/png',
      dataUrl: 'b',
    });
    await saveShot(8, 'tok', {
      kind: 'screenshot',
      t: 1,
      id: 'a',
      mime: 'image/png',
      dataUrl: 'a',
    });
    await saveShot(9, 'other', {
      kind: 'screenshot',
      t: 3,
      id: 'c',
      mime: 'image/png',
      dataUrl: 'c',
    });
    const rows = await loadShotsForTab(8, 'tok');
    expect(rows.map((row) => row.id)).toEqual(['a', 'b']);
    await deleteShotsForTab(8);
    expect(await loadShotsForTab(8, 'tok')).toEqual([]);
  });

  it('drops a reviewed ZIP that has no savedAt', async () => {
    await saveReviewedExport({
      filename: 'reviewed.zip',
      mime: 'application/zip',
      bytes: new ArrayBuffer(0),
      savedAt: 0,
    });
    expect(await loadReviewedExport()).toBeUndefined();
    expect(await loadReviewedExport(10, 100)).toBeUndefined();
  });
});
