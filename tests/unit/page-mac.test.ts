/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { describe, expect, it } from 'vitest';
import {
  pageEventChannel,
  signPagePayload,
  verifyPagePayload,
} from '../../lib/page-mac';

describe('page event signatures', () => {
  it('accepts a matching MAC and rejects a forged body', async () => {
    const secret = 'a'.repeat(32);
    const body = JSON.stringify({
      kind: 'network',
      url: 'https://example.com/api/FORGED-BY-PAGE',
    });
    const mac = await signPagePayload(secret, body);
    expect(await verifyPagePayload(secret, body, mac)).toBe(true);
    expect(
      await verifyPagePayload(
        secret,
        JSON.stringify({ kind: 'network', url: 'https://evil.test' }),
        mac,
      ),
    ).toBe(false);
    expect(pageEventChannel('sessionchannel01')).toBe('qr-sessionchannel01');
    expect(pageEventChannel('sessionchannel01')).not.toBe(
      `qr-page-${secret.slice(0, 16)}`,
    );
  });
});
