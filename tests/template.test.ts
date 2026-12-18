import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findTemplateLine } from '../src/shared/template';

const HTML = `<div class="card">
  <button class="add" id="b">Add</button>
  <button>Other</button>
</div>`;

test('an element matched by id and class scores above the tag-only guess', () => {
  const hit = findTemplateLine(HTML, { tag: 'button', id: 'b', classes: ['add'], attrs: [], text: 'Add' });
  assert.deepEqual(hit, { line: 2, score: 1 + 6 + 2 + 3 });
});

test('a tag-only match scores 1, below the exact threshold of 3', () => {
  const hit = findTemplateLine(HTML, { tag: 'button', id: '', classes: [], attrs: [], text: '' });
  assert.ok(hit);
  assert.equal(hit.score, 1);
});

test('no matching tag gives null', () => {
  assert.equal(findTemplateLine(HTML, { tag: 'span', id: '', classes: [], attrs: [], text: '' }), null);
  assert.equal(findTemplateLine('', { tag: 'div', id: '', classes: [], attrs: [], text: '' }), null);
});

test('custom elements match their dashed tag name', () => {
  const text = '<app-card\n  [item]="x"></app-card>';
  assert.equal(findTemplateLine(text, { tag: 'app-card', id: '', classes: [], attrs: [], text: '' })?.line, 1);
});
