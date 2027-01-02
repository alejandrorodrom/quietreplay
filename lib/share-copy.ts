/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import JSZip from 'jszip';
import { renderReportMarkdown, type ReportJson } from './report';
import type { Locale } from './types';

export type ShareCopyOpts = {
  removeVideo: boolean;
  locale?: Locale;
};

export type ShareCopyResult = {
  bytes: Uint8Array;
  omittedVideo: boolean;
  hadVideo: boolean;
  hasHar: boolean;
  hasConsole: boolean;
  encrypted?: boolean;
};

async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(hash)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function rewriteManifest(zip: JSZip): Promise<void> {
  const filesMeta: Record<string, string> = {};
  const paths = Object.keys(zip.files).filter(
    (p) => !zip.files[p]!.dir && p !== 'manifest.json',
  );
  for (const path of paths) {
    const file = zip.file(path);
    if (!file) continue;
    filesMeta[path] = await sha256Hex(await file.async('arraybuffer'));
  }
  let extensionVersion = '';
  const prev = zip.file('manifest.json');
  if (prev) {
    try {
      const parsed = JSON.parse(await prev.async('string')) as {
        extensionVersion?: string;
      };
      extensionVersion = parsed.extensionVersion ?? '';
    } catch {
      extensionVersion = '';
    }
  }
  zip.file(
    'manifest.json',
    JSON.stringify(
      {
        extensionVersion,
        createdAt: new Date().toISOString(),
        files: filesMeta,
      },
      null,
      2,
    ),
  );
}

export function shareCopyContents(opts: {
  omittedVideo: boolean;
  hadVideo: boolean;
  hasHar: boolean;
  hasConsole: boolean;
  locale: Locale;
}): string {
  const parts: string[] = [];
  parts.push(opts.locale === 'es' ? 'clics' : 'clicks');
  if (opts.hasConsole) {
    parts.push(opts.locale === 'es' ? 'mensajes de la página' : 'page messages');
  }
  if (opts.hasHar) {
    parts.push(opts.locale === 'es' ? 'lista de red' : 'network list');
  }
  if (opts.hadVideo && !opts.omittedVideo) {
    parts.push(opts.locale === 'es' ? 'video' : 'video');
  }
  const joined = parts.join(opts.locale === 'es' ? ', ' : ', ');
  if (opts.omittedVideo) {
    return opts.locale === 'es'
      ? `Copia guardada: ${joined}; sin video.`
      : `Copy saved: ${joined}; no video.`;
  }
  return opts.locale === 'es'
    ? `Copia guardada: ${joined}.`
    : `Copy saved: ${joined}.`;
}

/**
 * Build a share copy from a saved recording. Always rewrites report.json so
 * the copy is not a byte-identical clone, and drops the video when asked.
 */
export async function buildShareCopy(
  source: Blob,
  opts: ShareCopyOpts,
): Promise<ShareCopyResult> {
  const zip = await JSZip.loadAsync(source);
  const hadVideo = Boolean(zip.file('video.webm'));
  const hasHar = Boolean(zip.file('network.har'));
  const hasConsole = Boolean(zip.file('console.json'));
  let omittedVideo = false;
  if (opts.removeVideo && hadVideo) {
    zip.remove('video.webm');
    omittedVideo = true;
  }
  const reportFile = zip.file('report.json');
  if (reportFile) {
    try {
      const report = JSON.parse(await reportFile.async('string')) as ReportJson;
      const locale: Locale =
        report.locale === 'es' || report.locale === 'en'
          ? report.locale
          : (opts.locale ?? 'en');
      report.shareCopy = true;
      if (omittedVideo) {
        if (report.files) report.files.video = null;
        if (report.coverage) report.coverage.videoIncluded = false;
        if (Array.isArray(report.notHidden)) {
          report.notHidden = report.notHidden.filter(
            (note) => !/video/i.test(note),
          );
        }
      }
      zip.file('report.json', JSON.stringify(report, null, 2));
      if (report.page && report.files && report.redaction) {
        zip.file(
          'report.md',
          renderReportMarkdown(
            report,
            locale,
            [],
            report.redaction.enabled === true,
          ),
        );
      }
    } catch {
      zip.file(
        'report.json',
        JSON.stringify({ schema: 'quietreplay/v2', shareCopy: true }, null, 2),
      );
    }
  }
  await rewriteManifest(zip);
  const bytes = new Uint8Array(await zip.generateAsync({ type: 'arraybuffer' }));
  return { bytes, omittedVideo, hadVideo, hasHar, hasConsole };
}
