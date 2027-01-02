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

const PASSWORD_SELECTORS = ['input[type=password]', '[type=password]'];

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
  passwordsOnly = false,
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
        walkRoot(shadow, selectors, out, ox, oy, passwordsOnly);
      } catch {
        pushRect(out, el, ox, oy);
      }
    } else if (isClosedShadowHost(el)) {
      // Closed root we cannot walk: cover the whole host, like a cross-origin iframe.
      // Unknown closed hosts are treated as password fields even when hiding is off.
      pushRect(out, el, ox, oy);
    }
    if (el instanceof HTMLIFrameElement) {
      try {
        const doc = el.contentDocument;
        if (!doc) {
          if (!passwordsOnly) pushRect(out, el, ox, oy);
          continue;
        }
        const frameRect = el.getBoundingClientRect();
        walkRoot(
          doc,
          selectors,
          out,
          ox + frameRect.left,
          oy + frameRect.top,
          passwordsOnly,
        );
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
  opts?: { passwordsOnly?: boolean },
): SensitiveRect[] {
  const passwordsOnly = opts?.passwordsOnly === true;
  const selectors = passwordsOnly
    ? [...PASSWORD_SELECTORS, ...extraSelectors].filter(Boolean)
    : [...DEFAULT_SELECTORS, ...extraSelectors].filter(Boolean);
  const out: SensitiveRect[] = [];
  walkRoot(doc, selectors, out, 0, 0, passwordsOnly);
  return out;
}

/** True when the document has fields a screenshot collector should have found. */
export function documentHasCoverableFields(
  doc: Document = document,
  passwordsOnly = false,
): boolean {
  const selector = passwordsOnly
    ? PASSWORD_SELECTORS.join(',')
    : DEFAULT_SELECTORS.join(',');
  if (querySafe(doc, selector).length) return true;
  const all = Array.from(doc.querySelectorAll('*'));
  for (const el of all) {
    if (isClosedShadowHost(el)) return true;
    if (el instanceof HTMLIFrameElement && !passwordsOnly) return true;
  }
  return false;
}

export function shotCoverUntrusted(opts: {
  collectorPresent: boolean;
  rects: SensitiveRect[];
  hasFields: boolean;
  cssWidth: number;
  cssHeight: number;
}): boolean {
  if (!opts.collectorPresent) return true;
  if (opts.cssWidth < 1 || opts.cssHeight < 1) return true;
  if (opts.rects.length === 0 && opts.hasFields) return true;
  return false;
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
