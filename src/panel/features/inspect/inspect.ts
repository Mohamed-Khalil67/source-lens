// Inspect tab: the picked element → its component, code, template line,
// and layout checks, split into sub-tabs.
import type { LayoutCheck, Selection } from '../../../shared/messages';
import { emit } from '../../core/bus';
import { codeBlock, findTemplateLine, showLine, snippetHtml, templateFor } from '../../core/code';
import { $, $$, $maybe, closest, copyText, esc } from '../../core/dom';
import { fileLink } from '../../core/editor';
import { kvList } from '../../core/format';
import { send } from '../../core/rpc';
import { S } from '../../core/state';
import { relatedTo } from '../console/errors';
import { initSplit } from './split';
import { drawTree, nodeLabel, pathOf, resetTree, reveal, treeKey, twist } from './tree';

type SubTab = 'component' | 'layout';
let subTab: SubTab = 'component';
const isSubTab = (s: string | undefined): s is SubTab => s === 'component' || s === 'layout';

// ───────────── before anything is picked ─────────────
// No start screen: the tab opens on the app's root element so the tree is
// there to walk straight away. Picking just moves the selection.
let rootState: 'idle' | 'asking' | 'failed' = 'idle';

export function ensureRoot(): void {
  if (S.selection || rootState !== 'idle') return;
  rootState = 'asking';
  void send({ type: 'select:root' }).then((sel) => {
    rootState = sel ? 'idle' : 'failed';
    if (sel) setSelection(sel);
    else render();
  });
}
// A fresh tab (or a reload) asks again.
export function reset(): void { rootState = 'idle'; resetTree(); }

function waitingHtml(): string {
  if (rootState === 'failed') {
    return `<div class="start">
      <h2>Not connected to the page</h2>
      <p>Source Lens starts with the page. Reload your app, or press <strong>Pick</strong> and click an element.</p>
      <button type="button" class="btn primary" data-act="pick">Pick an element</button>
    </div>`;
  }
  return '<p class="note">Reading the page tree…</p>';
}

// ───────────── component sub-tab ─────────────
function componentHtml(sel: Selection): string {
  const [focus, ...parents] = sel.chain;
  if (!focus) return noComponentNote(sel);
  const errs = relatedTo(focus);
  return `
    <ol class="trail" aria-label="Component tree, nearest first">
      <li class="focus">
        <article class="cmp-focus">
          <h2 class="cmp-name">${esc(focus.name)}</h2>
          ${focus.selector ? `<div class="cmp-sel">&lt;${esc(focus.selector)}&gt;</div>` : ''}
          <div class="cmp-file">${fileLink(focus.file, focus.line)}</div>
          <div class="badges">
            ${focus.badges.map((b) => `<span class="badge">${esc(b)}</span>`).join('')}
            ${sel.directives.filter((d) => d !== focus.name).map((d) => `<span class="badge lens" title="Directive on the selected element">${esc(d)}</span>`).join('')}
            ${errs.length ? `<button type="button" class="badge bad" data-act="goto-errors">${errs.length} related error${errs.length > 1 ? 's' : ''}</button>` : ''}
          </div>
        </article>
      </li>
      ${parents.map((c) => `<li><button type="button" class="cmp-parent" data-path='${esc(JSON.stringify(c.path ?? null))}'><b>${esc(c.name)}</b><span class="mono">${esc(c.file ?? c.selector)}</span></button></li>`).join('')}
    </ol>
    <section class="section"><h3>Template</h3><div id="tpl-code"><p class="note">Looking up the template…</p></div></section>
    ${sel.elementIsHost && focus.file ? `<section class="section"><h3>${esc(focus.name)}'s own template</h3><div id="own-tpl"><p class="note">Loading source…</p></div></section>` : ''}
    <section class="section"><h3>Class</h3><div id="cls-code">${focus.file ? '<p class="note">Loading source…</p>' : '<p class="note">No source location for this component.</p>'}</div></section>
    ${focus.inputs.length ? `<section class="section"><h3>Inputs <span class="n">${focus.inputs.length}</span></h3>${kvList(focus.inputs)}</section>` : ''}
    ${focus.state.length ? `<section class="section"><h3>State <span class="n">${focus.state.length}</span></h3>${kvList(focus.state)}</section>` : ''}
    ${focus.outputs.length ? `<section class="section"><h3>Outputs</h3><div class="badges">${focus.outputs.map((o) => `<span class="badge">${esc(o)}</span>`).join('')}</div></section>` : ''}
    ${sel.listeners.length ? `<section class="section"><h3>Event listeners on this element</h3><dl class="kv">${sel.listeners.map((l) => `<dt>(${esc(l.name)})</dt><dd>${esc(l.fn || 'handler')}</dd>`).join('')}</dl></section>` : ''}`;
}

function noComponentNote(sel: Selection): string {
  if (sel.error) return `<p class="note">Couldn't read component info: ${esc(sel.error)}</p>`;
  const fw = sel.framework;
  if (fw?.name === 'Angular' && !fw.dev) return '<p class="note">Production build: component info isn\'t available. Run the app with <code>ng serve</code>.</p>';
  if (!fw?.name) return '<p class="note">This page isn\'t an Angular app. The Layout checks still apply.</p>';
  return '<p class="note">This element isn\'t inside a component.</p>';
}

