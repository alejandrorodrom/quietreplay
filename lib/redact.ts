/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import {
  AWS_KEY_RE,
  BEARER_RE,
  CARD_CANDIDATE_RE,
  EMAIL_RE,
  highEntropy,
  IPV4_RE,
  IPV6_RE,
  isSensitiveKey,
  JWT_RE,
  luhnValid,
  PE_DNI_RE,
  PE_PHONE_RE,
  PEM_RE,
  PHONE_RE,
  REDACTED,
  SENSITIVE_HEADER_NAMES,
  SENSITIVE_HEADER_SUBSTRINGS,
  USERINFO_URL_RE,
} from './patterns';

export { isSensitiveKey };

export type CustomRedactionRule = { pattern: string; flags?: string };

function applyCustom(text: string, rules: CustomRedactionRule[]): string {
  let out = text;
  for (const rule of rules) {
    try {
      const re = new RegExp(rule.pattern, rule.flags ?? 'gi');
      out = out.replace(re, REDACTED);
    } catch {
      // ignore invalid user regex
    }
  }
  return out;
}

function redactCards(text: string): string {
  return text.replace(CARD_CANDIDATE_RE, (m) => {
    const digits = m.replace(/\D/g, '');
    if (digits.length < 13 || digits.length > 19) return m;
    // 13-digit timestamps are common ids. A continuous card is 16 digits.
    if (!/[\s-]/.test(m) && digits.length < 16) return m;
    return luhnValid(digits) ? REDACTED : m;
  });
}

function redactHighEntropyTokens(text: string): string {
  // Dots and slashes stay out of the token so a URL is not one secret.
  // 40+ skips request ids and UUIDs, which are not passwords.
  return text.replace(/\b[A-Za-z0-9+_=]{40,}\b/g, (m) =>
    highEntropy(m) ? REDACTED : m,
  );
}

/** Redact free-form text (URLs, bodies, console args, etc.). */
export function redactText(
  input: string,
  customRules: CustomRedactionRule[] = [],
): string {
  if (!input) return input;
  let t = input;
  t = t.replace(PEM_RE, REDACTED);
  t = t.replace(JWT_RE, REDACTED);
  t = t.replace(BEARER_RE, `Bearer ${REDACTED}`);
  t = t.replace(AWS_KEY_RE, REDACTED);
  t = t.replace(USERINFO_URL_RE, `//$1:${REDACTED}@`);
  t = t.replace(EMAIL_RE, REDACTED);
  t = redactCards(t);
  t = t.replace(PHONE_RE, REDACTED);
  t = t.replace(PE_PHONE_RE, REDACTED);
  t = t.replace(PE_DNI_RE, REDACTED);
  t = t.replace(IPV4_RE, REDACTED);
  t = t.replace(IPV6_RE, REDACTED);
  t = redactHighEntropyTokens(t);
  t = applyCustom(t, customRules);
  return t;
}

const HEADER_URL_NAMES = new Set([
  'referer',
  'referrer',
  'location',
  'content-location',
]);

function isIdempotencyKeyHeader(lower: string): boolean {
  return (
    lower === 'idempotency-key' ||
    lower === 'idempotency_key' ||
    lower.endsWith('-idempotency-key') ||
    lower.endsWith('_idempotency_key')
  );
}

export function isSensitiveHeaderName(name: string): boolean {
  const lower = name.toLowerCase();
  if (SENSITIVE_HEADER_NAMES.has(lower)) return true;
  if (SENSITIVE_HEADER_SUBSTRINGS.some((s) => lower.includes(s))) return true;
  if (lower === 'api-key' || lower === 'apikey') return true;
  if (isIdempotencyKeyHeader(lower)) return false;
  return lower.endsWith('-key') || lower.endsWith('_key');
}

