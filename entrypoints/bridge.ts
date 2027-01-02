/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

/**
 * Injected into ISOLATED world. Receives HMAC-signed MAIN notes
 * and forwards validated notes to the service worker.
 */
import { nowMs } from '../lib/clock';
import { pageEventChannel, verifyPagePayload } from '../lib/page-mac';
import {
  captureKey,
  describeClickTarget,
  eventElement,
  keydownFieldTypeFromEvent,
} from '../lib/describe-target';
import { sanitizePageWorldEvent } from '../lib/page-event';
import { ReplayGuard } from '../lib/replay-guard';
import { cssPath } from '../lib/selector';
import { collectSensitiveRects } from '../lib/sensitive-rects';

export default defineUnlistedScript(() => {
  const w = window as Window & {
    __quietreplay_bridge?: boolean;
    __quietreplay_stop_bridge?: () => void;
    __quietreplay_collect_rects?: (extra?: string[]) => ReturnType<typeof collectSensitiveRects>;
    __quietreplay_bridge_cfg?: {
      eventName: string;
      token: string;
      tabId: number;
      captureBodies?: boolean;
      handshakeNonce?: string;
      channelId?: string;
    };
  };
  w.__quietreplay_stop_bridge?.();
  if (w.__quietreplay_bridge) return;
  const cfg = w.__quietreplay_bridge_cfg;
  if (!cfg?.token) return;

  const abort = new AbortController();
  const handshakeKey = cfg.handshakeNonce ?? '';
  const channelId = cfg.channelId ?? '';
  const replay = new ReplayGuard();
  let lastPageNoteAt = 0;
  let pageWatch: ReturnType<typeof setTimeout> | null = null;

  const send = (event: Record<string, unknown>) => {
    void chrome.runtime.sendMessage({
      type: 'qr:event',
      event: { ...event, token: cfg.token },
    });
  };

  const emitEnv = () => {
    if (window !== window.top) return;
    send({
      kind: 'env',
      t: nowMs(),
      userAgent: navigator.userAgent,
      viewport: [window.innerWidth, window.innerHeight],
      dpr: window.devicePixelRatio || 1,
      locale: navigator.language,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      url: location.href,
      title: document.title,
    });
  };

  if (handshakeKey && channelId) {
    document.addEventListener(
      pageEventChannel(channelId),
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
          const seq = typeof clean.seq === 'number' ? clean.seq : 0;
          if (!replay.accept(channelId, seq)) return;
          const { seq: _seq, ...rest } = clean;
          void _seq;
          lastPageNoteAt = nowMs();
          send({ ...rest, pageWorld: true });
        });
      },
      { signal: abort.signal },
    );
    pageWatch = setTimeout(() => {
      if (!lastPageNoteAt) {
        void chrome.runtime.sendMessage({ type: 'qr:page-cut' });
      }
    }, 4000);
  }

  document.addEventListener(
    'click',
    (ev) => {
      const t = eventElement(ev);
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
        t: nowMs(),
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
      const t = eventElement(ev);
      const fieldType = keydownFieldTypeFromEvent(ev);
      const key = captureKey(ev.key, fieldType === 'password' ? 'password' : fieldType);
      if (!key) return;
      send({
        kind: 'keydown',
        t: nowMs(),
        selector: cssPath(t),
        text: describeClickTarget(t),
        inputType: fieldType,
        key,
      });
    },
    { capture: true, signal: abort.signal },
  );

  const emitNav = () => {
    send({
      kind: 'navigation',
      t: nowMs(),
      url: location.href,
      title: document.title,
    });
  };

  window.addEventListener('load', emitNav, { signal: abort.signal });
  window.addEventListener('hashchange', emitNav, { signal: abort.signal });

  const origOpen = document.open.bind(document);
  const origWrite = document.write.bind(document);
  document.open = ((...args: Parameters<Document['open']>) => {
    send({ kind: 'navigation', t: nowMs(), url: location.href, title: document.title });
    return origOpen(...args);
  }) as Document['open'];
  document.write = ((...args: Parameters<Document['write']>) => {
    send({ kind: 'navigation', t: nowMs(), url: location.href, title: document.title });
    return origWrite(...args);
  }) as Document['write'];

  let frameTimer: ReturnType<typeof setTimeout> | null = null;
  const frames = new MutationObserver(() => {
    if (frameTimer) return;
    frameTimer = setTimeout(() => {
      frameTimer = null;
      void chrome.runtime.sendMessage({ type: 'qr:frames-changed' });
    }, 400);
  });
  frames.observe(document.documentElement, { childList: true, subtree: true });

  w.__quietreplay_collect_rects = (extra = []) => collectSensitiveRects(extra);
  w.__quietreplay_stop_bridge = () => {
    abort.abort();
    frames.disconnect();
    if (pageWatch) clearTimeout(pageWatch);
    if (frameTimer) clearTimeout(frameTimer);
    document.open = origOpen as Document['open'];
    document.write = origWrite as Document['write'];
    w.__quietreplay_bridge = false;
    delete w.__quietreplay_stop_bridge;
    delete w.__quietreplay_collect_rects;
  };
  w.__quietreplay_bridge = true;
  emitEnv();
});
