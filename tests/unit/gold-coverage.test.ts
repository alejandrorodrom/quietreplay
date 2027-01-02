/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
/** Extra cases to reach Gold OpenSSF coverage floors (90% stmts / 80% branches). */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCatalog, t } from '../../lib/i18n';
import {
  highEntropy,
  luhnValid,
} from '../../lib/patterns';
import {
  networkFailureText,
  rejectionText,
  sourceFromStack,
  sourceLabel,
} from '../../lib/console-line';
import {
  isSensitiveHeaderName,
  redactHeaders,
  redactJsonObject,
  redactJsonString,
  redactText,
  redactUrl,
} from '../../lib/redact';
import {
  isExtensionNoise,
  isExtensionUrl,
  scrubExtensionNoise,
  stripExtensionFrames,
} from '../../lib/filter-extension';
import { mapInChunks, yieldToMain } from '../../lib/yield';
import { buildZipBlob } from '../../lib/zip';
import { buildHar } from '../../lib/har';
import { buildReport } from '../../lib/report';
import { DEFAULT_SETTINGS } from '../../lib/types';
import type { CapturedEvent } from '../../lib/types';
import { loadBundleZip, QuietReplayBundleError } from '../../lib/bundle';
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

describe('patterns extras', () => {
  it('highEntropy rejects short or low-variety strings', () => {
    expect(highEntropy('short')).toBe(false);
    expect(highEntropy('aaaa'.repeat(10))).toBe(false);
    expect(highEntropy('not valid!! chars because of spaces and !')).toBe(
      false,
    );
    expect(
      highEntropy('AbCdEfGhIjKlMnOpQrStUvWxYz0123456789+/_='),
    ).toBe(true);
  });

  it('luhnValid rejects non-digit characters', () => {
    expect(luhnValid('4111-1111-1111-1111')).toBe(false);
  });
});

describe('i18n extras', () => {
  it('exposes catalogs and falls back for unknown keys', () => {
    expect(getCatalog('en').statusArmed).toBe('Recording…');
    expect(getCatalog('es').statusArmed).toBe('Grabando…');
    // @ts-expect-error intentional missing key
    expect(t('en', 'notARealKey')).toBe('notARealKey');
  });
});

describe('console-line extras', () => {
  it('covers status 0 default reason and Error without message', () => {
    expect(networkFailureText('GET', 'https://x.test', 0)).toBe(
      'GET https://x.test (failed)',
    );
    const err = new Error();
    err.name = 'TypeError';
    err.message = '';
    expect(rejectionText(err)).toBe('Uncaught (in promise) TypeError');
    expect(rejectionText('plain')).toBe('Uncaught (in promise) plain');
  });

  it('sourceLabel hostname and bare name paths', () => {
    expect(sourceLabel(undefined)).toBeUndefined();
    expect(sourceLabel('https://cdn.example/')).toBe('cdn.example');
    expect(sourceLabel('local-file.js')).toBe('local-file.js');
    expect(sourceLabel('local-file.js', 0)).toBe('local-file.js');
    expect(sourceLabel('not a:valid url://')).toMatch(/not a:valid/);
  });

  it('sourceFromStack skips all-extension stacks', () => {
    expect(sourceFromStack(undefined)).toBeUndefined();
    expect(
      sourceFromStack(
        'Error\n    at chrome-extension://abc/x.js:1:1\n    at chrome://bad:2:2',
      ),
    ).toBeUndefined();
    expect(sourceFromStack('no frames here')).toBeUndefined();
  });
});

