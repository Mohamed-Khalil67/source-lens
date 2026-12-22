// Errors tab: the page's errors and warnings, each with the line of code behind
// it. Everything else the page logs is in the browser's own console (F12).
import { on, emit } from '../../core/bus';
import { $, chipGroup, esc, input, setChip } from '../../core/dom';
import { fileLink } from '../../core/editor';
import { send } from '../../core/rpc';
import { S, type PanelError } from '../../core/state';
import * as errors from './errors';

let getLevel = (): string[] => ['all'];
const rows = new Map<string, HTMLElement>(); // error key → row, oldest first
const MAX_ROWS = 200; // as many as the page keeps

const list = (): HTMLElement => $('#err-list');

function rowHtml(e: PanelError): string {
  const loc = errors.appFrame(e)?.orig;
  return `
    <span class="err-ico" aria-hidden="true"></span>
    <details class="err-more">
      <summary><span class="err-times"${e.count > 1 ? '' : ' hidden'}>${e.count}</span><span class="err-text">${esc(e.message)}</span>${e.code ? ' <span class="badge">Angular</span>' : ''}</summary>
      <div class="err-body"><p class="note">Loading…</p></div>
    </details>
    <span class="err-src">${loc ? fileLink(loc.file, loc.line, loc.col, `${loc.file.split('/').pop() ?? loc.file}:${loc.line}`) : ''}</span>`;
}

function upsert(e: PanelError): void {
  if (!errors.listed(e)) return;
  let row = rows.get(e.key);
  const open = row?.querySelector('details')?.open ?? false;
  if (!row) {
    const l = list();
    const stick = l.scrollHeight - l.scrollTop - l.clientHeight < 40;
    row = document.createElement('div');
    row.dataset.level = errors.isWarning(e) ? 'warn' : 'error';
    row.className = `err-row l-${row.dataset.level}`;
    row.dataset.errKey = e.key;
    rows.set(e.key, row);
    row.innerHTML = rowHtml(e);
    l.append(row);
    for (const [key, old] of rows) {
      if (rows.size <= MAX_ROWS) break;
      old.remove();
      rows.delete(key);
      S.errors.delete(key);
    }
    if (stick) l.scrollTop = l.scrollHeight;
  } else {
    row.innerHTML = rowHtml(e);
    if (open) void expand(row, e);
  }
  emit('counts');
}

async function expand(row: HTMLElement, e: PanelError): Promise<void> {
  const details = row.querySelector('details');
  if (!details) return;
  details.open = true;
  $('.err-body', row).innerHTML = await errors.detailHtml(e);
}

// Open one error (from Clicks or Network) and scroll to it.
export function openError(key: string): void {
  showErrors('all');
  const row = rows.get(key);
  const e = S.errors.get(key);
  if (!row || !e) return;
  void expand(row, e);
  row.scrollIntoView({ block: 'nearest' });
}

on('error', upsert);
on('errors-cleared', () => {
  rows.clear();
  list().replaceChildren();
  emit('counts');
});

// ───────────── filters ─────────────
function refilter(): void {
  const level = getLevel()[0] ?? 'all';
  const q = input('#err-q').value.trim().toLowerCase();
  // The row's text covers the message, the expanded explanation and the file name.
  for (const row of rows.values()) {
    row.hidden = !((level === 'all' || row.dataset.level === level) && (!q || (row.textContent ?? '').toLowerCase().includes(q)));
  }
  $('#err-levels [data-value="error"] .n').textContent = String(errors.errorCount() || '');
  $('#err-levels [data-value="warn"] .n').textContent = String(errors.warningCount() || '');
  $('#err-empty').hidden = rows.size > 0;
  $('#err-nomatch').hidden = !rows.size || [...rows.values()].some((r) => !r.hidden);
}
on('counts', refilter);

export function showErrors(level: 'all' | 'error'): void {
  setChip($('#err-levels'), level);
  input('#err-q').value = '';
  refilter();
}

export function init(): void {
  getLevel = chipGroup($('#err-levels'), refilter);
  input('#err-q').addEventListener('input', refilter);
  $('#err-clear').addEventListener('click', () => { void send({ type: 'clear:errors' }).then(errors.clear); });

  // Expanding a row loads its explanation and code.
  list().addEventListener('toggle', (e) => {
    const details = e.target;
    if (!(details instanceof HTMLDetailsElement) || !details.open) return;
    const row = details.closest<HTMLElement>('.err-row');
    const err = row?.dataset.errKey ? S.errors.get(row.dataset.errKey) : undefined;
    if (row && err) void expand(row, err);
  }, true);
}
