import { test } from 'node:test';
import assert from 'node:assert/strict';
import { angularService, suggestName, toTypeScript } from '../src/shared/schema';

test('a type is named after the last meaningful part of the URL', () => {
  assert.equal(suggestName('https://api.test/api/v1/products/42?page=2'), 'Products');
  assert.equal(suggestName('https://api.test/order-items.json'), 'OrderItems');
  assert.equal(suggestName('https://api.test/api/v1/'), 'Response');
  assert.equal(suggestName('not a url'), 'Response');
});

test('ids and escaped letters do not name a type', () => {
  assert.equal(suggestName('https://api.test/orders/65f1c2ab9d3e4f0012345678'), 'Orders');
  assert.equal(suggestName('https://api.test/users/3f2504e0-4f89-11d3-9a0c-0305e82c3301'), 'Users');
  assert.equal(suggestName('https://api.test/%D9%85%D9%86'), 'Response');
});

test('a list is one type, and the service returns that type', () => {
  assert.match(toTypeScript([{ id: 1 }], 'Products'), /^export type Products = Product\[\];/);
  const service = angularService({ method: 'GET', url: 'https://api.test/products', hasBody: false, rootName: 'Products' });
  assert.match(service, /http\.get<Products>\(/);
});

test('an empty list does not hide what another item holds', () => {
  assert.match(toTypeScript([{ tags: [] }, { tags: ['a'] }], 'Products'), /tags: string\[\];/);
  assert.equal(toTypeScript([], 'Products'), 'export type Products = unknown[];');
});

test('generated names never repeat or hide a built-in type', () => {
  assert.match(toTypeScript([{ products: { a: 1 } }], 'Products'), /products: Products2;[\s\S]*interface Products2 /);
  const order = toTypeScript({ date: { a: 1 }, map: { b: 1 }, created: '2026-01-01T00:00:00Z' }, 'Order', { dates: 'Date' });
  assert.match(order, /date: DateData;[\s\S]*map: MapData;[\s\S]*created: Date;/);
  assert.doesNotMatch(order, /interface (Date|Map) /);
});

test('plurals become singular names', () => {
  const user = toTypeScript({ addresses: [{ a: 1 }], boxes: [{ b: 1 }], categories: [{ c: 1 }], statuses: [{ d: 1 }], houses: [{ e: 1 }] }, 'User');
  for (const name of ['Address', 'Box', 'Category', 'Status', 'House']) assert.match(user, new RegExp(`interface ${name} `));
});

test('a URL cannot add code to the generated service', () => {
  const service = angularService({ method: 'GET', url: 'https://api.test/x?q=${alert(1)}`', hasBody: false, rootName: 'X' });
  assert.ok(service.includes('/x?q=\\${alert(1)}\\``)'), service);
});
