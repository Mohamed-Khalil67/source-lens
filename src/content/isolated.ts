// Isolated-world content script: owns the per-page buffers (network, errors,
// console), relays page-hook events to the side panel, and runs the picker and
// layout checks on request.
import {
  IN, OUT, PANEL_PORT, readPageEvent,
  type BadgeMsg, type DomNode, type ErrPayload, type ErrorEntry, type EvalResult, type FrameworkInfo, type InspectResult,
  type HoverInfo, type LogMsg, type NetEntry, type PanelEvent, type PanelRequest, type ResponseOf,
  type RuntimeEvent, type Selection, type Snapshot, type PageRequest,
  type ClickEntry, type NavEntry, type ElementDesc, type OpenInIdeRequest, type OpenInIdeResult,
} from '../shared/messages';
import { templateLocation } from '../shared/template';
import { watchClicks } from './activity';
import { checkLayout } from './layout';
import * as picker from './picker';

declare global { interface Window { __feLensBridge?: boolean } }

(() => {
  if (window.__feLensBridge) return;
  window.__feLensBridge = true;

  const MAX_NET = 600;
  const MAX_ERR = 200;
  const MAX_LOG = 500;
  const MAX_ACTIVITY = 100;

  const state = {
    framework: null as FrameworkInfo | null,
    net: new Map<string, NetEntry>(), // insertion ordered
    errors: new Map<string, ErrorEntry>(), // fingerprint → grouped error
    logs: [] as LogMsg[], // oldest first
    selection: null as Selection | null,
    clicks: [] as ClickEntry[],
    navs: [] as NavEntry[],
  };

  const pendingEval = new Map<number, (r: EvalResult) => void>();
  let evalSeq = 0;

  const toPanel = (e: PanelEvent): void => {
    const msg: RuntimeEvent = { type: 'evt', ...e };
    chrome.runtime.sendMessage(msg).catch(() => { /* panel closed */ });
  };

  let badgeTimer = 0;
  const updateBadge = (): void => {
    clearTimeout(badgeTimer);
    badgeTimer = window.setTimeout(() => {
      let n = 0;
      for (const e of state.errors.values()) if (e.kind !== 'warn') n += e.count;
      const msg: BadgeMsg = { type: 'badge', errors: n };
      chrome.runtime.sendMessage(msg).catch(() => {});
    }, 250);
  };

  const dropOldest = <K, V>(m: Map<K, V>, max: number): void => {
    if (m.size <= max) return;
    const first = m.keys().next();
    if (!first.done) m.delete(first.value);
  };

  // ── synchronous RPC into the page world (dispatchEvent is synchronous) ──
  let rid = 0;
  // Set by the 'reply' event, which the page dispatches during our dispatchEvent call.
  const replies: { last: { rid: number; payload: unknown } | null } = { last: null };
  function rpc(type: PageRequest['type'], el: Element | null, extra: Partial<PageRequest> = {}): unknown {
    const id = ++rid;
    const q = el ? `q${id}` : null;
    if (el && q) el.setAttribute('data-felens-q', q);
    replies.last = null;
    try {
      const req: PageRequest = { type, rid: id, q, ...extra };
      document.dispatchEvent(new CustomEvent(IN, { detail: JSON.stringify(req) }));
    } finally {
      el?.removeAttribute('data-felens-q');
    }
    const reply = lastReply();
    return reply?.rid === id ? reply.payload : null;
  }
  // A function call, so the compiler doesn't assume `replies.last` is still null.
  const lastReply = (): { rid: number; payload: unknown } | null => replies.last;

  function fingerprint(e: ErrPayload): string {
    const frame = e.stack.split('\n').find((l) => /:\d+:\d+/.test(l)) ?? '';
    return `${e.kind === 'warn' ? 'w' : 'e'}|${e.message.slice(0, 300)}|${frame.trim()}`;
  }

  function addError(e: ErrPayload): void {
    const key = fingerprint(e);
    const prev = state.errors.get(key);
    if (prev) {
      prev.count++;
      prev.last = e.time;
      prev.times = [...(prev.times ?? [prev.first]), e.time].slice(-20);
      toPanel({ evt: 'err:update', payload: { key, count: prev.count, last: prev.last } });
    } else {
      const entry: ErrorEntry = { ...e, key, count: 1, first: e.time, last: e.time, times: [e.time] };
      state.errors.set(key, entry);
      dropOldest(state.errors, MAX_ERR);
      toPanel({ evt: 'err:add', payload: entry });
    }
    updateBadge();
  }

  document.addEventListener(OUT, (ev) => {
    const msg = ev instanceof CustomEvent ? readPageEvent(ev.detail) : null;
    if (!msg) return;
    switch (msg.type) {
      case 'reply':
        replies.last = msg.payload;
        break;
      case 'framework':
        state.framework = msg.payload;
        toPanel({ evt: 'framework', payload: msg.payload });
        break;
      case 'net:start':
        state.net.set(msg.payload.id, msg.payload);
        dropOldest(state.net, MAX_NET);
        toPanel({ evt: 'net:start', payload: msg.payload });
        break;
      case 'net:end': {
        const p = msg.payload;
        const entry = state.net.get(p.id);
        if (!entry) break;
        Object.assign(entry, p);
        toPanel({ evt: 'net:end', payload: p });
        if (p.status === 0 || p.status >= 400) {
          const what = p.status ? `${p.status} ${p.statusText}`.trim() : p.statusText || 'failed';
          addError({ kind: 'http', message: `${entry.method} ${entry.url} → ${what}`, stack: entry.initiator, code: null, time: performance.timeOrigin + performance.now(), netId: entry.id });
        }
        break;
      }
      case 'err':
        addError(msg.payload);
        break;
      case 'log':
        state.logs.push(msg.payload);
        if (state.logs.length > MAX_LOG) state.logs.shift();
        toPanel({ evt: 'log', payload: msg.payload });
        break;
      case 'nav':
        state.navs.push(msg.payload);
        if (state.navs.length > MAX_ACTIVITY) state.navs.shift();
        toPanel({ evt: 'nav', payload: msg.payload });
        break;
      case 'eval:done': {
        const { id, ...result } = msg.payload;
        const respond = pendingEval.get(id);
        pendingEval.delete(id);
        respond?.(result);
        break;
      }
    }
  });

  // Same-origin scripts loaded so far (main bundle + lazy route chunks).
  function pageScriptUrls(): string[] {
    const urls = new Set<string>();
    for (const s of document.scripts) if (s.src) urls.add(s.src);
    for (const e of performance.getEntriesByType('resource')) {
      if (/\.m?js(\?|$)/.test(e.name) && e.name.startsWith(location.origin)) urls.add(e.name);
    }
    return [...urls].filter((u) => u.startsWith(location.origin));
  }

  const pathToEl = (path: number[]): Element | null => {
    let n: Element | null | undefined = document.documentElement;
    for (const i of path) { n = n?.children[i]; if (!n) return null; }
    return n ?? null;
  };

  // ── the DOM tree around the selected element ──
  const elToPath = (el: Element): number[] => {
    const path: number[] = [];
    for (let n: Element | null = el; n && n !== document.documentElement; n = n.parentElement) {
      const parent: Element | null = n.parentElement;
      if (!parent) break;
      path.unshift([...parent.children].indexOf(n));
    }
    return path;
  };

  function domNode(el: Element, path: number[]): DomNode {
    const r = el.getBoundingClientRect();
    const hover = rpc('hover', el) as HoverInfo | null;
    return {
      path,
      tag: el.localName,
      id: el.id,
      classes: [...el.classList].filter((c) => !c.startsWith('ng-')),
      childCount: el.children.length,
      component: hover?.name ?? null,
      w: Math.round(r.width),
      h: Math.round(r.height),
    };
  }

  // <html> down to `el`. The path of each ancestor is a prefix of the element's own.
  function domPathOf(path: number[]): DomNode[] {
    const out: DomNode[] = [domNode(document.documentElement, [])];
    let node: Element = document.documentElement;
    for (const [i, idx] of path.entries()) {
      const child = node.children[idx];
      if (!child) break;
      node = child;
      out.push(domNode(child, path.slice(0, i + 1)));
    }
    return out;
  }

  const MAX_CHILDREN = 50;
  function domChildrenOf(el: Element, path: number[]): DomNode[] {
    return [...el.children].slice(0, MAX_CHILDREN).map((c, i) => domNode(c, [...path, i]));
  }

  // Enough detail to find the element's line in its template.
  function elementDesc(el: Element): ElementDesc {
    const attrs = [...el.attributes].map((a) => a.name).filter((n) => !/^(_ng|ng-|data-felens|class$|style$|id$)/.test(n));
    const ownText = [...el.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())?.textContent?.trim().slice(0, 40) ?? '';
    const classesOf = (n: Element): string[] => [...n.classList].filter((c) => !c.startsWith('ng-'));
    const ancestors: { tag: string; classes: string[] }[] = [];
    for (let n = el.parentElement; n && n !== document.body && ancestors.length < 8; n = n.parentElement) {
      ancestors.push({ tag: n.localName, classes: classesOf(n) });
    }
    return { tag: el.localName, id: el.id, classes: classesOf(el), attrs, text: ownText, ancestors, values: Object.fromEntries(attrs.map((a) => [a, el.getAttribute(a) ?? ''])) };
  }

  function inspect(el: Element): Selection {
    // The page hook answers with an InspectResult (our own code on the other side).
    const fw = (rpc('inspect', el) as InspectResult | null) ?? { chain: [] };
    const r = el.getBoundingClientRect();
    const path = elToPath(el);
    // A path only means something if it leads back to this element. Inside a
    // shadow root it doesn't (parentElement stops at the boundary), and
    // navigating it would select some other element: show no tree instead.
    const navigable = pathToEl(path) === el;
    const siblings = el.parentElement ? [...el.parentElement.children] : [el];
    const sel: Selection = {
      element: fw.element ?? el.localName,
      elementIsHost: !!fw.elementIsHost,
      desc: elementDesc(el),
      domPath: navigable ? domPathOf(path) : [],
      domChildren: navigable ? domChildrenOf(el, path) : [],
      siblingIndex: siblings.indexOf(el),
      siblingCount: siblings.length,
      framework: fw.framework ?? state.framework,
      chain: fw.chain,
      listeners: fw.listeners ?? [],
      directives: fw.directives ?? [],
      rect: { w: Math.round(r.width), h: Math.round(r.height) },
      text: (el instanceof HTMLElement ? el.innerText : el.textContent ?? '').trim().slice(0, 80),
      layout: checkLayout(el),
    };
    if (fw.error) sel.error = fw.error;
    state.selection = sel;
    return sel;
  }

  picker.setHoverInfo((el) => rpc('hover', el) as HoverInfo | null);

  // Where a click on this element would open, for the label shown while Alt is held.
  picker.setAltLabeler(async (el) => {
    const fw = (rpc('inspect', el) as InspectResult | null) ?? { chain: [] };
    const owner = fw.elementIsHost ? fw.chain[1] : fw.chain[0];
    if (!owner?.file) return null;
    const loc = await templateLocation(owner.file, pageScriptUrls(), elementDesc(el));
    if (loc) return `${loc.file}:${loc.line}${loc.exact ? '' : ' (approximate)'}`;
    return `${owner.file}:${owner.line ?? 1} (component class)`;
  });

  // Why an element has no source line, in words the user can act on.
  function noSourceReason(fw: InspectResult, tag: string): string {
    if (fw.error) return `Couldn't read component info: ${fw.error}`;
    const angular = (fw.framework ?? state.framework)?.name === 'Angular';
    if (angular && !(fw.framework ?? state.framework)?.dev) return 'This page has no Angular debug info. Run a development build (ng serve).';
    return `<${tag}> isn't inside an Angular component.`;
  }

  // Alt+click: open the element's template line in the IDE, from the page itself.
  // A line that isn't certain is called approximate (INV-3). With no line at all
  // the component's class is opened instead, and the toast says so.
  async function jumpTo(el: Element): Promise<void> {
    const fw = (rpc('inspect', el) as InspectResult | null) ?? { chain: [] };
    const owner = fw.elementIsHost ? fw.chain[1] : fw.chain[0];
    const desc = elementDesc(el);
    if (!owner?.file) { picker.toast(noSourceReason(fw, desc.tag), 'warn'); return; }
    const loc = await templateLocation(owner.file, pageScriptUrls(), desc);
    const file = loc?.file ?? owner.file;
    const line = loc?.line ?? owner.line ?? 1;
    const req: OpenInIdeRequest = { type: 'open-in-ide', file, line, col: 1 };
    const res = (await chrome.runtime.sendMessage(req).catch(() => null)) as OpenInIdeResult | null;
    if (!res) { picker.toast('Source Lens could not reach the extension. Reload the page and try again.', 'bad'); return; }
    if (!res.ok) { picker.toast(res.reason, 'bad'); return; }
    const done = res.confirmed ? `Asked ${res.editor} to open ${file}:${line}` : `Sent ${file}:${line} to ${res.editor}, not confirmed`;
    // WebStorm normally answers, so silence from it is worth a warning.
    const unsure = !res.confirmed && res.editor === 'WebStorm';
    if (!loc) picker.toast(`Template line for <${desc.tag}> not found, so this is the component class. ${done}`, 'warn');
    else if (!loc.exact) picker.toast(`Approximate line. ${done}`, 'warn');
    else picker.toast(done, unsure ? 'warn' : 'ok');
  }

  function pick(): void {
    picker.start((el) => toPanel({ evt: 'selection', payload: inspect(el) }));
    toPanel({ evt: 'picker', payload: { active: true } });
  }

  function handle(msg: PanelRequest, reply: (r: ResponseOf<PanelRequest>) => void): boolean {
    switch (msg.type) {
      case 'snapshot': {
        // The hook answers 'detect' with a FrameworkInfo.
        state.framework ??= rpc('detect', null) as FrameworkInfo | null;
        const snap: Snapshot = {
          url: location.href,
          framework: state.framework,
          net: [...state.net.values()],
          errors: [...state.errors.values()],
          logs: state.logs,
          clicks: state.clicks,
          navs: state.navs,
          selection: state.selection,
          picking: picker.isPicking(),
        };
        reply(snap);
        return false;
      }
      case 'scripts':
        reply(pageScriptUrls());
        return false;
      case 'picker:toggle':
      case 'picker:start':
        if (picker.isPicking() && msg.type === 'picker:toggle') {
          picker.stop();
          toPanel({ evt: 'picker', payload: { active: false } });
        } else pick();
        reply(true);
        return false;
      case 'picker:stop':
        picker.stop();
        reply(true);
        return false;
      case 'eval': {
        // The page answers asynchronously (the code may await): keep the
        // channel open and reply when 'eval:done' arrives.
        const id = ++evalSeq;
        const timer = setTimeout(() => {
          if (!pendingEval.delete(id)) return;
          reply({ ok: false, error: 'No result after 30 s: the promise never settled.' });
        }, 30000);
        pendingEval.set(id, (r) => { clearTimeout(timer); reply(r); });
        const sel = picker.selected();
        rpc('eval', sel?.isConnected ? sel : null, { id, code: msg.code });
        return true;
      }
      case 'clear:activity':
        state.clicks = [];
        state.navs = [];
        state.logs = [];
        reply(true);
        return false;
      case 'clear:net':
        state.net.clear();
        reply(true);
        return false;
      case 'clear:logs':
        state.logs = [];
        reply(true);
        return false;
      case 'clear:errors':
        state.errors.clear();
        updateBadge();
        reply(true);
        return false;
      case 'select:root': {
        // The app root, not <html>: it is the first node with a component, and
        // the whole tree is walkable from there in both directions.
        const el = document.querySelector('[ng-version]') ?? document.body ?? document.documentElement;
        if (el) { picker.select(el); reply(inspect(el)); } else reply(null);
        return false;
      }
      case 'select:path': {
        const el = pathToEl(msg.path);
        if (el) { picker.select(el); el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); reply(inspect(el)); } else reply(null);
        return false;
      }
    }
  }

  watchClicks({
    ownerFile: (el) => {
      const file = rpc('owner', el);
      return typeof file === 'string' ? file : null;
    },
    describe: elementDesc,
    scripts: pageScriptUrls,
    ignore: () => picker.isPicking(),
  }, (click) => {
    state.clicks.push(click);
    state.clicks.sort((a, b) => a.time - b.time);
    if (state.clicks.length > MAX_ACTIVITY) state.clicks.shift();
    toPanel({ evt: 'click', payload: click });
  });

  // Alt+click jumps to the element's source line in the IDE. It works with the
  // side panel closed; an open panel also shows the element.
  let panels = 0;
  picker.setAltPick((el) => {
    void jumpTo(el);
    if (panels > 0) toPanel({ evt: 'selection', payload: inspect(el) });
  });
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== PANEL_PORT || port.sender?.id !== chrome.runtime.id) return;
    panels++;
    port.onDisconnect.addListener(() => { panels = Math.max(0, panels - 1); });
  });

  chrome.runtime.onMessage.addListener((msg: unknown, sender, sendResponse) => {
    // Only the extension's own pages can send runtime messages here.
    if (sender.id !== chrome.runtime.id || typeof msg !== 'object' || msg === null || !('type' in msg)) return false;
    return handle(msg as PanelRequest, sendResponse);
  });
})();
