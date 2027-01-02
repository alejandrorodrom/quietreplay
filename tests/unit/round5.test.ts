/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
/** @vitest-environment happy-dom */
import { randomBytes } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import JSZip from 'jszip';
import {
  isClosedShadowHost,
  isEditableTarget,
  keydownFieldTypeFromEvent,
  maybeMaskKey,
} from '../../lib/describe-target';
import { collectSensitiveRects } from '../../lib/sensitive-rects';
import { ReplayGuard, MAX_SEQ_JUMP } from '../../lib/replay-guard';
import { mergeShots } from '../../lib/shot-store';
import { buildShareCopy } from '../../lib/share-copy';
import { trimNotesForQuota } from '../../lib/notes-mirror';
import {
  redactBody,
  redactConsoleArg,
  redactText,
  redactUrl,
} from '../../lib/redact';
import { isQuietReplayReport } from '../../lib/load-case';
import { applyManagedSettings, RESTRICTIVE_MANAGED } from '../../lib/settings';
import { DEFAULT_SETTINGS } from '../../lib/types';
import type { CapturedEvent } from '../../lib/types';
import type { ReportJson } from '../../lib/report';

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

function closedField(): { host: HTMLElement; input: HTMLInputElement } {
  const host = document.createElement('div');
  host.id = 'closed-host';
  const root = host.attachShadow({ mode: 'closed' });
  const input = document.createElement('input');
  input.type = 'text';
  root.append(input);
  document.body.append(host);
  return { host, input };
}

function stubClosedShadow(host: HTMLElement, input: HTMLInputElement) {
  vi.stubGlobal('chrome', {
    dom: {
      openOrClosedShadowRoot: (el: Element) =>
        el === host ? (input.getRootNode() as ShadowRoot) : el.shadowRoot,
    },
  });
}

describe('closed shadow fail-closed', () => {
  it('masks keys from a real closed shadow root', () => {
    const { host, input } = closedField();
    stubClosedShadow(host, input);
    expect(host.shadowRoot).toBeNull();
    expect(isClosedShadowHost(host)).toBe(true);
    expect(isEditableTarget(host)).toBe(true);
    const live = new KeyboardEvent('keydown', {
      key: 'c',
      bubbles: true,
      composed: true,
    });
    input.dispatchEvent(live);
    const fromEvent = new Event('keydown');
    Object.defineProperty(fromEvent, 'target', { value: host });
    Object.defineProperty(fromEvent, 'composedPath', {
      value: () => [host, document.body],
    });
    expect(keydownFieldTypeFromEvent(fromEvent)).toBe('unknown');
    expect(maybeMaskKey('c', keydownFieldTypeFromEvent(fromEvent), true)).toBe(
      '*',
    );
  });

  it('covers a closed shadow host when the inner field cannot be walked', () => {
    const { host } = closedField();
    host.getBoundingClientRect = () =>
      ({
        x: 4,
        y: 8,
        left: 4,
        top: 8,
        width: 40,
        height: 16,
        right: 44,
        bottom: 24,
        toJSON() {
          return {};
        },
      }) as DOMRect;
    vi.stubGlobal('chrome', {
      dom: {
        openOrClosedShadowRoot: (el: Element) => {
          if (el !== host) return el.shadowRoot;
          return {
            mode: 'closed',
            querySelectorAll() {
              throw new Error('closed');
            },
          } as unknown as ShadowRoot;
        },
      },
    });
    const rects = collectSensitiveRects();
    expect(rects.some((r) => r.x === 4 && r.y === 8 && r.w === 40)).toBe(true);
  });

  it('walks a closed root when chrome.dom can open it', () => {
    const { host, input } = closedField();
    stubClosedShadow(host, input);
    input.getBoundingClientRect = () =>
      ({
        x: 6,
        y: 10,
        left: 6,
        top: 10,
        width: 20,
        height: 10,
        right: 26,
        bottom: 20,
        toJSON() {
          return {};
        },
      }) as DOMRect;
    const rects = collectSensitiveRects();
    expect(rects.some((r) => r.x === 6 && r.y === 10 && r.w === 20)).toBe(true);
  });
});

describe('replay jump cap', () => {
  it('rejects a huge sequence jump and MAX_SAFE_INTEGER', () => {
    const guard = new ReplayGuard();
    expect(guard.accept('ch', 1)).toBe(true);
    expect(guard.accept('ch', 1 + MAX_SEQ_JUMP + 1)).toBe(false);
    expect(guard.accept('ch', Number.MAX_SAFE_INTEGER)).toBe(false);
    expect(guard.accept('ch', 2)).toBe(true);
  });
});

describe('screenshot merge', () => {
  it('restores stored shots that the checkpoint omitted', () => {
    const events: CapturedEvent[] = [
      { kind: 'click', t: 1, selector: 'button' },
    ];
    const shots: CapturedEvent[] = [
      {
        kind: 'screenshot',
        t: 2,
        id: 's-2',
        mime: 'image/jpeg',
        dataUrl: 'data:image/jpeg;base64,xx',
      },
    ];
    expect(mergeShots(events, shots).some((e) => e.kind === 'screenshot')).toBe(
      true,
    );
  });
});

