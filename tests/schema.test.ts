import { test } from 'node:test';
import assert from 'node:assert/strict';
import { suggestName } from '../src/shared/schema';

test('a type is named after the last meaningful part of the URL', () => {
  assert.equal(suggestName('https://api.test/api/v1/products/42?page=2'), 'Products');
  assert.equal(suggestName('https://api.test/order-items.json'), 'OrderItems');
  assert.equal(suggestName('https://api.test/api/v1/'), 'Response');
  assert.equal(suggestName('not a url'), 'Response');
});
