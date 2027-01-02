/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

/** HMAC-SHA-256 so MAIN notes can be checked without a page-visible port. */

function toHex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
}

/** Channel id is independent of the HMAC secret so the event name leaks no key material. */
export function pageEventChannel(channelId: string): string {
  const cleaned = channelId.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
  return `qr-${cleaned || 'page'}`;
}

export async function signPagePayload(
  secret: string,
  body: string,
): Promise<string> {
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(body),
  );
  return toHex(sig);
}

export async function verifyPagePayload(
  secret: string,
  body: string,
  mac: string,
): Promise<boolean> {
  if (!secret || !mac) return false;
  const expected = await signPagePayload(secret, body);
  if (expected.length !== mac.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) {
    diff |= expected.charCodeAt(i) ^ mac.charCodeAt(i);
  }
  return diff === 0;
}
