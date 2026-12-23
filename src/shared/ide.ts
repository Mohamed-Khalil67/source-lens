// The request that asks a JetBrains IDE's built-in server to open a file.
// Needs the "IDE Remote Control" plugin. Only the query form is used: the path
// form (`/api/file/home/me/a.ts:1`) answers 200 yet opens nothing when the path
// starts with `/`. The server also answers 200 for a file it can't find, so a
// reply means the IDE got the request, not that the file is on screen.
export function ideOpenUrl(port: number, path: string, line: number, col: number): string {
  return `http://127.0.0.1:${port}/api/file?file=${encodeURIComponent(path)}&line=${line}&column=${col}`;
}

export const DEFAULT_IDE_PORT = 63342; // JetBrains' built-in server

// The server takes about 30 requests a minute, then answers 429.
export const IDE_BUSY = 'The IDE is refusing requests: too many in the last minute. Wait a minute and try again.';
// A number is the status of a refusal: something answered, but didn't take it.
export type IdeAnswer = 'ok' | 'busy' | 'none' | number;

export async function askIdeToOpen(port: number, path: string, line: number, col: number): Promise<IdeAnswer> {
  try {
    const res = await fetch(ideOpenUrl(port, path, line, col), { method: 'GET', cache: 'no-store' });
    if (res.status === 429) return 'busy';
    return res.ok ? 'ok' : res.status;
  } catch {
    return 'none';
  }
}
