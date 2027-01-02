/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

/**
 * Injected into ISOLATED world. Receives HMAC-signed MAIN notes
 * and forwards validated notes to the service worker.
 */
import { pageEventChannel, verifyPagePayload } from '../lib/page-mac';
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
  const handshakeKey = cfg.handshakeNonce ?? '';

  const send = (event: Record<string, unknown>) => {
    void chrome.runtime.sendMessage({
      type: 'qr:event',
      event: { ...event, token: cfg.token },
    });
  };

  if (handshakeKey) {
    document.addEventListener(
      pageEventChannel(handshakeKey),
      (ev) => {
        const detail = (ev as CustomEvent).detail as
          | { body?: string; mac?: string }
          | undefined;
        const body = typeof detail?.body === 'string' ? detail.body : '';
        const mac = typeof detail?.mac === 'string' ? detail.mac : '';
        void verifyPagePayload(handshakeKey, body, mac).then((ok) => {
          if (!ok) return;
          let parsed: unknown;
          try {
            parsed = JSON.parse(body) as unknown;
          } catch {
            return;
          }
          const clean = sanitizePageWorldEvent(parsed);
          if (!clean) return;
          send({ ...clean, pageWorld: true });
        });
      },
      { signal: abort.signal },
    );
  }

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
    w.__quietreplay_bridge = false;
    delete w.__quietreplay_stop_bridge;
  };
  w.__quietreplay_bridge = true;
});
