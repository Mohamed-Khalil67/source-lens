// Layout checks for one element (isolated world; shares the DOM with the page):
// plain-language warnings for the usual "why does it look like this?" bugs.
import type { LayoutCheck, LayoutWarning } from '../shared/messages';

// ───────────── colors / contrast ─────────────
type Rgba = [number, number, number, number];
let ctx2d: OffscreenCanvasRenderingContext2D | null = null;
function toRgba(color: string): Rgba | null {
  try {
    ctx2d ??= new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    if (!ctx2d) return null;
    ctx2d.clearRect(0, 0, 1, 1);
    ctx2d.fillStyle = '#000';
    ctx2d.fillStyle = color;
    ctx2d.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0, a = 0] = ctx2d.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  } catch { return null; }
}
const lum = ([r, g, b]: Rgba): number => {
  const f = (c: number): number => { const x = c / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
function effectiveBg(el: Element): Rgba | null {
  for (let n: Element | null = el; n; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (cs.backgroundImage !== 'none') return null; // can't know
    const c = toRgba(cs.backgroundColor);
    if (c && c[3] > 0.95) return c;
  }
  return [255, 255, 255, 1];
}

// ───────────── warnings ─────────────
function warnings(el: Element): LayoutWarning[] {
  const w: LayoutWarning[] = [];
  const cs = getComputedStyle(el);
  const rect = el.getBoundingClientRect();
  const push = (level: LayoutWarning['level'], text: string, hint: string): void => { w.push({ level, text, hint }); };

  // Hidden / invisible
  for (let n: Element | null = el; n; n = n.parentElement) {
    const s = n === el ? cs : getComputedStyle(n);
    const firstClass = n.classList[0];
    const who = n === el ? 'This element' : `Ancestor <${n.localName}${firstClass ? `.${firstClass}` : ''}>`;
    if (s.display === 'none') { push('error', `${who} has display: none`, 'Nothing inside it is rendered.'); break; }
    if (s.visibility === 'hidden' && n === el) push('warn', 'visibility: hidden', 'Takes space but is invisible.');
    if (parseFloat(s.opacity) === 0) { push('warn', `${who} has opacity: 0`, 'Invisible but still clickable.'); break; }
  }
  if (rect.width === 0 || rect.height === 0) {
    push('warn', `Zero size (${Math.round(rect.width)}×${Math.round(rect.height)})`,
      cs.display === 'inline' ? 'Inline elements ignore width/height. Use inline-block or block.' :
        'Check that children are not all absolutely positioned or floated, and that a parent flex/grid gives it room.');
  }

  // Overflow
  const overflowX = el.scrollWidth - el.clientWidth;
  const overflowY = el.scrollHeight - el.clientHeight;
  if (overflowX > 1 && cs.overflowX === 'visible') push('warn', `Content overflows horizontally by ${overflowX}px`, 'A child is wider than this box. Try min-width: 0 on flex/grid children, or overflow-wrap: anywhere for long text.');
  if (overflowY > 1 && cs.overflowY === 'visible' && cs.height !== 'auto' && !/(auto|fit|max|min)-content/.test(cs.height)) push('warn', `Content overflows vertically by ${overflowY}px`, 'Fixed height is smaller than its content.');
  const vw = document.documentElement.clientWidth;
  if (rect.right > vw + 1 && cs.position !== 'fixed') push('warn', `Extends ${Math.round(rect.right - vw)}px past the viewport`, 'This can cause a horizontal page scrollbar.');
  for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
    const s = getComputedStyle(n);
    if (s.overflow !== 'visible') {
      const pr = n.getBoundingClientRect();
      if (rect.right > pr.right + 1 || rect.bottom > pr.bottom + 1 || rect.left < pr.left - 1 || rect.top < pr.top - 1) {
        push('info', `Partly clipped by <${n.localName}> (overflow: ${s.overflow})`, 'Parts outside that box are cut off.');
      }
      break;
    }
  }

  // Flex child that won't shrink
  const parent = el.parentElement;
  const pcs = parent ? getComputedStyle(parent) : null;
  if (pcs?.display.includes('flex') && cs.minWidth === 'auto' && overflowX > 1) {
    push('info', 'Flex item with min-width: auto', 'Flex items will not shrink below their content width. Add min-width: 0.');
  }

  // z-index without positioning
  if (cs.zIndex !== 'auto' && cs.position === 'static' && !(pcs && /flex|grid/.test(pcs.display))) {
    push('warn', `z-index: ${cs.zIndex} has no effect`, 'z-index only works on positioned elements (relative/absolute/fixed/sticky) or flex/grid items.');
  }

  // Clicks
  if (cs.pointerEvents === 'none') push('info', 'pointer-events: none', 'Clicks pass through this element.');
  if (rect.width > 0 && rect.height > 0) {
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    if (cx >= 0 && cy >= 0 && cx <= innerWidth && cy <= innerHeight) {
      const top = document.elementsFromPoint(cx, cy).find((n) => !n.hasAttribute('data-felens-ui'));
      if (top && top !== el && !el.contains(top) && !top.contains(el)) {
        const d = `<${top.localName}${top.id ? `#${top.id}` : ''}${top.classList[0] ? `.${top.classList[0]}` : ''}>`;
        push('warn', `Covered by ${d} at its center`, 'Clicks on that spot go to the covering element (check z-index / position).');
      }
    }
  }

  // Contrast (only for elements with their own text)
  const hasText = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
  if (hasText) {
    const fg = toRgba(cs.color);
    const bg = effectiveBg(el);
    if (fg && bg) {
      const L1 = lum(fg), L2 = lum(bg);
      const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      const size = parseFloat(cs.fontSize);
      const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
      const need = large ? 3 : 4.5;
      if (ratio < need) push('warn', `Low text contrast ${ratio.toFixed(2)}:1 (needs ${need}:1)`, `Color ${cs.color} on rgb(${bg.slice(0, 3).join(' ')}).`);
    }
  }

  // Accessibility basics
  if (el.localName === 'img' && !el.hasAttribute('alt')) push('warn', '<img> without alt', 'Add alt="" for decorative images or a description.');
  const isButton = el.localName === 'button' || el.getAttribute('role') === 'button';
  if (isButton && !el.textContent?.trim() && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby') && !el.getAttribute('title')) {
    push('warn', 'Button has no accessible name', 'Add text or aria-label.');
  }
  return w;
}

export function checkLayout(el: Element): LayoutCheck {
  try {
    return { warnings: warnings(el) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}
