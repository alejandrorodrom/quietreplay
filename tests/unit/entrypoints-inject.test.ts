/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
/**
 * @vitest-environment happy-dom
 * @vitest-environment-options {"settings":{"enableIframePageLoading":true}}
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pageEventChannel, signPagePayload } from '../../lib/page-mac';
import { installChromeMock, installWxtStubs, harness } from './helpers/extension-harness';

type BridgeWindow = Window & {
  __quietreplay_bridge?: boolean;
  __quietreplay_bridge_cfg?: Record<string, unknown>;
  __quietreplay_stop_bridge?: () => void;
  __quietreplay_collect_rects?: (extra?: string[], passwordsOnly?: boolean) => unknown;
  __quietreplay_has_fields?: (passwordsOnly?: boolean) => boolean;
};

type MainWindow = Window & {
  __quietreplay_main?: boolean;
  __quietreplay_boot?: (key: string, bodies: boolean, channel?: string) => void;
  __quietreplay_stop_main?: () => void;
};

describe('isolated bridge', () => {
  beforeEach(() => {
    vi.resetModules();
    installWxtStubs();
    installChromeMock();
    document.body.innerHTML =
      '<button id="go">Go</button><input id="pw" type="password" /><a id="next" href="#two">Next</a>';
    const w = window as BridgeWindow;
    w.__quietreplay_bridge = false;
    w.__quietreplay_bridge_cfg = {
      eventName: 'qr-test',
      token: 'tok',
      tabId: 1,
      captureBodies: true,
      handshakeNonce: 'a'.repeat(32),
      channelId: 'channel01',
    };
  });

  afterEach(() => {
    (window as BridgeWindow).__quietreplay_stop_bridge?.();
  });

  it('forwards a click and a verified page note', async () => {
    await import('../../entrypoints/bridge');
    document.getElementById('go')?.dispatchEvent(
      new MouseEvent('click', { bubbles: true, clientX: 4, clientY: 5 }),
    );
    await vi.waitFor(() => {
      expect(
        harness.messages.some(
          (msg) =>
            (msg as { type?: string; event?: { kind?: string } }).type === 'qr:event' &&
            (msg as { event?: { kind?: string } }).event?.kind === 'click',
        ),
      ).toBe(true);
    });

    const body = JSON.stringify({
      kind: 'console',
      t: 2,
      level: 'log',
      args: ['from-page'],
      seq: 1,
    });
    const mac = await signPagePayload('a'.repeat(32), body);
    document.dispatchEvent(
      new CustomEvent(pageEventChannel('channel01'), { detail: { body, mac } }),
    );
    await vi.waitFor(() => {
      expect(
        harness.messages.some(
          (msg) =>
            (msg as { event?: { kind?: string; args?: string[] } }).event?.kind === 'console',
        ),
      ).toBe(true);
    });
  });

  it('masks a password key and stops cleanly', async () => {
    await import('../../entrypoints/bridge');
    const field = document.getElementById('pw') as HTMLInputElement;
    field.focus();
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true }));
    await vi.waitFor(() => {
      expect(
        harness.messages.some(
          (msg) => (msg as { event?: { key?: string } }).event?.key === '*',
        ),
      ).toBe(true);
    });
    const w = window as BridgeWindow;
    expect(w.__quietreplay_has_fields?.(true)).toBe(true);
    expect(Array.isArray(w.__quietreplay_collect_rects?.([], true))).toBe(true);
    w.__quietreplay_stop_bridge?.();
    expect(w.__quietreplay_bridge).toBe(false);
  });

  it('ignores a forged page note and reports a new iframe', async () => {
    await import('../../entrypoints/bridge');
    document.dispatchEvent(
      new CustomEvent(pageEventChannel('channel01'), {
        detail: { body: '{"kind":"console","seq":9}', mac: '00' },
      }),
    );
    const frame = document.createElement('iframe');
    frame.srcdoc = '<p>child</p>';
    document.body.appendChild(frame);
    await vi.waitFor(() => {
      expect(
        harness.messages.some((msg) => (msg as { type?: string }).type === 'qr:frames-changed'),
      ).toBe(true);
    });
    expect(
      harness.messages.some(
        (msg) =>
          (msg as { event?: { kind?: string; args?: string[] } }).event?.kind === 'console',
      ),
    ).toBe(false);
  });

  it('forwards navigation, a capture cut and a rebound channel', async () => {
    await import('../../entrypoints/bridge');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await vi.waitFor(() => {
      expect(
        harness.messages.some(
          (msg) => (msg as { event?: { kind?: string } }).event?.kind === 'navigation',
        ),
      ).toBe(true);
    });

    const cutBody = JSON.stringify({ kind: 'capture-cut', t: 3, seq: 1 });
    const cutMac = await signPagePayload('a'.repeat(32), cutBody);
    document.dispatchEvent(
      new CustomEvent(pageEventChannel('channel01'), {
        detail: { body: cutBody, mac: cutMac },
      }),
    );
    await vi.waitFor(() => {
      expect(
        harness.messages.some((msg) => (msg as { type?: string }).type === 'qr:page-cut'),
      ).toBe(true);
    });

    const w = window as BridgeWindow & { __quietreplay_rebind_bridge?: () => void };
    w.__quietreplay_bridge_cfg = {
      ...w.__quietreplay_bridge_cfg,
      handshakeNonce: 'b'.repeat(32),
      channelId: 'channel02',
    };
    w.__quietreplay_rebind_bridge?.();
    const body = JSON.stringify({
      kind: 'console',
      t: 4,
      level: 'warn',
      args: ['rebound'],
      seq: 1,
    });
    const mac = await signPagePayload('b'.repeat(32), body);
    document.dispatchEvent(
      new CustomEvent(pageEventChannel('channel02'), { detail: { body, mac } }),
    );
    await vi.waitFor(() => {
      expect(
        harness.messages.some(
          (msg) =>
            (msg as { event?: { args?: string[] } }).event?.args?.includes('rebound'),
        ),
      ).toBe(true);
    });
  });

  it('does nothing without a token and rebinds when already installed', async () => {
    const w = window as BridgeWindow;
    w.__quietreplay_bridge_cfg = { eventName: 'qr-test', tabId: 1 };
    await import('../../entrypoints/bridge');
    expect(w.__quietreplay_bridge).toBe(false);

    w.__quietreplay_bridge_cfg = {
      eventName: 'qr-test',
      token: 'tok',
      tabId: 1,
      handshakeNonce: 'a'.repeat(32),
      channelId: 'channel01',
    };
    vi.resetModules();
    installWxtStubs();
    await import('../../entrypoints/bridge');
    expect(w.__quietreplay_bridge).toBe(true);
    vi.resetModules();
    installWxtStubs();
    await import('../../entrypoints/bridge');
    expect(w.__quietreplay_bridge).toBe(true);
  });
});

describe('MAIN recorder', () => {
  beforeEach(() => {
    installWxtStubs();
    installChromeMock();
  });

  it('queues page notes until the bridge boots the recorder', async () => {
    const notes: Array<{ body?: string }> = [];
    document.addEventListener(pageEventChannel('channel01'), (ev) => {
      notes.push((ev as CustomEvent).detail);
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url.includes('offline')) throw new Error('offline');
        if (url.includes('fail')) {
          return new Response('nope', { status: 500, statusText: 'Server Error' });
        }
        if (url.includes('bin')) {
          return new Response(new Uint8Array([0, 1, 2, 3]), {
            status: 200,
            headers: { 'content-type': 'application/octet-stream' },
          });
        }
        return new Response('{"ok":true}', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
    vi.resetModules();
    await import('../../entrypoints/recorder-main');
    console.log('queued-before-boot');
    const boot = (window as MainWindow).__quietreplay_boot;
    boot?.('a'.repeat(32), true, 'channel01');
    await vi.waitFor(() => {
      expect(notes.some((note) => note.body?.includes('queued-before-boot'))).toBe(true);
    });
  });

  it('installs a boot hook and emits a signed console note', async () => {
    const notes: Array<{ body?: string; mac?: string }> = [];
    document.addEventListener(pageEventChannel('channel01'), (ev) => {
      notes.push((ev as CustomEvent).detail);
    });
    const boot = (window as MainWindow).__quietreplay_boot;
    expect(typeof boot).toBe('function');
    boot?.('a'.repeat(32), true, 'channel01');
    console.log('hello-from-page');
    await vi.waitFor(() => {
      expect(notes.length).toBeGreaterThan(0);
    });
    expect(notes[0]?.mac).toMatch(/^[a-f0-9]+$/);

    await fetch('https://example.com/api', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"n":1}',
    });
    await vi.waitFor(() => {
      expect(notes.some((note) => note.body?.includes('"kind":"network"'))).toBe(true);
    });

    window.dispatchEvent(
      new ErrorEvent('error', { message: 'boom', filename: 'app.js', lineno: 3 }),
    );
    const rejection = new Event('unhandledrejection') as Event & {
      reason?: unknown;
      promise?: Promise<unknown>;
    };
    rejection.reason = new Error('nope');
    rejection.promise = Promise.resolve();
    window.dispatchEvent(rejection);
    history.pushState({}, '', '#step');
    await vi.waitFor(() => {
      expect(notes.some((note) => note.body?.includes('"kind":"error"'))).toBe(true);
      expect(notes.some((note) => note.body?.includes('"kind":"navigation"'))).toBe(true);
    });

    const xhr = new XMLHttpRequest();
    xhr.open('GET', 'data:text/plain,ok');
    xhr.setRequestHeader('x-test', '1');
    xhr.send();
    await vi.waitFor(() => {
      expect(
        notes.some(
          (note) =>
            note.body?.includes('"resourceType":"xhr"') ||
            note.body?.includes('"kind":"network"'),
        ),
      ).toBe(true);
    });
  });

  it('captures richer fetch and XHR bodies and then stops', async () => {
    if (!(window as MainWindow).__quietreplay_boot) {
      await import('../../entrypoints/recorder-main');
      (window as MainWindow).__quietreplay_boot?.('a'.repeat(32), true, 'channel01');
    }
    const notes: Array<{ body?: string }> = [];
    document.addEventListener(pageEventChannel('channel01'), (ev) => {
      notes.push((ev as CustomEvent).detail);
    });
    console.error(new Error('page-error'));
    const circular: { self?: unknown } = {};
    circular.self = circular;
    console.warn(circular);
    console.info({ nested: true });

    const headers = new Headers({ 'content-type': 'text/plain' });
    await fetch(new URL('https://example.com/headers'), {
      method: 'POST',
      headers,
      body: 'plain',
    });
    await fetch('https://example.com/params', {
      method: 'POST',
      body: new URLSearchParams({ a: '1' }),
    });
    await fetch('https://example.com/blob', {
      method: 'POST',
      body: new Blob(['blob-body'], { type: 'text/plain' }),
    });
    await fetch('https://example.com/buf', {
      method: 'POST',
      body: new Uint8Array([65, 66, 67]).buffer,
    });
    await fetch(
      new Request('https://example.com/req', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"from":"request"}',
      }),
    );
    await fetch('https://example.com/fail');
    await fetch('https://example.com/bin');
    await expect(fetch('https://example.com/offline')).rejects.toThrow('offline');

    const jsonXhr = new XMLHttpRequest();
    jsonXhr.responseType = 'json';
    jsonXhr.open('POST', 'data:application/json,{"x":1}');
    jsonXhr.send(JSON.stringify({ x: 1 }));
    const bufXhr = new XMLHttpRequest();
    bufXhr.responseType = 'arraybuffer';
    bufXhr.open('GET', 'data:application/octet-stream;base64,AAEC');
    bufXhr.send();
    const blobXhr = new XMLHttpRequest();
    blobXhr.responseType = 'blob';
    blobXhr.open('POST', 'data:text/plain,blob');
    blobXhr.send(new Blob(['xhr-blob']));

    history.replaceState({}, '', '#replaced');
    window.dispatchEvent(new PopStateEvent('popstate'));

    await fetch('https://example.com/array-headers', {
      method: 'POST',
      headers: [['x-test', '1']],
      body: new FormData(),
    });
    await fetch('https://example.com/stream', {
      method: 'POST',
      body: new ReadableStream(),
    });
    const abortXhr = new XMLHttpRequest();
    abortXhr.open('GET', 'data:text/plain,abort');
    abortXhr.send();
    abortXhr.abort();

    await vi.waitFor(() => {
      expect(notes.some((note) => note.body?.includes('"kind":"network"'))).toBe(true);
      expect(notes.some((note) => note.body?.includes('page-error') || note.body?.includes('Error'))).toBe(
        true,
      );
    });
    await new Promise((r) => setTimeout(r, 2100));
    expect(notes.some((note) => note.body?.includes('"kind":"heartbeat"'))).toBe(true);
    (window as MainWindow).__quietreplay_stop_main?.();
    expect((window as MainWindow).__quietreplay_main).toBe(false);
    vi.unstubAllGlobals();
  });
});

describe('isolated bridge extras', () => {
  beforeEach(() => {
    vi.resetModules();
    installWxtStubs();
    installChromeMock();
    document.body.innerHTML = '<button id="go">Go</button>';
    const w = window as BridgeWindow & { __quietreplay_rebind_bridge?: () => void };
    w.__quietreplay_bridge = false;
    w.__quietreplay_bridge_cfg = {
      eventName: 'qr-test',
      token: 'tok',
      tabId: 1,
      captureBodies: true,
      handshakeNonce: 'a'.repeat(32),
      channelId: 'channel01',
    };
  });

  afterEach(() => {
    (window as BridgeWindow).__quietreplay_stop_bridge?.();
  });

  it('treats document writes as navigation', async () => {
    await import('../../entrypoints/bridge');
    document.open();
    document.write('<p>rewritten</p>');
    document.close();
    await vi.waitFor(() => {
      expect(
        harness.messages.some(
          (msg) => (msg as { event?: { kind?: string } }).event?.kind === 'navigation',
        ),
      ).toBe(true);
    });
  });

  it('reports a nested iframe and ignores a native probe', async () => {
    await import('../../entrypoints/bridge');
    const probe = document.createElement('iframe');
    probe.setAttribute('aria-hidden', 'true');
    probe.src = 'about:blank';
    document.body.appendChild(probe);
    const wrap = document.createElement('div');
    wrap.innerHTML = '<iframe srcdoc="<p>child</p>"></iframe>';
    document.body.appendChild(wrap);
    await vi.waitFor(() => {
      expect(
        harness.messages.some((msg) => (msg as { type?: string }).type === 'qr:frames-changed'),
      ).toBe(true);
    });
  });

  it('ignores a verified note that is not JSON and a heartbeat', async () => {
    await import('../../entrypoints/bridge');
    const bad = 'not-json';
    const badMac = await signPagePayload('a'.repeat(32), bad);
    document.dispatchEvent(
      new CustomEvent(pageEventChannel('channel01'), { detail: { body: bad, mac: badMac } }),
    );
    const beat = JSON.stringify({ kind: 'heartbeat', t: 1, seq: 1 });
    const beatMac = await signPagePayload('a'.repeat(32), beat);
    document.dispatchEvent(
      new CustomEvent(pageEventChannel('channel01'), { detail: { body: beat, mac: beatMac } }),
    );
    await new Promise((r) => setTimeout(r, 30));
    expect(
      harness.messages.some(
        (msg) => (msg as { event?: { kind?: string } }).event?.kind === 'heartbeat',
      ),
    ).toBe(false);
  });

  it('marks a capture cut when the page world stays silent', async () => {
    vi.useFakeTimers();
    try {
      await import('../../entrypoints/bridge');
      await vi.advanceTimersByTimeAsync(4100);
      expect(
        harness.messages.some((msg) => (msg as { type?: string }).type === 'qr:page-cut'),
      ).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
