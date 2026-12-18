// Runs the unit tests: esbuild bundles tests/*.test.ts, then Node's built-in runner executes them.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const out = path.join(root, '.test-build');
fs.rmSync(out, { recursive: true, force: true });
const entries = fs.readdirSync(path.join(root, 'tests')).filter((f) => f.endsWith('.test.ts')).map((f) => path.join(root, 'tests', f));
await build({ entryPoints: entries, bundle: true, platform: 'node', format: 'esm', outdir: out, logLevel: 'warning' });
const files = fs.readdirSync(out).filter((f) => f.endsWith('.js')).map((f) => path.join(out, f));
execFileSync(process.execPath, ['--test', ...files], { stdio: 'inherit' });
