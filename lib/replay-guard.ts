/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

/** Largest forward jump accepted on one channel. A huge seq must not freeze capture. */
export const MAX_SEQ_JUMP = 10_000;

/** Per-channel sequence: reject a signed page note that was already accepted. */
export class ReplayGuard {
  private last = new Map<string, number>();

  accept(channel: string, seq: number): boolean {
    if (!channel || !Number.isInteger(seq) || seq < 1) return false;
    if (seq >= Number.MAX_SAFE_INTEGER) return false;
    const prev = this.last.get(channel) ?? 0;
    if (seq <= prev) return false;
    if (seq - prev > MAX_SEQ_JUMP) return false;
    this.last.set(channel, seq);
    return true;
  }

  reset(channel?: string): void {
    if (channel) this.last.delete(channel);
    else this.last.clear();
  }
}
