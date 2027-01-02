/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import { redactBodyStoreKey } from './buffer';
import { maybeMaskKey } from './describe-target';
import {
  maybeRedactBody,
  maybeRedactConsoleArg,
  maybeRedactHeaders,
  maybeRedactText,
  maybeRedactUrl,
} from './maybe-redact';
import type { CustomRedactionRule } from './redact';
import type { PersistedSession, StoredBody } from './session-store';
import type { CapturedEvent, Settings } from './types';

function headerContentType(
  headers: Record<string, string> | undefined,
): string | undefined {
  if (!headers) return undefined;
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === 'content-type' && value) return value;
  }
  return undefined;
}

/** Same redaction as the ZIP export, applied before a checkpoint is stored. */
export function redactCapturedEvent(
  event: CapturedEvent,
  settings: Pick<Settings, 'obfuscationEnabled' | 'customRedactionRules'>,
): CapturedEvent {
  const obfuscate = settings.obfuscationEnabled;
  const custom: CustomRedactionRule[] = settings.customRedactionRules;
  switch (event.kind) {
    case 'console':
      return {
        ...event,
        source: event.source
          ? maybeRedactConsoleArg(obfuscate, event.source, custom)
          : undefined,
        args: event.args.map((a) => maybeRedactConsoleArg(obfuscate, a, custom)),
        stack: event.stack
          ? maybeRedactConsoleArg(obfuscate, event.stack, custom)
          : undefined,
      };
    case 'error':
      return {
        ...event,
        message: maybeRedactConsoleArg(obfuscate, event.message, custom),
        stack: event.stack
          ? maybeRedactConsoleArg(obfuscate, event.stack, custom)
          : undefined,
        source: event.source
          ? maybeRedactConsoleArg(obfuscate, event.source, custom)
          : undefined,
      };
    case 'network':
      return {
        ...event,
        url: maybeRedactUrl(obfuscate, event.url, custom),
        requestHeaders: event.requestHeaders
          ? maybeRedactHeaders(obfuscate, event.requestHeaders, custom)
          : undefined,
        responseHeaders: event.responseHeaders
          ? maybeRedactHeaders(obfuscate, event.responseHeaders, custom)
          : undefined,
        requestBody: event.requestBody
          ? maybeRedactBody(
              obfuscate,
              event.requestBody,
              headerContentType(event.requestHeaders),
              custom,
              event.requestEncoding,
            )
          : undefined,
        responseBody: event.responseBody
          ? maybeRedactBody(
              obfuscate,
              event.responseBody,
              headerContentType(event.responseHeaders),
              custom,
              event.responseEncoding,
            )
          : undefined,
      };
    case 'click':
    case 'keydown':
      return {
        ...event,
        text: event.text
          ? maybeRedactText(obfuscate, event.text, custom)
          : undefined,
        key: maybeMaskKey(event.key, event.inputType, obfuscate),
      };
    case 'navigation':
      return {
        ...event,
        url: maybeRedactUrl(obfuscate, event.url, custom),
        title: maybeRedactText(obfuscate, event.title, custom),
      };
    case 'env':
      return {
        ...event,
        userAgent: maybeRedactText(obfuscate, event.userAgent, custom),
        url: maybeRedactUrl(obfuscate, event.url, custom),
        title: maybeRedactText(obfuscate, event.title, custom),
      };
    default:
      return event;
  }
}

function redactBodyRow(
  body: StoredBody,
  settings: Pick<Settings, 'obfuscationEnabled' | 'customRedactionRules'>,
): StoredBody {
  return {
    ...body,
    body: maybeRedactBody(
      settings.obfuscationEnabled,
      body.body,
      undefined,
      settings.customRedactionRules,
      body.encoding,
    ),
  };
}

export function redactSessionForStore(
  session: PersistedSession,
  settings: Pick<Settings, 'obfuscationEnabled' | 'customRedactionRules'>,
): PersistedSession {
  return {
    ...session,
    events: session.events.map((event) => redactCapturedEvent(event, settings)),
    bodies: session.bodies.map(([key, body]) => [
      settings.obfuscationEnabled
        ? redactBodyStoreKey(key, (url) =>
            maybeRedactUrl(true, url, settings.customRedactionRules),
          )
        : key,
      redactBodyRow(body, settings),
    ]),
  };
}
