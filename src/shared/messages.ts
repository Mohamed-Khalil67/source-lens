// Every message that crosses a boundary: page world ⇄ isolated world (CustomEvents
// on `document`), and content script ⇄ side panel / service worker (chrome.runtime).
// Data from the page world is untrusted: it is checked with the guards below.

// ───────────── values shown in the panel (component state, console args) ─────────────
export type Val =
  | { t: 'null' }
  | { t: 'undef' }
  | { t: 'str'; v: string }
  | { t: 'num'; v: string }
  | { t: 'bool'; v: string }
  | { t: 'fn'; v: string }
  | { t: 'node'; v: string }
  | { t: 'other'; v: string }
  | { t: 'signal'; kind: 'signal' | 'input' | 'computed'; writable: boolean; v: Val }
  | { t: 'obs'; v: string; cur?: Val }
  | { t: 'arr'; len: number; items: Val[]; ctor?: string }
  | { t: 'obj'; ctor?: string; entries: [string, Val][]; more?: number };

// ───────────── network ─────────────
export type Header = [name: string, value: string];
export interface Body { text: string; truncated?: boolean; note?: string }

export interface NetStart {
  id: string;
  // 'transfer': not a browser request at all — a response Angular fetched on
  // the server during SSR and replayed from the transfer cache.
  kind: 'fetch' | 'xhr' | 'transfer';
  url: string;
  method: string;
  start: number;
  reqHeaders: Header[];
  reqBody: Body | null;
  initiator: string;
}
export interface NetEnd {
  id: string;
  status: number;
  statusText: string;
  end: number;
  resHeaders?: Header[];
  resBody?: Body;
  size?: number;
  redirected?: boolean;
  error?: string;
}
export type NetEntry = NetStart & Partial<Omit<NetEnd, 'id'>>;

// ───────────── errors ─────────────
export type ErrKind = 'error' | 'promise' | 'console' | 'warn' | 'resource' | 'http';
export interface ErrPayload {
  kind: ErrKind;
  message: string;
  stack: string;
  code: string | null; // NG error number, e.g. "100" for NG0100
  time: number;
  file?: string;
  line?: number;
  col?: number;
  netId?: string;
}
export interface ErrorEntry extends ErrPayload { key: string; count: number; first: number; last: number; times?: number[] }
export interface ErrUpdate { key: string; count: number; last: number }

// ───────────── console ─────────────
export type LogLevel = 'log' | 'info' | 'debug' | 'warn' | 'error';
export interface LogMsg { id: string; level: LogLevel; args: Val[]; time: number; stack: string }
export type EvalResult = { ok: true; value: Val } | { ok: false; error: string; stack?: string };
export type EvalDone = EvalResult & { id: number };

// ───────────── framework / inspect ─────────────
// How the page reached the browser. Decides whether the absence of API calls
// is a bug or the point: an SSR/SSG page fetches on the server.
export type RenderMode = 'csr' | 'ssr' | 'ssg' | 'server';
export interface FrameworkInfo {
  name: string | null;
  version?: string;
  dev?: boolean;
  zoneless?: boolean;
  adapter?: string;
  render?: RenderMode;
  hydrated?: boolean;
  // API responses the server put in the transfer cache, replayed by HttpClient
  // without the browser making a request.
  transferHttp?: number;
}
export interface ComponentInfo {
  framework: string;
  name: string;
  selector: string;
  host: string;
  path?: number[] | null;
  file: string | null;
  line: number | null;
  badges: string[];
  inputs: [string, Val][];
  outputs: string[];
  state: [string, Val][];
}
export interface ListenerInfo { name: string; type: string; capture: boolean; fn: string }
export interface InspectResult {
  framework?: FrameworkInfo;
  element?: string;
  elementIsHost?: boolean;
  chain: ComponentInfo[];
  listeners?: ListenerInfo[];
  directives?: string[];
  error?: string;
}
export interface HoverInfo { name: string | null; selector: string | null }

