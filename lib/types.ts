/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

export type Locale = 'es' | 'en';

export type TabStatus = 'idle' | 'armed' | 'saving' | 'ready';

/** Same labels Chrome writes in `_resourceType` when you download a HAR. */
export type NetworkResourceType = 'fetch' | 'xhr';

export type CapturedEvent =
  | {
      kind: 'console';
      t: number;
      level: string;
      args: string[];
      /** File and line Chrome shows next to the message, such as `app.js:253`. */
      source?: string;
      stack?: string;
      pageWorld?: boolean;
      frameId?: number;
    }
  | {
      kind: 'error';
      t: number;
      message: string;
      stack?: string;
      source?: string;
      pageWorld?: boolean;
      frameId?: number;
    }
  | {
      kind: 'click' | 'keydown';
      t: number;
      selector: string;
      text?: string;
      inputType?: string;
      x?: number;
      y?: number;
      key?: string;
      frameId?: number;
    }
  | {
      kind: 'navigation';
      t: number;
      url: string;
      title: string;
      pageWorld?: boolean;
      frameId?: number;
    }
  | {
      kind: 'network';
      t: number;
      method: string;
      url: string;
      status: number;
      durationMs: number;
      statusText?: string;
      requestHeaders?: Record<string, string>;
      responseHeaders?: Record<string, string>;
      requestBody?: string;
      requestEncoding?: 'base64';
      responseBody?: string;
      responseEncoding?: 'base64';
      size?: number;
      /** `fetch` or `xhr`, matching Chrome's HAR `_resourceType`. */
      resourceType: NetworkResourceType;
      /** Stable id so late bodies do not depend on the request URL. */
      requestId?: string;
      pageWorld?: boolean;
      frameId?: number;
      bodyTruncated?: boolean;
    }
  | {
      kind: 'screenshot';
      t: number;
      id: string;
      mime: string;
      dataUrl: string;
    }
  | {
      kind: 'env';
      t: number;
      userAgent: string;
      viewport: [number, number];
      dpr: number;
      locale: string;
      timezone: string;
      url: string;
      title: string;
      pageWorld?: boolean;
      frameId?: number;
    };

export type ManagedPolicy = {
  forceHiding?: boolean;
  disableVideo?: boolean;
  disableNetworkBodies?: boolean;
  disableRecoveryCopy?: boolean;
  downloadSubfolder?: string;
  retentionHours?: number;
  requireReviewBeforeShare?: boolean;
};

export type Settings = {
  /** Bumps when default UX settings change so existing installs migrate once. */
  settingsVersion: number;
  locale: Locale;
  captureBodies: boolean;
  videoEnabled: boolean;
  /** When true, hide secrets and blur what the user types. Off by default. */
  obfuscationEnabled: boolean;
  /** False until the first-run privacy question is answered. */
  privacyChoiceMade: boolean;
  downloadSubfolder: string;
  customRedactionRules: { pattern: string; flags?: string }[];
  customBlurSelectors: string[];
};

export const SETTINGS_VERSION = 6;

export const DEFAULT_SETTINGS: Settings = {
  settingsVersion: SETTINGS_VERSION,
  locale: 'en',
  captureBodies: true,
  videoEnabled: true,
  obfuscationEnabled: false,
  privacyChoiceMade: false,
  downloadSubfolder: 'quietreplay',
  customRedactionRules: [],
  customBlurSelectors: [],
};