describe('redact extras', () => {
  it('redacts PEM, phones, IPv6, and high-entropy tokens', () => {
    const pem = `-----BEGIN PRIVATE KEY-----\nABC\n-----END PRIVATE KEY-----`;
    expect(redactText(pem)).toBe('[REDACTED]');
    expect(redactText('call +1 555-123-4567 now')).toContain('[REDACTED]');
    expect(redactText('addr 2001:0db8:85a3:0000:0000:8a2e:0370:7334')).toContain(
      '[REDACTED]',
    );
    const token = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd';
    expect(redactText(`secret=${token}`)).toContain('[REDACTED]');
  });

  it('ignores invalid custom regex and keeps non-luhn cards', () => {
    expect(redactText('hello', [{ pattern: '(unterminated' }])).toBe('hello');
    expect(redactText('pay 1234567890123456 now')).toContain('1234567890123456');
    expect(redactText('id 1234567890123')).toContain('1234567890123');
  });

  it('redacts Headers, arrays, and JSON arrays', () => {
    const headers = new Headers({ Authorization: 'x', Accept: 'text/plain' });
    const h = redactHeaders(headers);
    expect(h.authorization ?? h.Authorization).toBe('[REDACTED]');
    expect(
      redactHeaders([
        ['X-Api-Key', 'k'],
        ['Accept', 'a'],
      ]).Accept,
    ).toBe('a');
    expect(isSensitiveHeaderName('x-csrf-token')).toBe(true);

    const obj = redactJsonObject({
      password: 'x',
      nested: { token: 'y', ok: 1 },
      list: ['a@b.com', 2],
      num: 3,
    });
    expect(obj.password).toBe('[REDACTED]');
    expect((obj.nested as { token: string }).token).toBe('[REDACTED]');

    expect(redactJsonString('["a@b.com"]')).toContain('[REDACTED]');
    expect(redactJsonString('not-json')).toBe('not-json');
    expect(redactJsonString('42')).toBe('42');
    expect(redactText('')).toBe('');
  });

  it('redacts relative URLs and invalid URLs', () => {
    expect(redactUrl('/path?token=abc')).toContain('[REDACTED]');
    // Relative base keeps pathname form for non-http inputs
    expect(redactUrl('not a url :::')).toContain('not');
  });
});

describe('filter-extension extras', () => {
  it('covers empty URLs, network-body, and error messages', () => {
    expect(isExtensionUrl('')).toBe(false);
    expect(isExtensionUrl('https://x.test', 'abc')).toBe(false);
    expect(
      isExtensionNoise({ kind: 'network-body', url: 'chrome-extension://x/a' }),
    ).toBe(true);
    expect(
      isExtensionNoise({
        kind: 'error',
        message: `chrome-extension://id/x`,
        source: 'app.js',
      }),
    ).toBe(true);
    expect(
      isExtensionNoise({ kind: 'error', message: 'ok', source: 'ext-id-here' }, 'ext-id-here'),
    ).toBe(true);
    expect(isExtensionNoise({ kind: 'click', selector: 'a' })).toBe(false);
    expect(stripExtensionFrames(undefined)).toBeUndefined();
    expect(
      stripExtensionFrames('Error\n    at chrome-extension://x/a.js:1:1'),
    ).toBe('Error');
  });

  it('scrubs console and error stacks', () => {
    const events: CapturedEvent[] = [
      {
        kind: 'console',
        t: 1,
        level: 'log',
        args: ['ok'],
        stack: 'Error\n    at chrome-extension://abc/x.js:1:1\n    at https://a.test/a.js:2:2',
      },
      {
        kind: 'error',
        t: 2,
        message: 'boom',
        stack: 'Error\n    at chrome-extension://abc/x.js:1:1\n    at https://a.test/b.js:3:3',
      },
      { kind: 'click', t: 3, selector: 'button' },
    ];
    const out = scrubExtensionNoise(events, 'abc');
    expect(out).toHaveLength(3);
    expect((out[0] as { stack?: string }).stack).toContain('a.test');
    expect((out[0] as { stack?: string }).stack).not.toContain('chrome-extension');
  });
});

describe('yield extras', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uses scheduler.yield when available', async () => {
    const yieldFn = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('scheduler', { yield: yieldFn });
    await yieldToMain();
    expect(yieldFn).toHaveBeenCalled();
  });

  it('mapInChunks yields between chunks', async () => {
    const out = await mapInChunks([1, 2, 3, 4], 2, (n) => n * 2);
    expect(out).toEqual([2, 4, 6, 8]);
  });
});

