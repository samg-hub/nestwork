#!/usr/bin/env node
// Nestwork QA: English-only / LTR scan.
// Fails if any source, doc or shipped file contains Arabic/Persian-script
// characters, bidi controls, or an rtl direction attribute. User chat is data
// and is not scanned. Usage: node tools/qa-english-only.mjs [--json]
//
// Scoped exception: the Pasur game is intentionally Persian RTL. Persian
// text is allowed only in the Pasur engine/tests, inside the marked
// PASUR BEGIN..END server sections, inside the Pasur UI section of
// games.js/games.css, and on games.js lines that reference Pasur (kind
// card, action handlers). Everything else is still scanned. Build output
// (web/dist) is skipped: it is generated from the scanned sources.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP_DIRS = new Set(['node_modules', '.git', 'work', '__pycache__', 'dist']);
const PASUR_FILES = new Set(['web/modules/pasur.js', 'tools/pasur-test.mjs', 'tools/pasur-worker-test.mjs']);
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
      if (PASUR_FILES.has(rel)) return;
      const lines = fs.readFileSync(p, 'utf8').split('\n');
      let inPasurSection = false;
      let inPasurHandler = false;
      lines.forEach((line, i) => {
        if (/PASUR BEGIN|---- Pasur/.test(line)) inPasurSection = true;
        if (rel === 'web/modules/games.js' && /act === "pasur-/.test(line)) inPasurHandler = true;
        else if (/else if \(act === "(?!pasur-)/.test(line)) inPasurHandler = false;
        const pasurLine = inPasurSection || inPasurHandler ||
          (rel === 'web/modules/games.js' && /pasur/i.test(line));
        if (/PASUR END|---- Dock button/.test(line)) inPasurSection = false;
        if (pasurLine) return;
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
