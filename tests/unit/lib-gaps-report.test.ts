/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
/** @vitest-environment happy-dom */
import JSZip from 'jszip';
import { afterEach, describe, expect, it } from 'vitest';
import {
  describeClickTarget,
  describeControl,
  isClosedShadowHost,
  isEditableTarget,
  keydownFieldType,
  keydownFieldTypeFromEvent,
  visibleText,
} from '../../lib/describe-target';
import {
  isQuietReplayReport,
  labelFromFilename,
  loadQuietReplayCase,
} from '../../lib/load-case';
import { buildReport, renderReportMarkdown, type ReportJson } from '../../lib/report';
import {
  collectSensitiveRects,
  documentHasCoverableFields,
  shotCoverUntrusted,
} from '../../lib/sensitive-rects';
import { DEFAULT_SETTINGS } from '../../lib/types';

function mount(html: string): void {
  document.body.innerHTML = html;
}

afterEach(() => {
  const chromeObj = (globalThis as { chrome?: { dom?: unknown } }).chrome;
  if (chromeObj) delete chromeObj.dom;
  document.body.replaceChildren();
});

function v2Report(overrides?: Partial<ReportJson>): ReportJson {
  return {
    schema: 'quietreplay/v2',
    createdAt: '2027-01-01T00:00:00.000Z',
    extensionVersion: '2.1.2',
    page: { url: 'https://example.com/app', title: 'App' },
    environment: {
      userAgent: 'test',
      viewport: [800, 600],
      dpr: 1,
      locale: 'en',
      timezone: 'UTC',
    },
    window: {
      from: '2027-01-01T00:00:00.000Z',
      to: '2027-01-01T00:01:00.000Z',
      seconds: 60,
    },
    summary: {
      errors: 1,
      failedRequests: 1,
      clicks: 1,
      screenshots: 1,
    },
    errors: [{ t: 10, message: 'boom', stack: 'Error: boom\n    at x' }],
    failedRequests: [
      {
        t: 20,
        method: 'POST',
        url: 'https://example.com/login',
        status: 500,
        durationMs: 12,
      },
    ],
    steps: [
      { t: 1, type: 'navigation', url: 'https://example.com/app', text: 'App' },
      { t: 2, type: 'keydown', text: 'Enter' },
      { t: 3, type: 'keydown' },
      { t: 4, type: 'click', text: 'Go' },
      { t: 5, type: 'click' },
    ],
    files: {
      har: 'network.har',
      console: 'console.json',
      events: 'events.json',
      screenshots: ['screenshots/001.jpg'],
      video: 'video.webm',
    },
    redaction: { version: 1, enabled: false, customRules: 0 },
    coverage: {
      startedAt: '2027-01-01T00:00:00.000Z',
      stoppedAt: '2027-01-01T00:01:00.000Z',
      stopReason: 'user',
      truncated: true,
      dropped: 'bodies',
      cap: 'bodies',
      bridge: [
        {
          from: '2027-01-01T00:00:02.000Z',
          to: '2027-01-01T00:01:00.000Z',
        },
      ],
      deniedOrigins: [],
      network: 'page-fetch-xhr',
      videoIncluded: true,
      videoRedacted: false,
      hidingEnabled: false,
      interrupted: true,
      interruptedAt: '2027-01-01T00:00:30.000Z',
      videoLost: true,
      pageWorldUntrusted: true,
      lostTailMs: 1500,
      unrecordedFrames: ['https://frame.test'],
      bodiesTruncated: true,
      screenshotsDropped: true,
      pageCaptureCut: true,
      pageCaptureCompromised: true,
    },
    ...overrides,
  };
}

