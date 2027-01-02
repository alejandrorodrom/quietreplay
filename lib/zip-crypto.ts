/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

const MAGIC = new TextEncoder().encode('QRZIP1');
const PBKDF2_ITERS = 210_000;

function toBuf(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function deriveKey(
  passphrase: string,
  salt: Uint8Array,
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toBuf(salt),
      iterations: PBKDF2_ITERS,
      hash: 'SHA-256',
    },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** Optional passphrase wrap for a share copy. Format: MAGIC | salt | iv | ciphertext. */
export async function encryptZipBytes(
  plain: Uint8Array,
  passphrase: string,
): Promise<Uint8Array> {
  if (!passphrase) throw new Error('passphrase');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: toBuf(iv) },
      key,
      toBuf(plain),
    ),
  );
  const out = new Uint8Array(MAGIC.length + salt.length + iv.length + cipher.length);
  out.set(MAGIC, 0);
  out.set(salt, MAGIC.length);
  out.set(iv, MAGIC.length + salt.length);
  out.set(cipher, MAGIC.length + salt.length + iv.length);
  return out;
}

export async function decryptZipBytes(
  packed: Uint8Array,
  passphrase: string,
): Promise<Uint8Array> {
  if (packed.length < MAGIC.length + 16 + 12 + 16) throw new Error('short');
  for (let i = 0; i < MAGIC.length; i++) {
    if (packed[i] !== MAGIC[i]) throw new Error('magic');
  }
  const salt = packed.slice(MAGIC.length, MAGIC.length + 16);
  const iv = packed.slice(MAGIC.length + 16, MAGIC.length + 28);
  const cipher = packed.slice(MAGIC.length + 28);
  const key = await deriveKey(passphrase, salt);
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toBuf(iv) },
    key,
    toBuf(cipher),
  );
  return new Uint8Array(plain);
}

export function looksEncryptedZip(bytes: Uint8Array): boolean {
  if (bytes.length < MAGIC.length) return false;
  for (let i = 0; i < MAGIC.length; i++) {
    if (bytes[i] !== MAGIC[i]) return false;
  }
  return true;
}
