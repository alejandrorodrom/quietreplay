/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import {
  DEFAULT_SETTINGS,
  SETTINGS_VERSION,
  type Locale,
  type ManagedPolicy,
  type Settings,
} from './types';

const KEY = 'quietreplay.settings';

export type LoadedSettings = Settings & {
  managed: ManagedPolicy;
  managedReadFailed: boolean;
  locked: {
    obfuscationEnabled: boolean;
    videoEnabled: boolean;
    captureBodies: boolean;
    downloadSubfolder: boolean;
  };
};

/** Applied when chrome.storage.managed cannot be read. */
export const RESTRICTIVE_MANAGED: ManagedPolicy = {
  forceHiding: true,
  disableVideo: true,
  disableNetworkBodies: true,
  disableRecoveryCopy: true,
  requireReviewBeforeShare: true,
};

function asBool(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function asInt(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) ? value : undefined;
}

export function parseManaged(raw: Record<string, unknown> | undefined): ManagedPolicy {
  if (!raw) return {};
  const hours = asInt(raw.retentionHours);
  return {
    forceHiding: asBool(raw.forceHiding),
    disableVideo: asBool(raw.disableVideo),
    disableNetworkBodies: asBool(raw.disableNetworkBodies),
    disableRecoveryCopy: asBool(raw.disableRecoveryCopy),
    downloadSubfolder: asString(raw.downloadSubfolder),
    retentionHours:
      hours != null && hours >= 1 && hours <= 168 ? hours : undefined,
    requireReviewBeforeShare: asBool(raw.requireReviewBeforeShare),
  };
}

/** Fill only missing keys. A value already stored is left as the user saved it. */
export function applyStoredSettings(raw: Partial<Settings> | undefined): Settings {
  const { bufferSeconds: _legacyBuffer, ...rest } = (raw ?? {}) as Partial<Settings> & {
    bufferSeconds?: number;
  };
  void _legacyBuffer;
  const stored = Object.fromEntries(
    Object.entries(rest).filter(([, value]) => value !== undefined),
  ) as Partial<Settings>;
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    settingsVersion: SETTINGS_VERSION,
    customRedactionRules: stored.customRedactionRules ?? [],
    customBlurSelectors: stored.customBlurSelectors ?? [],
    privacyChoiceMade:
      stored.privacyChoiceMade ??
      (raw != null && Object.keys(raw).length > 0),
  };
}

export function applyManagedSettings(
  settings: Settings,
  managed: ManagedPolicy,
): LoadedSettings {
  const next: Settings = { ...settings };
  if (managed.forceHiding) next.obfuscationEnabled = true;
  if (managed.disableVideo) next.videoEnabled = false;
  if (managed.disableNetworkBodies) next.captureBodies = false;
  if (managed.downloadSubfolder) {
    next.downloadSubfolder = managed.downloadSubfolder.replace(/[/\\]/g, '') || next.downloadSubfolder;
  }
  return {
    ...next,
    managed,
    managedReadFailed: false,
    locked: {
      obfuscationEnabled: managed.forceHiding === true,
      videoEnabled: managed.disableVideo === true,
      captureBodies: managed.disableNetworkBodies === true,
      downloadSubfolder: Boolean(managed.downloadSubfolder),
    },
  };
}

export const MANAGED_READ_MS = 2000;
/** Cold start can be slower than a later popup read. */
export const MANAGED_BOOT_READ_MS = 5000;

async function readManagedOnce(timeoutMs: number): Promise<{
  managed: ManagedPolicy;
  failed: boolean;
}> {
  try {
    if (!chrome.storage?.managed) {
      return { managed: { ...RESTRICTIVE_MANAGED }, failed: true };
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const raw = await Promise.race([
        chrome.storage.managed.get(null) as Promise<Record<string, unknown>>,
        new Promise<never>((_, reject) => {
          timer = setTimeout(
            () => reject(new Error('managed-timeout')),
            timeoutMs,
          );
        }),
      ]);
      return { managed: parseManaged(raw), failed: false };
    } finally {
      if (timer) clearTimeout(timer);
    }
  } catch {
    return { managed: { ...RESTRICTIVE_MANAGED }, failed: true };
  }
}

