/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import {
  CircularBuffer,
  MAX_NETWORK_BODY_CHARS,
  eventBodyChars,
  networkBodyChars,
  networkBodyKey,
} from './buffer';
import {
  markBodiesTruncated,
  markCapHit,
  markScreenshotsDropped,
  type CapKind,
  type CoverageDraft,
} from './coverage';
import { isExtensionNoise } from './filter-extension';
import { sanitizePageWorldEvent } from './page-event';
import type { StoredBody } from './session-store';
import type { CapturedEvent } from './types';

export type CaptureRecordState = {
  status: string;
  buffer: CircularBuffer;
  token: string;
  networkBodies: Map<string, StoredBody>;
  networkBodyChars: number;
  coverage: CoverageDraft;
  capNotice: CapKind | null;
};

export type RecordOutcome = {
  accepted: boolean;
  screenshot: boolean;
  cap: CapKind | null;
};

function dropBodyChars(st: CaptureRecordState, n: number): void {
  st.networkBodyChars -= n;
  if (st.networkBodyChars < 0) st.networkBodyChars = 0;
}

export function bodyLookupKeys(event: {
  method?: string;
  url?: string;
  t?: number;
  requestId?: string;
}): string[] {
  const keys: string[] = [];
  if (event.requestId) keys.push(networkBodyKey(undefined, undefined, undefined, event.requestId));
  keys.push(networkBodyKey(event.method, event.url, event.t));
  return keys;
}

export function lookupNetworkBody(
  bodies: Map<string, StoredBody> | [string, StoredBody][],
  event: {
    method?: string;
    url?: string;
    t?: number;
    requestId?: string;
  },
): StoredBody | undefined {
  const keys = bodyLookupKeys(event);
  if (Array.isArray(bodies)) {
    for (const key of keys) {
      const hit = bodies.find(([k]) => k === key)?.[1];
      if (hit) return hit;
    }
    return undefined;
  }
  for (const key of keys) {
    const hit = bodies.get(key);
    if (hit) return hit;
  }
  return undefined;
}

export function forgetNetworkBody(
  st: CaptureRecordState,
  event: {
    kind?: string;
    method?: string;
    url?: string;
    t?: number;
    requestId?: string;
    requestBody?: string;
    responseBody?: string;
  },
): void {
  if (event.kind !== 'network') return;
  const key = networkBodyKey(event.method, event.url, event.t, event.requestId);
  const saved =
    st.networkBodies.get(key) ?? lookupNetworkBody(st.networkBodies, event);
  if (saved) {
    dropBodyChars(st, networkBodyChars(saved.body));
    for (const k of bodyLookupKeys(event)) st.networkBodies.delete(k);
  }
  dropBodyChars(st, networkBodyChars(event.requestBody));
  dropBodyChars(st, networkBodyChars(event.responseBody));
}

export function trimBodiesToCap(st: CaptureRecordState): CapKind | null {
  if (st.networkBodyChars <= MAX_NETWORK_BODY_CHARS) return null;
  markCapHit(st.coverage, 'bodies');
  if (!st.capNotice) st.capNotice = 'bodies';

  for (const event of st.buffer.snapshot()) {
    if (st.networkBodyChars <= MAX_NETWORK_BODY_CHARS) break;
    if (event.kind !== 'network') continue;
    const key = networkBodyKey(
      event.method,
      event.url,
      event.t,
      event.requestId,
    );
    const saved = st.networkBodies.get(key) ?? lookupNetworkBody(st.networkBodies, event);
    if (saved) {
      dropBodyChars(st, networkBodyChars(saved.body));
      for (const k of bodyLookupKeys(event)) st.networkBodies.delete(k);
    }
    if (event.requestBody) {
      dropBodyChars(st, networkBodyChars(event.requestBody));
      delete event.requestBody;
      delete event.requestEncoding;
    }
    if (event.responseBody) {
      dropBodyChars(st, networkBodyChars(event.responseBody));
      delete event.responseBody;
      delete event.responseEncoding;
    }
  }

  for (const key of [...st.networkBodies.keys()]) {
    if (st.networkBodyChars <= MAX_NETWORK_BODY_CHARS) break;
    const saved = st.networkBodies.get(key);
    st.networkBodies.delete(key);
    dropBodyChars(st, networkBodyChars(saved?.body));
  }
  return 'bodies';
}

function notePush(
  st: CaptureRecordState,
  outcome: { result: 'ok' | 'trimmed'; dropped?: CapturedEvent },
): CapKind | null {
  if (outcome.dropped) forgetNetworkBody(st, outcome.dropped);
  if (outcome.result === 'trimmed') {
    if (outcome.dropped?.kind === 'screenshot') {
      markScreenshotsDropped(st.coverage);
      return null;
    }
    markCapHit(st.coverage, 'events');
    if (!st.capNotice) st.capNotice = 'events';
    return 'events';
  }
  return null;
}

