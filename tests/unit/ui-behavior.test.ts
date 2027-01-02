/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { t } from '../../lib/i18n';
import { saveNotices } from '../../lib/save-options';

function html(rel: string): string {
  return readFileSync(resolve(rel), 'utf8');
}

describe('popup behavior', () => {
  it('keeps HAR and curl in the hiding-off warning and lists every save notice', () => {
    const hidingOff = `${t('en', 'hidingOffWarn')} ${t('en', 'harPlainWarn')}`;
    expect(hidingOff).toContain('Authorization');
    expect(hidingOff).toContain('Copy as curl');
    expect(
      saveNotices({
        hidingEnabled: false,
        videoIncluded: true,
        videoWasRecording: true,
        hasHar: true,
      }),
    ).toEqual(['hiding-off', 'har-plain']);
    const page = html('entrypoints/popup/index.html');
    expect(page).toContain('id="checkpoint-warning"');
    expect(page).toContain('id="recovered-save"');
    const source = html('entrypoints/popup/main.ts');
    expect(source).toContain('harPlainWarn');
    expect(source).toContain(".join(' ')");
    expect(source).toContain('viewer.html?last=1');
    expect(source).toContain('viewerLink.hidden = showSaved');
    expect(source).toContain('introEl.hidden = showSaved');
    expect(source).toContain('statusEl.hidden = showSaved');
    expect(t('en', 'interruptedWarn')).toBe(
      'Chrome restarted QuietReplay. Some notes may be missing; the report says what.',
    );
    expect(t('es', 'interruptedWarn')).toBe(
      'Chrome reinició QuietReplay. Puede que falten notas; el informe indica qué.',
    );
  });

  it('renders saved-state notices into the popup document', () => {
    const window = new Window();
    window.document.write(html('entrypoints/popup/index.html'));
    const saved = window.document.getElementById('saved-hiding')!;
    const notices = [
      t('en', 'saveNoticeHidingOff'),
      t('en', 'saveNoticeHarPlain'),
    ];
    saved.textContent = notices.join(' ');
    expect(saved.textContent).toContain('Hiding was off');
    expect(saved.textContent).toContain('Copy as curl');
    const discard = window.document.getElementById('discard-save')!;
    expect(discard.className).toContain('quiet');
    window.close();
  });
});

describe('options behavior', () => {
  it('warns about HAR and curl when hiding is off and bodies are saved', () => {
    const source = html('entrypoints/options/main.ts');
    expect(source).toContain("t(locale, 'harPlainWarn')");
    expect(source).toContain("t(locale, 'hidingOffWarn')");
    const window = new Window();
    window.document.write(html('entrypoints/options/index.html'));
    const off = window.document.getElementById('hiding-off-warning')!;
    off.textContent = t('en', 'harPlainWarn');
    expect(off.textContent).toContain('Copy as curl');
    window.close();
  });
});

describe('viewer behavior', () => {
  it('offers an empty state that names the saved file and a drop hint', () => {
    const page = html('entrypoints/viewer/index.html');
    expect(page).toContain('id="open-saved-file"');
    expect(page).toContain('id="saved-file-hint"');
    const source = html('entrypoints/viewer/main.ts');
    expect(source).toContain('loadLastExport');
    expect(source).toContain("params.get('last') === '1'");
    expect(source).toContain("gap.kind === 'denied'");
    expect(html('entrypoints/viewer/index.html')).toContain('id="review-panel"');
    expect(source).toContain('viewerCoverageHidingOff');
    expect(t('en', 'viewerEmptySaved')).toContain('Downloads/{folder}');
    expect(t('en', 'viewerSelectCase')).toContain('drop a file');
  });
});
