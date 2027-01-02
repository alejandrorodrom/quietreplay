/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { nowMs } from '../../lib/clock';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('nowMs', () => {
  it('uses performance.timeOrigin when it is available', () => {
    vi.stubGlobal('performance', {
      timeOrigin: 1_000,
      now: () => 25,
    });
    expect(nowMs()).toBe(1_025);
  });

  it('falls back to Date.now when performance is missing or throws', () => {
    vi.stubGlobal('performance', undefined);
    const before = Date.now();
    expect(nowMs()).toBeGreaterThanOrEqual(before);
    vi.stubGlobal('performance', {
      get timeOrigin() {
        throw new Error('blocked');
      },
      now: () => 1,
    });
    expect(nowMs()).toBeGreaterThanOrEqual(before);
  });
});
