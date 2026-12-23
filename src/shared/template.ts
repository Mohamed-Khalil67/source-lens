// Template line for a picked element. Shared by the side panel (Inspect tab)
// and the page-side Alt+click jump, so both find the same line.
import type { ElementDesc, Spot } from './messages';
import { findSource } from './sourcemap';

// A small Angular template reader: enough to know every element's line, static
// classes and attributes, and parent. No dependency, so it can ship in the
// content script.
interface TplNode {
  tag: string; line: number; id: string; classes: string[]; boundClass: boolean;
  attrs: [name: string, value: string][]; text: string; dynamicText: boolean; parent: TplNode | null;
  children: TplNode[];
  fixed: boolean; // every child is always there: no @if, @for, *ngIf or <ng-content> among them
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const BLOCK = /^@(else\s+if|if|else|for|empty|switch|case|default|defer|placeholder|loading|error)\b/;

// Index just past the `)` that closes the `(` at `open`, skipping strings.
function afterParen(s: string, open: number): number {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const c = s.charAt(i);
    if (c === '"' || c === "'" || c === '`') { const end = s.indexOf(c, i + 1); i = end < 0 ? s.length : end; }
    else if (c === '(') depth++;
    else if (c === ')' && --depth === 0) return i + 1;
  }
  return s.length;
}

// Where the markup is: the whole file, or the inline `template:` of a .ts file.
function templateRange(text: string): [number, number] {
  if (text.trimStart().startsWith('<')) return [0, text.length];
  const m = /\btemplate\s*:\s*`/.exec(text);
  if (!m) return [0, text.length];
  const start = m.index + m[0].length;
  const end = text.indexOf('`', start);
  return [start, end < 0 ? text.length : end];
}

