/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { describe, expect, it } from 'vitest';
import { CircularBuffer } from '../../lib/buffer';
import { recordCapturedEvent } from '../../lib/capture-record';
import { newCoverageDraft } from '../../lib/coverage';
import { sanitizePageWorldEvent } from '../../lib/page-event';
import { redactBody, redactHeaders, redactText, redactUrl } from '../../lib/redact';
import { buildReport } from '../../lib/report';
import { resolveIncludeVideo, saveNotices } from '../../lib/save-options';
import { DEFAULT_SETTINGS } from '../../lib/types';
import { buildZipBlob } from '../../lib/zip';

function armedState() {
  return {
    status: 'armed',
    buffer: new CircularBuffer(),
    token: 'tok',
    networkBodies: new Map(),
    networkBodyChars: 0,
    coverage: newCoverageDraft(1_000, true),
    capNotice: null,
  };
}

describe('save options', () => {
  it('leaves video out of shortcut saves when hiding is on', () => {
    expect(
      resolveIncludeVideo(undefined, {
        obfuscationEnabled: true,
        videoEnabled: true,
      }),
    ).toBe(false);
    expect(
      resolveIncludeVideo(undefined, {
        obfuscationEnabled: false,
        videoEnabled: true,
      }),
    ).toBe(true);
    expect(
      resolveIncludeVideo(true, {
        obfuscationEnabled: true,
        videoEnabled: true,
      }),
    ).toBe(true);
  });

  it('warns about HAR and curl when hiding is off', () => {
    expect(
      saveNotices({
        hidingEnabled: false,
        videoIncluded: true,
        videoWasRecording: true,
        hasHar: true,
      }),
    ).toEqual(['hiding-off', 'har-plain']);
  });
});

describe('page world events', () => {
  it('drops forged clicks and keeps shaped network notes', () => {
    expect(sanitizePageWorldEvent({ kind: 'click', t: 1 })).toBeNull();
    expect(sanitizePageWorldEvent({ kind: 'keydown', t: 1, key: 'a' })).toBeNull();
    const net = sanitizePageWorldEvent({
      kind: 'network',
      t: 2,
      method: 'GET',
      url: 'https://example.com',
      status: 200,
      durationMs: 3,
      resourceType: 'fetch',
    });
    expect(net?.kind).toBe('network');
    expect(net?.pageWorld).toBe(true);
  });
});

describe('capture record', () => {
  it('rejects a missing or wrong token and accepts a matching click', () => {
    const st = armedState();
    expect(recordCapturedEvent(st, { kind: 'click', t: 1, selector: 'a' }).accepted).toBe(
      false,
    );
    expect(
      recordCapturedEvent(st, {
        kind: 'click',
        t: 1,
        selector: 'button',
        token: 'tok',
      }).accepted,
    ).toBe(true);
    expect(st.buffer.size).toBe(1);
    const kept = st.buffer.snapshot()[0];
    expect(kept?.kind).toBe('click');
  });

  it('keeps the pageWorld flag on stored MAIN notes', () => {
    const st = armedState();
    expect(
      recordCapturedEvent(st, {
        kind: 'console',
        t: 2,
        args: ['hi'],
        token: 'tok',
        pageWorld: true,
      }).accepted,
    ).toBe(true);
    const note = st.buffer.snapshot()[0];
    expect(note?.kind).toBe('console');
    if (note?.kind === 'console') expect(note.pageWorld).toBe(true);
  });

  it('keeps a slow response body even when later notes have a higher timestamp', () => {
    const st = armedState();
    recordCapturedEvent(st, {
      kind: 'console',
      t: 50,
      level: 'log',
      args: ['later'],
      token: 'tok',
      pageWorld: true,
    });
    recordCapturedEvent(st, {
      kind: 'network',
      t: 10,
      method: 'GET',
      url: 'https://slow.test',
      status: 200,
      durationMs: 40,
      resourceType: 'fetch',
      token: 'tok',
      pageWorld: true,
    });
    const body = recordCapturedEvent(st, {
      kind: 'network-body',
      t: 10,
      method: 'GET',
      url: 'https://slow.test',
      responseBody: '{"ok":true}',
      token: 'tok',
      pageWorld: true,
    });
    expect(body.accepted).toBe(true);
    expect(st.networkBodies.get('GET|https://slow.test|10')?.body).toBe(
      '{"ok":true}',
    );
  });
});

