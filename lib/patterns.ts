/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

/** Built-in redaction patterns — applied only when obfuscation is enabled. */

export const SENSITIVE_HEADER_NAMES = new Set([
  'authorization',
  'cookie',
  'set-cookie',
  'proxy-authorization',
  'x-api-key',
]);

export const SENSITIVE_HEADER_SUBSTRINGS = [
  'token',
  'secret',
  'session',
  'auth',
  'csrf',
  'signature',
  'otp',
  'credential',
];

export const SENSITIVE_KEY_RE =
  /pass(word)?|pwd|secret|token|api[-_]?key|auth|session|jwt|otp|pin|cvv|card|csrf|xsrf|dni|documento|saml/i;

/**
 * Extra query/form names matched as whole words so `postcode`, `zipcode`,
 * `status_code` and bare `k` stay visible. `code`/`state`/`key` are OAuth and
 * API-key parameters; they also appear as innocuous app fields.
 */
const SENSITIVE_KEY_WORDS = new Set([
  'code',
  'state',
  'key',
  'sig',
  'signature',
  'credential',
  'credentials',
  'assertion',
  'ticket',
]);

const SENSITIVE_KEY_ALLOWLIST = new Set([
  'postcode',
  'zipcode',
  'zip_code',
  'postalcode',
  'postal_code',
  'statuscode',
  'status_code',
  'errorcode',
  'error_code',
  'countrycode',
  'country_code',
  'httpcode',
  'http_code',
  'responsecode',
  'response_code',
  'reasoncode',
  'reason_code',
  'keycode',
  'key_code',
  'tokentype',
  'token_type',
]);

function normalizeKeyName(key: string): string {
  return key.trim().toLowerCase().replace(/-/g, '_');
}

function keyWords(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .map((w) => w.toLowerCase())
    .filter(Boolean);
}

/** True when a JSON, query or form field name should hide its value. */
export function isSensitiveKey(key: string): boolean {
  if (!key) return false;
  const folded = key.replace(/[\uFF01-\uFF5E]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0xfee0),
  );
  if (folded !== key) return isSensitiveKey(folded);
  const early = normalizeKeyName(key);
  if (
    SENSITIVE_KEY_ALLOWLIST.has(early) ||
    SENSITIVE_KEY_ALLOWLIST.has(early.replace(/_/g, ''))
  ) {
    return false;
  }
  if (SENSITIVE_KEY_RE.test(key)) return true;
  const norm = normalizeKeyName(key);
  if (
    SENSITIVE_KEY_ALLOWLIST.has(norm) ||
    SENSITIVE_KEY_ALLOWLIST.has(norm.replace(/_/g, ''))
  ) {
    return false;
  }
  if (keyWords(key).some((w) => SENSITIVE_KEY_WORDS.has(w))) return true;
  return isConfidentialDocKey(key);
}

/**
 * Names of confidential identity, tax, bank and social-security documents.
 * A value is hidden when it sits next to one of these labels or field names.
 * Short tokens match only as a whole word.
 */
export const CONFIDENTIAL_DOC_LABELS = [
  'dni',
  'dnie',
  'nie',
  'nif',
  'cif',
  'tie',
  'cedula',
  'cédula',
  'cc',
  'ci',
  'dui',
  'dpi',
  'curp',
  'ine',
  'rg',
  'documento de identidad',
  'national id',
  'identity card',
  'passport',
  'pasaporte',
  'passaporte',
  'driver license',
  'driving licence',
  'licencia de conducir',
  'cnh',
  'ruc',
  'rut',
  'rfc',
  'nit',
  'cuit',
  'cuil',
  'cpf',
  'cnpj',
  'ssn',
  'sin',
  'tin',
  'ein',
  'itin',
  'nino',
  'vat',
  'iva',
  'gst',
  'tfn',
  'pesel',
  'cnp',
  'codice fiscale',
  'bsn',
  'hetu',
  'pps',
  'aadhaar',
  'pan',
  'iban',
  'swift',
  'bic',
  'clabe',
  'cci',
  'cbu',
  'cvu',
  'routing',
  'aba',
  'sort code',
  'account number',
  'numero de cuenta',
  'número de cuenta',
  'nhs',
  'nss',
  'imss',
  'nuss',
  'seguro social',
  'social security',
] as const;

