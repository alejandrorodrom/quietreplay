/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { describe, expect, it } from 'vitest';
import {
  coverageGaps,
  markBridgeAttached,
  markBridgeDetached,
  markCapHit,
  markDeniedOrigin,
  newCoverageDraft,
  serializeCoverage,
  markCheckpointTail,
} from '../../lib/coverage';

describe('coverage', () => {
  it('records bridge intervals, denied origins and caps', () => {
    const draft = newCoverageDraft(1_000, true);
    markBridgeAttached(draft, 1_000);
    markBridgeDetached(draft, 2_000);
    markBridgeAttached(draft, 4_000);
    markDeniedOrigin(draft, 'https://example.com/*');
    markDeniedOrigin(draft, 'https://example.com/*');
    markCapHit(draft, 'events');
    const coverage = serializeCoverage(draft, {
      stoppedAt: 5_000,
      stopReason: 'user',
      videoIncluded: true,
      hidingEnabled: true,
    });
    expect(coverage.truncated).toBe(true);
    expect(coverage.dropped).toBe('start');
    expect(coverage.pageWorldUntrusted).toBe(true);
    expect(coverage.cap).toBe('events');
    expect(coverage.deniedOrigins).toEqual(['https://example.com']);
    expect(coverage.bridge).toHaveLength(2);
    expect(coverage.videoRedacted).toBe(false);
    expect(coverage.network).toBe('page-fetch-xhr');
  });

  it('marks a bodies cap without claiming the start notes were dropped', () => {
    const draft = newCoverageDraft(0, true);
    markCapHit(draft, 'bodies');
    const coverage = serializeCoverage(draft, {
      stoppedAt: 10,
      stopReason: 'user',
      videoIncluded: false,
      hidingEnabled: false,
    });
    expect(coverage.truncated).toBe(true);
    expect(coverage.dropped).toBe('bodies');
    expect(coverage.cap).toBe('bodies');
  });

  it('lists timeline gaps for truncation, denied origins and missing bridge', () => {
    const coverage = serializeCoverage(
      (() => {
        const draft = newCoverageDraft(0, false);
        markBridgeAttached(draft, 0);
        markBridgeDetached(draft, 1_000);
        markBridgeAttached(draft, 3_000);
        markCapHit(draft, 'bodies');
        markDeniedOrigin(draft, 'https://denied.test/*');
        return draft;
      })(),
      {
        stoppedAt: 4_000,
        stopReason: 'user',
        videoIncluded: false,
        hidingEnabled: false,
      },
    );
    const gaps = coverageGaps(coverage, new Date(0).toISOString());
    expect(gaps.some((g) => g.kind === 'truncated')).toBe(false);
    expect(gaps.some((g) => g.kind === 'denied')).toBe(true);
    expect(gaps.some((g) => g.kind === 'bridge')).toBe(true);
    expect(coverage.network).toBe('off');
  });

  it('ignores a second attach, a detach with no open interval, and a second cap', () => {
    const draft = newCoverageDraft(0, true);
    markBridgeDetached(draft, 10);
    markBridgeAttached(draft, 20);
    markBridgeAttached(draft, 30);
    markCapHit(draft, 'events');
    markCapHit(draft, 'bodies');
    const coverage = serializeCoverage(draft, {
      stoppedAt: 40,
      stopReason: 'user',
      videoIncluded: false,
      hidingEnabled: false,
    });
    expect(coverage.bridge).toHaveLength(1);
    expect(coverage.cap).toBe('events');
    expect(coverage.dropped).toBe('start');
    expect(coverageGaps(undefined, coverage.startedAt)).toEqual([]);
  });

  it('skips a bridge hole shorter than half a second', () => {
    const draft = newCoverageDraft(0, true);
    markBridgeAttached(draft, 0);
    markBridgeDetached(draft, 1_000);
    markBridgeAttached(draft, 1_200);
    const coverage = serializeCoverage(draft, {
      stoppedAt: 2_000,
      stopReason: 'user',
      videoIncluded: false,
      hidingEnabled: false,
    });
    expect(
      coverageGaps(coverage, new Date(0).toISOString()).some(
        (g) => g.kind === 'bridge',
      ),
    ).toBe(false);
  });

  it('keeps a checkpoint tail out of the size-cap truncated flag', () => {
    const draft = newCoverageDraft(0, true);
    markCheckpointTail(draft);
    const coverage = serializeCoverage(draft, {
      stoppedAt: 2_000,
      stopReason: 'user',
      videoIncluded: false,
      hidingEnabled: false,
    });
    expect(coverage.truncated).toBe(false);
    expect(coverage.dropped).toBeNull();
    expect(coverage.lostTailMs).toBe(1500);
    expect(
      coverageGaps(coverage, new Date(0).toISOString()).some(
        (g) => g.kind === 'truncated',
      ),
    ).toBe(false);
  });
});
