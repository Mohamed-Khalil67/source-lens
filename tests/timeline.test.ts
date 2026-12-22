import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handlerInTag, NOTHING, report, safeUrl, stepsFor, readableUrl, safeUrl } from '../src/shared/timeline';
import { readPageEvent } from '../src/shared/messages';
import type { ClickEntry, NetEntry } from '../src/shared/messages';

const click: ClickEntry = { id: '1', time: 1000, url: 'http://l/?session=s3cret#frag', tag: 'button', label: 'Add to cart', file: 'src/a.html', line: 3, exact: true, code: '(click)="add()"', bound: true };
const none = { navs: [], net: [], errors: [], logs: [] };
const req = (id: string, start: number, extra: Partial<NetEntry> = {}): NetEntry =>
  ({ id, kind: 'xhr', url: 'https://x.com/cart?token=abc', method: 'POST', start, reqHeaders: [['token', 'secret']], reqBody: { text: 'pw' }, initiator: '', status: 200, ...extra }) as NetEntry;

test('a click owns what starts before the next click or within five seconds', () => {
  const seen = { ...none, navs: [{ id: 'n', time: 1010, url: 'http://l/login' }], net: [req('a', 1002), req('b', 3000), req('c', 9000)] };
  assert.deepEqual(stepsFor(click, 2000, seen).map((s) => s.kind), ['net', 'nav']);
  assert.equal(stepsFor(click, null, seen).length, 3);
});

test('a report hides query values, headers and bodies, and says when nothing followed', () => {
  const text = report(click, stepsFor(click, null, { ...none, net: [req('a', 1100)] }));
  assert.match(text, /\+100 ms {2}Request: POST https:\/\/x\.com\/cart\?token=… → 200/);
  assert.doesNotMatch(text, /abc|secret|s3cret|frag|pw/);
  assert.match(report(click, []), new RegExp(NOTHING));
  assert.equal(safeUrl('http://user:pw@h/p?a=1&b'), 'http://h/p?a=…&…');
});

test('the binding is found inside a tag that spans lines, and not in the next tag', () => {
  const tpl = '<div>\n<button\n  [disabled]="a > b"\n  (click)="add.emit(p)"\n>\n<span (click)="other()"></span>';
  assert.deepEqual(handlerInTag(tpl, 2, 'button'), { line: 4, code: '(click)="add.emit(p)"', bound: true });
  assert.deepEqual(handlerInTag('<button type="submit">Go</button>\n<a (click)="x()">', 1, 'button'), { line: 1, code: '<button type="submit">Go</button>', bound: false });
});

test('page events with the wrong shape are dropped', () => {
  const event = (type: string, payload: object) => readPageEvent(JSON.stringify({ type, payload }));
  const start = { id: '1', url: 'http://h/a', method: 'GET', start: 1, initiator: '', reqHeaders: [] };
  assert.ok(event('net:start', start));
  assert.equal(event('net:start', { ...start, method: 'GET; rm -rf ~' }), null);
  assert.equal(event('net:start', { ...start, reqHeaders: undefined }), null);
  assert.equal(event('net:end', { id: '1', status: '<img src=x>' }), null);
});

test('a repeated error belongs to each click it followed, and a warning is not an error', () => {
  const err = { key: 'k', kind: 'warn' as const, message: 'x', stack: '', code: null, time: 100, count: 3, first: 100, last: 9000, times: [100, 1100, 9000] };
  assert.deepEqual(stepsFor(click, null, { ...none, errors: [err] }).map((s) => s.kind), ['warn']);
});

test('hash routes are kept; matrix, relative and bearer secrets are hidden', () => {
  assert.equal(safeUrl('http://h/#/cart?id=7'), 'http://h/#/cart?id=…');
  assert.equal(safeUrl('http://h/reset;token=abc'), 'http://h/reset;token=…');
  const log = { id: 'l', level: 'log' as const, stack: '', time: 1001, args: [{ t: 'str' as const, v: 'GET /api/me?token=abc Bearer xyz.1' }] };
  assert.equal(stepsFor(click, null, { ...none, logs: [log] })[0]?.text, 'GET /api/me?token=… Bearer …');
});

test('the click binding wins over href, and a form submit only counts for submit', () => {
  const tpl = '<a href="#"\n (click)="go()">\n<form (ngSubmit)="save()">';
  assert.equal(handlerInTag(tpl, 1, 'a')?.line, 2);
  assert.equal(handlerInTag(tpl, 3, 'form')?.bound, false);
  assert.equal(handlerInTag(tpl, 3, 'form', 'submit')?.bound, true);
});

test('other alphabets are shown as letters; hidden characters and broken escapes stay escaped', () => {
  assert.equal(safeUrl('https://a.test/%D8%AD%D9%84%D9%8A%D8%A8?q=%D8%AD'), 'https://a.test/حليب?q=…');
  assert.equal(readableUrl('/a%20b/%E2%80%AE/%D8'), '/a%20b/%E2%80%AE/%D8');
});
