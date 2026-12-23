// Source Lens side panel shell: tabs, settings, connection to the inspected
// tab, live events and the health strip. Feature logic lives in features/.
import { EDITORS, IDE_BUSY, isEditor } from '../shared/ide';
import { PANEL_PORT, type RuntimeEvent } from '../shared/messages';
import { clearSourceCache } from '../shared/sourcemap';
import { FOLLOW, groupTabs, tabLabel, type TabInfo } from '../shared/tablist';
import { emit, on, type TabName } from './core/bus';
import { $, closest, esc, input } from './core/dom';
import { openViaIde } from './core/editor';
import { send } from './core/rpc';
import { S } from './core/state';
import * as consoleTab from './features/console/console';
import * as errors from './features/console/errors';
import * as inspect from './features/inspect/inspect';
import * as network from './features/network/network';

// So you can tell which copy Chrome loaded.
$('#version').textContent = `v${chrome.runtime.getManifest().version}`;

// ───────────── framework badge ─────────────
// How the page was rendered decides what the Network tab can see at all.
const RENDER_BADGE: Record<string, { label: string; title: string }> = {
  csr: { label: 'CSR', title: 'Rendered in the browser: every API call happens here and is captured.' },
  ssr: { label: 'SSR', title: 'Server-side rendered: the first API calls happen on the server. Source Lens lists what the server put in the transfer cache.' },
  ssg: { label: 'SSG', title: 'Prerendered at build time: the data was fetched before the browser was involved.' },
  server: { label: 'server-rendered', title: 'The HTML was rendered on the server.' },
};

function renderFramework(): void {
  const fw = S.framework;
  const el = $('#fw');
  if (!fw?.name) { el.innerHTML = '<span class="badge">No Angular app detected</span>'; return; }
  const parts = [`<span class="badge lens">${esc(fw.name)} ${esc(fw.version ?? '')}</span>`];
  parts.push(fw.dev ? '<span class="badge">dev</span>' : '<span class="badge warn" title="Production build: component details are not available">prod build</span>');
  if (fw.zoneless) parts.push('<span class="badge">zoneless</span>');
  const r = RENDER_BADGE[fw.render ?? 'csr'];
  if (r) parts.push(`<span class="badge" title="${esc(r.title)}">${esc(r.label)}${fw.hydrated ? ' · hydrated' : ''}</span>`);
  el.innerHTML = parts.join('');
  renderCounts();
  emit('framework');
}

// ───────────── health strip + tab counts ─────────────
function renderCounts(): void {
  const errN = errors.errorCount();
  const failN = network.failedCount();
  const layoutN = inspect.layoutWarnings();
  $('#net-count').textContent = String(network.apiCount() || '');
  $('#net-fail').textContent = String(failN || '');
  $('#net-fail').title = failN ? `${failN} failed call${failN > 1 ? 's' : ''}` : '';
  $('#con-warn').textContent = String(errors.warningCount() || '');
  $('#con-count').textContent = String(errN || '');
  $('#con-count').title = errN ? `${errN} error${errN > 1 ? 's' : ''}` : '';
  const strip: string[] = [];
  if (errN) strip.push(`<button type="button" class="health bad" data-go="errors">${errN} error${errN > 1 ? 's' : ''}</button>`);
  if (failN) strip.push(`<button type="button" class="health bad" data-go="failed">${failN} failed API call${failN > 1 ? 's' : ''}</button>`);
  if (layoutN) strip.push(`<button type="button" class="health warn" data-go="layout">${layoutN} layout issue${layoutN > 1 ? 's' : ''}</button>`);
  const rivals = S.framework?.rivals ?? [];
  if (rivals.length) strip.push(`<p class="health warn note" role="note" data-rival>${esc(rivals.join(', '))} is also on this page. Both take Alt+click, so one hides the click from the other. Turn one off in chrome://extensions.</p>`);
  $('#health').innerHTML = strip.join('');
  $('#health').hidden = !strip.length;
}
on('counts', renderCounts);
on('errors-mapped', () => { if (S.selection) inspect.render(); });

function showErrors(): void { selectTab('console'); consoleTab.showErrors(); }
function openError(key: string): void { selectTab('console'); consoleTab.openError(key); }
on('goto-errors', showErrors);

$('#health').addEventListener('click', (e) => {
  switch (closest(e, '[data-go]')?.dataset.go) {
    case 'errors': showErrors(); break;
    case 'failed': selectTab('network'); network.showProblems(); break;
    case 'layout': selectTab('inspect'); inspect.showLayout(); break;
  }
});

