/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { shouldRotateCaptureChannel, bootHookStolen, bootHookOwned } from '../../lib/inject-live';
import { savingRestoreAction } from '../../lib/save-progress';
import { reviewedCopyMatchesOriginal } from '../../lib/review-bind';
import { isSensitiveKey, CONFIDENTIAL_DOC_LABELS } from '../../lib/patterns';
import { redactJsonString, redactText } from '../../lib/redact';
import { sanitizePageWorldEvent } from '../../lib/page-event';
import { CircularBuffer, MAX_SCREENSHOTS } from '../../lib/buffer';
import {
  newCoverageDraft,
  serializeCoverage,
  markPageCaptureCompromised,
  markUnrecordedFrame,
} from '../../lib/coverage';
import {
  isClosedShadowHost,
  keydownFieldTypeFromEvent,
  maybeMaskKey,
} from '../../lib/describe-target';
import { buildReport } from '../../lib/report';
import { DEFAULT_SETTINGS } from '../../lib/types';
import { buildShareCopy } from '../../lib/share-copy';
import { buildZipBlob } from '../../lib/zip';
import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

describe('round 7 capture and restore', () => {
  it('keeps the live channel on a same-document reinjection', () => {
    expect(
      shouldRotateCaptureChannel({
        mode: 'all',
        mainAlive: true,
        bridgeAlive: true,
      }),
    ).toBe(false);
    expect(
      shouldRotateCaptureChannel({
        mode: 'all',
        mainAlive: false,
        bridgeAlive: false,
      }),
    ).toBe(true);
  });

  it('refuses a stolen boot hook and accepts an owned one', () => {
    expect(bootHookStolen({ bootExists: true, mainAlive: false })).toBe(true);
    expect(
      bootHookOwned({
        bootOk: true,
        mainAlive: true,
        configurable: false,
        isFunction: true,
      }),
    ).toBe(true);
  });

  it('does not treat another tab download as this save', () => {
    expect(
      savingRestoreAction({
        savedOk: false,
        downloadId: null,
        downloadState: 'complete',
      }),
    ).toBe('reexport');
    expect(
      savingRestoreAction({
        downloadId: 9,
        downloadState: 'complete',
      }),
    ).toBe('already-saved');
  });

  it('binds a reviewed copy to the held original', () => {
    expect(
      reviewedCopyMatchesOriginal({
        originalFilename: 'a.zip',
        originalSha256: 'abc',
        reviewedSourceFilename: 'a.zip',
        reviewedSourceSha256: 'abc',
      }),
    ).toBe(true);
    expect(
      reviewedCopyMatchesOriginal({
        originalFilename: 'a.zip',
        originalSha256: 'abc',
        reviewedSourceFilename: 'b.zip',
        reviewedSourceSha256: 'abc',
      }),
    ).toBe(false);
  });

  it('accepts heartbeat and capture-cut page notes', () => {
    expect(sanitizePageWorldEvent({ kind: 'heartbeat', t: 1, seq: 1 })?.kind).toBe(
      'heartbeat',
    );
    expect(sanitizePageWorldEvent({ kind: 'capture-cut', t: 1, seq: 2 })?.kind).toBe(
      'capture-cut',
    );
  });

  it('caps screenshots without dropping notes', () => {
    const buf = new CircularBuffer();
    buf.push({
      kind: 'console',
      t: 1,
      level: 'log',
      args: ['keep'],
    });
    for (let i = 0; i < MAX_SCREENSHOTS; i++) {
      buf.push({
        kind: 'screenshot',
        t: i + 2,
        id: `s${i}`,
        mime: 'image/jpeg',
        dataUrl: 'data:image/jpeg;base64,QQ==',
      });
    }
    const overflow = buf.push({
      kind: 'screenshot',
      t: 9_999,
      id: 'late',
      mime: 'image/jpeg',
      dataUrl: 'data:image/jpeg;base64,QQ==',
    });
    expect(overflow.result).toBe('trimmed');
    expect(buf.snapshot().filter((row) => row.kind === 'screenshot')).toHaveLength(
      MAX_SCREENSHOTS,
    );
    expect(buf.snapshot().some((row) => row.kind === 'console')).toBe(true);
  });

  it('serializes a compromised page capture', () => {
    const draft = newCoverageDraft(0, true);
    markPageCaptureCompromised(draft);
    const coverage = serializeCoverage(draft, {
      stoppedAt: 10,
      stopReason: 'user',
      videoIncluded: false,
      hidingEnabled: true,
    });
    expect(coverage.pageCaptureCompromised).toBe(true);
    expect(coverage.network).toBe('page-fetch-xhr');
  });

  it('keeps unrecorded frames distinct by frame id', () => {
    const draft = newCoverageDraft(0, true);
    markUnrecordedFrame(draft, 'https://ads.test', 2);
    markUnrecordedFrame(draft, 'https://ads.test', 3);
    const coverage = serializeCoverage(draft, {
      stoppedAt: 10,
      stopReason: 'user',
      videoIncluded: false,
      hidingEnabled: true,
    });
    expect(coverage.unrecordedFrames).toEqual([
      'https://ads.test (frame 2)',
      'https://ads.test (frame 3)',
    ]);
  });
});

