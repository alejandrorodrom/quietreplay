import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { cp, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import JSZip from 'jszip';

const builtExtensionPath = path.resolve('.output/chrome-mv3');
const spaHtml = path.resolve('tests/e2e/fixtures/spa.html');
const closedShadowHtml = path.resolve('tests/e2e/fixtures/closed-shadow.html');

/** Host access is optional in the product; e2e grants it on a copy so capture can run. */
async function extensionPathForE2e(): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), 'quietreplay-e2e-'));
  await cp(builtExtensionPath, dir, { recursive: true });
  const manifestPath = path.join(dir, 'manifest.json');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as {
    host_permissions?: string[];
  };
  // captureVisibleTab needs <all_urls> or activeTab; the product uses activeTab.
  manifest.host_permissions = ['<all_urls>'];
  await writeFile(manifestPath, JSON.stringify(manifest));
  return dir;
}

function unpackedExtensionId(dir: string): string {
  const hex = createHash('sha256').update(dir).digest('hex').slice(0, 32);
  return [...hex].map((c) => String.fromCharCode(97 + Number.parseInt(c, 16))).join('');
}

async function extensionIdOf(context: BrowserContext): Promise<string> {
  const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  return sw ? new URL(sw.url()).host : unpackedExtensionId(builtExtensionPath);
}

async function tabIdFor(context: BrowserContext, prefix: string): Promise<number> {
  const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const id = await sw.evaluate(async (urlPrefix) => {
    const tabs = await chrome.tabs.query({});
    const hit = tabs.find((tab) =>
      (tab.url ?? tab.pendingUrl ?? '').startsWith(urlPrefix),
    );
    if (hit?.id != null) return hit.id;
    const pageTabs = tabs.filter(
      (tab) =>
        tab.id != null && !(tab.url ?? '').startsWith('chrome-extension://'),
    );
    return pageTabs.at(-1)?.id ?? null;
  }, prefix);
  if (id == null) throw new Error(`no tab for ${prefix}`);
  return id;
}

async function armAndSave(
  popup: Page,
  page: Page,
  tabId: number,
  during: () => Promise<void>,
): Promise<Buffer> {
  await popup.evaluate(async (id) => {
    await chrome.runtime.sendMessage({
      type: 'qr:start-with-privacy',
      obfuscationEnabled: true,
      tabId: id,
    });
  }, tabId);
  await during();
  await page.bringToFront();
  await popup.evaluate(async (id) => {
    await chrome.runtime.sendMessage({ type: 'qr:stop', tabId: id });
  }, tabId);
  await expect
    .poll(async () => {
      return popup.evaluate(async () => {
        const res = (await chrome.runtime.sendMessage({ type: 'qr:get-status' })) as {
          lastSave?: { filename?: string } | null;
        };
        return res.lastSave?.filename ?? '';
      });
    })
    .not.toBe('');
  const bytes = await popup.evaluate(async () => {
    const db: IDBDatabase = await new Promise((resolve, reject) => {
      const req = indexedDB.open('quietreplay-export', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const row = await new Promise<{ bytes: ArrayBuffer } | undefined>((resolve, reject) => {
      const tx = db.transaction('last', 'readonly');
      const req = tx.objectStore('last').get('current');
      req.onsuccess = () => resolve(req.result as { bytes: ArrayBuffer } | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (!row) return [];
    return Array.from(new Uint8Array(row.bytes));
  });
  return Buffer.from(bytes);
}

test('SPA pushState keeps console, fetch and navigation notes', async () => {
  test.setTimeout(90_000);
  const html = await readFile(spaHtml, 'utf8');
  const server = createServer((req, res) => {
    if (req.url?.startsWith('/api/ping')) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(html);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as { port: number };
  const base = `http://127.0.0.1:${port}`;

  const extensionPath = await extensionPathForE2e();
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
    const extensionId = await extensionIdOf(context);
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    const page = await context.newPage();
    await page.goto(`${base}/`);
    const tabId = await tabIdFor(context, base);
    const zipBytes = await armAndSave(popup, page, tabId, async () => {
      await page.bringToFront();
      for (let i = 0; i < 3; i++) {
        await page.click('#go');
        await expect(page.locator('#status')).toHaveText(`step-${i + 1}`);
      }
    });
    const zip = await JSZip.loadAsync(zipBytes);
    const events = JSON.parse(await zip.file('events.json')!.async('string')) as {
      kind: string;
      args?: string[];
      url?: string;
    }[];
    const consoles = events.filter((row) => row.kind === 'console');
    const networks = events.filter((row) => row.kind === 'network');
    const navs = events.filter((row) => row.kind === 'navigation');
    expect(consoles.some((row) => row.args?.some((arg) => arg.includes('spa-console-3')))).toBe(
      true,
    );
    expect(networks.some((row) => row.url?.includes('/api/ping?n=3'))).toBe(true);
    expect(navs.length).toBeGreaterThanOrEqual(3);
  } finally {
    await context.close();
    server.close();
  }
});

test('closed shadow typing is stored as * and the last screenshot is in the ZIP', async () => {
  test.setTimeout(90_000);
  const html = await readFile(closedShadowHtml, 'utf8');
  const server = createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(html);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as { port: number };
  const base = `http://127.0.0.1:${port}`;

  const extensionPath = await extensionPathForE2e();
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
    const extensionId = await extensionIdOf(context);
    const popup = await context.newPage();
    await popup.goto(`chrome-extension://${extensionId}/popup.html`);
    const page = await context.newPage();
    await page.goto(`${base}/`);
    const tabId = await tabIdFor(context, base);
    const zipBytes = await armAndSave(popup, page, tabId, async () => {
      await page.bringToFront();
      await page.evaluate(() => {
        (window as unknown as { focusSecret: () => void }).focusSecret();
      });
      await page.keyboard.type('hunter2');
      await expect(page.locator('#status')).toHaveText('typed');
    });
    const zip = await JSZip.loadAsync(zipBytes);
    const events = JSON.parse(await zip.file('events.json')!.async('string')) as {
      kind: string;
      key?: string;
    }[];
    const keys = events.filter((row) => row.kind === 'keydown').map((row) => row.key);
    expect(keys.length).toBeGreaterThan(0);
    expect(keys.every((key) => key === '*')).toBe(true);
    expect(keys.join('')).not.toContain('hunter2');
    const shots = Object.keys(zip.files).filter((name) => name.startsWith('screenshots/'));
    expect(shots.length).toBeGreaterThan(0);
  } finally {
    await context.close();
    server.close();
  }
});