async function readManaged(
  timeoutMs = MANAGED_READ_MS,
): Promise<{
  managed: ManagedPolicy;
  failed: boolean;
}> {
  const delays = [0, 120, 360];
  let last = await readManagedOnce(timeoutMs);
  for (const wait of delays.slice(1)) {
    if (!last.failed) return last;
    await new Promise((resolve) => setTimeout(resolve, wait));
    last = await readManagedOnce(timeoutMs);
  }
  return last;
}

export async function loadSettingsWithManagedTimeout(
  timeoutMs: number,
): Promise<LoadedSettings> {
  const data = await chrome.storage.local.get(KEY);
  const raw = (data[KEY] ?? {}) as Partial<Settings>;
  const next = applyStoredSettings(raw);
  return withManaged(next, await readManaged(timeoutMs));
}

function withManaged(
  settings: Settings,
  result: { managed: ManagedPolicy; failed: boolean },
): LoadedSettings {
  const loaded = applyManagedSettings(settings, result.managed);
  loaded.managedReadFailed = result.failed;
  return loaded;
}

export async function loadSettings(): Promise<LoadedSettings> {
  const data = await chrome.storage.local.get(KEY);
  const raw = (data[KEY] ?? {}) as Partial<Settings>;
  const next = applyStoredSettings(raw);
  const storedVersion = raw.settingsVersion ?? 0;
  if (!data[KEY] || storedVersion < SETTINGS_VERSION) {
    await chrome.storage.local.set({ [KEY]: next });
  }
  return withManaged(next, await readManaged());
}

export async function saveSettings(
  patch: Partial<Settings>,
): Promise<LoadedSettings> {
  const current = await loadSettings();
  const managed = current.managed;
  const managedReadFailed = current.managedReadFailed;
  const unlocked: Partial<Settings> = { ...patch };
  if (managed.forceHiding) delete unlocked.obfuscationEnabled;
  if (managed.disableVideo) delete unlocked.videoEnabled;
  if (managed.disableNetworkBodies) delete unlocked.captureBodies;
  if (managed.downloadSubfolder) delete unlocked.downloadSubfolder;
  const stored = applyStoredSettings({
    ...current,
    ...unlocked,
    settingsVersion: SETTINGS_VERSION,
    customRedactionRules:
      unlocked.customRedactionRules ?? current.customRedactionRules,
    customBlurSelectors:
      unlocked.customBlurSelectors ?? current.customBlurSelectors,
  });
  await chrome.storage.local.set({ [KEY]: stored });
  const loaded = applyManagedSettings(stored, managed);
  loaded.managedReadFailed = managedReadFailed;
  return loaded;
}

export function detectDefaultLocale(): Locale {
  try {
    const lang =
      typeof chrome !== 'undefined' && chrome.i18n?.getUILanguage
        ? chrome.i18n.getUILanguage()
        : navigator.language;
    return lang.toLowerCase().startsWith('es') ? 'es' : 'en';
  } catch {
    return 'en';
  }
}

export async function ensureSettings(): Promise<LoadedSettings> {
  const data = await chrome.storage.local.get(KEY);
  if (!data[KEY]) {
    const initial: Settings = {
      ...DEFAULT_SETTINGS,
      locale: detectDefaultLocale(),
    };
    await chrome.storage.local.set({ [KEY]: initial });
    return withManaged(initial, await readManaged());
  }
  return loadSettings();
}

export function retentionMs(managed: ManagedPolicy, fallbackMs: number): number {
  if (managed.retentionHours) return managed.retentionHours * 60 * 60 * 1000;
  return fallbackMs;
}
