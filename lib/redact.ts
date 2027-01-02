/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import {
  AWS_KEY_RE,
  BASIC_AUTH_RE,
  BEARER_RE,
  CARD_CANDIDATE_RE,
  EMAIL_RE,
  highEntropy,
  IPV4_RE,
  IPV6_RE,
  isSensitiveKey,
  JWT_RE,
  luhnValid,
  BR_CPF_LABELED_RE,
  BR_CPF_RE,
  GRAPHQL_SENSITIVE_ARG_RE,
  IBAN_RE,
  ibanValid,
  INTL_PHONE_RE,
  PE_DNI_BARE_RE,
  PE_DNI_RE,
  PE_PHONE_RE,
  PE_RUC_RE,
  CONFIDENTIAL_LABELED_RE,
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

function looksLikeHashToken(token: string): boolean {
  if (/^[A-Fa-f0-9]{40,64}$/.test(token)) return true;
  if (/^[A-Za-z0-9+/]{43}=$/.test(token) || /^[A-Za-z0-9+/]{44}$/.test(token)) {
    return true;
  }
  return false;
}

function redactHighEntropyTokens(text: string): string {
  // Dots and slashes stay out of the token so a URL is not one secret.
  // 40+ skips request ids and UUIDs, which are not passwords.
  return text.replace(/\b[A-Za-z0-9+_=]{40,}\b/g, (m) => {
    if (m.includes('REDACTED')) return REDACTED;
    if (looksLikeHashToken(m)) return m;
    if (/^[A-Za-z0-9]{8,20}$/.test(m) && /[A-Z]/.test(m) && /\d/.test(m)) {
      return m;
    }
    return highEntropy(m) ? REDACTED : m;
  });
}

function foldFullwidth(text: string): string {
  return text
    .replace(/[\uFF01-\uFF5E]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
    )
    .replace(/\u3000/g, ' ')
    .replace(/[\u201C\u201D\uFF02]/g, '"')
    .replace(/[\u2018\u2019]/g, "'");
}

function maybeInflateSaml(decoded: string): string | null {
  if (decoded.includes('<') || /SAML/i.test(decoded)) return decoded;
  return null;
}

function looksBinaryText(text: string): boolean {
  let bad = 0;
  const n = Math.min(text.length, 64);
  for (let i = 0; i < n; i++) {
    const c = text.charCodeAt(i);
    if (c < 9 || (c > 13 && c < 32)) bad++;
  }
  return n > 0 && bad > 2;
}

function redactBase64Payload(text: string, customRules: CustomRedactionRule[]): string {
  return text.replace(/\b[A-Za-z0-9+/]{8,}={0,2}\b/g, (m) => {
    if (m.length < 16 && !/[+/=]/.test(m)) return m;
    const decoded = decodeBase64Utf8(m);
    if (decoded == null) {
      if ((/SAML/i.test(text) && m.length >= 16) || m.length >= 64) {
        return REDACTED;
      }
      return m;
    }
    if (m.length >= 64 && looksBinaryText(decoded)) return REDACTED;
    const inflated = maybeInflateSaml(decoded) ?? decoded;
    const trimmed = inflated.trim();
    if (
      !(
        trimmed.startsWith('{') ||
        trimmed.startsWith('[') ||
        trimmed.startsWith('<') ||
        /SAML|password|token/i.test(trimmed)
      )
    ) {
      return m;
    }
    const redacted = redactBody(
      inflated,
      trimmed.startsWith('<') ? 'application/xml' : undefined,
      customRules,
    );
    if (redacted === inflated) {
      if (/SAML|password|token/i.test(trimmed) || trimmed.startsWith('{')) {
        return REDACTED;
      }
      return m;
    }
    return encodeBase64Utf8(redacted);
  });
}

/** Redact free-form text (URLs, bodies, console args, etc.). */
export function redactText(
  input: string,
  customRules: CustomRedactionRule[] = [],
): string {
  if (!input) return input;
  let t = foldFullwidth(input);
  t = t.replace(
    /(^|[^A-Za-z0-9_])([A-Za-z][A-Za-z0-9_.-]*)=([^\s&"'<>]+)/g,
    (m, lead: string, key: string) =>
      isSensitiveKey(key) ? `${lead}${key}=${REDACTED}` : m,
  );
  t = t.replace(PEM_RE, REDACTED);
  t = t.replace(JWT_RE, REDACTED);
  t = t.replace(BEARER_RE, `Bearer ${REDACTED}`);
  t = t.replace(BASIC_AUTH_RE, `Basic ${REDACTED}`);
  t = t.replace(AWS_KEY_RE, REDACTED);
  t = t.replace(USERINFO_URL_RE, `//$1:${REDACTED}@`);
  t = t.replace(EMAIL_RE, REDACTED);
  t = redactCards(t);
  t = t.replace(PHONE_RE, REDACTED);
  t = t.replace(INTL_PHONE_RE, REDACTED);
  t = t.replace(PE_PHONE_RE, REDACTED);
  t = t.replace(PE_DNI_RE, REDACTED);
  t = t.replace(PE_DNI_BARE_RE, REDACTED);
  t = t.replace(PE_RUC_RE, REDACTED);
  t = t.replace(BR_CPF_LABELED_RE, REDACTED);
  t = t.replace(BR_CPF_RE, REDACTED);
  t = t.replace(IBAN_RE, (m) => (ibanValid(m) ? REDACTED : m));
  t = t.replace(CONFIDENTIAL_LABELED_RE, (match) => {
    const label = match.replace(/[:#-]?\s*[A-Za-z0-9][A-Za-z0-9./_-]{3,32}$/u, '');
    return `${label}${REDACTED}`;
  });
  t = t.replace(/\[REDACTED\]=+/g, REDACTED);
  if (t.includes('(')) {
    t = t.replace(
      GRAPHQL_SENSITIVE_ARG_RE,
      (_m, key: string) => `${key}: "${REDACTED}"`,
    );
  }
  t = t.replace(IPV4_RE, REDACTED);
  t = t.replace(IPV6_RE, REDACTED);
  t = redactBase64Payload(t, customRules);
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
  if (isSensitiveKey(key) || isSensitiveKey(foldFullwidth(key))) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const nested = value as Record<string, unknown>;
      if ('value' in nested) {
        return { ...redactJsonObject(nested, custom), value: REDACTED };
      }
    }
    return REDACTED;
  }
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
  const folded = foldFullwidth(raw);
  try {
    const parsed = JSON.parse(folded) as unknown;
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
  return redactText(folded, customRules);
}

function looksLikeXml(raw: string, mime: string): boolean {
  if (mime.includes('xml') || mime === 'application/soap+xml') return true;
  const trimmed = raw.trim();
  return trimmed.startsWith('<') && trimmed.includes('>');
}

function redactXmlAttrs(attrs: string, customRules: CustomRedactionRule[]): string {
  return attrs.replace(
    /([A-Za-z_:][\w:.-]*)\s*=\s*("([^"]*)"|'([^']*)')/g,
    (full, name: string, quoted: string, dq: string | undefined, sq: string | undefined) => {
      const local = name.includes(':') ? name.slice(name.indexOf(':') + 1) : name;
      const value = dq ?? sq ?? '';
      const hide = isSensitiveKey(local) || isSensitiveKey(name);
      const next = hide ? REDACTED : redactText(value, customRules);
      const quote = quoted.startsWith("'") ? "'" : '"';
      return `${name}=${quote}${next}${quote}`;
    },
  );
}

function localTag(tag: string): string {
  return tag.includes(':') ? tag.slice(tag.indexOf(':') + 1) : tag;
}

function findMatchingClose(xml: string, tag: string, from: number): number {
  const openRe = new RegExp(`<${tag}(?=[\\s>/])`, 'gi');
  const closeRe = new RegExp(`</${tag}\\s*>`, 'gi');
  let depth = 1;
  let i = from;
  while (i < xml.length && depth > 0) {
    openRe.lastIndex = i;
    closeRe.lastIndex = i;
    const nextOpen = openRe.exec(xml);
    const nextClose = closeRe.exec(xml);
    if (!nextClose) return -1;
    if (nextOpen && nextOpen.index < nextClose.index) {
      depth++;
      i = nextOpen.index + 1;
    } else {
      depth--;
      if (depth === 0) return nextClose.index;
      i = nextClose.index + 1;
    }
  }
  return -1;
}

function redactSensitiveXmlBlocks(raw: string): string {
  const openRe = /<([A-Za-z_][\w:.-]*)(\s[^>]*)?>/g;
  let out = '';
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = openRe.exec(raw))) {
    const tag = match[1]!;
    if (!(isSensitiveKey(localTag(tag)) || isSensitiveKey(tag))) continue;
    const innerStart = match.index + match[0].length;
    const closeAt = findMatchingClose(raw, tag, innerStart);
    if (closeAt < 0) continue;
    out += raw.slice(cursor, innerStart) + REDACTED;
    const closeTag = raw.slice(closeAt).match(/^<\/[^>]+>/)?.[0] ?? `</${tag}>`;
    out += closeTag;
    cursor = closeAt + closeTag.length;
    openRe.lastIndex = cursor;
  }
  out += raw.slice(cursor);
  return out;
}

function redactXml(raw: string, customRules: CustomRedactionRule[]): string {
  let out = raw.replace(
    /<([A-Za-z_][\w:.-]*)(\s[^>]*)>/g,
    (full, tag: string, attrs: string) => {
      if (full.startsWith('</') || full.startsWith('<!')) return full;
      return `<${tag}${redactXmlAttrs(attrs, customRules)}>`;
    },
  );
  out = redactSensitiveXmlBlocks(out);
  out = out.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (_full, inner: string) => {
    const trimmed = foldFullwidth(inner).trim();
    let redacted =
      (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
      (trimmed.startsWith('[') && trimmed.endsWith(']'))
        ? redactJsonString(inner, customRules)
        : redactText(inner, customRules);
    redacted = redacted.replace(/\{[\s\S]*\}|\[[\s\S]*\]/g, (chunk) =>
      redactJsonString(chunk, customRules),
    );
    return `<![CDATA[${redacted}]]>`;
  });
  let prev = '';
  while (prev !== out) {
    prev = out;
    out = out.replace(
      /<([A-Za-z_][\w:.-]*)(\s[^>]*)?>([^<]*)<\/\1>/g,
      (_full, tag: string, attrs: string | undefined, inner: string) => {
        return `<${tag}${attrs ?? ''}>${redactText(inner, customRules)}</${tag}>`;
      },
    );
  }
  return out;
}

function looksLikeForm(raw: string): boolean {
  const folded = foldFullwidth(raw);
  if (!folded || folded.includes('{') || !folded.includes('=')) {
    return false;
  }
  const compact = folded.replace(/\s+/g, '');
  return /^[^=&]+=[^&]*(?:&[^=&]+=[^&]*)*$/.test(compact);
}

function decodeRedacted(text: string): string {
  return text.replace(/%5BREDACTED%5D/gi, REDACTED);
}

/** Redact `a=1&b=2` while keeping repeated keys and order. */
export function redactParamString(
  raw: string,
  customRules: CustomRedactionRule[] = [],
): string {
  const folded = foldFullwidth(raw);
  const params = new URLSearchParams(folded);
  const out = new URLSearchParams();
  for (const [k, v] of params.entries()) {
    const key = foldFullwidth(k);
    const decoded = decodeRepeated(foldFullwidth(v).replace(/ /g, '+'));
    const hide =
      isSensitiveKey(key) || isSensitiveKey(decodeRepeated(key));
    out.append(k, hide ? REDACTED : redactNestedValue(decoded, customRules));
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
    const bin = atob(raw.replace(/ /g, '+').replace(/[\r\n\t]/g, ''));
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
  const folded = foldFullwidth(raw);
  if (mime === 'multipart/form-data' || /^--+[^\n]+\r?\nContent-Disposition:/i.test(folded)) {
    return redactMultipart(folded, customRules);
  }
  if (
    mime === 'application/x-www-form-urlencoded' ||
    (!mime && looksLikeForm(folded))
  ) {
    return redactFormBody(folded, customRules);
  }
  if (looksLikeXml(raw, mime)) {
    return redactXml(raw, customRules);
  }
  return redactJsonString(raw, customRules);
}

const ABS_URL_RE = /https?:\/\/[^\s"'<>]+/gi;
const PATH_QUERY_RE = /(^|[\s"'<(])(\/[^\s"'<>]*\?[^\s"'<>]+)/g;
const QUOTED_PAIR_RE = /"([^"]+)"\s*:\s*"([^"]*)"/g;
const BARE_PAIR_RE =
  /(^|[^A-Za-z0-9_])([A-Za-z][A-Za-z0-9_.-]*)=([^\s&"'<>]+)/g;
const COLON_PAIR_RE =
  /(^|[^A-Za-z0-9_])([A-Za-z][A-Za-z0-9_.-]*):\s*((?:(?:Basic|Bearer)\s+)?[^\s"'<>]+)/gi;

/** Redact console args, stacks and failed-request lines. */
export function redactConsoleArg(
  input: string,
  customRules: CustomRedactionRule[] = [],
): string {
  if (!input) return input;
  let t = input;
  t = t.replace(BEARER_RE, `Bearer ${REDACTED}`);
  t = t.replace(BASIC_AUTH_RE, `Basic ${REDACTED}`);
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
  t = foldFullwidth(t);
  for (let i = 0; i < 3; i++) {
    t = t.replace(ABS_URL_RE, (url) => redactUrl(url, customRules));
    t = t.replace(PATH_QUERY_RE, (_m, lead: string, path: string) => {
      return lead + redactUrl(path, customRules);
    });
    t = t.replace(
      /(^|[\s"'<(])([A-Za-z][A-Za-z0-9_.-]*)=([^\s"'<>]+)/g,
      (full, lead: string, key: string, value: string) => {
        if (!/%[0-9A-Fa-f]{2}/.test(value) && !value.includes('%')) return full;
        const decoded = decodeRepeated(value);
        if (decoded === value) return full;
        if (decoded.startsWith('/') || decoded.includes('?') || decoded.includes('=')) {
          const hidden = decoded.startsWith('http')
            ? redactUrl(decoded, customRules)
            : redactUrl(decoded.startsWith('/') ? decoded : `/${decoded}`, customRules);
          return `${lead}${key}=${hidden}`;
        }
        return full;
      },
    );
    const decoded = decodeRepeated(t);
    if (decoded === t) break;
    t = decoded;
  }
  t = t.replace(QUOTED_PAIR_RE, (m, key: string) =>
    isSensitiveKey(key) ? `"${key}":"${REDACTED}"` : m,
  );
  t = t.replace(BARE_PAIR_RE, (m, lead: string, key: string) =>
    isSensitiveKey(key) || isSensitiveKey(foldFullwidth(key))
      ? `${lead}${key}=${REDACTED}`
      : m,
  );
  t = t.replace(COLON_PAIR_RE, (m, lead: string, key: string) =>
    isSensitiveKey(key) ? `${lead}${key}: ${REDACTED}` : m,
  );
  return redactText(t, customRules);
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function decodeRepeated(value: string): string {
  let current = value;
  for (let i = 0; i < 4; i++) {
    if (!/%[0-9A-Fa-f]{2}/.test(current)) break;
    const next = decodeURIComponentSafe(current);
    if (next === current) break;
    current = next;
  }
  return current;
}

function redactNestedValue(
  value: string,
  customRules: CustomRedactionRule[],
): string {
  if (/^https?:\/\//i.test(value) || (value.includes('?') && value.includes('='))) {
    return redactUrl(value, customRules);
  }
  const asB64Early = decodeBase64Utf8(value.replace(/ /g, '+'));
  if (
    asB64Early &&
    (asB64Early.trim().startsWith('{') ||
      asB64Early.trim().startsWith('[') ||
      asB64Early.trim().startsWith('<') ||
      /SAML|password|token/i.test(asB64Early))
  ) {
    const redacted = redactBody(
      asB64Early,
      asB64Early.trim().startsWith('<') ? 'application/xml' : undefined,
      customRules,
    );
    if (redacted !== asB64Early) return encodeBase64Utf8(redacted);
    return REDACTED;
  }
  if (/^[A-Za-z][A-Za-z0-9_.-]*=/.test(value) && /(?:^|&)[A-Za-z][A-Za-z0-9_.-]*=/.test(value)) {
    return redactParamString(value, customRules);
  }
  if (/%[0-9A-Fa-f]{2}/.test(value)) {
    const decoded = decodeRepeated(value);
    if (decoded !== value) return redactNestedValue(decoded, customRules);
  }
  return redactText(value, customRules);
}

export function redactUrl(
  url: string,
  customRules: CustomRedactionRule[] = [],
): string {
  try {
    const folded = foldFullwidth(url);
    const u = new URL(folded, 'https://example.invalid');
    const pairs = [...u.searchParams.entries()];
    u.search = '';
    for (const [key, value] of pairs) {
      const decoded = decodeRepeated(value);
      const hide =
        isSensitiveKey(key) ||
        isSensitiveKey(decodeRepeated(key)) ||
        isSensitiveKey(foldFullwidth(key));
      u.searchParams.append(
        key,
        hide ? REDACTED : redactNestedValue(decoded, customRules),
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
    if (folded.startsWith('/') || !/^https?:/i.test(folded)) {
      out = u.pathname + u.search + u.hash;
    }
    // The host and path stay. Userinfo, query values and hash params are secrets.
    return decodeRedacted(out);
  } catch {
    return redactText(url, customRules);
  }
}
