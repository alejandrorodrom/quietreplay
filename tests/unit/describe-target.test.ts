/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import {
  captureKey,
  describeClickTarget,
  displayKey,
  eventElement,
  isEditableTarget,
  keydownFieldType,
  keydownFieldTypeFromEvent,
  keydownFieldTypeOrUnknown,
  maybeMaskKey,
} from '../../lib/describe-target';

function mount(html: string): HTMLElement {
  document.body.innerHTML = html;
  return document.body.firstElementChild as HTMLElement;
}

describe('describeClickTarget', () => {
  it('reads button text from a nested span click', () => {
    mount(
      `<button id="btnEntendidoAlert"><span></span><span></span><span></span><span>Entendido</span></button>`,
    );
    const span = document.querySelector('span:nth-of-type(4)')!;
    expect(describeClickTarget(span)).toBe('Entendido');
  });

  it('prefers aria-label on buttons', () => {
    mount(`<button aria-label="Cerrar diálogo"><span>×</span></button>`);
    expect(describeClickTarget(document.querySelector('span')!)).toBe(
      'Cerrar diálogo',
    );
  });

  it('labels an input from its for= label', () => {
    mount(
      `<label for="login-doc">Documento</label><input id="login-doc" type="text" />`,
    );
    expect(describeClickTarget(document.getElementById('login-doc'))).toBe(
      'Documento',
    );
  });

  it('falls back to placeholder, then humanized id', () => {
    mount(`<input id="passwordDoc" type="password" placeholder="Clave" />`);
    expect(describeClickTarget(document.getElementById('passwordDoc'))).toBe(
      'Clave',
    );

    mount(`<input id="passwordDoc" type="password" />`);
    expect(describeClickTarget(document.getElementById('passwordDoc'))).toBe(
      'password Doc',
    );
  });

  it('reads mat-label inside a form-field shell', () => {
    mount(
      `<mat-form-field><mat-label>Contraseña</mat-label><div class="infix"><input id="passwordDoc" /></div></mat-form-field>`,
    );
    const infix = document.querySelector('.infix')!;
    expect(describeClickTarget(infix)).toBe('Contraseña');
  });

  it('never returns the input value', () => {
    mount(
      `<label for="u">Usuario</label><input id="u" type="text" value="secreto123" />`,
    );
    expect(describeClickTarget(document.getElementById('u'))).toBe('Usuario');
  });

  it('does not use SVG embedded CSS as the click label', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent =
      '.st0{fill:url(#SVGID_1_);}.st1{opacity:0.15;fill:#FFFFFF;}.st2{fill:#0F995C;}';
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('class', 'st0');
    path.setAttribute('d', 'M0 0h10v10H0z');
    svg.append(style, path);
    document.body.replaceChildren(svg);

    expect(describeClickTarget(path)).toBeUndefined();
    expect(describeClickTarget(svg)).toBeUndefined();
  });

  it('uses aria-label on SVG logos instead of style text', () => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('aria-label', 'Logo Bancolombia');
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = '.st0{fill:#0F995C;}';
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('class', 'st0');
    svg.append(style, path);
    document.body.replaceChildren(svg);

    expect(describeClickTarget(path)).toBe('Logo Bancolombia');
  });

  it('strips style tags from button labels that wrap an SVG', () => {
    const btn = document.createElement('button');
    btn.type = 'button';
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const style = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    style.textContent = '.st0{fill:red}';
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('class', 'st0');
    svg.append(style, path);
    btn.append(svg, document.createTextNode('Iniciar sesión'));
    document.body.replaceChildren(btn);

    expect(describeClickTarget(path)).toBe('Iniciar sesión');
  });
});