describe('zip/har/report extras for gold coverage', () => {
  it('maps console/error/network body encodings and default kinds', async () => {
    const events: CapturedEvent[] = [
      {
        kind: 'env',
        t: 1,
        userAgent: 'test',
        viewport: [1, 1],
        dpr: 1,
        locale: 'en',
        timezone: 'UTC',
        url: 'not-a-url',
        title: 'T',
      },
      {
        kind: 'console',
        t: 2,
        level: 'warn',
        args: ['hi'],
        source: 'a.js:1',
        stack: 'Error\n at a.js:1:1',
      },
      {
        kind: 'error',
        t: 3,
        message: 'e',
        stack: 'Error: e',
        source: 'b.js:2',
      },
      {
        kind: 'network',
        t: 4,
        method: 'POST',
        url: 'https://example.com/x',
        status: 200,
        durationMs: 1,
        requestHeaders: { a: '1' },
        responseHeaders: { b: '2' },
        requestBody: 'AAAA',
        requestEncoding: 'base64',
        responseBody: '{"ok":true}',
        resourceType: 'fetch',
      },
      {
        kind: 'network',
        t: 4.5,
        method: 'GET',
        url: 'https://example.com/y',
        status: 200,
        durationMs: 1,
        responseBody: 'BBBB',
        responseEncoding: 'base64',
        resourceType: 'xhr',
      },
      {
        kind: 'navigation',
        t: 5,
        url: 'https://example.com/next',
        title: 'Next',
      },
      {
        kind: 'screenshot',
        t: 6,
        id: 's1',
        mime: 'image/jpeg',
        dataUrl: 'data:image/jpeg;base64,xx',
      },
    ];

    const { blob, filename } = await buildZipBlob(
      events,
      { ...DEFAULT_SETTINGS, obfuscationEnabled: true },
      { extensionVersion: '2.1.1' },
    );
    expect(blob.size).toBeGreaterThan(0);
    expect(filename).toMatch(/\.zip$/);

    const har = buildHar(events, { obfuscate: true }) as {
      log: { entries: unknown[] };
    };
    expect(har.log.entries.length).toBeGreaterThan(0);

    const { report, markdown } = await buildReport(
      events,
      DEFAULT_SETTINGS,
      {
        baseT: 1,
        extensionVersion: '2.1.1',
        hasHar: true,
        hasVideo: false,
        screenshotFiles: ['screenshots/001.jpg'],
      },
    );
    expect(report.steps.some((s) => s.type === 'navigation')).toBe(true);
    expect(markdown).toContain('Opened Next');
    const schema = JSON.parse(
      readFileSync('schemas/report.schema.json', 'utf8'),
    ) as object;
    const ajv = new Ajv2020({ allErrors: true, strict: false });
    addFormats(ajv);
    const validate = ajv.compile(schema);
    expect(validate(report), ajv.errorsText(validate.errors)).toBe(true);
  });

  it('buildHar cookie parsing and empty base64 size', () => {
    const har = buildHar(
      [
        {
          kind: 'network',
          t: 1,
          method: 'GET',
          url: 'https://example.com/',
          status: 200,
          durationMs: 1,
          responseHeaders: {
            'set-cookie':
              'a=1; Path=/; Domain=example.com; Expires=Wed, 01 Jan 2030 00:00:00 GMT; HttpOnly; Secure',
          },
          responseBody: '',
          responseEncoding: 'base64',
          resourceType: 'fetch',
        },
      ],
      { obfuscate: false },
    ) as {
      log: {
        entries: {
          response: { cookies: { name: string; httpOnly?: boolean }[] };
        }[];
      };
    };
    expect(har.log.entries[0]!.response.cookies[0]!.name).toBe('a');
    expect(har.log.entries[0]!.response.cookies[0]!.httpOnly).toBe(true);
  });

  it('buildReport empty steps and unknown event kinds', async () => {
    const { report, markdown } = await buildReport(
      [
        {
          kind: 'env',
          t: 10,
          userAgent: 'ua',
          viewport: [1, 1],
          dpr: 1,
          locale: 'es',
          timezone: 'UTC',
          url: 'https://example.com',
          title: 'T',
        },
        {
          kind: 'screenshot',
          t: 11,
          id: 's2',
          mime: 'image/png',
          dataUrl: 'data:image/png;base64,',
        },
      ],
      { ...DEFAULT_SETTINGS, locale: 'es', obfuscationEnabled: true },
      {
        baseT: 10,
        extensionVersion: '1',
        hasHar: false,
        hasVideo: true,
        screenshotFiles: [],
      },
    );
    expect(report.steps).toEqual([]);
    expect(markdown).toMatch(/paso|step|No /i);
    expect(report.files.video).toBe('video.webm');
  });

  it('writes localized coverage notes, including a closed tab and bodies off', async () => {
    const { markdown, report } = await buildReport(
      [
        {
          kind: 'env',
          t: 1,
          userAgent: 'ua',
          viewport: [1, 1],
          dpr: 1,
          locale: 'es',
          timezone: 'UTC',
          url: 'https://example.com',
          title: 'T',
        },
      ],
      { ...DEFAULT_SETTINGS, locale: 'es' },
      {
        baseT: 1,
        extensionVersion: '1',
        hasHar: false,
        hasVideo: false,
        screenshotFiles: [],
        coverage: {
          startedAt: '2027-01-01T00:00:00.000Z',
          stoppedAt: '2027-01-01T00:01:00.000Z',
          stopReason: 'tab-closed',
          truncated: true,
          dropped: 'start',
          cap: 'bodies',
          bridge: [
            {
              from: '2027-01-01T00:00:00.000Z',
              to: '2027-01-01T00:01:00.000Z',
            },
          ],
          deniedOrigins: ['https://denied.test'],
          network: 'off',
          videoIncluded: false,
          videoRedacted: false,
          hidingEnabled: false,
          interrupted: false,
          videoLost: false,
          pageWorldUntrusted: true,
        },
      },
    );
    expect(report.coverage?.stopReason).toBe('tab-closed');
    expect(markdown).toContain('se cerró la pestaña');
    expect(markdown).toContain('https://denied.test');
    expect(markdown).toContain('No se guardaron los datos de las peticiones.');
  });
});

