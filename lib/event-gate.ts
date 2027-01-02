/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

/** Holds page notes until the service worker has restored armed tabs. */
export class EventGate<T> {
  private ready = false;
  private pending: T[] = [];

  get isReady(): boolean {
    return this.ready;
  }

  push(item: T): T[] {
    if (this.ready) return [item];
    this.pending.push(item);
    return [];
  }

  open(): T[] {
    this.ready = true;
    const queued = this.pending;
    this.pending = [];
    return queued;
  }
}
