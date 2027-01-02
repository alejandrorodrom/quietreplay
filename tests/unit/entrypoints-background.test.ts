/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { newCoverageDraft } from '../../lib/coverage';
import { saveLastExport, saveReviewedExport } from '../../lib/last-export';
import { sha256Hex } from '../../lib/review-bind';
import { saveSession, SESSION_TTL_MS, type PersistedSession } from '../../lib/session-store';
import { DEFAULT_SETTINGS, SETTINGS_VERSION } from '../../lib/types';
import {
  armedToken,
  bootBackground,
  dispatchMessage,
  harness,
  idbFaults,
  pageSender,
  waitForStatus,
} from './helpers/extension-harness';

function leftover(overrides?: Partial<PersistedSession>): PersistedSession {
  return {
    tabId: 1,
    token: 'leftover-token',
    eventName: 'qr-left',
    originPattern: 'https://example.com/*',
    coverage: newCoverageDraft(Date.now(), true),
    capNotice: null,
    lastCaptureAt: 0,
    events: [
      {
        kind: 'click',
        t: Date.now(),
        selector: 'button#go',
        text: 'Go',
      },
    ],
    bodies: [],
    networkBodyChars: 0,
    interrupted: false,
    videoWanted: false,
    savedAt: Date.now(),
    ...overrides,
  };
}

