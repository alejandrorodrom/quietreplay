/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import { nowMs } from './clock';
import { coverageBaseMs, coverageGaps, type ReportCoverage } from './coverage';
import { displayKey, maybeMaskKey } from './describe-target';
import { t } from './i18n';
import {
  maybeRedactConsoleArg,
  maybeRedactText,
  maybeRedactUrl,
} from './maybe-redact';
import type { CustomRedactionRule } from './redact';
import type { CapturedEvent, Locale, Settings } from './types';
import { mapInChunks } from './yield';

export type ReportJson = {
  schema: 'quietreplay/v1' | 'quietreplay/v2';
  createdAt: string;
  extensionVersion: string;
  page: { url: string; title: string };
  environment: {
    userAgent: string;
    viewport: [number, number];
    dpr: number;
    locale: string;
    timezone: string;
  };
  window: { from: string; to: string; seconds: number };
  summary: {
    errors: number;
    failedRequests: number;
    clicks: number;
    screenshots: number;
  };
  errors: {
    t: number;
    message: string;
    stack?: string;
    source?: string;
  }[];
  failedRequests: {
    t: number;
    method: string;
    url: string;
    status: number;
    durationMs: number;
  }[];
  steps: {
    t: number;
    type: string;
    selector?: string;
    text?: string;
    url?: string;
    frameId?: number;
  }[];
  files: {
    har: string | null;
    console: string;
    events: string;
    screenshots: string[];
    video: string | null;
  };
  redaction: {
    version: number;
    enabled: boolean;
    customRules: number;
  };
  coverage?: ReportCoverage | null;
  /** What hiding did not cover in this file. */
  notHidden?: string[];
  /** True when this file is a reviewed copy saved from the viewer. */
  shareCopy?: boolean;
  /** Language used for report.md when the file was saved. */
  locale?: Locale;
};

function envFrom(events: CapturedEvent[]) {
  const env = events.find((e) => e.kind === 'env');
  if (env?.kind === 'env') return env;
  const nav = events.find((e) => e.kind === 'navigation');
  if (nav?.kind === 'navigation') {
    return {
      kind: 'env' as const,
      t: nav.t,
      userAgent: '',
      viewport: [0, 0] as [number, number],
      dpr: 1,
      locale: '',
      timezone: '',
      url: nav.url,
      title: nav.title,
    };
  }
  return null;
}

export async function buildReport(
  events: CapturedEvent[],
  settings: Settings,
  opts: {
    extensionVersion: string;
    screenshotFiles: string[];
    hasHar: boolean;
    hasVideo: boolean;
    baseT: number;
    coverage?: ReportCoverage;
  },
): Promise<{ report: ReportJson; markdown: string }> {
  const custom = settings.customRedactionRules;
  const obfuscate = settings.obfuscationEnabled;
  const locale: Locale = settings.locale;
  const env = envFrom(events);
  const now = nowMs();
  const fallbackFrom = events[0]?.t ?? now;
  const from = coverageBaseMs(opts.coverage ?? undefined, fallbackFrom);
  const to = events[events.length - 1]?.t ?? now;
  const baseT = coverageBaseMs(opts.coverage ?? undefined, opts.baseT);

  const errors = events
    .filter((e) => e.kind === 'error')
    .map((e) => {
      if (e.kind !== 'error') throw new Error('unreachable');
      return {
        t: e.t - baseT,
        message: maybeRedactConsoleArg(obfuscate, e.message, custom),
        stack: e.stack
          ? maybeRedactConsoleArg(obfuscate, e.stack, custom)
          : undefined,
        source: e.source
          ? maybeRedactConsoleArg(obfuscate, e.source, custom)
          : undefined,
      };
    });

  const failedRequests = events
    .filter(
      (e) =>
        e.kind === 'network' && (e.status === 0 || e.status >= 400),
    )
    .map((e) => {
      if (e.kind !== 'network') throw new Error('unreachable');
      return {
        t: e.t - baseT,
        method: e.method,
        url: maybeRedactUrl(obfuscate, e.url, custom),
        status: e.status,
        durationMs: e.durationMs,
      };
    });

  const steps = events
    .filter(
      (e) =>
        e.kind === 'click' || e.kind === 'navigation' || e.kind === 'keydown',
    )
    .map((e) => {
      if (e.kind === 'keydown') {
        const key = maybeMaskKey(e.key, e.inputType, obfuscate);
        return {
          t: e.t - baseT,
          type: e.kind,
          selector: e.selector,
          text: key ? displayKey(key) : undefined,
          frameId: e.frameId,
        };
      }
      if (e.kind === 'click') {
        return {
          t: e.t - baseT,
          type: e.kind,
          selector: e.selector,
          text: e.text
            ? maybeRedactText(obfuscate, e.text, custom)
            : undefined,
          frameId: e.frameId,
        };
      }
      if (e.kind === 'navigation') {
        return {
          t: e.t - baseT,
          type: 'navigation',
          url: maybeRedactUrl(obfuscate, e.url, custom),
          text: maybeRedactText(obfuscate, e.title, custom),
          frameId: e.frameId,
        };
      }
      return { t: 0, type: 'unknown' };
    });

  const clicks = events.filter((e) => e.kind === 'click').length;
  const shots = events.filter((e) => e.kind === 'screenshot').length;

  const report: ReportJson = {
    schema: 'quietreplay/v2',
    createdAt: new Date().toISOString(),
    extensionVersion: opts.extensionVersion,
    page: {
      url: maybeRedactUrl(obfuscate, env?.url ?? '', custom),
      title: maybeRedactText(obfuscate, env?.title ?? '', custom),
    },
    environment: {
      userAgent: maybeRedactText(obfuscate, env?.userAgent ?? '', custom),
      viewport: env?.viewport ?? [0, 0],
      dpr: env?.dpr ?? 1,
      locale: env?.locale ?? '',
      timezone: env?.timezone ?? '',
    },
    window: {
      from: new Date(from).toISOString(),
      to: new Date(to).toISOString(),
      seconds: Math.max(0, Math.round((to - from) / 1000)),
    },
    summary: {
      errors: errors.length,
      failedRequests: failedRequests.length,
      clicks,
      screenshots: shots,
    },
    errors,
    failedRequests,
    steps,
    files: {
      har: opts.hasHar ? 'network.har' : null,
      console: 'console.json',
      events: 'events.json',
      screenshots: opts.screenshotFiles,
      video: opts.hasVideo ? 'video.webm' : null,
    },
    redaction: {
      version: 1,
      enabled: obfuscate,
      customRules: custom.length,
    },
    coverage: opts.coverage ?? null,
    notHidden: notHiddenNotes(reportDraftFiles(opts), locale, opts.coverage),
    locale,
  };

  const md = renderReportMarkdown(report, locale, custom, obfuscate);
  await mapInChunks(events, 200, () => null);
  return { report, markdown: md };
}