// ───────────── tabs (left to right, as shown) ─────────────
const TABS: TabName[] = ['console', 'network', 'inspect'];
const FIRST_TAB: TabName = 'console';
function selectTab(name: TabName): void {
  for (const t of TABS) {
    const tab = $(`#tab-${t}`), panel = $(`#panel-${t}`);
    const onTab = t === name;
    tab.setAttribute('aria-selected', String(onTab));
    tab.toggleAttribute('focusgroupstart', onTab);
    tab.tabIndex = onTab ? 0 : -1;
    panel.hidden = !onTab;
  }
  if (name === 'inspect') inspect.shown();
}
for (const t of TABS) $(`#tab-${t}`).addEventListener('click', () => selectTab(t));
on('goto-tab', selectTab);
if (!('focusgroup' in HTMLElement.prototype)) {
  for (const t of TABS) $(`#tab-${t}`).tabIndex = t === FIRST_TAB ? 0 : -1;
  $('.tablist').addEventListener('keydown', (e) => {
    const i = TABS.findIndex((t) => $(`#tab-${t}`) === document.activeElement);
    if (i < 0) return;
    const keys: Record<string, number> = { ArrowRight: (i + 1) % TABS.length, ArrowLeft: (i - 1 + TABS.length) % TABS.length, Home: 0, End: TABS.length - 1 };
    const next = TABS[keys[e.key] ?? -1];
    if (!next) return;
    e.preventDefault();
    selectTab(next);
    $(`#tab-${next}`).focus();
  });
}

// ───────────── pick ─────────────
async function startPick(): Promise<void> {
  const ok = await send({ type: S.picking ? 'picker:stop' : 'picker:start' });
  if (ok === undefined) { void showOffline(); return; }
  setPicking(!S.picking);
}
function setPicking(onState: boolean): void {
  S.picking = onState;
  const b = $('#pick');
  b.setAttribute('aria-pressed', String(onState));
  $('span', b).textContent = onState ? 'Picking… (Esc)' : 'Pick';
}
$('#pick').addEventListener('click', () => { void startPick(); });

// ───────────── settings ─────────────
// The project folder belongs to a site (localhost:4200 and localhost:5000 are different projects).
// Settings saved before this existed had one folder: it applies until a site gets its own.
let legacyRoot = '';
function siteKey(): string { try { return new URL(S.tabUrl).origin; } catch { return ''; } }
function applySiteRoot(): void {
  const k = siteKey();
  S.settings.root = S.settings.roots[k] ?? (Object.keys(S.settings.roots).length ? '' : legacyRoot);
  input('#root').value = S.settings.root;
}
for (const [value, { name }] of Object.entries(EDITORS)) $('#editor').append(new Option(name, value));
const chosen = (): string => $<HTMLSelectElement>('#editor').value;
// Only a JetBrains IDE can be asked whether it heard us.
const showIdeFields = (): void => { const v = chosen(); $('#ide-fields').hidden = !(isEditor(v) && EDITORS[v].jetbrains); $('#ide-status').textContent = ''; };
$('#editor').addEventListener('change', showIdeFields);
async function loadSettings(): Promise<void> {
  const { settings } = await chrome.storage.local.get('settings');
  if (typeof settings === 'object' && settings !== null) {
    const root: unknown = Reflect.get(settings, 'root');
    const editor: unknown = Reflect.get(settings, 'editor');
    const idePort: unknown = Reflect.get(settings, 'idePort');
    const roots: unknown = Reflect.get(settings, 'roots');
    if (typeof roots === 'object' && roots !== null) {
      for (const [k, v] of Object.entries(roots)) if (typeof v === 'string') S.settings.roots[k] = v;
    }
    if (typeof root === 'string') S.settings.root = root;
    if (isEditor(editor)) S.settings.editor = editor;
    if (typeof idePort === 'number' && idePort > 0) S.settings.idePort = idePort;
  }
  legacyRoot = S.settings.root;
  $<HTMLSelectElement>('#editor').value = S.settings.editor;
  showIdeFields();
}
function readSettingsForm(): void {
  S.settings.root = input('#root').value.trim();
  const k = siteKey();
  if (k) S.settings.roots[k] = S.settings.root;
  const editor = $<HTMLSelectElement>('#editor').value;
  if (isEditor(editor)) S.settings.editor = editor;
}
$('#settings-form').addEventListener('submit', (e) => {
  e.preventDefault();
  void (async () => {
    readSettingsForm();
    await chrome.storage.local.set({ settings: S.settings });
    emit('settings-changed');
    $('#saved').textContent = 'Saved';
    setTimeout(() => { $('#saved').textContent = ''; }, 1600);
  })();
});