export function redactHeaders(
  headers: Record<string, string> | Headers | [string, string][],
  customRules: CustomRedactionRule[] = [],
): Record<string, string> {
  const entries: [string, string][] = Array.isArray(headers)
    ? headers
    : headers instanceof Headers
      ? [...headers.entries()]
      : Object.entries(headers);

  const out: Record<string, string> = {};
  for (const [k, v] of entries) {
    if (isSensitiveHeaderName(k)) {
      out[k] = REDACTED;
    } else if (HEADER_URL_NAMES.has(k.toLowerCase())) {
      out[k] = redactUrl(String(v), customRules);
    } else {
      out[k] = redactText(String(v), customRules);
    }
  }
  return out;
}

function namedFieldIsSensitive(obj: Record<string, unknown>): boolean {
  for (const field of ['name', 'key', 'field'] as const) {
    const v = obj[field];
    if (typeof v === 'string' && isSensitiveKey(v)) return true;
  }
  return false;
}

function redactValue(key: string, value: unknown, custom: CustomRedactionRule[]): unknown {
  if (isSensitiveKey(key)) return REDACTED;
  if (typeof value === 'string') return redactText(value, custom);
  if (Array.isArray(value))
    return value.map((v, i) => redactValue(String(i), v, custom));
  if (value && typeof value === 'object')
    return redactJsonObject(value as Record<string, unknown>, custom);
  return value;
}

export function redactJsonObject(
  obj: Record<string, unknown>,
  customRules: CustomRedactionRule[] = [],
): Record<string, unknown> {
  const hideValue = namedFieldIsSensitive(obj);
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (hideValue && k === 'value') {
      out[k] = REDACTED;
    } else {
      out[k] = redactValue(k, v, customRules);
    }
  }
  return out;
}

export function redactJsonString(
  raw: string,
  customRules: CustomRedactionRule[] = [],
): string {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return JSON.stringify(
        redactJsonObject(parsed as Record<string, unknown>, customRules),
      );
    }
    if (Array.isArray(parsed)) {
      return JSON.stringify(
        parsed.map((v, i) => redactValue(String(i), v, customRules)),
      );
    }
  } catch {
    // fall through
  }
  return redactText(raw, customRules);
}

function looksLikeForm(raw: string): boolean {
  if (!raw || raw.includes('{') || /\s/.test(raw) || !raw.includes('=')) {
    return false;
  }
  return /^[^=&]+=[^&]*(?:&[^=&]+=[^&]*)*$/.test(raw);
}

function decodeRedacted(text: string): string {
  return text.replace(/%5BREDACTED%5D/gi, REDACTED);
}

/** Redact `a=1&b=2` while keeping repeated keys and order. */
export function redactParamString(
  raw: string,
  customRules: CustomRedactionRule[] = [],
): string {
  const params = new URLSearchParams(raw);
  const out = new URLSearchParams();
  for (const [k, v] of params.entries()) {
    out.append(k, isSensitiveKey(k) ? REDACTED : redactText(v, customRules));
  }
  return decodeRedacted(out.toString());
}

function redactFormBody(
  raw: string,
  customRules: CustomRedactionRule[],
): string {
  return redactParamString(raw, customRules);
}

function decodeBase64Utf8(raw: string): string | null {
  try {
    const bin = atob(raw.replace(/\s/g, ''));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    if (bytes.includes(0)) return null;
    return new TextDecoder().decode(bytes);
  } catch {
    return null;
  }
}

function encodeBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function redactMultipart(raw: string, customRules: CustomRedactionRule[]): string {
  return raw.replace(
    /(Content-Disposition:[^\n]*\bname="([^"]+)"[^\n]*\r?\n(?:Content-Type:[^\n]*\r?\n)?\r?\n)([\s\S]*?)(?=\r?\n--)/gi,
    (full, head: string, name: string, value: string) => {
      if (isSensitiveKey(name)) return `${head}${REDACTED}`;
      return `${head}${redactText(value, customRules)}`;
    },
  );
}

