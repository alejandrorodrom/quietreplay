/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { describe, expect, it } from 'vitest';
import {
  coverageGaps,
  fallbackCoverage,
  markBridgeAttached,
  markBridgeDetached,
  markCapHit,
  markDeniedOrigin,
  newCoverageDraft,
  serializeCoverage,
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
    expect(coverage.cap).toBe('events');
    expect(coverage.deniedOrigins).toEqual(['https://example.com/*']);
    expect(coverage.bridge).toHaveLength(2);
    expect(coverage.videoRedacted).toBe(false);
    expect(coverage.network).toBe('page-fetch-xhr');
  });

  it('builds a fallback for zips assembled without a live session', () => {
    const coverage = fallbackCoverage([{ t: 10 }, { t: 20 }], {
      hidingEnabled: false,
      videoIncluded: false,
    });
    expect(coverage.stopReason).toBe('user');
    expect(coverage.truncated).toBe(false);
    expect(coverage.videoIncluded).toBe(false);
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
    expect(gaps.some((g) => g.kind === 'truncated')).toBe(true);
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
    expect(coverageGaps(undefined, coverage.startedAt)).toEqual([]);
    expect(fallbackCoverage([], { hidingEnabled: true, videoIncluded: true }).hidingEnabled).toBe(
      true,
    );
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
});
