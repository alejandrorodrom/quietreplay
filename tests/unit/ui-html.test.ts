/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { en } from '../../locales/en';
import { es } from '../../locales/es';

function html(rel: string): string {
  return readFileSync(resolve(rel), 'utf8');
}

describe('extension pages', () => {
  it('loads the popup with Record, viewer button and privacy dialog', () => {
    const page = html('entrypoints/popup/index.html');
    expect(page).toContain('id="toggle"');
    expect(page).toContain('id="viewer"');
    expect(page).toContain('id="privacy-dialog"');
    expect(page).toContain('aria-describedby="privacy-ask-body"');
    expect(page).toContain('id="saved-panel"');
    expect(page).toContain('id="open-viewer"');
    expect(page).toContain('id="show-folder"');
    expect(page).toContain('role="status"');
  });

  it('loads the options page with hiding and folder fields', () => {
    const page = html('entrypoints/options/index.html');
    expect(page).toContain('id="options-form"');
    expect(page).toContain('id="obfuscationEnabled"');
    expect(page).toContain('id="downloadSubfolder"');
  });

  it('loads the viewer with a video player that can hide', () => {
    const page = html('entrypoints/viewer/index.html');
    expect(page).toContain('id="video-player"');
    expect(page).toContain('id="coverage-legend"');
    expect(page).toContain('id="entry-curl-warning"');
    expect(page).toContain('id="steps-list"');
    expect(page).toContain('id="open-saved-file"');
  });
});

describe('locale catalogs', () => {
  it('keeps English and Spanish keys in sync', () => {
    expect(Object.keys(es).sort()).toEqual(Object.keys(en).sort());
  });
});
