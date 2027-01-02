/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

/** Why a recording ended. Caps no longer stop capture. */
export type StopReason = 'user' | 'tab-closed' | 'interrupted' | 'navigated';

export type CapKind = 'events' | 'bodies';

export type DroppedKind = 'start' | 'bodies' | 'screenshots' | null;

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
  /** When the interruption was first noticed. Null on older files. */
  interruptedAt?: string | null;
  /** True when a video was recording and could not be recovered. */
  videoLost: boolean;
  /** Network, console and page errors come from the page and can be forged. */
  pageWorldUntrusted: true;
  /** Milliseconds of notes that may be missing after a checkpoint restore. */
  lostTailMs?: number;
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
  interruptedAt: number | null;
  lostTailMs: number;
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
    interruptedAt: null,
    lostTailMs: 0,
  };
}

export const CHECKPOINT_TAIL_MS = 1500;

export function markCheckpointTail(draft: CoverageDraft, ms = CHECKPOINT_TAIL_MS): void {
  draft.truncated = true;
  draft.lostTailMs = Math.max(draft.lostTailMs ?? 0, ms);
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

export function originLabel(origin: string): string {
  return origin.replace(/\/\*$/, '');
}

export function markDeniedOrigin(draft: CoverageDraft, origin: string): void {
  const label = originLabel(origin);
  if (!draft.deniedOrigins.includes(label)) draft.deniedOrigins.push(label);
}

export function markInterrupted(draft: CoverageDraft, at = Date.now()): void {
  draft.interrupted = true;
  if (draft.interruptedAt == null) draft.interruptedAt = at;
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
    deniedOrigins: draft.deniedOrigins.map(originLabel),
    network: draft.captureBodies ? 'page-fetch-xhr' : 'off',
    videoIncluded: opts.videoIncluded,
    videoRedacted: false,
    hidingEnabled: opts.hidingEnabled,
    interrupted: Boolean(draft.interrupted),
    interruptedAt:
      draft.interrupted && draft.interruptedAt != null
        ? iso(draft.interruptedAt)
        : null,
    videoLost: Boolean(draft.videoLost) && !opts.videoIncluded,
    pageWorldUntrusted: true,
    lostTailMs: draft.lostTailMs ? draft.lostTailMs : undefined,
  };
}

export type CoverageGap = {
  t: number;
  durationMs: number | null;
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
    const at = coverage.interruptedAt
      ? Date.parse(coverage.interruptedAt)
      : Number.NaN;
    gaps.push({
      t: Math.max(0, (Number.isFinite(at) ? at : started) - base),
      durationMs: null,
      kind: 'interrupted',
    });
  }
  if (coverage.videoLost) {
    gaps.push({
      t: Math.max(0, started - base),
      durationMs: null,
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
      t: Math.max(0, started - base),
      durationMs: null,
      kind: 'denied',
      origin: originLabel(origin),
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
