// src/shared/messages.ts
var isRecord = (v) => typeof v === "object" && v !== null;

// src/shared/ide.ts
function ideOpenUrl(port, path, line, col) {
  return `http://127.0.0.1:${port}/api/file?file=${encodeURIComponent(path)}&line=${line}&column=${col}`;
}
var DEFAULT_IDE_PORT = 63342;
var PORTS = [63342, 63343, 63344, 63345, 63346];
var EDITORS = {
  vscode: { name: "VS Code", scheme: "vscode", jetbrains: false },
  "vscode-insiders": { name: "VS Code Insiders", scheme: "vscode-insiders", jetbrains: false },
  vscodium: { name: "VSCodium", scheme: "vscodium", jetbrains: false },
  cursor: { name: "Cursor", scheme: "cursor", jetbrains: false },
  windsurf: { name: "Windsurf", scheme: "windsurf", jetbrains: false },
  zed: { name: "Zed", scheme: "zed", jetbrains: false },
  webstorm: { name: "WebStorm", scheme: "webstorm", jetbrains: true },
  idea: { name: "IntelliJ IDEA", scheme: "idea", jetbrains: true },
  phpstorm: { name: "PhpStorm", scheme: "phpstorm", jetbrains: true }
};
var isEditor = (v) => typeof v === "string" && Object.hasOwn(EDITORS, v);
var IDE_BUSY = "The IDE is refusing requests: too many in the last minute. Wait a minute and try again.";
async function askPort(port, path, line, col) {
  try {
    const res = await fetch(ideOpenUrl(port, path, line, col), { method: "GET", cache: "no-store" });
    if (res.status === 429) return "busy";
    return res.ok ? "ok" : res.status;
  } catch {
    return "none";
  }
}
async function askIdeToOpen(port, path, line, col) {
  for (const p of /* @__PURE__ */ new Set([port, ...PORTS])) {
    const answer = await askPort(p, path, line, col);
    if (answer !== "none") return answer;
  }
  return "none";
}

// src/background/open.ts
function settingsFor(raw, origin) {
  const r = typeof raw === "object" && raw !== null ? { ...raw } : {};
  const roots = typeof r.roots === "object" && r.roots !== null ? { ...r.roots } : {};
  const legacy = typeof r.root === "string" ? r.root : "";
  const own = roots[origin];
  const root = typeof own === "string" ? own : Object.keys(roots).length ? "" : legacy;
  const editor = isEditor(r.editor) ? r.editor : "vscode";
  const port = Number(r.idePort);
  return { root, editor, idePort: Number.isInteger(port) && port > 0 ? port : DEFAULT_IDE_PORT };
}
function resolveInProject(file, root, editor) {
  const f = file.replaceAll("\\", "/").replace(/^\.\//, "");
  if (f.split("/").includes("..")) return { ok: false, reason: `Blocked: ${file} has .. in its path.` };
  const r = root.replaceAll("\\", "/").replace(/\/+$/, "");
  const absolute = /^([a-zA-Z]:\/|\/)/.test(f);
  if (!r) {
    if (EDITORS[editor].jetbrains && !absolute) return { ok: true, path: f };
    return { ok: false, reason: "Set the project folder in Source Lens settings to open files." };
  }
  const abs = absolute ? f : `${r}/${f}`;
  if (!abs.startsWith(`${r}/`)) return { ok: false, reason: `Blocked: ${file} is outside the project folder.` };
  return { ok: true, path: abs };
}
function ideUrl(editor, path, line, col) {
  const { scheme, jetbrains } = EDITORS[editor];
  if (jetbrains) return `${scheme}://open?file=${encodeURIComponent(path)}&line=${line}&column=${col}`;
  const encoded = path.split("/").map((seg) => /^[a-zA-Z]:$/.test(seg) ? seg : encodeURIComponent(seg)).join("/");
  const slashed = encoded.startsWith("/") ? encoded : `/${encoded}`;
  return `${scheme}://file${slashed}:${line}:${col}`;
}
function originOf(url) {
  try {
    return url ? new URL(url).origin : "";
  } catch {
    return "";
  }
}
async function openInIde(tab, req) {
  if (tab.id == null) return { ok: false, reason: "No tab to open the file from." };
  const { settings } = await chrome.storage.local.get("settings");
  const s = settingsFor(settings, originOf(tab.url));
  const resolved = resolveInProject(req.file, s.root, s.editor);
  if (!resolved.ok) return { ok: false, reason: resolved.reason };
  const { name, jetbrains } = EDITORS[s.editor];
  if (jetbrains) {
    const answer = await askIdeToOpen(s.idePort, resolved.path, req.line, req.col);
    if (answer === "ok") return { ok: true, editor: name, confirmed: true };
    if (answer === "busy") return { ok: false, reason: IDE_BUSY };
  }
  const url = ideUrl(s.editor, resolved.path, req.line, req.col);
  try {
    await chrome.tabs.update(tab.id, { url });
  } catch {
    return { ok: false, reason: `Chrome couldn't open ${name}. Is it installed, and is its URL handler registered?` };
  }
  return { ok: true, editor: name, confirmed: false };
}

// src/background/index.ts
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch((err) => console.error("Source Lens: setPanelBehavior failed", err));
chrome.sidePanel.setOptions({ enabled: false }).catch((err) => console.error("Source Lens: could not turn the default panel off", err));
chrome.action.onClicked.addListener((tab) => {
  if (tab.id == null) return;
  void chrome.sidePanel.setOptions({ tabId: tab.id, path: `panel/index.html?tab=${tab.id}`, enabled: true });
  void chrome.sidePanel.open({ tabId: tab.id }).catch((err) => console.error("Source Lens: could not open the panel", err));
});
chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "toggle-picker") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "picker:toggle" });
  } catch {
  }
});
function parseOpenRequest(m) {
  const { file, line, col, tabId } = m;
  if (typeof file !== "string" || !file) return null;
  if (!Number.isInteger(line) || line < 1) return null;
  if (!Number.isInteger(col) || col < 1) return null;
  if (tabId !== void 0 && !Number.isInteger(tabId)) return null;
  return { type: "open-in-ide", file, line, col, tabId };
}
async function tabFor(sender, req) {
  const fromPanel = sender.url?.startsWith(chrome.runtime.getURL("")) ?? false;
  if (!fromPanel || req.tabId == null) return sender.tab ?? null;
  return chrome.tabs.get(req.tabId).catch(() => null);
}
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !isRecord(message)) return false;
  if (message.type === "open-in-ide") {
    const req = parseOpenRequest(message);
    if (!req) {
      const bad = { ok: false, reason: "Bad open request." };
      sendResponse(bad);
      return false;
    }
    void tabFor(sender, req).then((tab) => tab ? openInIde(tab, req) : { ok: false, reason: "No tab to open the file from." }).then(sendResponse);
    return true;
  }
  const tabId = sender.tab?.id;
  if (message.type !== "badge" || tabId == null) return false;
  const count = Number(message.errors) || 0;
  void chrome.action.setBadgeText({ tabId, text: count ? String(Math.min(count, 99)) : "" });
  void chrome.action.setBadgeBackgroundColor({ tabId, color: "#d93025" });
  return false;
});
//# sourceMappingURL=background.js.map
