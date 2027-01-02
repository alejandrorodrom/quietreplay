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
        return {
          forceHiding: true,
          disableVideo: true,
          disableNetworkBodies: true,
          downloadSubfolder: 'corp/logs',
          retentionHours: 200,
        };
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

import {
  loadSettingsWithManagedTimeout,
  parseManaged,
  retentionMs,
  saveSettings,
} from '../../lib/settings';

describe('settings gaps', () => {
  beforeEach(() => {
    store.clear();
  });

  afterEach(() => {
    store.clear();
  });

  it('ignores retention hours outside the allowed range', () => {
    expect(parseManaged(undefined)).toEqual({});
    expect(parseManaged({ retentionHours: 0 }).retentionHours).toBeUndefined();
    expect(parseManaged({ retentionHours: 200 }).retentionHours).toBeUndefined();
    expect(parseManaged({ retentionHours: 12 }).retentionHours).toBe(12);
    expect(retentionMs({ retentionHours: 2 }, 1000)).toBe(2 * 60 * 60 * 1000);
    expect(retentionMs({}, 5000)).toBe(5000);
  });

  it('loads settings with an explicit managed timeout', async () => {
    const loaded = await loadSettingsWithManagedTimeout(50);
    expect(loaded.obfuscationEnabled).toBe(true);
    expect(loaded.managed.forceHiding).toBe(true);
  });

  it('keeps locked policy fields when saving', async () => {
    await saveSettings({
      obfuscationEnabled: false,
      videoEnabled: true,
      captureBodies: true,
      downloadSubfolder: 'mine',
    });
    const loaded = await loadSettingsWithManagedTimeout(50);
    expect(loaded.obfuscationEnabled).toBe(true);
    expect(loaded.videoEnabled).toBe(false);
    expect(loaded.captureBodies).toBe(false);
    expect(loaded.downloadSubfolder).toBe('corplogs');
  });
});
