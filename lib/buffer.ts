/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import type { CapturedEvent } from './types';

/** Soft caps so a busy page cannot retain unbounded capture state. */
export const MAX_CAPTURE_EVENTS = 8_000;
/** Screenshots kept in memory. Oldest shots are dropped after this. */
export const MAX_SCREENSHOTS = 1_200;
/** Aggregate retained network-body characters (request+response text). */
export const MAX_NETWORK_BODY_CHARS = 25 * 1024 * 1024;

export type PushResult = 'ok' | 'trimmed';

export type PushOutcome = {
  result: PushResult;
  dropped?: CapturedEvent;
};

/**
 * Holds events from Record to Stop, up to {@link MAX_CAPTURE_EVENTS}.
 * When the cap is reached the oldest event is dropped so the end of the
 * session (where a failure usually sits) is kept.
 */
export class CircularBuffer {
  private events: CapturedEvent[] = [];

  get size(): number {
    return this.events.length;
  }

  push(event: CapturedEvent): PushOutcome {
    if (event.kind === 'screenshot') {
      const shots = this.events.filter((row) => row.kind === 'screenshot').length;
      if (shots >= MAX_SCREENSHOTS) {
        const dropAt = this.events.findIndex((row) => row.kind === 'screenshot');
        const dropped =
          dropAt >= 0 ? this.events.splice(dropAt, 1)[0] : undefined;
        this.events.push(event);
        return { result: 'trimmed', dropped };
      }
      this.events.push(event);
      return { result: 'ok' };
    }
    const notes = this.events.filter((row) => row.kind !== 'screenshot').length;
    if (notes >= MAX_CAPTURE_EVENTS) {
      const dropAt = this.events.findIndex(
        (row) => row.kind !== 'env' && row.kind !== 'screenshot',
      );
      const dropped =
        dropAt >= 0 ? this.events.splice(dropAt, 1)[0] : this.events.shift();
      this.events.push(event);
      return { result: 'trimmed', dropped };
    }
    this.events.push(event);
    return { result: 'ok' };
  }

  snapshot(): CapturedEvent[] {
    return [...this.events];
  }

  clear(): void {
    this.events = [];
  }
}

export function networkBodyChars(body: string | undefined): number {
  return typeof body === 'string' ? body.length : 0;
}

export function eventBodyChars(event: CapturedEvent): number {
  if (event.kind !== 'network') return 0;
  return (
    networkBodyChars(event.requestBody) + networkBodyChars(event.responseBody)
  );
}

export function networkBodyKey(
  method: string | undefined,
  url: string | undefined,
  t: number | undefined,
  requestId?: string,
): string {
  if (requestId) return `id:${requestId}`;
  return `${method}|${url}|${t}`;
}

/** Split a legacy `method|url|t` body key. Request-id keys have no URL. */
export function parseLegacyBodyKey(
  key: string,
): { method: string; url: string; t: string } | null {
  if (key.startsWith('id:')) return null;
  const first = key.indexOf('|');
  const last = key.lastIndexOf('|');
  if (first < 0 || last <= first) return null;
  return {
    method: key.slice(0, first),
    url: key.slice(first + 1, last),
    t: key.slice(last + 1),
  };
}

export function redactBodyStoreKey(
  key: string,
  redactUrl: (url: string) => string,
): string {
  const parsed = parseLegacyBodyKey(key);
  if (!parsed) return key;
  return `${parsed.method}|${redactUrl(parsed.url)}|${parsed.t}`;
}
