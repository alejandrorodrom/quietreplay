/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

/** Why a recording ended. Caps no longer stop capture; they trim the start. */
export type StopReason = 'user' | 'tab-closed';

export type CapKind = 'events' | 'bodies';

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
  /** Which end was dropped when a cap trimmed the session. */
  dropped: 'start' | null;
  cap: CapKind | null;
  bridge: CoverageInterval[];
  deniedOrigins: string[];
  /** Page-world fetch/XHR only. Not a full browser HAR. */
  network: 'page-fetch-xhr' | 'off';
  videoIncluded: boolean;
  videoRedacted: false;
  hidingEnabled: boolean;
};

export type CoverageDraft = {
  startedAt: number;
  truncated: boolean;
  dropped: 'start' | null;
  cap: CapKind | null;
  bridge: { from: number; to: number | null }[];
  deniedOrigins: string[];
  captureBodies: boolean;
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
  draft.dropped = 'start';
  if (!draft.cap) draft.cap = cap;
}

export function markDeniedOrigin(draft: CoverageDraft, origin: string): void {
  if (!draft.deniedOrigins.includes(origin)) draft.deniedOrigins.push(origin);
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
  };
}

export function fallbackCoverage(
  events: { t: number }[],
  opts: { hidingEnabled: boolean; videoIncluded: boolean },
): ReportCoverage {
  const started = events[0]?.t ?? Date.now();
  const stopped = events[events.length - 1]?.t ?? started;
  return {
    startedAt: iso(started),
    stoppedAt: iso(stopped),
    stopReason: 'user',
    truncated: false,
    dropped: null,
    cap: null,
    bridge: [{ from: iso(started), to: iso(stopped) }],
    deniedOrigins: [],
    network: 'page-fetch-xhr',
    videoIncluded: opts.videoIncluded,
    videoRedacted: false,
    hidingEnabled: opts.hidingEnabled,
  };
}

export type CoverageGap = {
  t: number;
  kind: 'truncated' | 'bridge' | 'denied';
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
  if (coverage.truncated) {
    gaps.push({ t: 0, kind: 'truncated' });
  }
  for (const origin of coverage.deniedOrigins) {
    gaps.push({ t: 0, kind: 'denied', origin });
  }
  const started = Date.parse(coverage.startedAt) || base;
  const stopped = Date.parse(coverage.stoppedAt) || started;
  const attached = coverage.bridge
    .map((iv) => ({
      from: Date.parse(iv.from) || started,
      to: iv.to ? Date.parse(iv.to) || stopped : stopped,
    }))
    .sort((a, b) => a.from - b.from);
  let cursor = started;
  for (const iv of attached) {
    if (iv.from - cursor > 500) {
      gaps.push({ t: Math.max(0, cursor - base), kind: 'bridge' });
    }
    cursor = Math.max(cursor, iv.to);
  }
  if (stopped - cursor > 500) {
    gaps.push({ t: Math.max(0, cursor - base), kind: 'bridge' });
  }
  return gaps;
}