describe('report markdown gaps', () => {
  it('writes every coverage warning, step kind and failure line', () => {
    const markdown = renderReportMarkdown(v2Report(), 'en');
    expect(markdown).toContain('you pressed Stop and save');
    expect(markdown).toContain('Chrome restarted QuietReplay');
    expect(markdown).toContain('https://frame.test');
    expect(markdown).toContain('boom');
    expect(markdown).toContain('POST https://example.com/login');
    expect(markdown).toContain('Opened App');
    expect(markdown).toContain('Pressed the Enter key');
    expect(markdown).toContain('Go');
  });

  it('covers remaining stop reasons, hiding-on video and invalid dates', () => {
    const interrupted = renderReportMarkdown(
      v2Report({
        createdAt: 'not-a-date',
        coverage: {
          ...v2Report().coverage!,
          stopReason: 'interrupted',
          interrupted: true,
          hidingEnabled: true,
          videoIncluded: true,
          dropped: 'start',
          truncated: true,
        },
        files: {
          har: null,
          console: 'console.json',
          events: 'events.json',
          screenshots: [],
          video: 'video.webm',
        },
      }),
      'es',
    );
    expect(interrupted).toContain('not-a-date');
    expect(interrupted).toContain('Chrome reinició QuietReplay');

    const navigated = renderReportMarkdown(
      v2Report({
        coverage: {
          ...v2Report().coverage!,
          stopReason: 'navigated',
          interrupted: false,
        },
      }),
      'en',
    );
    expect(navigated).toContain('the tab opened another site');
  });

  it('builds a report from navigation when env is missing', async () => {
    const { report, markdown } = await buildReport(
      [
        {
          kind: 'navigation',
          t: 5,
          url: 'https://example.com/next',
          title: 'Next',
        },
        {
          kind: 'keydown',
          t: 6,
          selector: 'input',
          key: 'a',
          inputType: 'text',
        },
        {
          kind: 'error',
          t: 7,
          message: 'fail',
          stack: 'fail\nstack',
          source: 'app.js',
        },
        {
          kind: 'network',
          t: 8,
          method: 'GET',
          url: 'https://example.com/api',
          status: 0,
          durationMs: 1,
          resourceType: 'fetch',
        },
        { kind: 'click', t: 9, selector: 'button' },
      ],
      DEFAULT_SETTINGS,
      {
        extensionVersion: '2.1.2',
        screenshotFiles: [],
        hasHar: false,
        hasVideo: false,
        baseT: 5,
      },
    );
    expect(report.page.url).toContain('example.com/next');
    expect(report.steps.some((step) => step.type === 'keydown')).toBe(true);
    expect(markdown).toContain('fail');
  });

  it('builds a report with no events', async () => {
    const { report } = await buildReport([], DEFAULT_SETTINGS, {
      extensionVersion: '2.1.2',
      screenshotFiles: [],
      hasHar: false,
      hasVideo: false,
      baseT: 1,
    });
    expect(report.page.url).toBe('');
    expect(report.steps).toEqual([]);
  });
});

