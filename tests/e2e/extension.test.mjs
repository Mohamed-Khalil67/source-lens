// The built extension against a small Angular app, in a real browser.
import assert from 'node:assert/strict';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { FIXTURE, lineOf, start } from './harness.mjs';

const CARD = 'src/app/products/product-card.component.html';
const LIST_HTML = 'src/app/products/product-list.component.html';
const LIST_TS = 'src/app/products/product-list.component.ts';
const CART = 'src/app/cart/cart.service.ts';
const clickLine = () => lineOf(CARD, '(click)');

describe('the extension on a running Angular app', { timeout: 240000 }, () => {
  let t;
  before(async () => { t = await start(); }, { timeout: 150000 });
  after(async () => { await t?.close(); });

  const add = () => t.page.locator('button[title="Add to cart"]');
  // Waits until the newest click card matches every pattern, then returns it.
  const card = async (...patterns) => {
    let last = '';
    await t.until(`a click card matching ${patterns.join(' ')}`, async () => {
      last = (await t.clicks()).at(-1) ?? '';
      return patterns.every((p) => p.test(last));
    }).catch((e) => { throw new Error(`${e.message}\nNewest card: ${last || '(none)'}`); });
    return last;
  };
  // The Network rows as "METHOD name status | call site".
  const rows = () => t.panel.evaluate(() => [...document.querySelectorAll('#net-rows tr')].map((r) => `${r.querySelector('.nm').textContent.trim()} ${r.querySelector('.st').textContent} | ${r.querySelector('.site-line').textContent.trim()}`));
  const codeOf = async (name) => {
    await t.panel.evaluate((n) => [...document.querySelectorAll('#net-rows tr')].find((r) => r.querySelector('.nm').textContent.trim() === n).querySelector('.row-open').click(), name);
    await t.until('the code view', () => t.panel.evaluate(() => !!document.querySelector('#net-detail .tab-body figure')));
    const text = await t.panel.evaluate(() => document.querySelector('#net-detail .tab-body').textContent.replace(/\s+/g, ' '));
    await t.panel.evaluate(() => document.querySelector('#net-detail [data-act="back"]').click());
    return text;
  };

  test('a guest who adds to cart sees the handler line and the redirect', async () => {
    await t.open('/');
    await add().click();
    const text = await card(/Page changed to .*\/login/);
    assert.match(text, new RegExp(`product-card\\.component\\.html:${clickLine()}(?!\\d)`));
    assert.match(text, /addToCart\.emit/);
    assert.doesNotMatch(text, /Request|no handler/);
  });

  test('adding to cart shows the request, the logs and the reload', async () => {
    await t.open('/', { loggedIn: true });
    await add().locator('span').click(); // the icon inside the button
    const text = await card(/POST https:\/\/api\.fixture\.test\/api\/cart → 200/, /GET https:\/\/api\.fixture\.test\/api\/cart → 200/);
    assert.match(text, new RegExp(`product-card\\.component\\.html:${clickLine()}(?!\\d)`));
    assert.match(text, /\[cart\] add/);
  });

  test('the Network code view walks from the button to the service', async () => {
    await t.open('/', { loggedIn: true });
    await add().click();
    await t.until('the call site', async () => (await rows()).some((r) => r.startsWith('POST cart 200 | ↗') || /^POST cart 200 \| .*product-list/.test(r)));
    const code = await codeOf('POST cart');
    for (const [file, line] of [
      [LIST_TS, lineOf(LIST_TS, 'this.cart.add(id)')],
      [LIST_HTML, lineOf(LIST_HTML, '(addToCart)')],
      [CARD, clickLine()],
    ]) assert.ok(code.includes(`${file}:${line}`), `${file}:${line} is missing from: ${code}`);
    assert.match(code, new RegExp(`Written in ${CART}:\\d+`));
    assert.match(code, /Requests that followed ?GET cart/);
  });

  test('a server error is marked in the click and in the Network tab', async () => {
    await t.open('/', { loggedIn: true });
    t.api.failCart = true;
    await add().click();
    await card(/POST .*\/cart → 500/);
    await t.until('the failed row', async () => (await rows()).some((r) => r.startsWith('POST cart 500')));
  });

  test('a request started by a resource is matched to its service by URL', async () => {
    await t.open('/');
    await t.page.locator('#search').click();
    await card(/GET .*\/products\?keyword=… → 200/);
    await t.until('the service line', async () => (await rows()).some((r) => r.includes('product.service.ts') && r.includes('matched by URL')));
  });

  test('pressing Enter in a form shows the submit handler on the form', async () => {
    await t.open('/login');
    await t.page.locator('input[type=email]').fill('typed-secret@example.com');
    await t.page.locator('input[type=email]').press('Enter');
    const text = await card(/POST .*\/auth\/signin → 200/, /Page changed to/);
    assert.match(text, new RegExp(`login\\.component\\.html:${lineOf('src/app/login/login.component.html', '(submit)')}(?!\\d)`));
    assert.doesNotMatch(text, /typed-secret/);
  });

  test('a click that does nothing says so, and a label counts once', async () => {
    await t.open('/login');
    await t.page.getByText('Keep me signed in').click();
    await card(/No request, page change or message was recorded/);
    await new Promise((r) => setTimeout(r, 500));
    assert.equal((await t.clicks()).length, 1);
  });

  test('typed editable text is never recorded', async () => {
    await t.open('/');
    await t.page.locator('#note').fill('typed-secret');
    await t.page.locator('#note').click();
    const text = await card(/Clicked <div>/);
    assert.doesNotMatch(text, /typed-secret/);
  });

  test('a copied report names where the click happened', async () => {
    await t.open('/');
    await add().click();
    await card(/Page changed to/);
    const report = await t.panel.evaluate(async () => {
      let copied = '';
      navigator.clipboard.writeText = async (text) => { copied = text; };
      document.querySelector('[data-copy-click]').click();
      await new Promise((r) => setTimeout(r, 200));
      return copied;
    });
    assert.match(report, /Clicked <button> "Add to cart" on http:\/\/localhost:4310\/\n/);
    assert.match(report, /Page changed to: http:\/\/localhost:4310\/login/);
  });

  test('Alt+click opens the template line, records nothing and leaves the app alone', async () => {
    await t.open('/');
    t.opened.length = 0;
    await add().click({ modifiers: ['Alt'] });
    await t.until('the IDE request', () => t.opened.length > 0);
    assert.match(t.opened[0], /product-card\.component\.html/);
    // The pointer is on the <span> inside the button, so that is where it lands.
    assert.match(t.opened[0], new RegExp(`line=${lineOf(CARD, '<span>')}(?!\\d)`));
    await new Promise((r) => setTimeout(r, 500));
    assert.equal(new URL(t.page.url()).pathname, '/');
    assert.deepEqual(await t.clicks(), []);
    await add().click(); // a plain click still works afterwards
    await card(/Page changed to/);
  });

  test('file links in the panel open their file and line', async () => {
    await t.open('/', { loggedIn: true });
    await add().click();
    await card(/POST .*\/cart → 200/);
    await t.until('the call site', async () => (await rows()).some((r) => /^POST cart .*product-list/.test(r)));

    // Clicks the element the expression finds, and returns what the IDE was asked for.
    const follow = async (expression) => {
      t.opened.length = 0;
      await t.until(expression, () => t.panel.evaluate((e) => !!eval(e), expression));
      await t.panel.evaluate((e) => eval(e).click(), expression);
      await t.until(`the IDE request from ${expression}`, () => t.opened.length > 0);
      return t.opened[0];
    };
    // The full path: without the project folder WebStorm is asked for a relative one.
    const asked = (file, line) => new RegExp(`file=${path.join(FIXTURE, file).replaceAll('.', '\\.')}&line=${line}&`);
    const postRow = "[...document.querySelectorAll('#net-rows tr')].find((r) => r.querySelector('.nm').textContent.includes('POST'))";

    assert.match(await follow("document.querySelector('#act-list .where .file-link')"), asked(CARD, clickLine()));
    assert.match(await follow(`${postRow}.querySelector('.site .file-link')`), asked(LIST_TS, lineOf(LIST_TS, 'this.cart.add(id)')));
    await t.panel.evaluate((row) => eval(row).querySelector('.row-open').click(), postRow);
    assert.match(await follow("document.querySelector('#net-detail .tab-body [data-open-file]')"), asked(LIST_TS, lineOf(LIST_TS, 'this.cart.add(id)')));
    await t.panel.evaluate(() => document.querySelector('#net-detail [data-act="back"]').click());
  });

  test('neither the app nor the panel threw', () => { assert.deepEqual(t.errors, []); });
});
