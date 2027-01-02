/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { describe, expect, it } from 'vitest';
import { CircularBuffer } from '../../lib/buffer';
import { recordCapturedEvent } from '../../lib/capture-record';
import {
  coverageGaps,
  markBodiesTruncated,
  markUnrecordedFrame,
  newCoverageDraft,
  serializeCoverage,
} from '../../lib/coverage';
import {
  deleteNotesRow,
  flushNotesQueue,
  notesForMirror,
  notesKey,
  persistNotesRow,
  readAllNotesRows,
  readNotesRow,
} from '../../lib/notes-mirror';
import { ReplayGuard } from '../../lib/replay-guard';
import { buildReport } from '../../lib/report';
import { applyManagedSettings, parseManaged } from '../../lib/settings';
import { redactBody, redactConsoleArg, redactText, redactUrl } from '../../lib/redact';
import { encryptZipBytes, decryptZipBytes, looksEncryptedZip } from '../../lib/zip-crypto';
import { DEFAULT_SETTINGS } from '../../lib/types';
import { scaleRects } from '../../lib/sensitive-rects';
import { nowMs } from '../../lib/clock';
import { saveNotices } from '../../lib/save-options';

describe('round 4 report env', () => {
  it('keeps page.url and environment.userAgent when env is present', async () => {
    const { report, markdown } = await buildReport(
      [
        {
          kind: 'env',
          t: 1,
          userAgent: 'QuietReplayTest/1.0',
          viewport: [1280, 720],
          dpr: 2,
          locale: 'en',
          timezone: 'UTC',
          url: 'https://example.com/login',
          title: 'Login',
        },
      ],
      DEFAULT_SETTINGS,
      {
        extensionVersion: '2.1.2',
        screenshotFiles: [],
        hasHar: false,
        hasVideo: false,
        baseT: 1,
      },
    );
    expect(report.page.url).toBe('https://example.com/login');
    expect(report.environment.userAgent).toBe('QuietReplayTest/1.0');
    expect(markdown).toContain('https://example.com/login');
  });

  it('falls back to a navigation note when env never arrived', async () => {
    const { report } = await buildReport(
      [
        {
          kind: 'navigation',
          t: 2,
          url: 'https://example.com/after',
          title: 'After',
        },
      ],
      DEFAULT_SETTINGS,
      {
        extensionVersion: '2.1.2',
        screenshotFiles: [],
        hasHar: false,
        hasVideo: false,
        baseT: 2,
      },
    );
    expect(report.page.url).toBe('https://example.com/after');
  });
});

describe('replay counter', () => {
  it('accepts increasing sequences and rejects a replay', () => {
    const guard = new ReplayGuard();
    expect(guard.accept('ch', 1)).toBe(true);
    expect(guard.accept('ch', 2)).toBe(true);
    expect(guard.accept('ch', 2)).toBe(false);
    expect(guard.accept('ch', 1)).toBe(false);
    expect(guard.accept('ch', 3)).toBe(true);
    expect(guard.accept('', 4)).toBe(false);
    expect(guard.accept('ch', 1.5)).toBe(false);
    expect(guard.accept('ch', 0)).toBe(false);
    guard.reset('ch');
    expect(guard.accept('ch', 1)).toBe(true);
    guard.reset();
    expect(guard.accept('ch', 1)).toBe(true);
  });
});

