// Starts the fixture app, a stand-in for WebStorm, and Chromium with the built
// extension loaded and its panel open on the app.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { chromium } from 'playwright';

const ROOT = path.resolve(import.meta.dirname, '../..');
export const FIXTURE = path.join(import.meta.dirname, 'fixture');
const EXT = path.join(ROOT, 'dist');
const APP = 'http://localhost:4310';

// The 1-based line of the first occurrence of `text` in a fixture file.
export function lineOf(file, text) {
  const at = fs.readFileSync(path.join(FIXTURE, file), 'utf8').split('\n').findIndex((l) => l.includes(text));
  if (at < 0) throw new Error(`${text} is not in ${file}`);
  return at + 1;
}

async function until(what, check, ms = 15000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await check();
    if (last) return last;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Timed out waiting for ${what}`);
}

async function serveFixture() {
  const up = () => fetch(APP).then((r) => r.ok).catch(() => false);
  if (await up()) throw new Error(`Something already serves ${APP}; stop it first.`);
  const ng = path.join(FIXTURE, 'node_modules/@angular/cli/bin/ng.js');
  if (!fs.existsSync(ng)) throw new Error('Run `npm ci` in tests/e2e/fixture first.');
  const child = spawn(process.execPath, [ng, 'serve', '--port', '4310'], { cwd: FIXTURE, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (d) => { log += d; });
  await until('ng serve', up, 90000).catch((e) => { child.kill(); throw new Error(`${e.message}\n${log}`); });
  return child;
}

export async function start() {
  if (!fs.existsSync(path.join(EXT, 'manifest.json'))) throw new Error('Run `npm run build` first.');
  const server = await serveFixture();
  const opened = []; // what the extension asked the IDE to open
  const ide = http.createServer((q, r) => { opened.push(decodeURIComponent(q.url)); r.end('ok'); });
  let ctx;
  const close = async () => { await ctx?.close(); ide.close(); server.kill(); };
  try {
    // A free port the system picks: a real IDE may already hold 63342. The
    // extension asks the saved port first, so the setting below is enough.
    await new Promise((ok, fail) => ide.once('error', fail).listen(0, '127.0.0.1', ok));
    const idePort = ide.address().port;
    ctx = await chromium.launchPersistentContext('', {
      // CHROMIUM_PATH picks another Chromium build, for a machine where the
      // one Playwright installs is blocked from starting.
      ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chromium' }),
      args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
    });
    const api = { failCart: false };
    await ctx.route('https://api.fixture.test/**', (route) => {
      const req = route.request();
      const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
      const { pathname } = new URL(req.url());
      if (api.failCart && req.method() === 'POST' && pathname.endsWith('/cart')) return route.fulfill({ status: 500, headers, json: { message: 'Cart is down' } });
      const status = Number(/^\/status\/(\d+)$/.exec(pathname)?.[1]);
      if (pathname === '/down') return route.abort('connectionrefused');
      if (pathname === '/big') return route.fulfill({ headers, json: Array.from({ length: 6000 }, (_, id) => ({ id, note: 'x'.repeat(40) })) });
      if (status) return route.fulfill({ status, headers, ...(status === 204 ? {} : { json: { message: '<img src=x onerror="window.pwned = 1">' } }) });
      const json = pathname.endsWith('/products') ? [{ id: 'p1', title: 'Milk' }]
        : pathname.endsWith('/signin') ? { token: 'fixture-token' }
          : { count: 2 };
      return route.fulfill({ headers, json });
    });

    const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker');
    await sw.evaluate((s) => chrome.storage.local.set({ settings: s }), { editor: 'webstorm', idePort, root: FIXTURE, roots: { [APP]: FIXTURE } });
    const page = ctx.pages()[0] ?? await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(`page: ${e.message}`));
    await page.goto(APP);
    const tabId = await sw.evaluate(async () => (await chrome.tabs.query({ url: 'http://localhost/*' }))[0].id);
    const panel = await ctx.newPage();
    panel.on('pageerror', (e) => errors.push(`panel: ${e.message}`));
    await panel.goto(`chrome-extension://${new URL(sw.url()).host}/panel/index.html?tabId=${tabId}`);
    await page.bringToFront();

    // A fresh load of `route`, signed in or not, with an empty panel.
    const open = async (route, { loggedIn = false } = {}) => {
      api.failCart = false;
      await page.evaluate((on) => { localStorage.clear(); if (on) localStorage.setItem('token', 'fixture-token'); }, loggedIn);
      await page.goto(APP + route, { waitUntil: 'networkidle' });
      await page.locator(route === '/login' ? 'form' : 'app-product-card').first().waitFor();
      await panel.locator('#fw', { hasText: 'Angular' }).waitFor({ state: 'attached' });
      // The panel reconnects when the load completes; clear what the load itself did.
      await new Promise((r) => setTimeout(r, 500));
      await panel.evaluate(() => { for (const id of ['#net-clear', '#con-clear']) document.querySelector(id).click(); });
      await until('an empty panel', () => panel.evaluate(() => !document.querySelector('#net-rows').children.length));
    };
    return { page, panel, api, opened, errors, open, until, close };
  } catch (e) {
    await close();
    throw e;
  }
}