describe('bundle load error paths', () => {
  it('reports missing nested case and unreadable zip', async () => {
    await expect(loadBundleZip(new Blob(['not-zip']))).rejects.toBeInstanceOf(
      QuietReplayBundleError,
    );

    const zip = new JSZip();
    zip.file(
      'bundle.json',
      JSON.stringify({
        schema: 'quietreplay-bundle/v1',
        title: 'T',
        createdAt: new Date().toISOString(),
        cases: [{ label: 'A', path: 'cases/missing.zip' }],
      }),
    );
    const blob = await zip.generateAsync({ type: 'blob' });
    const loaded = await loadBundleZip(blob);
    expect(loaded.errors[0]?.code).toBe('missing');
  });

  it('reports nested non-recording zip', async () => {
    const nested = new JSZip();
    nested.file('readme.txt', 'hi');
    const nestedBlob = await nested.generateAsync({ type: 'arraybuffer' });

    const zip = new JSZip();
    zip.file(
      'bundle.json',
      JSON.stringify({
        schema: 'quietreplay-bundle/v1',
        title: 'T',
        createdAt: new Date().toISOString(),
        cases: [{ label: 'Bad', path: 'cases/bad.zip' }],
      }),
    );
    zip.file('cases/bad.zip', nestedBlob);
    const blob = await zip.generateAsync({ type: 'blob' });
    const loaded = await loadBundleZip(blob);
    expect(loaded.errors[0]?.code).toBe('not-recording');
  });
});
