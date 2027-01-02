/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */
/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from 'vitest';
import { collectSensitiveRects } from '../../lib/sensitive-rects';

function box(
  el: Element,
  rect: { left: number; top: number; width: number; height: number },
) {
  el.getBoundingClientRect = () =>
    ({
      x: rect.left,
      y: rect.top,
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
      right: rect.left + rect.width,
      bottom: rect.top + rect.height,
      toJSON() {
        return rect;
      },
    }) as DOMRect;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('collectSensitiveRects', () => {
  it('collects fields, open shadow roots and extra selectors', () => {
    document.body.innerHTML = `
      <input id="pw" type="password" />
      <textarea id="notes"></textarea>
      <div id="ed" contenteditable="true"></div>
      <div id="priv" data-private></div>
      <div id="host"></div>
    `;
    box(document.getElementById('pw')!, { left: 1, top: 2, width: 30, height: 10 });
    box(document.getElementById('notes')!, { left: 3, top: 4, width: 40, height: 20 });
    box(document.getElementById('ed')!, { left: 5, top: 6, width: 50, height: 12 });
    box(document.getElementById('priv')!, { left: 7, top: 8, width: 16, height: 16 });
    const host = document.getElementById('host')!;
    const shadow = host.attachShadow({ mode: 'open' });
    const inner = document.createElement('input');
    inner.type = 'text';
    shadow.append(inner);
    box(inner, { left: 9, top: 10, width: 20, height: 8 });

    const rects = collectSensitiveRects(['[data-private]']);
    expect(rects.length).toBeGreaterThanOrEqual(5);
    expect(rects.some((r) => r.x === 1 && r.y === 2 && r.w === 30)).toBe(true);
    expect(rects.some((r) => r.x === 9 && r.y === 10)).toBe(true);
  });

  it('skips empty boxes and invalid extra selectors', () => {
    document.body.innerHTML = `<input id="tiny" /><select id="ok"></select>`;
    box(document.getElementById('tiny')!, { left: 0, top: 0, width: 0, height: 0 });
    box(document.getElementById('ok')!, { left: 4, top: 5, width: 12, height: 12 });
    const rects = collectSensitiveRects([':::not-a-selector']);
    expect(rects).toEqual([{ x: 4, y: 5, w: 12, h: 12 }]);
  });

  it('covers an opaque iframe and offsets a same-origin frame field', () => {
    const same = document.createElement('iframe');
    same.srcdoc = '<input id="pw" type="password" />';
    document.body.append(same);
    box(same, { left: 100, top: 50, width: 200, height: 80 });
    const doc = same.contentDocument;
    expect(doc).toBeTruthy();
    const field = doc!.querySelector('input') ?? doc!.createElement('input');
    if (!field.isConnected) {
      field.setAttribute('type', 'password');
      doc!.body.append(field);
    }
    box(field, { left: 8, top: 6, width: 40, height: 10 });

    const opaque = document.createElement('iframe');
    opaque.srcdoc = '<p>hidden</p>';
    document.body.append(opaque);
    box(opaque, { left: 10, top: 200, width: 120, height: 60 });
    Object.defineProperty(opaque, 'contentDocument', {
      configurable: true,
      get() {
        throw new Error('cross-origin');
      },
    });

    const rects = collectSensitiveRects();
    expect(rects.some((r) => r.x === 108 && r.y === 56 && r.w === 40)).toBe(true);
    expect(rects.some((r) => r.x === 10 && r.y === 200 && r.w === 120)).toBe(true);
  });
});
