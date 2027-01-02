/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import { nowMs } from './clock';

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
  /** Frames whose contents could not be recorded (no access). */
  unrecordedFrames?: string[];
  /** Size caps that were hit, in order. */
  caps?: CapKind[];
  /** True when a request or response body was clipped at the 2 MiB note limit. */
  bodiesTruncated?: boolean;
  /** True when a screenshot was dropped because covering failed. */
  screenshotsDropped?: boolean;
  /** True when page-world notes stopped arriving (for example dispatchEvent was replaced). */
  pageCaptureCut?: boolean;
  /** True when the page installed a boot hook before QuietReplay and the key was not delivered. */
  pageCaptureCompromised?: boolean;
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
  unrecordedFrames: string[];
  caps: CapKind[];
  bodiesTruncated: boolean;
  screenshotsDropped: boolean;
  pageCaptureCut: boolean;
  pageCaptureCompromised: boolean;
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
    unrecordedFrames: [],
    caps: [],
    bodiesTruncated: false,
    screenshotsDropped: false,
    pageCaptureCut: false,
    pageCaptureCompromised: false,
  };
}

export const CHECKPOINT_TAIL_MS = 1500;

export function markCheckpointTail(draft: CoverageDraft, ms = CHECKPOINT_TAIL_MS): void {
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
  if (!draft.caps) draft.caps = [];
  if (!draft.caps.includes(cap)) draft.caps.push(cap);
}

export function originLabel(origin: string): string {
  return origin.replace(/\/\*$/, '');
}

export function markDeniedOrigin(draft: CoverageDraft, origin: string): void {
  const label = originLabel(origin);
  if (!draft.deniedOrigins.includes(label)) draft.deniedOrigins.push(label);
}

export function unrecordedFrameLabel(origin: string, frameId?: number): string {
  const label = originLabel(origin);
  if (!label) return '';
  if (typeof frameId === 'number') return `${label} (frame ${frameId})`;
  return label;
}

export function markUnrecordedFrame(
  draft: CoverageDraft,
  origin: string,
  frameId?: number,
): void {
  if (!draft.unrecordedFrames) draft.unrecordedFrames = [];
  const label = unrecordedFrameLabel(origin, frameId);
  if (label && !draft.unrecordedFrames.includes(label)) {
    draft.unrecordedFrames.push(label);
  }
}

export function markBodiesTruncated(draft: CoverageDraft): void {
  draft.bodiesTruncated = true;
}

export function markScreenshotsDropped(draft: CoverageDraft): void {
  draft.screenshotsDropped = true;
}

export function markPageCaptureCut(draft: CoverageDraft): void {
  draft.pageCaptureCut = true;
}

export function markPageCaptureCompromised(draft: CoverageDraft): void {
  draft.pageCaptureCompromised = true;
}

export function markInterrupted(draft: CoverageDraft, at?: number): void {
  draft.interrupted = true;
  if (draft.interruptedAt == null) {
    draft.interruptedAt = at ?? nowMs();
  }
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
  normalizeCoverageDraft(draft);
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
    unrecordedFrames: draft.unrecordedFrames?.length
      ? draft.unrecordedFrames.map(originLabel)
      : undefined,
    caps: draft.caps?.length ? [...draft.caps] : undefined,
    bodiesTruncated: draft.bodiesTruncated ? true : undefined,
    screenshotsDropped: draft.screenshotsDropped ? true : undefined,
    pageCaptureCut: draft.pageCaptureCut ? true : undefined,
    pageCaptureCompromised: draft.pageCaptureCompromised ? true : undefined,
  };
}

/** Fill fields added after a checkpoint was written. */
export function normalizeCoverageDraft(draft: CoverageDraft): CoverageDraft {
  draft.unrecordedFrames ??= [];
  draft.caps ??= [];
  draft.bodiesTruncated ??= false;
  draft.lostTailMs ??= 0;
  draft.screenshotsDropped ??= false;
  draft.pageCaptureCut ??= false;
  draft.pageCaptureCompromised ??= false;
  if (draft.dropped === 'screenshots') {
    draft.screenshotsDropped = true;
    draft.dropped = draft.cap === 'events' ? 'start' : draft.cap === 'bodies' ? 'bodies' : null;
    if (!draft.dropped) draft.truncated = false;
  }
  return draft;
}

export type CoverageGap = {
  t: number;
  durationMs: number | null;
  kind:
    | 'truncated'
    | 'bridge'
    | 'denied'
    | 'interrupted'
    | 'video-lost'
    | 'lost-tail'
    | 'frame';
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
  if (coverage.truncated && coverage.dropped === 'start') {
    gaps.push({
      t: 0,
      durationMs: 0,
      kind: 'truncated',
    });
  }
  if (coverage.lostTailMs) {
    gaps.push({
      t: Math.max(0, stopped - base),
      durationMs: null,
      kind: 'lost-tail',
    });
  }
  for (const origin of coverage.unrecordedFrames ?? []) {
    gaps.push({
      t: Math.max(0, started - base),
      durationMs: null,
      kind: 'frame',
      origin: originLabel(origin),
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
