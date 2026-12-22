// Where a request is written in the project: the HTTP call whose method and URL
// match. A service that builds an Observable is not on the call stack when the
// request leaves, so the stack alone never shows it. This is a text match, not a
// trace, and the panel says so.

export interface Definition { file: string; line: number; score: number }
export interface HttpCall { method: string; url: string; line: number }

// Blank out comments, keeping every newline and offset, without touching strings.
export function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`/g,
    (m) => (m.startsWith('/') ? m.replace(/[^\n]/g, ' ') : m));
}

// Index just after the `>` that closes the `<` at `i`, or -1.
function skipGeneric(text: string, i: number): number {
  let depth = 0;
  for (let j = i; j < text.length && j < i + 400; j++) {
    if (text[j] === '<') depth++;
    else if (text[j] === '>' && text[j - 1] !== '=' && --depth === 0) return j + 1;
  }
  return -1;
}

const STRING = /^\s*(?:'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`)/;

// `http.get<T>('/x')`, `fetch('/x', { method: 'POST' })`, `httpResource(() => '/x')`.
export function findHttpCalls(source: string): HttpCall[] {
  const text = stripComments(source);
  const calls: HttpCall[] = [];
  const re = /(?:([\w$]+)(?:\(\s*\))?\s*\.\s*(get|post|put|patch|delete|head)|\b(fetch|httpResource))\b/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    let i = re.lastIndex;
    while (/\s/.test(text[i] ?? '')) i++;
    if (text[i] === '<') i = skipGeneric(text, i);
    if (i < 0 || text[i] !== '(') continue;
    let rest = text.slice(i + 1, i + 600);
    if (m[3] === 'httpResource') rest = rest.replace(/^\s*\(\s*\)\s*=>\s*\(?\s*(?:\{\s*url\s*:)?/, '');
    // `this.api + '/products'`: the part before the literal is the base URL.
    rest = rest.replace(/^\s*[\w$.]+(?:\(\s*\))?\s*\+\s*(?=['"`])/, '');
    const s = STRING.exec(rest);
    let url = s?.[1] ?? s?.[2] ?? s?.[3];
    if (url === undefined) continue;
    // `'/users/' + id`: the added part is one more segment.
    if (url.endsWith('/') && /^\s*\+/.test(rest.slice(s?.[0].length ?? 0))) url += '${}';
    // `params.get('id')` is not a request: want an HTTP client, or a URL with a slash.
    if (m[2] && !/http/i.test(m[1] ?? '') && !url.includes('/')) continue;
    let method = (m[2] ?? '').toUpperCase();
    if (m[3] === 'httpResource') method = 'GET';
    if (m[3] === 'fetch') method = /^[^)]*?\bmethod\s*:\s*['"`](\w+)/.exec(rest.slice(s?.[0].length ?? 0))?.[1]?.toUpperCase() ?? 'GET';
    calls.push({ method, url, line: text.slice(0, m.index).split('\n').length });
  }
  return calls;
}

const segments = (path: string): string[] => path.split('/').filter(Boolean);

// How well a written URL matches a sent one: the number of fixed path segments
// that agree, reading from the end. `${…}` stands for any one segment, and a
// leading one (`${apiUrl}/products`) for the base URL. 0 means no match.
export function matchScore(written: string, sent: string): number {
  let path: string, host: string;
  try { ({ pathname: path, host } = new URL(sent)); } catch { return 0; }
  const named = /^https?:\/\/([^/${]+)(?=\/|$)/.exec(written)?.[1];
  if (named && named !== host) return 0;
  const clean = written.replace(/\$\{[^}]*\}/g, '*').split(/[?#]/)[0] ?? '';
  const want = segments(clean.replace(/^https?:\/\/[^/]+/, '').replace(/^\*(?=\/)/, ''));
  const have = segments(path);
  if (!want.length || want.length > have.length) return 0;
  let fixed = 0;
  for (let k = 1; k <= want.length; k++) {
    const w = want[want.length - k] ?? '';
    const h = have[have.length - k] ?? '';
    if (w === '*') continue;
    if (w !== h) return 0;
    fixed++;
  }
  return fixed;
}

export function findDefinitions(sources: Iterable<[string, string]>, method: string, url: string): Definition[] {
  const found: Definition[] = [];
  for (const [file, text] of sources) {
    if (!/\.ts$/.test(file) || /\.(spec|test|d)\.ts$/.test(file)) continue;
    for (const c of findHttpCalls(text)) {
      const score = c.method === method.toUpperCase() ? matchScore(c.url, url) : 0;
      if (score) found.push({ file, line: c.line, score });
    }
  }
  const best = Math.max(0, ...found.map((d) => d.score));
  return found.filter((d) => d.score === best).slice(0, 3);
}

export interface Timed { id: string; method: string; start: number; end?: number | null }
const SOON_MS = 500;
// Reads set off by the response can start a few ms before its end is recorded.
const EARLY_MS = 50;
const reads = (m: string): boolean => m === 'GET' || m === 'HEAD';

// A change (POST, PUT, …) and the reads that began right after it finished, in
// either direction. Timing only: the panel must not present it as cause.
export function nearbyCalls<T extends Timed>(n: T, all: T[]): { after: T[]; before: T[] } {
  const soon = (change: Timed, read: Timed): boolean => change.end != null && read.start >= change.end - EARLY_MS && read.start > change.start && read.start - change.end <= SOON_MS;
  return {
    after: reads(n.method) ? [] : all.filter((x) => reads(x.method) && soon(n, x)),
    before: reads(n.method) ? all.filter((x) => !reads(x.method) && soon(x, n)) : [],
  };
}