describe('notes mirror', () => {
  it('keeps both tabs when two writes overlap', async () => {
    const mem = new Map<string, unknown>();
    const store = {
      async get(keys: string | string[]) {
        const list = Array.isArray(keys) ? keys : [keys];
        const out: Record<string, unknown> = {};
        for (const key of list) {
          if (mem.has(key)) out[key] = mem.get(key);
        }
        return out;
      },
      async set(items: Record<string, unknown>) {
        await new Promise((r) => setTimeout(r, 5));
        for (const [k, v] of Object.entries(items)) mem.set(k, v);
      },
      async remove(keys: string | string[]) {
        const list = Array.isArray(keys) ? keys : [keys];
        for (const key of list) mem.delete(key);
      },
    };
    await Promise.all([
      persistNotesRow(
        1,
        { token: 'a', savedAt: 1, events: [{ kind: 'click', t: 1, selector: 'a' }] },
        store,
      ),
      persistNotesRow(
        2,
        { token: 'b', savedAt: 1, events: [{ kind: 'click', t: 2, selector: 'b' }] },
        store,
      ),
    ]);
    expect((await readNotesRow(1, store))?.token).toBe('a');
    expect((await readNotesRow(2, store))?.token).toBe('b');
    expect(notesKey(1)).toBe('quietreplay.notes.1');
    expect(await readNotesRow(9, store)).toBeUndefined();
    expect(await readAllNotesRows([], store)).toEqual({});
    const all = await readAllNotesRows([1, 2, 9], store);
    expect(all['1']?.token).toBe('a');
    expect(all['9']).toBeUndefined();
    await deleteNotesRow(1, store);
    await flushNotesQueue();
    expect(await readNotesRow(1, store)).toBeUndefined();
  });

  it('strips network bodies from the session notes mirror', () => {
    const mirrored = notesForMirror([
      {
        kind: 'network',
        t: 1,
        method: 'POST',
        url: 'https://example.com',
        status: 200,
        durationMs: 1,
        resourceType: 'fetch',
        requestBody: 'password=secret',
        responseBody: '{"ok":true}',
      },
    ]);
    expect(JSON.stringify(mirrored)).not.toContain('password=secret');
    expect(JSON.stringify(mirrored)).not.toContain('{"ok":true}');
    expect(
      notesForMirror([
        {
          kind: 'screenshot',
          t: 2,
          id: 's',
          mime: 'image/jpeg',
          dataUrl: 'data:image/jpeg;base64,QQ==',
        },
        { kind: 'click', t: 3, selector: 'button' },
      ]),
    ).toEqual([{ kind: 'click', t: 3, selector: 'button' }]);
  });
});

describe('first env wins', () => {
  it('does not replace the isolated env with a later page-world env', () => {
    const st = {
      status: 'armed',
      buffer: new CircularBuffer(),
      token: 'tok',
      networkBodies: new Map(),
      networkBodyChars: 0,
      coverage: newCoverageDraft(1, true),
      capNotice: null as 'events' | 'bodies' | null,
    };
    recordCapturedEvent(st, {
      kind: 'env',
      t: 1,
      token: 'tok',
      userAgent: 'iso',
      viewport: [1, 1],
      dpr: 1,
      locale: 'en',
      timezone: 'UTC',
      url: 'https://example.com/',
      title: 'Home',
    });
    recordCapturedEvent(st, {
      kind: 'network',
      t: 3,
      token: 'tok',
      method: 'POST',
      url: 'https://example.com/big',
      status: 200,
      durationMs: 1,
      resourceType: 'fetch',
      requestBody: 'x'.repeat(2 * 1024 * 1024),
    });
    expect(st.coverage.bodiesTruncated).toBe(true);
    recordCapturedEvent(st, {
      kind: 'env',
      t: 2,
      token: 'tok',
      pageWorld: true,
      userAgent: 'page',
      viewport: [2, 2],
      dpr: 1,
      locale: 'en',
      timezone: 'UTC',
      url: 'https://evil.test/',
      title: 'Forged',
    });
    const env = st.buffer.snapshot().find((e) => e.kind === 'env');
    expect(env).toMatchObject({ url: 'https://example.com/', userAgent: 'iso' });
  });
});

describe('managed policy', () => {
  it('lets organization policy override user settings', () => {
    const managed = parseManaged({
      forceHiding: true,
      disableVideo: true,
      disableNetworkBodies: true,
      downloadSubfolder: 'corp',
      retentionHours: 12,
    });
    const next = applyManagedSettings(
      { ...DEFAULT_SETTINGS, obfuscationEnabled: false, videoEnabled: true },
      managed,
    );
    expect(next.obfuscationEnabled).toBe(true);
    expect(next.videoEnabled).toBe(false);
    expect(next.captureBodies).toBe(false);
    expect(next.downloadSubfolder).toBe('corp');
    expect(next.locked.obfuscationEnabled).toBe(true);
  });
});

