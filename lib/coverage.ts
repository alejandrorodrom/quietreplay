/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

/** Why a recording ended. Caps no longer stop capture. */
export type StopReason = 'user' | 'tab-closed' | 'interrupted';

export type CapKind = 'events' | 'bodies';

export type DroppedKind = 'start' | 'bodies' | null;

export type CoverageInterval = {
  from: string;
  to: string | null;
};

/**
 * Machine-readable capture coverage. Readers can tell "it did not happen"
 * from "QuietReplay was not watching".
 */
export type ReportCoverage = {
  startedAt: string;
  stoppedAt: string;
  stopReason: StopReason;
  truncated: boolean;
  /** Which part was dropped when a cap trimmed the session. */
  dropped: DroppedKind;
  cap: CapKind | null;
  bridge: CoverageInterval[];
  deniedOrigins: string[];
  /** Page-world fetch/XHR only. Not a full browser HAR. */
  network: 'page-fetch-xhr' | 'off';
  videoIncluded: boolean;
  videoRedacted: false;
  hidingEnabled: boolean;
  /** True when the service worker restarted and the in-memory notes were restored. */
  interrupted: boolean;
  /** True when a video was recording and could not be recovered. */
  videoLost: boolean;
  /** Network, console and page errors come from the page and can be forged. */
  pageWorldUntrusted: true;
};

export type CoverageDraft = {
  startedAt: number;
  truncated: boolean;
  dropped: DroppedKind;
  cap: CapKind | null;
  bridge: { from: number; to: number | null }[];
  deniedOrigins: string[];
  captureBodies: boolean;
  interrupted: boolean;
  videoLost: boolean;
};

export function newCoverageDraft(
  startedAt: number,
  captureBodies: boolean,
): CoverageDraft {
  return {
    startedAt,
    truncated: false,
    dropped: null,
    cap: null,
    bridge: [],
    deniedOrigins: [],
    captureBodies,
    interrupted: false,
    videoLost: false,
  };
}

export function markBridgeAttached(draft: CoverageDraft, at: number): void {
  const last = draft.bridge[draft.bridge.length - 1];
  if (last && last.to == null) return;
  draft.bridge.push({ from: at, to: null });
}

export function markBridgeDetached(draft: CoverageDraft, at: number): void {
  const last = draft.bridge[draft.bridge.length - 1];
  if (last && last.to == null) last.to = at;
}

export function markCapHit(draft: CoverageDraft, cap: CapKind): void {
  draft.truncated = true;
  if (cap === 'events') draft.dropped = 'start';
  else if (draft.dropped !== 'start') draft.dropped = 'bodies';
  if (!draft.cap) draft.cap = cap;
}

export function markDeniedOrigin(draft: CoverageDraft, origin: string): void {
  if (!draft.deniedOrigins.includes(origin)) draft.deniedOrigins.push(origin);
}

export function markInterrupted(draft: CoverageDraft): void {
  draft.interrupted = true;
}

export function markVideoLost(draft: CoverageDraft): void {
  draft.videoLost = true;
}

function iso(ms: number): string {
  return new Date(ms).toISOString();
}

export function serializeCoverage(
  draft: CoverageDraft,
  opts: {
    stoppedAt: number;
    stopReason: StopReason;
    videoIncluded: boolean;
    hidingEnabled: boolean;
  },
): ReportCoverage {
  markBridgeDetached(draft, opts.stoppedAt);
  return {
    startedAt: iso(draft.startedAt),
    stoppedAt: iso(opts.stoppedAt),
    stopReason: opts.stopReason,
    truncated: draft.truncated,
    dropped: draft.dropped,
    cap: draft.cap,
    bridge: draft.bridge.map((gap) => ({
      from: iso(gap.from),
      to: gap.to == null ? null : iso(gap.to),
    })),
    deniedOrigins: [...draft.deniedOrigins],
    network: draft.captureBodies ? 'page-fetch-xhr' : 'off',
    videoIncluded: opts.videoIncluded,
    videoRedacted: false,
    hidingEnabled: opts.hidingEnabled,
    interrupted: Boolean(draft.interrupted),
    videoLost: Boolean(draft.videoLost) && !opts.videoIncluded,
    pageWorldUntrusted: true,
  };
}

export type CoverageGap = {
  t: number;
  durationMs: number;
  kind: 'truncated' | 'bridge' | 'denied' | 'interrupted' | 'video-lost';
  origin?: string;
};

/** Gaps to show on the viewer timeline, as offsets from `windowFrom`. */
export function coverageGaps(
  coverage: ReportCoverage | undefined,
  windowFrom: string,
): CoverageGap[] {
  if (!coverage) return [];
  const base = Date.parse(windowFrom) || Date.parse(coverage.startedAt) || 0;
  const gaps: CoverageGap[] = [];
  const started = Date.parse(coverage.startedAt) || base;
  const stopped = Date.parse(coverage.stoppedAt) || started;
  if (coverage.interrupted) {
    gaps.push({
      t: Math.max(0, started - base),
      durationMs: Math.max(0, stopped - started),
      kind: 'interrupted',
    });
  }
  if (coverage.videoLost) {
    gaps.push({
      t: Math.max(0, started - base),
      durationMs: Math.max(0, stopped - started),
      kind: 'video-lost',
    });
  }
  if (coverage.truncated) {
    gaps.push({
      t: 0,
      durationMs: 0,
      kind: 'truncated',
    });
  }
  for (const origin of coverage.deniedOrigins) {
    gaps.push({
      t: 0,
      durationMs: Math.max(0, stopped - started),
      kind: 'denied',
      origin,
    });
  }
  const attached = coverage.bridge
    .map((iv) => ({
      from: Date.parse(iv.from) || started,
      to: iv.to ? Date.parse(iv.to) || stopped : stopped,
    }))
    .sort((a, b) => a.from - b.from);
  let cursor = started;
  for (const iv of attached) {
    if (iv.from - cursor > 500) {
      gaps.push({
        t: Math.max(0, cursor - base),
        durationMs: iv.from - cursor,
        kind: 'bridge',
      });
    }
    cursor = Math.max(cursor, iv.to);
  }
  if (stopped - cursor > 500) {
    gaps.push({
      t: Math.max(0, cursor - base),
      durationMs: stopped - cursor,
      kind: 'bridge',
    });
  }
  return gaps;
}

export function coverageBaseMs(
  coverage: { startedAt: string } | undefined,
  fallback: number,
): number {
  if (!coverage) return fallback;
  const parsed = Date.parse(coverage.startedAt);
  return Number.isFinite(parsed) ? parsed : fallback;
}
