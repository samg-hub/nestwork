#!/usr/bin/env node
// Nestwork QA: English-only / LTR scan.
// Fails if any source, doc or shipped file contains Arabic/Persian-script
// characters, bidi controls, or an rtl direction attribute. User chat is data
// and is not scanned. Usage: node tools/qa-english-only.mjs [--json]
//
// Scoped exception: the Hokm game is intentionally Persian RTL. Persian
// text is allowed only in the Hokm engine/tests, inside the marked
// HOKM BEGIN..END server sections, inside the Hokm UI section of
// games.js/games.css, and on games.js lines that reference Hokm (kind
// card, action handlers). Everything else is still scanned. Build output
// (web/dist) is skipped: it is generated from the scanned sources.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'work', '__pycache__', 'dist']);
const HOKM_FILES = new Set(['web/modules/hokm.js', 'tools/hokm-test.mjs', 'tools/hokm-worker-test.mjs']);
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
      const rel = path.relative(ROOT, p);
      if (HOKM_FILES.has(rel)) return;
      const lines = fs.readFileSync(p, 'utf8').split('\n');
      let inHokmSection = false;
      let inHokmHandler = false;
      lines.forEach((line, i) => {
        if (/HOKM BEGIN|---- Hokm/.test(line)) inHokmSection = true;
        if (rel === 'web/modules/games.js' && /act === "hokm-/.test(line)) inHokmHandler = true;
        else if (/else if \(act === "(?!hokm-)/.test(line)) inHokmHandler = false;
        const hokmLine = inHokmSection || inHokmHandler ||
          (rel === 'web/modules/games.js' && /hokm/i.test(line));
        if (/HOKM END|---- Dock button/.test(line)) inHokmSection = false;
        if (hokmLine) return;
        if (BAD.test(line)) hits.push({ file: rel, line: i + 1, kind: 'arabic-script-or-bidi', text: line.trim().slice(0, 120) });
        if (RTL.test(line)) hits.push({ file: rel, line: i + 1, kind: 'rtl', text: line.trim().slice(0, 120) });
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
