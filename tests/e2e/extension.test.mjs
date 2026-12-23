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

  describe('Alt+click and Pick', () => {
    test('Alt+click opens the template line and leaves the app alone', async () => {
      await t.open('/');
      t.opened.length = 0;
      await add().click({ modifiers: ['Alt'] });
      await t.until('the IDE request', () => t.opened.length > 0);
      assert.match(t.opened[0], /product-card\.component\.html/);
      // The pointer is on the <span> inside the button, so that is where it lands.
      assert.match(t.opened[0], new RegExp(`line=${lineOf(CARD, '<span>')}(?!\\d)`));
      await new Promise((r) => setTimeout(r, 500));
      assert.equal(new URL(t.page.url()).pathname, '/');
      await add().click(); // a plain click still works afterwards
      await t.page.waitForURL(/\/login/);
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

    test('a flood of logs says how many were skipped, even if nothing follows', async () => {
      await t.open('/');
      await t.page.evaluate(() => document.querySelector('h2').addEventListener('click', () => { for (let i = 0; i < 1000; i++) console.log(i); }, { once: true }));
      await t.page.locator('h2').click();
      await t.until('the count of skipped messages', async () => /Source Lens skipped 700 console messages/.test(await textOf('#con-list')));
    });

    test('a warning points at the app line that logged it, not at a wrapper', async () => {
      await t.open('/');
      await add().click();
      await t.until('the line', async () => (await textOf('#con-list .con-src')) !== '');
      assert.match(await textOf('#con-list .con-src'), new RegExp(`product-list\\.component\\.ts:${lineOf(LIST_TS, 'console.warn')}$`));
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
      // The whole of both files, with the line in question in view.
      await t.page.locator('h2').click({ modifiers: ['Alt'] });
      await click('#tab-inspect');
      await t.until('the whole class', () => t.panel.evaluate(() => {
        const fig = document.querySelector('#cls-code figure.whole');
        if (!fig) return false;
        const lines = [...fig.querySelectorAll('.ln')];
        const box = fig.querySelector('.lines').getBoundingClientRect();
        const hit = fig.querySelector('.hl').getBoundingClientRect();
        return lines[0].querySelector('.no').textContent === '1' && lines.length > 10 && hit.top >= box.top && hit.bottom <= box.bottom;
      }));
    });
  });

  describe('The panel', () => {
    test('file links in the panel open their file and line', async () => {
      await t.open('/', { loggedIn: true });
      await add().click();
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

      assert.match(await follow(`${postRow}.querySelector('.site .file-link')`), asked(LIST_TS, lineOf(LIST_TS, 'this.cart.add(id)')));
      await t.panel.evaluate((row) => eval(row).querySelector('.row-open').click(), postRow);
      assert.match(await follow("document.querySelector('#net-detail .tab-body [data-open-file]')"), asked(LIST_TS, lineOf(LIST_TS, 'this.cart.add(id)')));
      await t.panel.evaluate(() => document.querySelector('#net-detail [data-act="back"]').click());
    });

    test('every tab and control fits a narrow panel', async () => {
      await t.open('/', { loggedIn: true });
      await t.page.evaluate(() => { for (let i = 0; i < 25; i++) { console.error(`error ${i} ${'x'.repeat(200)}`); console.warn(`warning ${i}`); } });
      await t.page.evaluate(() => Promise.all(Array.from({ length: 25 }, (_, i) => fetch(`https://api.fixture.test/status/500?i=${i}`))));
      await t.until('two-digit counts', async () => (await textOf('#net-fail')) === '25' && (await textOf('#con-warn')) === '25');
      // Fonts differ between machines: DejaVu Sans is among the widest.
      for (const font of ['', '"DejaVu Sans"']) {
        await t.panel.evaluate((f) => document.documentElement.style.setProperty('--sans', f || null), font);
        for (const width of [320, 360, 430]) {
          await t.panel.setViewportSize({ width, height: 900 });
          for (const tab of ['console', 'network', 'inspect']) {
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

    test('the three tabs work from the keyboard', async () => {
      await t.panel.bringToFront();
      await click('#tab-console');
      await t.panel.locator('#tab-console').focus();
      const seen = [];
      for (let i = 0; i < 3; i++) {
        seen.push(await t.panel.evaluate(() => document.activeElement.id));
        await t.panel.keyboard.press('ArrowRight');
        await t.panel.keyboard.press('Enter');
      }
      await t.page.bringToFront();
      assert.deepEqual(seen, ['tab-console', 'tab-network', 'tab-inspect']);
    });

    test('a reload empties the panel and reconnects', async () => {
      await t.open('/');
      await t.page.evaluate(() => console.error('before the reload'));
      await t.until('the error', async () => (await textOf('#con-count')) === '1');
      await t.page.reload({ waitUntil: 'networkidle' });
      await t.until('the old error to go', async () => !(await textOf('#con-list')).includes('before the reload') && /Angular/.test(await textOf('#fw')));
    });

    test('the settings offer every editor, and a link test only for JetBrains', async () => {
      await t.open('/');
      const editors = await t.panel.evaluate(() => [...document.querySelectorAll('#editor option')].map((o) => o.value));
      assert.deepEqual(editors, ['vscode', 'vscode-insiders', 'vscodium', 'cursor', 'windsurf', 'zed', 'webstorm', 'idea', 'phpstorm']);
      const testShown = (editor) => t.panel.evaluate((v) => { const s = document.querySelector('#editor'); s.value = v; s.dispatchEvent(new Event('change')); return !document.querySelector('#ide-fields').hidden; }, editor);
      assert.equal(await testShown('zed'), false);
      assert.equal(await testShown('webstorm'), true);
    });

    test('the header says which version is loaded', async () => {
      await t.open('/');
      assert.match(await textOf('#version'), /^v\d+\.\d+\.\d+$/);
    });

    test('neither the app nor the panel threw', () => { assert.deepEqual(t.errors, []); });
  });
});
