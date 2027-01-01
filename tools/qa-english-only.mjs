#!/usr/bin/env node
// Nestwork QA: English-only / LTR scan.
// Fails if any source, doc or shipped file contains Arabic/Persian-script
// characters, bidi controls, or an rtl direction attribute. User chat is data
// and is not scanned. Usage: node tools/qa-english-only.mjs [--json]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'work', '__pycache__']);
const EXT = new Set(['.js', '.mjs', '.html', '.css', '.md', '.blood', '.json', '.txt', '.sh', '.py']);
// Arabic, Arabic Supplement/Extended, presentation forms, bidi controls.
const BAD = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\u200E\u200F\u202A-\u202E\u2066-\u2069]/;
const RTL = /dir\s*=\s*["']rtl["']|direction\s*:\s*rtl/i;

const hits = [];
let files = 0;
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (EXT.has(path.extname(e.name))) {
      files++;
      const lines = fs.readFileSync(p, 'utf8').split('\n');
      lines.forEach((line, i) => {
        if (BAD.test(line)) hits.push({ file: path.relative(ROOT, p), line: i + 1, kind: 'arabic-script-or-bidi', text: line.trim().slice(0, 120) });
        if (RTL.test(line)) hits.push({ file: path.relative(ROOT, p), line: i + 1, kind: 'rtl', text: line.trim().slice(0, 120) });
      });
    }
  }
}
walk(ROOT);
const result = { check: 'english-only', filesScanned: files, hits, pass: hits.length === 0 };
if (process.argv.includes('--json')) console.log(JSON.stringify(result, null, 2));
else {
  console.log(`english-only: scanned ${files} files, ${hits.length} hit(s)`);
  for (const h of hits) console.log(`  ${h.file}:${h.line} [${h.kind}] ${h.text}`);
  console.log(result.pass ? 'PASS english-only' : 'FAIL english-only');
}
process.exit(result.pass ? 0 : 1);
