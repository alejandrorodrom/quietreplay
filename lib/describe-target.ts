/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

/**
 * Best-effort labels for clicks/keys without reading typed values.
 * Pages often break a11y, so we cascade several DOM heuristics.
 */

const INTERACTIVE =
  'button, a, summary, input, textarea, select, [role="button"], [role="link"], [role="menuitem"], [role="tab"], [role="option"], [role="checkbox"], [role="radio"], [role="switch"]';

const FIELD_SHELL =
  'mat-form-field, .mat-mdc-form-field, .mat-form-field, .form-group, .form-field, [class*="form-field"], [class*="FormField"], fieldset, label';

const LABEL_INNER =
  'mat-label, label, legend, .label, [class*="label"]:not(input):not(textarea):not(select)';

const MODIFIER_ONLY = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph']);

/** Tags whose textContent is not user-visible (SVG logos embed CSS here). */
const SKIP_TEXT_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEMPLATE',
  'HEAD',
]);

/** Click labels longer than this are almost never useful (whole forms, SVG CSS). */
const MAX_LABEL_LEN = 80;

/** CSS-in-SVG / stylesheet fragments that leak via textContent. */
const CSS_NOISE =
  /\.st\d+\s*\{|fill\s*:\s*url\(#|clip-path\s*:\s*url\(#|stroke-miterlimit\s*:/i;

function looksLikeNoise(text: string): boolean {
  if (!text) return true;
  if (CSS_NOISE.test(text)) return true;
  // Mostly punctuation / CSS tokens, little real language
  const letters = (text.match(/\p{L}/gu) || []).length;
  if (text.length > 40 && letters / text.length < 0.35) return true;
  return false;
}

function sanitizeLabel(text: string): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned || looksLikeNoise(cleaned)) return '';
  // Whole-form / page dumps — prefer no label over a paragraph of UI chrome
  if (cleaned.length > MAX_LABEL_LEN * 2) return '';
  if (cleaned.length > MAX_LABEL_LEN) {
    return cleaned.slice(0, MAX_LABEL_LEN - 1).trimEnd() + '…';
  }
  return cleaned;
}

function svgAccessibleName(el: Element): string {
  const svg = el.closest('svg');
  if (!svg) return '';
  const titleEl = svg.querySelector(':scope > title');
  return firstNonEmpty(
    attr(svg, 'aria-label'),
    labelledByText(svg),
    attr(svg, 'title'),
    titleEl ? visibleText(titleEl) : '',
  );
}

export function visibleText(el: Element): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const t = node.textContent || '';
      if (t.trim()) parts.push(t);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const elNode = node as Element;
    const tagName = elNode.tagName.toUpperCase();
    if (SKIP_TEXT_TAGS.has(tagName)) return;
    // <svg> chrome (defs/styles) is noise; keep only <text>/<title>/<desc>
    if (tagName === 'SVG') {
      for (const child of Array.from(elNode.children)) {
        const tag = child.tagName.toLowerCase();
        if (tag === 'text' || tag === 'title' || tag === 'desc' || tag === 'tspan') {
          walk(child);
        } else if (tag === 'g' || tag === 'a' || tag === 'svg') {
          walk(child);
        }
      }
      return;
    }
    if (tagName === 'DEFS') return;
    for (const child of Array.from(elNode.childNodes)) walk(child);
  };
  walk(el);
  return sanitizeLabel(parts.join(' '));
}

function attr(el: Element, name: string): string {
  return (el.getAttribute(name) || '').replace(/\s+/g, ' ').trim();
}

function firstNonEmpty(...values: (string | undefined | null)[]): string {
  for (const v of values) {
    const s = (v || '').replace(/\s+/g, ' ').trim();
    if (s) return s;
  }
  return '';
}

function labelledByText(el: Element): string {
  const ids = attr(el, 'aria-labelledby').split(/\s+/).filter(Boolean);
  if (!ids.length || !el.ownerDocument) return '';
  const parts: string[] = [];
  for (const id of ids) {
    const node = el.ownerDocument.getElementById(id);
    if (node) {
      const t = visibleText(node);
      if (t) parts.push(t);
    }
  }
  return parts.join(' ').trim();
}

function associatedLabelText(
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
): string {
  const labels = el.labels;
  if (labels?.length) {
    for (const lab of Array.from(labels)) {
      const t = visibleText(lab);
      if (t) return t;
    }
  }
  const id = el.id;
  if (id && el.ownerDocument) {
    const lab = el.ownerDocument.querySelector(`label[for="${CSS.escape(id)}"]`);
    if (lab) {
      const t = visibleText(lab);
      if (t) return t;
    }
  }
  const wrap = el.closest('label');
  if (wrap) {
    const clone = wrap.cloneNode(true) as HTMLLabelElement;
    clone.querySelectorAll('input, textarea, select').forEach((n) => n.remove());
    const t = visibleText(clone);
    if (t) return t;
  }
  return '';
}