function foldDocLabel(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CONFIDENTIAL_DOC_SET = new Set(
  CONFIDENTIAL_DOC_LABELS.map((label) => foldDocLabel(label)),
);

export function isConfidentialDocKey(key: string): boolean {
  if (!key) return false;
  const folded = foldDocLabel(key);
  if (CONFIDENTIAL_DOC_SET.has(folded)) return true;
  const compact = folded.replace(/\s+/g, '');
  if (CONFIDENTIAL_DOC_SET.has(compact)) return true;
  return keyWords(key).some((word) => CONFIDENTIAL_DOC_SET.has(foldDocLabel(word)));
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const CONFIDENTIAL_LABEL_ALT = [
  ...new Set(
    CONFIDENTIAL_DOC_LABELS.flatMap((label) => [
      label.toLowerCase(),
      foldDocLabel(label),
    ]),
  ),
]
  .sort((a, b) => b.length - a.length)
  .map((label) => escapeRegExp(label).replace(/ /g, '[\\s_-]+'))
  .join('|');

/** Label plus a nearby identifier. Bare numbers without a label stay visible. */
export const CONFIDENTIAL_LABELED_RE = new RegExp(
  `(?<![\\p{L}\\p{N}_])(?:${CONFIDENTIAL_LABEL_ALT})(?![\\p{L}\\p{N}_])\\s*[:#-]?\\s*[A-Za-z0-9][A-Za-z0-9./_-]{3,32}`,
  'giu',
);

export const JWT_RE =
  /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g;

export const BEARER_RE = /\bBearer\s+[A-Za-z0-9\-._~+/]+=*/gi;

export const BASIC_AUTH_RE = /\bBasic\s+[A-Za-z0-9+/]+=*/gi;

export const AWS_KEY_RE = /\bAKIA[0-9A-Z]{16}\b/g;

export const PEM_RE =
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g;

export const USERINFO_URL_RE = /\/\/([^/\s:@]+):([^/\s@]+)@/g;

export const EMAIL_RE =
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

export const IPV4_RE =
  /\b(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\b/g;

/** At least four groups, so a clock time (23:12:36) is not an address. */
export const IPV6_RE =
  /\b(?:[A-Fa-f0-9]{1,4}:){3,7}[A-Fa-f0-9]{1,4}\b/g;

/** Phones with a + or a separator. A bare digit string is an id, not a phone. */
export const PHONE_RE =
  /(?<![A-Za-z0-9])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\d{2,4}[\s.-])\d{3}[\s.-]\d{4}(?![A-Za-z0-9])/g;

/** UK (+44) and Brazil (+55) numbers written with a country code. */
export const INTL_PHONE_RE =
  /(?<![A-Za-z0-9])\+(?:44|55)[\s.-]?\d{2,3}[\s.-]?\d{4,5}[\s.-]?\d{4}(?![A-Za-z0-9])/g;

/** Peru mobiles: 9 digits starting with 9, optional +51. */
export const PE_PHONE_RE =
  /(?<![A-Za-z0-9])(?:\+?51[\s.-]?)?9\d{2}[\s.-]?\d{3}[\s.-]?\d{3}(?![A-Za-z0-9])/g;

/** Peru DNI next to its label, so a bare 8-digit id is left alone. */
export const PE_DNI_RE =
  /\b(?:dni|documento(?:\s+de\s+identidad)?)\s*[:#-]?\s*\d{8}\b/gi;

/**
 * Unlabeled 8-digit DNI. Dates such as 20261126 stay visible because they
 * start with 19 or 20.
 */
export const PE_DNI_BARE_RE = /\b(?!(?:19|20)\d{6})\d{8}\b/g;

export const CARD_CANDIDATE_RE =
  /\b(?:\d[ -]*?){13,19}\b/g;

/** Peru RUC next to its label, so a bare 11-digit id is left alone. */
export const PE_RUC_RE =
  /\b(?:ruc)\s*[:#-]?\s*(?:10|15|16|17|20)\d{9}\b/gi;

/** Brazil CPF with punctuation, so a bare 11-digit id is left alone. */
export const BR_CPF_RE = /\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g;

/** Brazil CPF next to its label, including an unpunctuated 11-digit value. */
export const BR_CPF_LABELED_RE =
  /\bcpf\s*[:#-]?\s*\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/gi;

/** IBAN: country code, check digits, then 11–30 alphanumerics, optional spaces. */
export const IBAN_RE =
  /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]){11,30}\b/g;

export const GRAPHQL_SENSITIVE_ARG_RE =
  /\b(password|passwd|pwd|secret|token|api[_-]?key|authorization|otp|pin)\s*:\s*("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,)}]+)/gi;

export const REDACTED = '[REDACTED]';

export function luhnValid(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = digits.charCodeAt(i) - 48;
    if (n < 0 || n > 9) return false;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return sum % 10 === 0;
}

/** ISO 13616 check: rearranged IBAN mod 97 must equal 1. */
export function ibanValid(raw: string): boolean {
  const compact = raw.replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(compact)) return false;
  const rearranged = compact.slice(4) + compact.slice(0, 4);
  let expanded = '';
  for (const ch of rearranged) {
    const code = ch.charCodeAt(0);
    expanded += code >= 65 && code <= 90 ? String(code - 55) : ch;
  }
  let rest = 0;
  for (const digit of expanded) {
    rest = (rest * 10 + (digit.charCodeAt(0) - 48)) % 97;
  }
  return rest === 1;
}

export function highEntropy(s: string): boolean {
  if (s.length < 32) return false;
  if (!/^[A-Za-z0-9+/=_\-.]+$/.test(s)) return false;
  const unique = new Set(s).size;
  return unique / s.length > 0.45;
}