// Fill the async code sections after the HTML is in place.
async function loadCode(sel: Selection): Promise<void> {
  const [focus, parent] = sel.chain;
  if (!focus) return;
  // Class: the declaration around debugInfo.lineNumber.
  if (focus.file && focus.line) {
    const html = await codeBlock(focus.file, focus.line, { whole: true });
    const box = $maybe('#cls-code');
    if (S.selection === sel && box) { box.innerHTML = html; showLine(box); }
  }
  // A component's element: its own template too, not only the line that places it.
  if (sel.elementIsHost && focus.file) {
    const own = await templateFor(focus.file);
    const into = $maybe('#own-tpl');
    if (S.selection === sel && into) into.innerHTML = own ? snippetHtml(own.file, own.text, 1, { whole: true, label: own.file }) : '<p class="note">Template not found in the page\'s source maps.</p>';
  }
  // Template: the element's line in the template that created it. A component
  // host element is created by its parent's template.
  const owner = sel.elementIsHost ? parent : focus;
  const tpl = owner?.file ? await templateFor(owner.file) : null;
  const box = $maybe('#tpl-code');
  if (S.selection !== sel || !box) return;
  if (!tpl) { box.innerHTML = '<p class="note">Template not found in the page\'s source maps.</p>'; return; }
  const hit = findTemplateLine(tpl.text, sel.desc);
  if (!hit) {
    box.innerHTML = `<p class="note">Couldn't match &lt;${esc(sel.desc.tag)}&gt; to a line in ${fileLink(tpl.file, 1)}. It may be created by a child component or a directive.</p>`;
    return;
  }
  const label = `${tpl.file}:${hit.line}${hit.exact ? '' : ' (approximate)'}`;
  box.innerHTML = snippetHtml(tpl.file, tpl.text, hit.line, { whole: true, label });
  showLine(box);
}

// ───────────── layout sub-tab ─────────────
const warningsOf = (check: LayoutCheck | null | undefined) => (check && !('error' in check) ? check.warnings : []);

function layoutHtml(check: LayoutCheck | null): string {
  if (check && 'error' in check) return `<p class="note">Couldn't check the layout: ${esc(check.error)}</p>`;
  const list = warningsOf(check);
  return list.length
    ? `<ul class="problems">${list.map((w) => `<li class="problem ${esc(w.level)}"><strong>${esc(w.text)}</strong><span>${esc(w.hint)}</span></li>`).join('')}</ul>`
    : '<p class="all-good">No layout problems found on this element.</p>';
}

export const layoutWarnings = (): number => warningsOf(S.selection?.layout).filter((w) => w.level !== 'info').length;

// ───────────── the selected element, above the tree ─────────────
function headHtml(sel: Selection): string {
  const current = sel.domPath.at(-1);
  // No walkable path (an element inside a shadow root): still say what is selected.
  if (!current) {
    return `<span class="crumbs"><b class="cur">${esc(sel.element)}</b></span>
      <span class="dim">inside a shadow root, so the tree can't be walked</span>`;
  }
  const parents = sel.domPath.slice(0, -1);
  const crumbs = parents.slice(-2).map((n) => esc(nodeLabel(n)));
  return `<span class="crumbs">${crumbs.length ? `<span class="anc">${parents.length > 2 ? '… › ' : ''}${crumbs.join(' › ')} ›</span>` : ''}<b class="cur">${esc(nodeLabel(current))}</b></span>
    <span class="dim">${current.w}×${current.h}</span>
    <button type="button" class="btn tiny ghost" data-act="copy-sel" title="Copy a CSS selector for this element">Copy selector</button>
    <span class="sr-only" role="status"></span>`;
}

