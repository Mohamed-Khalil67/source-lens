// Checks Source Lens against a running Angular dev app, with the real IDE.
//
//   npm run build
//   npm run check:live -- --url http://localhost:4200/login --root C:/work/my-app
//
// It loads dist/ into a test Chromium, Alt+clicks a few elements of the page,
// and for each one checks that
//   1. the IDE was asked for a file inside --root that exists, at a line that
//      holds the element's opening tag, and said yes (HTTP 2xx), and
//   2. Inspect shows that same file whole, with that line marked.
// The IDE's own server answers 200 even for a file it cannot find, so the file
// and line are checked here, not taken from its answer. Whether the file ends
// up on screen in the IDE is still for a person to look at.
//
// Options
//   --url <url>         the page to test (required)
//   --root <folder>     the project folder, the one that holds src/ (required)
//   --pick <selector>   an element to click; repeat for several. Default: the
//                       first visible h1, h2, input, button, link and image
//   --ide-port <n>      the JetBrains built-in server (default 63342)
//   --no-ide            do not forward to a real IDE: answer 200 ourselves
//   --editor <name>     editor setting to use (default webstorm)
//   --chromium <path>   a Chromium to run (or set CHROMIUM_PATH)
//   --shots <folder>    save a screenshot of the panel after each pick
//   --also-load <dir>   load another unpacked extension too (to see whether it
//                       gets in the way); repeat for several. Load order is the
//                       order given, Source Lens last unless --first is passed
//   --first             load Source Lens before the others
import { createRequire } from 'node:module';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const EXT = path.join(ROOT, 'dist');
const require = createRequire(path.join(ROOT, 'package.json'));

function parseArgs(argv) {
  const o = { pick: [], also: [], first: false, idePort: 63342, editor: 'webstorm', ide: true };
  const take = (i, name) => { if (argv[i + 1] === undefined) fail(`${name} needs a value`); return argv[i + 1]; };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--url') o.url = take(i++, a);
    else if (a === '--root') o.root = take(i++, a);
    else if (a === '--pick') o.pick.push(take(i++, a));
    else if (a === '--ide-port') o.idePort = Number(take(i++, a));
    else if (a === '--editor') o.editor = take(i++, a);
    else if (a === '--chromium') o.chromium = take(i++, a);
    else if (a === '--shots') o.shots = take(i++, a);
    else if (a === '--also-load') o.also.push(path.resolve(take(i++, a)));
    else if (a === '--first') o.first = true;
    else if (a === '--no-ide') o.ide = false;
    else fail(`Unknown option ${a}`);
  }
  if (!o.url || !o.root) fail('Both --url and --root are required. See the top of scripts/check-live.mjs.');
  if (!Number.isInteger(o.idePort) || o.idePort < 1) fail('--ide-port must be a port number');
  return o;
}

function fail(message) { console.error(message); process.exit(2); }

const norm = (p) => p.replaceAll('\\', '/').replace(/\/+$/, '');

// Sits between the extension and the IDE: records what was asked, passes it on.
function recorder(idePort, forward) {
  const asked = [];
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');
    const entry = {
      at: Date.now(),
      file: url.searchParams.get('file') ?? '',
      line: Number(url.searchParams.get('line')),
      status: 0,
      done: false,
    };
    asked.push(entry);
    try {
      if (forward) {
        const r = await fetch(`http://127.0.0.1:${idePort}${req.url}`, { cache: 'no-store' });
        entry.status = r.status;
      } else entry.status = 200;
    } catch { entry.status = 0; }
    entry.done = true;
    res.statusCode = entry.status || 502;
    res.end();
  });
  return { asked, server };
}

const TRY = ['h1', 'h2', 'input', 'button', 'a[href]', 'img'];

const o = parseArgs(process.argv.slice(2));
const root = norm(o.root);
if (!fs.existsSync(path.join(EXT, 'manifest.json'))) fail('Run `npm run build` first: dist/manifest.json is missing.');
if (!fs.existsSync(root)) fail(`--root ${o.root} does not exist.`);
const page0 = await fetch(o.url).then((r) => r.ok, () => false);
if (!page0) fail(`${o.url} does not answer. Start the app first.`);
let chromium;
try { ({ chromium } = require('playwright')); } catch { fail('Playwright is not installed. Run `npm ci`.'); }

const { asked, server } = recorder(o.idePort, o.ide);
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const idePort = server.address().port;