// Another open panel saved: take its settings, so saving here doesn't undo them.
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings) void loadSettings().then(applySiteRoot);
});

// Does the editor link actually reach the IDE? Says so instead of failing silently.
$('#ide-test').addEventListener('click', () => {
  void (async () => {
    readSettingsForm();
    const status = $('#ide-status');
    delete status.dataset.tone;
    const { name } = EDITORS[S.settings.editor];
    status.textContent = 'Checking…';
    // These IDEs take a path relative to their open project, so a missing folder is fine here.
    const dir = S.settings.root.replaceAll('\\', '/').replace(/\/$/, '');
    const answer = await openViaIde(dir ? `${dir}/package.json` : 'package.json', 1, 1);
    if (answer !== 'ok') status.dataset.tone = 'bad';
    status.textContent = answer === 'busy' ? IDE_BUSY : answer === 'ok'
      ? `${name} answered. Check that package.json opened.`
      : answer === 404 ? 'Error 404: install the IDE Remote Control plugin, restart, and check the project folder.'
        : typeof answer === 'number' ? `Error ${answer}: turn on "Allow unsigned requests" in ${name}.`
          : `${name} didn't answer on ports 63342–63346. Is it running?`;
  })();
});

// ───────────── offline / enable on other sites ─────────────
function siteOrigin(url: string): string | null {
  try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? `${u.protocol}//${u.hostname}/*` : null; } catch { return null; }
}

async function showOffline(): Promise<void> {
  const box = $('#offline');
  const origin = siteOrigin(S.tabUrl);
  const granted = origin ? await chrome.permissions.contains({ origins: [origin] }) : false;
  if (!origin) {
    box.innerHTML = '<h2>Open your app to start</h2><p>Source Lens works on your Angular app, for example <code>http://localhost:4200</code>.</p>';
  } else if (granted) {
    box.innerHTML = '<h2>Reload the page to connect</h2><p>Source Lens starts with the page, so it can record API calls and errors from the first moment.</p><button type="button" class="btn primary" data-act="reload">Reload page</button>';
  } else {
    box.innerHTML = `<h2>Source Lens is off for this site</h2><p>It runs on localhost by default. Turn it on for <code>${esc(new URL(S.tabUrl).hostname)}</code> to inspect it too.</p><button type="button" class="btn primary" data-act="enable">Turn on for this site</button>`;
  }
  box.hidden = false;
}
$('#offline').addEventListener('click', (e) => {
  const act = closest(e, '[data-act]')?.dataset.act;
  if (act === 'reload' && S.tabId != null) void chrome.tabs.reload(S.tabId);
  if (act === 'enable') enableSite();
});
function enableSite(): void {
  const origin = siteOrigin(S.tabUrl);
  if (!origin) return;
  // permissions.request must run inside the click, before any await.
  chrome.permissions.request({ origins: [origin] }, (ok) => {
    if (!ok) return;
    const id = origin.replace(/[^a-z0-9]/gi, '_');
    void (async () => {
      try {
        await chrome.scripting.registerContentScripts([
          { id: `main_${id}`, matches: [origin], js: ['content/hook.main.js'], runAt: 'document_start', world: 'MAIN' },
          { id: `iso_${id}`, matches: [origin], js: ['content/isolated.js'], runAt: 'document_start' },
        ]);
      } catch { /* already registered */ }
      if (S.tabId != null) await chrome.tabs.reload(S.tabId);
    })();
  });
}

// ───────────── connecting to a tab ─────────────
function resetView(): void {
  S.selection = null; S.framework = null; S.scripts = [];
  inspect.reset(); // ask the new page for its root element again
  network.clear();
  errors.clear();
  setPicking(false);
  clearSourceCache();
}

// While this port is open, Alt+click on the page selects an element.
let port: chrome.runtime.Port | null = null;
function openPort(tabId: number): void {
  port?.disconnect();
  port = chrome.tabs.connect(tabId, { name: PANEL_PORT });
  port.onDisconnect.addListener(() => { port = null; });
}

// `index.html?tabId=123` opens the panel on one tab, as the own-window button does.
const OWN_WINDOW = Number(new URLSearchParams(location.search).get('tabId')) || null;
// `index.html?tab=123` is the side panel Chrome opened for one tab (see background/index.ts): it
// belongs to that tab only, and is hidden on every other.
const DOCKED_TAB = Number(new URLSearchParams(location.search).get('tab')) || null;
// Connected to one tab, and stays on it until another is chosen from the list.
const FIXED = OWN_WINDOW !== null || DOCKED_TAB !== null;
// null: follow the active tab of this window. A number: stay on that tab, whichever window it is in.
let pinned: number | null = OWN_WINDOW ?? DOCKED_TAB;

