/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
/** @vitest-environment happy-dom */
import JSZip from 'jszip';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildBundleZip } from '../../lib/bundle';
import { saveLastExport } from '../../lib/last-export';
import type { ReportJson } from '../../lib/report';
import { DEFAULT_SETTINGS } from '../../lib/types';
import {
  installChromeMock,
  loadExtensionHtml,
  harness,
} from './helpers/extension-harness';

function caseReport(overrides?: Partial<ReportJson>): ReportJson {
  return {
    schema: 'quietreplay/v1',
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
      to: '2027-01-01T00:00:10.000Z',
      seconds: 10,
    },
    summary: { errors: 0, failedRequests: 0, clicks: 1, screenshots: 0 },
    errors: [],
    failedRequests: [],
    steps: [{ t: 100, type: 'click', text: 'Go' }],
    files: {
      har: null,
      console: 'console.json',
      events: 'events.json',
      screenshots: [],
      video: null,
    },
    redaction: { version: 1, enabled: false, customRules: 0 },
    ...overrides,
  };
}

async function caseFile(
  name: string,
  report: ReportJson,
  extras?: {
    console?: unknown[];
    events?: unknown[];
    screenshot?: boolean;
    video?: boolean;
  },
): Promise<File> {
  const zip = new JSZip();
  zip.file('report.json', JSON.stringify(report));
  zip.file(report.files.console, JSON.stringify(extras?.console ?? [{ t: 1, level: 'log', args: ['hi'] }]));
  zip.file(report.files.events, JSON.stringify(extras?.events ?? [{ kind: 'click', t: 1 }]));
  if (report.files.har) zip.file(report.files.har, JSON.stringify({ log: { entries: [] } }));
  if (extras?.screenshot) {
    for (const path of report.files.screenshots) {
      zip.file(path, new Uint8Array([1, 2, 3, 4]));
    }
  }
  if (extras?.video && report.files.video) {
    zip.file(report.files.video, new Uint8Array([7, 8, 9, 10]));
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  return new File([blob], name, { type: 'application/zip' });
}

async function openFiles(files: File[]) {
  const input = document.getElementById('file-input') as HTMLInputElement;
  Object.defineProperty(input, 'files', { value: files, configurable: true });
  input.dispatchEvent(new Event('change'));
}

function statusPayload(overrides?: Record<string, unknown>) {
  const settings = {
    ...DEFAULT_SETTINGS,
    privacyChoiceMade: true,
    locale: 'en' as const,
    customRedactionRules: [],
    customBlurSelectors: [],
    managed: {},
    managedReadFailed: false,
    locked: {
      obfuscationEnabled: false,
      videoEnabled: false,
      captureBodies: false,
      downloadSubfolder: false,
    },
    ...(overrides?.settings as object | undefined),
  };
  const rest = { ...(overrides ?? {}) };
  delete rest.settings;
  return {
    status: 'idle',
    videoActive: false,
    videoEnabled: false,
    lastVideoError: null,
    suggestedFilename: 'quietreplay-page.zip',
    capNotice: null,
    hidingEnabled: false,
    privacyChoiceMade: true,
    lastSaveNotice: [],
    lastSave: null,
    interrupted: false,
    checkpointIssue: null,
    captureBodies: true,
    recordingTabId: null,
    managedReadFailed: false,
    managed: {},
    locked: settings.locked,
    ...rest,
    settings,
  };
}

describe('popup page', () => {
  beforeEach(async () => {
    vi.resetModules();
    installChromeMock();
    loadExtensionHtml('entrypoints/popup/index.html');
    chrome.runtime.sendMessage = (async (msg: { type?: string }) => {
      harness.messages.push(msg);
      if (msg.type === 'qr:get-status') return statusPayload();
      return { ok: true, status: 'armed' };
    }) as typeof chrome.runtime.sendMessage;
  });

  afterEach(() => {
    window.dispatchEvent(new Event('pagehide'));
  });

  it('renders idle copy and starts recording from the toggle', async () => {
    await import('../../entrypoints/popup/main');
    await vi.waitFor(() => {
      expect(document.getElementById('status-text')?.textContent).toBe('Ready');
    });
    expect(document.getElementById('toggle')?.textContent).toBe('Record');
    document.getElementById('toggle')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => {
      expect(harness.messages.some((msg) => (msg as { type?: string }).type === 'qr:toggle')).toBe(
        true,
      );
    });
  });

  it('opens settings and the viewer from the popup links', async () => {
    await import('../../entrypoints/popup/main');
    await vi.waitFor(() => {
      expect(document.getElementById('options')).toBeTruthy();
    });
    document.getElementById('options')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    document.getElementById('viewer')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => {
      expect(harness.openedOptions).toBeGreaterThan(0);
      expect(
        harness.messages.some((msg) => (msg as { type?: string }).type === 'tabs.create'),
      ).toBe(true);
    });
  });

  it('stops and saves when the tab is already recording', async () => {
    chrome.runtime.sendMessage = (async (msg: { type?: string }) => {
      harness.messages.push(msg);
      if (msg.type === 'qr:get-status') {
        return statusPayload({
          status: 'armed',
          suggestedFilename: 'quietreplay-page.zip',
        });
      }
      return { ok: true, status: 'idle' };
    }) as typeof chrome.runtime.sendMessage;
    await import('../../entrypoints/popup/main');
    await vi.waitFor(() => {
      expect(document.getElementById('toggle')?.textContent).toBe('Stop and save');
    });
    document.getElementById('toggle')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => {
      expect(
        harness.messages.some(
          (msg) =>
            (msg as { type?: string; filename?: string }).type === 'qr:toggle' &&
            typeof (msg as { filename?: string }).filename === 'string',
        ),
      ).toBe(true);
    });
  });

  it('shows the saved file panel and its recovery actions', async () => {
    chrome.runtime.sendMessage = (async (msg: { type?: string }) => {
      harness.messages.push(msg);
      if (msg.type === 'qr:get-status') {
        return statusPayload({
          lastSave: {
            filename: 'case.zip',
            folder: 'quietreplay',
            downloadId: 42,
            hidingOff: true,
            tabClosed: true,
            recovered: true,
            pendingRecovered: true,
            notices: ['hiding-off', 'video-lost'],
          },
        });
      }
      return { ok: true };
    }) as typeof chrome.runtime.sendMessage;
    await import('../../entrypoints/popup/main');
    await vi.waitFor(() => {
      expect(document.getElementById('saved-panel')?.hidden).toBe(false);
    });
    expect(document.getElementById('saved-file')?.textContent).toContain('case.zip');
    document.getElementById('open-viewer')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    document.getElementById('show-folder')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    document.getElementById('save-recovered')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    document.getElementById('discard-save')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => {
      expect(harness.messages.some((msg) => (msg as { type?: string }).type === 'qr:discard-save')).toBe(
        true,
      );
    });
  });

  it('warns while recording and can switch to the other tab', async () => {
    chrome.runtime.sendMessage = (async (msg: { type?: string }) => {
      harness.messages.push(msg);
      if (msg.type === 'qr:get-status') {
        return statusPayload({
          status: 'armed',
          videoEnabled: true,
          videoActive: true,
          interrupted: true,
          checkpointIssue: 'quota',
          capNotice: 'events',
          hidingEnabled: false,
        });
      }
      return { ok: true, status: 'armed' };
    }) as typeof chrome.runtime.sendMessage;
    await import('../../entrypoints/popup/main');
    await vi.waitFor(() => {
      expect(document.getElementById('video-status')?.textContent).toBeTruthy();
    });
    expect(document.getElementById('interrupted-warning')?.textContent).toBeTruthy();
    const locale = document.getElementById('locale') as HTMLSelectElement;
    locale.value = 'es';
    locale.dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      expect(
        harness.messages.some((msg) => (msg as { type?: string }).type === 'qr:save-settings'),
      ).toBe(true);
    });
  });

  it('offers to switch when another tab is recording', async () => {
    chrome.runtime.sendMessage = (async (msg: { type?: string }) => {
      harness.messages.push(msg);
      if (msg.type === 'qr:get-status') {
        return statusPayload({ recordingTabId: 7 });
      }
      return { ok: true };
    }) as typeof chrome.runtime.sendMessage;
    await import('../../entrypoints/popup/main');
    await vi.waitFor(() => {
      expect(document.getElementById('switch-tab')?.hidden).toBe(false);
    });
    document.getElementById('switch-tab')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => {
      expect(harness.messages.some((msg) => (msg as { type?: string }).type === 'qr:focus-tab')).toBe(
        true,
      );
    });
  });

  it('shows video errors, review holds and origin permission prompts', async () => {
    chrome.permissions.contains = (async () => false) as typeof chrome.permissions.contains;
    let asked = false;
    chrome.permissions.request = (async () => {
      asked = true;
      return true;
    }) as typeof chrome.permissions.request;
    chrome.runtime.sendMessage = (async (msg: { type?: string }) => {
      harness.messages.push(msg);
      if (msg.type === 'qr:get-status') {
        return statusPayload({
          status: 'armed',
          videoEnabled: true,
          videoActive: false,
          lastVideoError: 'start-failed',
          hidingEnabled: true,
          checkpointIssue: 'write',
          lastSave: {
            filename: 'held.zip',
            folder: 'quietreplay',
            downloadId: 9,
            pendingReview: true,
            pendingRecovered: true,
            notices: ['video-plain', 'har-plain'],
          },
          managedReadFailed: true,
          lastSaveNotice: ['video-omitted'],
        });
      }
      return { ok: true };
    }) as typeof chrome.runtime.sendMessage;
    await import('../../entrypoints/popup/main');
    await vi.waitFor(() => {
      expect(document.getElementById('video-status')?.dataset.state).toBe('error');
    });
    expect(document.getElementById('checkpoint-warning')?.textContent).toBeTruthy();
    expect(document.getElementById('managed-failed')?.textContent).toBeTruthy();
    document.getElementById('filename')?.dispatchEvent(new Event('input'));
    document.getElementById('include-video')?.dispatchEvent(new Event('change'));
    document.getElementById('toggle')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => {
      expect(asked || harness.messages.some((msg) => (msg as { type?: string }).type === 'qr:toggle')).toBe(
        true,
      );
    });
  });

  it('answers the privacy question and shows a save notice', async () => {
    chrome.runtime.sendMessage = (async (msg: { type?: string }) => {
      harness.messages.push(msg);
      if (msg.type === 'qr:get-status') {
        return statusPayload({
          privacyChoiceMade: false,
          lastSaveNotice: ['hiding-off', 'video-lost'],
          settings: { privacyChoiceMade: false },
        });
      }
      return { ok: true };
    }) as typeof chrome.runtime.sendMessage;
    await import('../../entrypoints/popup/main');
    await vi.waitFor(() => {
      expect(document.getElementById('save-notice')?.textContent).toBeTruthy();
    });
    document.getElementById('toggle')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const dialog = document.getElementById('privacy-dialog') as HTMLDialogElement;
    await vi.waitFor(() => {
      expect(dialog.open || dialog.hasAttribute('open')).toBe(true);
    });
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(document.getElementById('privacy-need-choice')?.hidden).toBe(false);
    dialog.returnValue = 'hide';
    dialog.close('hide');
    await vi.waitFor(() => {
      expect(
        harness.messages.some((msg) => (msg as { type?: string }).type === 'qr:start-with-privacy'),
      ).toBe(true);
    });
  });

  it('shows video off while recording without an active stream', async () => {
    chrome.runtime.sendMessage = (async (msg: { type?: string }) => {
      harness.messages.push(msg);
      if (msg.type === 'qr:get-status') {
        return statusPayload({
          status: 'armed',
          videoEnabled: true,
          videoActive: false,
          lastVideoError: null,
        });
      }
      return { ok: true, status: 'armed' };
    }) as typeof chrome.runtime.sendMessage;
    await import('../../entrypoints/popup/main');
    await vi.waitFor(() => {
      expect(document.getElementById('video-status')?.dataset.state).toBe('off');
    });
  });

  it('warns when hiding cannot cover the video and asks for the tab origin', async () => {
    chrome.permissions.contains = (async () => false) as typeof chrome.permissions.contains;
    let asked = false;
    chrome.permissions.request = (async () => {
      asked = true;
      return true;
    }) as typeof chrome.permissions.request;
    chrome.runtime.sendMessage = (async (msg: { type?: string }) => {
      harness.messages.push(msg);
      if (msg.type === 'qr:get-status') {
        return statusPayload({
          status: 'armed',
          videoEnabled: true,
          videoActive: true,
          hidingEnabled: true,
        });
      }
      return { ok: true, status: 'armed' };
    }) as typeof chrome.runtime.sendMessage;
    await import('../../entrypoints/popup/main');
    await vi.waitFor(() => {
      expect(document.getElementById('include-video-field')?.hidden).toBe(false);
    });
    const include = document.getElementById('include-video') as HTMLInputElement;
    include.checked = true;
    include.dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      expect(document.getElementById('hiding-video-warning')?.textContent).toBeTruthy();
    });
    document.getElementById('toggle')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => {
      expect(asked || harness.messages.some((msg) => (msg as { type?: string }).type === 'qr:toggle')).toBe(
        true,
      );
    });
  });

  it('shows a pending review on the saved panel', async () => {
    chrome.runtime.sendMessage = (async (msg: { type?: string }) => {
      harness.messages.push(msg);
      if (msg.type === 'qr:get-status') {
        return statusPayload({
          lastSave: {
            filename: 'held.zip',
            folder: 'quietreplay',
            downloadId: 3,
            pendingReview: true,
            hidingOff: true,
            notices: ['video-plain'],
          },
        });
      }
      return { ok: true };
    }) as typeof chrome.runtime.sendMessage;
    await import('../../entrypoints/popup/main');
    await vi.waitFor(() => {
      expect(document.getElementById('pending-review')?.textContent).toBeTruthy();
    });
    expect(document.getElementById('saved-hiding')?.textContent).toMatch(/./);
  });

  it('asks for a privacy choice before the first recording', async () => {
    chrome.runtime.sendMessage = (async (msg: { type?: string }) => {
      harness.messages.push(msg);
      if (msg.type === 'qr:get-status') {
        return statusPayload({
          privacyChoiceMade: false,
          settings: { privacyChoiceMade: false },
        });
      }
      return { ok: true };
    }) as typeof chrome.runtime.sendMessage;
    await import('../../entrypoints/popup/main');
    await vi.waitFor(() => {
      expect(document.getElementById('toggle')).toBeTruthy();
    });
    const dialog = document.getElementById('privacy-dialog') as HTMLDialogElement;
    const click = document
      .getElementById('toggle')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    void click;
    await vi.waitFor(() => {
      expect(dialog.open || dialog.hasAttribute('open')).toBe(true);
    });
  });
});