function reportDraftFiles(opts: {
  screenshotFiles: string[];
  hasVideo: boolean;
}): { screenshots: string[]; video: boolean } {
  return { screenshots: opts.screenshotFiles, video: opts.hasVideo };
}

function notHiddenNotes(
  files: { screenshots: string[]; video: boolean },
  locale: Locale,
  coverage: ReportCoverage | undefined,
): string[] {
  const notes: string[] = [];
  if (files.screenshots.length) {
    notes.push(t(locale, 'reportNotHiddenScreenshots'));
    notes.push(t(locale, 'reportNotHiddenVisibleText'));
  }
  if (files.video || coverage?.videoIncluded) {
    notes.push(t(locale, 'reportNotHiddenVideo'));
  }
  if (coverage?.unrecordedFrames?.length) {
    notes.push(t(locale, 'reportNotHiddenIframes'));
  }
  if (files.screenshots.length) {
    notes.push(t(locale, 'reportNotHiddenShadow'));
  }
  return notes;
}

/** Rebuild the readable report after a share copy changes the file list. */
export function renderReportMarkdown(
  report: ReportJson,
  locale: Locale,
  custom: CustomRedactionRule[] = [],
  obfuscate = report.redaction.enabled,
): string {
  return buildMarkdown(report, locale, custom, obfuscate);
}

function formatGapSeconds(ms: number): string {
  if (!ms) return '—';
  return (ms / 1000).toFixed(1);
}

function formatReportWhen(iso: string, locale: Locale): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat(locale === 'es' ? 'es' : 'en', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(d);
}

