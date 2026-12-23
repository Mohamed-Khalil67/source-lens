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
  const click = (selector) => t.panel.evaluate((s) => document.querySelector(s).click(), selector);
  const textOf = (selector) => t.panel.evaluate((s) => document.querySelector(s)?.textContent.replace(/\s+/g, ' ').trim() ?? '', selector);
  const shown = (selector) => t.panel.evaluate((s) => [...document.querySelectorAll(s)].filter((e) => e.checkVisibility()).map((e) => e.textContent.replace(/\s+/g, ' ').trim()), selector);
  const call = (route, init) => t.page.evaluate(([r, i]) => fetch(`https://api.fixture.test${r}`, i).then((x) => x.text()).catch(String), [route, init]);
  const openCall = async (pattern) => {
    await click('#tab-network');
    await t.until(`the row ${pattern}`, async () => (await rows()).some((r) => pattern.test(r)));
    const i = (await rows()).findIndex((r) => pattern.test(r));
    await t.panel.evaluate((n) => document.querySelectorAll('#net-rows .row-open')[n].click(), i);
    await t.until('the call', () => t.panel.evaluate(() => !document.querySelector('#net-detail').hidden));
  };
  const back = () => click('#net-detail [data-act="back"]');

  describe('Clicks', () => {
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

    test('a server error is marked in the click and in the Network tab', async () => {
      await t.open('/', { loggedIn: true });
      t.api.failCart = true;
      await add().click();
      await card(/POST .*\/cart → 500/);
      await t.until('the failed row', async () => (await rows()).some((r) => r.startsWith('POST cart 500')));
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

    test('a flood of logs says how many were skipped, even if nothing follows', async () => {
      await t.open('/');
      await t.page.evaluate(() => document.querySelector('h2').addEventListener('click', () => { for (let i = 0; i < 1000; i++) console.log(i); }, { once: true }));
      await t.page.locator('h2').click();
      await card(/Source Lens skipped 700 console messages/);
    });

    test('a double click is two clicks, and a label never ends in half an emoji', async () => {
      await t.open('/');
      await t.page.evaluate(() => { document.querySelector('#search').textContent = `x${'🍋'.repeat(30)}`; });
      await t.page.locator('#search').dblclick();
      await t.until('two cards', async () => (await t.clicks()).length === 2);
      assert.ok((await t.clicks()).every((c) => c.includes(`“x${'🍋'.repeat(19)}”`)), String(await t.clicks()));
    });
    test('a click that removes its own element still names the line', async () => {
      await t.open('/', { loggedIn: true });
      await t.page.evaluate(() => document.querySelector('button[title="Add to cart"]').addEventListener('click', (e) => e.currentTarget.closest('app-product-card').remove()));
      await add().locator('span').click(); // the handler is on the button, one level up
      assert.match(await card(/product-card/), new RegExp(`product-card\\.component\\.html:${clickLine()}(?!\\d)`));
      assert.equal(await add().count(), 0);
    });

    test('an element outside any component says no source was found', async () => {
      await t.open('/');
      await t.page.evaluate(() => { const b = document.createElement('button'); b.id = 'loose'; b.textContent = 'Loose'; document.body.append(b); });
      await t.page.locator('#loose').click();
      assert.match(await card(/Loose/), /No source found/);
      await t.page.evaluate(() => document.querySelector('#loose').remove());
    });
  });

  describe('Alt+click and Pick', () => {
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

    test('Alt+click and Pick open a disabled button', async () => {
      await t.open('/');
      const box = await t.page.locator('#soon').boundingBox();
      const press = () => t.page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      const asked = new RegExp(`product-list\\.component\\.html&line=${lineOf(LIST_HTML, 'id="soon"')}&`);
      t.opened.length = 0;
      await t.page.keyboard.down('Alt');
      await press();
      await t.page.keyboard.up('Alt');
      await t.until('the IDE request from Alt+click', () => t.opened.length > 0);
      assert.match(t.opened[0], asked);

      // Pick shows the element in the Inspect tab instead of opening the IDE.
      await t.page.locator('h2').click({ modifiers: ['Alt'] });
      await t.until('another selection', async () => /^h2/.test(await textOf('.dom-sum .cur')));
      await click('#pick');
      await t.until('picking', () => t.page.evaluate(() => document.documentElement.style.cursor === 'crosshair'));
      await press();
      await t.until('the template line in Inspect', async () => (await textOf('#tpl-code')).includes(`${LIST_HTML}:${lineOf(LIST_HTML, 'id="soon"')}`));
      await t.until('picking to end', () => t.panel.evaluate(() => document.querySelector('#pick').getAttribute('aria-pressed') === 'false'));
    });
  });

  describe('Network', () => {
    test('the Network code view walks from the button to the service', async () => {
      await t.open('/', { loggedIn: true });
      await add().click();
      await t.until('the call site', async () => (await rows()).some((r) => r.startsWith('POST cart 200 | ↗') || /^POST cart 200 \| .*product-list/.test(r)));
      // The reload that follows must be recorded before the detail is drawn.
      await t.until('the reload', async () => (await rows()).some((r) => r.startsWith('GET cart 200')));
      const code = await codeOf('POST cart');
      for (const [file, line] of [
        [LIST_TS, lineOf(LIST_TS, 'this.cart.add(id)')],
        [LIST_HTML, lineOf(LIST_HTML, '(addToCart)')],
        [CARD, clickLine()],
      ]) assert.ok(code.includes(`${file}:${line}`), `${file}:${line} is missing from: ${code}`);
      assert.match(code, new RegExp(`Written in ${CART}:\\d+`));
      assert.match(code, /Requests that followed ?GET cart/);
    });

    test('a request started by a resource is matched to its service by URL', async () => {
      await t.open('/');
      await t.page.locator('#search').click();
      await card(/GET .*\/products\?keyword=… → 200/);
      await t.until('the service line', async () => (await rows()).some((r) => r.includes('product.service.ts') && r.includes('matched by URL')));
    });

    test('failed calls say what to check, and server markup never runs', async () => {
      await t.open('/');
      for (const status of [204, 401, 404, 422, 500]) await call(`/status/${status}`);
      await call('/down');
      for (const what of ['401', '404', '422', '500', 'down']) {
        await openCall(new RegExp(` ${what} `));
        await t.until(`advice for ${what}`, async () => /What the backend is saying.*Check in/.test(await textOf('#net-detail')));
        await back();
      }
      await click('#net-filter [data-value="problems"]');
      await t.until('only failures', async () => { const r = await shown('#net-rows tr'); return r.length === 5 && !r.some((x) => x.includes('204')); });
      await click('#net-filter [data-value="api"]');
      assert.equal(await t.panel.evaluate(() => window.pwned), undefined);
    });

    test('a call gives types, an Angular service and a fetch to paste', async () => {
      await t.open('/');
      await call('/api/v1/products', { method: 'POST', body: '{"q":1}' });
      await openCall(/^POST products/);
      await click('#net-detail [data-tab="types"]');
      await t.until('the types', async () => /interface Product/.test(await textOf('[data-types="ts"]')));
      assert.match(await textOf('[data-types="svc"]'), /http\.post<.*body/);
      await t.panel.locator('#ty-name').fill('Grocery');
      assert.match(await textOf('[data-types="ts"]'), /interface Grocery/);
      const copied = await t.panel.evaluate(() => {
        let text = '';
        navigator.clipboard.writeText = async (x) => { text = x; };
        document.querySelector('#net-detail [data-copy="fetch"]').click();
        return text;
      });
      assert.match(copied, /^await fetch\("https:\/\/api\.fixture\.test\/api\/v1\/products"/);
      await back();
    });

    test('types for an answer that was cut say why they are missing', async () => {
      await t.open('/');
      await call('/big');
      await openCall(/^GET big/);
      await click('#net-detail [data-tab="types"]');
      await t.until('the reason', async () => /over 200 KB/.test(await textOf('#net-detail .tab-body')));
      await back();
    });

    test('names in other alphabets are readable, and blob URLs are not API calls', async () => {
      await t.open('/');
      await call('/api/منتجات?keyword=حليب');
      await t.page.evaluate(() => fetch(URL.createObjectURL(new Blob(['x']))).then((r) => r.text()));
      await t.until('the row', async () => (await rows()).some((r) => r.startsWith('GET منتجات?keyword=حليب 200')));
      await new Promise((r) => setTimeout(r, 300));
      assert.equal((await rows()).length, 1);
    });

    test('only the newest 600 calls are kept', async () => {
      await t.open('/');
      await t.page.evaluate(async () => { for (let b = 0; b < 13; b++) await Promise.all(Array.from({ length: 50 }, (_, i) => fetch(`https://api.fixture.test/api/n?i=${b * 50 + i}`))); });
      await t.until('the last call', async () => (await t.panel.evaluate(() => document.querySelector('#net-rows')?.textContent)).includes('i=649'), 30000);
      await t.until('600 rows', async () => (await rows()).length === 600);
    });
  });

  describe('Console', () => {
    test('every message is in one list, in order, with its line', async () => {
      await t.open('/');
      await t.page.evaluate(() => {
        console.log('first', { a: 1 });
        console.warn('careful');
        console.info('third');
        console.error('<img src=x onerror="window.pwned = 1">');
        for (let i = 0; i < 2; i++) console.debug('again');
        console.table([{ id: 1 }]);
        console.assert(false, 'must hold');
        setTimeout(() => { throw new TypeError('boom'); });
      });
      await t.until('the errors', async () => (await textOf('#con-count')) === '3');
      await click('#tab-console');
      const texts = () => shown('#con-list .con-row .con-text');
      assert.deepEqual(await texts(), ['first Object {…}a1', 'careful', 'third', '<img src=x onerror="window.pwned = 1">', 'again', 'Array(1)0Object {…}id1', 'Assertion failed: must hold', 'Uncaught TypeError: boom']);
      assert.equal(await textOf('#con-list .con-times:not([hidden])'), '2');
      assert.equal(await t.page.evaluate(() => window.pwned), undefined);
      await t.panel.locator('#con-q').fill('careful');
      assert.deepEqual(await texts(), ['careful']);
      await t.panel.locator('#con-q').fill('');
      await click('#con-list .l-error summary');
      await t.until('the explanation', async () => /What this means/.test(await textOf('#con-list')));
      await click('#con-clear');
      await t.until('the empty state', () => t.panel.evaluate(() => document.querySelector('#con-empty').checkVisibility()));
      const thrown = t.errors.splice(0);
      assert.deepEqual(thrown, ['page: boom']);
    });

    test('the prompt runs code in the page and marks each line', async () => {
      await t.open('/');
      await click('#tab-console');
      const box = t.panel.locator('#con-input');
      const run = async (code) => { await box.fill(code); await box.press('Enter'); };
      const rows = () => t.panel.evaluate(() => [...document.querySelectorAll('#con-list .l-in, #con-list .l-out')]
        .map((r) => (r.classList.contains('l-in') ? '> ' : '< ') + r.querySelector('.con-msg').textContent.trim()));
      await run('1 + 1');
      await run('await Promise.resolve(document.title.length > 0)');
      await run('nope.x');
      await t.until('three results', async () => (await rows()).filter((r) => !r.endsWith('Running…')).length === 6);
      assert.deepEqual(await rows(), ['> 1 + 1', '< 2', '> await Promise.resolve(document.title.length > 0)', '< true', '> nope.x', '< ReferenceError: nope is not defined']);
      await box.press('ArrowUp');
      assert.equal(await box.inputValue(), 'nope.x');
      await click('#con-clear');
      await t.until('an empty console', async () => (await rows()).length === 0);
      for (const code of ['let kept = 2', 'kept + 1', 'const later = await Promise.resolve(5)', 'later', '{ let hidden = 1 }', 'typeof hidden']) await run(code);
      await t.until('six results', async () => (await rows()).filter((r) => r.startsWith('< ')).length === 6 && !(await rows()).includes('< Running…'));
      assert.deepEqual((await rows()).filter((r) => r.startsWith('< ')), ['< undefined', '< 3', '< undefined', '< 5', '< undefined', '< "undefined"']);
      await run('console.log("printed first")');
      await t.until('the result under what was printed', () => t.panel.evaluate(() => {
        const all = [...document.querySelectorAll('#con-list .con-row .con-msg')].map((m) => (m.querySelector('.con-text') ?? m).textContent.trim());
        return all.at(-2) === 'printed first' && all.at(-1) === 'undefined';
      }));
      await click('#con-clear');
      await t.until('an empty console', async () => (await rows()).length === 0);
    });

    test('a warning points at the app line that logged it, not at a wrapper', async () => {
      await t.open('/');
      await add().click();
      await t.until('the line', async () => (await textOf('#con-list .con-src')) !== '');
      assert.match(await textOf('#con-list .con-src'), new RegExp(`product-list\\.component\\.ts:${lineOf(LIST_TS, 'console.warn')}$`));
    });

    test('an error in a click opens in the Console tab', async () => {
      await t.open('/');
      await t.page.evaluate(() => document.querySelector('h2').addEventListener('click', () => console.error('from the click'), { once: true }));
      await t.page.locator('h2').click();
      await card(/Error ?from the click/);
      await click('#act-list [data-err-key]');
      assert.equal(await t.panel.evaluate(() => document.querySelector('[role=tab][aria-selected=true]').id), 'tab-console');
      await t.until('the opened error', async () => /What this means/.test(await textOf('#con-list details[open]')));
    });

    test('messages read as they do in F12, and empty ones are skipped', async () => {
      await t.open('/');
      await t.page.evaluate(() => {
        console.warn('%c[App]%c ready', 'color: red', '');
        console.error('%s failed after %d tries', 'Cart', 3);
        console.error();
        console.error(undefined);
        const loop = {}; loop.self = loop;
        console.error('loop', loop);
        setTimeout(() => { throw { code: 7 }; });
        Promise.reject({ code: 8 });
      });
      await t.until('the errors', async () => (await textOf('#con-count')) === '5');
      const texts = await t.panel.evaluate(() => [...document.querySelectorAll('#con-list .con-text')].map((e) => e.textContent).sort());
      assert.deepEqual(texts, ['Cart failed after 3 tries', '[App] ready', 'loop Object {…}', 'undefined', 'Uncaught {"code":7}', 'Uncaught (in promise) {"code":8}'].sort());
      const thrown = t.errors.splice(0);
      assert.ok(thrown.every((e) => e.startsWith('page: ')), `the panel threw: ${thrown}`); // only the two above
    });

    test('an Angular error links to its own help page', async () => {
      await t.open('/');
      await t.page.evaluate(() => { console.error('NG0100: changed after check'); console.error('NG01101: wrong validator'); });
      await t.until('both errors', async () => (await textOf('#con-count')) === '2');
      await t.panel.evaluate(() => { for (const d of document.querySelectorAll('#con-list details')) d.open = true; });
      const links = () => t.panel.evaluate(() => [...document.querySelectorAll('#con-list .ng-help')].map((a) => a.href.split('/').pop()));
      await t.until('both links', async () => (await links()).length === 2);
      assert.deepEqual(await links(), ['NG0100', 'NG01101']);
    });

    test('a long message is folded, and only the newest 500 messages are kept', async () => {
      await t.open('/');
      await t.page.evaluate(() => { for (let i = 0; i < 520; i++) console.error(`error ${i} ${'word '.repeat(300)}`); });
      await t.until('the last error', async () => (await t.panel.evaluate(() => document.querySelector('#con-list')?.lastElementChild?.textContent ?? '')).includes('error 519 '));
      await click('#tab-console');
      const [count, first, height] = await t.panel.evaluate(() => { const l = document.querySelector('#con-list'); return [l.children.length, l.querySelector('.con-text').textContent.slice(0, 9), l.firstElementChild.offsetHeight]; });
      assert.deepEqual([count, first], [500, 'error 20 ']);
      assert.ok(height < 110, `a closed row is ${height}px high`);
    });
  });

  describe('Inspect', () => {
    test('Inspect shows the component and layout problems, and survives a removed element', async () => {
      await t.open('/');
      await t.page.addStyleTag({ content: '#search { z-index: 5; position: static; }' });
      await add().click({ modifiers: ['Alt'], position: { x: 3, y: 3 } });
      await t.until('the component', async () => { const x = await textOf('#inspect'); return /ProductCard/.test(x) && /Inputs/.test(x) && /product-card\.component\.html:/.test(x); });
      await t.page.locator('#search').click({ modifiers: ['Alt'] });
      await t.until('the search button', async () => /#search/.test(await textOf('.dom-sum .cur')));
      await click('#inspect [data-sub="layout"]');
      assert.match(await textOf('#inspect'), /z-index: 5 has no effect/);
      await click('#inspect [data-sub="component"]');
      await t.page.evaluate(() => document.querySelector('#search').remove());
      await click('.dom-node.ancestor'); // walking on from it still works
      await t.until('the ancestor', async () => /^html/.test(await textOf('.dom-sum .cur')));
    });
  });

  describe('The panel', () => {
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
      // The IDE is asked with forward slashes, on Windows too.
      const asked = (file, line) => new RegExp(`file=${path.join(FIXTURE, file).replaceAll('\\', '/').replaceAll('.', '\\.')}&line=${line}&`);
      const postRow = "[...document.querySelectorAll('#net-rows tr')].find((r) => r.querySelector('.nm').textContent.includes('POST'))";

      assert.match(await follow("document.querySelector('#act-list .where .file-link')"), asked(CARD, clickLine()));
      assert.match(await follow(`${postRow}.querySelector('.site .file-link')`), asked(LIST_TS, lineOf(LIST_TS, 'this.cart.add(id)')));
      await t.panel.evaluate((row) => eval(row).querySelector('.row-open').click(), postRow);
      assert.match(await follow("document.querySelector('#net-detail .tab-body [data-open-file]')"), asked(LIST_TS, lineOf(LIST_TS, 'this.cart.add(id)')));
      await t.panel.evaluate(() => document.querySelector('#net-detail [data-act="back"]').click());
    });

    test('every tab and control fits a narrow panel', async () => {
      await t.open('/', { loggedIn: true });
      await t.page.evaluate(() => { for (let i = 0; i < 25; i++) { console.error(`error ${i} ${'x'.repeat(200)}`); console.warn(`warning ${i}`); } });
      await t.page.evaluate(() => Promise.all(Array.from({ length: 25 }, (_, i) => fetch(`https://api.fixture.test/status/500?i=${i}`))));
      for (let i = 0; i < 12; i++) await t.page.locator('h2').click();
      await t.until('two-digit counts', async () => (await textOf('#act-count')) === '12' && (await textOf('#net-fail')) === '25' && (await textOf('#con-warn')) === '25');
      // Fonts differ between machines: DejaVu Sans is among the widest.
      for (const font of ['', '"DejaVu Sans"']) {
        await t.panel.evaluate((f) => document.documentElement.style.setProperty('--sans', f || null), font);
        for (const width of [320, 360, 430]) {
          await t.panel.setViewportSize({ width, height: 900 });
          for (const tab of ['clicks', 'network', 'console', 'inspect']) {
            const where = `${tab} at ${width}px ${font}`;
            await click(`#tab-${tab}`);
            const cut = await t.panel.evaluate(() => [...document.querySelectorAll('button, input, select')]
              .filter((e) => e.checkVisibility() && e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.id || e.textContent.trim()));
            assert.deepEqual(cut, [], `cut off on ${where}`);
            assert.ok(await t.panel.evaluate(() => [document.documentElement, document.querySelector('.panels')].every((e) => e.scrollWidth <= e.clientWidth)), `scrolls sideways on ${where}`);
          }
        }
      }
      await t.panel.evaluate(() => document.documentElement.style.removeProperty('--sans'));
      await t.panel.setViewportSize({ width: 430, height: 900 });
    });

    test('the four tabs work from the keyboard', async () => {
      await t.panel.bringToFront();
      await click('#tab-clicks');
      await t.panel.locator('#tab-clicks').focus();
      const seen = [];
      for (let i = 0; i < 4; i++) {
        seen.push(await t.panel.evaluate(() => document.activeElement.id));
        await t.panel.keyboard.press('ArrowRight');
        await t.panel.keyboard.press('Enter');
      }
      await t.page.bringToFront();
      assert.deepEqual(seen, ['tab-clicks', 'tab-network', 'tab-console', 'tab-inspect']);
    });

    test('a reload empties the panel and reconnects', async () => {
      await t.open('/');
      await t.page.evaluate(() => console.error('before the reload'));
      await t.until('the error', async () => (await textOf('#con-count')) === '1');
      await t.page.reload({ waitUntil: 'networkidle' });
      await t.until('the old error to go', async () => !(await textOf('#con-list')).includes('before the reload') && /Angular/.test(await textOf('#fw')));
    });

    test('the header says which version is loaded', async () => {
      await t.open('/');
      assert.match(await textOf('#version'), /^v\d+\.\d+\.\d+$/);
    });

    test('neither the app nor the panel threw', () => { assert.deepEqual(t.errors, []); });
  });
});
