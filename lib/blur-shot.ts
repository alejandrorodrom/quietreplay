/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import { scaleRects, type SensitiveRect } from './sensitive-rects';

function dataUrlToBytes(dataUrl: string): { bytes: Uint8Array; mime: string } {
  const m = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
  if (!m) return { bytes: new Uint8Array(), mime: 'image/jpeg' };
  const bin = atob(m[2]!);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, mime: m[1]! };
}

function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}

function pixelate(
  ctx: OffscreenCanvasRenderingContext2D,
  rect: SensitiveRect,
  width: number,
  height: number,
): void {
  const x = Math.max(0, Math.floor(rect.x));
  const y = Math.max(0, Math.floor(rect.y));
  const w = Math.min(width - x, Math.ceil(rect.w));
  const h = Math.min(height - y, Math.ceil(rect.h));
  if (w < 1 || h < 1) return;
  const block = Math.max(6, Math.round(Math.min(w, h) / 6));
  const sample = ctx.getImageData(x, y, w, h);
  const data = sample.data;
  for (let by = 0; by < h; by += block) {
    for (let bx = 0; bx < w; bx += block) {
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      const maxY = Math.min(h, by + block);
      const maxX = Math.min(w, bx + block);
      for (let py = by; py < maxY; py++) {
        for (let px = bx; px < maxX; px++) {
          const i = (py * w + px) * 4;
          r += data[i]!;
          g += data[i + 1]!;
          b += data[i + 2]!;
          n++;
        }
      }
      if (!n) continue;
      r = Math.round(r / n);
      g = Math.round(g / n);
      b = Math.round(b / n);
      for (let py = by; py < maxY; py++) {
        for (let px = bx; px < maxX; px++) {
          const i = (py * w + px) * 4;
          data[i] = r;
          data[i + 1] = g;
          data[i + 2] = b;
        }
      }
    }
  }
  ctx.putImageData(sample, x, y);
}

/**
 * Cover sensitive regions on a captured tab image. Does not touch the page.
 */
export async function blurShotDataUrl(
  dataUrl: string,
  rects: SensitiveRect[],
  cssWidth: number,
  cssHeight: number,
): Promise<string> {
  if (cssWidth < 1 || cssHeight < 1) {
    throw new Error('shot-size');
  }
  if (!rects.length) return dataUrl;
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap !== 'function') {
    throw new Error('shot-cover-unavailable');
  }
  const { bytes, mime } = dataUrlToBytes(dataUrl);
  if (!bytes.length) throw new Error('shot-empty');
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mime || 'image/jpeg' });
  const bitmap = await createImageBitmap(blob);
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('shot-cover-unavailable');
    ctx.drawImage(bitmap, 0, 0);
    const scaled = scaleRects(
      rects,
      bitmap.width / cssWidth,
      bitmap.height / cssHeight,
    );
    for (const rect of scaled) {
      pixelate(ctx, rect, bitmap.width, bitmap.height);
    }
    const out = await canvas.convertToBlob({
      type: mime.includes('png') ? 'image/png' : 'image/jpeg',
      quality: 0.8,
    });
    const buf = new Uint8Array(await out.arrayBuffer());
    return bytesToDataUrl(buf, out.type || mime);
  } finally {
    bitmap.close();
  }
}

/** Cover the whole captured image when field boxes cannot be trusted. */
export async function coverEntireShot(
  dataUrl: string,
  cssWidth: number,
  cssHeight: number,
): Promise<string> {
  const w = Math.max(1, cssWidth);
  const h = Math.max(1, cssHeight);
  return blurShotDataUrl(dataUrl, [{ x: 0, y: 0, w, h }], w, h);
}
