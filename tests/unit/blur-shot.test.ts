/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { blurShotDataUrl } from '../../lib/blur-shot';

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

class FakeBitmap {
  width = 24;
  height = 12;
  closed = false;
  close() {
    this.closed = true;
  }
}

class FakeCtx {
  drawImage() {}
  getImageData(_x: number, _y: number, w: number, h: number) {
    const data = new Uint8ClampedArray(Math.max(0, w) * Math.max(0, h) * 4);
    for (let i = 0; i < data.length; i += 4) {
      data[i] = 40;
      data[i + 1] = 80;
      data[i + 2] = 120;
      data[i + 3] = 255;
    }
    return { data, width: w, height: h };
  }
  putImageData() {}
}

class FakeCanvas {
  width: number;
  height: number;
  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }
  getContext() {
    return new FakeCtx();
  }
  async convertToBlob(opts?: { type?: string }) {
    return new Blob([new Uint8Array([1, 2, 3, 4])], {
      type: opts?.type ?? 'image/png',
    });
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('blurShotDataUrl', () => {
  it('returns the original shot when there is nothing to cover', async () => {
    expect(await blurShotDataUrl(PNG, [], 100, 50)).toBe(PNG);
    expect(
      await blurShotDataUrl(PNG, [{ x: 0, y: 0, w: 4, h: 4 }], 0, 50),
    ).toBe(PNG);
  });

  it('returns the original shot when canvas APIs are missing', async () => {
    vi.stubGlobal('OffscreenCanvas', undefined);
    vi.stubGlobal('createImageBitmap', undefined);
    expect(
      await blurShotDataUrl(PNG, [{ x: 1, y: 1, w: 4, h: 4 }], 10, 10),
    ).toBe(PNG);
  });

  it('returns the original shot for a non-data URL', async () => {
    vi.stubGlobal('OffscreenCanvas', FakeCanvas);
    vi.stubGlobal(
      'createImageBitmap',
      async () => new FakeBitmap(),
    );
    expect(
      await blurShotDataUrl('https://example.com/a.png', [{ x: 0, y: 0, w: 2, h: 2 }], 8, 8),
    ).toBe('https://example.com/a.png');
  });

  it('pixelates sensitive rects on a PNG capture and closes the bitmap', async () => {
    const bitmap = new FakeBitmap();
    vi.stubGlobal('OffscreenCanvas', FakeCanvas);
    vi.stubGlobal('createImageBitmap', async () => bitmap);
    const out = await blurShotDataUrl(
      PNG,
      [
        { x: 0, y: 0, w: 8, h: 8 },
        { x: 80, y: 80, w: 4, h: 4 },
      ],
      12,
      6,
    );
    expect(out.startsWith('data:image/png;base64,')).toBe(true);
    expect(out).not.toBe(PNG);
    expect(bitmap.closed).toBe(true);
  });

  it('keeps the original shot when the canvas has no 2d context', async () => {
    class NoCtx extends FakeCanvas {
      override getContext(): FakeCtx {
        return null as unknown as FakeCtx;
      }
    }
    vi.stubGlobal('OffscreenCanvas', NoCtx);
    vi.stubGlobal('createImageBitmap', async () => new FakeBitmap());
    expect(
      await blurShotDataUrl(PNG, [{ x: 0, y: 0, w: 4, h: 4 }], 12, 6),
    ).toBe(PNG);
  });

  it('writes JPEG when the capture is not PNG', async () => {
    const jpeg = PNG.replace('image/png', 'image/jpeg');
    vi.stubGlobal('OffscreenCanvas', FakeCanvas);
    vi.stubGlobal('createImageBitmap', async () => new FakeBitmap());
    const out = await blurShotDataUrl(
      jpeg,
      [{ x: 1, y: 1, w: 6, h: 6 }],
      12,
      6,
    );
    expect(out.startsWith('data:image/jpeg;base64,')).toBe(true);
  });
});
