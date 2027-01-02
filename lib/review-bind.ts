/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

/** A reviewed copy may be released only when it is bound to the held original. */
export function reviewedCopyMatchesOriginal(opts: {
  originalFilename: string;
  originalSha256: string;
  reviewedSourceFilename?: string;
  reviewedSourceSha256?: string;
}): boolean {
  if (!opts.reviewedSourceFilename || !opts.reviewedSourceSha256) return false;
  return (
    opts.reviewedSourceFilename === opts.originalFilename &&
    opts.reviewedSourceSha256 === opts.originalSha256
  );
}

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(hash)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