describe('redaction gaps', () => {
  it('redacts csrf form fields, JWT path segments, signature headers, and Peru ids', () => {
    expect(redactBody('user=ana&csrf=abc123', 'application/x-www-form-urlencoded')).toContain(
      'csrf=[REDACTED]',
    );
    const jwt =
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signaturepartgoeshere123456';
    expect(redactUrl(`https://api.test/session/${jwt}/ok`)).not.toContain(jwt);
    expect(isSensitiveHeaderSafe()).toBe(true);
    expect(redactText('cel 987654321 dni 12345678')).toContain('[REDACTED]');
    expect(redactText('pedido 12345678')).toContain('[REDACTED]');
    expect(redactText('fecha 20261126')).toContain('20261126');
  });

  it('redacts multipart and base64 text bodies', () => {
    const multipart = [
      '------bound',
      'Content-Disposition: form-data; name="password"',
      '',
      'hunter2',
      '------bound',
      'Content-Disposition: form-data; name="user"',
      '',
      'ana',
      '------bound--',
      '',
    ].join('\r\n');
    const out = redactBody(multipart, 'multipart/form-data');
    expect(out).not.toContain('hunter2');
    expect(out).toContain('ana');

    const raw = btoa('{"password":"hunter2"}');
    const redacted = redactBody(raw, 'application/json', [], 'base64');
    expect(redacted).not.toBe(raw);
    expect(atob(redacted)).not.toContain('hunter2');
  });
});

function isSensitiveHeaderSafe() {
  const headers = redactHeaders({
    'X-Signature': 'abc',
    'X-Otp': '123456',
    Accept: 'text/plain',
  });
  return (
    headers['X-Signature'] === '[REDACTED]' &&
    headers['X-Otp'] === '[REDACTED]' &&
    headers.Accept === 'text/plain'
  );
}

describe('report clock', () => {
  it('uses coverage.startedAt as the timeline origin after a trim', async () => {
    const started = Date.parse('2027-01-01T00:00:00.000Z');
    const { report } = await buildReport(
      [
        {
          kind: 'click',
          t: started + 5_000,
          selector: 'button',
          text: 'Go',
        },
      ],
      DEFAULT_SETTINGS,
      {
        extensionVersion: '2.1.2',
        screenshotFiles: [],
        hasHar: false,
        hasVideo: true,
        baseT: started + 5_000,
        coverage: {
          startedAt: '2027-01-01T00:00:00.000Z',
          stoppedAt: '2027-01-01T00:00:10.000Z',
          stopReason: 'user',
          truncated: true,
          dropped: 'start',
          cap: 'events',
          bridge: [
            {
              from: '2027-01-01T00:00:00.000Z',
              to: '2027-01-01T00:00:10.000Z',
            },
          ],
          deniedOrigins: [],
          network: 'page-fetch-xhr',
          videoIncluded: true,
          videoRedacted: false,
          hidingEnabled: false,
          interrupted: false,
          videoLost: false,
          pageWorldUntrusted: true,
        },
      },
    );
    expect(report.steps[0]?.t).toBe(5_000);
    expect(report.window.from).toBe('2027-01-01T00:00:00.000Z');
  });

  it('does not invent coverage when the zip has no live session', async () => {
    const { blob } = await buildZipBlob(
      [
        {
          kind: 'env',
          t: 1,
          userAgent: 't',
          viewport: [1, 1],
          dpr: 1,
          locale: 'en',
          timezone: 'UTC',
          url: 'https://example.com',
          title: 'T',
        },
      ],
      DEFAULT_SETTINGS,
      { extensionVersion: '2.1.2' },
    );
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(blob);
    const report = JSON.parse(await zip.file('report.json')!.async('string')) as {
      coverage: unknown;
    };
    expect(report.coverage).toBeNull();
  });
});