describe('captureKey / displayKey / maybeMaskKey', () => {
  it('keeps typed keys in normal fields', () => {
    expect(captureKey('a', 'text')).toBe('a');
    expect(captureKey('Enter', 'text')).toBe('Enter');
  });

  it('masks printable keys in password fields', () => {
    expect(captureKey('x', 'password')).toBe('*');
    expect(captureKey('Enter', 'password')).toBe('Enter');
  });

  it('skips lone modifiers', () => {
    expect(captureKey('Shift')).toBeUndefined();
    expect(captureKey('Meta')).toBeUndefined();
  });

  it('displays Space nicely', () => {
    expect(displayKey(' ')).toBe('Space');
    expect(displayKey('Enter')).toBe('Enter');
  });

  it('masks textish keys when obfuscation is on', () => {
    expect(maybeMaskKey('a', 'text', true)).toBe('*');
    expect(maybeMaskKey('Enter', 'text', true)).toBe('Enter');
    expect(maybeMaskKey('a', 'text', false)).toBe('a');
    expect(maybeMaskKey('a', undefined, true)).toBe('*');
    expect(maybeMaskKey(undefined, 'text', true)).toBeUndefined();
    expect(maybeMaskKey('x', 'password', false)).toBe('*');
    expect(displayKey('*')).toBe('*');
    expect(captureKey('')).toBeUndefined();
  });

  it('masks printable keys in textarea, contenteditable and date fields', () => {
    expect(maybeMaskKey('a', 'textarea', true)).toBe('*');
    expect(maybeMaskKey('a', 'contenteditable', true)).toBe('*');
    expect(maybeMaskKey('a', 'date', true)).toBe('*');
    expect(maybeMaskKey('a', 'datetime-local', true)).toBe('*');
    expect(maybeMaskKey('a', 'checkbox', true)).toBe('a');
    expect(maybeMaskKey('a', 'textarea', false)).toBe('a');
    expect(maybeMaskKey('Enter', 'textarea', true)).toBe('Enter');
  });

  it('reads keydown field types from textarea and contenteditable', () => {
    mount(`<textarea id="notes"></textarea>`);
    expect(keydownFieldType(document.getElementById('notes'))).toBe('textarea');

    mount(`<div id="ed" contenteditable="true"><span id="inner">x</span></div>`);
    expect(keydownFieldType(document.getElementById('ed'))).toBe(
      'contenteditable',
    );
    expect(keydownFieldType(document.getElementById('inner'))).toBe(
      'contenteditable',
    );

    mount(`<input id="go" type="checkbox" />`);
    expect(keydownFieldType(document.getElementById('go'))).toBe('checkbox');
    expect(keydownFieldType(document.body)).toBeUndefined();
    expect(keydownFieldType(null)).toBeUndefined();
  });

  it('fails closed for unknown editable targets and reads composedPath', () => {
    expect(maybeMaskKey('a', 'unknown', true)).toBe('*');
    expect(maybeMaskKey('a', 'unknown', false)).toBe('a');
    mount(`<div id="ed" contenteditable="true">typed secret</div>`);
    const ed = document.getElementById('ed')!;
    expect(describeClickTarget(ed)).toBeUndefined();
    expect(isEditableTarget(ed)).toBe(true);

    mount(`<quiet-field id="host"></quiet-field>`);
    const host = document.getElementById('host')!;
    expect(keydownFieldTypeOrUnknown(host)).toBe('unknown');

    const inner = document.createElement('input');
    inner.type = 'password';
    const ev = new Event('keydown');
    Object.defineProperty(ev, 'composedPath', {
      value: () => [inner, host, document.body],
    });
    Object.defineProperty(ev, 'target', { value: host });
    expect(eventElement(ev)).toBe(inner);
    expect(keydownFieldType(eventElement(ev))).toBe('password');

    const text = document.createTextNode('hi');
    ed.append(text);
    const textEv = new Event('click');
    Object.defineProperty(textEv, 'composedPath', {
      value: () => [text, ed],
    });
    expect(eventElement(textEv)).toBe(ed);

    const fallback = new Event('click');
    Object.defineProperty(fallback, 'composedPath', { value: () => [] });
    Object.defineProperty(fallback, 'target', { value: ed });
    expect(eventElement(fallback)).toBe(ed);
    expect(eventElement(new Event('click'))).toBeNull();
    expect(keydownFieldTypeOrUnknown(document.body)).toBeUndefined();
  });

  it('treats a retargeted closed-shadow keydown as an unknown field', () => {
    mount(`<div id="host"></div><button id="go">Go</button>`);
    const host = document.getElementById('host')!;
    const hostEv = new Event('keydown');
    Object.defineProperty(hostEv, 'target', { value: host });
    Object.defineProperty(hostEv, 'composedPath', {
      value: () => [host, document.body],
    });
    expect(keydownFieldTypeFromEvent(hostEv)).toBe('unknown');

    const btn = document.getElementById('go')!;
    const btnEv = new Event('keydown');
    Object.defineProperty(btnEv, 'target', { value: btn });
    Object.defineProperty(btnEv, 'composedPath', {
      value: () => [btn, document.body],
    });
    expect(keydownFieldTypeFromEvent(btnEv)).toBeUndefined();
    expect(keydownFieldTypeFromEvent(new Event('keydown'))).toBeUndefined();
  });


  it('labels images, shells without mat-label, and local aria/title', () => {
    expect(describeClickTarget(null)).toBeUndefined();

    // role=button makes <img> match INTERACTIVE so describeInteractive's img path runs
    mount(`<img role="button" alt="Logo" title="t" />`);
    expect(describeClickTarget(document.querySelector('img')!)).toBe('Logo');

    mount(
      `<div class="form-field" aria-label="Shell name"><span>inner</span></div>`,
    );
    expect(describeClickTarget(document.querySelector('span')!)).toBe(
      'Shell name',
    );

    mount(`<div aria-label="Local chip">x</div>`);
    expect(describeClickTarget(document.querySelector('div')!)).toBe(
      'Local chip',
    );

    mount(`<div title="Titled">plain</div>`);
    expect(describeClickTarget(document.querySelector('div')!)).toBe('Titled');

    // Between MAX_LABEL_LEN (80) and 2× that so the label is truncated with …
    mount(`<p>${'word '.repeat(20)}</p>`);
    expect(describeClickTarget(document.querySelector('p')!)).toMatch(/…$/);

    mount(`<p>${'!!!@@@###$$$%%%^^^&&&***((()))'.repeat(3)}</p>`);
    expect(describeClickTarget(document.querySelector('p')!)).toBeUndefined();
  });
});
