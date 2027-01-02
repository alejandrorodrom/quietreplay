/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import JSZip from 'jszip';

export type ShareCopyOpts = {
  removeVideo: boolean;
};

export type ShareCopyResult = {
  bytes: Uint8Array;
  omittedVideo: boolean;
  hadVideo: boolean;
};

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
  let omittedVideo = false;
  if (opts.removeVideo && hadVideo) {
    zip.remove('video.webm');
    omittedVideo = true;
  }
  const reportFile = zip.file('report.json');
  if (reportFile) {
    try {
      const report = JSON.parse(await reportFile.async('string')) as {
        files?: { video?: string | null };
        coverage?: { videoIncluded?: boolean } | null;
        shareCopy?: boolean;
      };
      report.shareCopy = true;
      if (omittedVideo) {
        if (report.files) report.files.video = null;
        if (report.coverage) report.coverage.videoIncluded = false;
      }
      zip.file('report.json', JSON.stringify(report, null, 2));
    } catch {
      zip.file(
        'report.json',
        JSON.stringify({ schema: 'quietreplay/v2', shareCopy: true }, null, 2),
      );
    }
  }
  const bytes = new Uint8Array(await zip.generateAsync({ type: 'arraybuffer' }));
  return { bytes, omittedVideo, hadVideo };
}
