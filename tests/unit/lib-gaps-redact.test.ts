/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { describe, expect, it } from 'vitest';
import {
  curlCopyText,
  matchNetworkEvent,
  presentPayload,
  requestCopyText,
  responseCopyText,
} from '../../lib/entry-detail';
import { buildHar } from '../../lib/har';
import { bootHookOwned, bootHookStolen, shouldRotateCaptureChannel } from '../../lib/inject-live';
import { pageEventChannel, signPagePayload, verifyPagePayload } from '../../lib/page-mac';
import {
  ibanValid,
  isConfidentialDocKey,
  isSensitiveKey,
} from '../../lib/patterns';
import {
  redactBody,
  redactConsoleArg,
  redactJsonString,
  redactText,
  redactUrl,
} from '../../lib/redact';
import { reviewedCopyMatchesOriginal, sha256Hex } from '../../lib/review-bind';
import { savingRestoreAction } from '../../lib/save-progress';

describe('redaction gaps', () => {
  it('keeps short cards, hash tokens and unchanged payloads', () => {
    expect(redactText('id 411111111111')).toContain('411111111111');
    expect(redactText('id 4111 1111 1111 1111 1111')).toContain('[REDACTED]');
    expect(redactText('card 4111-1111-1111-1111')).toContain('[REDACTED]');
    const sha = 'a'.repeat(40);
    expect(redactText(`digest ${sha}`)).toContain(sha);
    const b64hash = `${'A'.repeat(43)}=`;
    expect(redactText(b64hash)).toContain('A');
    expect(redactText(`token ${'x'.repeat(20)}REDACTED${'y'.repeat(20)}`)).toContain(
      '[REDACTED]',
    );
  });

  it('redacts binary and nested base64 bodies', () => {
    const binary = Buffer.from(Array.from({ length: 64 }, (_, i) => i % 8)).toString(
      'base64',
    );
    expect(binary.length).toBeGreaterThanOrEqual(64);
    expect(redactText(`blob ${binary}`)).toContain('[REDACTED]');

    const plain = Buffer.from('["ok"]').toString('base64');
    expect(redactText(plain)).toBe(plain);

    const secretJson = Buffer.from('{"password":"hunter2"}').toString('base64');
    expect(redactText(secretJson)).not.toContain(
      Buffer.from('hunter2').toString('base64'),
    );

    const xml = Buffer.from('<user>ana</user>').toString('base64');
    expect(redactText(xml)).toBe(xml);

    const saml = Buffer.from('SAMLResponse-without-brackets').toString('base64');
    expect(redactText(`SAML ${saml} ${'Z'.repeat(64)}`)).toContain('[REDACTED]');
  });

  it('handles nested XML, unclosed tags, CDATA arrays and URL encoding', () => {
    const nested = redactBody(
      '<wrap><password>outer<password>inner</password>tail</password></wrap>',
      'application/xml',
    );
    expect(nested).toContain('[REDACTED]');
    expect(nested).not.toContain('inner');

    const unclosed = redactBody('<login><password>hunter2</login>', 'application/xml');
    expect(unclosed).toContain('hunter2');

    const cdata = redactBody(
      '<root><![CDATA[["token-value"]]]></root>',
      'application/xml',
    );
    expect(cdata).toContain('CDATA');

    const attrs = redactBody(
      `<user password='hunter2' ns:token="abc"><?xml?></user><!--x-->`,
      'application/xml',
    );
    expect(attrs).toContain('[REDACTED]');

    expect(redactConsoleArg('next=%2Fapp%3Ftoken%3Dabc')).toContain('[REDACTED]');
    expect(redactConsoleArg('note=hello%20world')).toContain('hello');
    expect(redactConsoleArg('bad=%ZZ')).toContain('bad=');
    expect(redactUrl('https://example.com/?next=' + encodeURIComponent('/login?token=abc'))).toContain(
      '[REDACTED]',
    );
    expect(redactUrl('http://[broken')).toBeTruthy();
    expect(
      redactUrl(
        'https://example.com/?blob=' +
          Buffer.from('{"password":"hunter2"}').toString('base64'),
      ),
    ).not.toContain('hunter2');
    expect(redactJsonString('null')).toBe('null');
    expect(redactBody('dXNlcg==', undefined, [], 'base64')).toBeTruthy();
    expect(redactBody('!!!!', undefined, [], 'base64')).toBe('!!!!');
  });
});