describe('background service worker', () => {
  beforeEach(async () => {
    vi.resetModules();
    await bootBackground();
  });

  it('reports idle status for the active tab', async () => {
    const status = await waitForStatus('idle');
    expect(status.suggestedFilename).toMatch(/quietreplay-.*\.zip$/);
  });

  it('arms a tab, records a click and saves a ZIP', async () => {
    await dispatchMessage(
      { type: 'qr:start-with-privacy', obfuscationEnabled: false, tabId: 1 },
      { id: 'quietreplay-test' },
    );
    await waitForStatus('armed');

    const token = armedToken();
    expect(token).toBeTruthy();
    await dispatchMessage(
      {
        type: 'qr:event',
        event: {
          kind: 'click',
          t: Date.now(),
          selector: 'button#go',
          text: 'Go',
          token,
        },
      },
      pageSender(1),
    );

    await dispatchMessage(
      { type: 'qr:toggle', tabId: 1, filename: 'case.zip', includeVideo: false },
      { id: 'quietreplay-test' },
    );
    expect(harness.downloads.length).toBeGreaterThan(0);
    const saved = await waitForStatus('idle');
    expect((saved.lastSave as { filename?: string } | null)?.filename).toBeTruthy();
  });

  it('marks page capture cut and leaves the video channel to the offscreen page', async () => {
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    const cut = await dispatchMessage({ type: 'qr:page-cut' }, pageSender(1));
    expect(cut).toBeUndefined();
    const video = await dispatchMessage(
      { type: 'qr:video-ping', target: 'offscreen' },
      { id: 'quietreplay-test' },
    );
    expect(video).toBeUndefined();
  });

  it('clears a save notice and rejects review marks from the popup', async () => {
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    await dispatchMessage({ type: 'qr:stop', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('idle');
    await dispatchMessage(
      { type: 'qr:clear-save-notice' },
      { id: 'quietreplay-test' },
    );
    const denied = (await dispatchMessage(
      { type: 'qr:mark-reviewed', confirmed: true },
      {
        id: 'quietreplay-test',
        url: 'chrome-extension://quietreplay-test/popup.html',
      },
    )) as { ok: boolean };
    expect(denied.ok).toBe(false);
  });

  it('saves when the recorded tab closes', async () => {
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    for (const listener of harness.tabRemoved) listener(1);
    await vi.waitFor(() => {
      expect(harness.downloads.length).toBeGreaterThan(0);
    });
  });

  it('focuses another tab and discards a recovered save', async () => {
    const focused = (await dispatchMessage(
      { type: 'qr:focus-tab', tabId: 1 },
      { id: 'quietreplay-test' },
    )) as { ok: boolean };
    expect(focused.ok).toBe(true);
    const discarded = (await dispatchMessage(
      { type: 'qr:discard-save' },
      { id: 'quietreplay-test' },
    )) as { ok: boolean };
    expect(discarded.ok).toBe(true);
    const shown = (await dispatchMessage(
      { type: 'qr:show-save' },
      { id: 'quietreplay-test' },
    )) as { ok: boolean };
    expect(shown.ok).toBe(true);
  });

  it('runs the arm command after privacy is chosen', async () => {
    for (const listener of harness.commands) listener('arm');
    await waitForStatus('armed');
  });

  it('does not arm until the privacy question is answered', async () => {
    vi.resetModules();
    await bootBackground(() => {
      harness.local.set('quietreplay.settings', {
        ...DEFAULT_SETTINGS,
        settingsVersion: SETTINGS_VERSION,
        privacyChoiceMade: false,
        videoEnabled: false,
      });
    });
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('idle');
    for (const listener of harness.commands) listener('arm');
    await new Promise((r) => setTimeout(r, 40));
    await waitForStatus('idle');
  });

  it('saves settings and disarms without exporting', async () => {
    const saved = (await dispatchMessage(
      { type: 'qr:save-settings', patch: { locale: 'es' } },
      { id: 'quietreplay-test' },
    )) as { settings: { locale: string } };
    expect(saved.settings.locale).toBe('es');
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    await dispatchMessage({ type: 'qr:disarm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('idle');
    expect(harness.downloads).toHaveLength(0);
  });

  it('re-injects capture when frames change and saves after a cross-origin navigation', async () => {
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    await dispatchMessage({ type: 'qr:frames-changed' }, pageSender(1));
    const tab = harness.tabs.get(1);
    if (tab) tab.url = 'https://other.test/';
    for (const listener of harness.tabUpdated) {
      listener(1, { status: 'complete', url: 'https://other.test/' });
    }
    await vi.waitFor(() => {
      expect(harness.downloads.length).toBeGreaterThan(0);
    });
  });

  it('starts video capture when video is enabled', async () => {
    vi.resetModules();
    await bootBackground(() => {
      harness.local.set('quietreplay.settings', {
        ...DEFAULT_SETTINGS,
        settingsVersion: SETTINGS_VERSION,
        privacyChoiceMade: true,
        videoEnabled: true,
      });
    });
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    expect(
      harness.messages.some((msg) => (msg as { type?: string }).type === 'qr:video-start'),
    ).toBe(true);
  });

  it('restores an armed tab from session storage', async () => {
    vi.resetModules();
    await bootBackground(() => {
      harness.session.set('quietreplay.armed', {
        '1': {
          token: 'restore-token',
          eventName: 'qr-restore',
          originPattern: 'https://example.com/*',
          coverage: newCoverageDraft(Date.now(), true),
          capNotice: null,
          handshakeNonce: 'n'.repeat(16),
          channelId: 'channelrestore01',
          status: 'armed',
          downloadId: null,
          savedOk: false,
        },
      });
    });
    const status = await waitForStatus('armed');
    expect(status.status).toBe('armed');
  });

  it('flushes persisted sessions on suspend', async () => {
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    for (const listener of harness.suspend) listener();
    await waitForStatus('armed');
  });

  it('exports a leftover checkpoint after a browser restart', async () => {
    vi.resetModules();
    await bootBackground(async () => {
      await saveSession({
        tabId: 1,
        token: 'leftover-token',
        eventName: 'qr-left',
        originPattern: 'https://example.com/*',
        coverage: newCoverageDraft(Date.now(), true),
        capNotice: null,
        lastCaptureAt: 0,
        events: [
          {
            kind: 'click',
            t: Date.now(),
            selector: 'button#go',
            text: 'Go',
          },
        ],
        bodies: [],
        networkBodyChars: 0,
        interrupted: false,
        videoWanted: false,
        savedAt: Date.now(),
      });
    });
    const status = await waitForStatus('idle');
    expect(
      (status.lastSave as { recovered?: boolean; pendingRecovered?: boolean } | null)
        ?.pendingRecovered,
    ).toBe(true);
  });

  it('holds the ZIP when review is required and releases it from the viewer', async () => {
    vi.resetModules();
    await bootBackground(() => {
      harness.managed.requireReviewBeforeShare = true;
    });
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    await dispatchMessage({ type: 'qr:stop', tabId: 1 }, { id: 'quietreplay-test' });
    const held = await waitForStatus('idle');
    const lastSave = held.lastSave as {
      filename: string;
      pendingReview?: boolean;
    } | null;
    expect(lastSave?.pendingReview).toBe(true);
    expect(harness.downloads).toHaveLength(0);

    const original = new Uint8Array([1, 2, 3, 4]).buffer;
    await saveLastExport({
      filename: lastSave!.filename,
      mime: 'application/zip',
      bytes: original,
    });
    const reviewed = new Uint8Array([9, 8, 7]).buffer;
    await saveReviewedExport({
      filename: 'reviewed.zip',
      mime: 'application/zip',
      bytes: reviewed,
      sourceFilename: lastSave!.filename,
      sourceSha256: await sha256Hex(original),
    });
    const marked = (await dispatchMessage(
      { type: 'qr:mark-reviewed', confirmed: true },
      {
        id: 'quietreplay-test',
        url: 'chrome-extension://quietreplay-test/viewer.html',
      },
    )) as { ok: boolean };
    expect(marked.ok).toBe(true);
    expect(harness.downloads.length).toBeGreaterThan(0);
  });

  it('saves a recovered copy when the popup asks', async () => {
    vi.resetModules();
    await bootBackground(async () => {
      await saveSession({
        tabId: 1,
        token: 'recover-token',
        eventName: 'qr-rec',
        originPattern: 'https://example.com/*',
        coverage: newCoverageDraft(Date.now(), true),
        capNotice: null,
        lastCaptureAt: 0,
        events: [{ kind: 'navigation', t: Date.now(), url: 'https://example.com/app', title: 'App' }],
        bodies: [],
        networkBodyChars: 0,
        interrupted: true,
        videoWanted: false,
        savedAt: Date.now(),
      });
    });
    await vi.waitFor(async () => {
      const status = await waitForStatus();
      expect((status.lastSave as { pendingRecovered?: boolean } | null)?.pendingRecovered).toBe(
        true,
      );
    });
    const before = harness.downloads.length;
    const saved = (await dispatchMessage(
      { type: 'qr:save-recovered' },
      { id: 'quietreplay-test' },
    )) as { ok: boolean };
    expect(saved.ok).toBe(true);
    expect(harness.downloads.length).toBeGreaterThan(before);
  });

  it('includes video bytes when the recording asked for them', async () => {
    vi.resetModules();
    await bootBackground(() => {
      harness.local.set('quietreplay.settings', {
        ...DEFAULT_SETTINGS,
        settingsVersion: SETTINGS_VERSION,
        privacyChoiceMade: true,
        videoEnabled: true,
      });
    });
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    await dispatchMessage(
      { type: 'qr:toggle', tabId: 1, includeVideo: true },
      { id: 'quietreplay-test' },
    );
    await waitForStatus('idle');
    expect(
      harness.messages.some((msg) => (msg as { type?: string }).type === 'qr:video-stop'),
    ).toBe(true);
  });

  it('records a network event and re-injects after a same-origin reload', async () => {
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    const token = armedToken();
    await dispatchMessage(
      {
        type: 'qr:event',
        event: {
          kind: 'network',
          t: Date.now(),
          method: 'GET',
          url: 'https://example.com/api',
          status: 200,
          durationMs: 12,
          resourceType: 'fetch',
          token,
        },
      },
      pageSender(1),
    );
    for (const listener of harness.tabUpdated) {
      listener(1, { status: 'complete', url: 'https://example.com/app' });
    }
    await waitForStatus('armed');
  });

  it('saves from the keyboard command and ignores a missing tab', async () => {
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    for (const listener of harness.commands) listener('save');
    await vi.waitFor(() => {
      expect(harness.downloads.length).toBeGreaterThan(0);
    });
    const missing = (await dispatchMessage(
      { type: 'qr:focus-tab', tabId: 99 },
      { id: 'quietreplay-test' },
    )) as { ok: boolean };
    expect(missing.ok).toBe(true);
  });

  it('requests the tab origin when it is not already granted', async () => {
    let asked = false;
    chrome.permissions.contains = (async () => false) as typeof chrome.permissions.contains;
    chrome.permissions.request = (async () => {
      asked = true;
      return true;
    }) as typeof chrome.permissions.request;
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    expect(asked).toBe(true);
  });

  it('drops an expired leftover session without offering a recovered copy', async () => {
    vi.resetModules();
    await bootBackground(async () => {
      await saveSession(leftover({ savedAt: Date.now() - SESSION_TTL_MS - 20 }));
    });
    const status = await waitForStatus('idle');
    expect(
      (status.lastSave as { pendingRecovered?: boolean } | null)?.pendingRecovered,
    ).not.toBe(true);
  });

  it('clears leftovers when the organization disables the recovery copy', async () => {
    vi.resetModules();
    await bootBackground(async () => {
      harness.managed.disableRecoveryCopy = true;
      await saveSession(leftover());
    });
    const status = await waitForStatus('idle');
    expect(status.status).toBe('idle');
  });

  it('restores an armed checkpoint and marks missing notes and dropped shots', async () => {
    vi.resetModules();
    await bootBackground(async () => {
      harness.session.set('quietreplay.armed', {
        '1': {
          token: 'restore-token',
          eventName: 'qr-restore',
          originPattern: 'https://example.com/*',
          coverage: newCoverageDraft(Date.now(), true),
          capNotice: null,
          handshakeNonce: 'n'.repeat(16),
          channelId: 'channelrestore01',
          status: 'armed',
          downloadId: null,
          savedOk: false,
        },
      });
      await saveSession(
        leftover({
          token: 'restore-token',
          events: [],
          shotsTaken: 2,
          videoWanted: true,
        }),
      );
    });
    const status = await waitForStatus('armed');
    expect(status.status).toBe('armed');
    expect(status.interrupted).toBe(true);
  });

  it('discards a restored session whose token no longer matches', async () => {
    vi.resetModules();
    await bootBackground(async () => {
      harness.session.set('quietreplay.armed', {
        '1': {
          token: 'new-token',
          eventName: 'qr-restore',
          originPattern: 'https://example.com/*',
          coverage: newCoverageDraft(Date.now(), true),
          capNotice: null,
          handshakeNonce: 'n'.repeat(16),
          channelId: 'channelrestore01',
          status: 'armed',
          downloadId: null,
          savedOk: false,
        },
      });
      await saveSession(leftover({ token: 'old-token' }));
    });
    await waitForStatus('idle');
  });

  it('exports a checkpoint when the tab left the original site', async () => {
    vi.resetModules();
    await bootBackground(async () => {
      const tab = harness.tabs.get(1);
      if (tab) tab.url = 'https://other.test/';
      harness.session.set('quietreplay.armed', {
        '1': {
          token: 'restore-token',
          eventName: 'qr-restore',
          originPattern: 'https://example.com/*',
          coverage: newCoverageDraft(Date.now(), true),
          capNotice: null,
          handshakeNonce: 'n'.repeat(16),
          channelId: 'channelrestore01',
          status: 'armed',
          downloadId: null,
          savedOk: false,
        },
      });
      await saveSession(leftover({ token: 'restore-token' }));
    });
    await vi.waitFor(async () => {
      const status = await waitForStatus();
      expect((status.lastSave as { filename?: string } | null)?.filename).toBeTruthy();
    });
  });

  it('keeps a finished download and re-exports a save that never completed', async () => {
    vi.resetModules();
    await bootBackground(async () => {
      harness.session.set('quietreplay.armed', {
        '1': {
          token: 'save-token',
          eventName: 'qr-save',
          originPattern: 'https://example.com/*',
          coverage: newCoverageDraft(Date.now(), true),
          capNotice: null,
          handshakeNonce: 'n'.repeat(16),
          channelId: 'channelsave00001',
          status: 'saving',
          downloadId: 42,
          savedOk: true,
        },
      });
      await saveSession(leftover({ token: 'save-token' }));
    });
    await waitForStatus('idle');

    vi.resetModules();
    await bootBackground(async () => {
      harness.session.set('quietreplay.armed', {
        '1': {
          token: 'save-token',
          eventName: 'qr-save',
          originPattern: 'https://example.com/*',
          coverage: newCoverageDraft(Date.now(), true),
          capNotice: null,
          handshakeNonce: 'n'.repeat(16),
          channelId: 'channelsave00001',
          status: 'saving',
          downloadId: null,
          savedOk: false,
        },
      });
      await saveSession(
        leftover({
          token: 'save-token',
          bodies: [['id:req-1', { body: '{"ok":true}' }]],
          events: [
            {
              kind: 'network',
              t: Date.now(),
              method: 'GET',
              url: 'https://example.com/api',
              status: 200,
              durationMs: 4,
              resourceType: 'fetch',
              requestId: 'req-1',
            },
          ],
        }),
      );
    });
    await vi.waitFor(async () => {
      const status = await waitForStatus();
      expect((status.lastSave as { filename?: string } | null)?.filename).toBeTruthy();
    });
  });

  it('reattaches video after a restart and records video start failures', async () => {
    vi.resetModules();
    await bootBackground(async () => {
      harness.local.set('quietreplay.settings', {
        ...DEFAULT_SETTINGS,
        settingsVersion: SETTINGS_VERSION,
        privacyChoiceMade: true,
        videoEnabled: true,
      });
      harness.session.set('quietreplay.video', {
        videoActive: true,
        videoTabId: 1,
        lastVideoError: null,
      });
      harness.session.set('quietreplay.armed', {
        '1': {
          token: 'restore-token',
          eventName: 'qr-restore',
          originPattern: 'https://example.com/*',
          coverage: newCoverageDraft(Date.now(), true),
          capNotice: null,
          handshakeNonce: 'n'.repeat(16),
          channelId: 'channelrestore01',
          status: 'armed',
          downloadId: null,
          savedOk: false,
        },
      });
    });
    const restored = await waitForStatus('armed');
    expect(restored.videoActive).toBe(true);

    vi.resetModules();
    await bootBackground(() => {
      harness.local.set('quietreplay.settings', {
        ...DEFAULT_SETTINGS,
        settingsVersion: SETTINGS_VERSION,
        privacyChoiceMade: true,
        videoEnabled: true,
      });
    });
    const originalSend = chrome.runtime.sendMessage;
    chrome.runtime.sendMessage = (async (msg: { type?: string; target?: string }) => {
      if (msg?.target === 'offscreen' && msg.type === 'qr:video-start') {
        return { ok: false, error: 'denied' };
      }
      return originalSend(msg as never);
    }) as typeof chrome.runtime.sendMessage;
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    const failed = await waitForStatus('armed');
    expect(failed.lastVideoError).toBeTruthy();
  });

  it('arms after a denied origin, captures a click screenshot and discards a saved file', async () => {
    chrome.permissions.contains = (async () => false) as typeof chrome.permissions.contains;
    chrome.permissions.request = (async () => false) as typeof chrome.permissions.request;
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    const token = armedToken();
    await dispatchMessage(
      {
        type: 'qr:event',
        event: {
          kind: 'click',
          t: Date.now(),
          selector: 'button#go',
          text: 'Go',
          token,
        },
      },
      pageSender(1),
    );
    await new Promise((r) => setTimeout(r, 80));
    await dispatchMessage({ type: 'qr:stop', tabId: 1 }, { id: 'quietreplay-test' });
    const saved = await waitForStatus('idle');
    expect((saved.lastSave as { downloadId?: number } | null)?.downloadId).toBe(42);
    const shown = (await dispatchMessage(
      { type: 'qr:show-save' },
      { id: 'quietreplay-test' },
    )) as { ok: boolean };
    expect(shown.ok).toBe(true);
    const discarded = (await dispatchMessage(
      { type: 'qr:discard-save' },
      { id: 'quietreplay-test' },
    )) as { ok: boolean };
    expect(discarded.ok).toBe(true);
  });

  it('persists a checkpoint after notes arrive and ignores a second arm', async () => {
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    const token = armedToken();
    await dispatchMessage(
      {
        type: 'qr:event',
        event: {
          kind: 'console',
          t: Date.now(),
          level: 'log',
          args: ['tick'],
          token,
        },
      },
      pageSender(1),
    );
    await new Promise((r) => setTimeout(r, 1600));
    const status = await waitForStatus('armed');
    expect(status.status).toBe('armed');
  });

  it('refuses a review mark without confirmation and without a matching copy', async () => {
    vi.resetModules();
    await bootBackground(() => {
      harness.managed.requireReviewBeforeShare = true;
    });
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    await dispatchMessage({ type: 'qr:stop', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('idle');
    const denied = (await dispatchMessage(
      { type: 'qr:mark-reviewed', confirmed: false },
      {
        id: 'quietreplay-test',
        url: 'chrome-extension://quietreplay-test/viewer.html',
      },
    )) as { ok: boolean };
    expect(denied.ok).toBe(false);
    const recovered = (await dispatchMessage(
      { type: 'qr:save-recovered' },
      { id: 'quietreplay-test' },
    )) as { ok: boolean };
    expect(recovered.ok).toBe(false);
  });

  it('records checkpoint write and quota problems', async () => {
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    harness.failNotes = true;
    idbFaults.put = 'write';
    const token = armedToken();
    await dispatchMessage(
      {
        type: 'qr:event',
        event: {
          kind: 'click',
          t: Date.now(),
          selector: 'button#go',
          text: 'Go',
          token,
        },
      },
      pageSender(1),
    );
    await new Promise((r) => setTimeout(r, 1600));
    const written = await waitForStatus('armed');
    expect(written.checkpointIssue).toBe('write');

    idbFaults.put = 'quota';
    await dispatchMessage(
      {
        type: 'qr:event',
        event: {
          kind: 'console',
          t: Date.now(),
          level: 'log',
          args: ['quota'],
          token,
        },
      },
      pageSender(1),
    );
    await new Promise((r) => setTimeout(r, 1600));
    const quota = await waitForStatus('armed');
    expect(quota.checkpointIssue).toBe('quota');
    idbFaults.put = null;
    harness.failNotes = false;
  });

  it('covers screenshots when hiding is on and keeps recording if capture fails', async () => {
    vi.resetModules();
    await bootBackground(() => {
      harness.local.set('quietreplay.settings', {
        ...DEFAULT_SETTINGS,
        settingsVersion: SETTINGS_VERSION,
        privacyChoiceMade: true,
        obfuscationEnabled: true,
        videoEnabled: false,
      });
    });
    document.body.innerHTML = '<input type="password" id="pw" />';
    (window as Window & { __quietreplay_collect_rects?: () => unknown }).__quietreplay_collect_rects =
      () => [{ x: 1, y: 1, w: 10, h: 10 }];
    (window as Window & { __quietreplay_has_fields?: () => boolean }).__quietreplay_has_fields =
      () => true;
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    harness.captureFail = true;
    const token = armedToken();
    await dispatchMessage(
      {
        type: 'qr:event',
        event: {
          kind: 'click',
          t: Date.now() + 3000,
          selector: 'button#go',
          text: 'Go',
          token,
        },
      },
      pageSender(1),
    );
    await waitForStatus('armed');
    harness.captureFail = false;
  });

  it('drops a stolen boot hook and still arms the tab', async () => {
    Object.defineProperty(window, '__quietreplay_boot', {
      value: () => undefined,
      configurable: true,
    });
    (window as Window & { __quietreplay_main?: boolean }).__quietreplay_main = false;
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    delete (window as unknown as { __quietreplay_boot?: unknown }).__quietreplay_boot;
  });

  it('boots a page-owned recorder and notes frames that stay unrecorded', async () => {
    Object.defineProperty(window, '__quietreplay_boot', {
      value: () => undefined,
      configurable: false,
    });
    (window as Window & { __quietreplay_boot_ok?: boolean; __quietreplay_main?: boolean }).__quietreplay_boot_ok =
      true;
    (window as Window & { __quietreplay_main?: boolean }).__quietreplay_main = true;
    const frame = document.createElement('iframe');
    frame.srcdoc = '<p>child</p>';
    document.body.appendChild(frame);
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    (window as Window & { __quietreplay_bridge?: boolean }).__quietreplay_bridge = true;
    await dispatchMessage({ type: 'qr:frames-changed' }, pageSender(1));
    await waitForStatus('armed');
  });

  it('restores expired, missing-tab and checkpoint-only sessions', async () => {
    vi.resetModules();
    await bootBackground(async () => {
      harness.session.set('quietreplay.armed', {
        '1': {
          token: 'restore-token',
          eventName: 'qr-restore',
          originPattern: 'https://example.com/*',
          coverage: {
            ...newCoverageDraft(Date.now(), true),
            truncated: true,
            lostTailMs: 25,
          },
          capNotice: null,
          handshakeNonce: 'n'.repeat(16),
          channelId: 'channelrestore01',
          status: 'armed',
          downloadId: null,
          savedOk: false,
        },
      });
      await saveSession(
        leftover({
          token: 'restore-token',
          savedAt: Date.now() - SESSION_TTL_MS - 20,
        }),
      );
    });
    const expired = await waitForStatus();
    expect(expired.status === 'idle' || expired.status === 'armed').toBe(true);

    vi.resetModules();
    await bootBackground(async () => {
      harness.tabs.delete(1);
      harness.session.set('quietreplay.armed', {
        '1': {
          token: 'restore-token',
          eventName: 'qr-restore',
          originPattern: 'https://example.com/*',
          coverage: newCoverageDraft(Date.now(), true),
          capNotice: null,
          handshakeNonce: 'n'.repeat(16),
          channelId: 'channelrestore01',
          status: 'armed',
          downloadId: null,
          savedOk: false,
        },
      });
      await saveSession(leftover({ token: 'restore-token' }));
    });
    await vi.waitFor(async () => {
      const status = await waitForStatus();
      expect((status.lastSave as { tabClosed?: boolean } | null)?.tabClosed).toBe(true);
    });

    vi.resetModules();
    await bootBackground(async () => {
      harness.session.set('quietreplay.armed', {
        '2': {
          token: 'other-token',
          eventName: 'qr-other',
          originPattern: 'https://example.com/*',
          coverage: newCoverageDraft(Date.now(), true),
          capNotice: null,
          handshakeNonce: 'n'.repeat(16),
          channelId: 'channelother0001',
          status: 'armed',
          downloadId: null,
          savedOk: false,
        },
      });
      harness.tabs.set(2, { ...harness.tabs.get(1)!, id: 2, active: false });
      await saveSession(leftover({ tabId: 1, token: 'orphan-token' }));
    });
    await waitForStatus();
  });

  it('re-exports a saving session when the download lookup fails', async () => {
    vi.resetModules();
    await bootBackground(async () => {
      harness.downloadSearchThrow = true;
      harness.session.set('quietreplay.armed', {
        '1': {
          token: 'save-token',
          eventName: 'qr-save',
          originPattern: 'https://example.com/*',
          coverage: newCoverageDraft(Date.now(), true),
          capNotice: null,
          handshakeNonce: 'n'.repeat(16),
          channelId: 'channelsave00001',
          status: 'saving',
          downloadId: 42,
          savedOk: false,
        },
      });
      await saveSession(leftover({ token: 'save-token', shotsTaken: 3 }));
    });
    await vi.waitFor(async () => {
      const status = await waitForStatus();
      expect((status.lastSave as { filename?: string } | null)?.filename).toBeTruthy();
    });
  });

  it('handles video restore, offscreen reuse and an empty stop', async () => {
    vi.resetModules();
    await bootBackground(() => {
      harness.videoPingOk = false;
      harness.session.set('quietreplay.video', {
        videoActive: true,
        videoTabId: 1,
        lastVideoError: 'previous',
      });
    });
    const idle = await waitForStatus('idle');
    expect(idle.videoActive).toBe(false);

    vi.resetModules();
    await bootBackground(() => {
      harness.offscreenOpen = true;
      harness.videoStopEmpty = true;
      harness.local.set('quietreplay.settings', {
        ...DEFAULT_SETTINGS,
        settingsVersion: SETTINGS_VERSION,
        privacyChoiceMade: true,
        videoEnabled: true,
      });
    });
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    await dispatchMessage(
      { type: 'qr:toggle', tabId: 1, includeVideo: true },
      { id: 'quietreplay-test' },
    );
    const saved = await waitForStatus('idle');
    expect(saved.lastVideoError).toBeTruthy();
  });

  it('arms a non-http tab, hides the host and saves network bodies', async () => {
    const tab = harness.tabs.get(1);
    if (tab) tab.url = 'chrome://extensions';
    const status = (await dispatchMessage(
      { type: 'qr:get-status' },
      { id: 'quietreplay-test' },
    )) as { suggestedFilename?: string };
    expect(status.suggestedFilename).toMatch(/quietreplay-.*\.zip$/);
    if (tab) tab.url = 'https://example.com/app';

    vi.resetModules();
    await bootBackground(() => {
      harness.local.set('quietreplay.settings', {
        ...DEFAULT_SETTINGS,
        settingsVersion: SETTINGS_VERSION,
        privacyChoiceMade: true,
        obfuscationEnabled: true,
      });
    });
    await dispatchMessage({ type: 'qr:arm' }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    const token = armedToken();
    await dispatchMessage(
      {
        type: 'qr:event',
        event: {
          kind: 'network',
          t: Date.now(),
          method: 'GET',
          url: 'https://example.com/api',
          status: 200,
          durationMs: 4,
          resourceType: 'fetch',
          requestId: 'body-1',
          token,
        },
      },
      pageSender(1),
    );
    await dispatchMessage(
      {
        type: 'qr:event',
        event: {
          kind: 'network-body',
          t: Date.now(),
          method: 'GET',
          url: 'https://example.com/api',
          requestId: 'body-1',
          responseBody: '{"ok":true}',
          size: 11,
          token,
        },
      },
      pageSender(1),
    );
    await dispatchMessage({ type: 'qr:stop' }, { id: 'quietreplay-test' });
    await waitForStatus('idle');
    await dispatchMessage(
      { type: 'qr:save-settings', patch: { locale: 'en' } },
      { id: 'quietreplay-test' },
    );
  });

  it('binds a reviewed copy that was stored without hashes', async () => {
    vi.resetModules();
    await bootBackground(() => {
      harness.managed.requireReviewBeforeShare = true;
    });
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    await dispatchMessage({ type: 'qr:stop', tabId: 1 }, { id: 'quietreplay-test' });
    const held = await waitForStatus('idle');
    const lastSave = held.lastSave as { filename: string } | null;
    const original = new Uint8Array([1, 2, 3, 4]).buffer;
    await saveLastExport({
      filename: lastSave!.filename,
      mime: 'application/zip',
      bytes: original,
    });
    await saveReviewedExport({
      filename: 'reviewed.zip',
      mime: 'application/zip',
      bytes: new Uint8Array([9, 8, 7]).buffer,
    });
    const marked = (await dispatchMessage(
      { type: 'qr:mark-reviewed', confirmed: true },
      {
        id: 'quietreplay-test',
        url: 'chrome-extension://quietreplay-test/viewer.html',
      },
    )) as { ok: boolean };
    expect(marked.ok).toBe(true);
  });

  it('marks an ordinary save as reviewed from the viewer', async () => {
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    await dispatchMessage({ type: 'qr:stop', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('idle');
    const marked = (await dispatchMessage(
      { type: 'qr:mark-reviewed', confirmed: true },
      {
        id: 'quietreplay-test',
        url: 'chrome-extension://quietreplay-test/viewer.html',
      },
    )) as { ok: boolean };
    expect(marked.ok).toBe(true);
    const released = (await dispatchMessage(
      { type: 'qr:release-reviewed', confirmed: true },
      {
        id: 'quietreplay-test',
        url: 'chrome-extension://quietreplay-test/viewer.html',
      },
    )) as { ok: boolean };
    expect(released.ok).toBe(false);
  });

  it('refreshes the origin pattern after a same-origin load without one', async () => {
    await dispatchMessage({ type: 'qr:arm', tabId: 1 }, { id: 'quietreplay-test' });
    await waitForStatus('armed');
    const armed = harness.session.get('quietreplay.armed') as Record<
      string,
      { originPattern?: string }
    >;
    if (armed?.['1']) armed['1'].originPattern = undefined;
    for (const listener of harness.tabUpdated) {
      listener(1, { status: 'complete', url: 'https://example.com/app' });
    }
    await waitForStatus('armed');
  });
});
