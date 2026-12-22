// Console tab: everything the page logs, in one list and in time order, like the
// browser's console. Each message carries the line of your code behind it.
import type { LogMsg, Val } from '../../../shared/messages';
import { isAppFrame, mapStack } from '../../../shared/sourcemap';
import { on, emit } from '../../core/bus';
import { $, $$, closest, esc, input } from '../../core/dom';
import { fileLink } from '../../core/editor';
import { val } from '../../core/format';
import { send } from '../../core/rpc';
import { S, type PanelError } from '../../core/state';
import * as errors from './errors';

type Level = 'log' | 'info' | 'debug' | 'warn' | 'error';
const MAX_ROWS = 500;

// Repeats that follow each other share a row, as in the browser's console.
let last: { sig: string; row: HTMLElement; count: number } | null = null;
const seen = new Map<string, number>(); // error key → occurrences already listed
let openRequest: (netId: string) => void = () => {};

const list = (): HTMLElement => $('#con-list');
const base = (file: string): string => file.split('/').pop()?.split('?')[0] ?? file;
// Top-level strings print as text; everything else as a value you can open.
const argHtml = (a: Val): string => (a.t === 'str' ? esc(a.v) : val(a));

function append(row: HTMLElement): void {
  const l = list();
  const stick = l.scrollHeight - l.scrollTop - l.clientHeight < 40;
  l.append(row);
  while (l.children.length > MAX_ROWS) l.firstElementChild?.remove();
  applyFilter(row);
  if (stick) l.scrollTop = l.scrollHeight;
}

// The row for `sig`: the one just added if it repeats, otherwise a new one.
function rowFor(sig: string, level: Level, inner: string, times: number): { row: HTMLElement; fresh: boolean } {
  if (last && last.sig === sig && last.row.isConnected) {
    last.count += times;
    const badge = $('.con-times', last.row);
    badge.textContent = String(last.count);
    badge.hidden = false;
    return { row: last.row, fresh: false };
  }
  const row = document.createElement('div');
  row.className = `con-row l-${level}`;
  row.innerHTML = `<span class="con-ico" aria-hidden="true"></span><div class="con-msg"><span class="con-times"${times > 1 ? '' : ' hidden'}>${times}</span>${inner}</div><span class="con-src"></span>`;
  last = { sig, row, count: times };
  append(row);
  return { row, fresh: true };
}

// ───────────── logs ─────────────
// Where a message was logged: the first frame of your code, through source maps.
async function locate(row: HTMLElement, stack: string): Promise<void> {
  if (!stack) return;
  // Skip the dev server's own wrapper around console.
  const frames = (await mapStack(stack, 8)).filter((x) => !/\/@vite\/|\/@fs\/|pptr:|__puppeteer/.test(x.url));
  const f = frames.find(isAppFrame) ?? frames.find((x) => x.orig) ?? frames[0];
  if (!f) return;
  $('.con-src', row).innerHTML = f.orig
    ? fileLink(f.orig.file, f.orig.line, f.orig.col, `${base(f.orig.file)}:${f.orig.line}`)
    : `<span title="${esc(f.file)}">${esc(base(f.file))}:${f.line}</span>`;
}

export function addLog(m: LogMsg): void {
  const args = m.args.map(argHtml).join(' ');
  const { row, fresh } = rowFor(`${m.level}|${JSON.stringify(m.args).slice(0, 2000)}|${m.stack.split('\n')[0] ?? ''}`, m.level, `<span class="con-text">${args}</span>`, 1);
  if (fresh) void locate(row, m.stack);
  emit('counts');
}

// ───────────── errors, warnings and failed requests ─────────────
// The browser's console says "Uncaught" before what nothing caught.
function headline(e: PanelError): string {
  if (e.kind === 'promise') return `Uncaught (in promise) ${e.message}`;
  return e.kind === 'error' && !e.message.startsWith('Uncaught') ? `Uncaught ${e.message}` : e.message;
}

function setLocation(row: HTMLElement, e: PanelError): void {
  const loc = errors.appFrame(e)?.orig;
  if (loc) $('.con-src', row).innerHTML = fileLink(loc.file, loc.line, loc.col, `${base(loc.file)}:${loc.line}`);
}

