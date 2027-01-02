import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect, test } from '@playwright/test';

const extensionPath = path.resolve('.output/chrome-mv3');
const closedShadowHtml = path.resolve('tests/e2e/fixtures/closed-shadow.html');

function unpackedExtensionId(dir: string): string {
  const hex = createHash('sha256').update(dir).digest('hex').slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + Number.parseInt(c, 16))).join('');
}

test('popup cannot release a review, and a closed shadow field receives a real key', async () => {
  test.setTimeout(45_000);
  const html = await readFile(closedShadowHtml, 'utf8');
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(html);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as { port: number };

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
    const released = await popup.evaluate(async () => {
      return chrome.runtime.sendMessage({ type: 'qr:release-reviewed' });
    });
    expect(released).toEqual({ ok: false });

    const page = await context.newPage();
    await page.goto(`http://127.0.0.1:${port}/`);
    await page.evaluate(() => {
      (window as unknown as { focusSecret: () => void }).focusSecret();
    });
    await page.keyboard.type('hunter2');
    await expect(page.locator('#status')).toHaveText('typed');
    await expect(page.locator('#child')).toBeVisible();

    const viewer = await context.newPage();
    await viewer.goto(`chrome-extension://${extensionId}/viewer.html`);
    await expect(viewer.locator('#save-bundle')).toBeVisible();
  } finally {
    await context.close();
    server.close();
  }
});
