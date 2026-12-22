// Opens a source location in the user's IDE. Runs in the service worker, so
// Alt+click works with the side panel closed (architecture AD-5). The file path
// came from page data, so every path is checked against the project folder
// here before anything is opened (INV-2).
import type { OpenInIdeRequest, OpenInIdeResult } from '../shared/messages';

export type Editor = 'vscode' | 'cursor' | 'webstorm';
const EDITOR_NAME: Record<Editor, string> = { vscode: 'VS Code', cursor: 'Cursor', webstorm: 'WebStorm' };
const DEFAULT_IDE_PORT = 63342;

export interface Settings { root: string; editor: Editor; idePort: number }

// Settings as the side panel saves them: one project folder per site origin.
// A single legacy folder applies until a site gets its own.
export function settingsFor(raw: unknown, origin: string): Settings {
  const r: Record<string, unknown> = typeof raw === 'object' && raw !== null ? { ...raw } : {};
  const roots: Record<string, unknown> = typeof r.roots === 'object' && r.roots !== null ? { ...r.roots } : {};
  const legacy = typeof r.root === 'string' ? r.root : '';
  const own = roots[origin];
  const root = typeof own === 'string' ? own : Object.keys(roots).length ? '' : legacy;
  const editor: Editor = r.editor === 'cursor' || r.editor === 'webstorm' ? r.editor : 'vscode';
  const port = Number(r.idePort);
  return { root, editor, idePort: Number.isInteger(port) && port > 0 ? port : DEFAULT_IDE_PORT };
}

export type ResolvedPath = { ok: true; path: string } | { ok: false; reason: string };

// The absolute path of `file` under the project folder `root`, with forward
// slashes. Refuses `..` and anything outside the folder. WebStorm alone may take
// a relative path, because it resolves that against the project it has open.
export function resolveInProject(file: string, root: string, editor: Editor): ResolvedPath {
  const f = file.replaceAll('\\', '/').replace(/^\.\//, '');
  if (f.split('/').includes('..')) return { ok: false, reason: `Blocked: ${file} has .. in its path.` };
  const r = root.replaceAll('\\', '/').replace(/\/+$/, '');
  const absolute = /^([a-zA-Z]:\/|\/)/.test(f);
  if (!r) {
    if (editor === 'webstorm' && !absolute) return { ok: true, path: f };
    return { ok: false, reason: 'Set the project folder in Source Lens settings to open files.' };
  }
  const abs = absolute ? f : `${r}/${f}`;
  if (!abs.startsWith(`${r}/`)) return { ok: false, reason: `Blocked: ${file} is outside the project folder.` };
  return { ok: true, path: abs };
}

// Deep link for VS Code / Cursor (`vscode://file/...`) or WebStorm's webstorm://.
export function ideUrl(editor: Editor, path: string, line: number, col: number): string {
  if (editor === 'webstorm') return `webstorm://open?file=${encodeURIComponent(path)}&line=${line}&column=${col}`;
  // Encode each path segment so `#`, `?` and `%` in a name can't change the link.
  const encoded = path.split('/').map((seg) => (/^[a-zA-Z]:$/.test(seg) ? seg : encodeURIComponent(seg))).join('/');
  const slashed = encoded.startsWith('/') ? encoded : `/${encoded}`;
  return `${editor === 'cursor' ? 'cursor' : 'vscode'}://file${slashed}:${line}:${col}`;
}

// WebStorm's built-in server answers directly, which tells us whether it worked.
// It needs "Allow unsigned requests" in the IDE's debugger settings.
async function webstormHttp(port: number, path: string, line: number, col: number): Promise<boolean> {
  const root = `http://127.0.0.1:${port}/api/file`;
  const urls = [
    `${root}${path.startsWith('/') ? '' : '/'}${path}:${line}:${col}`,
    `${root}?file=${encodeURIComponent(path)}&line=${line}&column=${col}`,
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url, { method: 'GET', cache: 'no-store' });
      if (res.ok) return true;
    } catch { /* IDE not running: try the next form, then the URL scheme */ }
  }
  return false;
}

export function originOf(url: string | undefined): string {
  try { return url ? new URL(url).origin : ''; } catch { return ''; }
}

export async function openInIde(tab: chrome.tabs.Tab, req: OpenInIdeRequest): Promise<OpenInIdeResult> {
  if (tab.id == null) return { ok: false, reason: 'No tab to open the file from.' };
  const { settings } = await chrome.storage.local.get('settings');
  const s = settingsFor(settings, originOf(tab.url));
  const resolved = resolveInProject(req.file, s.root, s.editor);
  if (!resolved.ok) return { ok: false, reason: resolved.reason };
  const name = EDITOR_NAME[s.editor];
  if (s.editor === 'webstorm' && await webstormHttp(s.idePort, resolved.path, req.line, req.col)) {
    return { ok: true, editor: name, confirmed: true };
  }
  const url = ideUrl(s.editor, resolved.path, req.line, req.col);
  // An external-protocol URL is handed to the OS; the page itself stays put.
  try {
    await chrome.tabs.update(tab.id, { url });
  } catch {
    return { ok: false, reason: `Chrome couldn't open ${name}. Is it installed, and is its URL handler registered?` };
  }
  // Handing a URL to the OS gives no answer back.
  return { ok: true, editor: name, confirmed: false };
}
