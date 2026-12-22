import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findDefinitions, findHttpCalls, matchScore, nearbyCalls } from '../src/shared/callsites';

const service = `/**
 *   GET /cart · POST /cart   http.get('/products')
 */
export class CartService {
  load() { return this.http.get<CartResponse>('/cart'); }
  add(id) {
    return this.http
      .post<ApiResponse<Item[]>>('/cart', { id });
  }
  qty(id) { return this.http.put(\`/cart/\${id}\`, {}); }
  abs() { return this.http.get(\`\${environment.apiUrl}/products\`); }
  q() { return this.route.snapshot.queryParamMap.get('keyword'); }
  raw() { return fetch('/api/orders', { method: 'POST' }); }
  res = httpResource<User>(() => '/users/me');
  // this.http.delete('/cart')
}`;

test('HTTP calls are found; comments and Map.get are not', () => {
  assert.deepEqual(findHttpCalls(service).map((c) => `${c.method} ${c.url} ${c.line}`), [
    'GET /cart 5', 'POST /cart 7', 'PUT /cart/${id} 10', 'GET ${environment.apiUrl}/products 11', 'POST /api/orders 13', 'GET /users/me 14',
  ]);
});

test('a written URL matches the end of the sent path', () => {
  assert.equal(matchScore('/cart', 'https://x.com/api/v1/cart'), 1);
  assert.equal(matchScore('/cart/${id}', 'https://x.com/api/v1/cart/p1'), 1);
  assert.equal(matchScore('${api}/products', 'https://x.com/v1/products?page=2'), 1);
  assert.equal(matchScore('/cart', 'https://x.com/api/v1/cart/p1'), 0);
  assert.equal(matchScore('/${id}', 'https://x.com/api/v1/cart'), 0);
});

test('the closest match wins, and specs are ignored', () => {
  const files: [string, string][] = [
    ['src/a.service.ts', "this.http.get('/categories/${id}/subcategories')"],
    ['src/b.service.ts', "this.http.get('/subcategories')"],
    ['src/b.service.spec.ts', "this.http.get('/categories/1/subcategories')"],
  ];
  assert.deepEqual(findDefinitions(files, 'GET', 'https://x.com/api/categories/c1/subcategories'), [{ file: 'src/a.service.ts', line: 1, score: 2 }]);
  assert.deepEqual(findDefinitions(files, 'POST', 'https://x.com/api/subcategories'), []);
});

test('a reload right after a change is linked both ways; a late one is not', () => {
  const post = { id: '1', method: 'POST', start: 0, end: 100 };
  const reload = { id: '2', method: 'GET', start: 104, end: 200 };
  const late = { id: '3', method: 'GET', start: 2000, end: 2100 };
  const all = [post, reload, late];
  assert.deepEqual(nearbyCalls(post, all), { after: [reload], before: [] });
  assert.deepEqual(nearbyCalls(reload, all), { after: [], before: [post] });
  assert.deepEqual(nearbyCalls(late, all), { after: [], before: [] });
});

test('a reload that starts just before the change is recorded as finished is still linked', () => {
  const post = { id: '1', method: 'POST', start: 0, end: 100 };
  const reload = { id: '2', method: 'GET', start: 93, end: 200 };
  const unrelated = { id: '3', method: 'GET', start: 20, end: 90 };
  assert.deepEqual(nearbyCalls(post, [post, reload, unrelated]).after, [reload]);
});

test('concatenated URLs are read, and another host does not match', () => {
  const urls = findHttpCalls("this.http.get('/api/users/' + id); this.http.get(this.api + '/products')").map((c) => c.url);
  assert.deepEqual(urls, ['/api/users/${}', '/products']);
  assert.equal(matchScore('/api/users/${}', 'http://h/api/users'), 0);
  assert.equal(matchScore('https://other.com/users', 'http://h/users'), 0);
});