/** Redact a captured request/response body using its Content-Type when known. */
export function redactBody(
  raw: string,
  contentType: string | undefined,
  customRules: CustomRedactionRule[] = [],
  encoding?: 'base64',
): string {
  if (encoding === 'base64') {
    const decoded = decodeBase64Utf8(raw);
    if (decoded == null) return raw;
    const redacted = redactBody(decoded, contentType, customRules);
    return redacted === decoded ? raw : encodeBase64Utf8(redacted);
  }
  const mime = (contentType ?? '').toLowerCase().split(';')[0]!.trim();
  if (mime === 'multipart/form-data' || /^--+[^\n]+\r?\nContent-Disposition:/i.test(raw)) {
    return redactMultipart(raw, customRules);
  }
  if (
    mime === 'application/x-www-form-urlencoded' ||
    (!mime && looksLikeForm(raw))
  ) {
    return redactFormBody(raw, customRules);
  }
  return redactJsonString(raw, customRules);
}

const ABS_URL_RE = /https?:\/\/[^\s"'<>]+/gi;
const PATH_QUERY_RE = /(^|[\s"'<(])(\/[^\s"'<>]*\?[^\s"'<>]+)/g;
const QUOTED_PAIR_RE = /"([^"]+)"\s*:\s*"([^"]*)"/g;
const BARE_PAIR_RE =
  /(^|[^A-Za-z0-9_])([A-Za-z][A-Za-z0-9_.-]*)=([^\s&"'<>]+)/g;

/** Redact console args, stacks and failed-request lines. */
export function redactConsoleArg(
  input: string,
  customRules: CustomRedactionRule[] = [],
): string {
  if (!input) return input;
  let t = input;
  const trimmed = t.trim();
  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (parsed && typeof parsed === 'object') {
        t = redactJsonString(trimmed, customRules);
      }
    } catch {
      // truncated or invalid JSON: fall through to text rules
    }
  }
  t = t.replace(ABS_URL_RE, (url) => redactUrl(url, customRules));
  t = t.replace(PATH_QUERY_RE, (_m, lead: string, path: string) => {
    return lead + redactUrl(path, customRules);
  });
  t = t.replace(QUOTED_PAIR_RE, (m, key: string) =>
    isSensitiveKey(key) ? `"${key}":"${REDACTED}"` : m,
  );
  t = t.replace(BARE_PAIR_RE, (m, lead: string, key: string) =>
    isSensitiveKey(key) ? `${lead}${key}=${REDACTED}` : m,
  );
  return redactText(t, customRules);
}

export function redactUrl(
  url: string,
  customRules: CustomRedactionRule[] = [],
): string {
  try {
    const u = new URL(url, 'https://example.invalid');
    const pairs = [...u.searchParams.entries()];
    u.search = '';
    for (const [key, value] of pairs) {
      u.searchParams.append(
        key,
        isSensitiveKey(key) ? REDACTED : redactText(value, customRules),
      );
    }
    if (u.password) u.password = REDACTED;
    u.pathname = u.pathname
      .split('/')
      .map((part) => {
        if (!part) return part;
        if (JWT_RE.test(part)) {
          JWT_RE.lastIndex = 0;
          return REDACTED;
        }
        JWT_RE.lastIndex = 0;
        return redactText(part, customRules);
      })
      .join('/');
    const hash = u.hash.startsWith('#') ? u.hash.slice(1) : u.hash;
    if (hash.includes('=')) {
      u.hash = redactParamString(hash, customRules);
    } else if (hash) {
      u.hash = redactText(hash, customRules);
    }
    let out = u.href;
    if (url.startsWith('/') || !/^https?:/i.test(url)) {
      out = u.pathname + u.search + u.hash;
    }
    // The host and path stay. Userinfo, query values and hash params are secrets.
    return decodeRedacted(out);
  } catch {
    return redactText(url, customRules);
  }
}