describe('options page', () => {
  beforeEach(async () => {
    vi.resetModules();
    installChromeMock();
    loadExtensionHtml('entrypoints/options/index.html');
    chrome.runtime.sendMessage = (async (msg: { type?: string; patch?: unknown }) => {
      harness.messages.push(msg);
      if (msg.type === 'qr:get-status') return statusPayload();
      return { settings: { ...DEFAULT_SETTINGS, ...(msg.patch as object) } };
    }) as typeof chrome.runtime.sendMessage;
  });

  it('fills the form and saves a language change', async () => {
    await import('../../entrypoints/options/main');
    await vi.waitFor(() => {
      expect((document.getElementById('locale') as HTMLSelectElement).value).toBe('en');
    });
    const locale = document.getElementById('locale') as HTMLSelectElement;
    locale.value = 'es';
    locale.dispatchEvent(new Event('change'));
    expect(document.getElementById('heading')?.textContent).toBeTruthy();
    document.getElementById('options-form')?.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    await vi.waitFor(() => {
      expect(
        harness.messages.some((msg) => (msg as { type?: string }).type === 'qr:save-settings'),
      ).toBe(true);
    });
  });

  it('rejects an invalid custom redaction pattern', async () => {
    await import('../../entrypoints/options/main');
    await vi.waitFor(() => {
      expect(document.getElementById('customRedaction')).toBeTruthy();
    });
    const redact = document.getElementById('customRedaction') as HTMLTextAreaElement;
    redact.value = '(';
    redact.dispatchEvent(new Event('blur'));
    expect(document.getElementById('redact-error')?.hidden).toBe(false);
  });

  it('locks fields that a managed policy controls', async () => {
    chrome.runtime.sendMessage = (async (msg: { type?: string }) => {
      harness.messages.push(msg);
      if (msg.type === 'qr:get-status') {
        return statusPayload({
          managedReadFailed: true,
          settings: {
            managedReadFailed: true,
            locked: {
              obfuscationEnabled: true,
              videoEnabled: true,
              captureBodies: true,
              downloadSubfolder: true,
            },
          },
        });
      }
      return { ok: true };
    }) as typeof chrome.runtime.sendMessage;
    await import('../../entrypoints/options/main');
    await vi.waitFor(() => {
      expect((document.getElementById('videoEnabled') as HTMLInputElement).disabled).toBe(true);
    });
    expect(document.getElementById('managed-failed')?.hidden).toBe(false);
  });

  it('updates hiding warnings and blocks submit on a bad pattern', async () => {
    await import('../../entrypoints/options/main');
    await vi.waitFor(() => {
      expect(document.getElementById('videoEnabled')).toBeTruthy();
    });
    const video = document.getElementById('videoEnabled') as HTMLInputElement;
    const hide = document.getElementById('obfuscationEnabled') as HTMLInputElement;
    video.checked = true;
    hide.checked = true;
    video.dispatchEvent(new Event('change'));
    hide.dispatchEvent(new Event('change'));
    expect(document.getElementById('hiding-video-warning')?.textContent).toBeTruthy();
    const redact = document.getElementById('customRedaction') as HTMLTextAreaElement;
    redact.value = '(';
    document.getElementById('options-form')?.dispatchEvent(
      new Event('submit', { bubbles: true, cancelable: true }),
    );
    expect(document.getElementById('redact-error')?.hidden).toBe(false);
    redact.value = 'secret';
    redact.dispatchEvent(new Event('input'));
    expect(document.getElementById('redact-error')?.hidden).toBe(true);
    const bodies = document.getElementById('captureBodies') as HTMLInputElement;
    bodies.checked = false;
    bodies.dispatchEvent(new Event('change'));
    hide.checked = false;
    hide.dispatchEvent(new Event('change'));
    expect(document.getElementById('hiding-off-warning')?.textContent).toBeTruthy();
  });

  it('opens advanced fields when custom rules are already saved', async () => {
    chrome.runtime.sendMessage = (async (msg: { type?: string }) => {
      harness.messages.push(msg);
      if (msg.type === 'qr:get-status') {
        return statusPayload({
          settings: {
            customRedactionRules: [{ pattern: 'secret', replacement: '[x]' }],
            customBlurSelectors: ['.private'],
          },
        });
      }
      return { settings: DEFAULT_SETTINGS };
    }) as typeof chrome.runtime.sendMessage;
    await import('../../entrypoints/options/main');
    await vi.waitFor(() => {
      expect((document.getElementById('advanced') as HTMLDetailsElement).open).toBe(true);
    });
  });
});

