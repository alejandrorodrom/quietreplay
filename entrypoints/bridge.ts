/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

/**
 * Injected into ISOLATED world. Receives MAIN events on a MessagePort
 * and forwards validated notes to the service worker.
 */
import {
  captureKey,
  describeClickTarget,
  keydownFieldType,
} from '../lib/describe-target';
import { sanitizePageWorldEvent } from '../lib/page-event';
import { cssPath } from '../lib/selector';

export default defineUnlistedScript(() => {
  const w = window as Window & {
    __quietreplay_bridge?: boolean;
    __quietreplay_stop_bridge?: () => void;
    __quietreplay_bridge_cfg?: {
      eventName: string;
      token: string;
      tabId: number;
      captureBodies?: boolean;
      handshakeNonce?: string;
    };
  };
  w.__quietreplay_stop_bridge?.();
  if (w.__quietreplay_bridge) return;
  const cfg = w.__quietreplay_bridge_cfg;
  if (!cfg?.token) return;

  const abort = new AbortController();
  let mainPort: MessagePort | null = null;
  let linked = false;
  const handshakeTarget =
    location.origin && location.origin !== 'null' ? location.origin : '*';

  const send = (event: Record<string, unknown>) => {
    void chrome.runtime.sendMessage({
      type: 'qr:event',
      event: { ...event, token: cfg.token },
    });
  };

  let offered = false;
  let portOffered = false;
  const pingMain = () => {
    if (linked) return;
    window.postMessage(
      { source: 'quietreplay-iso-ready', nonce: cfg.handshakeNonce },
      handshakeTarget,
    );
  };

  const connectMain = () => {
    if (linked || offered) {
      pingMain();
      return;
    }
    offered = true;
    const channel = new MessageChannel();
    mainPort = channel.port1;
    channel.port1.onmessage = (msg) => {
      linked = true;
      window.clearInterval(retry);
      if (msg.data?.kind === 'hello') return;
      const clean = sanitizePageWorldEvent(msg.data);
      if (!clean) return;
      send({ ...clean, pageWorld: true });
    };
    // Handshake carries a nonce the page cannot read from the isolated heap.
    // A hostile page can still observe postMessage; later handshakes are ignored
    // and every MAIN event stays marked pageWorld.
    const offer = (ev: MessageEvent) => {
      if (linked) return;
      if (ev.source !== window) return;
      const data = ev.data as { source?: string; nonce?: string } | null;
      if (!data || data.source !== 'quietreplay-main') return;
      if (!cfg.handshakeNonce || data.nonce !== cfg.handshakeNonce) return;
      if (portOffered) return;
      portOffered = true;
      ev.stopImmediatePropagation();
      window.postMessage(
        {
          source: 'quietreplay-iso',
          captureBodies: cfg.captureBodies === true,
          nonce: cfg.handshakeNonce,
        },
        handshakeTarget,
        [channel.port2],
      );
    };
    window.addEventListener('message', offer, {
      capture: true,
      signal: abort.signal,
    });
    pingMain();
  };

  // MAIN is injected first. Retry only until it answers hello.
  const retry = window.setInterval(connectMain, 50);
  connectMain();
  window.setTimeout(() => window.clearInterval(retry), 500);

  document.addEventListener(
    'click',
    (ev) => {
      const t = ev.target as Element | null;
      if (!t) return;
      const input =
        t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement
          ? t
          : t.closest('input, textarea, select');
      const control =
        input instanceof HTMLInputElement ||
        input instanceof HTMLTextAreaElement ||
        input instanceof HTMLSelectElement
          ? input
          : null;
      send({
        kind: 'click',
        t: Date.now(),
        selector: cssPath(t),
        text: describeClickTarget(t),
        inputType: control?.type,
        x: ev.clientX,
        y: ev.clientY,
      });
    },
    { capture: true, signal: abort.signal },
  );

  document.addEventListener(
    'keydown',
    (ev) => {
      const t = ev.target as Element | null;
      const fieldType = keydownFieldType(t);
      const key = captureKey(ev.key, fieldType);
      if (!key) return;
      send({
        kind: 'keydown',
        t: Date.now(),
        selector: cssPath(t),
        text: describeClickTarget(t),
        inputType: fieldType,
        key,
      });
    },
    { capture: true, signal: abort.signal },
  );

  window.addEventListener(
    'load',
    () => {
      send({
        kind: 'navigation',
        t: Date.now(),
        url: location.href,
        title: document.title,
      });
    },
    { signal: abort.signal },
  );

  w.__quietreplay_stop_bridge = () => {
    abort.abort();
    window.clearInterval(retry);
    try {
      mainPort?.postMessage({ type: 'stop' });
      mainPort?.close();
    } catch {
      /* ignore */
    }
    mainPort = null;
    w.__quietreplay_bridge = false;
    delete w.__quietreplay_stop_bridge;
  };
  w.__quietreplay_bridge = true;
});