// One panel, two forms: docked in the browser, or in a window of its own like a detached F12.
// The same button, in the same place, moves it from one to the other and leaves only one of them.
const MOVE_ICON = {
  out: '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M8 4H4v12h12v-4M12 3h5v5M17 3l-7 7"/>',
  in: '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M8 4H4v12h12v-4M17 3l-7 7M10 5v5h5"/>',
};
const moveBtn = $('#own-window');
const moveLabel = OWN_WINDOW !== null ? 'Dock back into the browser' : 'Open in its own window';
moveBtn.setAttribute('aria-label', moveLabel);
moveBtn.title = moveLabel;
$('svg', moveBtn).innerHTML = OWN_WINDOW !== null ? MOVE_ICON.in : MOVE_ICON.out;
moveBtn.addEventListener('click', () => {
  const tabId = S.tabId;
  if (tabId == null) return;
  if (OWN_WINDOW === null) {
    // Out: the window opens in front, then the docked panel goes. Closing the docked panel gives the
    // focus back to the browser window, which would put the new window behind it, so it is asked for again.
    const width = Math.min(1200, screen.availWidth - 80);
    const height = Math.min(800, screen.availHeight - 80);
    void chrome.windows.create({ url: `panel/index.html?tabId=${tabId}`, type: 'popup', width, height, left: Math.round((screen.availWidth - width) / 2), top: Math.round((screen.availHeight - height) / 2), focused: true })
      .then(async (win) => {
        await chrome.sidePanel.close(DOCKED_TAB !== null ? { tabId } : { windowId: S.windowId ?? chrome.windows.WINDOW_ID_CURRENT }).catch(() => undefined); // nothing docked to close
        if (win?.id != null) await chrome.windows.update(win.id, { focused: true, drawAttention: true });
      })
      .catch(() => undefined);
    return;
  }
  // Back in: all in the click, since open() needs a user gesture. The window closes once the panel is there.
  void chrome.sidePanel.setOptions({ tabId, path: `panel/index.html?tab=${tabId}`, enabled: true });
  void chrome.tabs.update(tabId, { active: true });
  chrome.sidePanel.open({ tabId }).then(async () => {
    const tab = await chrome.tabs.get(tabId);
    await chrome.windows.update(tab.windowId, { focused: true });
    window.close();
  }, () => undefined); // the tab is gone: keep this window
});

// ───────────── the tab list ─────────────
// Which tab this panel is connected to, and a way to move it to another one.
const picker = $<HTMLSelectElement>('#tab-pick');
const isPage = (t: chrome.tabs.Tab): t is chrome.tabs.Tab & { id: number } => t.id != null && /^https?:/.test(t.url ?? '');
let renderTimer = 0;
function scheduleTabList(): void {
  clearTimeout(renderTimer);
  renderTimer = window.setTimeout(() => { void renderTabList(); }, 120);
}
async function renderTabList(): Promise<void> {
  // Only pages Source Lens may run on (localhost by default, others once turned on), and the one it is on.
  const pages = (await chrome.tabs.query({})).filter(isPage);
  const allowed = new Map<string | null, boolean>();
  for (const o of new Set(pages.map((t) => siteOrigin(t.url ?? '')))) allowed.set(o, o === null ? false : await chrome.permissions.contains({ origins: [o] }));
  const tabs: TabInfo[] = (await chrome.tabs.query({})).filter((t) => t.id === S.tabId || (isPage(t) && allowed.get(siteOrigin(t.url ?? '')) === true))
    .map((t) => ({ id: t.id ?? -1, windowId: t.windowId, title: t.title ?? '', url: t.url ?? '' }));
  const mine = tabs.find((t) => t.id === S.tabId);
  const options: string[] = [];
  // A docked panel can follow the front tab; one in a window of its own has no front tab of its own to follow.
  if (!FIXED) options.push(`<option value="${FOLLOW}">${esc(mine ? `Follow the active tab (${tabLabel(mine)})` : 'Follow the active tab')}</option>`);
  else if (pinned === null) options.push('<option value="" disabled>Choose a tab…</option>');
  for (const g of groupTabs(tabs, S.windowId)) {
    options.push(`<optgroup label="${esc(g.name)}">${g.tabs.map((t) => `<option value="${t.id}">${esc(t.label)}</option>`).join('')}</optgroup>`);
  }
  picker.innerHTML = options.join('');
  picker.value = pinned === null ? (!FIXED ? FOLLOW : '') : String(pinned);
  picker.title = picker.selectedOptions[0]?.textContent ?? '';
}
picker.addEventListener('change', () => {
  pinned = picker.value === FOLLOW ? null : Number(picker.value);
  void connect();
});
chrome.tabs.onCreated.addListener(scheduleTabList);
chrome.tabs.onMoved.addListener(scheduleTabList);
chrome.tabs.onAttached.addListener(scheduleTabList);
chrome.windows.onRemoved.addListener(scheduleTabList);
chrome.tabs.onRemoved.addListener((tabId) => {
  if (tabId === pinned) {
    pinned = null;
    // Docked: back to following the front tab. In a window of its own there is none: wait for a choice.
    if (!FIXED) void connect();
    else { S.tabId = null; S.tabUrl = ''; resetView(); renderFramework(); inspect.render(); void showOffline(); }
  }
  scheduleTabList();
});

