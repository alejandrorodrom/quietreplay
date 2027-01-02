/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, unknown>();

vi.stubGlobal('chrome', {
  storage: {
    managed: {
      async get() {
        throw new Error('managed-unavailable');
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

describe('managed policy fail-closed', () => {
  beforeEach(() => {
    store.clear();
  });

  afterEach(() => {
    store.clear();
  });

  it('applies the strictest policy when managed storage cannot be read', async () => {
    const loaded = await loadSettings();
    expect(loaded.managedReadFailed).toBe(true);
    expect(loaded.obfuscationEnabled).toBe(true);
    expect(loaded.videoEnabled).toBe(false);
    expect(loaded.captureBodies).toBe(false);
    expect(loaded.managed.requireReviewBeforeShare).toBe(true);
  });
});
