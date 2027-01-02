/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import {
  captureKey,
  keydownFieldTypeFromEvent,
  maybeMaskKey,
} from '../../lib/describe-target';
import {
  canMarkReviewed,
  canReleaseReviewed,
  isViewerSender,
} from '../../lib/review-gate';
import { readFileSync } from 'node:fs';
import {
  collectSensitiveRects,
  documentHasCoverableFields,
  shotCoverUntrusted,
} from '../../lib/sensitive-rects';
import { CircularBuffer, MAX_CAPTURE_EVENTS } from '../../lib/buffer';
import { restoreBufferFromCheckpoint } from '../../lib/checkpoint-notes';
import { trimNotesForQuota } from '../../lib/notes-mirror';
import {
  markScreenshotsDropped,
  newCoverageDraft,
  serializeCoverage,
  coverageGaps,
} from '../../lib/coverage';
import { buildShareCopy, shareCopyContents } from '../../lib/share-copy';
import { redactBody, redactJsonString, redactUrl } from '../../lib/redact';
import { saveNotices } from '../../lib/save-options';
import { buildZipBlob } from '../../lib/zip';
import { DEFAULT_SETTINGS, type CapturedEvent } from '../../lib/types';
import { isQuietReplayReport } from '../../lib/load-case';
import { RESTRICTIVE_MANAGED, applyManagedSettings } from '../../lib/settings';

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe('round 6 coverage and screenshots', () => {
  it('does not treat a dropped screenshot as a size-cap trim', () => {
    const draft = newCoverageDraft(0, true);
    markScreenshotsDropped(draft);
    const coverage = serializeCoverage(draft, {
      stoppedAt: 1_000,
      stopReason: 'user',
      videoIncluded: false,
      hidingEnabled: true,
    });
    expect(coverage.truncated).toBe(false);
    expect(coverage.dropped).toBeNull();
    expect(coverage.screenshotsDropped).toBe(true);
    expect(
      coverageGaps(coverage, new Date(0).toISOString()).some(
        (gap) => gap.kind === 'truncated',
      ),
    ).toBe(false);
  });

  it('keeps screenshots after restoring a full note buffer', () => {
    const notes: CapturedEvent[] = Array.from(
      { length: MAX_CAPTURE_EVENTS },
      (_, i) => ({
        kind: 'console' as const,
        t: i + 1,
        level: 'log',
        args: [String(i)],
      }),
    );
    const shots: CapturedEvent[] = [
      {
        kind: 'screenshot',
        t: 9_000,
        id: 's-keep',
        mime: 'image/jpeg',
        dataUrl: 'data:image/jpeg;base64,QQ==',
      },
    ];
    const restored = restoreBufferFromCheckpoint(notes, [], shots);
    expect(restored.snapshot().some((event) => event.kind === 'screenshot')).toBe(
      true,
    );
    expect(
      restored.snapshot().filter((event) => event.kind !== 'screenshot'),
    ).toHaveLength(MAX_CAPTURE_EVENTS);
  });

  it('does not count screenshots toward the note cap', () => {
    const buf = new CircularBuffer();
    for (let i = 0; i < MAX_CAPTURE_EVENTS; i++) {
      buf.push({
        kind: 'console',
        t: i,
        level: 'log',
        args: [String(i)],
      });
    }
    expect(
      buf.push({
        kind: 'screenshot',
        t: 99_999,
        id: 's',
        mime: 'image/jpeg',
        dataUrl: 'data:image/jpeg;base64,QQ==',
      }).result,
    ).toBe('ok');
    expect(buf.snapshot().some((event) => event.kind === 'console')).toBe(true);
  });

  it('covers the shot when the collector is missing or fields have no boxes', () => {
    expect(
      shotCoverUntrusted({
        collectorPresent: false,
        rects: [],
        hasFields: true,
        cssWidth: 100,
        cssHeight: 80,
      }),
    ).toBe(true);
    expect(
      shotCoverUntrusted({
        collectorPresent: true,
        rects: [],
        hasFields: true,
        cssWidth: 100,
        cssHeight: 80,
      }),
    ).toBe(true);
    expect(
      shotCoverUntrusted({
        collectorPresent: true,
        rects: [],
        hasFields: false,
        cssWidth: 100,
        cssHeight: 80,
      }),
    ).toBe(false);
  });

  it('covers password fields even when only passwords are requested', () => {
    document.body.innerHTML =
      '<input id="pw" type="password" /><input id="name" type="text" />';
    const pw = document.getElementById('pw')!;
    pw.getBoundingClientRect = () =>
      ({
        x: 2,
        y: 4,
        left: 2,
        top: 4,
        width: 30,
        height: 10,
        right: 32,
        bottom: 14,
        toJSON() {
          return {};
        },
      }) as DOMRect;
    const rects = collectSensitiveRects([], document, { passwordsOnly: true });
    expect(rects.some((rect) => rect.x === 2 && rect.w === 30)).toBe(true);
    expect(documentHasCoverableFields(document, true)).toBe(true);
  });
});

