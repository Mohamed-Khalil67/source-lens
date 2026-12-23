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

test('columns written the same way are told apart by their position', () => {
  const text = `<div class="grid">
  <nav class="col"><h3>Shop</h3><ul class="list">
    @for (l of shop; track l) {
      <li>{{ l }}</li>
    }
  </ul></nav>
  <nav class="col"><h3>Account</h3><ul class="list">
    @for (l of account; track l) {
      <li>{{ l }}</li>
    }
  </ul></nav>
</div>`;
  // The third <li> of a loop: its own position says nothing, its column's does.
  const li = (column: number) => findTemplateLine(text, el({
    tag: 'li', text: 'x', spot: { index: 2, count: 5 },
    ancestors: [
      { tag: 'ul', classes: ['list'], spot: { index: 1, count: 2 } },
      { tag: 'nav', classes: ['col'], spot: { index: column, count: 2 } },
      { tag: 'div', classes: ['grid'], spot: { index: 0, count: 1 } },
    ],
  }));
  assert.deepEqual([li(0)?.line, li(0)?.exact], [4, true]);
  assert.deepEqual([li(1)?.line, li(1)?.exact], [9, true]);
});

test('position is ignored where the template cannot know it', () => {
  // An @if beside them, a directive that adds elements, or a component that projects its content.
  const spans = '<span>{{ a }}</span>\n<span>{{ b }}</span>';
  const second = { tag: 'span', text: 'x', spot: { index: 1, count: 2 } };
  const inside = (tag: string, count = 2) => el({ ...second, spot: { index: 1, count }, ancestors: [{ tag, classes: [] }] });
  assert.deepEqual(findTemplateLine(`<p>${spans}</p>`, inside('p')), { ...findTemplateLine(`<p>${spans}</p>`, inside('p')), line: 2, exact: true });
  assert.equal(findTemplateLine(`<p>${spans}@if (c) {<b></b>}</p>`, inside('p'))?.exact, false);
  assert.equal(findTemplateLine(`<p>${spans}</p>`, inside('p', 3))?.exact, false);
  // Two on the page can be the @if and one from the loop, or two from the loop.
  assert.equal(findTemplateLine('<p>@if (c) {<span>{{ a }}</span>}\n@for (b of bs; track b) {<span>{{ b }}</span>}</p>', inside('p'))?.exact, false);
  assert.equal(findTemplateLine(`<p><i *ngIf="c"></i>${spans}</p>`, inside('p', 3))?.exact, false);
  assert.equal(findTemplateLine(`<app-x>${spans}</app-x>`, inside('app-x'))?.exact, false);
});

test('a loading branch and a loaded branch with the same wrapper are told apart by what they hold', () => {
  const text = `@if (loading()) {
  <div class="grid">@for (p of ps; track p) { <div class="ghost"></div> }</div>
} @else {
  <div class="grid">@for (c of cs; track c) { <a>{{ c }}</a> }</div>
}`;
  assert.deepEqual([4, true], (({ line, exact }) => [line, exact])(findTemplateLine(text, el({ tag: 'div', classes: ['grid'], childTags: ['a', 'a'] }))!));
  assert.deepEqual([2, true], (({ line, exact }) => [line, exact])(findTemplateLine(text, el({ tag: 'div', classes: ['grid'], childTags: ['div'] }))!));
  assert.equal(findTemplateLine(text, el({ tag: 'div', classes: ['grid'], childTags: [] }))?.exact, false);
});

test('elements a library added do not make a look-alike certain', () => {
  const text = '<div class="a"><b></b></div>\n<div class="a"></div>';
  assert.equal(findTemplateLine(text, el({ tag: 'div', classes: ['a'], childTags: ['b', 'i'] }))?.exact, false);
});

test('the routed page beside a router-outlet does not count against its parent', () => {
  const text = '<div class="a"><ng-content /></div>\n<div class="a"><router-outlet /></div>';
  assert.equal(findTemplateLine(text, el({ tag: 'div', classes: ['a'], childTags: ['router-outlet', 'app-home'] }))?.exact, false);
});

test('a matching position is no proof: the other line can sit beside an @if', () => {
  const text = `<nav>@if (user()) {
  <ul>
    <li>{{ home }}</li>
    @if (name()) { <li class="me">{{ name() }}</li> }
  </ul>
} @else {
  <ul>
    <li>{{ home }}</li>
    <li class="wait">Connecting</li>
  </ul>
}</nav>`;
  const hit = findTemplateLine(text, el({
    tag: 'li', text: 'Home', spot: { index: 0, count: 2 },
    ancestors: [{ tag: 'ul', classes: [], spot: { index: 0, count: 1 } }, { tag: 'nav', classes: [] }],
  }));
  assert.equal(hit?.exact, false);
});
