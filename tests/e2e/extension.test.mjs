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

    test('a click on the very edge of an element opens that element, not its parent', async () => {
      await t.open('/');
      await t.page.addStyleTag({ content: '#search { position: fixed; top: 100px; left: 100px; z-index: 9; }' });
      t.opened.length = 0;
      await t.page.keyboard.down('Alt');
      // Display scaling gives the pointer half pixels: Chrome counts this one as the button's.
      await t.page.mouse.click(110, 99.5);
      await t.page.keyboard.up('Alt');
      await t.until('the IDE request', () => t.opened.length > 0);
      assert.match(t.opened[0], new RegExp(`product-list\\.component\\.html&line=${lineOf(LIST_HTML, 'id="search"')}&`));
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

    test('a call can be copied as a fetch to paste in the console', async () => {
      await t.open('/');
      await call('/api/v1/products', { method: 'POST', body: '{"q":1}' });
      await openCall(/^POST products/);
      assert.equal(await t.panel.locator('#net-detail [data-tab="types"]').count(), 0, 'no Types tab');
      const copied = await t.panel.evaluate(() => {
        let text = '';
        navigator.clipboard.writeText = async (x) => { text = x; };
        document.querySelector('#net-detail [data-copy="fetch"]').click();
        return text;
      });
      assert.match(copied, /^await fetch\("https:\/\/api\.fixture\.test\/api\/v1\/products"/);
      await back();
    });

    test('the request and the response are one tab, with the headers folded away', async () => {
      await t.open('/');
      await call('/api/v1/products', { method: 'POST', body: '{"q":1}' });
      await openCall(/^POST products/);
      const tabs = await t.panel.evaluate(() => [...document.querySelectorAll('#net-detail [role="tab"]')].map((b) => b.textContent));
      assert.deepEqual(tabs, ['Code', 'Request and response']);
      await click('#net-detail [data-tab="exchange"]');
      const state = () => t.panel.evaluate(() => [...document.querySelectorAll('#net-detail details.exch')]
        .map((d) => [d.querySelector('summary').textContent.replace(/\s+/g, ' ').replace(/ \d+$/, '').trim(), d.open]));
      // The request opens when it sent a body; the response always; the headers never until asked.
      assert.deepEqual(await state(), [['Request body sent', true], ['Request headers', false], ['Response', true], ['Response headers', false]]);
      assert.deepEqual(await t.panel.evaluate(() => [...document.querySelectorAll('#net-detail .tab-body > details.exch > summary .sub')].map((e) => e.textContent)), ['body sent', '200']);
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
      await click('.dom-node[data-path="[]"]'); // walking on from it still works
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

    describe('the element tree', () => {
      const tags = () => t.panel.evaluate(() => [...document.querySelectorAll('.dom-node .n-tag')].map((e) => e.textContent));
      const card = '.dom-node[title^="app-product-card"]';
      const current = () => textOf('.dom-sum .cur');
      const box = (selector) => t.panel.evaluate((s) => document.querySelector(s).getBoundingClientRect().toJSON(), selector);
      const pickHeading = async () => {
        await t.page.locator('h2').click({ modifiers: ['Alt'] });
        await click('#tab-inspect');
        // The siblings of the picked element are there, not only the way to it.
        await t.until('the siblings', async () => (await tags()).includes('app-product-card') && /^h2/.test(await current()));
      };

      test('opens and closes like a file tree, and any child can be clicked', async () => {
        await t.open('/');
        await pickHeading();
        // Only the app: not the highlight Source Lens draws on the page.
        assert.deepEqual(await t.panel.evaluate(() => [...document.querySelectorAll('.dom-node[aria-level="2"] .n-tag')].map((e) => e.textContent)), ['head', 'body']);
        const before = (await tags()).length;
        const code = await textOf('.code-pane');
        await click(`${card} .dom-twist`);
        await t.until('its children', async () => (await tags()).length > before);
        assert.match(await current(), /^h2/);
        assert.equal(await textOf('.code-pane'), code);
        await click(`${card} .dom-twist`);
        await t.until('them closed', async () => (await tags()).length === before);
        await click(card);
        await t.until("the card's own template", async () => /\(click\)/.test(await textOf('#own-tpl')));
        assert.ok((await tags()).length > before, 'choosing a row opens it');
      });

      test('a row whose element is gone keeps the selection', async () => {
        await t.open('/');
        await pickHeading();
        await t.page.evaluate(() => document.querySelectorAll('app-product-card').forEach((e) => e.remove()));
        await t.panel.locator(card).last().evaluate((e) => e.click());
        await new Promise((r) => setTimeout(r, 400));
        assert.match(await current(), /^h2/);
      });

      test('stands beside the code at full height, or above it in a narrow panel', async () => {
        const size = t.panel.viewportSize();
        await t.open('/');
        await pickHeading();
        await t.panel.setViewportSize({ width: 900, height: 700 });
        let [tree, code] = [await box('.tree-pane'), await box('.code-pane')];
        assert.ok(tree.right <= code.left && tree.top === code.top, 'side by side');
        assert.equal(Math.round(tree.bottom), 700);
        assert.equal(Math.round(code.bottom), 700);
        assert.equal(await t.panel.evaluate(() => getComputedStyle(document.querySelector('.divider')).cursor), 'col-resize');
        await t.until('a divider between columns', () => t.panel.evaluate(() => document.querySelector('.divider').ariaOrientation === 'vertical'));

        await t.panel.setViewportSize({ width: 320, height: 700 });
        [tree, code] = [await box('.tree-pane'), await box('.code-pane')];
        assert.ok(tree.bottom <= code.top && tree.height > 200, 'one above the other');
        assert.equal(Math.round(code.bottom), 700);
        assert.deepEqual(await t.panel.evaluate(() => ['.panels', '.tree-pane', '.dom-list', '.code-pane'].filter((s) => { const e = document.querySelector(s); return e.scrollWidth > e.clientWidth; })), []);
        await t.panel.setViewportSize(size);
      });

      test('the divider moves by mouse and keyboard, and stays where it was put', async () => {
        const size = t.panel.viewportSize();
        await t.open('/');
        await pickHeading();
        await t.panel.bringToFront();
        await t.panel.setViewportSize({ width: 1000, height: 700 });
        const at = await box('.divider');
        await t.panel.mouse.move(at.x + 2, 400);
        await t.panel.mouse.down();
        await t.panel.mouse.move(600, 400, { steps: 4 });
        await t.panel.mouse.up();
        assert.ok(Math.abs((await box('.divider')).x - 600) < 8);
        await t.panel.locator('.divider').press('ArrowLeft');
        assert.ok(Math.abs((await box('.divider')).x - 550) < 12);
        await click(card);
        await t.until('the card', async () => /^app-product-card/.test(await current()));
        assert.ok(Math.abs((await box('.divider')).x - 550) < 12);
        for (let i = 0; i < 20; i++) await t.panel.locator('.divider').press('ArrowLeft');
        assert.ok((await box('.tree-pane')).width >= 190, 'never closes completely');
        await t.panel.evaluate(() => { localStorage.removeItem('inspect:split'); document.querySelector('.split').style.removeProperty('--split'); });
        await t.panel.setViewportSize(size);
        await t.page.bringToFront();
      });

      test('an element past the listing limit is still in the tree', async () => {
        await t.open('/');
        await t.page.evaluate(() => {
          const list = document.createElement('div');
          list.id = 'many';
          for (let i = 0; i < 400; i++) list.append(Object.assign(document.createElement('p'), { id: `row-${i}`, textContent: `row ${i}` }));
          document.querySelector('app-root').append(list);
        });
        await t.page.locator('#row-399').click({ modifiers: ['Alt'] });
        await t.until('the listed rows', async () => /Showing the first 200 of 400/.test(await textOf('.dom-list')));
        assert.match(await textOf('.dom-node[aria-selected="true"]'), /row-399/);
        // Choosing another row leaves the tree where it was scrolled to.
        const top = () => t.panel.evaluate(() => document.querySelector('.dom-list').scrollTop);
        await t.panel.evaluate(() => { const l = document.querySelector('.dom-list'); l.scrollTop = l.scrollHeight / 2; });
        const was = await top();
        await t.panel.evaluate(() => {
          const l = document.querySelector('.dom-list').getBoundingClientRect();
          document.elementFromPoint(l.left + 60, l.top + l.height / 2).closest('.dom-node').click();
        });
        await t.until('that row', async () => /#row-/.test(await current()) && !/row-399/.test(await current()));
        await new Promise((r) => setTimeout(r, 400));
        assert.equal(await top(), was);
      });

      test('a new selection starts at the top of its code', async () => {
        const size = t.panel.viewportSize();
        await t.open('/');
        await pickHeading();
        await t.panel.setViewportSize({ width: 900, height: 300 });
        await click(card);
        await t.until("the card's own template", async () => /\(click\)/.test(await textOf('#own-tpl')));
        const top = () => t.panel.evaluate(() => document.querySelector('.code-pane').scrollTop);
        await t.panel.evaluate(() => { document.querySelector('.code-pane').scrollTop = 9999; });
        assert.ok(await top() > 100);
        await click('.dom-node[title^="ng-component"]');
        await t.until('the list', async () => /^ng-component/.test(await current()));
        assert.equal(await top(), 0);
        await t.panel.setViewportSize(size);
      });

      test('a reopened panel shows the selected row', async () => {
        await t.open('/');
        await t.page.evaluate(() => {
          for (let i = 0; i < 150; i++) document.querySelector('app-root').append(Object.assign(document.createElement('p'), { id: `far-${i}`, textContent: i }));
        });
        await t.page.locator('#far-140').click({ modifiers: ['Alt'] });
        await t.until('the row', async () => /far-140/.test(await current()));
        await t.panel.reload();
        await t.until('the tree behind the Console tab', async () => /far-140/.test(await current()));
        await click('#tab-inspect');
        await t.until('the row in view', async () => {
          const [row, list] = [await box('.dom-node[aria-selected="true"]'), await box('.dom-list')];
          return row.top >= list.top && row.bottom <= list.bottom;
        });
      });

      test('works by keyboard, with one Tab stop', async () => {
        await t.open('/');
        await pickHeading();
        await t.panel.bringToFront();
        const stops = () => t.panel.evaluate(() => [...document.querySelectorAll('.dom-node[tabindex="0"]')].map((e) => e.getAttribute('aria-selected')));
        assert.deepEqual(await stops(), ['true']);
        const focused = () => t.panel.evaluate(() => document.activeElement.title);
        const press = (key) => t.panel.keyboard.press(key);
        await t.panel.locator('.dom-node[tabindex="0"]').focus();
        const from = await focused();
        await press('ArrowDown');
        const down = await focused();
        assert.notEqual(down, from);
        await t.until('the row below selected', async () => down.startsWith(await current()));
        await press('ArrowUp');
        await t.until('back up', async () => /^h2/.test(await current()));
        assert.equal(await focused(), from);
        await press('ArrowLeft'); // a row with nothing open goes to its parent
        const parent = await focused();
        assert.notEqual(parent, from);
        const open = () => t.panel.evaluate(() => document.activeElement.getAttribute('aria-expanded'));
        assert.equal(await open(), 'true');
        await press('ArrowLeft');
        await t.until('it closed', async () => await open() === 'false');
        await press('ArrowRight');
        await t.until('it open', async () => await open() === 'true');
        assert.equal(await focused(), parent);
        assert.equal((await stops()).length, 1);
        await t.page.bringToFront();
      });
    });
  });

  describe('The panel', () => {
    test('opens in a window of its own on the same tab', async () => {
      await t.open('/');
      // This panel is in a window of its own already: the same button docks it back.
      assert.equal(await t.panel.locator('#own-window').getAttribute('aria-label'), 'Dock back into the browser');
      // A panel as Chrome docks it: it follows the active tab.
      const docked = await t.panel.context().newPage();
      await docked.goto(t.panel.url().split('?')[0]);
      await t.page.bringToFront();
      await docked.locator('#fw', { hasText: 'Angular' }).waitFor({ state: 'attached' });
      const [own] = await Promise.all([docked.context().waitForEvent('page'), docked.evaluate(() => document.querySelector('#own-window').click())]);
      assert.equal(new URL(own.url()).search, new URL(t.panel.url()).search);
      await own.locator('#fw', { hasText: 'Angular' }).waitFor({ state: 'attached' });
      assert.equal(await own.locator('#own-window').getAttribute('aria-label'), 'Dock back into the browser');
      assert.equal(await docked.locator('#own-window').getAttribute('aria-label'), 'Open in its own window');
      // Settings saved in one window reach the other.
      const save = (editor) => own.evaluate((v) => { document.querySelector('#editor').value = v; document.querySelector('#settings-form').requestSubmit(); }, editor);
      const editorIn = (value) => t.until(`${value} in the docked panel`, () => docked.evaluate((v) => document.querySelector('#editor').value === v, value));
      await save('vscode');
      await editorIn('vscode');
      await save('webstorm');
      await editorIn('webstorm');
      await own.close();
      await docked.close();
      await t.page.bringToFront();
    });

    test('a list says which tab the panel is connected to, and moves it to another', async () => {
      await t.open('/');
      const ctx = t.panel.context();
      // The panel in a window of its own is on one tab and can only be moved to another.
      assert.equal(await t.panel.locator('#tab-pick option[value="follow"]').count(), 0);
      assert.match(await t.panel.evaluate(() => document.querySelector('#tab-pick').selectedOptions[0].textContent), /localhost/);
      // A panel as Chrome docks it follows the front tab, and says which one that is.
      const docked = await ctx.newPage();
      await docked.goto(t.panel.url().split('?')[0]);
      await t.page.bringToFront();
      await docked.locator('#fw', { hasText: 'Angular' }).waitFor({ state: 'attached' });
      const shown = () => docked.evaluate(() => document.querySelector('#tab-pick').selectedOptions[0].textContent);
      await t.until('the front tab named', async () => /^Follow the active tab \(.*localhost/.test(await shown()));
      // A second tab appears in the list with its own title.
      const second = await ctx.newPage();
      await second.goto(new URL('/login', t.page.url()).href, { waitUntil: 'networkidle' });
      await second.evaluate(() => { document.title = 'Second tab'; });
      const labels = () => docked.evaluate(() => [...document.querySelectorAll('#tab-pick optgroup option')].map((o) => o.textContent));
      await t.until('both tabs listed', async () => (await labels()).some((l) => l.startsWith('Second tab')));
      // Choosing it connects the panel to it, even while the first tab is in front.
      await t.page.bringToFront();
      await docked.selectOption('#tab-pick', { label: (await labels()).find((l) => l.startsWith('Second tab')) });
      await t.until('the second tab chosen', async () => (await shown()).startsWith('Second tab'));
      await docked.locator('#fw', { hasText: 'Angular' }).waitFor({ state: 'attached' });
      await second.locator('input').first().click({ modifiers: ['Alt'] });
      await t.until('the pick shown in the panel', () => docked.evaluate(() => !document.querySelector('#panel-inspect').hidden));
      // Closing the chosen tab sends a docked panel back to following the front one.
      await second.close();
      await t.until('following again', async () => /^Follow the active tab/.test(await shown()));
      await docked.close();
      await t.page.bringToFront();
    });

    test('says so when another extension also takes Alt+click', async () => {
      await t.open('/');
      assert.equal(await t.panel.locator('[data-rival]').count(), 0, 'nothing to say on a page of its own');
      // Angular Source Jump leaves this global on the page and stops the clicks Source Lens needs.
      const ctx = t.panel.context();
      const other = await ctx.newPage();
      await other.addInitScript(() => { window.__ngSourceJump = {}; });
      await other.goto(t.page.url(), { waitUntil: 'networkidle' });
      await other.bringToFront();
      const docked = await ctx.newPage();
      await docked.goto(t.panel.url().split('?')[0]);
      await other.bringToFront();
      await docked.locator('[data-rival]').waitFor({ state: 'attached' });
      assert.match(await docked.locator('[data-rival]').innerText(), /Angular Source Jump.*Alt\+click/);
      await docked.close();
      await other.close();
      await t.page.bringToFront();
    });

    test('a panel in a window of its own stays when its tab closes, and joins the tab that comes back', async () => {
      await t.open('/');
      const ctx = t.panel.context();
      const sw = ctx.serviceWorkers()[0];
      const tab = await ctx.newPage();
      await tab.goto(new URL('/login', t.page.url()).href, { waitUntil: 'networkidle' });
      const tabId = await sw.evaluate(async () => (await chrome.tabs.query({ url: 'http://localhost/login*' }))[0].id);
      const docked = await ctx.newPage();
      await docked.goto(t.panel.url().split('?')[0]);
      const own = await ctx.newPage();
      await own.goto(`${t.panel.url().split('?')[0]}?tabId=${tabId}`);
      await own.locator('#fw', { hasText: 'Angular' }).waitFor({ state: 'attached' });
      // Closing the docked panel leaves the window alone.
      await docked.close();
      assert.equal(own.isClosed(), false);
      // Closing its tab leaves the window, waiting for a choice.
      await tab.close();
      await own.locator('#tab-pick option[disabled]').waitFor({ state: 'attached' });
      assert.equal(own.isClosed(), false);
      // The page comes back: the window is connected to it again, with no click.
      const back = await ctx.newPage();
      await back.goto(new URL('/login', t.page.url()).href, { waitUntil: 'networkidle' });
      await own.locator('#fw', { hasText: 'Angular' }).waitFor({ state: 'attached' });
      await t.until('the new tab chosen', () => own.evaluate(() => !document.querySelector('#tab-pick option[disabled]')));
      await back.close();
      await own.close();
      await t.page.bringToFront();
    });

    test('a side panel opened for one tab stays on that tab', async () => {
      await t.open('/');
      const ctx = t.panel.context();
      const tabId = await ctx.serviceWorkers()[0].evaluate(async () => (await chrome.tabs.query({ url: 'http://localhost/*' }))[0].id);
      const other = await ctx.newPage();
      await other.goto(new URL('/login', t.page.url()).href, { waitUntil: 'networkidle' });
      await other.evaluate(() => { document.title = 'Other tab'; });
      // The panel as Chrome opens it for a tab: ?tab=<id>. Another tab in front does not move it.
      const docked = await ctx.newPage();
      await docked.goto(`${t.panel.url().split('?')[0]}?tab=${tabId}`);
      await other.bringToFront();
      await docked.locator('#fw', { hasText: 'Angular' }).waitFor({ state: 'attached' });
      await new Promise((r) => setTimeout(r, 600));
      assert.equal(await docked.locator('#tab-pick option[value="follow"]').count(), 0, 'nothing to follow');
      assert.doesNotMatch(await docked.evaluate(() => document.querySelector('#tab-pick').selectedOptions[0].textContent), /Other tab/);
      assert.equal(await docked.locator('#own-window').isVisible(), true, 'it can still go to a window of its own');
      await docked.close();
      await other.close();
      await t.page.bringToFront();
    });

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
      await t.panel.evaluate(() => { document.querySelector('.divider').kept = true; });
      await t.page.reload({ waitUntil: 'networkidle' });
      await t.until('the old error to go', async () => !(await textOf('#con-list')).includes('before the reload') && /Angular/.test(await textOf('#fw')));
      // The panes are built once: rebuilding them on every reload leaked memory.
      assert.equal(await t.panel.evaluate(() => document.querySelector('.divider').kept), true);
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