function humanizeToken(raw: string): string {
  const cleaned = raw
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || /^\d+$/.test(cleaned)) return '';
  return cleaned;
}

/** Label for an input/textarea/select — never the value. */
export function describeControl(
  el: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement,
): string {
  return firstNonEmpty(
    attr(el, 'aria-label'),
    labelledByText(el),
    associatedLabelText(el),
    attr(el, 'placeholder'),
    attr(el, 'title'),
    el.name ? humanizeToken(el.name) : '',
    el.id ? humanizeToken(el.id) : '',
  );
}

function describeFieldShell(shell: Element): string {
  const labelEl = shell.querySelector(LABEL_INNER);
  if (labelEl) {
    const t = visibleText(labelEl);
    if (t) return t;
  }
  const control = shell.querySelector('input, textarea, select');
  if (
    control instanceof HTMLInputElement ||
    control instanceof HTMLTextAreaElement ||
    control instanceof HTMLSelectElement
  ) {
    return describeControl(control);
  }
  return firstNonEmpty(attr(shell, 'aria-label'), attr(shell, 'title'));
}

/** Open or closed shadow root, using the extension API when the page hid it. */
export function openOrClosedShadow(el: Element): ShadowRoot | null {
  try {
    const api = (
      globalThis as unknown as {
        chrome?: {
          dom?: { openOrClosedShadowRoot?: (node: Element) => ShadowRoot | null };
        };
      }
    ).chrome?.dom?.openOrClosedShadowRoot;
    if (typeof api === 'function') {
      const root = api(el);
      if (root) return root;
    }
  } catch {
    /* not an extension page */
  }
  return el.shadowRoot;
}

/** Closed shadow or a custom-element host whose inner field is not visible. */
export function isOpaqueClosedHost(el: Element): boolean {
  const root = openOrClosedShadow(el);
  if (root && root.mode === 'closed') return true;
  if (!el.shadowRoot && el.tagName.includes('-')) return true;
  return false;
}

/** True when the host may hide a field the isolated world cannot see. */
export function isClosedShadowHost(el: Element): boolean {
  if (isOpaqueClosedHost(el)) return true;
  const root = openOrClosedShadow(el);
  if (el.shadowRoot || root) return false;
  if (el === el.ownerDocument?.body || el === el.ownerDocument?.documentElement) {
    return false;
  }
  const doc = el.ownerDocument;
  const focused = doc?.activeElement === el;
  const lightText = (el.textContent ?? '').trim();
  const lightField = Boolean(
    el.querySelector?.('input, textarea, select, [contenteditable="true"]'),
  );
  // Without chrome.dom, a focused host with no readable light-DOM field is
  // treated as closed so screenshots still cover it.
  if (focused && !lightField && !lightText) return true;
  return false;
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  ) {
    return true;
  }
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  const ce = target.getAttribute('contenteditable');
  if (ce === '' || ce === 'true' || ce === 'plaintext-only') return true;
  if (target.closest('[contenteditable]')) return true;
  const role = target.getAttribute('role');
  if (role === 'textbox' || role === 'searchbox' || role === 'combobox') {
    return true;
  }
  // Custom-element hosts (including closed shadow roots) may hide a field.
  if (target.tagName.includes('-')) return true;
  if (isOpaqueClosedHost(target)) return true;
  return false;
}

function describeInteractive(el: Element): string {
  const tag = el.tagName.toLowerCase();
  if (
    el instanceof HTMLInputElement ||
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement
  ) {
    return describeControl(el);
  }
  if (isEditableTarget(el)) {
    return firstNonEmpty(
      attr(el, 'aria-label'),
      labelledByText(el),
      attr(el, 'title'),
      attr(el, 'placeholder'),
    );
  }
  if (tag === 'img' || el.getAttribute('role') === 'img') {
    return firstNonEmpty(attr(el, 'alt'), attr(el, 'aria-label'), attr(el, 'title'));
  }
  return firstNonEmpty(
    attr(el, 'aria-label'),
    labelledByText(el),
    attr(el, 'title'),
    visibleText(el),
  );
}

/**
 * Human label for a click target. Prefers the interactive ancestor
 * (button/link/input), then Material/Bootstrap field shells, then local text.
 */
