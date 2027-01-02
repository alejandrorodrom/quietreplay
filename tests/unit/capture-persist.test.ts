/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
  CircularBuffer,
  MAX_CAPTURE_EVENTS,
  MAX_NETWORK_BODY_CHARS,
} from '../../lib/buffer';
import {
  forgetNetworkBody,
  recordCapturedEvent,
  trimBodiesToCap,
} from '../../lib/capture-record';
import {
  coverageBaseMs,
  coverageGaps,
  markInterrupted,
  markVideoLost,
  newCoverageDraft,
  serializeCoverage,
} from '../../lib/coverage';
import {
  clipConsoleArg,
  isPageWorldKind,
  sanitizePageWorldEvent,
} from '../../lib/page-event';
import { resolveIncludeVideo, saveNotices } from '../../lib/save-options';
import {
  clearSessionsForTests,
  deleteSession,
  loadAllSessions,
  loadSession,
  saveSession,
  type PersistedSession,
} from '../../lib/session-store';

function armedState() {
  return {
    status: 'armed',
    buffer: new CircularBuffer(),
    token: 'tok',
    networkBodies: new Map(),
    networkBodyChars: 0,
    coverage: newCoverageDraft(1_000, true),
    capNotice: null as 'events' | 'bodies' | null,
  };
}

function sampleSession(tabId: number): PersistedSession {
  return {
    tabId,
    token: 'tok',
    eventName: 'qr-test',
    originPattern: 'https://example.com/*',
    coverage: newCoverageDraft(1, true),
    capNotice: null,
    lastCaptureAt: 0,
    events: [{ kind: 'click', t: 1, selector: 'a', text: 'Go' }],
    bodies: [],
    networkBodyChars: 0,
    interrupted: false,
    videoWanted: true,
    savedAt: Date.now(),
  };
}

afterEach(async () => {
  await clearSessionsForTests();
});

describe('session store', () => {
  it('saves, loads and deletes a session in memory when IndexedDB is absent', async () => {
    await saveSession(sampleSession(7));
    expect((await loadSession(7))?.token).toBe('tok');
    expect(await loadAllSessions()).toHaveLength(1);
    expect(await loadSession(99)).toBeUndefined();
    await deleteSession(7);
    expect(await loadSession(7)).toBeUndefined();
    expect(await loadAllSessions()).toEqual([]);
  });
});

describe('page world sanitizer', () => {
  it('keeps well-shaped MAIN notes and clips oversized fields', () => {
    expect(isPageWorldKind('console')).toBe(true);
    expect(isPageWorldKind('click')).toBe(false);
    expect(sanitizePageWorldEvent(null)).toBeNull();
    expect(sanitizePageWorldEvent({ kind: 'console' })).toBeNull();
    const consoleEv = sanitizePageWorldEvent({
      kind: 'console',
      t: 1,
      args: [1, 'x'.repeat(9_000)],
      source: 'app.js:1',
    });
    expect(consoleEv?.args).toEqual(['1', 'x'.repeat(8_192)]);

    expect(
      sanitizePageWorldEvent({ kind: 'error', t: 1 }),
    ).toBeNull();
    expect(
      sanitizePageWorldEvent({
        kind: 'error',
        t: 2,
        message: 'boom',
        stack: 's',
      })?.kind,
    ).toBe('error');

    expect(sanitizePageWorldEvent({ kind: 'navigation', t: 1 })).toBeNull();
    expect(
      sanitizePageWorldEvent({
        kind: 'navigation',
        t: 3,
        url: 'https://example.com',
        title: 'T',
      })?.title,
    ).toBe('T');

    expect(sanitizePageWorldEvent({ kind: 'env', t: 1 })).toBeNull();
    const env = sanitizePageWorldEvent({
      kind: 'env',
      t: 4,
      url: 'https://example.com',
      viewport: ['x', 2],
    });
    expect(env?.viewport).toEqual([0, 2]);

    expect(
      sanitizePageWorldEvent({
        kind: 'network',
        t: 5,
        method: 'POST',
        url: 'https://example.com',
        resourceType: 'xhr',
        requestHeaders: { Accept: 'text/plain', skip: 1 },
      })?.resourceType,
    ).toBe('xhr');

    expect(
      sanitizePageWorldEvent({
        kind: 'network-body',
        t: 6,
        method: 'GET',
        url: 'https://example.com',
      }),
    ).toBeNull();
    expect(
      sanitizePageWorldEvent({
        kind: 'network-body',
        t: 6,
        method: 'GET',
        url: 'https://example.com',
        responseBody: '{}',
        responseEncoding: 'base64',
        size: 2,
      })?.responseEncoding,
    ).toBe('base64');

    expect(clipConsoleArg('abcd', 2)).toBe('ab');
    expect(clipConsoleArg('ab')).toBe('ab');
  });
});