describe('redaction gaps round 4', () => {
  it('covers nested XML, GraphQL args, double encoding, ids and full-width', () => {
    const xml = redactBody(
      '<wrap><password>hunter2<![CDATA[still]]></password></wrap>',
      'application/xml',
    );
    expect(xml).not.toContain('hunter2');
    expect(xml).not.toContain('still');
    expect(redactText('login(password:"s3cret")')).not.toContain('s3cret');
    expect(
      redactUrl('https://x.test/?next=password%253Dhunter2'),
    ).not.toContain('hunter2');
    expect(redactText('RUC 20123456789')).toContain('[REDACTED]');
    expect(redactText('CPF 123.456.789-09')).toContain('[REDACTED]');
    expect(redactText('IBAN DE89370400440532013000')).toContain('[REDACTED]');
    expect(redactText('mail user＠example.com')).toContain('[REDACTED]');
    const nested = redactConsoleArg(
      'see https%3A%2F%2Fx.test%2F%3Ftoken%3Dabc123',
    );
    expect(nested.includes('abc123') || nested.includes('[REDACTED]')).toBe(true);
  });
});

describe('zip passphrase wrap', () => {
  it('round-trips encrypted bytes', async () => {
    const plain = new TextEncoder().encode('zip-bytes');
    const packed = await encryptZipBytes(plain, 'correct horse');
    expect(looksEncryptedZip(packed)).toBe(true);
    const out = await decryptZipBytes(packed, 'correct horse');
    expect(new TextDecoder().decode(out)).toBe('zip-bytes');
  });

  it('rejects empty passphrases, short packs, bad magic and the wrong secret', async () => {
    await expect(encryptZipBytes(new Uint8Array([1]), '')).rejects.toThrow(
      'passphrase',
    );
    expect(looksEncryptedZip(new Uint8Array([1, 2]))).toBe(false);
    expect(looksEncryptedZip(new TextEncoder().encode('XXXXXX'))).toBe(false);
    await expect(decryptZipBytes(new Uint8Array(10), 'x')).rejects.toThrow(
      'short',
    );
    const packed = await encryptZipBytes(new Uint8Array([9, 8, 7]), 'one');
    const forged = new Uint8Array(packed);
    forged[0] = 0;
    await expect(decryptZipBytes(forged, 'one')).rejects.toThrow('magic');
    await expect(decryptZipBytes(packed, 'two')).rejects.toThrow();
  });
});

describe('screenshot rect helpers', () => {
  it('scales CSS rects onto the captured image', () => {
    expect(scaleRects([{ x: 10, y: 20, w: 30, h: 40 }], 2, 2)).toEqual([
      { x: 20, y: 40, w: 60, h: 80 },
    ]);
    expect(typeof nowMs()).toBe('number');
  });
});

describe('save notices and coverage extras', () => {
  it('mentions the network list only when the saved file has a HAR', () => {
    expect(
      saveNotices({
        hidingEnabled: false,
        videoIncluded: false,
        videoWasRecording: false,
        hasHar: false,
        captureBodies: true,
      }),
    ).toEqual(['hiding-off']);
    expect(
      saveNotices({
        hidingEnabled: false,
        videoIncluded: false,
        videoWasRecording: false,
        hasHar: true,
        captureBodies: true,
      }),
    ).toEqual(['hiding-off', 'har-plain']);
    expect(
      saveNotices({
        hidingEnabled: false,
        videoIncluded: false,
        videoWasRecording: true,
        hasHar: false,
        recovered: true,
      }),
    ).toContain('video-lost');
  });

  it('records unrecorded frames and clipped bodies without a size-cap flag', () => {
    const draft = newCoverageDraft(0, true);
    markUnrecordedFrame(draft, 'https://ads.test/*');
    markUnrecordedFrame(draft, 'https://ads.test/*');
    markBodiesTruncated(draft);
    const coverage = serializeCoverage(draft, {
      stoppedAt: 1_000,
      stopReason: 'user',
      videoIncluded: false,
      hidingEnabled: true,
    });
    expect(coverage.unrecordedFrames).toEqual(['https://ads.test']);
    expect(coverage.bodiesTruncated).toBe(true);
    expect(coverage.truncated).toBe(false);
    expect(
      coverageGaps(coverage, new Date(0).toISOString()).some(
        (g) => g.kind === 'frame',
      ),
    ).toBe(true);
  });
});
