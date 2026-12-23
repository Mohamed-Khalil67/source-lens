// Code view: real source lines inside the panel, read from the dev server's
// source maps (sourcesContent). No editor or file access needed.
import { allSources, findSource } from '../../shared/sourcemap';
import { closest, esc } from './dom';
import { fileLink } from './editor';
import { pageScripts } from './rpc';

// ───────────── tiny syntax highlighter (TS / HTML) ─────────────
const TS_KEYWORDS = new Set('abstract as async await break case catch class const constructor continue debugger declare default delete do else enum export extends false finally for from function get if implements import in instanceof interface let new null of private protected public readonly return set static super switch this throw true try type typeof undefined var void while yield'.split(' '));

function highlightTs(line: string): string {
  const re = /(\/\/.*$|\/\*.*?\*\/)|(`(?:\\.|[^`])*`?|'(?:\\.|[^'])*'?|"(?:\\.|[^"])*"?)|(@[A-Za-z_]\w*)|(\b\d[\d_.]*\b)|([A-Za-z_$][\w$]*)|(\s+)|([^\w\s])/g;
  let out = '';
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

function highlightHtml(line: string): string {
  const re = /(<!--.*?-->)|(<\/?[\w-]+)|([[(]{1,2}[\w.-]+[\])]{1,2}|\*?[\w:.-]+(?==))|("[^"]*"?|'[^']*'?)|(\{\{.*?\}\}|@(?:if|else|for|switch|case|default|defer|empty|let)\b)|(\/?>)|([^<"'{@[(*\w/>]+|.)/g;
  let out = '';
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

const highlight = (file: string, line: string): string => (/\.html?$/i.test(file) ? highlightHtml(line) : highlightTs(line));

// ───────────── snippet rendering ─────────────
export type Tone = 'focus' | 'error' | 'warn';
export interface SnippetOptions { before?: number; after?: number; tone?: Tone; label?: string; whole?: boolean }

// HTML for a code block. `line` is 1-based. The block carries the data it
// needs to re-render itself larger ("Show more").
export function snippetHtml(file: string, text: string, line: number, { before = 3, after = 3, tone = 'focus', label, whole = false }: SnippetOptions = {}): string {
  const lines = text.split('\n');
  const from = whole ? 1 : Math.max(1, line - before);
  const to = whole ? lines.length : Math.min(lines.length, line + after);
  const width = String(to).length;
  const rows: string[] = [];
  for (let n = from; n <= to; n++) {
    rows.push(`<div class="ln${n === line ? ` hl ${tone}` : ''}"><span class="no" style="--w:${width}ch">${n}</span><code>${highlight(file, lines[n - 1] ?? '') || ' '}</code></div>`);
  }
  const canGrow = from > 1 || to < lines.length;
  return `
    <figure class="code${whole ? ' whole' : ''}" data-file="${esc(file)}" data-line="${line}" data-tone="${tone}" data-before="${before}" data-after="${after}">
      <figcaption>${fileLink(file, line, null, label)}<button type="button" class="btn tiny primary" data-open-file="${esc(file)}" data-line="${line}" data-col="1" title="Open ${esc(file)}:${line} in your editor">Open in editor</button>${canGrow ? `<button type="button" class="btn tiny ghost" data-grow>${before >= 20 ? 'Show less' : 'Show more'}</button>` : ''}</figcaption>
      <div class="lines" role="region" aria-label="Source of ${esc(file)} around line ${line}" tabindex="0">${rows.join('')}</div>
    </figure>`;
}

// A whole file scrolls in its own box: start it at the line in question.
export function showLine(box: Element): void {
  const lines = box.querySelector('.lines');
  const hit = lines?.querySelector('.hl');
  if (lines && hit) lines.scrollTop += hit.getBoundingClientRect().top - lines.getBoundingClientRect().top - 3 * hit.clientHeight;
}

// Looks up the source and renders it.
export async function projectSources(): Promise<[string, string][]> {
  return allSources(await pageScripts(true));
}

export async function codeBlock(file: string | null | undefined, line: number | null | undefined, opts: SnippetOptions = {}): Promise<string> {
  if (!file || !line) return '';
  let text = await findSource(file, await pageScripts());
  text ??= await findSource(file, await pageScripts(true)); // a lazy chunk may have loaded since
  if (text == null) return `<p class="note code-missing">Source not available in the page's source maps. ${fileLink(file, line, null, 'Open in editor')}</p>`;
  return snippetHtml(file, text, line, opts);
}

const isTone = (t: string | undefined): t is Tone => t === 'focus' || t === 'error' || t === 'warn';

// "Show more / less" on any code block.
document.addEventListener('click', (e) => {
  const b = closest(e, '[data-grow]');
  const fig = b?.closest<HTMLElement>('figure.code');
  if (!fig) return;
  const { file = '', line = '1', tone } = fig.dataset;
  const big = Number(fig.dataset.before) < 20;
  void (async () => {
    const text = await findSource(file, await pageScripts());
    if (text == null) return;
    const t = document.createElement('template');
    t.innerHTML = snippetHtml(file, text, Number(line), { before: big ? 20 : 3, after: big ? 20 : 3, tone: isTone(tone) ? tone : 'focus' }).trim();
    const next = t.content.firstElementChild;
    if (next) fig.replaceWith(next);
  })();
});

// ───────────── template line for a picked element ─────────────
// The matching itself lives in shared/template (the page-side jump uses it too).
export { findTemplateLine } from '../../shared/template';
import { templateFor as templateForScripts } from '../../shared/template';

// Template for a component, looked up in this page's source maps.
export async function templateFor(tsFile: string): Promise<{ file: string; text: string; inline?: boolean } | null> {
  return templateForScripts(tsFile, await pageScripts());
}
