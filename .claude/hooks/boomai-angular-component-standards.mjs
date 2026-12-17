#!/usr/bin/env node
// BoomAI: Claude Code hook (installed to .claude/hooks/ by the frontend pack). Managed file: re-running the installer replaces it.
// Reminds the model to load the angular-component-standards skill before it touches an Angular component.
// Events: PreToolUse (Write/Edit/MultiEdit on *.component.*, or ng generate component in Bash) and UserPromptSubmit (prompt mentions a component).
import fs from 'node:fs';

let input = {};
try { input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { process.exit(0); }
const event = input.hook_event_name;
const ti = input.tool_input ?? {};
let hit = false;
if (event === 'PreToolUse') {
  const file = String(ti.file_path ?? ti.path ?? '').split(String.fromCharCode(92)).join('/');
  hit = /\.component\.(ts|html|scss|css|spec\.ts)$/.test(file)
    || (input.tool_name === 'Bash' && /\bng\s+(g|generate)\s+(c|component)\b/.test(String(ti.command ?? '')));
} else if (event === 'UserPromptSubmit') {
  hit = /\bcomponents?\b/i.test(String(input.prompt ?? ''));
}
if (!hit) process.exit(0);
const text = 'Angular component work detected. Before you write or change anything, load the angular-component-standards skill (Skill tool, or read .claude/skills/angular-component-standards/SKILL.md) and follow it: one folder per component with .ts/.html/.scss, templateUrl + styleUrl, no inline template or styles, non-component code goes in kind folders (stores/, services/, api/, guards/, models/, dtos/, ...) with CLI-style suffixes and never data-access/; then run the ng build check after structural changes.';
console.log(JSON.stringify({ hookSpecificOutput: { hookEventName: event, additionalContext: text } }));
