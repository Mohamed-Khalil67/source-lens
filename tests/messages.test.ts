import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readPageEvent } from '../src/shared/messages';
import { readableUrl } from '../src/shared/url';

test('page events with the wrong shape are dropped', () => {
  const event = (type: string, payload: object) => readPageEvent(JSON.stringify({ type, payload }));
  const start = { id: '1', url: 'http://h/a', method: 'GET', start: 1, initiator: '', reqHeaders: [] };
  assert.ok(event('net:start', start));
  assert.equal(event('net:start', { ...start, method: 'GET; rm -rf ~' }), null);
  assert.equal(event('net:start', { ...start, reqHeaders: undefined }), null);
  assert.equal(event('net:end', { id: '1', status: '<img src=x>' }), null);
});

test('other alphabets are shown as letters; hidden characters and broken escapes stay escaped', () => {
  assert.equal(readableUrl('https://a.test/%D8%AD%D9%84%D9%8A%D8%A8'), 'https://a.test/حليب');
  assert.equal(readableUrl('/a%20b/%E2%80%AE/%D8'), '/a%20b/%E2%80%AE/%D8');
});