describe('describe-target gaps', () => {
  it('reads labelled-by, wrapping labels, selects and SVG names', () => {
    mount(
      `<span id="lbl">Account</span><input id="acct" aria-labelledby="lbl missing" />`,
    );
    expect(describeControl(document.getElementById('acct') as HTMLInputElement)).toBe(
      'Account',
    );

    mount(`<label>City <input id="city" /></label>`);
    expect(describeControl(document.getElementById('city') as HTMLInputElement)).toBe(
      'City',
    );

    mount(`<select id="country" name="countryCode"></select>`);
    expect(
      describeClickTarget(document.getElementById('country')),
    ).toBe('country Code');
    expect(keydownFieldType(document.getElementById('country'))).toBe('select');

    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
    title.textContent = 'Brand mark';
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
    text.textContent = 'QR';
    const tspan = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
    tspan.textContent = 'go';
    text.append(tspan);
    const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    group.append(text);
    svg.append(title, defs, group);
    document.body.replaceChildren(svg);
    expect(visibleText(svg)).toContain('Brand mark');
    expect(describeClickTarget(svg)).toBe('Brand mark');
  });

  it('drops noisy, empty and oversized labels', () => {
    mount(`<p></p>`);
    expect(visibleText(document.querySelector('p')!)).toBe('');
    mount(`<p>${'x'.repeat(200)}</p>`);
    expect(visibleText(document.querySelector('p')!)).toBe('');
    mount(`<input id="123" />`);
    expect(describeClickTarget(document.getElementById('123'))).toBeUndefined();
  });

  it('classifies contenteditable attributes, links, roles and page keys', () => {
    mount(`<div id="ed" contenteditable=""></div>`);
    const ed = document.getElementById('ed')!;
    Object.defineProperty(ed, 'isContentEditable', { value: false });
    expect(isEditableTarget(ed)).toBe(true);
    expect(keydownFieldType(ed)).toBe('contenteditable');

    mount(`<div id="plain" contenteditable="plaintext-only"></div>`);
    expect(keydownFieldType(document.getElementById('plain'))).toBe(
      'contenteditable',
    );

    mount(`<div role="searchbox" id="search"></div>`);
    expect(isEditableTarget(document.getElementById('search'))).toBe(true);

    mount(`<quiet-box id="host"></quiet-box>`);
    expect(isEditableTarget(document.getElementById('host'))).toBe(true);

    mount(`<a id="home" href="/">Home</a>`);
    const link = document.getElementById('home')!;
    const linkEv = new Event('keydown');
    Object.defineProperty(linkEv, 'target', { value: link });
    Object.defineProperty(linkEv, 'composedPath', { value: () => [link] });
    expect(keydownFieldTypeFromEvent(linkEv)).toBe('link');

    mount(`<div id="btn" role="button"></div>`);
    const roleBtn = document.getElementById('btn')!;
    const btnEv = new Event('keydown');
    Object.defineProperty(btnEv, 'target', { value: roleBtn });
    Object.defineProperty(btnEv, 'composedPath', { value: () => [roleBtn] });
    expect(keydownFieldTypeFromEvent(btnEv)).toBe('button');

    const bodyEv = new Event('keydown');
    Object.defineProperty(bodyEv, 'target', { value: document.body });
    Object.defineProperty(bodyEv, 'composedPath', {
      value: () => [document.body],
    });
    expect(keydownFieldTypeFromEvent(bodyEv)).toBe('page');
    expect(isClosedShadowHost(document.body)).toBe(false);
  });

  it('uses chrome.dom when a closed shadow root is available', () => {
    mount(`<div id="host"></div>`);
    const host = document.getElementById('host')!;
    const root = host.attachShadow({ mode: 'closed' });
    const chromeObj = ((globalThis as { chrome?: Record<string, unknown> }).chrome ??=
      {});
    chromeObj.dom = { openOrClosedShadowRoot: () => root };
    expect(isClosedShadowHost(host)).toBe(true);
  });
});

