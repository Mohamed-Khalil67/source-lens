// Records what the user clicked, with the template line of the handler.
// Values typed into fields are never read.
import type { ClickEntry, ElementDesc } from '../shared/messages';
import { templateFor, templateLocation } from '../shared/template';
import { handlerInTag, startOf, type Events } from '../shared/timeline';

export interface ClickHost {
  ownerFile: (el: Element) => string | null;
  describe: (el: Element) => ElementDesc;
  scripts: () => string[];
  ignore: () => boolean;
}

let lastLabelled: { field: Element; at: number } | null = null;
const CONTROL = 'button,a,[role="button"],input,select,textarea,label,summary';

function labelOf(el: Element): string {
  // Editable content is typed text.
  if (el instanceof HTMLElement && el.isContentEditable) return '';
  const named = el.getAttribute('aria-label') || el.getAttribute('title');
  if (named) return startOf(named, 40);
  if (el.matches('input,select,textarea')) return startOf(el.getAttribute('placeholder') || el.getAttribute('name') || el.getAttribute('type') || '', 40);
  const text = el.matches('button,a,[role="button"],label,summary') ? el.textContent
    : [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join(' ');
  return startOf((text ?? '').replace(/\s+/g, ' ').trim(), 40);
}

type Hit = { file: string; line: number; exact: boolean; code: string; bound: boolean };

async function lineOf(host: ClickHost, el: Element, file: string, events: Events): Promise<Hit | null> {
  const desc = host.describe(el);
  const loc = await templateLocation(file, host.scripts(), desc);
  if (!loc) return null;
  const tpl = await templateFor(file, host.scripts());
  const hit = tpl ? handlerInTag(tpl.text, loc.line, desc.tag, events) : null;
  return { file: loc.file, exact: loc.exact, line: hit?.line ?? loc.line, code: hit?.code ?? '', bound: hit?.bound ?? false };
}

const DEPTH = 5;

export function watchClicks(host: ClickHost, record: (c: ClickEntry) => void): void {
  let seq = 0;
  addEventListener('click', (e) => {
    if (!e.isTrusted || e.altKey || host.ignore()) return;
    const target = e.composedPath()[0];
    if (!(target instanceof Element)) return;
    const el = target.closest(CONTROL) ?? target;
    // Clicking a <label> also clicks its field: the label's entry covers both.
    // The field's click is dispatched in the same task, with the label's timestamp or just after.
    if (lastLabelled?.field === el && e.timeStamp - lastLabelled.at < 50) return;
    lastLabelled = el instanceof HTMLLabelElement && el.control ? { field: el.control, at: e.timeStamp } : null;
    // Read everything now: the handler may remove the element.
    const base = { id: `c${++seq}`, time: performance.timeOrigin + performance.now(), url: location.href, tag: el.localName, label: labelOf(el) };

    // The binding may be on the element, its field (for a label) or an ancestor.
    const tries: { el: Element; file: string; events: Events }[] = [];
    const add = (node: Element | null, events: Events): void => {
      const file = node && host.ownerFile(node);
      if (node && file) tries.push({ el: node, file, events });
    };
    add(el, 'click');
    if (el instanceof HTMLLabelElement) add(el.control, 'change');
    else if (el.matches('input,select,textarea')) add(el, 'change');
    if (el.matches('button:not([type="button"]):not([type="reset"]),input[type="submit"]')) add(el.closest('form'), 'submit');
    for (let n = el.parentElement, d = 0; n && n !== document.body && d < DEPTH; n = n.parentElement, d++) add(n, 'click');

    const own = host.ownerFile(el);
    void (async () => {
      let first: Hit | null = null;
      for (const [i, t] of tries.entries()) {
        const hit = await lineOf(host, t.el, t.file, t.events);
        if (i === 0) first = hit;
        if (hit?.bound) return hit;
      }
      return first;
    })().catch(() => null).then((hit) => {
      record({ ...base, file: hit?.file ?? own, line: hit?.line ?? null, exact: hit?.exact ?? false, code: hit?.code ?? '', bound: hit?.bound ?? false });
    });
  }, true);
}