function addError(e: PanelError, times: number): void {
  const inner = `<details class="con-more"><summary><span class="con-text">${esc(headline(e))}</span></summary><div class="con-body"><p class="note">Loading…</p></div></details>`;
  const { row } = rowFor(`err|${e.key}`, errors.isWarning(e) ? 'warn' : 'error', inner, times);
  row.dataset.errKey = e.key;
  setLocation(row, e);
}

// A new occurrence gets listed; a change to a listed one (its stack was mapped
// to your source) only updates its rows.
function upsert(e: PanelError): void {
  const times = e.count - (seen.get(e.key) ?? 0);
  if (times > 0) {
    seen.set(e.key, e.count);
    addError(e, times);
  } else {
    for (const row of $$(`.con-row[data-err-key="${CSS.escape(e.key)}"]`, list())) setLocation(row, e);
  }
  emit('counts');
}

// What the page logged before the panel opened, errors in between the rest.
export function load(errs: PanelError[], logs: LogMsg[]): void {
  const items: { time: number; add: () => void }[] = logs.map((m) => ({ time: m.time, add: () => addLog(m) }));
  for (const e of errs) {
    const times = e.times ?? [e.first];
    seen.set(e.key, e.count);
    times.forEach((time, i) => items.push({ time, add: () => addError(e, i ? 1 : Math.max(1, e.count - times.length + 1)) }));
  }
  items.sort((a, b) => a.time - b.time).forEach((i) => i.add());
}

async function expand(row: HTMLElement, e: PanelError): Promise<void> {
  const details = row.querySelector<HTMLDetailsElement>('.con-more');
  if (!details) return;
  details.open = true;
  $('.con-body', row).innerHTML = await errors.detailHtml(e);
}

// Open one error (from Clicks or Network) and scroll to it.
export function openError(key: string): void {
  showErrors();
  const row = $$(`.con-row[data-err-key="${CSS.escape(key)}"]`, list()).at(-1);
  const e = S.errors.get(key);
  if (!row || !e) return;
  void expand(row, e);
  row.scrollIntoView({ block: 'nearest' });
}

on('error', upsert);
on('errors-cleared', () => {
  seen.clear();
  last = null;
  list().replaceChildren();
  $('#con-nomatch').hidden = true;
  $('#con-empty').hidden = false;
  emit('counts');
});

// ───────────── filter ─────────────
function applyFilter(row: HTMLElement, q = input('#con-q').value.trim().toLowerCase()): void {
  // The row's text covers the message, the opened detail and the file name.
  row.hidden = !!q && !(row.textContent ?? '').toLowerCase().includes(q);
}
function refilter(): void {
  const q = input('#con-q').value.trim().toLowerCase();
  const rows = $$('.con-row', list());
  for (const row of rows) applyFilter(row, q);
  $('#con-empty').hidden = rows.length > 0;
  $('#con-nomatch').hidden = !rows.length || rows.some((r) => !r.hidden);
}
on('counts', refilter);

export function showErrors(): void {
  input('#con-q').value = '';
  refilter();
  $$('.con-row.l-error', list()).at(-1)?.scrollIntoView({ block: 'nearest' });
}

export function init(handlers: { request: (netId: string) => void }): void {
  openRequest = handlers.request;
  input('#con-q').addEventListener('input', refilter);
  $('#con-clear').addEventListener('click', () => {
    void send({ type: 'clear:logs' }).then(() => send({ type: 'clear:errors' })).then(errors.clear);
  });

  // Expanding a row loads its explanation and code.
  list().addEventListener('toggle', (e) => {
    const details = e.target;
    if (!(details instanceof HTMLDetailsElement) || !details.classList.contains('con-more') || !details.open) return;
    const row = details.closest<HTMLElement>('.con-row');
    const err = row?.dataset.errKey ? S.errors.get(row.dataset.errKey) : undefined;
    if (row && err) void expand(row, err);
  }, true);
  list().addEventListener('click', (e) => {
    const b = closest(e, 'button[data-net-id]');
    if (b) openRequest(b.dataset.netId ?? '');
  });
}
