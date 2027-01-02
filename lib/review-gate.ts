/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

/** Only the viewer may mark a file reviewed or release the held ZIP. */
export function isViewerSender(
  senderUrl: string | undefined,
  viewerUrl: string,
): boolean {
  return Boolean(senderUrl?.startsWith(viewerUrl));
}

/** The checkbox action is the only way to mark a held file as reviewed. */
export function canMarkReviewed(confirmed: unknown): boolean {
  return confirmed === true;
}

/**
 * Release may run only after the viewer confirmed the review and stored
 * the reviewed copy. A popup message cannot skip that step.
 */
export function canReleaseReviewed(opts: {
  confirmed: unknown;
  alreadyReviewed: boolean;
  hasReviewedExport: boolean;
  fromCheckbox: boolean;
}): boolean {
  if (opts.fromCheckbox && !canMarkReviewed(opts.confirmed)) return false;
  if (!opts.fromCheckbox && !opts.alreadyReviewed) return false;
  return opts.hasReviewedExport;
}
