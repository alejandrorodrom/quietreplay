/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

export type SensitiveRect = {
  x: number;
  y: number;
  w: number;
  h: number;
};

import { isClosedShadowHost, openOrClosedShadow } from './describe-target';

const DEFAULT_SELECTORS = [
  'input',
  'textarea',
  'select',
  '[contenteditable]',
  '[contenteditable="true"]',
  '[contenteditable=""]',
  '[type=password]',
  '[data-private]',
];

function pushRect(out: SensitiveRect[], el: Element, ox: number, oy: number) {
  const r = el.getBoundingClientRect();
  if (r.width < 1 || r.height < 1) return;
  out.push({
    x: r.left + ox,
    y: r.top + oy,
    w: r.width,
    h: r.height,
  });
}

function querySafe(
  root: Document | ShadowRoot | Element,
  selector: string,
): Element[] {
  try {
    return Array.from(root.querySelectorAll(selector));
  } catch {
    return [];
  }
}

function walkRoot(
  root: Document | ShadowRoot | Element,
  selectors: string[],
  out: SensitiveRect[],
  ox: number,
  oy: number,
): void {
  const seen = new Set<Element>();
  for (const selector of selectors) {
    for (const el of querySafe(root, selector)) {
      if (seen.has(el)) continue;
      seen.add(el);
      pushRect(out, el, ox, oy);
    }
  }

  const all =
    root instanceof Element
      ? [root, ...Array.from(root.querySelectorAll('*'))]
      : Array.from(root.querySelectorAll('*'));
  for (const el of all) {
    const shadow = openOrClosedShadow(el);
    if (shadow) {
      try {
        walkRoot(shadow, selectors, out, ox, oy);
      } catch {
        pushRect(out, el, ox, oy);
      }
    } else if (isClosedShadowHost(el)) {
      // Closed root we cannot walk: cover the whole host, like a cross-origin iframe.
      pushRect(out, el, ox, oy);
    }
    if (el instanceof HTMLIFrameElement) {
      try {
        const doc = el.contentDocument;
        if (!doc) {
          pushRect(out, el, ox, oy);
          continue;
        }
        const frameRect = el.getBoundingClientRect();
        walkRoot(doc, selectors, out, ox + frameRect.left, oy + frameRect.top);
      } catch {
        // Cross-origin: cover the iframe box. Field rects inside cannot be mapped.
        pushRect(out, el, ox, oy);
      }
    }
  }
}

/** CSS-pixel rects of fields that screenshots should cover when hiding is on. */
export function collectSensitiveRects(
  extraSelectors: string[] = [],
  doc: Document = document,
): SensitiveRect[] {
  const selectors = [...DEFAULT_SELECTORS, ...extraSelectors].filter(Boolean);
  const out: SensitiveRect[] = [];
  walkRoot(doc, selectors, out, 0, 0);
  return out;
}

export function scaleRects(
  rects: SensitiveRect[],
  scaleX: number,
  scaleY: number,
): SensitiveRect[] {
  return rects.map((r) => ({
    x: r.x * scaleX,
    y: r.y * scaleY,
    w: r.w * scaleX,
    h: r.h * scaleY,
  }));
}
