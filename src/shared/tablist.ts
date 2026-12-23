// The tabs Source Lens can be connected to, as choices for the panel's tab list.
// Pure, so it is tested without a browser.

export interface TabInfo { id: number; windowId: number; title: string; url: string }
export interface TabChoice { id: number; label: string }
export interface TabGroup { windowId: number; name: string; tabs: TabChoice[] }

// The value of the list's first choice: connect to whatever tab is in front.
export const FOLLOW = 'follow';

const MAX_TITLE = 40;

// "Login | FreshCart — localhost:4200": the title, then the address it runs on.
export function tabLabel(t: Pick<TabInfo, 'title' | 'url'>): string {
  let host = '';
  try { host = new URL(t.url).host; } catch { /* not an address: the title alone */ }
  const title = t.title.trim() || host || 'Untitled';
  const short = title.length > MAX_TITLE ? `${title.slice(0, MAX_TITLE - 1)}…` : title;
  return host && !short.includes(host) ? `${short} — ${host}` : short;
}

// One group per browser window. The window the panel is docked in comes first
// and is called "This window"; the others are "Window 1", "Window 2" in Chrome's order.
export function groupTabs(tabs: readonly TabInfo[], ownWindowId: number | null): TabGroup[] {
  const byWindow = new Map<number, TabChoice[]>();
  for (const t of tabs) {
    const list = byWindow.get(t.windowId) ?? [];
    list.push({ id: t.id, label: tabLabel(t) });
    byWindow.set(t.windowId, list);
  }
  const own = ownWindowId !== null && byWindow.has(ownWindowId) ? ownWindowId : null;
  const others = [...byWindow.keys()].filter((id) => id !== own);
  const groups: TabGroup[] = [];
  if (own !== null) groups.push({ windowId: own, name: 'This window', tabs: byWindow.get(own) ?? [] });
  others.forEach((id, i) => groups.push({ windowId: id, name: `Window ${i + 1}`, tabs: byWindow.get(id) ?? [] }));
  return groups;
}