// ───────────── CSS analysis ─────────────
export interface BoxModel {
  display: string;
  position: string;
  boxSizing: string;
  width: number;
  height: number;
  margin: number[];
  border: number[];
  padding: number[];
  content: [number, number];
  key: { color: string; background: string; font: string; zIndex: string; overflow: string; gap: string };
}
export interface LayoutWarning { level: 'error' | 'warn' | 'info'; text: string; hint: string }
export interface RuleLine { prop: string; value: string; important: boolean; overridden: boolean }
export interface RuleOut {
  label: string;
  selector: string;
  matched?: string[];
  ctx?: string[];
  owner?: string | null;
  inline?: boolean;
  lines: RuleLine[];
}
export type CssAnalysis = { box: BoxModel; warnings: LayoutWarning[]; rules: RuleOut[] } | { error: string };

export interface ElementDesc {
  tag: string; id: string; classes: string[]; attrs: string[]; text: string;
  ancestors?: { tag: string; classes: string[] }[]; // parent first
  values?: Record<string, string>; // attribute name → value
}

// One element in the DOM tree, as the Inspect tab lists it. `path` is the chain
// of child indices from <html>, the same shape `select:path` takes.
export interface DomNode {
  path: number[];
  tag: string;
  id: string;
  classes: string[];
  childCount: number;
  component: string | null; // component that rendered it, when known
  w: number;
  h: number;
}
export interface Selection {
  element: string;
  elementIsHost: boolean;
  desc: ElementDesc;
  // <html> → … → the selected element (last), then what sits under and beside it.
  domPath: DomNode[];
  domChildren: DomNode[];
  siblingIndex: number;
  siblingCount: number;
  framework: FrameworkInfo | null;
  chain: ComponentInfo[];
  listeners: ListenerInfo[];
  directives: string[];
  error?: string;
  rect: { w: number; h: number };
  text: string;
  css: CssAnalysis | null;
}

// ───────────── clicks and page changes ─────────────
export interface ClickEntry { id: string; time: number; url: string; tag: string; label: string; file: string | null; line: number | null; exact: boolean; code: string; bound: boolean }
export interface NavEntry { id: string; time: number; url: string }

// ───────────── page world → isolated world ─────────────
export const OUT = '__felens:out';
export const IN = '__felens:in';

export type PageEvent =
  | { type: 'reply'; payload: { rid: number; payload: unknown } }
  | { type: 'framework'; payload: FrameworkInfo }
  | { type: 'net:start'; payload: NetStart }
  | { type: 'net:end'; payload: NetEnd }
  | { type: 'err'; payload: ErrPayload }
  | { type: 'log'; payload: LogMsg }
  | { type: 'nav'; payload: NavEntry }
  | { type: 'eval:done'; payload: EvalDone };

export type PageRequest = {
  type: 'detect' | 'owner' | 'inspect' | 'hover' | 'applyChanges' | 'eval';
  rid: number;
  q: string | null;
  id?: number;
  code?: string;
};

const PAGE_EVENTS = new Set<string>(['reply', 'framework', 'net:start', 'net:end', 'err', 'log', 'nav', 'eval:done']);
const PAGE_REQUESTS = new Set<string>(['detect', 'owner', 'inspect', 'hover', 'applyChanges', 'eval']);

export const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

function parse(detail: unknown): unknown {
  if (typeof detail !== 'string') return null;
  try { return JSON.parse(detail); } catch { return null; }
}

const METHOD = /^[A-Za-z][A-Za-z-]{0,31}$/;
const isPairs = (v: unknown): boolean => Array.isArray(v) && v.every((p) => Array.isArray(p) && typeof p[0] === 'string' && typeof p[1] === 'string');
const isVal = (v: unknown): boolean => isRecord(v) && typeof v.t === 'string';

// The fields the extension calls methods on or prints as numbers. A wrong type
// there would break a tab or put page markup into the panel.
function wellFormed(type: string, p: Record<string, unknown>): boolean {
  const str = (k: string): boolean => typeof p[k] === 'string';
  const num = (k: string): boolean => Number.isFinite(p[k]);
  switch (type) {
    case 'net:start':
      return str('id') && str('url') && str('method') && METHOD.test(String(p.method)) && num('start') && str('initiator') && isPairs(p.reqHeaders);
    case 'net:end':
      return str('id') && num('status') && (p.end === undefined || num('end')) && (p.resHeaders === undefined || isPairs(p.resHeaders));
    case 'err': return str('message') && str('stack') && num('time');
    case 'log': return str('id') && num('time') && str('stack') && Array.isArray(p.args) && p.args.every(isVal);
    case 'nav': return str('id') && num('time') && str('url');
    default: return true;
  }
}