// A panel in a window of its own outlives its tab: when the app's tab comes back (the dev server
// was restarted, the page reopened), it connects to it again by itself.
let lastSite: string | null = null;
const originOf = (url: string): string | null => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? u.origin : null; } catch { return null; } };
function rejoin(tab: chrome.tabs.Tab): void {
  if (OWN_WINDOW === null || pinned !== null || lastSite === null || !isPage(tab) || originOf(tab.url ?? '') !== lastSite) return;
  pinned = tab.id;
  void connect();
}

async function connect(): Promise<void> {
  resetView();
  const tab = pinned !== null
    ? await chrome.tabs.get(pinned).catch(() => null)
    : (await chrome.tabs.query({ active: true, windowId: S.windowId ?? chrome.windows.WINDOW_ID_CURRENT }))[0];
  if (tab?.id == null) { S.tabId = null; void renderTabList(); return; }
  S.tabId = tab.id;
  S.tabUrl = tab.url ?? '';
  lastSite = originOf(S.tabUrl) ?? lastSite;
  applySiteRoot();
  void renderTabList();
  const snap = await send({ type: 'snapshot' });
  if (!snap) { renderFramework(); inspect.render(); void showOffline(); return; }
  $('#offline').hidden = true;
  openPort(tab.id);
  S.framework = snap.framework;
  S.selection = snap.selection;
  setPicking(snap.picking);
  for (const n of snap.net) { S.net.set(n.id, n); network.upsert(n); }
  consoleTab.load(snap.errors, snap.logs);
  for (const e of snap.errors) void errors.add(e);
  renderFramework();
  inspect.render();
}

chrome.runtime.onMessage.addListener((msg: unknown, sender) => {
  // Only our own content script, in the tab this panel watches.
  if (sender.id !== chrome.runtime.id || sender.tab?.id !== S.tabId) return;
  if (typeof msg !== 'object' || msg === null || Reflect.get(msg, 'type') !== 'evt') return;
  const ev = msg as RuntimeEvent; // sent by our content script (see content/isolated.ts)
  switch (ev.evt) {
    case 'framework': S.framework = ev.payload; renderFramework(); if (!S.selection) inspect.render(); break;
    case 'net:start': S.net.set(ev.payload.id, ev.payload); network.upsert(ev.payload); break;
    case 'net:end': { const n = S.net.get(ev.payload.id); if (n) { Object.assign(n, ev.payload); network.upsert(n); } break; }
    case 'err:add': void errors.add(ev.payload); break;
    case 'err:update': errors.update(ev.payload); break;
    case 'log': S.logs.push(ev.payload); if (S.logs.length > 500) S.logs.shift(); consoleTab.addLog(ev.payload); break;
    case 'selection': S.selection = ev.payload; setPicking(false); selectTab('inspect'); inspect.render(); break;
    case 'picker': setPicking(ev.payload.active); break;
  }
});

chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  if (pinned === null && windowId === S.windowId && tabId !== S.tabId) void connect();
});
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.title || info.url) scheduleTabList();
  if (info.status === 'complete' && OWN_WINDOW !== null && pinned === null) void chrome.tabs.get(tabId).then(rejoin, () => undefined);
  if (tabId !== S.tabId) return;
  if (info.url) S.tabUrl = info.url;
  if (info.status === 'complete') void connect();
});

// ───────────── start ─────────────
network.init();
network.onOpenError(openError);
consoleTab.init({ request: (id) => { selectTab('network'); void network.openDetail(id); } });
inspect.init(() => { void startPick(); });
void (async () => {
  const win = await chrome.windows.getCurrent();
  S.windowId = win.id ?? null;
  await loadSettings();
  // Left by the removed Requests tab; the drafts could hold tokens.
  await chrome.storage.local.remove(['req:draft', 'req:vars', 'req:history']);
  await connect();
})();