describe('viewer page', () => {
  beforeEach(async () => {
    vi.resetModules();
    installChromeMock();
    loadExtensionHtml('entrypoints/viewer/index.html');
    chrome.runtime.sendMessage = (async (msg: { type?: string }) => {
      harness.messages.push(msg);
      if (msg.type === 'qr:get-status') return statusPayload();
      return { ok: true };
    }) as typeof chrome.runtime.sendMessage;
  });

  it('boots empty and loads a QuietReplay ZIP', async () => {
    await import('../../entrypoints/viewer/main');
    await vi.waitFor(() => {
      expect(document.getElementById('case-empty')?.hidden).toBe(false);
    });

    const zip = new JSZip();
    zip.file(
      'report.json',
      JSON.stringify({
        schema: 'quietreplay/v1',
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
          to: '2027-01-01T00:00:10.000Z',
          seconds: 10,
        },
        summary: { errors: 0, failedRequests: 0, clicks: 1, screenshots: 0 },
        errors: [],
        failedRequests: [],
        steps: [{ t: 100, type: 'click', text: 'Go' }],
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
    zip.file('console.json', JSON.stringify([{ t: 1, level: 'log', args: ['hi'] }]));
    zip.file('events.json', JSON.stringify([{ kind: 'click', t: 1 }]));
    const blob = await zip.generateAsync({ type: 'blob' });
    const file = new File([blob], 'case.zip', { type: 'application/zip' });
    const input = document.getElementById('file-input') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      expect(document.getElementById('detail')?.hidden).toBe(false);
    });
    expect(document.getElementById('detail-page-title')?.textContent).toContain('App');
    expect(document.getElementById('steps-list')?.textContent).toMatch(/Go|Open|Click/i);
  });

  it('shows an error for a file that is not a recording', async () => {
    await import('../../entrypoints/viewer/main');
    await vi.waitFor(() => {
      expect(document.getElementById('file-input')).toBeTruthy();
    });
    const file = new File(['nope'], 'notes.txt', { type: 'text/plain' });
    const input = document.getElementById('file-input') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      expect(document.getElementById('load-error')?.hidden).toBe(false);
    });
  });

  it('opens details, filters the console and saves a share copy', async () => {
    await import('../../entrypoints/viewer/main');
    await vi.waitFor(() => {
      expect(document.getElementById('file-input')).toBeTruthy();
    });
    const zip = new JSZip();
    zip.file(
      'report.json',
      JSON.stringify({
        schema: 'quietreplay/v1',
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
          to: '2027-01-01T00:00:10.000Z',
          seconds: 10,
        },
        summary: { errors: 1, failedRequests: 1, clicks: 1, screenshots: 0 },
        errors: [{ t: 200, message: 'boom', source: 'app.js' }],
        failedRequests: [
          { t: 300, method: 'GET', url: 'https://example.com/missing', status: 500, durationMs: 9 },
        ],
        steps: [{ t: 100, type: 'click', text: 'Go' }],
        files: {
          har: 'network.har',
          console: 'console.json',
          events: 'events.json',
          screenshots: [],
          video: null,
        },
        redaction: { version: 1, enabled: false, customRules: 0 },
      }),
    );
    zip.file(
      'console.json',
      JSON.stringify([
        { t: 1, level: 'log', args: ['hi'] },
        { t: 2, level: 'error', args: ['bad'], source: 'app.js' },
      ]),
    );
    zip.file(
      'events.json',
      JSON.stringify([
        { kind: 'click', t: 1 },
        {
          kind: 'network',
          t: 300,
          method: 'GET',
          url: 'https://example.com/missing',
          status: 500,
          durationMs: 9,
          resourceType: 'fetch',
        },
      ]),
    );
    zip.file('network.har', JSON.stringify({ log: { entries: [] } }));
    const blob = await zip.generateAsync({ type: 'blob' });
    const file = new File([blob], 'case.zip', { type: 'application/zip' });
    const input = document.getElementById('file-input') as HTMLInputElement;
    Object.defineProperty(input, 'files', { value: [file], configurable: true });
    input.dispatchEvent(new Event('change'));
    await vi.waitFor(() => {
      expect(document.getElementById('detail')?.hidden).toBe(false);
    });

    const filter = document.getElementById('console-filter') as HTMLSelectElement;
    filter.value = 'error';
    filter.dispatchEvent(new Event('change'));
    expect(document.getElementById('console-list')?.textContent).toMatch(/bad/);

    document.querySelector('#console-list .row-open')?.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );
    await vi.waitFor(() => {
      expect((document.getElementById('entry-dialog') as HTMLDialogElement).open).toBe(true);
    });
    (document.getElementById('entry-dialog') as HTMLDialogElement).close();

    document.querySelector('#errors-list .row-open')?.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );
    document.querySelector('#failed-list .row-open')?.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );

    document.querySelector('.case-item')?.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    const rename = document.querySelector('.rename-input') as HTMLInputElement | null;
    if (rename) {
      rename.value = 'Renamed';
      rename.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    }

    document.getElementById('review-save')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => {
      expect(document.getElementById('review-status')?.textContent).toBeTruthy();
    });
    const confirm = document.getElementById('review-confirm') as HTMLInputElement;
    confirm.checked = true;
    document.getElementById('review-save')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => {
      expect(harness.downloads.length).toBeGreaterThan(0);
    });

    document.getElementById('save-bundle')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => {
      expect(document.getElementById('bundle-status')?.textContent).toBeTruthy();
    });

    document.querySelector('[aria-label="Close"]')?.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );
    await vi.waitFor(() => {
      expect(document.getElementById('case-empty')?.hidden).toBe(false);
    });
  });

  it('renders video, screenshots, coverage notes and empty lists', async () => {
    await import('../../entrypoints/viewer/main');
    await vi.waitFor(() => {
      expect(document.getElementById('file-input')).toBeTruthy();
    });
    const file = await caseFile(
      'rich.zip',
      caseReport({
        summary: { errors: 1, failedRequests: 1, clicks: 0, screenshots: 1 },
        errors: [{ t: 200, message: 'boom', source: 'app.js', stack: 'Error: boom' }],
        failedRequests: [
          {
            t: 300,
            method: 'POST',
            url: 'https://example.com/missing',
            status: 0,
            durationMs: 9,
          },
        ],
        steps: [
          { t: 100, type: 'keydown', text: 'Enter' },
          { t: 120, type: 'navigation', url: 'https://example.com/next' },
          { t: 140, type: 'scroll', selector: '#main' },
        ],
        files: {
          har: 'network.har',
          console: 'console.json',
          events: 'events.json',
          screenshots: ['screenshots/001.jpg'],
          video: 'video/clip.webm',
        },
        redaction: { version: 1, enabled: true, customRules: 1 },
        coverage: {
          startedAt: '2027-01-01T00:00:00.000Z',
          stoppedAt: '2027-01-01T00:00:10.000Z',
          stopReason: 'interrupted',
          truncated: true,
          dropped: 'bodies',
          cap: 'bodies',
          bridge: [],
          deniedOrigins: ['https://denied.test/*'],
          network: 'page-fetch-xhr',
          videoIncluded: true,
          videoRedacted: false,
          hidingEnabled: true,
          interrupted: true,
          interruptedAt: '2027-01-01T00:00:05.000Z',
          videoLost: true,
          pageWorldUntrusted: true,
          lostTailMs: 40,
          unrecordedFrames: ['https://frame.test'],
          screenshotsDropped: true,
          pageCaptureCut: true,
          pageCaptureCompromised: true,
        },
      }),
      {
        console: [],
        events: [
          {
            kind: 'network',
            t: Date.parse('2027-01-01T00:00:00.300Z'),
            method: 'POST',
            url: 'https://example.com/missing',
            status: 0,
            statusText: 'failed',
            durationMs: 9,
            resourceType: 'fetch',
            size: 2048,
            requestHeaders: { 'content-type': 'application/json', accept: 'text/plain' },
            responseHeaders: { 'content-type': 'application/octet-stream' },
            requestBody: '{"a":1}',
            responseBody: 'QQ==',
            responseEncoding: 'base64',
          },
        ],
        screenshot: true,
        video: true,
      },
    );
    await openFiles([file]);
    await vi.waitFor(() => {
      expect(document.getElementById('detail')?.hidden).toBe(false);
    });
    expect(document.getElementById('video-player')?.hidden).toBe(false);
    expect(document.getElementById('screenshots-list')?.querySelector('img')).toBeTruthy();
    expect(document.getElementById('redaction-badge')?.hidden).toBe(false);
    expect(document.getElementById('coverage-note')?.textContent).toMatch(/./);
    expect(document.getElementById('steps-list')?.textContent).toMatch(/Enter|next|scroll/i);
    expect(document.getElementById('console-empty')?.hidden).toBe(false);
    expect(document.querySelector('#steps-list li.coverage-gap')).toBeTruthy();

    document.querySelector('#steps-list li[data-seekable="true"]')?.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );
    document.querySelector('#errors-list .row-open')?.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );
    await vi.waitFor(() => {
      expect((document.getElementById('entry-dialog') as HTMLDialogElement).open).toBe(true);
    });
    document.getElementById('entry-dialog-seek')?.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );

    document.querySelector('#failed-list .row-open')?.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );
    await vi.waitFor(() => {
      expect(document.getElementById('entry-dialog-body')?.textContent).toMatch(/2(\.0)? KB|POST|failed/i);
    });

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn(async () => undefined) },
    });
    const copyBtn = document.getElementById('entry-copy-request-btn') as HTMLButtonElement;
    copyBtn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    if ('CommandEvent' in window) {
      const command = new Event('command', { bubbles: true });
      Object.assign(command, { command: '--copy', source: copyBtn });
      document.dispatchEvent(command);
    }

    document.getElementById('review-network')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    document.getElementById('review-shots')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    document.getElementById('review-remove-video')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => {
      expect(document.getElementById('video-player')?.hidden).toBe(true);
    });

    const rename = document.querySelector('[aria-label="Rename"]') as HTMLButtonElement | null;
    rename?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    const input = document.querySelector('.rename-input') as HTMLInputElement | null;
    if (input) {
      input.value = 'Kept';
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    }
    window.dispatchEvent(new Event('beforeunload'));
  });

  it('opens two cases, drops files and saves an encrypted share copy', async () => {
    await import('../../entrypoints/viewer/main');
    await vi.waitFor(() => {
      expect(document.getElementById('file-input')).toBeTruthy();
    });
    const first = await caseFile('one.zip', caseReport());
    const second = await caseFile(
      'two.zip',
      caseReport({ page: { url: 'https://example.com/two', title: 'Two' } }),
    );
    await openFiles([first, second]);
    await vi.waitFor(() => {
      expect(document.querySelectorAll('.case-item').length).toBe(2);
    });
    document.querySelectorAll('.case-item')[1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => {
      expect(document.getElementById('detail-page-title')?.textContent).toContain('Two');
    });

    const layout = document.querySelector('.layout')!;
    const dropped = await caseFile('drop.zip', caseReport({ page: { url: 'https://example.com/drop', title: 'Drop' } }));
    const over = new Event('dragover', { bubbles: true, cancelable: true });
    Object.defineProperty(over, 'dataTransfer', { value: { types: ['Files'], files: [] } });
    layout.dispatchEvent(over);
    const leave = new Event('dragleave', { bubbles: true });
    Object.defineProperty(leave, 'relatedTarget', { value: document.body });
    layout.dispatchEvent(leave);
    const drop = new Event('drop', { bubbles: true, cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { types: ['Files'], files: [dropped] } });
    layout.dispatchEvent(drop);
    await vi.waitFor(() => {
      expect(document.getElementById('detail-page-title')?.textContent).toContain('Drop');
    });

    const confirm = document.getElementById('review-confirm') as HTMLInputElement;
    confirm.checked = true;
    const pass = document.getElementById('review-passphrase') as HTMLInputElement;
    pass.value = 'share-secret';
    document.getElementById('review-save')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => {
      expect(document.getElementById('review-status')?.textContent).toBeTruthy();
    });

    document.getElementById('save-bundle')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => {
      expect(harness.downloads.length).toBeGreaterThan(0);
    });
  });

  it('loads a saved export, a bundle ZIP and a broken nested case', async () => {
    const inner = await caseFile('inner.zip', caseReport());
    const { blob } = await buildBundleZip({
      title: 'Flow',
      cases: [{ label: 'Happy path', zipBlob: inner }],
    });
    await saveLastExport({
      filename: 'saved.zip',
      mime: 'application/zip',
      bytes: await inner.arrayBuffer(),
    });
    chrome.runtime.sendMessage = (async (msg: { type?: string }) => {
      harness.messages.push(msg);
      if (msg.type === 'qr:get-status') {
        return statusPayload({
          lastSave: {
            filename: 'saved.zip',
            folder: 'quietreplay',
            downloadId: 42,
            pendingReview: true,
          },
        });
      }
      return { ok: true };
    }) as typeof chrome.runtime.sendMessage;
    window.history.replaceState({}, '', 'http://localhost:3000/viewer.html?last=1');
    await import('../../entrypoints/viewer/main');
    await vi.waitFor(() => {
      expect(document.getElementById('detail')?.hidden).toBe(false);
    });
    expect(document.getElementById('save-bundle')?.getAttribute('aria-disabled')).toBe('true');
    document.getElementById('save-bundle')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(document.getElementById('bundle-status')?.textContent).toBeTruthy();

    const bundleFile = new File([blob], 'flow.zip', { type: 'application/zip' });
    await openFiles([bundleFile]);
    await vi.waitFor(() => {
      expect(document.getElementById('bundle-title') as HTMLInputElement).toBeTruthy();
      expect((document.getElementById('bundle-title') as HTMLInputElement).value).toBe('Flow');
    });

    const broken = new JSZip();
    broken.file(
      'bundle.json',
      JSON.stringify({
        schema: 'quietreplay-bundle/v1',
        title: 'Broken',
        createdAt: '2027-01-01T00:00:00.000Z',
        cases: [{ path: 'cases/missing.zip', label: 'Missing' }],
      }),
    );
    const brokenFile = new File([await broken.generateAsync({ type: 'blob' })], 'broken.zip', {
      type: 'application/zip',
    });
    await openFiles([brokenFile]);
    await vi.waitFor(() => {
      expect(document.getElementById('load-error')?.hidden).toBe(false);
    });

    for (const listener of harness.storageChanged) {
      listener(
        { 'quietreplay.lastSave': { newValue: { pendingReview: false } } },
        'local',
      );
    }
    document.getElementById('add-cases')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });

  it('shows start-truncated coverage, empty steps and a saved-file hint', async () => {
    chrome.runtime.sendMessage = (async (msg: { type?: string }) => {
      harness.messages.push(msg);
      if (msg.type === 'qr:get-status') {
        throw new Error('background-down');
      }
      return { ok: true };
    }) as typeof chrome.runtime.sendMessage;
    window.history.replaceState({}, '', 'http://localhost:3000/viewer.html?last=1');
    await import('../../entrypoints/viewer/main');
    await vi.waitFor(() => {
      expect(document.getElementById('open-saved-file')?.hidden).toBe(false);
    });
    document.getElementById('open-saved-file')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    const file = await caseFile(
      'gaps.zip',
      caseReport({
        page: { url: 'not-a-url', title: 'Broken host' },
        steps: [],
        summary: { errors: 0, failedRequests: 1, clicks: 0, screenshots: 0 },
        failedRequests: [
          {
            t: 400,
            method: 'GET',
            url: 'https://example.com/missing',
            status: 404,
            durationMs: 3,
          },
        ],
        files: {
          har: 'network.har',
          console: 'console.json',
          events: 'events.json',
          screenshots: [],
          video: null,
        },
        redaction: { version: 1, enabled: false, customRules: 0 },
      }),
      {
        console: [{ t: 2, level: 'error', args: ['bad'], stack: 'Error: bad\n    at app.js:1' }],
        events: [
          {
            kind: 'network',
            t: 400,
            method: 'GET',
            url: 'https://example.com/missing',
            status: 404,
            statusText: 'Not Found',
            durationMs: 3,
            size: 2_500_000,
          },
        ],
      },
    );
    await openFiles([file]);
    await vi.waitFor(() => {
      expect(document.getElementById('detail-page-title')?.textContent).toContain('Broken');
      expect(document.getElementById('steps-empty')?.hidden).toBe(false);
    });
    expect(document.getElementById('coverage-note')?.textContent).toMatch(/./);
    document.querySelector('#console-list .row-open')?.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );
    document.querySelector('#failed-list .row-open')?.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );
    await vi.waitFor(() => {
      expect((document.getElementById('entry-dialog') as HTMLDialogElement).open).toBe(true);
    });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn(async () => {
          throw new Error('denied');
        }),
      },
    });
    document.getElementById('entry-copy-curl-btn')?.dispatchEvent(
      new MouseEvent('click', { bubbles: true }),
    );
    (document.getElementById('entry-dialog') as HTMLDialogElement).close();

    const truncated = await caseFile(
      'truncated.zip',
      caseReport({
        coverage: {
          startedAt: '2027-01-01T00:00:00.000Z',
          stoppedAt: '2027-01-01T00:00:10.000Z',
          stopReason: 'user',
          truncated: true,
          dropped: 'start',
          cap: 'events',
          bridge: [],
          deniedOrigins: [],
          network: 'off',
          videoIncluded: false,
          videoRedacted: false,
          hidingEnabled: true,
          interrupted: false,
          videoLost: false,
          pageWorldUntrusted: true,
        },
      }),
    );
    await openFiles([truncated]);

    const emptyBundle = new JSZip();
    emptyBundle.file(
      'bundle.json',
      JSON.stringify({
        schema: 'quietreplay-bundle/v1',
        title: '',
        createdAt: '2027-01-01T00:00:00.000Z',
        cases: [],
      }),
    );
    await openFiles([
      new File([await emptyBundle.generateAsync({ type: 'blob' })], 'empty-bundle.zip', {
        type: 'application/zip',
      }),
    ]);
    await vi.waitFor(() => {
      expect(document.getElementById('load-error')?.hidden).toBe(false);
    });
  });

  it('releases a held review copy without downloading it again', async () => {
    chrome.runtime.sendMessage = (async (msg: { type?: string }) => {
      harness.messages.push(msg);
      if (msg.type === 'qr:get-status') {
        return statusPayload({
          lastSave: { filename: 'held.zip', folder: 'quietreplay', pendingReview: true },
        });
      }
      return { ok: true };
    }) as typeof chrome.runtime.sendMessage;
    await import('../../entrypoints/viewer/main');
    const file = await caseFile('held.zip', caseReport());
    await openFiles([file]);
    await vi.waitFor(() => {
      expect(document.getElementById('detail')?.hidden).toBe(false);
    });
    const confirm = document.getElementById('review-confirm') as HTMLInputElement;
    confirm.checked = true;
    document.getElementById('review-save')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await vi.waitFor(() => {
      expect(document.getElementById('review-status')?.textContent).toBeTruthy();
    });
    expect(harness.downloads).toHaveLength(0);
  });
});
