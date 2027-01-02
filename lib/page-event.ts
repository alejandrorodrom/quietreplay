/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

/** Events the isolated bridge itself records from the DOM. */
export const ISOLATED_EVENT_KINDS = ['click', 'keydown', 'navigation'] as const;

/** Events that come from the page MAIN world and can be forged by the page. */
export const PAGE_WORLD_EVENT_KINDS = [
  'console',
  'error',
  'network',
  'network-body',
  'env',
  'navigation',
  'heartbeat',
  'capture-cut',
] as const;

const PAGE_WORLD_SET = new Set<string>(PAGE_WORLD_EVENT_KINDS);
const MAX_STRING = 2 * 1024 * 1024;
const MAX_ARGS = 50;
const MAX_ARG_CHARS = 8_192;
const MAX_STACK = 16_384;
const MAX_HEADERS = 80;
const MAX_HEADER_VALUE = 8_192;

export function isPageWorldKind(kind: string | undefined): boolean {
  return Boolean(kind && PAGE_WORLD_SET.has(kind));
}

function asString(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  return value.length > max ? value.slice(0, max) : value;
}

function asNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function asHeaders(value: unknown): Record<string, string> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const out: Record<string, string> = {};
  let n = 0;
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    if (n >= MAX_HEADERS) break;
    if (typeof raw !== 'string') continue;
    out[key.slice(0, 256)] =
      raw.length > MAX_HEADER_VALUE ? raw.slice(0, MAX_HEADER_VALUE) : raw;
    n++;
  }
  return out;
}

function clipArgs(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, MAX_ARGS).map((item) => {
    const text = typeof item === 'string' ? item : String(item);
    return text.length > MAX_ARG_CHARS ? text.slice(0, MAX_ARG_CHARS) : text;
  });
}

/**
 * Keep only well-shaped MAIN-world events. Click, keydown and screenshots
 * from the page channel are dropped: those are recorded in the isolated world.
 */
export function sanitizePageWorldEvent(
  raw: unknown,
): (Record<string, unknown> & { kind: string; t: number }) | null {
  if (!raw || typeof raw !== 'object') return null;
  const ev = raw as Record<string, unknown>;
  const kind = typeof ev.kind === 'string' ? ev.kind : '';
  if (!PAGE_WORLD_SET.has(kind)) return null;
  const t = asNumber(ev.t);
  if (t == null) return null;

  if (kind === 'console') {
    return {
      kind,
      t,
      level: asString(ev.level, 32) ?? 'log',
      args: clipArgs(ev.args),
      source: asString(ev.source, 512),
      stack: asString(ev.stack, MAX_STACK),
      pageWorld: true,
      seq: asNumber(ev.seq),
    };
  }
  if (kind === 'error') {
    const message = asString(ev.message, MAX_STACK);
    if (!message) return null;
    return {
      kind,
      t,
      message,
      stack: asString(ev.stack, MAX_STACK),
      source: asString(ev.source, 512),
      pageWorld: true,
      seq: asNumber(ev.seq),
    };
  }
  if (kind === 'navigation') {
    const url = asString(ev.url, MAX_STRING);
    if (!url) return null;
    return {
      kind,
      t,
      url,
      title: asString(ev.title, 1024) ?? '',
      pageWorld: true,
      seq: asNumber(ev.seq),
    };
  }
  if (kind === 'heartbeat' || kind === 'capture-cut') {
    return {
      kind,
      t,
      pageWorld: true,
      seq: asNumber(ev.seq),
    };
  }
  if (kind === 'env') {
    const url = asString(ev.url, MAX_STRING);
    if (!url) return null;
    const viewport = Array.isArray(ev.viewport) ? ev.viewport : [0, 0];
    return {
      kind,
      t,
      userAgent: asString(ev.userAgent, 1024) ?? '',
      viewport: [
        asNumber(viewport[0]) ?? 0,
        asNumber(viewport[1]) ?? 0,
      ] as [number, number],
      dpr: asNumber(ev.dpr) ?? 1,
      locale: asString(ev.locale, 64) ?? '',
      timezone: asString(ev.timezone, 64) ?? '',
      url,
      title: asString(ev.title, 1024) ?? '',
      pageWorld: true,
      seq: asNumber(ev.seq),
    };
  }
  if (kind === 'network' || kind === 'network-body') {
    const method = asString(ev.method, 32);
    const url = asString(ev.url, MAX_STRING);
    if (!method || !url) return null;
    const requestId = asString(ev.requestId, 80);
    if (kind === 'network-body') {
      const responseBody = asString(ev.responseBody, MAX_STRING);
      if (!responseBody) return null;
      return {
        kind,
        t,
        method,
        url,
        requestId,
        responseBody,
        responseEncoding: ev.responseEncoding === 'base64' ? 'base64' : undefined,
        size: asNumber(ev.size),
        pageWorld: true,
        seq: asNumber(ev.seq),
      };
    }
    const resourceType = ev.resourceType === 'xhr' ? 'xhr' : 'fetch';
    return {
      kind,
      t,
      method,
      url,
      status: asNumber(ev.status) ?? 0,
      statusText: asString(ev.statusText, 128) ?? '',
      durationMs: asNumber(ev.durationMs) ?? 0,
      requestHeaders: asHeaders(ev.requestHeaders),
      responseHeaders: asHeaders(ev.responseHeaders),
      requestBody: asString(ev.requestBody, MAX_STRING),
      requestEncoding: ev.requestEncoding === 'base64' ? 'base64' : undefined,
      responseBody: asString(ev.responseBody, MAX_STRING),
      responseEncoding: ev.responseEncoding === 'base64' ? 'base64' : undefined,
      size: asNumber(ev.size),
      resourceType,
      requestId,
      pageWorld: true,
      seq: asNumber(ev.seq),
      bodyTruncated:
        (typeof ev.requestBody === 'string' && ev.requestBody.length >= MAX_STRING) ||
        (typeof ev.responseBody === 'string' && ev.responseBody.length >= MAX_STRING) ||
        undefined,
    };
  }
  return null;
}

export function clipConsoleArg(text: string, max = MAX_ARG_CHARS): string {
  return text.length > max ? text.slice(0, max) : text;
}
