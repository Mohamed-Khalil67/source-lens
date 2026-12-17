// Template line for a picked element. Shared by the side panel (Inspect tab)
// and the page-side Alt+click jump, so both find the same line.
import type { ElementDesc } from './messages';
import { findSource } from './sourcemap';

// Score each template line by how well it matches the element's tag, id,
// classes and attributes; return the best line (1-based). A score under 3
// means only the tag matched: callers should treat that as a guess.
export function findTemplateLine(text: string, desc: ElementDesc): { line: number; score: number } | null {
  if (!text || !desc.tag) return null;
  const lines = text.split('\n');
  const tagRe = new RegExp(`<${desc.tag.replace(/-/g, '\\-')}(?=[\\s>/]|$)`, 'i');
  let best: { line: number; score: number } | null = null;
  lines.forEach((l, i) => {
    if (!tagRe.test(l)) return;
    // Attributes may continue on following lines: look at the opening tag text.
    const chunk = lines.slice(i, i + 8).join(' ').split(/>(?![^"]*")/)[0] ?? '';
    let score = 1;
    if (desc.id && chunk.includes(`id="${desc.id}"`)) score += 6;
    for (const c of desc.classes) if (new RegExp(`[\\s"'.]${c.replace(/[.*+?^${}()|[\]\\:/]/g, '\\$&')}(?=[\\s"'])`).test(chunk)) score += 2;
    for (const a of desc.attrs) if (chunk.includes(a)) score += 1;
    if (desc.text && lines.slice(i, i + 4).join(' ').includes(desc.text.slice(0, 20))) score += 3;
    if (!best || score > best.score) best = { line: i + 1, score };
  });
  return best;
}

// Template for a component: an external .html next to the .ts, or the inline
// `template:` inside the .ts file. `scripts` are the page's script URLs.
export async function templateFor(tsFile: string, scripts: string[]): Promise<{ file: string; text: string; inline?: boolean } | null> {
  const htmlFile = tsFile.replace(/\.ts$/, '.html');
  const html = await findSource(htmlFile, scripts);
  if (html != null) return { file: htmlFile, text: html };
  const ts = await findSource(tsFile, scripts);
  if (ts == null || !/template\s*:\s*`/.test(ts)) return null;
  return { file: tsFile, text: ts, inline: true };
}

export interface TemplateLocation { file: string; line: number; score: number }

// Where in its component's template the element was created, or null when
// the template can't be found or no line matches the element at all.
export async function templateLocation(ownerFile: string, scripts: string[], desc: ElementDesc): Promise<TemplateLocation | null> {
  const tpl = await templateFor(ownerFile, scripts);
  if (!tpl) return null;
  const hit = findTemplateLine(tpl.text, desc);
  return hit ? { file: tpl.file, line: hit.line, score: hit.score } : null;
}
