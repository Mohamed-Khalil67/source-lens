// src/shared/ide.ts
function ideOpenUrl(port2, path, line, col) {
  return `http://127.0.0.1:${port2}/api/file?file=${encodeURIComponent(path)}&line=${line}&column=${col}`;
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
async function askPort(port2, path, line, col) {
  try {
    const res = await fetch(ideOpenUrl(port2, path, line, col), { method: "GET", cache: "no-store" });
    if (res.status === 429) return "busy";
    return res.ok ? "ok" : res.status;
  } catch {
    return "none";
  }
}
async function askIdeToOpen(port2, path, line, col) {
  for (const p of /* @__PURE__ */ new Set([port2, ...PORTS])) {
    const answer = await askPort(p, path, line, col);
    if (answer !== "none") return answer;
  }
  return "none";
}

// src/shared/messages.ts
var PANEL_PORT = "source-lens-panel";

// src/shared/sourcemap.ts
var B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
var B64_INDEX = new Map([...B64].map((c, i) => [c, i]));
var isRawMap = (v) => typeof v === "object" && v !== null && typeof Reflect.get(v, "mappings") === "string" && Array.isArray(Reflect.get(v, "sources"));
function decodeVlq(str) {
  const out = [];
  let shift = 0, value = 0;
  for (const ch of str) {
    const digit = B64_INDEX.get(ch);
    if (digit === void 0) continue;
    value += (digit & 31) << shift;
    if (digit & 32) {
      shift += 5;
      continue;
    }
    const neg = value & 1;
    value >>>= 1;
    out.push(neg ? -value : value);
    value = 0;
    shift = 0;
  }
  return out;
}
function parseMappings(mappings) {
  const lines = [];
  let src = 0, srcLine = 0, srcCol = 0, name = 0;
  for (const line of mappings.split(";")) {
    const segs = [];
    let genCol = 0;
    for (const seg of line ? line.split(",") : []) {
      const [d0, d1, d2, d3, d4] = decodeVlq(seg);
      if (d0 === void 0) continue;
      genCol += d0;
      if (d1 !== void 0 && d2 !== void 0 && d3 !== void 0) {
        src += d1;
        srcLine += d2;
        srcCol += d3;
        if (d4 !== void 0) name += d4;
        segs.push([genCol, src, srcLine, srcCol, d4 !== void 0 ? name : -1]);
      }
    }
    lines.push(segs);
  }
  return lines;
}
var cache = /* @__PURE__ */ new Map();
async function fetchJson(url) {
  const res = await fetch(url);
  if (!res.ok) return null;
  return res.json();
}
function loadMap(scriptUrl) {
  const hit = cache.get(scriptUrl);
  if (hit) return hit;
  const p = (async () => {
    try {
      const js = await (await fetch(scriptUrl, { cache: "force-cache" })).text();
      const at = js.lastIndexOf("sourceMappingURL=");
      const ref = at >= 0 ? /sourceMappingURL=([^\s'"]+)/.exec(js.slice(at))?.[1] : void 0;
      let raw;
      if (!ref) raw = await fetchJson(`${scriptUrl}.map`);
      else if (ref.startsWith("data:")) {
        const b64 = ref.slice(ref.indexOf(",") + 1);
        raw = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))));
      } else raw = await fetchJson(new URL(ref, scriptUrl));
      return isRawMap(raw) ? { raw, lines: null } : null;
    } catch {
      return null;
    }
  })();
  cache.set(scriptUrl, p);
  return p;
}
function cleanSource(source, sourceRoot) {
  let s = (sourceRoot ? sourceRoot.replace(/\/?$/, "/") : "") + source;
  s = s.replace(/^webpack:\/\/\/?/, "").replace(/^[a-z-]+:\/\/\/?/, "").replace(/^\.\//, "");
  return s.replace(/^(\.\.\/)+/, "");
}
var isLibrary = (file) => /node_modules|\/@angular\/|\/rxjs\/|zone\.js|\/vite\/deps\/|\/@fs\/|\/@vite\/|polyfills|webpack\/|\(webpack\)|vite\/dist/.test(file);
var sourceIndex = /* @__PURE__ */ new Map();
async function findSource(file, scriptUrls) {
  const want = file.replace(/^\.?\//, "");
  if (!want) return null;
  const known = sourceIndex.get(want);
  if (known != null) return known;
  for (const url of scriptUrls) {
    if (isLibrary(url)) continue;
    const raw = (await loadMap(url))?.raw;
    if (!raw?.sourcesContent) continue;
    const contents = raw.sourcesContent;
    raw.sources.forEach((s, i) => {
      const text2 = contents[i];
      if (s == null || text2 == null) return;
      const clean = cleanSource(s, raw.sourceRoot);
      if (!sourceIndex.has(clean)) sourceIndex.set(clean, text2);
    });
    const found = sourceIndex.get(want);
    if (found != null) return found;
  }
  for (const [k, v] of sourceIndex) if (k.endsWith(want) || want.endsWith(k)) return v;
  return null;
}
async function allSources(scriptUrls) {
  for (const url of scriptUrls) {
    if (isLibrary(url)) continue;
    const raw = (await loadMap(url))?.raw;
    raw?.sources.forEach((s, i) => {
      const text2 = raw.sourcesContent?.[i];
      if (s == null || text2 == null) return;
      const clean = cleanSource(s, raw.sourceRoot);
      if (!sourceIndex.has(clean)) sourceIndex.set(clean, text2);
    });
  }
  return [...sourceIndex].filter(([file]) => !isLibrary(file));
}
function clearSourceCache() {
  cache.clear();
  sourceIndex.clear();
}
async function resolve(url, line, col) {
  const map = await loadMap(url);
  if (!map) return null;
  map.lines ??= parseMappings(map.raw.mappings);
  const segs = map.lines[line - 1];
  if (!segs?.length) return null;
  let best;
  for (const s of segs) {
    if (s[0] <= col - 1) best = s;
    else break;
  }
  best ??= segs[0];
  if (!best) return null;
  const source = map.raw.sources[best[1]];
  if (source == null) return null;
  const name = best[4] >= 0 ? map.raw.names?.[best[4]] : void 0;
  const origin = { file: cleanSource(source, map.raw.sourceRoot), line: best[2] + 1, col: best[3] + 1 };
  if (name) origin.name = name;
  return origin;
}
var FRAME = /^\s*at\s+(?:(.*?)\s+\()?((?:https?|chrome-extension):\/\/[^\s)]+?):(\d+):(\d+)\)?\s*$/;
function parseStack(stack) {
  const frames = [];
  for (const l of stack.split("\n")) {
    const m = FRAME.exec(l);
    if (m?.[2]) frames.push({ fn: m[1] ?? "", url: m[2], line: Number(m[3]), col: Number(m[4]) });
  }
  return frames;
}
async function mapStack(stack, limit = 80) {
  const frames = parseStack(stack).filter((f) => !f.url.startsWith("chrome-extension://")).slice(0, limit);
  return Promise.all(frames.map(async (f) => {
    const orig = isLibrary(f.url) ? null : await resolve(f.url, f.line, f.col).catch(() => null);
    const file = orig?.file ?? f.url.replace(/^https?:\/\/[^/]+\//, "").replace(/\?.*$/, "");
    return { ...f, orig, file, lib: isLibrary(orig?.file ?? f.url) };
  }));
}
var isAppFrame = (f) => !f.lib && f.orig !== null;

// src/shared/tablist.ts
var FOLLOW = "follow";
var MAX_TITLE = 40;
function tabLabel(t) {
  let host = "";
  try {
    host = new URL(t.url).host;
  } catch {
  }
  const title = t.title.trim() || host || "Untitled";
  const short = title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1)}\u2026` : title;
  return host && !short.includes(host) ? `${short} \u2014 ${host}` : short;
}
function groupTabs(tabs, ownWindowId) {
  const byWindow = /* @__PURE__ */ new Map();
  for (const t of tabs) {
    const list2 = byWindow.get(t.windowId) ?? [];
    list2.push({ id: t.id, label: tabLabel(t) });
    byWindow.set(t.windowId, list2);
  }
  const own = ownWindowId !== null && byWindow.has(ownWindowId) ? ownWindowId : null;
  const others = [...byWindow.keys()].filter((id) => id !== own);
  const groups = [];
  if (own !== null) groups.push({ windowId: own, name: "This window", tabs: byWindow.get(own) ?? [] });
  others.forEach((id, i) => groups.push({ windowId: id, name: `Window ${i + 1}`, tabs: byWindow.get(id) ?? [] }));
  return groups;
}

// src/panel/core/bus.ts
var listeners = /* @__PURE__ */ new Map();
function on(name, fn) {
  const list2 = listeners.get(name) ?? [];
  list2.push(fn);
  listeners.set(name, list2);
}
function emit(name, ...data) {
  for (const fn of listeners.get(name) ?? []) fn(data[0]);
}

// src/panel/core/dom.ts
function $(sel, root = document) {
  const el = root.querySelector(sel);
  if (!el) throw new Error(`Missing element: ${sel}`);
  return el;
}
var $maybe = (sel, root = document) => root.querySelector(sel);
var $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
var input = (sel, root = document) => $(sel, root);
var ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
var esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ESC[c] ?? c);
var closest = (e, sel) => e.target instanceof Element ? e.target.closest(sel) : null;
var copyTimers = /* @__PURE__ */ new WeakMap();
async function copyText(button, text2) {
  const tip = button.parentElement?.querySelector('[role="status"]');
  clearTimeout(copyTimers.get(button));
  let ok = true;
  try {
    await navigator.clipboard.writeText(text2);
  } catch {
    ok = false;
  }
  if (tip) tip.textContent = ok ? "Copied" : "Copy failed";
  button.toggleAttribute("data-copied", ok);
  copyTimers.set(button, window.setTimeout(() => {
    if (tip) tip.textContent = "";
    button.removeAttribute("data-copied");
  }, 1800));
}
function chipGroup(root, onChange) {
  const multi = root.hasAttribute("data-multi");
  root.addEventListener("click", (e) => {
    const b = closest(e, "button[data-value]");
    if (!b) return;
    if (multi) b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
    else for (const x of $$("button[data-value]", root)) x.setAttribute("aria-pressed", String(x === b));
    onChange();
  });
  return () => $$('button[data-value][aria-pressed="true"]', root).map((b) => b.dataset.value ?? "");
}
function setChip(root, value) {
  for (const b of $$("button[data-value]", root)) b.setAttribute("aria-pressed", String(b.dataset.value === value));
}

// src/panel/core/state.ts
var S = {
  windowId: null,
  tabId: null,
  tabUrl: "",
  framework: null,
  net: /* @__PURE__ */ new Map(),
  errors: /* @__PURE__ */ new Map(),
  logs: [],
  // for the Clicks tab
  selection: null,
  settings: { root: "", roots: {}, editor: "vscode", idePort: DEFAULT_IDE_PORT },
  picking: false,
  scripts: []
};

// src/panel/core/editor.ts
function openViaIde(path, line, col) {
  return askIdeToOpen(S.settings.idePort || DEFAULT_IDE_PORT, path, line, col);
}
function fileLink(file, line, col, label) {
  if (!file) return '<span class="file-link nofile">source location unavailable</span>';
  const text2 = esc(label ?? `${file}${line ? `:${line}` : ""}${col ? `:${col}` : ""}`);
  return `<button type="button" class="file-link" data-open-file="${esc(file)}" data-line="${line ?? 1}" data-col="${col ?? 1}" title="Open ${esc(file)} in your editor">${text2}</button>`;
}
var openSettings = () => {
  $("#settings").togglePopover(true);
};
function needsRoot() {
  openSettings();
  $("#root").focus();
  $("#saved").textContent = "Set your project folder to open files.";
}
async function openInEditor(file, line, col) {
  if (S.tabId == null) return;
  const req = { type: "open-in-ide", file, line, col, tabId: S.tabId };
  const res = await chrome.runtime.sendMessage(req).catch(() => null);
  if (res?.ok) return;
  if (res && /^Set the project folder/.test(res.reason)) {
    needsRoot();
    return;
  }
  openSettings();
  $("#ide-status").dataset.tone = "bad";
  $("#ide-status").textContent = res?.reason ?? "Source Lens could not reach the extension. Reload the page and try again.";
}
document.addEventListener("click", (e) => {
  const b = closest(e, "[data-open-file]");
  if (!b) return;
  e.stopPropagation();
  void openInEditor(b.dataset.openFile ?? "", Number(b.dataset.line) || 1, Number(b.dataset.col) || 1);
});

// src/panel/core/rpc.ts
async function send(msg) {
  if (S.tabId == null) return void 0;
  try {
    return await chrome.tabs.sendMessage(S.tabId, msg);
  } catch {
    return void 0;
  }
}
async function pageScripts(refresh2 = false) {
  if (refresh2 || !S.scripts.length) S.scripts = await send({ type: "scripts" }) ?? [];
  return S.scripts;
}

// src/panel/core/format.ts
var fmtMs = (ms) => ms == null ? "\u2026" : ms >= 1e3 ? `${(ms / 1e3).toFixed(2)} s` : `${Math.round(ms)} ms`;
var fmtSize = (b) => b == null || b === 0 ? "\u2013" : b < 1024 ? `${b} B` : b < 1024 * 1024 ? `${(b / 1024).toFixed(1)} KB` : `${(b / 1024 / 1024).toFixed(2)} MB`;
function val(v) {
  if (!v) return '<span class="v-null">\u2014</span>';
  switch (v.t) {
    case "null":
      return '<span class="v-null">null</span>';
    case "undef":
      return '<span class="v-null">undefined</span>';
    case "str":
      return `<span class="v-str">"${esc(v.v)}"</span>`;
    case "num":
      return `<span class="v-num">${esc(v.v)}</span>`;
    case "bool":
      return `<span class="v-bool">${esc(v.v)}</span>`;
    case "fn":
      return `<span class="v-fn">${esc(v.v)}</span>`;
    case "node":
    case "other":
      return `<span class="v-other">${esc(v.v)}</span>`;
    case "signal":
      return `<span class="v-sig">${esc(v.kind)}</span>${val(v.v)}`;
    case "obs":
      return `<span class="v-other">${esc(v.v)}</span>${v.cur ? ` ${val(v.cur)}` : ""}`;
    case "arr": {
      const label = `${v.ctor ?? "Array"}(${v.len})`;
      if (!v.items.length) return `<span class="v-other">${esc(label)} []</span>`;
      return `<details class="v-obj"><summary>${esc(label)}</summary><dl class="kv">${v.items.map((x, i) => `<dt>${i}</dt><dd>${val(x)}</dd>`).join("")}</dl></details>`;
    }
    case "obj": {
      const label = `${v.ctor ?? "Object"} {${v.entries.length ? "\u2026" : ""}}`;
      if (!v.entries.length) return `<span class="v-other">${esc(label)}</span>`;
      return `<details class="v-obj"><summary>${esc(label)}</summary><dl class="kv">${v.entries.map(([k, x]) => `<dt>${esc(k)}</dt><dd>${val(x)}</dd>`).join("")}${v.more ? `<dt>\u2026</dt><dd class="v-null">${v.more} more</dd>` : ""}</dl></details>`;
    }
  }
}
var kvList = (pairs) => `<dl class="kv">${pairs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${val(v)}</dd>`).join("")}</dl>`;
function jsonTree(value, key = null, depth = 0) {
  const label = key == null ? "" : `<span class="j-key">${esc(key)}</span>: `;
  if (value === null) return `<div class="j-row">${label}<span class="v-null">null</span></div>`;
  if (typeof value === "object") {
    const entries = Array.isArray(value) ? value.map((v, i) => [i, v]) : Object.entries(value);
    const preview = Array.isArray(value) ? `Array(${entries.length})` : `{${entries.slice(0, 3).map(([k]) => esc(k)).join(", ")}${entries.length > 3 ? ", \u2026" : ""}}`;
    const shown2 = entries.slice(0, 200);
    return `<details class="j-node" ${depth < 1 ? "open" : ""}><summary>${label}<span class="v-other">${preview}</span></summary>${shown2.map(([k, v]) => jsonTree(v, k, depth + 1)).join("")}${entries.length > shown2.length ? `<div class="j-row v-null">\u2026 ${entries.length - shown2.length} more</div>` : ""}</details>`;
  }
  const cls = typeof value === "string" ? "v-str" : typeof value === "number" ? "v-num" : "v-bool";
  const text2 = typeof value === "string" ? `"${value.length > 300 ? `${value.slice(0, 300)}\u2026` : value}"` : String(value);
  return `<div class="j-row">${label}<span class="${cls}">${esc(text2)}</span></div>`;
}

// src/shared/template.ts
var VOID = /* @__PURE__ */ new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
var BLOCK = /^@(else\s+if|if|else|for|empty|switch|case|default|defer|placeholder|loading|error)\b/;
function afterParen(s, open) {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const c = s.charAt(i);
    if (c === '"' || c === "'" || c === "`") {
      const end = s.indexOf(c, i + 1);
      i = end < 0 ? s.length : end;
    } else if (c === "(") depth++;
    else if (c === ")" && --depth === 0) return i + 1;
  }
  return s.length;
}
function templateRange(text2) {
  if (text2.trimStart().startsWith("<")) return [0, text2.length];
  const m = /\btemplate\s*:\s*`/.exec(text2);
  if (!m) return [0, text2.length];
  const start = m.index + m[0].length;
  const end = text2.indexOf("`", start);
  return [start, end < 0 ? text2.length : end];
}
function parseTemplate(text2) {
  const [start, end] = templateRange(text2);
  const src = text2.slice(0, end);
  const nodes = [];
  const stack = [];
  let line = 1;
  let counted2 = 0;
  const lineAt = (i) => {
    for (; counted2 < i; counted2++) if (src.charAt(counted2) === "\n") line++;
    return line;
  };
  const skipTo = (from, mark) => {
    const i = src.indexOf(mark, from);
    return i < 0 ? src.length : i + mark.length;
  };
  const addText = (s) => {
    const top = stack.at(-1);
    if (top) top.text += s;
  };
  for (let i = start; i < src.length; ) {
    const rest = src.slice(i, i + 40);
    if (rest.startsWith("<!--")) {
      i = skipTo(i + 4, "-->");
      continue;
    }
    if (rest.startsWith("{{")) {
      const top = stack.at(-1);
      if (top) top.dynamicText = true;
      i = skipTo(i + 2, "}}");
      continue;
    }
    const close = /^<\/([A-Za-z][\w:-]*)/.exec(rest);
    if (close) {
      const at = stack.map((n) => n.tag).lastIndexOf((close[1] ?? "").toLowerCase());
      if (at >= 0) stack.length = at;
      i = skipTo(i, ">");
      continue;
    }
    const open = /^<([A-Za-z][\w:-]*)/.exec(rest);
    if (open) {
      const node = {
        tag: (open[1] ?? "").toLowerCase(),
        line: lineAt(i),
        id: "",
        classes: [],
        boundClass: false,
        attrs: [],
        text: "",
        dynamicText: false,
        parent: stack.at(-1) ?? null,
        children: [],
        fixed: true
      };
      const attr = /\s*([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/y;
      let j = i + open[0].length;
      let structural = false;
      for (; ; ) {
        attr.lastIndex = j;
        const m = attr.exec(src);
        if (!m) break;
        j = attr.lastIndex;
        const name = (m[1] ?? "").toLowerCase();
        const value = m[2] ?? m[3] ?? m[4] ?? "";
        if (name.startsWith("*")) structural = true;
        if (name === "[innerhtml]") node.fixed = false;
        if (name === "class") node.classes = value.split(/\s+/).filter((c2) => c2 && !c2.includes("{{"));
        else if (name === "id") node.id = value;
        else if (/^(\[class|\[ngclass\]|\[attr\.class\]|routerlinkactive)/.test(name)) node.boundClass = true;
        else if (!/^[[(*#@]|^(style|i18n)/.test(name)) node.attrs.push([name, value]);
      }
      const tail = /\s*(\/?)>/y;
      tail.lastIndex = j;
      const t = tail.exec(src);
      i = t ? tail.lastIndex : j + 1;
      nodes.push(node);
      if (node.parent) {
        node.parent.children.push(node);
        if (isWrapper(node.tag) || structural) node.parent.fixed = false;
      }
      if (!t?.[1] && !VOID.has(node.tag)) stack.push(node);
      continue;
    }
    const block = BLOCK.exec(rest);
    if (block) {
      const holder = stack.at(-1);
      if (holder) holder.fixed = false;
      let j = i + block[0].length;
      while (/\s/.test(src.charAt(j))) j++;
      i = src.charAt(j) === "(" ? afterParen(src, j) : j;
      continue;
    }
    if (rest.startsWith("@let ")) {
      i = skipTo(i, ";");
      continue;
    }
    const c = src.charAt(i);
    if (c !== "{" && c !== "}") addText(c);
    i++;
  }
  return nodes;
}
var squash = (s) => s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
var isWrapper = (tag) => tag === "ng-container" || tag === "ng-template" || tag === "ng-content";
function scoreSpot(node, spot) {
  const parent = node.parent;
  if (!spot || !parent?.fixed || parent.tag.includes("-") || parent.children.length !== spot.count) return 0;
  return parent.children.indexOf(node) === spot.index ? 0 : -4;
}
function scoreChildren(node, tags) {
  if (!tags?.length || node.tag.includes("-") || node.children.some((c) => isWrapper(c.tag) || c.tag === "router-outlet")) return 0;
  return tags.every((t) => node.children.some((c) => c.tag === t)) ? 0 : -3;
}
function scoreNode(node, desc) {
  let score = 1;
  let missing = 0;
  if (node.id) score += desc.id === node.id ? 6 : -6;
  for (const c of node.classes) {
    if (desc.classes.includes(c)) score += 2;
    else {
      score -= 3;
      missing++;
    }
  }
  if (!node.boundClass) score -= desc.classes.filter((c) => !node.classes.includes(c)).length * 0.25;
  for (const [name, value] of node.attrs) {
    if (!desc.attrs.includes(name)) {
      score -= 1;
      continue;
    }
    score += 1;
    const dom = desc.values?.[name];
    if (dom !== void 0 && value && !value.includes("{{")) score += squash(value) === squash(dom) ? 1 : -2;
  }
  const own = squash(node.text);
  if (!node.dynamicText && desc.text) score += own.includes(squash(desc.text)) ? 3 : -3;
  score += scoreSpot(node, desc.spot) + scoreChildren(node, desc.childTags);
  let parent = node.parent;
  for (const dom of desc.ancestors ?? []) {
    while (parent && isWrapper(parent.tag)) parent = parent.parent;
    if (!parent) break;
    if (parent.tag !== dom.tag) {
      score -= 2;
      break;
    }
    const hit = parent.classes.filter((c) => dom.classes.includes(c)).length;
    score += 1 + Math.min(hit, 3) - 2 * (parent.classes.length - hit) + scoreSpot(parent, dom.spot);
    parent = parent.parent;
  }
  return { score, missing };
}
function findTemplateLine(text2, desc) {
  if (!text2 || !desc.tag) return null;
  const ranked = parseTemplate(text2).filter((n) => n.tag === desc.tag).map((n) => ({ line: n.line, ...scoreNode(n, desc) })).sort((a, b) => b.score - a.score || a.line - b.line);
  const [best, next] = ranked;
  if (!best) return null;
  const rival = next && next.line !== best.line ? next.score : -Infinity;
  return { line: best.line, score: best.score, exact: best.missing === 0 && best.score - rival >= 1 };
}
async function templateFor(tsFile, scripts) {
  const own = await findSource(tsFile, scripts);
  if (own != null && /\btemplate\s*:\s*`/.test(own) && !/\btemplateUrl\s*:/.test(own)) return { file: tsFile, text: own, inline: true };
  const htmlFile = tsFile.replace(/\.ts$/, ".html");
  const html = await findSource(htmlFile, scripts);
  if (html != null) return { file: htmlFile, text: html };
  const ts = await findSource(tsFile, scripts);
  if (ts == null || !/template\s*:\s*`/.test(ts)) return null;
  return { file: tsFile, text: ts, inline: true };
}

// src/panel/core/code.ts
var TS_KEYWORDS = new Set("abstract as async await break case catch class const constructor continue debugger declare default delete do else enum export extends false finally for from function get if implements import in instanceof interface let new null of private protected public readonly return set static super switch this throw true try type typeof undefined var void while yield".split(" "));
function highlightTs(line) {
  const re = /(\/\/.*$|\/\*.*?\*\/)|(`(?:\\.|[^`])*`?|'(?:\\.|[^'])*'?|"(?:\\.|[^"])*"?)|(@[A-Za-z_]\w*)|(\b\d[\d_.]*\b)|([A-Za-z_$][\w$]*)|(\s+)|([^\w\s])/g;
  let out = "";
  for (const [t, comment, str, deco, num, word] of line.matchAll(re)) {
    if (comment) out += `<span class="tk-c">${esc(t)}</span>`;
    else if (str) out += `<span class="tk-s">${esc(t)}</span>`;
    else if (deco) out += `<span class="tk-d">${esc(t)}</span>`;
    else if (num) out += `<span class="tk-n">${esc(t)}</span>`;
    else if (word) {
      if (TS_KEYWORDS.has(t)) out += `<span class="tk-k">${esc(t)}</span>`;
      else if (/^[A-Z]/.test(t)) out += `<span class="tk-t">${esc(t)}</span>`;
      else out += esc(t);
    } else out += esc(t);
  }
  return out;
}
function highlightHtml(line) {
  const re = /(<!--.*?-->)|(<\/?[\w-]+)|([[(]{1,2}[\w.-]+[\])]{1,2}|\*?[\w:.-]+(?==))|("[^"]*"?|'[^']*'?)|(\{\{.*?\}\}|@(?:if|else|for|switch|case|default|defer|empty|let)\b)|(\/?>)|([^<"'{@[(*\w/>]+|.)/g;
  let out = "";
  for (const [t, comment, tag, attr, str, ng, close] of line.matchAll(re)) {
    if (comment) out += `<span class="tk-c">${esc(t)}</span>`;
    else if (tag || close) out += `<span class="tk-k">${esc(t)}</span>`;
    else if (attr) out += `<span class="tk-d">${esc(t)}</span>`;
    else if (str) out += `<span class="tk-s">${esc(t)}</span>`;
    else if (ng) out += `<span class="tk-t">${esc(t)}</span>`;
    else out += esc(t);
  }
  return out;
}
var highlight = (file, line) => /\.html?$/i.test(file) ? highlightHtml(line) : highlightTs(line);
function snippetHtml(file, text2, line, { before = 3, after = 3, tone = "focus", label, whole = false } = {}) {
  const lines = text2.split("\n");
  const from = whole ? 1 : Math.max(1, line - before);
  const to = whole ? lines.length : Math.min(lines.length, line + after);
  const width = String(to).length;
  const rows2 = [];
  for (let n = from; n <= to; n++) {
    rows2.push(`<div class="ln${n === line ? ` hl ${tone}` : ""}"><span class="no" style="--w:${width}ch">${n}</span><code>${highlight(file, lines[n - 1] ?? "") || " "}</code></div>`);
  }
  const canGrow = from > 1 || to < lines.length;
  return `
    <figure class="code${whole ? " whole" : ""}" data-file="${esc(file)}" data-line="${line}" data-tone="${tone}" data-before="${before}" data-after="${after}">
      <figcaption>${fileLink(file, line, null, label)}<button type="button" class="btn tiny primary" data-open-file="${esc(file)}" data-line="${line}" data-col="1" title="Open ${esc(file)}:${line} in your editor">Open in editor</button>${canGrow ? `<button type="button" class="btn tiny ghost" data-grow>${before >= 20 ? "Show less" : "Show more"}</button>` : ""}</figcaption>
      <div class="lines" role="region" aria-label="Source of ${esc(file)} around line ${line}" tabindex="0">${rows2.join("")}</div>
    </figure>`;
}
function showLine(box) {
  const lines = box.querySelector(".lines");
  const hit = lines?.querySelector(".hl");
  if (lines && hit) lines.scrollTop += hit.getBoundingClientRect().top - lines.getBoundingClientRect().top - 3 * hit.clientHeight;
}
async function projectSources() {
  return allSources(await pageScripts(true));
}
async function codeBlock(file, line, opts = {}) {
  if (!file || !line) return "";
  let text2 = await findSource(file, await pageScripts());
  text2 ??= await findSource(file, await pageScripts(true));
  if (text2 == null) return `<p class="note code-missing">Source not available in the page's source maps. ${fileLink(file, line, null, "Open in editor")}</p>`;
  return snippetHtml(file, text2, line, opts);
}
var isTone = (t) => t === "focus" || t === "error" || t === "warn";
document.addEventListener("click", (e) => {
  const b = closest(e, "[data-grow]");
  const fig = b?.closest("figure.code");
  if (!fig) return;
  const { file = "", line = "1", tone } = fig.dataset;
  const big = Number(fig.dataset.before) < 20;
  void (async () => {
    const text2 = await findSource(file, await pageScripts());
    if (text2 == null) return;
    const t = document.createElement("template");
    t.innerHTML = snippetHtml(file, text2, Number(line), { before: big ? 20 : 3, after: big ? 20 : 3, tone: isTone(tone) ? tone : "focus" }).trim();
    const next = t.content.firstElementChild;
    if (next) fig.replaceWith(next);
  })();
});
async function templateFor2(tsFile) {
  return templateFor(tsFile, await pageScripts());
}

// src/panel/features/console/errors.ts
var KIND_LABEL = { error: "Uncaught error", promise: "Unhandled promise rejection", console: "console.error", warn: "Warning", http: "Failed request", resource: "Failed to load" };
var kindLabel = (k) => KIND_LABEL[k];
var counted = (e) => e.kind !== "http";
var isWarning = (e) => e.kind === "warn";
var appFrame = (e) => e.mapped?.find(isAppFrame);
var ngCode = (e) => `NG${e.code ?? ""}`;
async function add(e) {
  S.errors.set(e.key, e);
  for (const key of S.errors.keys()) {
    if (S.errors.size <= 500) break;
    S.errors.delete(key);
  }
  emit("error", e);
  if (!e.mapped && e.stack) {
    e.mapped = await mapStack(e.stack);
    emit("error", e);
    emit("errors-mapped");
  }
}
function update(p) {
  const e = S.errors.get(p.key);
  if (!e) return;
  e.count = p.count;
  e.last = p.last;
  e.times = [...e.times ?? [e.first], p.last].slice(-20);
  emit("error", e);
}
function clear() {
  S.errors.clear();
  emit("errors-cleared");
}
var errorCount = () => [...S.errors.values()].filter((e) => counted(e) && !isWarning(e)).reduce((a, e) => a + e.count, 0);
var warningCount = () => [...S.errors.values()].filter(isWarning).reduce((a, e) => a + e.count, 0);
function relatedTo(c) {
  if (!c) return [];
  const file = c.file?.replace(/^\.?\//, "");
  return [...S.errors.values()].filter((e) => counted(e) && !isWarning(e) && (e.message.includes(c.name) || e.stack.includes(c.name) || !!file && !!e.mapped?.some((f) => f.orig?.file.endsWith(file))));
}
var frameLi = (f) => `<li class="${f.lib ? "lib" : ""}">${f.orig ? fileLink(f.orig.file, f.orig.line, f.orig.col) : `<span>${esc(f.file)}:${f.line}</span>`}<span class="fn">${esc(f.orig?.name ?? f.fn)}</span></li>`;
async function detailHtml(e) {
  const frames = e.mapped ?? [];
  const app = frames.filter(isAppFrame);
  const top = app[0];
  const tone = isWarning(e) ? "warn" : "error";
  const code = top ? await codeBlock(top.orig.file, top.orig.line, { tone, before: 3, after: 2, label: `${e.kind === "console" || e.kind === "warn" ? "Logged" : "Thrown"} in ${top.orig.file}:${top.orig.line}` }) : "";
  if (e.kind === "http") return `<p>${esc(explain(e))}</p>${e.netId ? `<button type="button" class="btn small" data-net-id="${esc(e.netId)}">Open in Network</button>` : ""}`;
  return `
    <div class="box"><h3>What this means</h3><p>${esc(explain(e))}</p></div>
    ${e.code ? `<a class="ng-help" href="https://angular.dev/errors/${ngCode(e)}" target="_blank" rel="noopener">What ${ngCode(e)} means and how to fix it</a>` : ""}
    ${code || (e.stack ? "" : '<p class="note">No stack trace was captured for this error.</p>')}
    ${app.length > 1 ? `<details class="sub"><summary>Called through ${app.length - 1} more place${app.length > 2 ? "s" : ""} in your code</summary><ul class="frames">${app.slice(1, 8).map(frameLi).join("")}</ul></details>` : ""}
    ${frames.length ? `<details class="sub"><summary>Full stack (${frames.length} frame${frames.length > 1 ? "s" : ""})</summary><ul class="frames">${frames.map(frameLi).join("")}</ul></details>` : e.stack ? `<details class="sub"><summary>Raw stack</summary><pre class="body-pre">${esc(e.stack)}</pre></details>` : ""}
    <p class="note">${esc(kindLabel(e.kind))}. First seen ${new Date(e.first).toLocaleTimeString()}${e.count > 1 ? `, last ${new Date(e.last).toLocaleTimeString()}` : ""}.</p>`;
}
function explain(e) {
  const m = e.message;
  if (e.kind === "http") return "The request failed. The Network tab shows what was sent and what came back.";
  if (isWarning(e)) return "A warning from your code or a library. The app keeps running, but it often points at a real problem.";
  if (e.code) return "Angular stopped because the framework detected a mistake. The docs link below explains this code.";
  if (/Cannot read propert|undefined is not an object|of undefined|of null/.test(m)) return "Your code read a property of something that is undefined or null. Usually data that hasn't loaded yet, a typo in a field name, or a field the API doesn't send. Use ?. or check the value first.";
  if (/is not a function/.test(m)) return "Your code called something that isn't a function: a typo, a missing import, or a value of the wrong type.";
  if (/is not defined/.test(m)) return "A variable is used but never declared or imported.";
  if (/Maximum call stack/.test(m)) return "Infinite recursion: a function, setter or effect keeps calling itself.";
  if (/JSON/.test(m) && /Unexpected token|parse/i.test(m)) return "Your code tried to parse something that isn't JSON, often an HTML error page returned by the server.";
  if (e.kind === "promise") return "A promise failed and nothing caught it. Add error handling (catch, or catchError in RxJS) where it is created.";
  if (e.kind === "resource") return "A script, stylesheet or image failed to load. Check the file path.";
  return "Your front-end code threw this error. The highlighted line is where it happened.";
}

// src/panel/features/console/console.ts
var MAX_ROWS = 500;
var history = [];
var histPos = -1;
var last = null;
var seen = /* @__PURE__ */ new Map();
var openRequest = () => {
};
var list = () => $("#con-list");
var base = (file) => file.split("/").pop()?.split("?")[0] ?? file;
var argHtml = (a) => a.t === "str" ? esc(a.v) : val(a);
function append(row) {
  const l = list();
  const stick = l.scrollHeight - l.scrollTop - l.clientHeight < 40;
  l.append(row);
  while (l.children.length > MAX_ROWS) l.firstElementChild?.remove();
  applyFilter(row);
  if (stick) l.scrollTop = l.scrollHeight;
}
function rowFor(sig, level, inner, times) {
  if (last && last.sig === sig && last.row.isConnected) {
    last.count += times;
    const badge = $(".con-times", last.row);
    badge.textContent = String(last.count);
    badge.hidden = false;
    return { row: last.row, fresh: false };
  }
  const row = document.createElement("div");
  row.className = `con-row l-${level}`;
  row.innerHTML = `<span class="con-ico" aria-hidden="true"></span><div class="con-msg"><span class="con-times"${times > 1 ? "" : " hidden"}>${times}</span>${inner}</div><span class="con-src"></span>`;
  last = { sig, row, count: times };
  append(row);
  return { row, fresh: true };
}
function promptRow(kind, inner) {
  const row = document.createElement("div");
  row.className = `con-row l-${kind}`;
  row.innerHTML = `<span class="con-ico" aria-hidden="true"></span><div class="con-msg">${inner}</div><span class="con-src"></span>`;
  last = null;
  append(row);
  emit("counts");
  return row;
}
async function locate(row, stack) {
  if (!stack) return;
  const frames = (await mapStack(stack, 8)).filter((x) => !/\/@vite\/|\/@fs\/|pptr:|__puppeteer/.test(x.url));
  const f = frames.find(isAppFrame) ?? frames.find((x) => x.orig) ?? frames[0];
  if (!f) return;
  $(".con-src", row).innerHTML = f.orig ? fileLink(f.orig.file, f.orig.line, f.orig.col, `${base(f.orig.file)}:${f.orig.line}`) : `<span title="${esc(f.file)}">${esc(base(f.file))}:${f.line}</span>`;
}
function addLog(m) {
  const args = m.args.map(argHtml).join(" ");
  const { row, fresh } = rowFor(`${m.level}|${JSON.stringify(m.args).slice(0, 2e3)}|${m.stack.split("\n")[0] ?? ""}`, m.level, `<span class="con-text">${args}</span>`, 1);
  if (fresh) void locate(row, m.stack);
  emit("counts");
}
function headline(e) {
  if (e.kind === "promise") return `Uncaught (in promise) ${e.message}`;
  return e.kind === "error" && !e.message.startsWith("Uncaught") ? `Uncaught ${e.message}` : e.message;
}
function setLocation(row, e) {
  const loc = appFrame(e)?.orig;
  if (loc) $(".con-src", row).innerHTML = fileLink(loc.file, loc.line, loc.col, `${base(loc.file)}:${loc.line}`);
}
function addError(e, times) {
  const inner = `<details class="con-more"><summary><span class="con-text">${esc(headline(e))}</span></summary><div class="con-body"><p class="note">Loading\u2026</p></div></details>`;
  const { row } = rowFor(`err|${e.key}`, isWarning(e) ? "warn" : "error", inner, times);
  row.dataset.errKey = e.key;
  setLocation(row, e);
}
function upsert(e) {
  const times = e.count - (seen.get(e.key) ?? 0);
  if (times > 0) {
    seen.set(e.key, e.count);
    addError(e, times);
  } else {
    for (const row of $$(`.con-row[data-err-key="${CSS.escape(e.key)}"]`, list())) setLocation(row, e);
  }
  emit("counts");
}
function load(errs, logs) {
  const items = logs.map((m) => ({ time: m.time, add: () => addLog(m) }));
  for (const e of errs) {
    const times = e.times ?? [e.first];
    seen.set(e.key, e.count);
    times.forEach((time, i) => items.push({ time, add: () => addError(e, i ? 1 : Math.max(1, e.count - times.length + 1)) }));
  }
  items.sort((a, b) => a.time - b.time).forEach((i) => i.add());
}
async function expand(row, e) {
  const details = row.querySelector(".con-more");
  if (!details) return;
  details.open = true;
  $(".con-body", row).innerHTML = await detailHtml(e);
}
function openError(key) {
  showErrors();
  const row = $$(`.con-row[data-err-key="${CSS.escape(key)}"]`, list()).at(-1);
  const e = S.errors.get(key);
  if (!row || !e) return;
  void expand(row, e);
  row.scrollIntoView({ block: "nearest" });
}
on("error", upsert);
on("errors-cleared", () => {
  seen.clear();
  last = null;
  list().replaceChildren();
  $("#con-nomatch").hidden = true;
  $("#con-empty").hidden = false;
  emit("counts");
});
function applyFilter(row, q = input("#con-q").value.trim().toLowerCase()) {
  row.hidden = !!q && !row.matches(".l-in, .l-out") && !(row.textContent ?? "").toLowerCase().includes(q);
}
function refilter() {
  const q = input("#con-q").value.trim().toLowerCase();
  const rows2 = $$(".con-row", list());
  for (const row of rows2) applyFilter(row, q);
  $("#con-empty").hidden = rows2.length > 0;
  $("#con-nomatch").hidden = !rows2.length || rows2.some((r) => !r.hidden);
}
on("counts", refilter);
function showErrors() {
  input("#con-q").value = "";
  refilter();
  $$(".con-row.l-error", list()).at(-1)?.scrollIntoView({ block: "nearest" });
}
async function run(code) {
  history.push(code);
  if (history.length > 100) history.shift();
  histPos = -1;
  promptRow("in", `<pre class="con-code">${esc(code)}</pre>`);
  const pending = promptRow("out", '<span class="v-null">Running\u2026</span>');
  const res = await send({ type: "eval", code });
  last = null;
  list().append(pending);
  const msg = $(".con-msg", pending);
  if (res == null) {
    pending.classList.add("l-error");
    msg.textContent = "Not connected to the page. Reload the page and try again.";
  } else if (res.ok) {
    msg.innerHTML = val(res.value);
  } else {
    pending.classList.add("l-error");
    msg.innerHTML = `<span class="con-text">${esc(res.error)}</span>`;
  }
  list().scrollTop = list().scrollHeight;
}
function grow(t) {
  t.rows = Math.min(8, Math.max(1, t.value.split("\n").length));
}
function init(handlers) {
  openRequest = handlers.request;
  input("#con-q").addEventListener("input", refilter);
  $("#con-clear").addEventListener("click", () => {
    void send({ type: "clear:logs" }).then(() => send({ type: "clear:errors" })).then(clear);
  });
  list().addEventListener("toggle", (e) => {
    const details = e.target;
    if (!(details instanceof HTMLDetailsElement) || !details.classList.contains("con-more") || !details.open) return;
    const row = details.closest(".con-row");
    const err = row?.dataset.errKey ? S.errors.get(row.dataset.errKey) : void 0;
    if (row && err) void expand(row, err);
  }, true);
  const ta = $("#con-input");
  ta.addEventListener("input", () => grow(ta));
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      const code = ta.value.trim();
      if (!code) return;
      ta.value = "";
      grow(ta);
      void run(code);
      return;
    }
    const before = ta.value.slice(0, ta.selectionStart);
    const after = ta.value.slice(ta.selectionEnd);
    if (e.key === "ArrowUp" && !before.includes("\n") && history.length) {
      e.preventDefault();
      histPos = histPos < 0 ? history.length - 1 : Math.max(0, histPos - 1);
      ta.value = history[histPos] ?? "";
      grow(ta);
    } else if (e.key === "ArrowDown" && !after.includes("\n") && histPos >= 0) {
      e.preventDefault();
      histPos = histPos + 1 < history.length ? histPos + 1 : -1;
      ta.value = histPos < 0 ? "" : history[histPos] ?? "";
      grow(ta);
    } else if (e.key === "l" && e.ctrlKey) {
      e.preventDefault();
      $("#con-clear").click();
    }
  });
  $("#con-form").addEventListener("submit", (e) => {
    e.preventDefault();
    ta.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  });
  list().addEventListener("click", (e) => {
    const b = closest(e, "button[data-net-id]");
    if (b) openRequest(b.dataset.netId ?? "");
  });
}

// src/panel/features/inspect/split.ts
var KEY = "inspect:split";
function initSplit(root, tree, divider) {
  const sideBySide = () => divider.offsetHeight > divider.offsetWidth;
  const share = () => Math.round(sideBySide() ? tree.offsetWidth / root.offsetWidth * 100 : tree.offsetHeight / root.offsetHeight * 100);
  const describe = () => {
    if (!root.offsetWidth) return;
    divider.setAttribute("aria-orientation", sideBySide() ? "vertical" : "horizontal");
    divider.setAttribute("aria-valuenow", String(share()));
  };
  const set = (percent) => {
    const p = Math.min(80, Math.max(20, percent));
    root.style.setProperty("--split", `${p}%`);
    localStorage.setItem(KEY, String(p));
    describe();
  };
  const saved = Number(localStorage.getItem(KEY));
  if (saved) set(saved);
  new ResizeObserver(describe).observe(root);
  divider.addEventListener("pointerdown", (e) => {
    divider.setPointerCapture(e.pointerId);
  });
  divider.addEventListener("pointermove", (e) => {
    if (!divider.hasPointerCapture(e.pointerId)) return;
    const r = root.getBoundingClientRect();
    set(sideBySide() ? (e.clientX - r.left) / r.width * 100 : (e.clientY - r.top) / r.height * 100);
  });
  divider.addEventListener("keydown", (e) => {
    const step2 = { ArrowLeft: -5, ArrowUp: -5, ArrowRight: 5, ArrowDown: 5 }[e.key];
    if (!step2) return;
    e.preventDefault();
    set(share() + step2);
  });
}

// src/panel/features/inspect/tree.ts
var opened = /* @__PURE__ */ new Set();
var kidsOf = /* @__PURE__ */ new Map();
var revealed = null;
var keyOf = (path) => path.join(".");
function resetTree() {
  opened.clear();
  kidsOf.clear();
  revealed = null;
}
function nodeLabel(n) {
  const id = n.id ? `#${n.id}` : "";
  const cls = n.classes.length ? `.${n.classes.slice(0, 3).join(".")}${n.classes.length > 3 ? "\u2026" : ""}` : "";
  return `${n.tag}${id}${cls}`;
}
function pathOf(el) {
  const raw = JSON.parse(el?.dataset.path ?? "null");
  return Array.isArray(raw) && raw.every((x) => typeof x === "number") ? raw : null;
}
function childrenOf(n, sel) {
  const depth = n.path.length;
  const onPath = sel.domPath[depth] && keyOf(sel.domPath[depth].path) === keyOf(n.path);
  const next = onPath ? sel.domPath[depth + 1] : void 0;
  const kids = kidsOf.get(keyOf(n.path));
  if (!next) return kids;
  return kids?.some((k) => keyOf(k.path) === keyOf(next.path)) ? kids : [...kids ?? [], next];
}
function branchHtml(n, sel) {
  const key = keyOf(n.path);
  const kids = opened.has(key) ? childrenOf(n, sel) : void 0;
  const read = kidsOf.get(key)?.length ?? 0;
  const more = kids && read && n.childCount > read ? `<li role="none" class="note" style="--d:${n.path.length + 1}">Showing the first ${read} of ${n.childCount}.</li>` : "";
  return rowHtml(n, sel, !!kids) + (kids ?? []).map((c) => branchHtml(c, sel)).join("") + more;
}
function rowHtml(n, sel, open) {
  const current = sel.domPath.at(-1);
  const selected = !!current && keyOf(current.path) === keyOf(n.path);
  return `<li role="treeitem" class="dom-node" tabindex="-1" style="--d:${n.path.length}" data-path="${esc(JSON.stringify(n.path))}"
    aria-level="${n.path.length + 1}" aria-selected="${selected}"${n.childCount ? ` aria-expanded="${open}"` : ""}
    title="${esc(nodeLabel(n))} \u2014 ${n.w}\xD7${n.h}">
    <span class="dom-twist" aria-hidden="true"></span>
    <span class="n-tag">${esc(n.tag)}</span><span class="n-name">${esc(nodeLabel(n).slice(n.tag.length))}</span>
    ${n.component ? `<span class="n-cmp">${esc(n.component)}</span>` : ""}
    ${n.childCount ? `<span class="n-kids">${n.childCount}</span>` : ""}
  </li>`;
}
var rowAt = (path) => path ? $maybe(`.dom-node[data-path="${path}"]`) : null;
function drawTree() {
  const sel = S.selection;
  const list2 = $maybe(".dom-list");
  if (!sel || !list2) return;
  const root = sel.domPath[0];
  const focused = document.activeElement?.closest(".dom-node")?.dataset.path;
  const at = list2.scrollTop;
  list2.innerHTML = root ? branchHtml(root, sel) : "";
  list2.scrollTop = at;
  const stop = sel.domPath.map((n) => rowAt(JSON.stringify(n.path))).findLast((r) => r !== null);
  if (stop) stop.tabIndex = 0;
  if (focused) (rowAt(focused) ?? stop)?.focus({ preventScroll: true });
}
async function readChildren(path) {
  const list2 = await send({ type: "dom:children", path });
  if (list2) kidsOf.set(keyOf(path), list2);
}
async function reveal(sel, openIt) {
  if (revealed === sel) return;
  revealed = $maybe(".dom-list")?.checkVisibility() ? sel : null;
  for (const n of openIt ? sel.domPath : sel.domPath.slice(0, -1)) opened.add(keyOf(n.path));
  await Promise.all([...opened].map((k) => readChildren(k ? k.split(".").map(Number) : [])));
  if (S.selection !== sel) return;
  drawTree();
  rowAt(JSON.stringify(sel.domPath.at(-1)?.path))?.scrollIntoView({ block: "nearest" });
}
async function twist(path) {
  const key = keyOf(path);
  if (!opened.delete(key)) {
    await readChildren(path);
    if (kidsOf.has(key)) opened.add(key);
  }
  drawTree();
}
function treeKey(e, select) {
  const row = closest(e, ".dom-node");
  const path = pathOf(row);
  if (!row || !path || e.altKey || e.ctrlKey || e.metaKey) return;
  const rows2 = $$(".dom-node");
  const i = rows2.indexOf(row);
  const open = row.getAttribute("aria-expanded");
  let to;
  switch (e.key) {
    case "ArrowDown":
      to = rows2[i + 1];
      break;
    case "ArrowUp":
      to = rows2[i - 1];
      break;
    case "Home":
      to = rows2[0];
      break;
    case "End":
      to = rows2.at(-1);
      break;
    case "ArrowRight":
      if (open === "false") void twist(path);
      else if (open) to = rows2[i + 1];
      break;
    case "ArrowLeft":
      if (open === "true") void twist(path);
      else if (path.length) to = rowAt(JSON.stringify(path.slice(0, -1)));
      break;
    case "Enter":
    case " ":
      to = row;
      break;
    default:
      return;
  }
  e.preventDefault();
  const next = pathOf(to);
  if (!to || !next) return;
  to.focus();
  select(next, false);
}

// src/panel/features/inspect/inspect.ts
var subTab = "component";
var isSubTab = (s) => s === "component" || s === "layout";
var rootState = "idle";
function ensureRoot() {
  if (S.selection || rootState !== "idle") return;
  rootState = "asking";
  void send({ type: "select:root" }).then((sel) => {
    rootState = sel ? "idle" : "failed";
    if (sel) setSelection(sel);
    else render();
  });
}
function reset() {
  rootState = "idle";
  resetTree();
}
function waitingHtml() {
  if (rootState === "failed") {
    return `<div class="start">
      <h2>Not connected to the page</h2>
      <p>Source Lens starts with the page. Reload your app, or press <strong>Pick</strong> and click an element.</p>
      <button type="button" class="btn primary" data-act="pick">Pick an element</button>
    </div>`;
  }
  return '<p class="note">Reading the page tree\u2026</p>';
}
function componentHtml(sel) {
  const [focus, ...parents] = sel.chain;
  if (!focus) return noComponentNote(sel);
  const errs = relatedTo(focus);
  return `
    <ol class="trail" aria-label="Component tree, nearest first">
      <li class="focus">
        <article class="cmp-focus">
          <h2 class="cmp-name">${esc(focus.name)}</h2>
          ${focus.selector ? `<div class="cmp-sel">&lt;${esc(focus.selector)}&gt;</div>` : ""}
          <div class="cmp-file">${fileLink(focus.file, focus.line)}</div>
          <div class="badges">
            ${focus.badges.map((b) => `<span class="badge">${esc(b)}</span>`).join("")}
            ${sel.directives.filter((d) => d !== focus.name).map((d) => `<span class="badge lens" title="Directive on the selected element">${esc(d)}</span>`).join("")}
            ${errs.length ? `<button type="button" class="badge bad" data-act="goto-errors">${errs.length} related error${errs.length > 1 ? "s" : ""}</button>` : ""}
          </div>
        </article>
      </li>
      ${parents.map((c) => `<li><button type="button" class="cmp-parent" data-path='${esc(JSON.stringify(c.path ?? null))}'><b>${esc(c.name)}</b><span class="mono">${esc(c.file ?? c.selector)}</span></button></li>`).join("")}
    </ol>
    <section class="section"><h3>Template</h3><div id="tpl-code"><p class="note">Looking up the template\u2026</p></div></section>
    ${sel.elementIsHost && focus.file ? `<section class="section"><h3>${esc(focus.name)}'s own template</h3><div id="own-tpl"><p class="note">Loading source\u2026</p></div></section>` : ""}
    <section class="section"><h3>Class</h3><div id="cls-code">${focus.file ? '<p class="note">Loading source\u2026</p>' : '<p class="note">No source location for this component.</p>'}</div></section>
    ${focus.inputs.length ? `<section class="section"><h3>Inputs <span class="n">${focus.inputs.length}</span></h3>${kvList(focus.inputs)}</section>` : ""}
    ${focus.state.length ? `<section class="section"><h3>State <span class="n">${focus.state.length}</span></h3>${kvList(focus.state)}</section>` : ""}
    ${focus.outputs.length ? `<section class="section"><h3>Outputs</h3><div class="badges">${focus.outputs.map((o) => `<span class="badge">${esc(o)}</span>`).join("")}</div></section>` : ""}
    ${sel.listeners.length ? `<section class="section"><h3>Event listeners on this element</h3><dl class="kv">${sel.listeners.map((l) => `<dt>(${esc(l.name)})</dt><dd>${esc(l.fn || "handler")}</dd>`).join("")}</dl></section>` : ""}`;
}
function noComponentNote(sel) {
  if (sel.error) return `<p class="note">Couldn't read component info: ${esc(sel.error)}</p>`;
  const fw = sel.framework;
  if (fw?.name === "Angular" && !fw.dev) return `<p class="note">Production build: component info isn't available. Run the app with <code>ng serve</code>.</p>`;
  if (!fw?.name) return `<p class="note">This page isn't an Angular app. The Layout checks still apply.</p>`;
  return `<p class="note">This element isn't inside a component.</p>`;
}
async function loadCode(sel) {
  const [focus, parent] = sel.chain;
  if (!focus) return;
  if (focus.file && focus.line) {
    const html = await codeBlock(focus.file, focus.line, { whole: true });
    const box2 = $maybe("#cls-code");
    if (S.selection === sel && box2) {
      box2.innerHTML = html;
      showLine(box2);
    }
  }
  if (sel.elementIsHost && focus.file) {
    const own = await templateFor2(focus.file);
    const into = $maybe("#own-tpl");
    if (S.selection === sel && into) into.innerHTML = own ? snippetHtml(own.file, own.text, 1, { whole: true, label: own.file }) : `<p class="note">Template not found in the page's source maps.</p>`;
  }
  const owner = sel.elementIsHost ? parent : focus;
  const tpl = owner?.file ? await templateFor2(owner.file) : null;
  const box = $maybe("#tpl-code");
  if (S.selection !== sel || !box) return;
  if (!tpl) {
    box.innerHTML = `<p class="note">Template not found in the page's source maps.</p>`;
    return;
  }
  const hit = findTemplateLine(tpl.text, sel.desc);
  if (!hit) {
    box.innerHTML = `<p class="note">Couldn't match &lt;${esc(sel.desc.tag)}&gt; to a line in ${fileLink(tpl.file, 1)}. It may be created by a child component or a directive.</p>`;
    return;
  }
  const label = `${tpl.file}:${hit.line}${hit.exact ? "" : " (approximate)"}`;
  box.innerHTML = snippetHtml(tpl.file, tpl.text, hit.line, { whole: true, label });
  showLine(box);
}
var warningsOf = (check) => check && !("error" in check) ? check.warnings : [];
function layoutHtml(check) {
  if (check && "error" in check) return `<p class="note">Couldn't check the layout: ${esc(check.error)}</p>`;
  const list2 = warningsOf(check);
  return list2.length ? `<ul class="problems">${list2.map((w) => `<li class="problem ${esc(w.level)}"><strong>${esc(w.text)}</strong><span>${esc(w.hint)}</span></li>`).join("")}</ul>` : '<p class="all-good">No layout problems found on this element.</p>';
}
var layoutWarnings = () => warningsOf(S.selection?.layout).filter((w) => w.level !== "info").length;
function headHtml(sel) {
  const current = sel.domPath.at(-1);
  if (!current) {
    return `<span class="crumbs"><b class="cur">${esc(sel.element)}</b></span>
      <span class="dim">inside a shadow root, so the tree can't be walked</span>`;
  }
  const parents = sel.domPath.slice(0, -1);
  const crumbs = parents.slice(-2).map((n) => esc(nodeLabel(n)));
  return `<span class="crumbs">${crumbs.length ? `<span class="anc">${parents.length > 2 ? "\u2026 \u203A " : ""}${crumbs.join(" \u203A ")} \u203A</span>` : ""}<b class="cur">${esc(nodeLabel(current))}</b></span>
    <span class="dim">${current.w}\xD7${current.h}</span>
    <button type="button" class="btn tiny ghost" data-act="copy-sel" title="Copy a CSS selector for this element">Copy selector</button>
    <span class="sr-only" role="status"></span>`;
}
var asked = 0;
var selectPath = (path, openIt = true) => {
  const mine = ++asked;
  void send({ type: "select:path", path }).then((sel) => {
    if (mine === asked) setSelection(sel, openIt);
  });
};
function cssSelectorOf(sel) {
  return sel.domPath.slice(1).map((n) => {
    if (n.id) return `#${n.id}`;
    const cls = n.classes.length ? `.${n.classes.join(".")}` : "";
    return `${n.tag}${cls}`;
  }).join(" > ");
}
var drawn = null;
var drawnHidden = false;
function shown() {
  if (S.selection && drawnHidden) render();
}
function render(openIt = true) {
  const root = $("#inspect");
  const sel = S.selection;
  $(".split", root).hidden = !sel;
  $("#inspect-wait").hidden = !!sel;
  if (!sel) {
    $("#inspect-wait").innerHTML = waitingHtml();
    ensureRoot();
    emit("counts");
    return;
  }
  const warnN = warningsOf(sel.layout).length;
  const tabs = [["component", "Component"], ["layout", `Layout${warnN ? ` <span class="n warn">${warnN}</span>` : ""}`]];
  $(".dom-sum", root).innerHTML = headHtml(sel);
  $(".code-pane", root).innerHTML = `
    <div class="seg" role="tablist" aria-label="Inspect views">
      ${tabs.map(([k, label]) => `<button type="button" role="tab" data-sub="${k}" aria-selected="${k === subTab}">${label}</button>`).join("")}
    </div>
    <div class="sub-body" role="tabpanel">
      ${subTab === "component" ? componentHtml(sel) : layoutHtml(sel.layout)}
    </div>`;
  if (drawn !== sel) {
    drawn = sel;
    $(".code-pane", root).scrollTop = 0;
  }
  drawnHidden = !root.checkVisibility();
  drawTree();
  void reveal(sel, openIt);
  if (subTab === "component") void loadCode(sel);
  emit("counts");
}
function showLayout() {
  subTab = "layout";
  render();
}
var setSelection = (sel, openIt = true) => {
  if (sel) {
    S.selection = sel;
    render(openIt);
  }
};
function init2(startPick2) {
  const root = $("#inspect");
  initSplit($(".split", root), $(".tree-pane", root), $(".divider", root));
  root.addEventListener("click", (e) => {
    const sub = closest(e, "[data-sub]")?.dataset.sub;
    if (isSubTab(sub)) {
      subTab = sub;
      render();
      return;
    }
    const path = pathOf(closest(e, "[data-path]"));
    if (path) {
      if (closest(e, ".dom-twist")) void twist(path);
      else selectPath(path);
      return;
    }
    const act = closest(e, "[data-act]");
    switch (act?.dataset.act) {
      case "pick":
        startPick2();
        break;
      case "copy-sel":
        if (S.selection) void copyText(act, cssSelectorOf(S.selection));
        break;
      case "goto-errors":
        emit("goto-errors");
        break;
    }
  });
  root.addEventListener("keydown", (e) => {
    const tab = closest(e, "[data-sub]");
    if (tab && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
      const all = $$("[data-sub]", root);
      const i = all.indexOf(tab) + (e.key === "ArrowRight" ? 1 : -1);
      const next = all[(i + all.length) % all.length]?.dataset.sub;
      if (!isSubTab(next)) return;
      subTab = next;
      render();
      $maybe(`[data-sub="${subTab}"]`)?.focus();
      return;
    }
    treeKey(e, selectPath);
  });
}

// src/shared/callsites.ts
function stripComments(text2) {
  return text2.replace(
    /\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g,
    (m) => m.startsWith("/") ? m.replace(/[^\n]/g, " ") : m
  );
}
function skipGeneric(text2, i) {
  let depth = 0;
  for (let j = i; j < text2.length && j < i + 400; j++) {
    if (text2[j] === "<") depth++;
    else if (text2[j] === ">" && text2[j - 1] !== "=" && --depth === 0) return j + 1;
  }
  return -1;
}
var STRING = /^\s*(?:'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`)/;
function findHttpCalls(source) {
  const text2 = stripComments(source);
  const calls = [];
  const re = /(?:([\w$]+)(?:\(\s*\))?\s*\.\s*(get|post|put|patch|delete|head)|\b(fetch|httpResource))\b/g;
  for (let m = re.exec(text2); m; m = re.exec(text2)) {
    let i = re.lastIndex;
    while (/\s/.test(text2[i] ?? "")) i++;
    if (text2[i] === "<") i = skipGeneric(text2, i);
    if (i < 0 || text2[i] !== "(") continue;
    let rest = text2.slice(i + 1, i + 600);
    if (m[3] === "httpResource") rest = rest.replace(/^\s*\(\s*\)\s*=>\s*\(?\s*(?:\{\s*url\s*:)?/, "");
    rest = rest.replace(/^\s*[\w$.]+(?:\(\s*\))?\s*\+\s*(?=['"`])/, "");
    const s = STRING.exec(rest);
    let url = s?.[1] ?? s?.[2] ?? s?.[3];
    if (url === void 0) continue;
    if (url.endsWith("/") && /^\s*\+/.test(rest.slice(s?.[0].length ?? 0))) url += "${}";
    if (m[2] && !/http/i.test(m[1] ?? "") && !url.includes("/")) continue;
    let method = (m[2] ?? "").toUpperCase();
    if (m[3] === "httpResource") method = "GET";
    if (m[3] === "fetch") method = /^[^)]*?\bmethod\s*:\s*['"`](\w+)/.exec(rest.slice(s?.[0].length ?? 0))?.[1]?.toUpperCase() ?? "GET";
    calls.push({ method, url, line: text2.slice(0, m.index).split("\n").length });
  }
  return calls;
}
var segments = (path) => path.split("/").filter(Boolean);
function matchScore(written, sent) {
  let path, host;
  try {
    ({ pathname: path, host } = new URL(sent));
  } catch {
    return 0;
  }
  const named = /^https?:\/\/([^/${]+)(?=\/|$)/.exec(written)?.[1];
  if (named && named !== host) return 0;
  const clean = written.replace(/\$\{[^}]*\}/g, "*").split(/[?#]/)[0] ?? "";
  const want = segments(clean.replace(/^https?:\/\/[^/]+/, "").replace(/^\*(?=\/)/, ""));
  const have = segments(path);
  if (!want.length || want.length > have.length) return 0;
  let fixed = 0;
  for (let k = 1; k <= want.length; k++) {
    const w = want[want.length - k] ?? "";
    const h = have[have.length - k] ?? "";
    if (w === "*") continue;
    if (w !== h) return 0;
    fixed++;
  }
  return fixed;
}
function findDefinitions(sources, method, url) {
  const found = [];
  for (const [file, text2] of sources) {
    if (!/\.ts$/.test(file) || /\.(spec|test|d)\.ts$/.test(file)) continue;
    for (const c of findHttpCalls(text2)) {
      const score = c.method === method.toUpperCase() ? matchScore(c.url, url) : 0;
      if (score) found.push({ file, line: c.line, score });
    }
  }
  const best = Math.max(0, ...found.map((d) => d.score));
  return found.filter((d) => d.score === best).slice(0, 3);
}
var SOON_MS = 500;
var EARLY_MS = 50;
var reads = (m) => m === "GET" || m === "HEAD";
function nearbyCalls(n, all) {
  const soon = (change, read) => change.end != null && read.start >= change.end - EARLY_MS && read.start > change.start && read.start - change.end <= SOON_MS;
  return {
    after: reads(n.method) ? [] : all.filter((x) => reads(x.method) && soon(n, x)),
    before: reads(n.method) ? all.filter((x) => !reads(x.method) && soon(x, n)) : []
  };
}

// src/shared/status-codes.ts
var CODES = {
  200: { title: "OK", backend: "The backend handled the request and sent the data back." },
  201: { title: "Created", backend: "The backend saved the new item." },
  202: { title: "Accepted", backend: "The backend queued the work; it may not be finished yet." },
  204: { title: "No content", backend: "It worked, and there is no body to send back.", front: "Don't try to parse a JSON body from this response." },
  206: { title: "Partial content", backend: "Part of a file was sent (range request), usually video or audio." },
  301: { title: "Moved permanently", backend: "The resource lives at a new URL for good.", front: "Update the URL in your code or environment file." },
  302: { title: "Found (redirect)", backend: "The backend sent you to another URL, often a login page.", front: "If an API call redirects, the session may have expired.", back: "APIs usually should return 401 instead of redirecting to a login page." },
  304: { title: "Not modified", backend: "Nothing changed since the last download, so the browser used its cached copy." },
  307: { title: "Temporary redirect", backend: "Try the same request at another URL (method and body are kept)." },
  308: { title: "Permanent redirect", backend: "The endpoint moved for good (method and body are kept)." },
  400: { title: "Bad request", backend: "The backend couldn't understand the request: missing field, wrong type or malformed JSON.", front: "Compare the Payload tab with what the API expects. Check Content-Type is application/json.", back: "Request validation rules and the DTO for this endpoint. The response body usually names the field." },
  401: { title: "Unauthorized", backend: "You didn't prove who you are: the token is missing, expired or malformed.", front: "Check the user is logged in and that your interceptor adds the token header to this URL.", back: "Auth middleware on this route, token expiry, and the header name it expects." },
  403: { title: "Forbidden", backend: "The backend knows who you are, but this user isn't allowed to do this.", front: "Hide or disable the action for users without the role.", back: "Role or permission checks for this route, and the user's roles." },
  404: { title: "Not found", backend: "There's nothing at this URL: wrong route, wrong ID, or the item was deleted.", front: "Compare the URL with the API docs: base URL, path, plural vs singular, and the ID you passed.", back: "That the route is registered and the item with this ID exists." },
  405: { title: "Method not allowed", backend: "The URL exists but doesn't accept this HTTP method.", front: "Use the method the API expects (GET, POST, PUT, PATCH or DELETE).", back: "Which methods the route is registered for." },
  406: { title: "Not acceptable", backend: "The backend can't send the format you asked for in the Accept header." },
  408: { title: "Request timeout", backend: "The backend waited too long for the request to arrive.", front: "Large uploads or a slow network." },
  409: { title: "Conflict", backend: "The request clashes with the current data: duplicate item, or someone changed it first.", front: "Reload the data and retry, or show the user the conflict.", back: "Unique constraints and version checks." },
  410: { title: "Gone", backend: "This resource was removed on purpose and won't come back." },
  413: { title: "Payload too large", backend: "The request body is bigger than the backend allows.", front: "Compress or resize the file before uploading.", back: "Body size limits in the server and any proxy." },
  415: { title: "Unsupported media type", backend: "The backend doesn't accept this Content-Type.", front: "Send JSON with Content-Type: application/json, or FormData for files." },
  422: { title: "Unprocessable content", backend: "The data is well formed but fails a validation rule.", front: "The Response tab usually lists which fields failed. Show those messages in the form.", back: "The validation rules for this endpoint." },
  429: { title: "Too many requests", backend: "You hit the rate limit.", front: "Look for duplicate or looping calls. Debounce search inputs.", back: "Rate limit settings for this route." },
  500: { title: "Internal server error", backend: "The backend code crashed while handling the request. The request itself may be fine.", front: "Check the payload for unexpected values (null, empty string, wrong ID) that could trigger the bug.", back: "The server logs at this time: there's an exception with a stack trace." },
  501: { title: "Not implemented", backend: "The backend doesn't support this feature yet." },
  502: { title: "Bad gateway", backend: "A proxy or gateway couldn't get a valid answer from the real server.", front: "If you use a dev proxy (proxy.conf.json), check its target.", back: "Whether the API process is running, and the proxy configuration." },
  503: { title: "Service unavailable", backend: "The backend is down, overloaded or in maintenance.", back: "Server health, deploys in progress, and resource limits." },
  504: { title: "Gateway timeout", backend: "A proxy gave up waiting for the backend to answer.", front: "Request less data (pagination, filters).", back: "Slow queries or calls to other services on this route." }
};
var CLASS_FALLBACK = {
  2: { title: "Success", backend: "The backend handled the request." },
  3: { title: "Redirect", backend: "The backend pointed the browser somewhere else." },
  4: { title: "Client error", backend: "The backend rejected the request as wrong in some way.", front: "Check the URL, payload and headers.", back: "The response body and the route's checks." },
  5: { title: "Server error", backend: "The backend failed while handling the request.", back: "The server logs at this time." }
};
var FAILED = { title: "Never reached the backend", backend: "No response came back: CORS, the server is down, DNS, offline, or an ad blocker.", front: "Open the browser console for a CORS message. Check the API URL and that you're online.", back: "That the server is running and sends Access-Control-Allow-Origin for your dev origin." };
var ABORTED = { title: "Cancelled", backend: "The page cancelled the request before the backend answered.", front: "Usually switchMap cancelling an older request, or a component destroyed mid-request. Normally harmless." };
function meaning(status, statusText) {
  if (statusText === "aborted") return ABORTED;
  if (status === 0) return FAILED;
  if (status == null) return null;
  return CODES[status] ?? CLASS_FALLBACK[String(status)[0] ?? ""] ?? { title: `Status ${status}`, backend: "" };
}
var SHORT = {
  200: "Backend sent the data",
  201: "Saved",
  202: "Queued",
  204: "Done, no body",
  206: "Part of a file",
  301: "Moved for good",
  302: "Redirected",
  304: "Served from cache",
  307: "Redirected",
  308: "Moved for good",
  400: "Request data is wrong",
  401: "Not logged in or token expired",
  403: "Not allowed for this user",
  404: "Wrong URL or ID",
  405: "Wrong HTTP method",
  408: "Request too slow",
  409: "Clashes with current data",
  413: "Upload too large",
  415: "Wrong Content-Type",
  422: "Failed validation",
  429: "Rate limited",
  500: "Backend code crashed",
  502: "Proxy got no answer",
  503: "Backend down",
  504: "Backend too slow",
  failed: "Never reached the backend",
  aborted: "Cancelled by the page"
};

// src/shared/url.ts
var readableUrl = (url) => url.replace(/(?:%[89a-f][\da-f])+/gi, (m) => {
  try {
    const s = decodeURIComponent(m);
    return /[\p{C}\p{Z}]/u.test(s) ? m : s;
  } catch {
    return m;
  }
});

// src/shared/schema.ts
var ISO = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$/;
var BUILT_IN = /* @__PURE__ */ new Set(["Array", "Boolean", "Date", "Error", "Function", "Map", "Number", "Object", "Promise", "Record", "Set", "String", "Symbol"]);
var pascal = (s) => {
  const p = s.replace(/[^A-Za-z0-9]+/g, " ").trim().split(" ").filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("");
  return /^\d/.test(p) ? `_${p}` : BUILT_IN.has(p) ? `${p}Data` : p || "Item";
};
var singular = (s) => /ies$/.test(s) ? s.replace(/ies$/, "y") : /(ss|x|ch|sh|tus)es$/.test(s) ? s.slice(0, -2) : /(ss|us)$/.test(s) ? s : s.replace(/s$/, "");
var validKey = (k) => /^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k);
function shapeOf(v) {
  if (v === null) return { kind: "null" };
  if (Array.isArray(v)) {
    const items = v.map(shapeOf);
    return { kind: "array", item: items.length ? items.reduce(merge) : { kind: "unknown" } };
  }
  switch (typeof v) {
    case "string":
      return { kind: ISO.test(v) && v.length > 9 ? "date" : "string" };
    case "number":
      return { kind: "number" };
    case "boolean":
      return { kind: "boolean" };
    case "object": {
      const props = /* @__PURE__ */ new Map();
      for (const [k, x] of Object.entries(v)) props.set(k, { shape: shapeOf(x), optional: false });
      return { kind: "object", props };
    }
    default:
      return { kind: "unknown" };
  }
}
var members = (s) => s.kind === "union" ? s.of : [s];
var stringy = (k) => k === "string" || k === "date";
function merge(a, b) {
  const out = [];
  for (const m of [...members(a), ...members(b)]) {
    const i = out.findIndex((x) => x.kind === m.kind || stringy(x.kind) && stringy(m.kind));
    const same = out[i];
    if (!same) {
      out.push(m);
      continue;
    }
    if (same.kind === "date" && m.kind === "string") out[i] = { kind: "string" };
    else if (same.kind === "array" && m.kind === "array") out[i] = { kind: "array", item: merge(same.item, m.item) };
    else if (same.kind === "object" && m.kind === "object") {
      const props = new Map(same.props);
      for (const [k, p] of m.props) {
        const q = props.get(k);
        props.set(k, q ? { shape: merge(q.shape, p.shape), optional: q.optional || p.optional } : { shape: p.shape, optional: true });
      }
      for (const [k, q] of props) if (!m.props.has(k)) props.set(k, { ...q, optional: true });
      out[i] = { kind: "object", props };
    }
  }
  const known = out.filter((m) => m.kind !== "unknown");
  if (!known.length) return { kind: "unknown" };
  return known.length === 1 && known[0] ? known[0] : { kind: "union", of: known };
}
function toTypeScript(value, rootName = "Response", { dates: dates2 = "string", exportKw = true } = {}) {
  const decls = [];
  const used = /* @__PURE__ */ new Set();
  const uniq = (n) => {
    let x = n, i = 2;
    while (used.has(x)) x = n + i++;
    used.add(x);
    return x;
  };
  const ex = exportKw ? "export " : "";
  function typeOf(s, hint) {
    switch (s.kind) {
      case "date":
        return dates2 === "Date" ? "Date" : "string";
      case "array": {
        const one = singular(hint);
        const t = typeOf(s.item, pascal(one) === pascal(hint) ? `${hint}Item` : one);
        return /[|&]/.test(t) && !t.startsWith("(") ? `(${t})[]` : `${t}[]`;
      }
      case "object":
        return declare(s.props, hint);
      case "union": {
        const parts = [...new Set(s.of.filter((m) => m.kind !== "null").map((m) => typeOf(m, hint)))];
        if (s.of.some((m) => m.kind === "null")) parts.push("null");
        return parts.join(" | ");
      }
      default:
        return s.kind;
    }
  }
  function declare(props, hint) {
    if (!props.size) return "Record<string, unknown>";
    const name = uniq(pascal(hint));
    const idx = decls.push(null) - 1;
    const lines = [...props].map(([k, p]) => `  ${validKey(k)}${p.optional ? "?" : ""}: ${typeOf(p.shape, k)};`);
    decls[idx] = `${ex}interface ${name} {
${lines.join("\n")}
}`;
    return name;
  }
  const root = shapeOf(value);
  if (root.kind !== "object") used.add(pascal(rootName));
  const top = typeOf(root, rootName);
  const body = decls.filter((d) => d !== null).join("\n\n");
  if (root.kind === "object" && top !== "Record<string, unknown>") return body;
  return `${ex}type ${pascal(rootName)} = ${top};${body ? `

${body}` : ""}`;
}
function suggestName(url) {
  let segments2;
  try {
    segments2 = new URL(url).pathname.split("/");
  } catch {
    return "Response";
  }
  const isId = (s) => /^\d+$/.test(s) || /^[\da-f]{16,}$/i.test(s) || /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(s);
  const last2 = segments2.filter((s) => s && !isId(s) && !/^v\d+$/.test(s) && s !== "api").at(-1)?.replace(/%[\da-f]{2}/gi, " ") ?? "";
  const words = last2.replace(/\.\w+$/, "").split(/[^A-Za-z0-9]+/).filter(Boolean);
  return words.map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join("") || "Response";
}
function angularService({ method, url, hasBody, rootName }) {
  const m = method.toLowerCase();
  const name = pascal(rootName);
  let path = url;
  let base3 = "";
  try {
    const u = new URL(url);
    path = u.pathname + u.search;
    base3 = u.origin;
  } catch {
  }
  path = path.replace(/[`\\]|\$\{/g, "\\$&");
  const call = hasBody && m !== "delete" ? `this.http.${m}<${name}>(\`\${this.base}${path}\`, body)` : `this.http.${m}<${name}>(\`\${this.base}${path}\`)`;
  return `import { inject, Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';

@Injectable({ providedIn: 'root' })
export class ${name}Api {
  private readonly http = inject(HttpClient);
  private readonly base = '${base3}';

  ${m}${name}(${hasBody ? "body: unknown" : ""}) {
    return ${call};
  }
}`;
}

// src/panel/features/network/types.ts
var names = /* @__PURE__ */ new Map();
var dates = "string";
var text = (n) => n.resBody?.text ?? "";
var hasTypes = (n) => /^\s*[[{]/.test(text(n));
function generate(n) {
  let value;
  try {
    value = JSON.parse(text(n));
  } catch {
    return null;
  }
  const rootName = names.get(n.id) || suggestName(n.url);
  return {
    ts: toTypeScript(value, rootName, { dates }),
    svc: angularService({ method: n.method, url: n.url, hasBody: !!n.reqBody?.text, rootName })
  };
}
function typesHtml(n) {
  const g = generate(n);
  if (!g) return `<p class="note">${n.resBody?.truncated ? "This response is over 200 KB, so only its start was kept. Types need the whole response." : "This response is not valid JSON."}</p>`;
  const block = (title, kind, code) => `
    <div class="code-head"><span>${title}</span><span><button type="button" class="btn small" data-copy-types="${kind}">Copy</button><span role="status" class="saved"></span></span></div>
    <pre class="ty-code" data-types="${kind}">${esc(code)}</pre>`;
  return `<div class="ty-line">
      <label for="ty-name">Name</label><input id="ty-name" type="text" value="${esc(names.get(n.id) ?? suggestName(n.url))}" spellcheck="false" autocomplete="off">
      <label for="ty-dates">Dates</label><select id="ty-dates">${["string", "Date"].map((d) => `<option${d === dates ? " selected" : ""}>${d}</option>`).join("")}</select></div>
    ${block("Interfaces", "ts", g.ts)}
    ${block("Angular service", "svc", g.svc)}
    <p class="note">Fields missing from some array items are optional. Check <code>null</code> and union types against your API contract.</p>`;
}
var clear2 = () => names.clear();
function init3(root, current) {
  const refresh2 = (n) => {
    const g = generate(n);
    if (!g || !$maybe("#ty-name", root)) return;
    $('[data-types="ts"]', root).textContent = g.ts;
    $('[data-types="svc"]', root).textContent = g.svc;
  };
  root.addEventListener("input", (e) => {
    const n = current();
    if (!n || !(e.target instanceof HTMLInputElement) || e.target.id !== "ty-name") return;
    names.set(n.id, e.target.value.trim());
    refresh2(n);
  });
  root.addEventListener("change", (e) => {
    const n = current();
    if (!n || !(e.target instanceof HTMLSelectElement) || e.target.id !== "ty-dates") return;
    dates = e.target.value === "Date" ? "Date" : "string";
    refresh2(n);
  });
  root.addEventListener("click", (e) => {
    const b = closest(e, "[data-copy-types]");
    const n = current();
    const g = b && n ? generate(n) : null;
    if (b && g) void copyText(b, b.dataset.copyTypes === "ts" ? g.ts : g.svc);
  });
}

// src/panel/features/network/network.ts
var urlOf = (u) => {
  try {
    return new URL(u);
  } catch {
    return null;
  }
};
var headerVal = (list2, name) => list2?.find(([k]) => k.toLowerCase() === name)?.[1] ?? "";
var isJsonResponse = (n) => /json/.test(headerVal(n.resHeaders, "content-type")) || /^\s*[[{]/.test(n.resBody?.text ?? "");
var isLocal = (host) => host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host.endsWith(".localhost") || host.endsWith(".test");
var TRACKERS = /(^|\.)(google-analytics|googletagmanager|googleadservices|doubleclick|googlesyndication|clarity|hotjar|facebook|fbcdn|linkedin|licdn|twitter|ads-twitter|tiktok|snapchat|pinterest|segment|mixpanel|amplitude|heap|fullstory|logrocket|sentry|datadoghq|newrelic|nr-data|bugsnag|intercom|hubspot|hs-analytics|hsforms|zdassets|crisp|tawk|cloudflareinsights|posthog)\./i;
var looksLikeApiRequest = (n) => !!authHeader(n) || /json/.test(headerVal(n.reqHeaders, "content-type")) || /^\s*[[{]/.test(n.reqBody?.text ?? "");
var backendHosts = /* @__PURE__ */ new Set();
function computeBackendHosts() {
  const pageOrigin = urlOf(S.tabUrl)?.origin;
  const counts = /* @__PURE__ */ new Map();
  for (const n of S.net.values()) {
    const u = urlOf(n.url);
    if (!u || u.origin === pageOrigin || TRACKERS.test(u.hostname)) continue;
    if (isJsonResponse(n) || authHeader(n)) counts.set(u.host, (counts.get(u.host) ?? 0) + 1);
  }
  const top = Math.max(0, ...counts.values());
  backendHosts = new Set([...counts].filter(([, c]) => c >= Math.max(1, top * 0.3)).map(([h]) => h));
}
var scope = "api";
var fellBack = false;
function isBackendCall(n) {
  if (n.kind === "transfer") return true;
  if (scope !== "api") return true;
  const u = urlOf(n.url);
  if (!u || !/^https?:$/.test(u.protocol)) return false;
  if (u.origin === urlOf(S.tabUrl)?.origin) {
    return !/\.[a-z0-9]{2,5}$/i.test(u.pathname);
  }
  if (TRACKERS.test(u.hostname)) return false;
  if (backendHosts.has(u.host)) return true;
  const page = urlOf(S.tabUrl);
  if (page && isLocal(u.hostname) && isLocal(page.hostname)) return true;
  const unresolved = n.status == null || n.status === 0 || n.status >= 400;
  return unresolved && (looksLikeApiRequest(n) || backendHosts.size === 0);
}
function statusClass(n) {
  if (n.statusText === "aborted") return "aborted";
  if (n.status == null) return "pending";
  if (n.status === 0) return "failed";
  if (n.status >= 500) return "5xx";
  if (n.status >= 400) return "4xx";
  if (n.status >= 300) return "3xx";
  return "2xx";
}
var AUTH_HEADERS = ["authorization", "token", "x-auth-token", "x-access-token", "x-api-key"];
var authHeader = (n) => n.reqHeaders.find(([k]) => AUTH_HEADERS.includes(k.toLowerCase()))?.[0];
function problems(n, dupCount = 0) {
  const out = [];
  const add2 = (level, label, hint) => {
    out.push({ level, label, hint });
  };
  const s = n.status;
  if (n.statusText === "aborted") add2("info", "Cancelled", "The request was aborted before it finished. Often switchMap cancelling an older request, or a component destroyed mid-request. Usually harmless.");
  else if (s === 0) add2("error", "Blocked or offline", "No response reached the page: CORS, DNS, a refused connection, or an ad blocker. A CORS problem shows its own message in the browser console.");
  else if (s === 401) {
    const h = authHeader(n);
    add2("error", "Not authenticated", h ? `The ${h} header was sent but rejected: the token is probably expired or invalid.` : "No auth header (Authorization or token) was sent with this request. Check that your HTTP interceptor adds it for this URL, and that the user is logged in.");
  } else if (s === 403) add2("error", "Forbidden", "The server knows who you are but refuses this action.");
  else if (s === 404) add2("error", "Not found", "Compare the URL with the API docs and your environment base URL.");
  else if (s === 405) add2("error", "Method not allowed", `The endpoint exists but doesn't accept ${n.method}.`);
  else if (s === 400 || s === 422) add2("error", "Rejected input", "The server didn't accept the request data. The Response tab usually says which field.");
  else if (s === 408 || s === 504) add2("error", "Timed out", "The server or a gateway gave up waiting.");
  else if (s === 429) {
    const ra = headerVal(n.resHeaders, "retry-after");
    add2("warn", "Rate limited", `Too many requests.${ra ? ` Retry after ${ra} s.` : ""}`);
  } else if (s != null && s >= 500) add2("error", "Server error", "The request may be fine: check the server logs and the Response tab.");
  else if (s != null && s >= 400) add2("error", `Client error ${s}`, "The server rejected the request.");
  const body = n.resBody?.text ?? "";
  const ct = headerVal(n.resHeaders, "content-type");
  if (s != null && s >= 200 && s < 300 && (/html/.test(ct) || /^\s*<(!doctype|html)/i.test(body))) {
    add2("error", "HTML instead of JSON", "The API returned an HTML page, usually the dev server's index.html fallback. The API URL is probably wrong, or the dev proxy isn't set up.");
  }
  const dur = n.end && n.start ? n.end - n.start : null;
  if (dur != null && dur > 1e3) add2("warn", "Slow", `Took ${fmtMs(dur)}.`);
  if ((n.size ?? 0) > 1024 * 1024) add2("warn", "Large", `${fmtSize(n.size)}. Consider pagination or smaller responses.`);
  if (dupCount > 1) add2("warn", `Duplicate \xD7${dupCount}`, "The same request was made several times within 1 second. Check for a double subscribe (async pipe and subscribe on the same observable) or a missing shareReplay.");
  return out;
}
var siteCache = /* @__PURE__ */ new Map();
function callSite(n) {
  const hit = siteCache.get(n.initiator);
  if (hit) return hit;
  const p = mapStack(n.initiator, 400).then((frames) => {
    const app = frames.filter(isAppFrame);
    const at = app[0] ?? null;
    const from = app.find((f) => f.orig.file !== at?.orig.file) ?? null;
    return { at, from };
  }).catch(() => ({ at: null, from: null }));
  siteCache.set(n.initiator, p);
  return p;
}
var base2 = (file) => file.split("/").pop() ?? file;
var defCache = /* @__PURE__ */ new Map();
function definitionsOf(n) {
  const key = `${n.method} ${n.url}`;
  const hit = defCache.get(key);
  if (hit) return hit;
  const p = projectSources().then((sources) => findDefinitions(sources, n.method, n.url)).catch(() => []);
  defCache.set(key, p);
  void p.then((d) => {
    if (!d.length) defCache.delete(key);
  });
  return p;
}
function siteHtml(site) {
  if (!site.at) return '<span class="site none">Started by Angular (no line of your code on the stack)</span>';
  const { at, from } = site;
  return `<span class="site">${fileLink(at.orig.file, at.orig.line, at.orig.col, `${base2(at.orig.file)}:${at.orig.line}`)}${from ? ` <span class="dim">from</span> ${fileLink(from.orig.file, from.orig.line, from.orig.col, `${base2(from.orig.file)}:${from.orig.line}`)}` : ""}</span>`;
}
var rows = /* @__PURE__ */ new Map();
var selectedId = null;
var dupCounts = /* @__PURE__ */ new Map();
var nameOf = (url) => {
  const u = urlOf(url);
  if (!u) return url;
  const lastSeg = u.pathname.split("/").filter(Boolean).pop() ?? u.host;
  return readableUrl(lastSeg) + readableUrl(u.search).slice(0, 30);
};
var pathOf2 = (url) => {
  const u = urlOf(url);
  return u ? u.host + readableUrl(u.pathname) : url;
};
var isTransfer = (n) => n.kind === "transfer";
function rowHtml2(n) {
  const sc = statusClass(n);
  const tag = problems(n, dupCounts.get(n.id)).find((p) => p.level !== "info");
  const dur = n.end ? n.end - n.start : null;
  const status = n.status == null ? "\u2026" : n.status || (sc === "aborted" ? "\xD7" : "ERR");
  const why = SHORT[n.statusText === "aborted" ? "aborted" : n.status === 0 ? "failed" : String(n.status ?? "")] ?? "";
  const site = isTransfer(n) ? '<span class="site none">Fetched on the server while rendering, replayed from the transfer cache</span>' : '<span class="site loading">Finding the call site\u2026</span>';
  return `
    <td class="c-name">
      <button type="button" class="row-open" title="${esc(n.url)}"><span class="nm"><b class="meth m-${esc(n.method.toLowerCase())}">${esc(n.method)}</b> ${esc(nameOf(n.url))}</span><span class="host">${esc(pathOf2(n.url))}</span></button>
      ${isTransfer(n) ? '<span class="tag info" title="Angular fetched this on the server during SSR; the browser made no request">server</span>' : ""}
      ${tag ? `<span class="tag ${tag.level}">${esc(tag.label)}</span>` : ""}
      <div class="site-line">${site}</div>
    </td>
    <td class="c-status"><span class="st ${sc}"${why ? ` title="${esc(why)}"` : ""}>${status}</span></td>
    <td class="c-time">${fmtMs(dur)}</td>
    <td class="c-size">${fmtSize(n.size)}</td>`;
}
function ensureRow(n) {
  let tr = rows.get(n.id);
  if (!tr) {
    tr = document.createElement("tr");
    tr.dataset.id = n.id;
    rows.set(n.id, tr);
    $("#net-rows").append(tr);
  }
  tr.className = `net-row st-${statusClass(n)}${problems(n, dupCounts.get(n.id)).some((p) => p.level === "error") ? " problem" : ""}`;
  tr.innerHTML = rowHtml2(n);
  const row = tr;
  if (isTransfer(n)) return;
  void callSite(n).then(async (site) => {
    const all = site.at ? [] : await definitionsOf(n);
    const written = all[0];
    const line = row.querySelector(".site-line");
    if (line && row.dataset.id === n.id) {
      line.innerHTML = written ? `<span class="site">${fileLink(written.file, written.line, 1, `${base2(written.file)}:${written.line}`)} <span class="dim">${all.length > 1 ? `1 of ${all.length} matches by URL` : "matched by URL"}</span></span>` : siteHtml(site);
    }
  });
}
var MAX_CALLS = 600;
function dropOldest() {
  for (const id of S.net.keys()) {
    if (S.net.size <= MAX_CALLS) return;
    if (id === selectedId) closeDetail();
    S.net.delete(id);
    rows.get(id)?.remove();
    rows.delete(id);
  }
}
function upsert2(n) {
  dropOldest();
  if (rows.has(n.id)) {
    ensureRow(n);
    if (selectedId === n.id) void renderDetail(n.id, true);
  }
  scheduleRefresh();
}
function syncRows() {
  computeBackendHosts();
  fellBack = scope === "api" && S.net.size > 0 && ![...S.net.values()].some(isBackendCall);
  const show = (n) => fellBack || isBackendCall(n);
  for (const n of S.net.values()) {
    const row = rows.get(n.id);
    if (show(n) && !row) ensureRow(n);
    else if (!show(n) && row) {
      row.remove();
      rows.delete(n.id);
      if (selectedId === n.id) closeDetail();
    }
  }
}
function clear3() {
  S.net.clear();
  defCache.clear();
  siteCache.clear();
  clear2();
  dupCounts.clear();
  for (const tr of rows.values()) tr.remove();
  rows.clear();
  if (selectedId) closeDetail();
  scheduleRefresh();
}
var apiCalls = () => [...S.net.values()].filter((n) => rows.has(n.id));
function computeDups() {
  const groups = /* @__PURE__ */ new Map();
  for (const n of apiCalls()) {
    const k = `${n.method} ${n.url}`;
    const g = groups.get(k) ?? [];
    g.push(n);
    groups.set(k, g);
  }
  const next = /* @__PURE__ */ new Map();
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    g.sort((a, b) => a.start - b.start);
    const burst = g.filter((n, i) => {
      const prev = g[i - 1], after = g[i + 1];
      return !!prev && n.start - prev.start < 1e3 || !!after && after.start - n.start < 1e3;
    });
    for (const n of burst) next.set(n.id, burst.length);
  }
  const changed = [.../* @__PURE__ */ new Set([...next.keys(), ...dupCounts.keys()])].filter((id) => next.get(id) !== dupCounts.get(id));
  dupCounts = next;
  for (const id of changed) {
    const n = S.net.get(id);
    if (n) ensureRow(n);
  }
}
var isProblem = (n) => ["4xx", "5xx", "failed"].includes(statusClass(n)) || problems(n, dupCounts.get(n.id)).some((p) => p.level !== "info");
function matches(n) {
  if (scope === "problems" && !isProblem(n)) return false;
  const q = input("#net-q").value.trim().toLowerCase();
  if (q) {
    const site = rows.get(n.id)?.querySelector(".site-line")?.textContent ?? "";
    if (!`${n.method} ${n.url} ${n.status ?? ""} ${site}`.toLowerCase().includes(q)) return false;
  }
  return true;
}
var raf = 0;
function scheduleRefresh() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(refresh);
}
function refresh() {
  syncRows();
  computeDups();
  const all = apiCalls();
  const visible = all.filter(matches);
  const visibleIds = new Set(visible.map((n) => n.id));
  visible.sort((a, b) => b.start - a.start);
  const tbody = $("#net-rows");
  for (const [id, tr] of rows) tr.hidden = !visibleIds.has(id);
  let prev = null;
  for (const n of visible) {
    const tr = rows.get(n.id);
    if (!tr) continue;
    const want = prev ? prev.nextElementSibling : tbody.firstElementChild;
    if (want !== tr) {
      if (prev) prev.after(tr);
      else tbody.prepend(tr);
    }
    prev = tr;
  }
  const note = scope === "problems" ? `Showing failed calls only. <button type="button" class="link" data-act="show-api">Show all API calls</button>` : fellBack ? "None of these calls matched your backend, so every call is listed. Set an API base URL in Settings to narrow it down." : "";
  $("#net-summary").innerHTML = note;
  $("#net-summary").hidden = !note;
  $("#net-empty").hidden = all.length > 0;
  $("#net-empty").innerHTML = emptyText();
  $("#net-nomatch").hidden = !(all.length && !visible.length);
  emit("counts");
}
function emptyText() {
  const fw = S.framework;
  const mode = fw?.render ?? "csr";
  if (mode === "csr" || !fw?.name) {
    return "No calls captured yet. Source Lens records from the moment the page starts, so reload the app if you opened the panel later. Calls show up here with the line of code that made each one.";
  }
  const what = mode === "ssg" ? "prerendered on the server (SSG)" : mode === "ssr" ? "rendered on the server (SSR)" : "rendered on the server";
  return `<b>Nothing to capture: this page was ${what}.</b>
    Its data was fetched while the server rendered the HTML${fw.hydrated ? ", and the browser only hydrated what came back" : ""}, so no request left the browser.
    Angular ships those responses in its transfer cache and they are listed here as <span class="tag info">server</span> rows \u2014 none were found in this page,
    which means the transfer cache is off, the data is resolved server-side only, or the page was served from a cache.
    <b>Navigate inside the app</b> (a route change runs HttpClient in the browser) to see client-side calls.`;
}
var isDetailTab = (v) => v === "initiator" || v === "request" || v === "response" || v === "types";
var detailTab = "request";
function prettyBody(b, headers) {
  if (!b) return '<p class="note">No body.</p>';
  if (!b.text) return `<p class="note">${esc(b.note ?? "Empty body.")}</p>`;
  let text2 = b.text;
  if (/json/.test(headerVal(headers, "content-type")) || /^\s*[[{]/.test(text2)) {
    try {
      text2 = JSON.stringify(JSON.parse(text2), null, 2);
    } catch {
    }
  }
  return `<pre class="body-pre">${esc(text2)}</pre>${b.truncated ? '<p class="note">Truncated at 200 KB.</p>' : ""}`;
}
var headerList = (list2) => list2?.length ? `<dl class="kv">${list2.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>` : '<p class="note">None captured.</p>';
function parsedJson(n) {
  const t = n.resBody?.text;
  if (!t || !/^\s*[[{]/.test(t)) return null;
  try {
    return { value: JSON.parse(t) };
  } catch {
    return null;
  }
}
function serverMessage(n) {
  if (!(n.status != null && n.status >= 400)) return "";
  const j = parsedJson(n)?.value;
  if (j && typeof j === "object" && !Array.isArray(j)) {
    const o = j;
    const err = o.error;
    const nested = err && typeof err === "object" ? err.message : void 0;
    const pick = o.message ?? nested ?? err ?? o.detail ?? o.title ?? o.msg ?? o.errors;
    if (pick != null) return typeof pick === "string" ? pick : JSON.stringify(pick).slice(0, 300);
  }
  const t = n.resBody?.text?.trim();
  if (!t) return "";
  if (t.startsWith("<")) {
    const m = /<pre[^>]*>([\s\S]{1,300}?)<\/pre>/i.exec(t) ?? /<h1[^>]*>([\s\S]{1,200}?)<\/h1>/i.exec(t) ?? /<title>([\s\S]{1,200}?)<\/title>/i.exec(t);
    return m?.[1] ? m[1].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() : "";
  }
  return t.length < 200 && !/^(\{\s*\}|\[\s*\])$/.test(t) ? t : "";
}
async function meaningHtml(n) {
  const m = meaning(n.status, n.statusText);
  if (!m) return "";
  const probs = problems(n, dupCounts.get(n.id));
  const sc = statusClass(n);
  const tone = sc === "4xx" ? "warn" : sc === "5xx" || sc === "failed" ? "error" : sc === "2xx" && !probs.some((p) => p.level === "error") ? "ok" : "info";
  const s = n.status ?? -1;
  const specific = s === 401 || s === 0 || s === 405 || s === 429 || sc === "aborted";
  const fromStatus = (s >= 400 || s === 0 || sc === "aborted") && probs.length ? probs[0] : null;
  const front = probs.filter((p) => (p !== fromStatus || specific) && (p.level !== "info" || sc === "aborted"));
  const msg = serverMessage(n);
  const site = await callSite(n);
  const ah = authHeader(n);
  const sent = isTransfer(n) ? "Sent by the server" : ah ? `Sent with ${ah} header` : "Sent without auth header";
  const resp = n.status == null ? "Waiting\u2026" : n.status === 0 ? "No response" : `${n.status} ${m.title}`;
  const before = [...S.errors.values()].filter((e) => e.kind !== "http" && e.kind !== "warn" && e.first <= n.start && n.start - e.first < 3e3);
  const isOk = tone === "ok";
  const quiet = isOk && !front.length && !msg && !before.length;
  const frontBox = front.length || !isOk && m.front ? `<div class="box"><h3>Check in the front end</h3>${front.map((p) => `<p><strong>${esc(p.label)}.</strong> ${esc(p.hint)}</p>`).join("")}${!isOk && m.front && !(specific && fromStatus) ? `<p>${esc(m.front)}</p>` : ""}</div>` : "";
  return `
    <ol class="facts-strip" aria-label="What happened">
      <li>${isTransfer(n) ? "Server render" : site.at ? esc(`${base2(site.at.orig.file)}:${site.at.orig.line}`) : "Started by Angular"}</li>
      <li class="${!ah && !isTransfer(n) && n.status === 401 ? "f-warn" : ""}">${esc(sent)}</li>
      <li class="f-${tone}">${esc(resp)}</li>
    </ol>
    ${quiet ? "" : `<div class="meaning ${tone}">
      <p class="m-title"><span class="st pill ${sc}">${n.status ?? "\u2026"}</span> ${esc(m.title)}</p>
      <h3>What the backend is saying</h3>
      <p>${esc(m.backend)}</p>
      ${msg ? `<p class="server-msg"><span>Server message</span> <code>${esc(msg)}</code></p>` : ""}
    </div>`}
    ${frontBox}
    ${!isOk && m.back ? `<div class="box"><h3>Check in the backend</h3><p>${esc(m.back)}</p></div>` : ""}
    ${before.length ? `<div class="box related"><h3>JS errors just before this request</h3>${before.map((e) => `<button type="button" class="link" data-err-key="${esc(e.key)}">${esc(e.message.slice(0, 90))}</button> <span class="note">${fmtMs(n.start - e.first)} earlier</span>`).join("<br>")}</div>` : ""}`;
}
function tabsFor(n) {
  const tabs = isTransfer(n) ? [] : [["initiator", "Code"]];
  tabs.push(["request", "Request"], ["response", "Response"]);
  if (hasTypes(n)) tabs.push(["types", "Types"]);
  return tabs;
}
async function tabBody(n, tab) {
  const dur = n.end ? n.end - n.start : null;
  switch (tab) {
    case "request": {
      const first = Math.min(...apiCalls().map((x) => x.start));
      return `
        <dl class="kv">
          <dt>URL</dt><dd>${esc(n.url)}</dd>
          <dt>Method</dt><dd>${esc(n.method)}</dd>
          <dt>Status</dt><dd><span class="st ${statusClass(n)}">${n.status ?? "\u2013"}</span> ${esc(n.statusText ?? "")}${n.error ? ` ${esc(n.error)}` : ""}</dd>
          <dt>Sent with</dt><dd>${isTransfer(n) ? "Fetched by the server during rendering, then replayed from Angular's transfer cache \u2014 the browser made no request" : n.kind === "xhr" ? "XMLHttpRequest (HttpClient)" : "fetch"}</dd>
          <dt>Started</dt><dd>${fmtMs(n.start - first)} after the first call</dd>
          <dt>Took</dt><dd>${fmtMs(dur)}${n.size ? ` \xB7 ${fmtSize(n.size)}` : ""}</dd>
        </dl>
        ${n.reqBody ? `<h4>Body sent</h4>${prettyBody(n.reqBody, n.reqHeaders)}` : ""}
        <h4>Request headers</h4>${headerList(n.reqHeaders)}`;
    }
    case "response": {
      if (n.status == null) return '<p class="note">Waiting for the response\u2026</p>';
      const j = parsedJson(n);
      return `
        ${j ? `<div class="json">${jsonTree(j.value)}</div>` : `
        <input type="search" class="find" placeholder="Find in response" aria-label="Find in response">
        ${prettyBody(n.resBody, n.resHeaders)}`}
        <h4>Response headers</h4>${headerList(n.resHeaders)}`;
    }
    case "types":
      return typesHtml(n);
    case "initiator":
      return codeTab(n);
  }
}
var MAX_FILES = 8;
async function codeTab(n) {
  const frames = (await mapStack(n.initiator, 400)).filter(isAppFrame);
  const seen2 = /* @__PURE__ */ new Set();
  const picks = frames.filter((f) => !seen2.has(f.orig.file) && !!seen2.add(f.orig.file)).slice(0, MAX_FILES);
  const blocks = await Promise.all(picks.map((f, i) => codeBlock(f.orig.file, f.orig.line, { tone: "focus", label: `${i === 0 ? "Called in" : "Triggered by"} ${f.orig.file}:${f.orig.line}` })));
  const written = (await definitionsOf(n)).filter((d) => !frames.some((f) => f.orig.file === d.file && f.orig.line === d.line));
  const label = written.length > 1 ? "Possibly written in" : "Written in";
  const defs = await Promise.all(written.map((d) => codeBlock(d.file, d.line, { after: 6, label: `${label} ${d.file}:${d.line}` })));
  const why = defs.length ? '<p class="note">Found by matching the method and URL in your sources, not by tracing the call.</p>' : "";
  const none = frames.length ? "" : '<p class="note">No line in your code is on the call stack. The request was started by Angular itself, for example an <code>httpResource</code>, <code>resource</code> or <code>effect</code> reacting to a signal. Look for the signal or input that feeds it.</p>';
  return `${none}${blocks.join("")}${why}${defs.join("")}${nearbyHtml(n)}`;
}
function nearbyHtml(n) {
  const { after, before } = nearbyCalls(n, apiCalls().filter((x) => !isTransfer(x)));
  const list2 = (title, calls, gap) => calls.length ? `<div class="box related"><h3>${title}</h3>${calls.map((x) => `<p><button type="button" class="link" data-req="${esc(x.id)}">${esc(x.method)} ${esc(nameOf(x.url))}</button> <span class="note">${fmtMs(Math.max(0, gap(x)))} later</span></p>`).join("")}<p class="note">Linked by timing only.</p></div>` : "";
  return list2("Requests that followed", after, (x) => x.start - (n.end ?? n.start)) + list2("Started right after", before, (x) => n.start - (x.end ?? x.start));
}
var backBtn = `<button type="button" class="btn icon" data-act="back" aria-label="Back to the list">
  <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M12.5 4 6.5 10l6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
</button>`;
var renderSeq = 0;
async function renderDetail(id, keepTab = false) {
  const seq = ++renderSeq;
  const n = S.net.get(id);
  if (!n) return;
  const tabs = tabsFor(n);
  if (!keepTab || !tabs.some(([k]) => k === detailTab)) detailTab = firstTab(n, tabs);
  const top = await meaningHtml(n);
  const body = await tabBody(n, detailTab);
  if (seq !== renderSeq) return;
  $("#net-detail").innerHTML = `
    <header class="detail-head">${backBtn}
      <h2 class="detail-title" tabindex="-1"><span class="meth">${esc(n.method)}</span> ${esc(nameOf(n.url))}</h2>
      <span class="st pill ${statusClass(n)}">${n.status ?? "\u2026"}</span>
    </header>
    <div class="detail-scroll">
      ${top}
      <div class="subtabs" role="tablist" aria-label="Request details">
        ${tabs.map(([k, label]) => `<button type="button" role="tab" data-tab="${k}" aria-selected="${k === detailTab}">${label}</button>`).join("")}
      </div>
      <div class="tab-body" role="tabpanel">${body}</div>
      <div class="actions">
        <button type="button" class="btn small" data-copy="fetch" title="Paste it in the browser console (F12) to send the call again">Copy as fetch</button>
        <button type="button" class="btn small" data-copy="curl">Copy as cURL</button>
        <button type="button" class="btn small" data-copy="response">Copy response</button>
        <span role="status" class="saved"></span>
      </div>
    </div>`;
}
function firstTab(n, tabs) {
  if (["4xx", "5xx", "failed"].includes(statusClass(n))) return "response";
  return tabs.some(([t]) => t === "initiator") ? "initiator" : "response";
}
async function openDetail(id) {
  selectedId = id;
  for (const tr of rows.values()) tr.removeAttribute("aria-current");
  rows.get(id)?.setAttribute("aria-current", "true");
  await renderDetail(id);
  $("#net-list-view").inert = true;
  $("#net-detail").hidden = false;
  $maybe(".detail-title")?.focus({ preventScroll: true });
}
function closeDetail() {
  const id = selectedId;
  selectedId = null;
  $("#net-detail").hidden = true;
  $("#net-list-view").inert = false;
  const tr = id ? rows.get(id) : void 0;
  tr?.querySelector(".row-open")?.focus({ preventScroll: false });
}
function step(dir) {
  const visible = $$("tr", $("#net-rows")).filter((tr) => !tr.hidden);
  const i = visible.findIndex((tr) => tr.dataset.id === selectedId);
  const next = visible[i + dir]?.dataset.id;
  if (next) void openDetail(next);
}
var shellQuote = (s) => `'${s.replaceAll("'", "'\\''")}'`;
function asCurl(n) {
  const parts = [`curl ${shellQuote(n.url)}`];
  if (n.method !== "GET") parts.push(`-X ${shellQuote(n.method)}`);
  for (const [k, v] of n.reqHeaders) parts.push(`-H ${shellQuote(`${k}: ${v}`)}`);
  if (n.reqBody?.text) parts.push(`--data-raw ${shellQuote(n.reqBody.text)}`);
  return parts.join(" \\\n  ");
}
function asFetch(n) {
  const init5 = { method: n.method, headers: Object.fromEntries(n.reqHeaders) };
  if (n.reqBody?.text) init5.body = n.reqBody.text;
  return `await fetch(${JSON.stringify(n.url)}, ${JSON.stringify(init5, null, 2)});`;
}
function init4() {
  input("#net-q").addEventListener("input", scheduleRefresh);
  $("#net-clear").addEventListener("click", () => {
    void send({ type: "clear:net" }).then(clear3);
  });
  const filterOf = chipGroup($("#net-filter"), () => {
    const v = filterOf()[0];
    scope = v === "all" || v === "problems" ? v : "api";
    scheduleRefresh();
  });
  $("#net-summary").addEventListener("click", (e) => {
    if (!closest(e, '[data-act="show-api"]')) return;
    scope = "api";
    setChip($("#net-filter"), "api");
    scheduleRefresh();
  });
  $("#net-rows").addEventListener("click", (e) => {
    if (closest(e, ".file-link")) return;
    const id = closest(e, "tr[data-id]")?.dataset.id;
    if (id) void openDetail(id);
  });
  const detail = $("#net-detail");
  init3(detail, () => selectedId ? S.net.get(selectedId) : void 0);
  detail.addEventListener("click", (e) => {
    if (closest(e, '[data-act="back"]')) {
      closeDetail();
      return;
    }
    const n = selectedId ? S.net.get(selectedId) : void 0;
    if (!n) return;
    const req = closest(e, "[data-req]")?.dataset.req;
    if (req) {
      void openDetail(req);
      return;
    }
    const errKey = closest(e, "[data-err-key]")?.dataset.errKey;
    if (errKey) {
      openError2(errKey);
      return;
    }
    const tab = closest(e, "[data-tab]");
    const t = tab?.dataset.tab;
    if (tab && isDetailTab(t)) {
      detailTab = t;
      for (const x of $$("[data-tab]", detail)) x.setAttribute("aria-selected", String(x === tab));
      void tabBody(n, t).then((html) => {
        if (detailTab === t && selectedId === n.id) $(".tab-body", detail).innerHTML = html;
      });
      return;
    }
    const c = closest(e, "[data-copy]");
    if (c) void copyText(c, c.dataset.copy === "curl" ? asCurl(n) : c.dataset.copy === "fetch" ? asFetch(n) : n.resBody?.text ?? "");
  });
  detail.addEventListener("input", (e) => {
    const box = e.target;
    if (!(box instanceof HTMLInputElement) || !box.matches(".find")) return;
    const pre = $maybe(".body-pre", detail);
    if (!pre) return;
    const raw = pre.dataset.raw ?? (pre.dataset.raw = pre.textContent ?? "");
    const q = box.value;
    if (!q) {
      pre.textContent = raw;
      return;
    }
    pre.innerHTML = esc(raw).replace(new RegExp(esc(q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), (m) => `<mark>${m}</mark>`);
    pre.querySelector("mark")?.scrollIntoView({ block: "nearest" });
  });
  detail.addEventListener("keydown", (e) => {
    if (e.target instanceof HTMLInputElement) return;
    const inTabs = !!closest(e, '[role="tablist"]');
    if (e.key === "Escape") {
      e.preventDefault();
      closeDetail();
    } else if (e.key === "ArrowDown" && !inTabs) {
      e.preventDefault();
      step(1);
    } else if (e.key === "ArrowUp" && !inTabs) {
      e.preventDefault();
      step(-1);
    }
  });
  on("settings-changed", scheduleRefresh);
  on("framework", scheduleRefresh);
}
var openError2 = () => {
};
function onOpenError(fn) {
  openError2 = fn;
}
var failedCount = () => apiCalls().filter((n) => ["4xx", "5xx", "failed"].includes(statusClass(n))).length;
var apiCount = () => rows.size;
function showProblems() {
  scope = "problems";
  setChip($("#net-filter"), "problems");
  scheduleRefresh();
}

// src/panel/main.ts
$("#version").textContent = `v${chrome.runtime.getManifest().version}`;
var RENDER_BADGE = {
  csr: { label: "CSR", title: "Rendered in the browser: every API call happens here and is captured." },
  ssr: { label: "SSR", title: "Server-side rendered: the first API calls happen on the server. Source Lens lists what the server put in the transfer cache." },
  ssg: { label: "SSG", title: "Prerendered at build time: the data was fetched before the browser was involved." },
  server: { label: "server-rendered", title: "The HTML was rendered on the server." }
};
function renderFramework() {
  const fw = S.framework;
  const el = $("#fw");
  if (!fw?.name) {
    el.innerHTML = '<span class="badge">No Angular app detected</span>';
    return;
  }
  const parts = [`<span class="badge lens">${esc(fw.name)} ${esc(fw.version ?? "")}</span>`];
  parts.push(fw.dev ? '<span class="badge">dev</span>' : '<span class="badge warn" title="Production build: component details are not available">prod build</span>');
  if (fw.zoneless) parts.push('<span class="badge">zoneless</span>');
  const r = RENDER_BADGE[fw.render ?? "csr"];
  if (r) parts.push(`<span class="badge" title="${esc(r.title)}">${esc(r.label)}${fw.hydrated ? " \xB7 hydrated" : ""}</span>`);
  el.innerHTML = parts.join("");
  renderCounts();
  emit("framework");
}
function renderCounts() {
  const errN = errorCount();
  const failN = failedCount();
  const layoutN = layoutWarnings();
  $("#net-count").textContent = String(apiCount() || "");
  $("#net-fail").textContent = String(failN || "");
  $("#net-fail").title = failN ? `${failN} failed call${failN > 1 ? "s" : ""}` : "";
  $("#con-warn").textContent = String(warningCount() || "");
  $("#con-count").textContent = String(errN || "");
  $("#con-count").title = errN ? `${errN} error${errN > 1 ? "s" : ""}` : "";
  const strip = [];
  if (errN) strip.push(`<button type="button" class="health bad" data-go="errors">${errN} error${errN > 1 ? "s" : ""}</button>`);
  if (failN) strip.push(`<button type="button" class="health bad" data-go="failed">${failN} failed API call${failN > 1 ? "s" : ""}</button>`);
  if (layoutN) strip.push(`<button type="button" class="health warn" data-go="layout">${layoutN} layout issue${layoutN > 1 ? "s" : ""}</button>`);
  const rivals = S.framework?.rivals ?? [];
  if (rivals.length) strip.push(`<p class="health warn note" role="note" data-rival>${esc(rivals.join(", "))} is also on this page. Both take Alt+click, so one hides the click from the other. Turn one off in chrome://extensions.</p>`);
  $("#health").innerHTML = strip.join("");
  $("#health").hidden = !strip.length;
}
on("counts", renderCounts);
on("errors-mapped", () => {
  if (S.selection) render();
});
function showErrors2() {
  selectTab("console");
  showErrors();
}
function openError3(key) {
  selectTab("console");
  openError(key);
}
on("goto-errors", showErrors2);
$("#health").addEventListener("click", (e) => {
  switch (closest(e, "[data-go]")?.dataset.go) {
    case "errors":
      showErrors2();
      break;
    case "failed":
      selectTab("network");
      showProblems();
      break;
    case "layout":
      selectTab("inspect");
      showLayout();
      break;
  }
});
var TABS = ["console", "network", "inspect"];
var FIRST_TAB = "console";
function selectTab(name) {
  for (const t of TABS) {
    const tab = $(`#tab-${t}`), panel = $(`#panel-${t}`);
    const onTab = t === name;
    tab.setAttribute("aria-selected", String(onTab));
    tab.toggleAttribute("focusgroupstart", onTab);
    tab.tabIndex = onTab ? 0 : -1;
    panel.hidden = !onTab;
  }
  if (name === "inspect") shown();
}
for (const t of TABS) $(`#tab-${t}`).addEventListener("click", () => selectTab(t));
on("goto-tab", selectTab);
if (!("focusgroup" in HTMLElement.prototype)) {
  for (const t of TABS) $(`#tab-${t}`).tabIndex = t === FIRST_TAB ? 0 : -1;
  $(".tablist").addEventListener("keydown", (e) => {
    const i = TABS.findIndex((t) => $(`#tab-${t}`) === document.activeElement);
    if (i < 0) return;
    const keys = { ArrowRight: (i + 1) % TABS.length, ArrowLeft: (i - 1 + TABS.length) % TABS.length, Home: 0, End: TABS.length - 1 };
    const next = TABS[keys[e.key] ?? -1];
    if (!next) return;
    e.preventDefault();
    selectTab(next);
    $(`#tab-${next}`).focus();
  });
}
async function startPick() {
  const ok = await send({ type: S.picking ? "picker:stop" : "picker:start" });
  if (ok === void 0) {
    void showOffline();
    return;
  }
  setPicking(!S.picking);
}
function setPicking(onState) {
  S.picking = onState;
  const b = $("#pick");
  b.setAttribute("aria-pressed", String(onState));
  $("span", b).textContent = onState ? "Picking\u2026 (Esc)" : "Pick";
}
$("#pick").addEventListener("click", () => {
  void startPick();
});
var legacyRoot = "";
function siteKey() {
  try {
    return new URL(S.tabUrl).origin;
  } catch {
    return "";
  }
}
function applySiteRoot() {
  const k = siteKey();
  S.settings.root = S.settings.roots[k] ?? (Object.keys(S.settings.roots).length ? "" : legacyRoot);
  input("#root").value = S.settings.root;
}
for (const [value, { name }] of Object.entries(EDITORS)) $("#editor").append(new Option(name, value));
var chosen = () => $("#editor").value;
var showIdeFields = () => {
  const v = chosen();
  $("#ide-fields").hidden = !(isEditor(v) && EDITORS[v].jetbrains);
  $("#ide-status").textContent = "";
};
$("#editor").addEventListener("change", showIdeFields);
async function loadSettings() {
  const { settings } = await chrome.storage.local.get("settings");
  if (typeof settings === "object" && settings !== null) {
    const root = Reflect.get(settings, "root");
    const editor = Reflect.get(settings, "editor");
    const idePort = Reflect.get(settings, "idePort");
    const roots = Reflect.get(settings, "roots");
    if (typeof roots === "object" && roots !== null) {
      for (const [k, v] of Object.entries(roots)) if (typeof v === "string") S.settings.roots[k] = v;
    }
    if (typeof root === "string") S.settings.root = root;
    if (isEditor(editor)) S.settings.editor = editor;
    if (typeof idePort === "number" && idePort > 0) S.settings.idePort = idePort;
  }
  legacyRoot = S.settings.root;
  $("#editor").value = S.settings.editor;
  showIdeFields();
}
function readSettingsForm() {
  S.settings.root = input("#root").value.trim();
  const k = siteKey();
  if (k) S.settings.roots[k] = S.settings.root;
  const editor = $("#editor").value;
  if (isEditor(editor)) S.settings.editor = editor;
}
$("#settings-form").addEventListener("submit", (e) => {
  e.preventDefault();
  void (async () => {
    readSettingsForm();
    await chrome.storage.local.set({ settings: S.settings });
    emit("settings-changed");
    $("#saved").textContent = "Saved";
    setTimeout(() => {
      $("#saved").textContent = "";
    }, 1600);
  })();
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.settings) void loadSettings().then(applySiteRoot);
});
$("#ide-test").addEventListener("click", () => {
  void (async () => {
    readSettingsForm();
    const status = $("#ide-status");
    delete status.dataset.tone;
    const { name } = EDITORS[S.settings.editor];
    status.textContent = "Checking\u2026";
    const dir = S.settings.root.replaceAll("\\", "/").replace(/\/$/, "");
    const answer = await openViaIde(dir ? `${dir}/package.json` : "package.json", 1, 1);
    if (answer !== "ok") status.dataset.tone = "bad";
    status.textContent = answer === "busy" ? IDE_BUSY : answer === "ok" ? `${name} answered. Check that package.json opened.` : answer === 404 ? "Error 404: install the IDE Remote Control plugin, restart, and check the project folder." : typeof answer === "number" ? `Error ${answer}: turn on "Allow unsigned requests" in ${name}.` : `${name} didn't answer on ports 63342\u201363346. Is it running?`;
  })();
});
function siteOrigin(url) {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? `${u.protocol}//${u.hostname}/*` : null;
  } catch {
    return null;
  }
}
async function showOffline() {
  const box = $("#offline");
  const origin = siteOrigin(S.tabUrl);
  const granted = origin ? await chrome.permissions.contains({ origins: [origin] }) : false;
  if (!origin) {
    box.innerHTML = "<h2>Open your app to start</h2><p>Source Lens works on your Angular app, for example <code>http://localhost:4200</code>.</p>";
  } else if (granted) {
    box.innerHTML = '<h2>Reload the page to connect</h2><p>Source Lens starts with the page, so it can record API calls and errors from the first moment.</p><button type="button" class="btn primary" data-act="reload">Reload page</button>';
  } else {
    box.innerHTML = `<h2>Source Lens is off for this site</h2><p>It runs on localhost by default. Turn it on for <code>${esc(new URL(S.tabUrl).hostname)}</code> to inspect it too.</p><button type="button" class="btn primary" data-act="enable">Turn on for this site</button>`;
  }
  box.hidden = false;
}
$("#offline").addEventListener("click", (e) => {
  const act = closest(e, "[data-act]")?.dataset.act;
  if (act === "reload" && S.tabId != null) void chrome.tabs.reload(S.tabId);
  if (act === "enable") enableSite();
});
function enableSite() {
  const origin = siteOrigin(S.tabUrl);
  if (!origin) return;
  chrome.permissions.request({ origins: [origin] }, (ok) => {
    if (!ok) return;
    const id = origin.replace(/[^a-z0-9]/gi, "_");
    void (async () => {
      try {
        await chrome.scripting.registerContentScripts([
          { id: `main_${id}`, matches: [origin], js: ["content/hook.main.js"], runAt: "document_start", world: "MAIN" },
          { id: `iso_${id}`, matches: [origin], js: ["content/isolated.js"], runAt: "document_start" }
        ]);
      } catch {
      }
      if (S.tabId != null) await chrome.tabs.reload(S.tabId);
    })();
  });
}
function resetView() {
  S.selection = null;
  S.framework = null;
  S.scripts = [];
  reset();
  clear3();
  clear();
  setPicking(false);
  clearSourceCache();
}
var port = null;
function openPort(tabId) {
  port?.disconnect();
  port = chrome.tabs.connect(tabId, { name: PANEL_PORT });
  port.onDisconnect.addListener(() => {
    port = null;
  });
}
var OWN_WINDOW = Number(new URLSearchParams(location.search).get("tabId")) || null;
var DOCKED_TAB = Number(new URLSearchParams(location.search).get("tab")) || null;
var FIXED = OWN_WINDOW !== null || DOCKED_TAB !== null;
var pinned = OWN_WINDOW ?? DOCKED_TAB;
var MOVE_ICON = {
  out: '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M8 4H4v12h12v-4M12 3h5v5M17 3l-7 7"/>',
  in: '<path fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" d="M8 4H4v12h12v-4M17 3l-7 7M10 5v5h5"/>'
};
var moveBtn = $("#own-window");
var moveLabel = OWN_WINDOW !== null ? "Dock back into the browser" : "Open in its own window";
moveBtn.setAttribute("aria-label", moveLabel);
moveBtn.title = moveLabel;
$("svg", moveBtn).innerHTML = OWN_WINDOW !== null ? MOVE_ICON.in : MOVE_ICON.out;
moveBtn.addEventListener("click", () => {
  const tabId = S.tabId;
  if (tabId == null) return;
  if (OWN_WINDOW === null) {
    const width = Math.min(1200, screen.availWidth - 80);
    const height = Math.min(800, screen.availHeight - 80);
    void chrome.windows.create({ url: `panel/index.html?tabId=${tabId}`, type: "popup", width, height, left: Math.round((screen.availWidth - width) / 2), top: Math.round((screen.availHeight - height) / 2), focused: true }).then(async (win) => {
      await chrome.sidePanel.close(DOCKED_TAB !== null ? { tabId } : { windowId: S.windowId ?? chrome.windows.WINDOW_ID_CURRENT }).catch(() => void 0);
      if (win?.id != null) await chrome.windows.update(win.id, { focused: true, drawAttention: true });
    }).catch(() => void 0);
    return;
  }
  void chrome.sidePanel.setOptions({ tabId, path: `panel/index.html?tab=${tabId}`, enabled: true });
  void chrome.tabs.update(tabId, { active: true });
  chrome.sidePanel.open({ tabId }).then(async () => {
    const tab = await chrome.tabs.get(tabId);
    await chrome.windows.update(tab.windowId, { focused: true });
    window.close();
  }, () => void 0);
});
var picker = $("#tab-pick");
var isPage = (t) => t.id != null && /^https?:/.test(t.url ?? "");
var renderTimer = 0;
function scheduleTabList() {
  clearTimeout(renderTimer);
  renderTimer = window.setTimeout(() => {
    void renderTabList();
  }, 120);
}
async function renderTabList() {
  const pages = (await chrome.tabs.query({})).filter(isPage);
  const allowed = /* @__PURE__ */ new Map();
  for (const o of new Set(pages.map((t) => siteOrigin(t.url ?? "")))) allowed.set(o, o === null ? false : await chrome.permissions.contains({ origins: [o] }));
  const tabs = (await chrome.tabs.query({})).filter((t) => t.id === S.tabId || isPage(t) && allowed.get(siteOrigin(t.url ?? "")) === true).map((t) => ({ id: t.id ?? -1, windowId: t.windowId, title: t.title ?? "", url: t.url ?? "" }));
  const mine = tabs.find((t) => t.id === S.tabId);
  const options = [];
  if (!FIXED) options.push(`<option value="${FOLLOW}">${esc(mine ? `Follow the active tab (${tabLabel(mine)})` : "Follow the active tab")}</option>`);
  else if (pinned === null) options.push('<option value="" disabled>Choose a tab\u2026</option>');
  for (const g of groupTabs(tabs, S.windowId)) {
    options.push(`<optgroup label="${esc(g.name)}">${g.tabs.map((t) => `<option value="${t.id}">${esc(t.label)}</option>`).join("")}</optgroup>`);
  }
  picker.innerHTML = options.join("");
  picker.value = pinned === null ? !FIXED ? FOLLOW : "" : String(pinned);
  picker.title = picker.selectedOptions[0]?.textContent ?? "";
}
picker.addEventListener("change", () => {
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
    if (!FIXED) void connect();
    else {
      S.tabId = null;
      S.tabUrl = "";
      resetView();
      renderFramework();
      render();
      void showOffline();
    }
  }
  scheduleTabList();
});
var lastSite = null;
var originOf = (url) => {
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? u.origin : null;
  } catch {
    return null;
  }
};
function rejoin(tab) {
  if (OWN_WINDOW === null || pinned !== null || lastSite === null || !isPage(tab) || originOf(tab.url ?? "") !== lastSite) return;
  pinned = tab.id;
  void connect();
}
async function connect() {
  resetView();
  const tab = pinned !== null ? await chrome.tabs.get(pinned).catch(() => null) : (await chrome.tabs.query({ active: true, windowId: S.windowId ?? chrome.windows.WINDOW_ID_CURRENT }))[0];
  if (tab?.id == null) {
    S.tabId = null;
    void renderTabList();
    return;
  }
  S.tabId = tab.id;
  S.tabUrl = tab.url ?? "";
  lastSite = originOf(S.tabUrl) ?? lastSite;
  applySiteRoot();
  void renderTabList();
  const snap = await send({ type: "snapshot" });
  if (!snap) {
    renderFramework();
    render();
    void showOffline();
    return;
  }
  $("#offline").hidden = true;
  openPort(tab.id);
  S.framework = snap.framework;
  S.selection = snap.selection;
  setPicking(snap.picking);
  for (const n of snap.net) {
    S.net.set(n.id, n);
    upsert2(n);
  }
  load(snap.errors, snap.logs);
  for (const e of snap.errors) void add(e);
  renderFramework();
  render();
}
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (sender.id !== chrome.runtime.id || sender.tab?.id !== S.tabId) return;
  if (typeof msg !== "object" || msg === null || Reflect.get(msg, "type") !== "evt") return;
  const ev = msg;
  switch (ev.evt) {
    case "framework":
      S.framework = ev.payload;
      renderFramework();
      if (!S.selection) render();
      break;
    case "net:start":
      S.net.set(ev.payload.id, ev.payload);
      upsert2(ev.payload);
      break;
    case "net:end": {
      const n = S.net.get(ev.payload.id);
      if (n) {
        Object.assign(n, ev.payload);
        upsert2(n);
      }
      break;
    }
    case "err:add":
      void add(ev.payload);
      break;
    case "err:update":
      update(ev.payload);
      break;
    case "log":
      S.logs.push(ev.payload);
      if (S.logs.length > 500) S.logs.shift();
      addLog(ev.payload);
      break;
    case "selection":
      S.selection = ev.payload;
      setPicking(false);
      selectTab("inspect");
      render();
      break;
    case "picker":
      setPicking(ev.payload.active);
      break;
  }
});
chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  if (pinned === null && windowId === S.windowId && tabId !== S.tabId) void connect();
});
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (info.title || info.url) scheduleTabList();
  if (info.status === "complete" && OWN_WINDOW !== null && pinned === null) void chrome.tabs.get(tabId).then(rejoin, () => void 0);
  if (tabId !== S.tabId) return;
  if (info.url) S.tabUrl = info.url;
  if (info.status === "complete") void connect();
});
init4();
onOpenError(openError3);
init({ request: (id) => {
  selectTab("network");
  void openDetail(id);
} });
init2(() => {
  void startPick();
});
void (async () => {
  const win = await chrome.windows.getCurrent();
  S.windowId = win.id ?? null;
  await loadSettings();
  await chrome.storage.local.remove(["req:draft", "req:vars", "req:history"]);
  await connect();
})();
//# sourceMappingURL=main.js.map
