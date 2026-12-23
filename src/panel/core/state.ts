import type { Editor } from '../../shared/ide';
// Shared state of the side panel.
import type { LogMsg, ErrorEntry, FrameworkInfo, NetEntry, Selection } from '../../shared/messages';
import type { MappedFrame } from '../../shared/sourcemap';
import { DEFAULT_IDE_PORT } from '../../shared/ide';

export type { Editor };
export interface Settings {
  root: string; // project folder of the inspected site, for editor links
  roots: Record<string, string>; // project folder per site origin
  editor: Editor;
  idePort: number; // JetBrains built-in server port (63342 by default)
}
// An error as the panel keeps it: with its stack mapped to source files.
export type PanelError = ErrorEntry & { mapped?: MappedFrame[] };

export const S = {
  windowId: null as number | null,
  tabId: null as number | null,
  tabUrl: '',
  framework: null as FrameworkInfo | null,
  net: new Map<string, NetEntry>(),
  errors: new Map<string, PanelError>(),
  logs: [] as LogMsg[], // for the Clicks tab
  selection: null as Selection | null,
  settings: { root: '', roots: {}, editor: 'vscode', idePort: DEFAULT_IDE_PORT } as Settings,
  picking: false,
  scripts: [] as string[],
};