describe('round 6 notes, keys and policy', () => {
  it('keeps the env note when the mirror is trimmed', () => {
    const events: CapturedEvent[] = [
      {
        kind: 'env',
        t: 1,
        userAgent: 'ua',
        viewport: [1, 1],
        dpr: 1,
        locale: 'en',
        timezone: 'UTC',
        url: 'https://example.com',
        title: 'A',
      },
      ...Array.from({ length: 20 }, (_, i) => ({
        kind: 'click' as const,
        t: i + 2,
        selector: `button-${i}`,
        text: 'x'.repeat(40),
      })),
    ];
    const trimmed = trimNotesForQuota(events, 200);
    expect(trimmed.some((event) => event.kind === 'env')).toBe(true);
  });

  it('leaves keys on the page, a button and a role=button visible', () => {
    document.body.innerHTML =
      '<button id="go">Go</button><div id="role" role="button">Role</div>';
    const bodyEvent = new KeyboardEvent('keydown', { key: 'a', bubbles: true });
    Object.defineProperty(bodyEvent, 'target', { value: document.body });
    Object.defineProperty(bodyEvent, 'composedPath', {
      value: () => [document.body, document.documentElement],
    });
    expect(keydownFieldTypeFromEvent(bodyEvent)).toBe('page');
    expect(maybeMaskKey('a', 'page', true)).toBe('a');
    const button = document.getElementById('go')!;
    const buttonEvent = new KeyboardEvent('keydown', { key: 'b', bubbles: true });
    Object.defineProperty(buttonEvent, 'target', { value: button });
    Object.defineProperty(buttonEvent, 'composedPath', {
      value: () => [button, document.body],
    });
    expect(keydownFieldTypeFromEvent(buttonEvent)).toBe('button');
    expect(maybeMaskKey('b', 'button', true)).toBe('b');
    expect(maybeMaskKey('c', 'link', true)).toBe('c');
  });

  it('masks a real closed shadow keydown from the inner field', () => {
    const host = document.createElement('div');
    const root = host.attachShadow({ mode: 'closed' });
    const input = document.createElement('input');
    root.append(input);
    document.body.append(host);
    vi.stubGlobal('chrome', {
      dom: {
        openOrClosedShadowRoot: (el: Element) =>
          el === host ? root : el.shadowRoot,
      },
    });
    const live = new KeyboardEvent('keydown', {
      key: 'z',
      bubbles: true,
      composed: true,
    });
    input.dispatchEvent(live);
    const retargeted = new Event('keydown');
    Object.defineProperty(retargeted, 'target', { value: host });
    Object.defineProperty(retargeted, 'composedPath', {
      value: () => [host, document.body],
    });
    expect(maybeMaskKey('z', keydownFieldTypeFromEvent(retargeted), true)).toBe(
      '*',
    );
    expect(captureKey('z', 'unknown')).toBe('*');
    expect(maybeMaskKey('z', 'unknown', false)).toBe('*');
  });

  it('applies the strict policy when managed storage is missing', () => {
    const loaded = applyManagedSettings(DEFAULT_SETTINGS, RESTRICTIVE_MANAGED);
    expect(loaded.managed.requireReviewBeforeShare).toBe(true);
  });
});

describe('round 6 redaction leftovers', () => {
  it('covers padded base64 JSON in a URL, full-width forms and CDATA JSON', () => {
    const json = Buffer.from(JSON.stringify({ password: 'secret1' })).toString(
      'base64',
    );
    expect(json.endsWith('=')).toBe(true);
    expect(
      redactUrl(`https://x.test/cb?blob=${encodeURIComponent(json)}`),
    ).not.toContain('secret1');
    expect(
      redactBody('ｐａｓｓｗｏｒｄ＝FORMPASS', 'application/x-www-form-urlencoded'),
    ).not.toContain('FORMPASS');
    expect(redactJsonString('{＂password＂:＂secret＂}')).not.toContain('secret');
    expect(
      redactJsonString(JSON.stringify({ ｐａｓｓｗｏｒｄ: 'secret' })),
    ).not.toContain('secret');
    expect(
      redactBody(
        '<wrap><![CDATA[payload {"password":"hunter2"}]]></wrap>',
        'application/xml',
      ),
    ).not.toContain('hunter2');
  });
});

