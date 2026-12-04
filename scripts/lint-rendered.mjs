/**
 * After a build: fail if any page
 * - shows an MDX expression as text, e.g. "{m.held.join(' and ')}" where the value
 *   should be. That happens when MDX treats a paragraph as plain Markdown (see the
 *   fix in the page, usually a blank line or indentation inside a component). Only
 *   visible text is checked: <code>, <pre>, <script>, <style>, <template>,
 *   attributes and KaTeX math are skipped.
 * - has a numbered list split in two: an unindented code block, table or component
 *   between items ends the list, and "2." starts a new <ol start="2"> that the site
 *   styles from 1 again. Markdown linters accept this (it is valid Markdown), so it is
 *   checked here, on the rendered page.
 *
 *   node scripts/lint-rendered.mjs <outDir>
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const dir = process.argv[2] ?? 'dist';
const files = [];
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : f.endsWith('.html') && files.push(p); } };
walk(dir);

// A JS-looking expression: {name}, {a.b}, {a.b(…)}, {a[0].b}, {fn(…)} — not prose in braces.
const EXPR = /\{\s*[A-Za-z_$][\w$]*(?:\s*(?:\.[A-Za-z_$][\w$]*|\[[^\]{}]{0,20}\]|\([^(){}]{0,60}\)))*\s*\}/g;
const bad = [];
const split = [];
for (const f of files) {
  let s = readFileSync(f, 'utf8');
  // Split lists: name the nearest heading before each <ol start="N>1">.
  for (const m of s.matchAll(/<ol\b[^>]*\bstart="(\d+)"/g)) {
    if (Number(m[1]) <= 1) continue;
    const before = s.slice(0, m.index);
    const h = [...before.matchAll(/<h[1-4]\b[^>]*>([\s\S]*?)<\/h[1-4]>/g)].at(-1);
    const where = h ? h[1].replace(/<[^>]+>/g, '').trim() : 'top of page';
    split.push(`${relative(dir, f)}: list restarts at ${m[1]} under "${where}"`);
  }
  s = s.replace(/<(script|style|template|code|pre|textarea)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<span class="katex[\s\S]*?<\/span><\/span><\/span>/g, ' ')
    .replace(/<math[\s\S]*?<\/math>/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  for (const m of s.matchAll(EXPR)) {
    // Prose like "{block size}" (a space between words) is not an expression.
    if (/^\{\s*[A-Za-z]+\s+[A-Za-z]/.test(m[0])) continue;
    bad.push(`${relative(dir, f)}: ${m[0].replace(/\s+/g, ' ').slice(0, 80)}`);
  }
}
if (bad.length) {
  console.error(`Unrendered MDX expressions (${bad.length}); the page shows the code instead of its value:\n${bad.map((b) => `  ${b}`).join('\n')}\nUsually a paragraph inside a component that MDX read as plain text: check its indentation and blank lines.`);
}
if (split.length) {
  console.error(`Numbered lists split in two (${split.length}):\n${split.map((b) => `  ${b}`).join('\n')}\nIndent the code block, table or component under the item before it (3 spaces after "1. ") so the list continues.`);
}
if (bad.length || split.length) process.exit(1);
console.log(`lint-rendered: ${files.length} pages, no unrendered expressions, no split lists`);