describe('round 7 confidential document names', () => {
  it('hides a labeled identifier and a matching field name', () => {
    expect(CONFIDENTIAL_DOC_LABELS.length).toBeGreaterThan(20);
    expect(redactText('NIE: X1234567L')).toContain('[REDACTED]');
    expect(redactText('SSN 123-45-6789')).toContain('[REDACTED]');
    expect(redactText('passport A1234567')).toContain('[REDACTED]');
    expect(redactText('RUC 20123456789')).toContain('[REDACTED]');
    expect(redactText('CPF 12345678909')).toContain('[REDACTED]');
    expect(isSensitiveKey('passport')).toBe(true);
    expect(isSensitiveKey('iban')).toBe(true);
    expect(redactJsonString('{"passport":"X1234567"}')).toContain('[REDACTED]');
    expect(redactJsonString('{"passport":"X1234567"}')).not.toContain('X1234567');
    expect(redactText('DNI: 12345678A')).toContain('[REDACTED]');
    expect(redactText('RFC XAXX010101000')).toContain('[REDACTED]');
    expect(redactText('CLABE 032180000118359719')).toContain('[REDACTED]');
    expect(redactText('social security 123456789')).toContain('[REDACTED]');
    expect(redactText('cédula: 1234567890')).toContain('[REDACTED]');
    expect(redactText('número de cuenta 1234567890')).toContain('[REDACTED]');
    expect(isSensitiveKey('postcode')).toBe(false);
    expect(isSensitiveKey('special')).toBe(false);
    expect(isSensitiveKey('ci')).toBe(true);
  });

  it('leaves unlabeled RUC, CPF digits and SKUs visible', () => {
    expect(redactText('ref 20123456780')).toContain('20123456780');
    expect(redactText('id 12345678909')).toContain('12345678909');
    expect(redactText('SKU AB12CDEFGHIJKLM')).toContain('AB12CDEFGHIJKLM');
    const hash = Buffer.alloc(32, 7).toString('base64');
    expect(redactText(`digest ${hash}`)).toContain(hash);
    expect(redactText('token=[REDACTED]====')).toBe('token=[REDACTED]');
  });
});

describe('round 7 shadow and report', () => {
  it('does not treat a focused plain div as a closed field', () => {
    document.body.innerHTML = '<div id="host" tabindex="0"></div>';
    const host = document.getElementById('host')!;
    host.focus();
    const ev = new Event('keydown');
    Object.defineProperty(ev, 'target', { value: host });
    Object.defineProperty(ev, 'composedPath', {
      value: () => [host, document.body],
    });
    expect(keydownFieldTypeFromEvent(ev)).toBeUndefined();
    expect(maybeMaskKey('a', keydownFieldTypeFromEvent(ev), false)).toBe('a');
  });

  it('treats a focused empty host without an open shadow as closed', () => {
    document.body.innerHTML = '<div id="host" tabindex="0"></div>';
    const host = document.getElementById('host')!;
    host.focus();
    expect(isClosedShadowHost(host)).toBe(true);
  });

  it('omits an empty not-hidden section and keeps the report locale', async () => {
    const { report, markdown } = await buildReport(
      [
        {
          kind: 'env',
          t: 1,
          userAgent: 'ua',
          viewport: [1, 1],
          dpr: 1,
          locale: 'es',
          timezone: 'UTC',
          url: 'https://example.com',
          title: 'T',
        },
      ],
      { ...DEFAULT_SETTINGS, locale: 'es' },
      {
        baseT: 1,
        extensionVersion: '2.1.2',
        hasHar: false,
        hasVideo: false,
        screenshotFiles: [],
      },
    );
    expect(report.locale).toBe('es');
    expect(markdown).not.toContain('## Lo que no se ocultó');
    const schema = JSON.parse(
      readFileSync('schemas/report.schema.json', 'utf8'),
    ) as object;
    const ajv = new Ajv2020({ allErrors: true, strict: false });
    addFormats(ajv);
    const validate = ajv.compile(schema);
    expect(validate(report)).toBe(true);
  });

  it('rewrites a Spanish share copy in Spanish', async () => {
    const { blob } = await buildZipBlob(
      [
        {
          kind: 'env',
          t: 1,
          userAgent: 'ua',
          viewport: [800, 600],
          dpr: 1,
          locale: 'es',
          timezone: 'UTC',
          url: 'https://example.com',
          title: 'App',
        },
        { kind: 'click', t: 2, selector: 'button#go', text: 'Go' },
      ],
      { ...DEFAULT_SETTINGS, locale: 'es', videoEnabled: false },
      { extensionVersion: '2.1.2' },
    );
    const copied = await buildShareCopy(blob, {
      removeVideo: true,
      locale: 'en',
    });
    const JSZip = (await import('jszip')).default;
    const zip = await JSZip.loadAsync(copied.bytes);
    const md = await zip.file('report.md')!.async('string');
    expect(md).toContain('Informe de QuietReplay');
    expect(md).toContain('Qué hiciste');
  });
});