function bufferHasNetwork(
  st: CaptureRecordState,
  method: string | undefined,
  url: string | undefined,
  t: number | undefined,
  requestId?: string,
): boolean {
  const keys = new Set(bodyLookupKeys({ method, url, t, requestId }));
  return st.buffer.snapshot().some((event) => {
    if (event.kind !== 'network') return false;
    return bodyLookupKeys(event).some((key) => keys.has(key));
  });
}

/**
 * Accept one event from the isolated bridge. Page-world payloads are
 * re-validated here so a forged shape cannot enter the ZIP.
 */
export function recordCapturedEvent(
  st: CaptureRecordState,
  raw: Record<string, unknown> & {
    kind?: string;
    token?: string;
    t?: number;
    method?: string;
    url?: string;
    responseBody?: unknown;
    responseEncoding?: unknown;
    size?: unknown;
    requestId?: unknown;
    pageWorld?: unknown;
  },
  extensionId?: string,
): RecordOutcome {
  const none: RecordOutcome = { accepted: false, screenshot: false, cap: null };
  if (st.status !== 'armed') return none;
  if (!raw.token || raw.token !== st.token) return none;

  const pageWorld = raw.pageWorld === true || isPageWorldHint(raw.kind);
  const ev = pageWorld ? sanitizePageWorldEvent(raw) : raw;
  if (!ev || typeof ev.kind !== 'string') return none;
  if (isExtensionNoise(ev, extensionId)) return none;

  if (ev.kind === 'network-body') {
    const method = typeof ev.method === 'string' ? ev.method : undefined;
    const url = typeof ev.url === 'string' ? ev.url : undefined;
    const t = typeof ev.t === 'number' ? ev.t : undefined;
    const requestId = typeof ev.requestId === 'string' ? ev.requestId : undefined;
    const key = networkBodyKey(method, url, t, requestId);
    // A slow body can arrive after later notes. Keep it if the request is
    // still in the buffer, or if the request note has not been stored yet.
    if (
      !bufferHasNetwork(st, method, url, t, requestId) &&
      st.buffer.size > 0 &&
      typeof t === 'number'
    ) {
      const oldest = st.buffer.snapshot()[0];
      if (oldest && t < oldest.t && st.coverage.truncated) {
        return none;
      }
    }
    if (typeof ev.responseBody === 'string') {
      const prev = st.networkBodies.get(key);
      if (prev) dropBodyChars(st, networkBodyChars(prev.body));
      st.networkBodies.set(key, {
        body: ev.responseBody,
        encoding: ev.responseEncoding === 'base64' ? 'base64' : undefined,
        size: typeof ev.size === 'number' ? ev.size : undefined,
      });
      st.networkBodyChars += networkBodyChars(ev.responseBody);
      const cap = trimBodiesToCap(st);
      return { accepted: true, screenshot: false, cap };
    }
    return none;
  }

  if (
    ev.kind !== 'console' &&
    ev.kind !== 'error' &&
    ev.kind !== 'click' &&
    ev.kind !== 'keydown' &&
    ev.kind !== 'navigation' &&
    ev.kind !== 'network' &&
    ev.kind !== 'screenshot' &&
    ev.kind !== 'env'
  ) {
    return none;
  }

  const { token: _t, seq: _seq, ...rest } = ev as Record<string, unknown>;
  void _t;
  void _seq;
  const captured = {
    ...(rest as CapturedEvent),
    ...(typeof raw.frameId === 'number' ? { frameId: raw.frameId } : {}),
  } as CapturedEvent;
  if (
    captured.kind === 'env' &&
    st.buffer.snapshot().some((row) => row.kind === 'env')
  ) {
    return { accepted: true, screenshot: false, cap: null };
  }
  if (captured.kind === 'network') {
    st.networkBodyChars += eventBodyChars(captured);
    if (
      captured.bodyTruncated ||
      (captured.requestBody?.length ?? 0) >= 2 * 1024 * 1024 ||
      (captured.responseBody?.length ?? 0) >= 2 * 1024 * 1024
    ) {
      markBodiesTruncated(st.coverage);
    }
  }
  const capFromEvents = notePush(st, st.buffer.push(captured));
  const capFromBodies = trimBodiesToCap(st);
  return {
    accepted: true,
    screenshot: rest.kind === 'click' || rest.kind === 'navigation',
    cap: capFromEvents ?? capFromBodies,
  };
}

function isPageWorldHint(kind: string | undefined): boolean {
  return (
    kind === 'console' ||
    kind === 'error' ||
    kind === 'network' ||
    kind === 'network-body' ||
    kind === 'env'
  );
}
