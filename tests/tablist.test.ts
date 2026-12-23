import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupTabs, tabLabel, type TabInfo } from '../src/shared/tablist';

const tab = (id: number, windowId: number, title: string, url: string): TabInfo => ({ id, windowId, title, url });

test('a label is the title, then the address it runs on', () => {
  assert.equal(tabLabel({ title: 'Login | FreshCart', url: 'http://localhost:4200/login' }), 'Login | FreshCart — localhost:4200');
});

test('two apps with the same title are told apart by their port', () => {
  const a = tabLabel({ title: 'Shop', url: 'http://localhost:4200/' });
  const b = tabLabel({ title: 'Shop', url: 'http://localhost:4300/' });
  assert.notEqual(a, b);
});

test('a title that already holds the address is not repeated', () => {
  assert.equal(tabLabel({ title: 'localhost:4200', url: 'http://localhost:4200/' }), 'localhost:4200');
});

test('a missing title falls back to the address, and a long one is cut', () => {
  assert.equal(tabLabel({ title: '  ', url: 'http://localhost:4200/x' }), 'localhost:4200');
  const long = tabLabel({ title: 'x'.repeat(80), url: 'http://localhost:4200/' });
  assert.ok(long.length < 70 && long.includes('…'));
});

test('an address that is not a URL does not throw', () => {
  assert.equal(tabLabel({ title: 'Odd', url: 'not a url' }), 'Odd');
});

test('tabs are grouped by window, the panel\'s own window first', () => {
  const groups = groupTabs([
    tab(1, 20, 'A', 'http://localhost:4200/'),
    tab(2, 10, 'B', 'http://localhost:4300/'),
    tab(3, 20, 'C', 'http://localhost:4200/c'),
    tab(4, 30, 'D', 'http://localhost:4400/'),
  ], 10);
  assert.deepEqual(groups.map((g) => [g.name, g.tabs.map((t) => t.id)]), [
    ['This window', [2]],
    ['Window 1', [1, 3]],
    ['Window 2', [4]],
  ]);
});

test('a panel in a window of its own has no "This window"', () => {
  const groups = groupTabs([tab(1, 20, 'A', 'http://localhost:4200/')], 99);
  assert.deepEqual(groups.map((g) => g.name), ['Window 1']);
});

test('no tabs, no groups', () => {
  assert.deepEqual(groupTabs([], 1), []);
});
