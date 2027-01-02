/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { describe, expect, it } from 'vitest';
import {
  isSensitiveHeaderName,
  redactBody,
  redactConsoleArg,
  redactHeaders,
  redactJsonString,
  redactText,
  redactUrl,
} from '../../lib/redact';

describe('redaction gaps', () => {
  it('redacts Basic credentials in free text', () => {
    const out = redactText('Authorization: Basic dXNlcjpzZWNyZXQ=');
    expect(out).toContain('Basic [REDACTED]');
    expect(out).not.toContain('dXNlcjpzZWNyZXQ=');
  });

  it('redacts XML bodies with sensitive tags', () => {
    const out = redactBody(
      '<login><user>ana</user><password>hunter2</password></login>',
      'application/xml',
    );
    expect(out).toContain('<user>ana</user>');
    expect(out).toContain('<password>[REDACTED]</password>');
    expect(out).not.toContain('hunter2');
  });

  it('flags custom credential headers', () => {
    expect(isSensitiveHeaderName('X-Custom-Credential')).toBe(true);
    const headers = redactHeaders({
      'X-Custom-Credential': 's3cret-value',
      Accept: 'text/plain',
    });
    expect(headers['X-Custom-Credential']).toBe('[REDACTED]');
    expect(headers.Accept).toBe('text/plain');
  });

  it('redacts credentials.value JSON', () => {
    const out = redactJsonString(
      JSON.stringify({ credentials: { value: 'hunter2', type: 'password' } }),
    );
    expect(out).not.toContain('hunter2');
    expect(out).toContain('[REDACTED]');
  });

  it('redacts URL-encoded tokens in query params', () => {
    const jwt =
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signaturepartgoeshere123456';
    const encoded = encodeURIComponent(jwt);
    const out = redactUrl(`https://x.test/cb?next=${encoded}&q=1`);
    expect(out).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(out).toContain('q=1');
  });

  it('redacts token: in console output', () => {
    const out = redactConsoleArg('login token: abcdef123456');
    expect(out).toContain('token: [REDACTED]');
    expect(out).not.toContain('abcdef123456');
  });

  it('redacts XML without a content type and namespaced tags', () => {
    const out = redactBody(
      '<soap:password>hunter2</soap:password>',
      '',
    );
    expect(out).toContain('[REDACTED]');
    expect(out).not.toContain('hunter2');
  });

  it('leaves a malformed encoded query value visible when decode fails', () => {
    expect(redactUrl('https://x.test/a?q=%E0%A4%A')).toContain('q=');
  });
});