describe('capture record extras', () => {
  it('rejects idle tabs, unknown kinds, noise and empty bodies', () => {
    const idle = armedState();
    idle.status = 'idle';
    expect(
      recordCapturedEvent(idle, { kind: 'click', t: 1, token: 'tok' }).accepted,
    ).toBe(false);

    const st = armedState();
    expect(
      recordCapturedEvent(st, {
        kind: 'weird',
        t: 1,
        token: 'tok',
      }).accepted,
    ).toBe(false);
    expect(
      recordCapturedEvent(st, {
        kind: 'console',
        t: 1,
        token: 'tok',
        args: ['chrome-extension://abc/x'],
        pageWorld: true,
      }).accepted,
    ).toBe(false);
    expect(
      recordCapturedEvent(st, {
        kind: 'network-body',
        t: 1,
        method: 'GET',
        url: 'https://example.com',
        token: 'tok',
        pageWorld: true,
      }).accepted,
    ).toBe(false);
    expect(
      recordCapturedEvent(st, {
        kind: 'network',
        t: 1,
        method: 'GET',
        url: 'https://example.com',
        status: 200,
        durationMs: 1,
        resourceType: 'fetch',
        requestBody: 'abc',
        token: 'tok',
      }).accepted,
    ).toBe(true);
    expect(st.networkBodyChars).toBe(3);
  });

  it('drops a late body after a start trim removed the request', () => {
    const st = armedState();
    recordCapturedEvent(st, {
      kind: 'click',
      t: 50,
      selector: 'a',
      token: 'tok',
    });
    st.coverage.truncated = true;
    expect(
      recordCapturedEvent(st, {
        kind: 'network-body',
        t: 10,
        method: 'GET',
        url: 'https://gone.test',
        responseBody: '{}',
        token: 'tok',
        pageWorld: true,
      }).accepted,
    ).toBe(false);
  });

  it('replaces a stored body and trims when the body cap is hit', () => {
    const st = armedState();
    recordCapturedEvent(st, {
      kind: 'network',
      t: 1,
      method: 'GET',
      url: 'https://example.com',
      status: 200,
      durationMs: 1,
      resourceType: 'fetch',
      token: 'tok',
      pageWorld: true,
    });
    recordCapturedEvent(st, {
      kind: 'network-body',
      t: 1,
      method: 'GET',
      url: 'https://example.com',
      responseBody: 'one',
      token: 'tok',
      pageWorld: true,
    });
    recordCapturedEvent(st, {
      kind: 'network-body',
      t: 1,
      method: 'GET',
      url: 'https://example.com',
      responseBody: 'two-two',
      responseEncoding: 'base64',
      size: 7,
      token: 'tok',
      pageWorld: true,
    });
    expect(st.networkBodies.get('GET|https://example.com|1')?.encoding).toBe(
      'base64',
    );
    st.networkBodyChars = MAX_NETWORK_BODY_CHARS + 4;
    expect(trimBodiesToCap(st)).toBe('bodies');
    expect(st.coverage.dropped).toBe('bodies');
    expect(st.networkBodies.size).toBe(0);
  });

  it('forgets bodies when the event cap drops the oldest note', () => {
    const st = armedState();
    recordCapturedEvent(st, {
      kind: 'network',
      t: 1,
      method: 'GET',
      url: 'https://old.test',
      status: 200,
      durationMs: 1,
      resourceType: 'fetch',
      requestBody: 'abcd',
      token: 'tok',
    });
    for (let i = 0; i < MAX_CAPTURE_EVENTS; i++) {
      recordCapturedEvent(st, {
        kind: 'click',
        t: 10 + i,
        selector: 'a',
        token: 'tok',
      });
    }
    expect(st.coverage.dropped).toBe('start');
    expect(st.buffer.size).toBe(MAX_CAPTURE_EVENTS);
    forgetNetworkBody(st, { kind: 'click' });
  });

  it('accepts a body that arrives before its request note', () => {
    const st = armedState();
    expect(
      recordCapturedEvent(st, {
        kind: 'network-body',
        t: 1,
        method: 'GET',
        url: 'https://early.test',
        responseBody: '{}',
        token: 'tok',
        pageWorld: true,
      }).accepted,
    ).toBe(true);
  });
});

describe('save options extras', () => {
  it('never includes video when recording video is off', () => {
    expect(
      resolveIncludeVideo(true, {
        obfuscationEnabled: false,
        videoEnabled: false,
      }),
    ).toBe(false);
  });

  it('warns when hiding keeps or omits a recorded video', () => {
    expect(
      saveNotices({
        hidingEnabled: true,
        videoIncluded: true,
        videoWasRecording: true,
        hasHar: false,
      }),
    ).toEqual(['video-plain']);
    expect(
      saveNotices({
        hidingEnabled: true,
        videoIncluded: false,
        videoWasRecording: true,
        hasHar: false,
      }),
    ).toEqual(['video-omitted']);
  });
});

describe('coverage extras', () => {
  it('lists interrupted and video-lost gaps and falls back on a bad start', () => {
    const draft = newCoverageDraft(0, true);
    markInterrupted(draft, 800);
    markVideoLost(draft);
    const coverage = serializeCoverage(draft, {
      stoppedAt: 2_000,
      stopReason: 'user',
      videoIncluded: false,
      hidingEnabled: false,
    });
    const gaps = coverageGaps(coverage, coverage.startedAt);
    const interrupted = gaps.find((g) => g.kind === 'interrupted');
    expect(interrupted?.durationMs).toBeNull();
    expect(interrupted?.t).toBe(800);
    expect(coverage.stopReason).toBe('user');
    expect(coverage.interruptedAt).toBe(new Date(800).toISOString());
    expect(gaps.some((g) => g.kind === 'video-lost')).toBe(true);
    expect(coverageBaseMs({ startedAt: 'nope' }, 9)).toBe(9);
    expect(coverageBaseMs(undefined, 3)).toBe(3);
  });
});
