/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import { CircularBuffer } from './buffer';
import type { NotesBackup } from './notes-mirror';
import type { CapturedEvent } from './types';

export type { NotesBackup };

/** Notes that must survive a service-worker restart even if IndexedDB is late. */
export function durableNotes(events: CapturedEvent[]): CapturedEvent[] {
  return events.filter((event) => event.kind !== 'screenshot');
}

export function checkpointEventKey(event: CapturedEvent): string {
  switch (event.kind) {
    case 'click':
      return `click|${event.t}|${event.selector ?? ''}|${event.text ?? ''}`;
    case 'keydown':
      return `keydown|${event.t}|${event.selector ?? ''}|${event.key ?? ''}`;
    case 'navigation':
      return `navigation|${event.t}|${event.url ?? ''}`;
    case 'network':
      return `network|${event.t}|${event.method ?? ''}|${event.url ?? ''}|${event.requestId ?? ''}`;
    case 'console':
      return `console|${event.t}|${event.level}|${event.args.join('\u0001')}`;
    case 'error':
      return `error|${event.t}|${event.message}`;
    case 'env':
      return `env|${event.t}|${event.url ?? ''}`;
    case 'screenshot':
      return `screenshot|${event.t}|${event.id}`;
    default:
      return `${(event as CapturedEvent).kind}|${(event as CapturedEvent).t}`;
  }
}

export function mergeCheckpointEvents(
  stored: CapturedEvent[],
  notes: CapturedEvent[],
): CapturedEvent[] {
  const byKey = new Map<string, CapturedEvent>();
  for (const event of stored) byKey.set(checkpointEventKey(event), event);
  for (const event of notes) {
    const key = checkpointEventKey(event);
    if (!byKey.has(key)) byKey.set(key, event);
  }
  return [...byKey.values()].sort((a, b) => a.t - b.t);
}

export function restoreBufferFromCheckpoint(
  storedEvents: CapturedEvent[],
  notes: CapturedEvent[] = [],
  shots: CapturedEvent[] = [],
): CircularBuffer {
  const buffer = new CircularBuffer();
  for (const event of mergeCheckpointEvents(storedEvents, notes)) {
    if (event.kind === 'screenshot') continue;
    buffer.push(event);
  }
  for (const shot of shots) {
    if (shot.kind === 'screenshot') buffer.push(shot);
  }
  return buffer;
}

export function notesForTab(
  backup: Record<string, NotesBackup> | undefined,
  tabId: number,
  token: string,
): CapturedEvent[] {
  const row = backup?.[String(tabId)];
  if (!row || row.token !== token) return [];
  return durableNotes(row.events ?? []);
}
