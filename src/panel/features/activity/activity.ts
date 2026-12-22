// Clicks tab: each click with the line that handles it and what followed, and a
// report to paste into a bug or a chat.
import { NOTHING, report, stepsFor, type Step } from '../../../shared/timeline';
import { emit } from '../../core/bus';
import { $, closest, copyText, esc } from '../../core/dom';
import { fileLink } from '../../core/editor';
import { fmtMs } from '../../core/format';
import { S } from '../../core/state';
import { send } from '../../core/rpc';

const SHOWN = 30;
const opened = new Set<string>(); // folded console lists the user opened
const base = (file: string): string => file.split('/').pop() ?? file;

function stepsOf(i: number): Step[] {
  const c = S.clicks[i];
  if (!c) return [];
  return stepsFor(c, S.clicks[i + 1]?.time ?? null, { navs: S.navs, net: [...S.net.values()], errors: [...S.errors.values()], logs: S.logs });
}

function stepHtml(s: Step, start: number): string {
  const label = { nav: 'Page changed to', net: 'Request', error: 'Error', warn: 'Warning', log: 'Console' }[s.kind];
  const body = s.kind === 'net' ? `<button type="button" class="link" data-req="${esc(s.id)}">${esc(s.text)}</button>`
    : s.kind === 'error' || s.kind === 'warn' ? `<button type="button" class="link" data-err-key="${esc(s.key)}">${esc(s.text)}</button>`
      : `<span>${esc(s.text)}</span>`;
  return `<li class="step ${s.kind}${s.kind === 'error' || (s.kind === 'net' && s.bad) ? ' bad' : ''}"><span class="when">+${fmtMs(Math.max(0, s.at - start))}</span> <b>${label}</b> ${body}</li>`;
}

function cardHtml(i: number): string {
  const c = S.clicks[i];
  if (!c) return '';
  const steps = stepsOf(i);
  const where = c.file
    ? `${fileLink(c.file, c.line, 1, `${base(c.file)}${c.line ? `:${c.line}` : ''}`)}${c.line && !c.exact ? ' <span class="dim">approximate</span>' : ''}${!c.line ? ' <span class="dim">template line not found</span>' : c.bound ? '' : ' <span class="dim">the element; no handler found on it</span>'}`
    : '<span class="dim">No source found for this element</span>';
  // App logs can be many: fold them so requests and errors stay in view.
  const logs = steps.filter((s) => s.kind === 'log');
  const main = logs.length > 3 ? steps.filter((s) => s.kind !== 'log') : steps;
  const list = (items: Step[]): string => `<ol class="steps">${items.map((s) => stepHtml(s, c.time)).join('')}</ol>`;
  const folded = main === steps ? '' : `<details data-id="${esc(c.id)}"${opened.has(c.id) ? ' open' : ''}><summary>${logs.length} console messages</summary>${list(logs)}</details>`;
  return `<article class="click">
    <header><h3>Clicked <code>&lt;${esc(c.tag)}&gt;</code> ${c.label ? `“${esc(c.label)}”` : ''}</h3>
      <button type="button" class="btn tiny ghost" data-copy-click="${esc(c.id)}">Copy report</button><span role="status" class="saved"></span></header>
    <div class="where">${where}</div>
    ${c.code ? `<code class="tpl">${esc(c.code)}</code>` : ''}
    ${steps.length ? `${main.length ? list(main) : ''}${folded}` : `<p class="note">${c.time < clearedAt ? 'Requests or messages were cleared after this click.' : NOTHING}</p>`}
  </article>`;
}

let timer = 0;
let clearedAt = 0;
export function dataCleared(): void {
  clearedAt = performance.timeOrigin + performance.now();
  refresh();
}
export function refresh(): void {
  // Not restarted by later events: a chatty app must not starve the tab.
  if (timer) return;
  timer = window.setTimeout(() => {
    timer = 0;
    const list: string[] = [];
    for (let i = S.clicks.length - 1; i >= 0 && list.length < SHOWN; i--) list.push(cardHtml(i));
    $('#act-list').innerHTML = list.join('');
    $('#act-empty').hidden = !!list.length;
    $('#act-note').hidden = !list.length;
    $('#act-count').textContent = String(S.clicks.length || '');
  }, 150);
}

export function clear(): void {
  S.clicks = []; S.navs = []; S.logs = [];
  clearedAt = 0;
  refresh();
}

export function init(open: { request: (id: string) => void; error: (key: string) => void }): void {
  $('#act-list').addEventListener('click', (e) => {
    const req = closest(e, '[data-req]')?.dataset.req;
    if (req) { emit('goto-tab', 'network'); open.request(req); return; }
    const err = closest(e, '[data-err-key]')?.dataset.errKey;
    if (err) { open.error(err); return; }
    const copy = closest(e, '[data-copy-click]');
    const i = S.clicks.findIndex((c) => c.id === copy?.dataset.copyClick);
    const c = S.clicks[i];
    if (copy && c) void copyText(copy, report(c, stepsOf(i)));
  });
  $('#act-list').addEventListener('toggle', (e) => {
    const d = e.target;
    if (!(d instanceof HTMLDetailsElement) || !d.dataset.id) return;
    if (d.open) opened.add(d.dataset.id); else opened.delete(d.dataset.id);
  }, true);
  for (const id of ['#net-clear', '#con-clear']) $(id).addEventListener('click', () => { if (id === '#con-clear') S.logs = []; dataCleared(); });
  $('#act-clear').addEventListener('click', () => {
    void send({ type: 'clear:activity' });
    S.clicks = []; S.navs = [];
    refresh();
  });
  refresh();
}
