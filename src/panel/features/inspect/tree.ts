// The page's element tree, like the Elements panel or an IDE's file tree: any
// branch opens and closes, and choosing an element shows its code.
import type { DomNode, Selection } from '../../../shared/messages';
import { $$, $maybe, closest, esc } from '../../core/dom';
import { send } from '../../core/rpc';
import { S } from '../../core/state';

const opened = new Set<string>();
const kidsOf = new Map<string, DomNode[]>(); // children read from the page so far
let revealed: Selection | null = null; // the selection the tree was last opened to
const keyOf = (path: number[]): string => path.join('.');

export function resetTree(): void { opened.clear(); kidsOf.clear(); revealed = null; }

export function nodeLabel(n: DomNode): string {
  const id = n.id ? `#${n.id}` : '';
  const cls = n.classes.length ? `.${n.classes.slice(0, 3).join('.')}${n.classes.length > 3 ? '…' : ''}` : '';
  return `${n.tag}${id}${cls}`;
}

// The element path a row or link stands for.
export function pathOf(el: HTMLElement | null | undefined): number[] | null {
  const raw: unknown = JSON.parse(el?.dataset.path ?? 'null');
  return Array.isArray(raw) && raw.every((x) => typeof x === 'number') ? raw : null;
}

// The child on the way to the selection is always listed: before the others
// have been read, and when it is past the number that gets listed.
function childrenOf(n: DomNode, sel: Selection): DomNode[] | undefined {
  const depth = n.path.length;
  const onPath = sel.domPath[depth] && keyOf(sel.domPath[depth].path) === keyOf(n.path);
  const next = onPath ? sel.domPath[depth + 1] : undefined;
  const kids = kidsOf.get(keyOf(n.path));
  if (!next) return kids;
  return kids?.some((k) => keyOf(k.path) === keyOf(next.path)) ? kids : [...(kids ?? []), next];
}

function branchHtml(n: DomNode, sel: Selection): string {
  const key = keyOf(n.path);
  const kids = opened.has(key) ? childrenOf(n, sel) : undefined;
  const read = kidsOf.get(key)?.length ?? 0;
  const more = kids && read && n.childCount > read
    ? `<li role="none" class="note" style="--d:${n.path.length + 1}">Showing the first ${read} of ${n.childCount}.</li>` : '';
  return rowHtml(n, sel, !!kids) + (kids ?? []).map((c) => branchHtml(c, sel)).join('') + more;
}

function rowHtml(n: DomNode, sel: Selection, open: boolean): string {
  const current = sel.domPath.at(-1);
  const selected = !!current && keyOf(current.path) === keyOf(n.path);
  return `<li role="treeitem" class="dom-node" tabindex="-1" style="--d:${n.path.length}" data-path="${esc(JSON.stringify(n.path))}"
    aria-level="${n.path.length + 1}" aria-selected="${selected}"${n.childCount ? ` aria-expanded="${open}"` : ''}
    title="${esc(nodeLabel(n))} — ${n.w}×${n.h}">
    <span class="dom-twist" aria-hidden="true"></span>
    <span class="n-tag">${esc(n.tag)}</span><span class="n-name">${esc(nodeLabel(n).slice(n.tag.length))}</span>
    ${n.component ? `<span class="n-cmp">${esc(n.component)}</span>` : ''}
    ${n.childCount ? `<span class="n-kids">${n.childCount}</span>` : ''}
  </li>`;
}

const rowAt = (path: string | undefined): HTMLElement | null => (path ? $maybe(`.dom-node[data-path="${path}"]`) : null);

// Only the rows are redrawn: scroll position and keyboard focus stay.
export function drawTree(): void {
  const sel = S.selection;
  const list = $maybe('.dom-list');
  if (!sel || !list) return;
  const root = sel.domPath[0];
  const focused = document.activeElement?.closest<HTMLElement>('.dom-node')?.dataset.path;
  const at = list.scrollTop;
  list.innerHTML = root ? branchHtml(root, sel) : '';
  list.scrollTop = at;
  // One Tab stop: the selected row, or its nearest parent when a branch above it is closed.
  const stop = sel.domPath.map((n) => rowAt(JSON.stringify(n.path))).findLast((r) => r !== null);
  if (stop) stop.tabIndex = 0;
  if (focused) (rowAt(focused) ?? stop)?.focus({ preventScroll: true });
}

async function readChildren(path: number[]): Promise<void> {
  const list = await send({ type: 'dom:children', path });
  if (list) kidsOf.set(keyOf(path), list);
}

// A new selection opens the way to it, and reads the open branches again:
// the page may have changed since.
export async function reveal(sel: Selection, openIt: boolean): Promise<void> {
  if (revealed === sel) return;
  revealed = $maybe('.dom-list')?.checkVisibility() ? sel : null; // hidden: again once it shows
  for (const n of openIt ? sel.domPath : sel.domPath.slice(0, -1)) opened.add(keyOf(n.path));
  await Promise.all([...opened].map((k) => readChildren(k ? k.split('.').map(Number) : [])));
  if (S.selection !== sel) return;
  drawTree();
  rowAt(JSON.stringify(sel.domPath.at(-1)?.path))?.scrollIntoView({ block: 'nearest' });
}

export async function twist(path: number[]): Promise<void> {
  const key = keyOf(path);
  if (!opened.delete(key)) {
    await readChildren(path);
    if (kidsOf.has(key)) opened.add(key);
  }
  drawTree();
}

// ↑ ↓ rows, → opens or goes in, ← closes or goes out, as in F12 and IDEs.
export function treeKey(e: KeyboardEvent, select: (path: number[], openIt: boolean) => void): void {
  const row = closest(e, '.dom-node');
  const path = pathOf(row);
  if (!row || !path || e.altKey || e.ctrlKey || e.metaKey) return;
  const rows = $$('.dom-node');
  const i = rows.indexOf(row);
  const open = row.getAttribute('aria-expanded');
  let to: HTMLElement | null | undefined;
  switch (e.key) {
    case 'ArrowDown': to = rows[i + 1]; break;
    case 'ArrowUp': to = rows[i - 1]; break;
    case 'Home': to = rows[0]; break;
    case 'End': to = rows.at(-1); break;
    case 'ArrowRight': if (open === 'false') void twist(path); else if (open) to = rows[i + 1]; break;
    case 'ArrowLeft': if (open === 'true') void twist(path); else if (path.length) to = rowAt(JSON.stringify(path.slice(0, -1))); break;
    case 'Enter': case ' ': to = row; break;
    default: return;
  }
  e.preventDefault();
  const next = pathOf(to);
  if (!to || !next) return;
  to.focus();
  select(next, false);
}
