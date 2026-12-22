// What followed a click: page changes, requests, errors and console messages,
// in time order. They are linked by time only, and the panel says so.
import type { ClickEntry, ErrorEntry, LogMsg, NavEntry, NetEntry, Val } from './messages';

export const WINDOW_MS = 5000;
// A step's clock is read in the page world, the click's in ours.
const SKEW_MS = 5;

export type Step =
  | { kind: 'nav'; at: number; text: string }
  | { kind: 'net'; at: number; text: string; id: string; bad: boolean }
  | { kind: 'error' | 'warn'; at: number; text: string; key: string }
  | { kind: 'log'; at: number; text: string };

export interface Seen { navs: NavEntry[]; net: NetEntry[]; errors: ErrorEntry[]; logs: LogMsg[] }

// Query and matrix values can hold tokens: keep the names, hide the values.
const hideValues = (text: string): string => text.replace(/([?&;][\w.[\]-]+=)[^&;#\s"')]+/g, '$1…');
// Letters outside ASCII as letters, not %D9%85: only when they decode to
// visible ones, so a URL can't hide or reorder what is shown.
export const readableUrl = (url: string): string => url.replace(/(?:%[89a-f][\da-f])+/gi, (m) => {
  try { const s = decodeURIComponent(m); return /[\p{C}\p{Z}]/u.test(s) ? m : s; } catch { return m; }
});
export function safeUrl(url: string): string {
  const at = url.indexOf('#');
  const head = at < 0 ? url : url.slice(0, at);
  // A fragment that is a route (#/cart) is kept; any other can hold a token.
  const route = at >= 0 && url[at + 1] === '/' ? `#${safeUrl(url.slice(at + 1))}` : '';
  const [path = '', ...rest] = head.split('?');
  const query = rest.join('?');
  const hidden = query ? `?${query.split('&').map((p) => (p.includes('=') ? `${p.split('=')[0] ?? ''}=…` : '…')).join('&')}` : '';
  return readableUrl(hideValues(path.replace(/\/\/[^/@]*@/, '//')) + hidden) + route;
}
const scrub = (text: string): string => hideValues(text.replace(/\bhttps?:\/\/[^\s"')]+/g, (u) => safeUrl(u)))
  .replace(/\bBearer\s+[\w.~+/=-]+/gi, 'Bearer …')
  .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '…token…');

const valText = (v: Val | undefined): string => {
  switch (v?.t) {
    case 'str': case 'num': case 'bool': case 'fn': case 'node': case 'other': return v.v;
    case 'null': return 'null';
    case 'undef': return 'undefined';
    case 'signal': return valText(v.v);
    case 'obs': return v.v;
    case 'arr': return `Array(${v.len})`;
    case 'obj': return v.ctor ?? 'Object';
    default: return '';
  }
};
// The start of a text, never ending in half an emoji.
export const startOf = (s: string, n: number): string => s.slice(0, n).replace(/[\uD800-\uDBFF]$/, '');
const clip = (s: string, n = 160): string => (s.length > n ? `${startOf(s, n)}…` : s);

export function stepsFor(click: ClickEntry, next: number | null, seen: Seen): Step[] {
  const from = click.time - SKEW_MS;
  const to = Math.min(next ?? Infinity, click.time + WINDOW_MS);
  const within = (t: number): boolean => t >= from && t < to;
  const steps: Step[] = [];
  for (const n of seen.navs) if (within(n.time)) steps.push({ kind: 'nav', at: n.time, text: safeUrl(n.url) });
  for (const n of seen.net) {
    if (n.kind === 'transfer' || !within(n.start)) continue;
    const status = n.status == null ? 'waiting' : n.status || n.statusText || 'failed';
    steps.push({ kind: 'net', at: n.start, id: n.id, bad: n.status != null && (n.status === 0 || n.status >= 400), text: `${n.method} ${safeUrl(n.url)} → ${status}` });
  }
  for (const e of seen.errors) {
    const at = (e.times ?? [e.first, e.last]).find(within);
    // A failed request is already listed as a request.
    if (at != null && e.kind !== 'http') steps.push({ kind: e.kind === 'warn' ? 'warn' : 'error', at, key: e.key, text: clip(scrub(e.message)) });
  }
  for (const m of seen.logs) {
    if (within(m.time) && m.level !== 'error') steps.push({ kind: 'log', at: m.time, text: clip(scrub(m.args.map(valText).join(' '))) });
  }
  return steps.sort((a, b) => a.at - b.at);
}

export const NOTHING = 'No request, page change or message was recorded after this click.';

export function report(click: ClickEntry, steps: Step[]): string {
  const where = click.file ? `${click.file}${click.line ? `:${click.line}` : ''}${click.line && !click.exact ? ' (approximate)' : ''}` : 'no source found';
  const names = { nav: 'Page changed to', net: 'Request', error: 'Error', warn: 'Warning', log: 'Console' } as const;
  return [
    `Clicked <${click.tag}> "${click.label}" on ${safeUrl(click.url)}`,
    `Source: ${where}`,
    ...(click.code ? [`Template: ${click.code}`] : []),
    '',
    ...(steps.length ? steps.map((s) => `+${Math.max(0, Math.round(s.at - click.time))} ms  ${names[s.kind]}: ${s.text}`) : [NOTHING]),
    '',
    'Steps are linked to the click by timing only.',
  ].join('\n');
}

// The event binding inside the tag that starts on `line`, or failing that the
// tag's own line. `line` is 1-based. Earlier patterns win.
export type Events = 'click' | 'change' | 'submit';
const BINDINGS: Record<Events, RegExp[]> = {
  click: [/\((?:click|dblclick)\)\s*=/, /\[?routerLink\]?\s*=/, /\[?href\]?\s*=/],
  change: [/\((?:change|ngModelChange|input)\)\s*=/],
  submit: [/\((?:ngSubmit|submit)\)\s*=/],
};
export function handlerInTag(text: string, line: number, tag: string, events: Events = 'click'): { line: number; code: string; bound: boolean } | null {
  const lines = text.split('\n');
  if (line < 1 || line > lines.length) return null;
  const lineStart = lines.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0);
  const inLine = (lines[line - 1] ?? '').indexOf(`<${tag}`);
  const start = lineStart + Math.max(0, inLine);
  let quote = '', end = start;
  for (; end < text.length; end++) {
    const c = text[end];
    if (quote) { if (c === quote) quote = ''; } else if (c === '"' || c === "'") quote = c;
    else if (c === '>') break;
  }
  const inTag = text.slice(start, end);
  const hit = BINDINGS[events].map((re) => re.exec(inTag)).find((m) => m !== null);
  const at = hit ? text.slice(0, start + hit.index).split('\n').length : line;
  return { line: at, code: clip((lines[at - 1] ?? '').trim()), bound: !!hit };
}
