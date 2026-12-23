// Letters outside ASCII as letters, not %D9%85: only when they decode to
// visible ones, so a URL can't hide or reorder what is shown.
export const readableUrl = (url: string): string => url.replace(/(?:%[89a-f][\da-f])+/gi, (m) => {
  try { const s = decodeURIComponent(m); return /[\p{C}\p{Z}]/u.test(s) ? m : s; } catch { return m; }
});
