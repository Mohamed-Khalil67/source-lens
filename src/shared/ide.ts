// The request that asks a JetBrains IDE's built-in server to open a file.
// Needs the "IDE Remote Control" plugin. Only the query form is used: the path
// form (`/api/file/home/me/a.ts:1`) answers 200 yet opens nothing when the path
// starts with `/`. The server also answers 200 for a file it can't find, so a
// reply means the IDE got the request, not that the file is on screen.
export function ideOpenUrl(port: number, path: string, line: number, col: number): string {
  return `http://127.0.0.1:${port}/api/file?file=${encodeURIComponent(path)}&line=${line}&column=${col}`;
}

export const DEFAULT_IDE_PORT = 63342; // JetBrains' built-in server
// Each JetBrains app that starts while the port is taken uses the next one.
const PORTS = [63342, 63343, 63344, 63345, 63346];

// Every editor offered in the settings. JetBrains ones are asked over their
// built-in server, with their own link as the fallback; the rest take a link.
export const EDITORS = {
  vscode: { name: 'VS Code', scheme: 'vscode', jetbrains: false },
  'vscode-insiders': { name: 'VS Code Insiders', scheme: 'vscode-insiders', jetbrains: false },
  vscodium: { name: 'VSCodium', scheme: 'vscodium', jetbrains: false },
  cursor: { name: 'Cursor', scheme: 'cursor', jetbrains: false },
  windsurf: { name: 'Windsurf', scheme: 'windsurf', jetbrains: false },
  zed: { name: 'Zed', scheme: 'zed', jetbrains: false },
  webstorm: { name: 'WebStorm', scheme: 'webstorm', jetbrains: true },
  idea: { name: 'IntelliJ IDEA', scheme: 'idea', jetbrains: true },
  phpstorm: { name: 'PhpStorm', scheme: 'phpstorm', jetbrains: true },
} as const;
export type Editor = keyof typeof EDITORS;
export const isEditor = (v: unknown): v is Editor => typeof v === 'string' && Object.hasOwn(EDITORS, v);

// The server takes about 30 requests a minute, then answers 429.
export const IDE_BUSY = 'The IDE is refusing requests: too many in the last minute. Wait a minute and try again.';
// A number is the status of a refusal: something answered, but didn't take it.
export type IdeAnswer = 'ok' | 'busy' | 'none' | number;

async function askPort(port: number, path: string, line: number, col: number): Promise<IdeAnswer> {
  try {
    const res = await fetch(ideOpenUrl(port, path, line, col), { method: 'GET', cache: 'no-store' });
    if (res.status === 429) return 'busy';
    return res.ok ? 'ok' : res.status;
  } catch {
    return 'none';
  }
}

// The first port that answers at all.
export async function askIdeToOpen(port: number, path: string, line: number, col: number): Promise<IdeAnswer> {
  for (const p of new Set([port, ...PORTS])) {
    const answer = await askPort(p, path, line, col);
    if (answer !== 'none') return answer;
  }
  return 'none';
}