describe('round 6 share copy and notices', () => {
  it('rewrites report.md and manifest hashes when the video is removed', async () => {
    const { blob } = await buildZipBlob(
      [
        {
          kind: 'env',
          t: 1,
          userAgent: 'ua',
          viewport: [800, 600],
          dpr: 1,
          locale: 'en',
          timezone: 'UTC',
          url: 'https://example.com/app',
          title: 'App',
        },
        { kind: 'click', t: 2, selector: 'button', text: 'Go' },
      ],
      DEFAULT_SETTINGS,
      {
        extensionVersion: '2.1.2',
        videoBlob: new Blob([new Uint8Array([1, 2, 3])], { type: 'video/webm' }),
      },
    );
    const copied = await buildShareCopy(blob, { removeVideo: true, locale: 'en' });
    expect(copied.omittedVideo).toBe(true);
    const zip = await JSZip.loadAsync(copied.bytes);
    expect(zip.file('video.webm')).toBeFalsy();
    const md = await zip.file('report.md')!.async('string');
    expect(md).not.toMatch(/video is included/i);
    const report = JSON.parse(await zip.file('report.json')!.async('string')) as {
      files: { video: string | null };
    };
    expect(report.files.video).toBeNull();
    const manifest = JSON.parse(
      await zip.file('manifest.json')!.async('string'),
    ) as { files: Record<string, string> };
    expect(manifest.files['video.webm']).toBeUndefined();
    expect(manifest.files['report.json']).toMatch(/^[a-f0-9]{64}$/);
    expect(
      shareCopyContents({
        omittedVideo: true,
        hadVideo: true,
        hasHar: false,
        hasConsole: true,
        locale: 'en',
      }),
    ).toContain('no video');
  });

  it('does not warn about a network list when the file has no HAR', () => {
    expect(
      saveNotices({
        hidingEnabled: false,
        videoIncluded: false,
        videoWasRecording: false,
        hasHar: false,
        captureBodies: true,
      }),
    ).toEqual(['hiding-off']);
  });

  it('lets only the viewer checkbox release a held review copy', () => {
    expect(isViewerSender('chrome-extension://abc/popup.html', 'chrome-extension://abc/viewer.html')).toBe(
      false,
    );
    expect(
      isViewerSender(
        'chrome-extension://abc/viewer.html',
        'chrome-extension://abc/viewer.html',
      ),
    ).toBe(true);
    expect(canMarkReviewed(false)).toBe(false);
    expect(canMarkReviewed(true)).toBe(true);
    expect(
      canReleaseReviewed({
        confirmed: false,
        alreadyReviewed: false,
        hasReviewedExport: true,
        fromCheckbox: true,
      }),
    ).toBe(false);
    expect(
      canReleaseReviewed({
        confirmed: true,
        alreadyReviewed: false,
        hasReviewedExport: false,
        fromCheckbox: true,
      }),
    ).toBe(false);
    expect(
      canReleaseReviewed({
        confirmed: true,
        alreadyReviewed: false,
        hasReviewedExport: true,
        fromCheckbox: true,
      }),
    ).toBe(true);
    expect(
      canReleaseReviewed({
        confirmed: undefined,
        alreadyReviewed: false,
        hasReviewedExport: true,
        fromCheckbox: false,
      }),
    ).toBe(false);
  });

  it('takes the stop screenshot before removing page hooks', () => {
    const src = readFileSync('entrypoints/background.ts', 'utf8');
    const save = src.slice(src.indexOf('async function saveAndStopTab'));
    const captureAt = save.indexOf(
      'await captureShot(tabId, st, { force: true })',
    );
    const stopAt = save.indexOf('await stopPageHooks(tabId)');
    expect(captureAt).toBeGreaterThan(-1);
    expect(stopAt).toBeGreaterThan(captureAt);
  });

  it('accepts a built v2 report against the loader checks', async () => {
    const { blob } = await buildZipBlob(
      [
        {
          kind: 'env',
          t: 1,
          userAgent: 'ua',
          viewport: [800, 600],
          dpr: 1,
          locale: 'en',
          timezone: 'UTC',
          url: 'https://example.com/app',
          title: 'App',
        },
      ],
      DEFAULT_SETTINGS,
      { extensionVersion: '2.1.2' },
    );
    const zip = await JSZip.loadAsync(blob);
    const report = JSON.parse(await zip.file('report.json')!.async('string'));
    expect(isQuietReplayReport(report)).toBe(true);
  });
});
