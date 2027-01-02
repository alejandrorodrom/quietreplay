/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();

vi.stubGlobal('chrome', {
  storage: {
    managed: {
      get() {
        return new Promise(() => undefined);
      },
    },
    local: {
      async get(key: string) {
        if (!store.has(key)) return {};
        return { [key]: store.get(key) };
      },
      async set(obj: Record<string, unknown>) {
        for (const [k, v] of Object.entries(obj)) store.set(k, v);
      },
    },
  },
  i18n: {
    getUILanguage: () => 'en-US',
  },
});

import { loadSettings } from '../../lib/settings';

describe('managed storage timeout', () => {
  beforeEach(() => {
    store.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    store.clear();
  });

  it('applies the strictest policy when the managed read hangs', async () => {
    const pending = loadSettings();
    await vi.advanceTimersByTimeAsync(2000 + 120 + 2000 + 360 + 2000);
    const loaded = await pending;
    expect(loaded.managedReadFailed).toBe(true);
    expect(loaded.videoEnabled).toBe(false);
    expect(loaded.managed.requireReviewBeforeShare).toBe(true);
  });
});