export function parseTemplate(text: string): TplNode[] {
  const [start, end] = templateRange(text);
  const src = text.slice(0, end);
  const nodes: TplNode[] = [];
  const stack: TplNode[] = [];
  let line = 1;
  let counted = 0;
  const lineAt = (i: number): number => {
    for (; counted < i; counted++) if (src.charAt(counted) === '\n') line++;
    return line;
  };
  const skipTo = (from: number, mark: string): number => {
    const i = src.indexOf(mark, from);
    return i < 0 ? src.length : i + mark.length;
  };
  const addText = (s: string): void => {
    const top = stack.at(-1);
    if (top) top.text += s;
  };
  for (let i = start; i < src.length;) {
    const rest = src.slice(i, i + 40);
    if (rest.startsWith('<!--')) { i = skipTo(i + 4, '-->'); continue; }
    if (rest.startsWith('{{')) {
      const top = stack.at(-1);
      if (top) top.dynamicText = true;
      i = skipTo(i + 2, '}}');
      continue;
    }
    const close = /^<\/([A-Za-z][\w:-]*)/.exec(rest);
    if (close) {
      const at = stack.map((n) => n.tag).lastIndexOf((close[1] ?? '').toLowerCase());
      if (at >= 0) stack.length = at;
      i = skipTo(i, '>');
      continue;
    }
    const open = /^<([A-Za-z][\w:-]*)/.exec(rest);
    if (open) {
      const node: TplNode = {
        tag: (open[1] ?? '').toLowerCase(), line: lineAt(i), id: '', classes: [], boundClass: false,
        attrs: [], text: '', dynamicText: false, parent: stack.at(-1) ?? null,
        children: [], fixed: true,
      };
      const attr = /\s*([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/y;
      let j = i + open[0].length;
      let structural = false;
      for (;;) {
        attr.lastIndex = j;
        const m = attr.exec(src);
        if (!m) break;
        j = attr.lastIndex;
        const name = (m[1] ?? '').toLowerCase();
        const value = m[2] ?? m[3] ?? m[4] ?? '';
        if (name.startsWith('*')) structural = true;
        if (name === '[innerhtml]') node.fixed = false;
        if (name === 'class') node.classes = value.split(/\s+/).filter((c) => c && !c.includes('{{'));
        else if (name === 'id') node.id = value;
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
      i = src.charAt(j) === '(' ? afterParen(src, j) : j;
      continue;
    }
    if (rest.startsWith('@let ')) { i = skipTo(i, ';'); continue; }
    const c = src.charAt(i);
    if (c !== '{' && c !== '}') addText(c);
    i++;
  }
  return nodes;
}

const squash = (s: string): string => s.replace(/&#(\d+);/g, (_, n: string) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const isWrapper = (tag: string): boolean => tag === 'ng-container' || tag === 'ng-template' || tag === 'ng-content';

// Position rules out lines written the same way, but only where the page must
// have the same children as the template. A match proves nothing: the real line
// can sit beside an @if that happens to give the same count.
function scoreSpot(node: TplNode, spot: Spot | undefined): number {
  const parent = node.parent;
  if (!spot || !parent?.fixed || parent.tag.includes('-') || parent.children.length !== spot.count) return 0;
  return parent.children.indexOf(node) === spot.index ? 0 : -4;
}

// What a line can hold: children it could not have written count against it.
function scoreChildren(node: TplNode, tags: string[] | undefined): number {
  if (!tags?.length || node.tag.includes('-') || node.children.some((c) => isWrapper(c.tag) || c.tag === 'router-outlet')) return 0;
  return tags.every((t) => node.children.some((c) => c.tag === t)) ? 0 : -3;
}

function scoreNode(node: TplNode, desc: ElementDesc): { score: number; missing: number } {
  let score = 1;
  let missing = 0;
  if (node.id) score += desc.id === node.id ? 6 : -6;
  for (const c of node.classes) {
    if (desc.classes.includes(c)) score += 2;
    else { score -= 3; missing++; }
  }
  // Classes the template doesn't explain count slightly against a line.
  if (!node.boundClass) score -= desc.classes.filter((c) => !node.classes.includes(c)).length * 0.25;
  // Fixed values tell look-alikes apart (two links that differ only in href).
  for (const [name, value] of node.attrs) {
    if (!desc.attrs.includes(name)) { score -= 1; continue; }
    score += 1;
    const dom = desc.values?.[name];
    if (dom !== undefined && value && !value.includes('{{')) score += squash(value) === squash(dom) ? 1 : -2;
  }
  const own = squash(node.text);
  // Bound text ({{ }}) says nothing; fixed text must agree.
  if (!node.dynamicText && desc.text) score += own.includes(squash(desc.text)) ? 3 : -3;
  score += scoreSpot(node, desc.spot) + scoreChildren(node, desc.childTags);
  // Same parents, as far up as this template goes.
  let parent = node.parent;
  for (const dom of desc.ancestors ?? []) {
    while (parent && isWrapper(parent.tag)) parent = parent.parent;
    if (!parent) break;
    if (parent.tag !== dom.tag) { score -= 2; break; }
    const hit = parent.classes.filter((c) => dom.classes.includes(c)).length;
    score += 1 + Math.min(hit, 3) - 2 * (parent.classes.length - hit) + scoreSpot(parent, dom.spot);
    parent = parent.parent;
  }
  return { score, missing };
}

// The template line that best explains the element (1-based). `exact` is false
// when another line explains it about as well, or the best one doesn't fit:
// callers must then say the jump is approximate (INV-3).
export function findTemplateLine(text: string, desc: ElementDesc): { line: number; score: number; exact: boolean } | null {
  if (!text || !desc.tag) return null;
  const ranked = parseTemplate(text)
    .filter((n) => n.tag === desc.tag)
    .map((n) => ({ line: n.line, ...scoreNode(n, desc) }))
    .sort((a, b) => b.score - a.score || a.line - b.line);
  const [best, next] = ranked;
  if (!best) return null;
  const rival = next && next.line !== best.line ? next.score : -Infinity;
  return { line: best.line, score: best.score, exact: best.missing === 0 && best.score - rival >= 1 };
}

// Template for a component: an external .html next to the .ts, or the inline
// `template:` inside the .ts file. `scripts` are the page's script URLs.
export async function templateFor(tsFile: string, scripts: string[]): Promise<{ file: string; text: string; inline?: boolean } | null> {
  // A component with an inline template must not pick up a same-named .html elsewhere.
  const own = await findSource(tsFile, scripts);
  if (own != null && /\btemplate\s*:\s*`/.test(own) && !/\btemplateUrl\s*:/.test(own)) return { file: tsFile, text: own, inline: true };
  const htmlFile = tsFile.replace(/\.ts$/, '.html');
  const html = await findSource(htmlFile, scripts);
  if (html != null) return { file: htmlFile, text: html };
  const ts = await findSource(tsFile, scripts);
  if (ts == null || !/template\s*:\s*`/.test(ts)) return null;
  return { file: tsFile, text: ts, inline: true };
}

export interface TemplateLocation { file: string; line: number; exact: boolean }

// Where in its component's template the element was created, or null when
// the template can't be found or no line matches the element at all.
export async function templateLocation(ownerFile: string, scripts: string[], desc: ElementDesc): Promise<TemplateLocation | null> {
  const tpl = await templateFor(ownerFile, scripts);
  if (!tpl) return null;
  const hit = findTemplateLine(tpl.text, desc);
  // With two inline templates in a file, the match may be in the wrong component.
  const several = tpl.inline && (tpl.text.match(/\btemplate\s*:\s*`/g)?.length ?? 0) > 1;
  return hit ? { file: tpl.file, line: hit.line, exact: hit.exact && !several } : null;
}
