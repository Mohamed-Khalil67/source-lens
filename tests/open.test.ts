import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ideUrl, resolveInProject, settingsFor, originOf } from '../src/background/open';
import { askIdeToOpen, ideOpenUrl } from '../src/shared/ide';

const ROOT = 'C:\\work\\shop-app';

test('a relative file resolves inside the project folder', () => {
  assert.deepEqual(resolveInProject('src/app/card.html', ROOT, 'vscode'), { ok: true, path: 'C:/work/shop-app/src/app/card.html' });
});

test('an absolute file inside the project is allowed', () => {
  assert.deepEqual(resolveInProject('C:/work/shop-app/src/a.ts', ROOT, 'vscode'), { ok: true, path: 'C:/work/shop-app/src/a.ts' });
});

test('paths outside the project are refused (INV-2)', () => {
  assert.equal(resolveInProject('C:/Users/x/secret.ts', ROOT, 'vscode').ok, false);
  assert.equal(resolveInProject('C:/work/shop-app-evil/a.ts', ROOT, 'vscode').ok, false, 'shared prefix is not inside');
});

test('.. segments are refused', () => {
  assert.equal(resolveInProject('../../etc/passwd', ROOT, 'vscode').ok, false);
  assert.equal(resolveInProject('src/../../x.ts', ROOT, 'vscode').ok, false);
});

test('without a project folder only WebStorm may take a relative path', () => {
  assert.equal(resolveInProject('src/a.ts', '', 'vscode').ok, false);
  assert.deepEqual(resolveInProject('src/a.ts', '', 'webstorm'), { ok: true, path: 'src/a.ts' });
  assert.equal(resolveInProject('/etc/passwd', '', 'webstorm').ok, false);
});

test('VS Code and Cursor links encode each path segment', () => {
  assert.equal(ideUrl('vscode', 'C:/work/shop app/src/a#1.html', 18, 1), 'vscode://file/C:/work/shop%20app/src/a%231.html:18:1');
  assert.equal(ideUrl('cursor', '/home/me/app/a.ts', 3, 2), 'cursor://file/home/me/app/a.ts:3:2');
});

test('every editor gets its own link', () => {
  for (const e of ['vscode-insiders', 'vscodium', 'windsurf', 'zed'] as const) assert.equal(ideUrl(e, '/a/b.ts', 1, 2), `${e}://file/a/b.ts:1:2`);
  assert.equal(ideUrl('idea', '/a.ts', 1, 1), 'idea://open?file=%2Fa.ts&line=1&column=1');
});

test('a JetBrains IDE on the next port is still found', async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  globalThis.fetch = async (url) => { if (!String(url).includes(':63343/')) throw new TypeError('refused'); return new Response(''); };
  assert.equal(await askIdeToOpen(63342, 'a.ts', 1, 1), 'ok');
});

test('WebStorm link is a query URL', () => {
  assert.equal(ideUrl('webstorm', 'C:/w/a.ts', 5, 1), 'webstorm://open?file=C%3A%2Fw%2Fa.ts&line=5&column=1');
});

test('settings use the folder saved for this site, else the legacy folder', () => {
  assert.equal(settingsFor({ roots: { 'http://localhost:4200': 'C:/a' }, editor: 'cursor', idePort: '70' }, 'http://localhost:4200').root, 'C:/a');
  assert.equal(settingsFor({ roots: { 'http://localhost:4200': 'C:/a' } }, 'http://localhost:5000').root, '');
  assert.equal(settingsFor({ root: 'C:/old' }, 'http://localhost:5000').root, 'C:/old');
});

test('bad settings fall back to defaults', () => {
  assert.deepEqual(settingsFor({ editor: 'emacs', idePort: -4 }, ''), { root: '', editor: 'vscode', idePort: 63342 });
  assert.equal(settingsFor(null, '').editor, 'vscode');
});

test('origin of a tab url', () => {
  assert.equal(originOf('http://localhost:4200/x?y=1'), 'http://localhost:4200');
  assert.equal(originOf('not a url'), '');
  assert.equal(originOf(undefined), '');
});

test('the IDE is asked with the query form, which keeps a leading slash', () => {
  assert.equal(ideOpenUrl(63342, '/home/me/app/a.ts', 3, 1), 'http://127.0.0.1:63342/api/file?file=%2Fhome%2Fme%2Fapp%2Fa.ts&line=3&column=1');
});

test('a 429 from the IDE is reported as busy, not as a missing IDE', async (t) => {
  const real = globalThis.fetch;
  t.after(() => { globalThis.fetch = real; });
  for (const [status, answer] of [[200, 'ok'], [429, 'busy'], [404, 404]] as const) {
    globalThis.fetch = async () => new Response('', { status });
    assert.equal(await askIdeToOpen(63342, 'a.ts', 1, 1), answer);
  }
});
