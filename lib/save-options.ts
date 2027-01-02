/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import type { Settings } from './types';

/**
 * Popup sends an explicit choice. Shortcuts and bare save messages omit it:
 * leave the video out when hiding is on, because hiding never covers video.
 */
export function resolveIncludeVideo(
  explicit: boolean | undefined,
  settings: Pick<Settings, 'obfuscationEnabled' | 'videoEnabled'>,
): boolean {
  if (!settings.videoEnabled) return false;
  if (typeof explicit === 'boolean') return explicit;
  return !settings.obfuscationEnabled;
}

export type SaveNoticeKind =
  | 'video-plain'
  | 'video-omitted'
  | 'har-plain'
  | 'hiding-off'
  | 'video-lost';

export function saveNotices(opts: {
  hidingEnabled: boolean;
  videoIncluded: boolean;
  videoWasRecording: boolean;
  hasHar: boolean;
  captureBodies?: boolean;
  recovered?: boolean;
}): SaveNoticeKind[] {
  const notices: SaveNoticeKind[] = [];
  if (opts.hidingEnabled && opts.videoIncluded) notices.push('video-plain');
  if (opts.hidingEnabled && opts.videoWasRecording && !opts.videoIncluded) {
    notices.push('video-omitted');
  }
  if (opts.recovered && opts.videoWasRecording && !opts.videoIncluded) {
    notices.push('video-lost');
  }
  if (!opts.hidingEnabled) {
    notices.push('hiding-off');
    if (opts.hasHar || opts.captureBodies) notices.push('har-plain');
  }
  return notices;
}
