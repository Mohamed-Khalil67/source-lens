// The Types view of a call: TypeScript interfaces and an Angular service method
// generated from its JSON response.
import type { NetEntry } from '../../../shared/messages';
import { angularService, suggestName, toTypeScript } from '../../../shared/schema';
import { $, $maybe, closest, copyText, esc } from '../../core/dom';

const names = new Map<string, string>(); // call id → the name the user typed
let dates: 'string' | 'Date' = 'string';

const text = (n: NetEntry): string => n.resBody?.text ?? '';
export const hasTypes = (n: NetEntry): boolean => /^\s*[[{]/.test(text(n));

function generate(n: NetEntry): { ts: string; svc: string } | null {
  let value: unknown;
  try { value = JSON.parse(text(n)) as unknown; } catch { return null; }
  const rootName = names.get(n.id) || suggestName(n.url);
  return {
    ts: toTypeScript(value, rootName, { dates }),
    svc: angularService({ method: n.method, url: n.url, hasBody: !!n.reqBody?.text, rootName, isArrayRoot: Array.isArray(value) }),
  };
}

export function typesHtml(n: NetEntry): string {
  const g = generate(n);
  if (!g) return `<p class="note">${n.resBody?.truncated ? 'This response is over 200 KB, so only its start was kept. Types need the whole response.' : 'This response is not valid JSON.'}</p>`;
  const block = (title: string, kind: 'ts' | 'svc', code: string): string => `
    <div class="code-head"><span>${title}</span><span><button type="button" class="btn small" data-copy-types="${kind}">Copy</button><span role="status" class="saved"></span></span></div>
    <pre class="ty-code" data-types="${kind}">${esc(code)}</pre>`;
  return `<div class="ty-line">
      <label for="ty-name">Name</label><input id="ty-name" type="text" value="${esc(names.get(n.id) ?? suggestName(n.url))}" spellcheck="false" autocomplete="off">
      <label for="ty-dates">Dates</label><select id="ty-dates">${(['string', 'Date'] as const).map((d) => `<option${d === dates ? ' selected' : ''}>${d}</option>`).join('')}</select></div>
    ${block('Interfaces', 'ts', g.ts)}
    ${block('Angular service', 'svc', g.svc)}
    <p class="note">Fields missing from some array items are optional. Check <code>null</code> and union types against your API contract.</p>`;
}

export const clear = (): void => names.clear();

export function init(root: HTMLElement, current: () => NetEntry | undefined): void {
  // Only the code changes, so the Name field keeps its focus while typing.
  const refresh = (n: NetEntry): void => {
    const g = generate(n);
    if (!g || !$maybe('#ty-name', root)) return;
    $('[data-types="ts"]', root).textContent = g.ts;
    $('[data-types="svc"]', root).textContent = g.svc;
  };
  root.addEventListener('input', (e) => {
    const n = current();
    if (!n || !(e.target instanceof HTMLInputElement) || e.target.id !== 'ty-name') return;
    names.set(n.id, e.target.value.trim());
    refresh(n);
  });
  root.addEventListener('change', (e) => {
    const n = current();
    if (!n || !(e.target instanceof HTMLSelectElement) || e.target.id !== 'ty-dates') return;
    dates = e.target.value === 'Date' ? 'Date' : 'string';
    refresh(n);
  });
  root.addEventListener('click', (e) => {
    const b = closest(e, '[data-copy-types]');
    const n = current();
    const g = b && n ? generate(n) : null;
    if (b && g) void copyText(b, b.dataset.copyTypes === 'ts' ? g.ts : g.svc);
  });
}