describe('load-case gaps', () => {
  it('accepts a complete v2 report and rejects each missing field', () => {
    const ok = v2Report();
    expect(isQuietReplayReport(ok)).toBe(true);
    expect(isQuietReplayReport({ ...ok, createdAt: 1 })).toBe(false);
    expect(isQuietReplayReport({ ...ok, page: null })).toBe(false);
    expect(isQuietReplayReport({ ...ok, page: { url: 1, title: 'A' } })).toBe(
      false,
    );
    expect(isQuietReplayReport({ ...ok, files: null })).toBe(false);
    expect(
      isQuietReplayReport({
        ...ok,
        files: { ...ok.files, console: 1 },
      }),
    ).toBe(false);
    expect(
      isQuietReplayReport({
        ...ok,
        files: { ...ok.files, screenshots: 'x' },
      }),
    ).toBe(false);
    expect(isQuietReplayReport({ ...ok, redaction: null })).toBe(false);
    expect(isQuietReplayReport({ ...ok, extensionVersion: 1 })).toBe(false);
    expect(isQuietReplayReport({ ...ok, environment: null })).toBe(false);
    expect(isQuietReplayReport({ ...ok, window: null })).toBe(false);
    expect(isQuietReplayReport({ ...ok, summary: null })).toBe(false);
    expect(isQuietReplayReport({ ...ok, errors: null })).toBe(false);
    expect(
      isQuietReplayReport({
        ...ok,
        files: { ...ok.files, har: 1 },
      }),
    ).toBe(false);
    expect(
      isQuietReplayReport({
        ...ok,
        files: { ...ok.files, video: 1 },
      }),
    ).toBe(false);
    expect(isQuietReplayReport({ ...ok, coverage: 'bad' })).toBe(false);
    expect(
      isQuietReplayReport({
        ...ok,
        coverage: { startedAt: 1, stoppedAt: 'x' },
      }),
    ).toBe(false);
  });

  it('loads unknown media types and tolerates missing case files', async () => {
    const report = v2Report({
      files: {
        har: null,
        console: 'console.json',
        events: 'events.json',
        screenshots: ['shots/a.webp'],
        video: 'video/clip.bin',
      },
    });
    const zip = new JSZip();
    zip.file('report.json', JSON.stringify(report));
    zip.file('console.json', '{"no":"array"}');
    zip.file('events.json', '{"no":"array"}');
    zip.file('shots/a.webp', new Uint8Array([1]));
    zip.file('video/clip.bin', new Uint8Array([2]));
    const loaded = await loadQuietReplayCase(
      await zip.generateAsync({ type: 'blob' }),
    );
    expect(loaded.console).toEqual([]);
    expect(loaded.events).toEqual([]);
    expect(loaded.screenshots[0]?.blob.type).toBe('application/octet-stream');
    expect(loaded.video?.type).toBe('application/octet-stream');
    expect(labelFromFilename('')).toBe('case');
    expect(labelFromFilename('/')).toBe('case');
  });
});

describe('sensitive rect gaps', () => {
  it('covers closed hosts, opaque iframes and untrusted shot sizes', () => {
    document.body.innerHTML = `<div id="host" tabindex="0"></div>`;
    const host = document.getElementById('host')!;
    host.focus();
    host.getBoundingClientRect = () =>
      ({
        x: 1,
        y: 2,
        left: 1,
        top: 2,
        width: 20,
        height: 10,
        right: 21,
        bottom: 12,
        toJSON() {
          return {};
        },
      }) as DOMRect;
    expect(isClosedShadowHost(host)).toBe(true);
    expect(documentHasCoverableFields()).toBe(true);
    expect(collectSensitiveRects().some((rect) => rect.w === 20)).toBe(true);

    const iframe = document.createElement('iframe');
    iframe.srcdoc = '<p>frame</p>';
    document.body.append(iframe);
    iframe.getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        left: 0,
        top: 0,
        width: 40,
        height: 20,
        right: 40,
        bottom: 20,
        toJSON() {
          return {};
        },
      }) as DOMRect;
    Object.defineProperty(iframe, 'contentDocument', {
      configurable: true,
      value: null,
    });
    expect(collectSensitiveRects().some((rect) => rect.w === 40)).toBe(true);
    expect(
      collectSensitiveRects([], document, { passwordsOnly: true }).some(
        (rect) => rect.w === 40,
      ),
    ).toBe(false);
    Object.defineProperty(iframe, 'contentDocument', {
      configurable: true,
      get() {
        throw new Error('cross-origin');
      },
    });
    expect(collectSensitiveRects().some((rect) => rect.w === 40)).toBe(true);

    expect(
      shotCoverUntrusted({
        collectorPresent: false,
        rects: [],
        hasFields: false,
        cssWidth: 10,
        cssHeight: 10,
      }),
    ).toBe(true);
    expect(
      shotCoverUntrusted({
        collectorPresent: true,
        rects: [],
        hasFields: true,
        cssWidth: 0,
        cssHeight: 10,
      }),
    ).toBe(true);
    expect(
      shotCoverUntrusted({
        collectorPresent: true,
        rects: [],
        hasFields: true,
        cssWidth: 10,
        cssHeight: 10,
      }),
    ).toBe(true);
    expect(
      shotCoverUntrusted({
        collectorPresent: true,
        rects: [{ x: 0, y: 0, w: 1, h: 1 }],
        hasFields: true,
        cssWidth: 10,
        cssHeight: 10,
      }),
    ).toBe(false);
  });
});
