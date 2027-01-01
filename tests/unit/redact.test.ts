import { describe, expect, it } from 'vitest';
import {
  isSensitiveHeaderName,
  isSensitiveKey,
  redactBody,
  redactConsoleArg,
  redactHeaders,
  redactJsonString,
  redactText,
  redactUrl,
} from '../../lib/redact';
import { luhnValid } from '../../lib/patterns';

describe('redactText', () => {
  it('redacts JWT', () => {
    const jwt =
      'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signaturepartgoeshere123456';
    expect(redactText(`token=${jwt}`)).toContain('[REDACTED]');
  });

  it('redacts Bearer', () => {
    expect(redactText('Authorization: Bearer abc.def.ghi')).toContain(
      '[REDACTED]',
    );
  });

  it('redacts AWS key', () => {
    expect(redactText('AKIAIOSFODNN7EXAMPLE')).toContain('[REDACTED]');
  });

  it('redacts email', () => {
    expect(redactText('mail me@example.com please')).toContain('[REDACTED]');
  });

  it('redacts userinfo in URL', () => {
    expect(redactText('https://user:secret@host/x')).toContain('[REDACTED]');
  });

  it('does not redact short normal words', () => {
    expect(redactText('hello world')).toBe('hello world');
  });

  it('applies custom rules', () => {
    expect(redactText('foo-SECRET-bar', [{ pattern: 'SECRET' }])).toContain(
      '[REDACTED]',
    );
  });
});

describe('headers and keys', () => {
  it('flags sensitive headers', () => {
    expect(isSensitiveHeaderName('Authorization')).toBe(true);
    expect(isSensitiveHeaderName('X-Auth-Token')).toBe(true);
    expect(isSensitiveHeaderName('Content-Type')).toBe(false);
  });

  it('redacts header values', () => {
    const h = redactHeaders({ Authorization: 'Bearer x', Accept: 'text/plain' });
    expect(h.Authorization).toBe('[REDACTED]');
    expect(h.Accept).toBe('text/plain');
  });

  it('redacts JSON sensitive keys', () => {
    const out = redactJsonString(
      JSON.stringify({ password: 'hunter2', name: 'Ada' }),
    );
    expect(out).toContain('[REDACTED]');
    expect(out).toContain('Ada');
  });

  it('redacts URL query secrets', () => {
    const url = redactUrl('https://x.test/api?token=abc&q=1');
    expect(url).toContain('x.test');
    expect(url).toContain('[REDACTED]');
    expect(url).toContain('q=1');
  });

  it('keeps hosts, paths, dates and request ids', () => {
    expect(
      redactUrl('https://www.google-analytics.com/g/collect?k=abc'),
    ).toBe('https://www.google-analytics.com/g/collect?k=abc');
    expect(redactText('Wed, 25 Nov 2026 23:12:36 GMT')).toBe(
      'Wed, 25 Nov 2026 23:12:36 GMT',
    );
    expect(redactText('1795643581655-jis.1_b0d77bae')).toBe(
      '1795643581655-jis.1_b0d77bae',
    );
    const headers = redactHeaders({
      date: 'Wed, 25 Nov 2026 23:12:36 GMT',
      'x-request-id': 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
    });
    expect(headers.date).toBe('Wed, 25 Nov 2026 23:12:36 GMT');
    expect(headers['x-request-id']).toBe('a1b2c3d4e5f60718293a4b5c6d7e8f90');
  });
});

describe('form bodies', () => {
  it('redacts sensitive keys in x-www-form-urlencoded bodies', () => {
    const out = redactBody(
      'username=ana&password=hunter2&code=AB12CD&otp=123456',
      'application/x-www-form-urlencoded',
    );
    expect(out).toContain('username=ana');
    expect(out).toContain('password=[REDACTED]');
    expect(out).toContain('code=[REDACTED]');
    expect(out).toContain('otp=[REDACTED]');
    expect(out).not.toContain('hunter2');
    expect(out).not.toContain('AB12CD');
    expect(out).not.toContain('123456');
  });

  it('keeps repeated form keys and order', () => {
    const out = redactBody(
      'tag=1&password=x&tag=2',
      'application/x-www-form-urlencoded; charset=UTF-8',
    );
    expect(out).toBe('tag=1&password=[REDACTED]&tag=2');
  });

  it('detects form bodies without a content type', () => {
    const out = redactBody('username=ana&password=hunter2', undefined);
    expect(out).toContain('username=ana');
    expect(out).toContain('password=[REDACTED]');
    expect(out).not.toContain('hunter2');
  });

  it('redacts {name,value} pairs whose name is a sensitive key', () => {
    const out = redactJsonString(
      '{"fields":[{"name":"password","value":"hunter2"},{"name":"user","value":"ana"}]}',
    );
    expect(out).not.toContain('hunter2');
    expect(out).toContain('[REDACTED]');
    expect(out).toContain('ana');
  });

  it('leaves a non-form non-json body as redactText would', () => {
    expect(redactBody('hello world', 'text/plain')).toBe('hello world');
  });

  it('redacts JSON bodies through redactBody', () => {
    const out = redactBody('{"password":"hunter2"}', 'application/json');
    expect(out).not.toContain('hunter2');
  });
});

