/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

/**
 * Monotonic wall-clock milliseconds. Survives system clock jumps better
 * than Date.now() because it is anchored to performance.timeOrigin.
 */
export function nowMs(): number {
  try {
    if (
      typeof performance !== 'undefined' &&
      typeof performance.now === 'function' &&
      typeof performance.timeOrigin === 'number' &&
      Number.isFinite(performance.timeOrigin)
    ) {
      return performance.timeOrigin + performance.now();
    }
  } catch {
    /* fall through */
  }
  return Date.now();
}
