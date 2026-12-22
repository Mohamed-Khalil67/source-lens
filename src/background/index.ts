// Source Lens service worker. Stateless on purpose: Chrome can stop it at any
// time, so per-page data lives in the content script and settings in chrome.storage.
import { isRecord, type OpenInIdeRequest, type OpenInIdeResult } from '../shared/messages';
import { openInIde } from './open';

chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((err: unknown) => console.error('Source Lens: setPanelBehavior failed', err));

// Keyboard shortcut → start the picker in the active tab.
chrome.commands.onCommand.addListener(async (command) => {
  if (command !== 'toggle-picker') return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: 'picker:toggle' });
  } catch {
    // Content script not injected on this page (not a dev host, or page not reloaded yet).
  }
});

function parseOpenRequest(m: Record<string, unknown>): OpenInIdeRequest | null {
  const { file, line, col, tabId } = m;
  if (typeof file !== 'string' || !file) return null;
  if (!Number.isInteger(line) || (line as number) < 1) return null;
  if (!Number.isInteger(col) || (col as number) < 1) return null;
  if (tabId !== undefined && !Number.isInteger(tabId)) return null;
  return { type: 'open-in-ide', file, line: line as number, col: col as number, tabId: tabId as number | undefined };
}

// The tab a request is about: the content script's own tab, or the tab the
// panel names. The panel has a tab of its own when opened as a page
// (`?tabId=`), so an extension page's choice wins. A content script can't
// choose.
async function tabFor(sender: chrome.runtime.MessageSender, req: OpenInIdeRequest): Promise<chrome.tabs.Tab | null> {
  const fromPanel = sender.url?.startsWith(chrome.runtime.getURL('')) ?? false;
  if (!fromPanel || req.tabId == null) return sender.tab ?? null;
  return chrome.tabs.get(req.tabId).catch(() => null);
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  // Only the extension's own pages and content scripts may ask.
  if (sender.id !== chrome.runtime.id || !isRecord(message)) return false;

  if (message.type === 'open-in-ide') {
    const req = parseOpenRequest(message);
    if (!req) {
      const bad: OpenInIdeResult = { ok: false, reason: 'Bad open request.' };
      sendResponse(bad);
      return false;
    }
    void tabFor(sender, req).then((tab) => (tab ? openInIde(tab, req) : { ok: false, reason: 'No tab to open the file from.' } as OpenInIdeResult)).then(sendResponse);
    return true; // answer after the async open
  }

  // Per-tab error badge, reported by the content script.
  const tabId = sender.tab?.id;
  if (message.type !== 'badge' || tabId == null) return false;
  const count = Number(message.errors) || 0;
  void chrome.action.setBadgeText({ tabId, text: count ? String(Math.min(count, 99)) : '' });
  void chrome.action.setBadgeBackgroundColor({ tabId, color: '#d93025' });
  return false;
});
