/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { afterEach, describe, expect, it } from 'vitest';
import { CircularBuffer } from '../../lib/buffer';
import {
  lookupNetworkBody,
  recordCapturedEvent,
} from '../../lib/capture-record';
import {
  mergeCheckpointEvents,
  notesForTab,
  restoreBufferFromCheckpoint,
} from '../../lib/checkpoint-notes';
import { EventGate } from '../../lib/event-gate';
import { newCoverageDraft } from '../../lib/coverage';
import { redactSessionForStore } from '../../lib/redact-checkpoint';
import {
  clearSessionsForTests,
  loadSession,
  saveSession,
} from '../../lib/session-store';
import { DEFAULT_SETTINGS, type CapturedEvent } from '../../lib/types';

afterEach(async () => {
  await clearSessionsForTests();
});

describe('checkpoint body keys', () => {
  it('keeps raw tokens out of IndexedDB keys and restores the body', () => {
    const event: CapturedEvent = {
      kind: 'network',
      t: 10,
      method: 'GET',
      url: 'https://api.test/me?api_key=SECRETKEY&access_token=TOK123&session_id=SID9',
      status: 200,
      durationMs: 4,
      resourceType: 'fetch',
      requestId: 'req-1',
    };
    const session = redactSessionForStore(
      {
        tabId: 1,
        token: 'tok',
        eventName: 'qr',
        coverage: newCoverageDraft(1, true),
        capNotice: null,
        lastCaptureAt: 0,
        events: [event],
        bodies: [
          [
            'id:req-1',
            { body: '{"ok":true}' },
          ],
          [
            `GET|${event.url}|10`,
            { body: '{"legacy":true}' },
          ],
        ],
        networkBodyChars: 10,
        interrupted: false,
        videoWanted: false,
        savedAt: Date.now(),
      },
      { ...DEFAULT_SETTINGS, obfuscationEnabled: true },
    );
    const dumped = JSON.stringify(session);
    expect(dumped).not.toContain('SECRETKEY');
    expect(dumped).not.toContain('TOK123');
    expect(dumped).not.toContain('SID9');
    expect(dumped).not.toContain('api_key=SECRETKEY');
    const restored = session.events[0];
    expect(restored?.kind).toBe('network');
    if (restored?.kind !== 'network') throw new Error('expected network');
    const body = lookupNetworkBody(session.bodies, restored);
    expect(body?.body).toBe('{"ok":true}');
  });

  it('matches a late body by request id after the URL is redacted', () => {
    const st = {
      status: 'armed',
      buffer: new CircularBuffer(),
      token: 'tok',
      networkBodies: new Map(),
      networkBodyChars: 0,
      coverage: newCoverageDraft(1_000, true),
      capNotice: null as 'events' | 'bodies' | null,
    };
    recordCapturedEvent(st, {
      kind: 'network',
      t: 10,
      method: 'GET',
      url: 'https://api.test/me?token=abc',
      requestId: 'req-late',
      status: 200,
      durationMs: 1,
      resourceType: 'fetch',
      token: 'tok',
      pageWorld: true,
    });
    recordCapturedEvent(st, {
      kind: 'network-body',
      t: 10,
      method: 'GET',
      url: 'https://api.test/me?token=abc',
      requestId: 'req-late',
      responseBody: '{"n":1}',
      token: 'tok',
      pageWorld: true,
    });
    expect(st.networkBodies.get('id:req-late')?.body).toBe('{"n":1}');
  });
});

describe('service worker restart restore', () => {
  it('keeps a click older than 1.5s after the in-memory session is gone', async () => {
    const started = Date.now() - 8_000;
    const payNow: CapturedEvent = {
      kind: 'click',
      t: started + 4_000,
      selector: 'button.pay',
      text: 'Pay now',
    };
    const checkpoint = {
      tabId: 11,
      token: 'tok',
      eventName: 'qr',
      coverage: newCoverageDraft(started, true),
      capNotice: null,
      lastCaptureAt: 0,
      events: [
        { kind: 'click' as const, t: started + 500, selector: 'a', text: 'Cart' },
        payNow,
      ],
      bodies: [],
      networkBodyChars: 0,
      interrupted: false,
      videoWanted: false,
      savedAt: Date.now() - 2_000,
    };
    await saveSession(checkpoint);
    const stored = await loadSession(11);
    expect(stored?.savedAt).toBeLessThan(Date.now() - 1_500);
    expect(stored?.events.some((e) => e.kind === 'click' && e.text === 'Pay now')).toBe(
      true,
    );
    const restored = restoreBufferFromCheckpoint(stored?.events ?? []);
    expect(
      restored.snapshot().some((e) => e.kind === 'click' && e.text === 'Pay now'),
    ).toBe(true);
  });

  it('restores a click that reached session notes after a stale IndexedDB checkpoint', () => {
    const checkpoint: CapturedEvent[] = [
      { kind: 'click', t: 1_000, selector: 'a', text: 'Cart' },
    ];
    const notes = notesForTab(
      {
        '11': {
          token: 'tok',
          savedAt: 5_000,
          events: [
            { kind: 'click', t: 1_000, selector: 'a', text: 'Cart' },
            { kind: 'click', t: 5_000, selector: 'button.pay', text: 'Pay now' },
            {
              kind: 'screenshot',
              t: 5_100,
              id: 's',
              mime: 'image/jpeg',
              dataUrl: 'data:image/jpeg;base64,xx',
            },
          ],
        },
      },
      11,
      'tok',
    );
    const merged = mergeCheckpointEvents(checkpoint, notes);
    expect(merged.some((e) => e.kind === 'click' && e.text === 'Pay now')).toBe(
      true,
    );
    expect(merged.some((e) => e.kind === 'screenshot')).toBe(false);
    expect(notesForTab({ '11': { token: 'other', savedAt: 1, events: notes } }, 11, 'tok')).toEqual(
      [],
    );
  });

  it('holds notes that arrive while the worker is restoring armed tabs', () => {
    const gate = new EventGate<string>();
    expect(gate.isReady).toBe(false);
    expect(gate.push('Pay now')).toEqual([]);
    expect(gate.push('later click')).toEqual([]);
    expect(gate.open()).toEqual(['Pay now', 'later click']);
    expect(gate.isReady).toBe(true);
    expect(gate.push('after restore')).toEqual(['after restore']);
  });

  it('merges restored notes of every durable kind without duplicating them', () => {
    const stored: CapturedEvent[] = [
      { kind: 'keydown', t: 1, selector: 'input', key: 'a' },
      { kind: 'navigation', t: 2, url: 'https://example.com', title: 'A' },
      {
        kind: 'network',
        t: 3,
        method: 'GET',
        url: 'https://example.com/api',
        status: 200,
        durationMs: 1,
        resourceType: 'fetch',
        requestId: 'r1',
      },
      { kind: 'console', t: 4, level: 'log', args: ['hi'] },
      { kind: 'error', t: 5, message: 'boom' },
      {
        kind: 'env',
        t: 6,
        userAgent: 'ua',
        viewport: [1, 1],
        dpr: 1,
        locale: 'en',
        timezone: 'UTC',
        url: 'https://example.com',
        title: 'A',
      },
      {
        kind: 'screenshot',
        t: 7,
        id: 's1',
        mime: 'image/jpeg',
        dataUrl: 'data:image/jpeg;base64,xx',
      },
    ];
    const merged = mergeCheckpointEvents(stored, stored);
    expect(merged).toHaveLength(stored.length);
  });
});