function buildMarkdown(
  report: ReportJson,
  locale: Locale,
  custom: CustomRedactionRule[],
  obfuscate: boolean,
): string {
  const lines: string[] = [];
  lines.push(`# ${t(locale, 'reportTitle')}: ${report.page.url}`);
  lines.push('');
  lines.push(`${formatReportWhen(report.createdAt, locale)}`);
  lines.push('');
  if (report.coverage) {
    lines.push(`## ${t(locale, 'reportCoverage')}`);
    lines.push(
      `- ${t(locale, 'reportCoverageWindow', {
        from: formatReportWhen(report.coverage.startedAt, locale),
        to: formatReportWhen(report.coverage.stoppedAt, locale),
      })}`,
    );
    const stopReason =
      report.coverage.stopReason === 'tab-closed'
        ? t(locale, 'reportCoverageStopTab')
        : report.coverage.stopReason === 'interrupted'
          ? t(locale, 'reportCoverageStopInterrupted')
          : report.coverage.stopReason === 'navigated'
            ? t(locale, 'reportCoverageStopNavigated')
            : t(locale, 'reportCoverageStopUser');
    lines.push(`- ${t(locale, 'reportCoverageStop', { reason: stopReason })}`);
    if (
      report.coverage.interrupted &&
      report.coverage.stopReason !== 'interrupted'
    ) {
      lines.push(`- ${t(locale, 'reportCoverageInterrupted')}`);
    }
    lines.push(
      `- ${
        report.coverage.truncated && report.coverage.dropped === 'start'
          ? t(locale, 'reportCoverageTruncated')
          : report.coverage.truncated && report.coverage.dropped === 'bodies'
            ? t(locale, 'reportCoverageBodiesDropped')
            : t(locale, 'reportCoverageComplete')
      }`,
    );
    if (report.coverage.videoLost) {
      lines.push(`- ${t(locale, 'reportCoverageVideoLost')}`);
    }
    if (report.coverage.lostTailMs) {
      lines.push(`- ${t(locale, 'reportCoverageLostTail')}`);
    }
    if (report.coverage.deniedOrigins.length) {
      lines.push(
        `- ${t(locale, 'reportCoverageDenied', {
          origins: report.coverage.deniedOrigins
            .map((origin) => origin.replace(/\/\*$/, ''))
            .join(', '),
        })}`,
      );
    }
    if (report.coverage.unrecordedFrames?.length) {
      lines.push(
        `- ${t(locale, 'reportCoverageFrames', {
          origins: report.coverage.unrecordedFrames.join(', '),
        })}`,
      );
    }
    if (report.coverage.bodiesTruncated) {
      lines.push(`- ${t(locale, 'reportCoverageBodiesTruncated')}`);
    }
    if (report.coverage.screenshotsDropped) {
      lines.push(`- ${t(locale, 'reportCoverageScreenshotsDropped')}`);
    }
    if (report.coverage.pageCaptureCut) {
      lines.push(`- ${t(locale, 'reportCoveragePageCut')}`);
    }
    if (report.coverage.pageCaptureCompromised) {
      lines.push(`- ${t(locale, 'reportCoveragePageCompromised')}`);
    }
    const gaps = coverageGaps(report.coverage, report.window.from).filter(
      (gap) => gap.kind === 'bridge',
    );
    for (const gap of gaps) {
      lines.push(
        `- ${t(locale, 'reportCoverageBridgeGap', {
          from: formatGapSeconds(gap.t),
          duration: formatGapSeconds(gap.durationMs ?? 0),
        })}`,
      );
    }
    lines.push(
      `- ${
        report.coverage.hidingEnabled
          ? t(locale, 'reportCoverageHidingOn')
          : t(locale, 'reportCoverageHidingOff')
      }`,
    );
    if (!report.coverage.hidingEnabled) {
      lines.push(`- ${t(locale, 'reportCoverageHidingOffWarn')}`);
      if (report.files.har) {
        lines.push(`- ${t(locale, 'reportCoverageHarPlain')}`);
      }
    }
    if (report.coverage.hidingEnabled && report.coverage.videoIncluded) {
      lines.push(`- ${t(locale, 'reportCoverageVideoPlain')}`);
    }
    lines.push(
      `- ${
        report.coverage.network === 'off'
          ? t(locale, 'reportCoverageNetworkOff')
          : t(locale, 'reportCoverageNetwork')
      }`,
    );
    lines.push(`- ${t(locale, 'reportCoveragePageWorld')}`);
    if (report.notHidden?.length) {
      lines.push(`## ${t(locale, 'reportNotHiddenTitle')}`);
      for (const note of report.notHidden) {
        lines.push(`- ${note}`);
      }
      lines.push('');
    }
  }
  lines.push(`## ${t(locale, 'reportSteps')}`);
  if (!report.steps.length) {
    lines.push(`- ${t(locale, 'reportNoSteps')}`);
  } else {
    report.steps.forEach((s, i) => {
      if (s.type === 'navigation') {
        const name = s.text?.trim() || s.url || '';
        lines.push(`${i + 1}. ${t(locale, 'stepOpen')} ${name}`.trim());
      } else if (s.type === 'keydown') {
        lines.push(
          `${i + 1}. ${
            s.text
              ? t(locale, 'stepKey', { text: s.text })
              : t(locale, 'stepKeyBare')
          }`,
        );
      } else {
        lines.push(
          `${i + 1}. ${
            s.text
              ? t(locale, 'stepClick', { text: s.text })
              : t(locale, 'stepClickPage')
          }`,
        );
      }
    });
  }
  lines.push('');
  lines.push(`## ${t(locale, 'reportErrors')}`);
  if (!report.errors.length) {
    lines.push(`- ${t(locale, 'reportNoErrors')}`);
  } else {
    for (const e of report.errors) {
      const stack = e.stack ? `\n\`${e.stack.split('\n')[0]}\`` : '';
      lines.push(`- ${e.message}${stack}`);
    }
  }
  lines.push('');
  lines.push(`## ${t(locale, 'reportFailed')}`);
  if (!report.failedRequests.length) {
    lines.push(`- ${t(locale, 'reportNoFailed')}`);
  } else {
    for (const r of report.failedRequests) {
      lines.push(`- ${r.method} ${r.url} → ${r.status} (${r.durationMs}ms)`);
    }
  }
  lines.push('');
  lines.push(`## ${t(locale, 'reportEnv')}`);
  lines.push(
    `${report.environment.userAgent} | ${report.environment.viewport.join('x')} @${report.environment.dpr} | ${report.environment.locale} | ${report.environment.timezone}`,
  );
  return maybeRedactText(obfuscate, lines.join('\n'), custom);
}
