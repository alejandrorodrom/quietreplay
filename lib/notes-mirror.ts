/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import { durableNotes } from './checkpoint-notes';
import type { CapturedEvent } from './types';

export type NotesBackup = {
  token: string;
  events: CapturedEvent[];
  savedAt: number;
};

const NOTES_PREFIX = 'quietreplay.notes.';

export function notesKey(tabId: number): string {
  return `${NOTES_PREFIX}${tabId}`;
}

const NOTES_QUOTA_CHARS = 8_000_000;

/** Session notes must fit the 10 MB session quota: no screenshots, no bodies. */
export function notesForMirror(events: CapturedEvent[]): CapturedEvent[] {
  const stripped = durableNotes(events).map((event) => {
    if (event.kind !== 'network') return event;
    const {
      requestBody: _requestBody,
      responseBody: _responseBody,
      requestEncoding: _requestEncoding,
      responseEncoding: _responseEncoding,
      ...rest
    } = event;
    void _requestBody;
    void _responseBody;
    void _requestEncoding;
    void _responseEncoding;
    return rest;
  });
  return trimNotesForQuota(stripped);
}

/** Drop oldest notes until the mirror fits the session quota. */
export function trimNotesForQuota(
  events: CapturedEvent[],
  maxChars = NOTES_QUOTA_CHARS,
): CapturedEvent[] {
  const env = events.find((event) => event.kind === 'env');
  const keptEnv = env ? [env] : [];
  let next = events.filter((event) => event.kind !== 'env');
  while (
    next.length > 0 &&
    JSON.stringify([...keptEnv, ...next]).length > maxChars
  ) {
    const drop = Math.max(1, Math.ceil(next.length / 10));
    next = next.slice(drop);
  }
  return [...keptEnv, ...next];
}

let chain: Promise<unknown> = Promise.resolve();

function enqueue<T>(op: () => Promise<T>): Promise<T> {
  const run = chain.then(op, op);
  chain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

export type NotesStore = {
  get: (keys: string | string[]) => Promise<Record<string, unknown>>;
  set: (items: Record<string, unknown>) => Promise<void>;
  remove: (keys: string | string[]) => Promise<void>;
};

function sessionStore(): NotesStore {
  return chrome.storage.session;
}

export async function persistNotesRow(
  tabId: number,
  row: NotesBackup,
  store: NotesStore = sessionStore(),
): Promise<void> {
  await enqueue(async () => {
    await store.set({ [notesKey(tabId)]: row });
  });
}

export async function deleteNotesRow(
  tabId: number,
  store: NotesStore = sessionStore(),
): Promise<void> {
  await enqueue(async () => {
    await store.remove(notesKey(tabId));
  });
}

export async function readNotesRow(
  tabId: number,
  store: NotesStore = sessionStore(),
): Promise<NotesBackup | undefined> {
  const key = notesKey(tabId);
  const data = await store.get(key);
  const row = data[key];
  if (!row || typeof row !== 'object') return undefined;
  return row as NotesBackup;
}

export async function readAllNotesRows(
  tabIds: number[],
  store: NotesStore = sessionStore(),
): Promise<Record<string, NotesBackup>> {
  const keys = tabIds.map(notesKey);
  if (!keys.length) return {};
  const data = await store.get(keys);
  const out: Record<string, NotesBackup> = {};
  for (const tabId of tabIds) {
    const row = data[notesKey(tabId)];
    if (row && typeof row === 'object') {
      out[String(tabId)] = row as NotesBackup;
    }
  }
  return out;
}

/** Test helper: wait until the serialized queue is idle. */
export async function flushNotesQueue(): Promise<void> {
  await chain;
}
