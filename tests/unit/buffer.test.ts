/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { describe, expect, it } from 'vitest';
import {
  CircularBuffer,
  MAX_CAPTURE_EVENTS,
  eventBodyChars,
  networkBodyChars,
} from '../../lib/buffer';

describe('CircularBuffer', () => {
  it('keeps the full session, not only recent events', () => {
    const buf = new CircularBuffer();
    const now = Date.now();
    buf.push({
      kind: 'console',
      t: now - 5000,
      level: 'log',
      args: ['old'],
    });
    buf.push({
      kind: 'console',
      t: now,
      level: 'log',
      args: ['new'],
    });
    const snap = buf.snapshot();
    expect(snap).toHaveLength(2);
    expect(snap[0]).toMatchObject({ args: ['old'] });
    expect(snap[1]).toMatchObject({ args: ['new'] });
  });

  it('keeps every screenshot within the event cap', () => {
    const buf = new CircularBuffer();
    const now = Date.now();
    for (let i = 0; i < 25; i++) {
      expect(
        buf.push({
          kind: 'screenshot',
          t: now + i,
          id: `s${i}`,
          mime: 'image/jpeg',
          dataUrl: 'data:image/jpeg;base64,QQ==',
        }).result,
      ).toBe('ok');
    }
    const shots = buf.snapshot().filter((e) => e.kind === 'screenshot');
    expect(shots).toHaveLength(25);
  });

  it('drops the oldest event when the cap is reached', () => {
    const buf = new CircularBuffer();
    const now = Date.now();
    for (let i = 0; i < MAX_CAPTURE_EVENTS; i++) {
      expect(
        buf.push({
          kind: 'console',
          t: now + i,
          level: 'log',
          args: [String(i)],
        }).result,
      ).toBe('ok');
    }
    const overflow = buf.push({
      kind: 'console',
      t: now + MAX_CAPTURE_EVENTS,
      level: 'log',
      args: ['overflow'],
    });
    expect(overflow.result).toBe('trimmed');
    expect(overflow.dropped).toMatchObject({ args: ['0'] });
    expect(buf.size).toBe(MAX_CAPTURE_EVENTS);
    const snap = buf.snapshot();
    expect(snap[0]).toMatchObject({ args: ['1'] });
    expect(snap[snap.length - 1]).toMatchObject({ args: ['overflow'] });
  });

  it('keeps the env note when the cap drops the oldest event', () => {
    const buf = new CircularBuffer();
    buf.push({
      kind: 'env',
      t: 1,
      userAgent: 'ua',
      viewport: [800, 600],
      dpr: 1,
      locale: 'en',
      timezone: 'UTC',
      url: 'https://example.com/app',
      title: 'App',
    });
    for (let i = 0; i < MAX_CAPTURE_EVENTS - 1; i++) {
      buf.push({
        kind: 'console',
        t: 10 + i,
        level: 'log',
        args: [String(i)],
      });
    }
    const overflow = buf.push({
      kind: 'console',
      t: 99_999,
      level: 'log',
      args: ['overflow'],
    });
    expect(overflow.result).toBe('trimmed');
    expect(buf.snapshot()[0]).toMatchObject({ kind: 'env', url: 'https://example.com/app' });
  });

  it('clears retained events', () => {
    const buf = new CircularBuffer();
    buf.push({ kind: 'console', t: 1, level: 'log', args: ['x'] });
    buf.clear();
    expect(buf.size).toBe(0);
    expect(buf.snapshot()).toEqual([]);
  });

  it('counts network body characters', () => {
    expect(networkBodyChars(undefined)).toBe(0);
    expect(networkBodyChars('abcd')).toBe(4);
    expect(
      eventBodyChars({
        kind: 'network',
        t: 1,
        method: 'POST',
        url: 'https://example.com',
        status: 200,
        durationMs: 1,
        requestBody: 'abc',
        responseBody: 'de',
        resourceType: 'fetch',
      }),
    ).toBe(5);
  });
});
