import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findTemplateLine } from '../src/shared/template';

const HTML = `<div class="card">
  <button class="add" id="b">Add</button>
  <button>Other</button>
</div>`;

const el = (over: Partial<Parameters<typeof findTemplateLine>[1]>) => ({ tag: 'button', id: '', classes: [], attrs: [], text: '', ...over });

test('an element matched by id and class is exact', () => {
  const hit = findTemplateLine(HTML, el({ id: 'b', classes: ['add'], text: 'Add' }));
  assert.equal(hit?.line, 2);
  assert.equal(hit?.exact, true);
});

test('two lines that explain an element equally well are approximate', () => {
  assert.equal(findTemplateLine('<i class="a"></i>\n<i class="a"></i>', el({ tag: 'i', classes: ['a'] }))?.exact, false);
});

test('classes on later lines do not leak into an earlier tag', () => {
  const text = '<div class="mb-2 flex">\n  <span class="text-xs">{{ a }}</span>\n</div>\n<div class="flex justify-between">\n  <span class="text-lg font-bold">{{ b }}</span>\n</div>';
  assert.equal(findTemplateLine(text, el({ tag: 'span', classes: ['text-lg', 'font-bold'] }))?.line, 5);
  assert.equal(findTemplateLine(text, el({ tag: 'div', classes: ['flex', 'justify-between'] }))?.line, 4);
});

test('a loop row is not mistaken for a fixed link with the same words', () => {
  const text = '<nav>\n  @for (l of links; track l.path) {\n    <a class="top" [routerLink]="l.path">{{ l.label }}</a>\n  }\n</nav>\n<div>\n  <a class="side" routerLink="/p">Shop</a>\n</div>';
  const hit = findTemplateLine(text, el({ tag: 'a', classes: ['top'], text: 'Shop', ancestors: [{ tag: 'nav', classes: [] }] }));
  assert.equal(hit?.line, 3);
  assert.equal(hit?.exact, true);
});

test('links that differ only in their address are told apart', () => {
  const text = '<a class="x" href="tel:1">a</a>\n<a class="x" href="mailto:a&#64;b.c">a</a>';
  const hit = findTemplateLine(text, el({ tag: 'a', classes: ['x'], attrs: ['href'], values: { href: 'mailto:a@b.c' }, text: 'a' }));
  assert.equal(hit?.line, 2);
  assert.equal(hit?.exact, true);
});

test('control flow conditions and inline templates are read correctly', () => {
  assert.equal(findTemplateLine('@if (a<b && f(")")) {\n  <p>x</p>\n}', el({ tag: 'p', text: 'x' }))?.line, 2);
  assert.equal(findTemplateLine('const x: Array<p> = [];\n@Component({\n  template: `\n    <p>hi</p>`,\n})', el({ tag: 'p', text: 'hi' }))?.line, 4);
});

test('no matching tag gives null', () => {
  assert.equal(findTemplateLine(HTML, { tag: 'span', id: '', classes: [], attrs: [], text: '' }), null);
  assert.equal(findTemplateLine('', { tag: 'div', id: '', classes: [], attrs: [], text: '' }), null);
});

test('custom elements match their dashed tag name', () => {
  const text = '<app-card\n  [item]="x"></app-card>';
  assert.equal(findTemplateLine(text, { tag: 'app-card', id: '', classes: [], attrs: [], text: '' })?.line, 1);
});
