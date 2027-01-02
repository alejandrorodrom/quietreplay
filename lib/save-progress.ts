/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

/** Decide what a service-worker restart should do with a tab stuck in `saving`. */
export function savingRestoreAction(opts: {
  savedOk?: boolean;
  downloadId?: number | null;
  downloadState?: string | null;
}): 'already-saved' | 'reexport' {
  if (opts.savedOk) return 'already-saved';
  if (opts.downloadId != null && opts.downloadState === 'complete') {
    return 'already-saved';
  }
  return 'reexport';
}
