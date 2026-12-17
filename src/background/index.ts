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
  const { file, line, col } = m;
  if (typeof file !== 'string' || !file) return null;
  if (!Number.isInteger(line) || (line as number) < 1) return null;
  if (!Number.isInteger(col) || (col as number) < 1) return null;
  return { type: 'open-in-ide', file, line: line as number, col: col as number };
}

chrome.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  // Only the extension's own pages and content scripts may ask.
  if (sender.id !== chrome.runtime.id || !isRecord(message)) return false;

  if (message.type === 'open-in-ide') {
    const req = parseOpenRequest(message);
    const tab = sender.tab;
    if (!req || !tab) {
      const bad: OpenInIdeResult = { ok: false, reason: 'Bad open request.' };
      sendResponse(bad);
      return false;
    }
    void openInIde(tab, req).then(sendResponse);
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
