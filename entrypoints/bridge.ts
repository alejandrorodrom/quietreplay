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

  const connectMain = () => {
    if (linked) return;
    try {
      mainPort?.close();
    } catch {
      /* ignore */
    }
    const channel = new MessageChannel();
    mainPort = channel.port1;
    channel.port1.onmessage = (msg) => {
      linked = true;
      window.clearInterval(retry);
      if (msg.data?.kind === 'hello') return;
      const clean = sanitizePageWorldEvent(msg.data);
      if (!clean) return;
      send(clean);
    };
    // Same-window handshake: pin the page origin so the port is not offered
    // with a wildcard target. Page scripts on this origin can still see the
    // message; isolated validation and the report mark cover that.
    window.postMessage(
      {
        source: 'quietreplay-iso',
        captureBodies: cfg.captureBodies === true,
      },
      handshakeTarget,
      [channel.port2],
    );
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