const exe = o.chromium ?? process.env.CHROMIUM_PATH;
let ctx;
const rows = [];
let bad = 0;
try {
  ctx = await chromium.launchPersistentContext('', {
    ...(exe ? { executablePath: exe } : { channel: 'chromium' }),
    headless: false,
    viewport: { width: 1280, height: 800 },
    args: (() => { const all = o.first ? [EXT, ...o.also] : [...o.also, EXT]; return [`--disable-extensions-except=${all.join(',')}`, `--load-extension=${all.join(',')}`]; })(),
  });
  const sw = ctx.serviceWorkers()[0] ?? await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  const origin = new URL(o.url).origin;
  await sw.evaluate((s) => chrome.storage.local.set({ settings: s }), { editor: o.editor, idePort, root, roots: { [origin]: root } });
  const page = ctx.pages()[0] ?? await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`page: ${e.message}`));
  await page.goto(o.url, { waitUntil: 'networkidle' });
  const tabId = await sw.evaluate(async (u) => (await chrome.tabs.query({ url: `${u}/*` }))[0]?.id, origin);
  const panel = await ctx.newPage();
  panel.on('pageerror', (e) => errors.push(`panel: ${e.message}`));
  await panel.goto(`chrome-extension://${new URL(sw.url()).host}/panel/index.html?tabId=${tabId}`);
  await page.bringToFront();
  await panel.locator('#fw', { hasText: 'Angular' }).waitFor({ state: 'attached', timeout: 20000 });
  console.log(`Page: ${o.url}`);
  console.log(`Panel: ${(await panel.locator('.badge, #fw').first().innerText()).replace(/\s+/g, ' ')}`);
  console.log(`IDE: ${o.ide ? `forwarded to 127.0.0.1:${o.idePort}` : 'not used (--no-ide)'}\n`);
  if (o.shots) fs.mkdirSync(o.shots, { recursive: true });

  // Which elements to click.
  const targets = [];
  for (const sel of (o.pick.length ? o.pick : TRY)) {
    const loc = page.locator(`${sel} >> visible=true`).first();
    if (await loc.count()) targets.push([sel, loc]);
    else if (o.pick.length) { rows.push({ sel, verdict: 'FAIL', why: 'no visible element matches' }); bad++; }
  }
  if (!targets.length && !rows.length) fail('Nothing to click on that page.');

  let n = 0;
  for (const [sel, loc] of targets) {
    n++;
    // The click lands on the middle of the element: that is what gets picked,
    // which can be a child (an icon inside a button).
    const tag = await loc.evaluate((e) => { const r = e.getBoundingClientRect(); return (document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) ?? e).localName; });
    const before = asked.length;
    const t0 = Date.now();
    await loc.click({ modifiers: ['Alt'], timeout: 8000 });
    while (asked.length === before && Date.now() - t0 < 6000) await new Promise((r) => setTimeout(r, 25));
    const row = { sel, tag, verdict: 'OK', why: '' };
    const problems = [];
    const checks = [];
    const req = asked[before];
    // The IDE's answer arrives a moment after its request.
    while (req && !req.done && Date.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 25));
    if (!req) problems.push('the IDE was never asked');
    else {
      row.ms = req.at - t0;
      const file = norm(req.file);
      row.where = `${path.relative(root, file).replaceAll('\\', '/')}:${req.line}`;
      if (!(file === root || file.startsWith(`${root}/`)) || file.split('/').includes('..')) problems.push('file is outside --root');
      else if (!fs.existsSync(file)) problems.push('file does not exist');
      else {
        const lines = fs.readFileSync(file, 'utf8').split('\n');
        if (!(req.line >= 1 && req.line <= lines.length)) problems.push(`line ${req.line} is past the end (${lines.length})`);
        else if (!lines[req.line - 1].toLowerCase().includes(`<${tag}`)) checks.push(`line ${req.line} has no <${tag}`);
        row.fileLines = lines.length;
      }
      if (req.status < 200 || req.status >= 300) problems.push(o.ide ? `the IDE answered ${req.status || 'nothing'}` : 'no answer');

      // Inspect: the same file, whole, with that line marked.
      await panel.locator('#tab-inspect').click();
      const fig = panel.locator('#tpl-code figure.code').first();
      try {
        await fig.waitFor({ timeout: 6000 });
        // The pick may still be on its way to the panel: wait for this one.
        await panel.waitForFunction((l) => document.querySelector('#tpl-code figure.code')?.getAttribute('data-line') === String(l), req.line, { timeout: 4000 }).catch(() => {});
        const seen = await panel.evaluate(() => {
          const f = document.querySelector('#tpl-code figure.code');
          return { file: f?.getAttribute('data-file') ?? '', line: Number(f?.getAttribute('data-line')), rows: f?.querySelectorAll('.ln').length ?? 0, marked: f?.querySelector('.ln.hl .no')?.textContent ?? '' };
        });
        row.shown = seen.rows;
        if (!norm(req.file).endsWith(norm(seen.file))) problems.push(`Inspect shows ${seen.file}, not the file opened`);
        else if (seen.line !== req.line || seen.marked !== String(req.line)) problems.push(`Inspect marks line ${seen.marked || '?'}, the IDE got ${req.line}`);
        if (row.fileLines && seen.rows !== row.fileLines) problems.push(`Inspect shows ${seen.rows} of ${row.fileLines} lines`);
      } catch { checks.push('Inspect has no template block for this element'); }
      if (o.shots) await panel.screenshot({ path: path.join(o.shots, `pick-${n}.png`) });
    }
    if (problems.length) { row.verdict = 'FAIL'; row.why = problems.join('; '); bad++; } else if (checks.length) { row.verdict = 'CHECK'; row.why = checks.join('; '); }
    rows.push(row);
  }
  if (errors.length) { rows.push({ sel: '(page and panel)', verdict: 'FAIL', why: errors.join(' | ') }); bad++; }
} catch (e) {
  console.error(`The check could not run: ${e.message.split('\n')[0]}`);
  if (/spawn|launch/i.test(e.message)) console.error('Chromium would not start. Pass --chromium <path to chrome.exe> or set CHROMIUM_PATH.');
  bad++;
} finally {
  await ctx?.close();
  server.close();
}

const pad = (s, n) => String(s ?? '').padEnd(n);
for (const r of rows) {
  console.log(`${pad(r.verdict, 6)} ${pad(r.sel, 12)} ${pad(r.where ?? '', 58)} ${pad(r.ms != null ? `${r.ms} ms` : '', 8)} ${r.shown && r.fileLines ? `Inspect ${r.shown}/${r.fileLines} lines  ` : ''}${r.why}`);
}
const ok = rows.filter((r) => r.verdict === 'OK').length;
console.log(`\n${ok} OK, ${rows.filter((r) => r.verdict === 'CHECK').length} to look at, ${rows.filter((r) => r.verdict === 'FAIL').length} failed.`);
console.log('CHECK means the file and line exist but the line does not hold the element\'s tag (control flow, or a component host): open it and see.');
process.exit(bad ? 1 : 0);