describe('console args', () => {
  it('redacts query secrets in failed-request lines', () => {
    const out = redactConsoleArg(
      'GET https://api.test/me?token=abc123&code=ZZ99 401 (Unauthorized)',
    );
    expect(out).not.toContain('abc123');
    expect(out).not.toContain('ZZ99');
    expect(out).toContain('[REDACTED]');
    expect(out).toContain('401 (Unauthorized)');
  });

  it('redacts sensitive keys in logged JSON objects', () => {
    const out = redactConsoleArg(
      '{"password":"hunter2","token":"abc123","dni":"12345678"}',
    );
    expect(out).not.toContain('hunter2');
    expect(out).not.toContain('abc123');
    expect(out).toContain('[REDACTED]');
    expect(out).not.toContain('12345678');
  });

  it('leaves a console message without secrets unchanged', () => {
    expect(redactConsoleArg('saved 3 items')).toBe('saved 3 items');
  });

  it('redacts truncated JSON pairs and relative query paths', () => {
    expect(redactConsoleArg('{"password":"hunter2"')).toContain('[REDACTED]');
    expect(redactConsoleArg('log {"password":"hunter2"} extra')).not.toContain(
      'hunter2',
    );
    expect(redactConsoleArg('password=hunter2')).toBe('password=[REDACTED]');
    expect(redactConsoleArg('GET /me?token=abc123 401')).not.toContain(
      'abc123',
    );
    expect(redactConsoleArg('')).toBe('');
  });
});

describe('url secrets', () => {
  it('redacts oauth and signature query keys', () => {
    const url = redactUrl(
      'https://x.test/cb?code=ZZ99&state=st8&key=AIzaSy123&sig=abc&token=t1',
    );
    expect(url).not.toContain('ZZ99');
    expect(url).not.toContain('st8');
    expect(url).not.toContain('AIzaSy123');
    expect(url).not.toContain('sig=abc');
    expect(url).toContain('token=[REDACTED]');
  });

  it('redacts fragment parameters', () => {
    const url = redactUrl('https://x.test/cb#access_token=abc123&id_token=zzz');
    expect(url).not.toContain('abc123');
    expect(url).not.toContain('zzz');
    expect(url).toContain('[REDACTED]');
  });

  it('keeps repeated query parameters', () => {
    expect(redactUrl('https://x.test/a?tag=1&tag=2&tag=3')).toBe(
      'https://x.test/a?tag=1&tag=2&tag=3',
    );
  });

  it('redacts URL passwords', () => {
    const url = redactUrl('https://user:secret@x.test/a?x=1');
    expect(url).not.toContain('secret');
    expect(url).toContain('user:');
    expect(url).toContain('[REDACTED]');
    expect(url).toContain('x=1');
  });

  it('does not treat postcode or bare k as sensitive keys', () => {
    expect(isSensitiveKey('postcode')).toBe(false);
    expect(isSensitiveKey('zipcode')).toBe(false);
    expect(isSensitiveKey('status_code')).toBe(false);
    expect(isSensitiveKey('k')).toBe(false);
    expect(isSensitiveKey('code')).toBe(true);
    expect(isSensitiveKey('key')).toBe(true);
    expect(
      redactUrl('https://x.test/a?postcode=08001&k=abc'),
    ).toBe('https://x.test/a?postcode=08001&k=abc');
  });

  it('redacts Referer and Location query secrets', () => {
    const headers = redactHeaders({
      Referer: 'https://x.test/cb?code=ZZ99&state=st8',
      Location: 'https://x.test/cb?code=ZZ99',
      Accept: 'text/plain',
    });
    expect(headers.Referer).not.toContain('ZZ99');
    expect(headers.Referer).not.toContain('st8');
    expect(headers.Location).not.toContain('ZZ99');
    expect(headers.Accept).toBe('text/plain');
  });

  it('keeps a hash without parameters after redactText', () => {
    expect(redactUrl('https://x.test/cb#section')).toBe(
      'https://x.test/cb#section',
    );
  });
});

describe('api key headers', () => {
  it('flags common API key header names', () => {
    expect(isSensitiveHeaderName('api-key')).toBe(true);
    expect(isSensitiveHeaderName('x-goog-api-key')).toBe(true);
    expect(isSensitiveHeaderName('ocp-apim-subscription-key')).toBe(true);
    expect(isSensitiveHeaderName('x-functions-key')).toBe(true);
    expect(isSensitiveHeaderName('x-idempotency-key')).toBe(false);
    expect(isSensitiveHeaderName('content-type')).toBe(false);
    expect(isSensitiveHeaderName('accept')).toBe(false);
    expect(isSensitiveHeaderName('date')).toBe(false);
    expect(isSensitiveHeaderName('x-request-id')).toBe(false);
  });
});

describe('luhn', () => {
  it('accepts valid card numbers', () => {
    expect(luhnValid('4111111111111111')).toBe(true);
  });

  it('rejects invalid card numbers', () => {
    expect(luhnValid('4111111111111112')).toBe(false);
  });

  it('redacts valid cards in text', () => {
    expect(redactText('pay 4111111111111111 now')).toContain('[REDACTED]');
  });
});