let asked = 0;
const selectPath = (path: number[], openIt = true): void => {
  const mine = ++asked; // holding an arrow key: only the last answer counts
  void send({ type: 'select:path', path }).then((sel) => { if (mine === asked) setSelection(sel, openIt); });
};

// A selector good enough to paste into the console or a test.
function cssSelectorOf(sel: Selection): string {
  return sel.domPath.slice(1).map((n) => {
    if (n.id) return `#${n.id}`;
    const cls = n.classes.length ? `.${n.classes.join('.')}` : '';
    return `${n.tag}${cls}`;
  }).join(' > ');
}

// ───────────── render ─────────────
// The two panes stay in place and only their contents change, so the tree keeps
// its scroll position and focus.
function panes(root: HTMLElement): void {
  if ($maybe('.tree-pane', root)) return;
  root.innerHTML = `
    <section class="tree-pane" aria-label="Page elements">
      <header class="dom-sum"></header>
      <ol class="dom-list" role="tree" aria-label="Page elements"></ol>
    </section>
    <div class="divider" role="separator" tabindex="0" aria-label="Size of the element tree" aria-valuemin="20" aria-valuemax="80"></div>
    <div class="code-pane"></div>`;
  root.classList.add('split');
  initSplit(root, $('.tree-pane', root), $('.divider', root));
}

let drawn: Selection | null = null;
let drawnHidden = false; // a hidden tab can't be scrolled to the row and line in question

export function shown(): void { if (S.selection && drawnHidden) render(); }

export function render(openIt = true): void {
  const root = $('#inspect');
  const sel = S.selection;
  if (!sel) { root.classList.remove('split'); root.innerHTML = waitingHtml(); ensureRoot(); emit('counts'); return; }
  panes(root);
  const warnN = warningsOf(sel.layout).length;
  const tabs: [SubTab, string][] = [['component', 'Component'], ['layout', `Layout${warnN ? ` <span class="n warn">${warnN}</span>` : ''}`]];
  $('.dom-sum', root).innerHTML = headHtml(sel);
  $('.code-pane', root).innerHTML = `
    <div class="seg" role="tablist" aria-label="Inspect views">
      ${tabs.map(([k, label]) => `<button type="button" role="tab" data-sub="${k}" aria-selected="${k === subTab}">${label}</button>`).join('')}
    </div>
    <div class="sub-body" role="tabpanel">
      ${subTab === 'component' ? componentHtml(sel) : layoutHtml(sel.layout)}
    </div>`;
  if (drawn !== sel) { drawn = sel; $('.code-pane', root).scrollTop = 0; }
  drawnHidden = !root.checkVisibility();
  drawTree();
  void reveal(sel, openIt);
  if (subTab === 'component') void loadCode(sel);
  emit('counts');
}

export function showLayout(): void { subTab = 'layout'; render(); }

const setSelection = (sel: Selection | null | undefined, openIt = true): void => {
  if (sel) { S.selection = sel; render(openIt); }
};

export function init(startPick: () => void): void {
  const root = $('#inspect');
  root.addEventListener('click', (e) => {
    const sub = closest(e, '[data-sub]')?.dataset.sub;
    if (isSubTab(sub)) { subTab = sub; render(); return; }
    const path = pathOf(closest(e, '[data-path]'));
    if (path) {
      if (closest(e, '.dom-twist')) void twist(path); else selectPath(path);
      return;
    }
    const act = closest<HTMLElement>(e, '[data-act]');
    switch (act?.dataset.act) {
      case 'pick': startPick(); break;
      case 'copy-sel': if (S.selection) void copyText(act, cssSelectorOf(S.selection)); break;
      case 'goto-errors': emit('goto-errors'); break;
    }
  });
  // Arrow keys: between the sub-tabs, and through the tree.
  root.addEventListener('keydown', (e) => {
    const tab = closest(e, '[data-sub]');
    if (tab && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      const all = $$('[data-sub]', root);
      const i = all.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : -1);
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