export function describeClickTarget(el: Element | null): string | undefined {
  if (!el || el.nodeType !== 1) return undefined;

  if (isEditableTarget(el)) {
    const host =
      el.closest('[contenteditable]') ??
      (el instanceof HTMLElement && el.isContentEditable ? el : el);
    const label = firstNonEmpty(
      attr(host, 'aria-label'),
      labelledByText(host),
      attr(host, 'title'),
      attr(host, 'placeholder'),
      host instanceof HTMLInputElement ||
        host instanceof HTMLTextAreaElement ||
        host instanceof HTMLSelectElement
        ? describeControl(host)
        : '',
    );
    return label || undefined;
  }

  const interactive = el.closest(INTERACTIVE);
  if (interactive) {
    const label = describeInteractive(interactive);
    return label || undefined;
  }

  const shell = el.closest(FIELD_SHELL);
  if (shell) {
    const label = describeFieldShell(shell);
    if (label) return label;
  }

  // Logo / icon SVGs: never surface embedded CSS as the click label
  const svgName = svgAccessibleName(el);
  if (svgName) return svgName;
  if (el.closest('svg')) return undefined;

  const local = firstNonEmpty(
    attr(el, 'aria-label'),
    attr(el, 'title'),
    isEditableTarget(el) ? '' : visibleText(el),
  );
  return local || undefined;
}

/**
 * Key to store for a keydown. Skips lone modifiers.
 * Password printable chars become `*` so the report still shows a keystroke
 * without reconstructing the secret.
 */
export function captureKey(
  key: string,
  inputType?: string,
): string | undefined {
  if (!key || MODIFIER_ONLY.has(key)) return undefined;
  const printable = key.length === 1;
  // Passwords stay covered even when hiding is off. An unknown closed host
  // is treated as a password field.
  if ((inputType === 'password' || inputType === 'unknown') && printable) {
    return '*';
  }
  return key;
}

/** Soften raw KeyboardEvent.key for the readable report. */
export function displayKey(key: string): string {
  if (key === ' ') return 'Space';
  if (key === '*') return '*';
  return key;
}

const NON_TEXT_INPUT = new Set([
  'checkbox',
  'radio',
  'button',
  'submit',
  'reset',
  'range',
  'color',
  'file',
  'image',
  'hidden',
]);

/** Field type stored with a keydown: input/textarea `type`, or contenteditable. */
export function keydownFieldType(
  target: EventTarget | null,
): string | undefined {
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
    return target.type;
  }
  if (target instanceof HTMLSelectElement) return 'select';
  if (target instanceof HTMLElement && target.isContentEditable) {
    return 'contenteditable';
  }
  if (target instanceof Element) {
    const ce = target.getAttribute('contenteditable');
    if (ce === '' || ce === 'true' || ce === 'plaintext-only') {
      return 'contenteditable';
    }
    if (target.closest('[contenteditable]')) return 'contenteditable';
  }
  return undefined;
}

/** When obfuscation is on, hide printable keys typed into fields. */
export function maybeMaskKey(
  key: string | undefined,
  inputType: string | undefined,
  obfuscate: boolean,
): string | undefined {
  if (!key) return undefined;
  if (key.length !== 1) return key;
  if (inputType === 'password' || inputType === 'unknown') return '*';
  if (!obfuscate) return key;
  // Fail closed: an unclassified target may be a field inside a closed shadow root.
  if (inputType === undefined) return '*';
  if (
    NON_TEXT_INPUT.has(inputType) ||
    inputType === 'button' ||
    inputType === 'page' ||
    inputType === 'link'
  ) {
    return key;
  }
  return '*';
}

/** Resolve the real event target, including inside open shadow roots. */
export function eventElement(ev: Event): Element | null {
  const path = typeof ev.composedPath === 'function' ? ev.composedPath() : [];
  for (const node of path) {
    if (node instanceof Element) return node;
    if (node instanceof Node && node.parentElement) return node.parentElement;
  }
  const t = ev.target;
  if (t instanceof Element) return t;
  return null;
}

/** Field type for a keydown, failing closed when the target is editable. */
export function keydownFieldTypeOrUnknown(
  target: EventTarget | null,
): string | undefined {
  const known = keydownFieldType(target);
  if (known) return known;
  if (isEditableTarget(target)) return 'unknown';
  return undefined;
}

/**
 * Field type for a keydown, including a closed shadow host whose inner field
 * never appears on composedPath().
 */
function nonFieldKeyType(el: Element): string | undefined {
  if (el === el.ownerDocument?.body || el === el.ownerDocument?.documentElement) {
    return 'page';
  }
  if (
    el instanceof HTMLButtonElement ||
    el.tagName === 'BUTTON' ||
    el.getAttribute('role') === 'button'
  ) {
    return 'button';
  }
  if (el instanceof HTMLAnchorElement || el.tagName === 'A') return 'link';
  return undefined;
}

export function keydownFieldTypeFromEvent(ev: Event): string | undefined {
  const el = eventElement(ev);
  const known = keydownFieldTypeOrUnknown(el);
  if (known) return known;
  if (!el) return undefined;
  const open = nonFieldKeyType(el);
  if (open) return open;
  // Closed shadow retargets the event to the host; the real field is hidden.
  // A focused plain div is not an unknown field: keys stay visible when hiding is off.
  if (isOpaqueClosedHost(el) && !nonFieldKeyType(el)) return 'unknown';
  return undefined;
}