// Any script on the page can dispatch these events, so check the shape before use.
export function readPageEvent(detail: unknown): PageEvent | null {
  const m = parse(detail);
  if (!isRecord(m) || typeof m.type !== 'string' || !PAGE_EVENTS.has(m.type) || !isRecord(m.payload)) return null;
  if (!wellFormed(m.type, m.payload)) return null;
  // Shape checked: known discriminant with an object payload, produced by our hook.
  return m as PageEvent;
}
export function readPageRequest(detail: unknown): PageRequest | null {
  const m = parse(detail);
  if (!isRecord(m) || typeof m.type !== 'string' || !PAGE_REQUESTS.has(m.type) || typeof m.rid !== 'number') return null;
  if (m.q !== null && typeof m.q !== 'string') return null;
  // Shape checked above: known type, numeric rid, string-or-null q.
  return m as PageRequest;
}

// ───────────── content script → side panel ─────────────
export type PanelEvent =
  | { evt: 'framework'; payload: FrameworkInfo }
  | { evt: 'net:start'; payload: NetStart }
  | { evt: 'net:end'; payload: NetEnd }
  | { evt: 'err:add'; payload: ErrorEntry }
  | { evt: 'err:update'; payload: ErrUpdate }
  | { evt: 'log'; payload: LogMsg }
  | { evt: 'selection'; payload: Selection }
  | { evt: 'click'; payload: ClickEntry }
  | { evt: 'nav'; payload: NavEntry }
  | { evt: 'picker'; payload: { active: boolean } };
export type RuntimeEvent = { type: 'evt' } & PanelEvent;
export type BadgeMsg = { type: 'badge'; errors: number };

// ───────────── side panel → content script ─────────────
export interface Snapshot {
  url: string;
  framework: FrameworkInfo | null;
  net: NetEntry[];
  errors: ErrorEntry[];
  logs: LogMsg[];
  clicks: ClickEntry[];
  navs: NavEntry[];
  selection: Selection | null;
  picking: boolean;
}

// Request type → response type.
export interface PanelRpc {
  snapshot: { req: { type: 'snapshot' }; res: Snapshot };
  scripts: { req: { type: 'scripts' }; res: string[] };
  'picker:toggle': { req: { type: 'picker:toggle' }; res: boolean };
  'picker:start': { req: { type: 'picker:start' }; res: boolean };
  'picker:stop': { req: { type: 'picker:stop' }; res: boolean };
  eval: { req: { type: 'eval'; code: string }; res: EvalResult };
  'clear:activity': { req: { type: 'clear:activity' }; res: boolean };
  'clear:logs': { req: { type: 'clear:logs' }; res: boolean };
  'clear:net': { req: { type: 'clear:net' }; res: boolean };
  'clear:errors': { req: { type: 'clear:errors' }; res: boolean };
  'select:path': { req: { type: 'select:path'; path: number[] }; res: Selection | null };
  // The app's root element: what the Inspect tab shows before anything is picked.
  'select:root': { req: { type: 'select:root' }; res: Selection | null };
}
export type PanelRequest = PanelRpc[keyof PanelRpc]['req'];
// The panel keeps a port open to the content script while it is open; Alt+click
// picking is active only then.
export const PANEL_PORT = 'source-lens-panel';
export type ResponseOf<T extends PanelRequest> = PanelRpc[T['type']]['res'];

// ───────────── Alt+click: open a source location in the IDE ─────────────
// Page (content script) → service worker. The file came from page data, so the
// service worker checks it against the project folder before opening anything.
// `tabId` is set by the side panel, which has no tab of its own; the page sends none.
export interface OpenInIdeRequest { type: 'open-in-ide'; file: string; line: number; col: number; tabId?: number }
export type OpenInIdeResult = { ok: true; editor: string; confirmed: boolean } | { ok: false; reason: string };