describe('pattern and round-7 gaps', () => {
  it('classifies empty keys, compact labels and invalid IBANs', () => {
    expect(isSensitiveKey('')).toBe(false);
    expect(isConfidentialDocKey('')).toBe(false);
    expect(isConfidentialDocKey('DNI')).toBe(true);
    expect(isConfidentialDocKey('userDNI')).toBe(true);
    expect(ibanValid('not-an-iban')).toBe(false);
    expect(isSensitiveKey('ｐａｓｓｗｏｒｄ')).toBe(true);
  });

  it('rejects empty MACs, mismatched lengths and dirty channel ids', async () => {
    const secret = 'a'.repeat(32);
    const mac = await signPagePayload(secret, 'body');
    expect(await verifyPagePayload('', 'body', mac)).toBe(false);
    expect(await verifyPagePayload(secret, 'body', '')).toBe(false);
    expect(await verifyPagePayload(secret, 'body', 'abcd')).toBe(false);
    expect(pageEventChannel('!!!')).toBe('qr-page');
    expect(pageEventChannel('ok_id-1')).toBe('qr-ok_id-1');
  });

  it('hashes reviewed copies and covers remaining restore branches', async () => {
    const bytes = new TextEncoder().encode('zip').buffer;
    const hash = await sha256Hex(bytes);
    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(
      reviewedCopyMatchesOriginal({
        originalFilename: 'a.zip',
        originalSha256: hash,
      }),
    ).toBe(false);
    expect(savingRestoreAction({ savedOk: true })).toBe('already-saved');
    expect(
      shouldRotateCaptureChannel({
        mode: 'new',
        mainAlive: true,
        bridgeAlive: true,
      }),
    ).toBe(false);
    expect(bootHookStolen({ bootExists: false, mainAlive: false })).toBe(false);
    expect(
      bootHookOwned({
        bootOk: true,
        mainAlive: true,
        configurable: true,
        isFunction: true,
      }),
    ).toBe(false);
  });
});

describe('entry detail and HAR gaps', () => {
  it('matches missing fields and copies binary or empty exchanges', () => {
    expect(presentPayload('null')).toEqual({ text: 'null' });
    expect(presentPayload('YQ=', 'base64')).toEqual({ binaryBytes: 1 });
    expect(
      matchNetworkEvent(
        [
          { kind: 'network', method: 'GET', url: 'https://a.test', status: 200 },
          {
            kind: 'network',
            t: 10,
            method: 'GET',
            url: 'https://a.test',
            status: 200,
            requestEncoding: 'text',
            responseEncoding: 'text',
            size: Number.NaN,
          },
        ],
        { t: 10, method: 'GET', url: 'https://a.test', status: 200, baseMs: 0 },
      )?.requestEncoding,
    ).toBeUndefined();
    expect(
      matchNetworkEvent([], {
        t: 1,
        method: 'GET',
        url: 'https://a.test',
        status: 500,
        baseMs: 0,
      }),
    ).toBeNull();

    expect(
      requestCopyText(
        { method: 'POST', url: 'https://a.test', status: 200 },
        (n) => `${n} bytes`,
      ),
    ).toBe('POST https://a.test');
    expect(
      responseCopyText(
        {
          method: 'GET',
          url: 'https://a.test',
          status: 0,
          statusText: 'failed',
          responseBody: 'YQ==',
          responseEncoding: 'base64',
        },
        (n) => `${n} bytes`,
      ),
    ).toContain('1 bytes');
    expect(
      curlCopyText(
        {
          method: 'POST',
          url: 'https://a.test',
          status: 200,
          requestHeaders: { Host: 'a.test', 'X-Token': "a'b" },
          requestBody: 'YQ==',
          requestEncoding: 'base64',
        },
        (n) => `${n} bytes`,
      ),
    ).toContain('1 bytes');
  });

  it('parses awkward cookies and invalid HAR URLs', () => {
    const har = buildHar(
      [
        {
          kind: 'network',
          t: 1,
          method: 'GET',
          url: 'http://[bad',
          status: 200,
          durationMs: 1,
          resourceType: 'xhr',
          requestHeaders: { cookie: 'flag; =x; ok=1', Cookie: '' },
          responseHeaders: {
            'set-cookie': '\n\nbad\n=1\nsid=abc; Path=/; HttpOnly',
          },
          requestBody: 'YQ=',
          requestEncoding: 'base64',
          responseBody: 'YQ==',
          responseEncoding: 'base64',
        },
        {
          kind: 'network',
          t: 2,
          method: 'GET',
          url: 'https://example.com/',
          status: 204,
          durationMs: 1,
          resourceType: 'fetch',
        },
      ],
      { obfuscate: false },
    ) as { log: { entries: { request: { queryString: unknown[] } }[] } };
    expect(har.log.entries[0]?.request.queryString).toEqual([]);
    expect(har.log.entries).toHaveLength(2);
  });
});
