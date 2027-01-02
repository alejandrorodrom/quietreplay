import { createHash } from 'node:crypto';
import path from 'node:path';
import { unlink, writeFile } from 'node:fs/promises';
import { chromium, expect, test } from '@playwright/test';
import { buildZipBlob } from '../../lib/zip';
import { DEFAULT_SETTINGS } from '../../lib/types';

const extensionPath = path.resolve('.output/chrome-mv3');

function unpackedExtensionId(dir: string): string {
  const hex = createHash('sha256').update(dir).digest('hex').slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + Number.parseInt(c, 16))).join('');
}

test('popup, options, and review-before-share viewer', async () => {
  test.setTimeout(45_000);
  const { blob } = await buildZipBlob(
    [
      {
        kind: 'env',
        t: 1,
        userAgent: 'pw',
        viewport: [800, 600],
        dpr: 1,
        locale: 'en',
        timezone: 'UTC',
        url: 'https://example.com/app',
        title: 'App',
      },
      { kind: 'click', t: 2, selector: 'button#go', text: 'Go' },
      {
        kind: 'network',
        t: 3,
        method: 'GET',
        url: 'https://example.com/api',
        status: 200,
        durationMs: 4,
        resourceType: 'fetch',
      },
    ],
    { ...DEFAULT_SETTINGS, obfuscationEnabled: true },
    { extensionVersion: '2.1.2' },
  );
  const zipPath = path.resolve('tests/e2e/round5-ui-case.zip');
  await writeFile(zipPath, Buffer.from(await blob.arrayBuffer()));

  const context = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  });
  try {
    const boot = await context.newPage();
    await boot.goto('about:blank');
    const sw = context.serviceWorkers()[0];
    const extensionId = sw
      ? new URL(sw.url()).host
      : unpackedExtensionId(extensionPath);

    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(popup.locator('#toggle')).toContainText('Record');

    const options = await context.newPage();
    await options.goto(`chrome-extension://${extensionId}/options.html`);
    await expect(options.locator('#options-form')).toBeVisible();
    await expect(options.locator('#managed-failed')).toBeHidden();

    const viewer = await context.newPage();
    await viewer.goto(`chrome-extension://${extensionId}/viewer.html`);
    await viewer.setInputFiles('#file-input', zipPath);
    await expect(viewer.locator('#review-panel')).toBeVisible();
    const rows = await viewer.locator('#review-list').innerText();
    expect(rows).toContain('Clicks and keys');
    expect(rows).toContain('Not included');
    expect(rows).toContain('round5-ui-case.zip');
    await expect(viewer.locator('#review-remove-video')).toBeHidden();
    await expect(viewer.locator('#review-shots')).toBeHidden();
    await expect(viewer.locator('#review-network')).toBeVisible();
    await viewer.click('#review-network');
    await expect(viewer.locator('#network-heading')).toHaveText('Network list');
    await expect(viewer.locator('#network-list li')).not.toHaveCount(0);
    await viewer.check('#review-confirm');
    await viewer.click('#review-save');
    await expect(viewer.locator('#review-status')).toContainText(
      /Copy saved|Copia guardada/,
      { timeout: 10_000 },
    );
  } finally {
    await context.close();
    await unlink(zipPath).catch(() => undefined);
  }
});