describe('share copy', () => {
  it('is not a byte-identical clone of the original ZIP', async () => {
    const zip = new JSZip();
    zip.file(
      'report.json',
      JSON.stringify({ schema: 'quietreplay/v2', files: { video: 'video.webm' } }),
    );
    zip.file('video.webm', new Uint8Array([1, 2, 3]));
    const source = await zip.generateAsync({ type: 'blob' });
    const original = new Uint8Array(await source.arrayBuffer());
    const copied = await buildShareCopy(source, { removeVideo: false });
    expect(copied.bytes.byteLength).not.toBe(0);
    expect(Buffer.from(copied.bytes).equals(Buffer.from(original))).toBe(false);
    const out = await JSZip.loadAsync(copied.bytes);
    const report = JSON.parse(await out.file('report.json')!.async('string')) as {
      shareCopy?: boolean;
    };
    expect(report.shareCopy).toBe(true);
    expect(out.file('video.webm')).toBeTruthy();
  });

  it('drops the video when the review asked for that', async () => {
    const zip = new JSZip();
    zip.file(
      'report.json',
      JSON.stringify({
        schema: 'quietreplay/v2',
        files: { video: 'video.webm' },
        coverage: { videoIncluded: true },
      }),
    );
    zip.file('video.webm', new Uint8Array([1, 2, 3]));
    const source = await zip.generateAsync({ type: 'blob' });
    const copied = await buildShareCopy(source, { removeVideo: true });
    expect(copied.omittedVideo).toBe(true);
    const out = await JSZip.loadAsync(copied.bytes);
    expect(out.file('video.webm')).toBeFalsy();
  });

  it('rewrites an unreadable report so the copy still differs', async () => {
    const zip = new JSZip();
    zip.file('report.json', '{not-json');
    const source = await zip.generateAsync({ type: 'blob' });
    const copied = await buildShareCopy(source, { removeVideo: false });
    const out = await JSZip.loadAsync(copied.bytes);
    const report = JSON.parse(await out.file('report.json')!.async('string')) as {
      shareCopy?: boolean;
    };
    expect(report.shareCopy).toBe(true);
  });
});

describe('redaction leftovers', () => {
  it('covers SAML, short base64 JSON, spaced IBANs and encoded console URLs', () => {
    const saml = Buffer.from(
      '<samlp:Response><saml:Assertion>secret-token</saml:Assertion></samlp:Response>',
    ).toString('base64');
    expect(redactBody(`SAMLResponse=${saml}`, 'application/x-www-form-urlencoded')).not.toContain(
      'secret-token',
    );
    const deflated = deflateRawSync(
      Buffer.from(
        `<samlp:Response>${randomBytes(120).toString('hex')}</samlp:Response>`,
      ),
    ).toString('base64');
    expect(deflated.length).toBeGreaterThanOrEqual(64);
    expect(redactText(`payload ${deflated}`)).not.toContain(deflated);
    const json = Buffer.from('{"password":"x"}').toString('base64');
    expect(
      redactUrl(`https://x.test/cb?blob=${encodeURIComponent(json)}`),
    ).not.toContain('password');
    expect(redactText('IBAN ES91 2100 0418 4502 0005 1332')).toContain(
      '[REDACTED]',
    );
    expect(
      redactConsoleArg('go redirect=%2Fcb%3Faccess_token%3Dsekrit'),
    ).not.toContain('sekrit');
    expect(redactText('password＝hunter2')).not.toContain('hunter2');
    const xml = redactBody(
      '<wrap><![CDATA[{"password":"hunter2"}]]></wrap>',
      'application/xml',
    );
    expect(xml).not.toContain('hunter2');
  });

  it('leaves labeled-false RUC, SKU, hash and redacted leftovers visible', () => {
    expect(redactText('ref 20123456780')).toContain('20123456780');
    expect(redactText('RUC 20123456789')).toContain('[REDACTED]');
    expect(redactText('SKU AB12CDEFGHIJKLM')).toContain('AB12CDEFGHIJKLM');
    const hash = Buffer.alloc(32, 7).toString('base64');
    expect(hash).toHaveLength(44);
    expect(redactText(`digest ${hash}`)).toContain(hash);
    expect(redactText('token=[REDACTED]====')).toContain('[REDACTED]');
  });
});

describe('report schema and policy', () => {
  it('rejects a v2 report that is missing required files', () => {
    expect(
      isQuietReplayReport({
        schema: 'quietreplay/v2',
        createdAt: '2026-11-26T12:00:00.000Z',
      }),
    ).toBe(false);
  });

  it('applies the restrictive policy object used after a managed read failure', () => {
    const loaded = applyManagedSettings(DEFAULT_SETTINGS, RESTRICTIVE_MANAGED);
    expect(loaded.obfuscationEnabled).toBe(true);
    expect(loaded.videoEnabled).toBe(false);
    expect(loaded.captureBodies).toBe(false);
    expect(loaded.managed.requireReviewBeforeShare).toBe(true);
  });
});

describe('notes quota trim', () => {
  it('drops the oldest notes when the mirror is too large', () => {
    const events: CapturedEvent[] = Array.from({ length: 20 }, (_, i) => ({
      kind: 'click' as const,
      t: i,
      selector: `button-${i}`,
      text: 'x'.repeat(50),
    }));
    const trimmed = trimNotesForQuota(events, 200);
    expect(trimmed.length).toBeLessThan(events.length);
    expect(trimmed[trimmed.length - 1]?.t).toBe(19);
  });
});

describe('report shape used by share copies', () => {
  it('accepts a minimal valid report', () => {
    const report = {
      schema: 'quietreplay/v1',
      createdAt: '2026-11-26T12:00:00.000Z',
      page: { url: 'https://example.com', title: 'A' },
      files: {
        har: null,
        console: 'console.json',
        events: 'events.json',
        screenshots: [],
        video: null,
      },
      redaction: { version: 1, enabled: false, customRules: 0 },
    } as unknown as ReportJson;
    expect(isQuietReplayReport(report)).toBe(true);
  });
});
