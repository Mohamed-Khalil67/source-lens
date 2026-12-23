// The divider between the element tree and the code: side by side in a wide
// panel, one above the other in a narrow one (the CSS decides).
const KEY = 'inspect:split';

export function initSplit(root: HTMLElement, tree: HTMLElement, divider: HTMLElement): void {
  const sideBySide = (): boolean => divider.offsetHeight > divider.offsetWidth;
  const share = (): number => Math.round(sideBySide() ? (tree.offsetWidth / root.offsetWidth) * 100 : (tree.offsetHeight / root.offsetHeight) * 100);
  const describe = (): void => {
    if (!root.offsetWidth) return; // the tab is hidden
    divider.setAttribute('aria-orientation', sideBySide() ? 'vertical' : 'horizontal');
    divider.setAttribute('aria-valuenow', String(share()));
  };
  const set = (percent: number): void => {
    const p = Math.min(80, Math.max(20, percent));
    root.style.setProperty('--split', `${p}%`);
    localStorage.setItem(KEY, String(p));
    describe();
  };
  const saved = Number(localStorage.getItem(KEY));
  if (saved) set(saved);
  new ResizeObserver(describe).observe(tree); // not root, which outlives these panes

  divider.addEventListener('pointerdown', (e) => { divider.setPointerCapture(e.pointerId); });
  divider.addEventListener('pointermove', (e) => {
    if (!divider.hasPointerCapture(e.pointerId)) return;
    const r = root.getBoundingClientRect();
    set(sideBySide() ? ((e.clientX - r.left) / r.width) * 100 : ((e.clientY - r.top) / r.height) * 100);
  });
  divider.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -5, ArrowUp: -5, ArrowRight: 5, ArrowDown: 5 }[e.key];
    if (!step) return;
    e.preventDefault();
    set(share() + step);
  });
}
