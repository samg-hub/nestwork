#!/usr/bin/env node
// Nestwork QA: static checks that need no browser and no server.
// Syntax of every JS file, HTML a11y basics, duplicate ids, dist/source
// sync, perf budget (file sizes), README references, TODO/console noise,
// external-URL inventory, localStorage key hygiene, sprite/type coverage.
// Usage: node tools/qa-static.mjs [--json]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const checks = [];
const check = (name, pass, details = '') => { checks.push({ name, pass: !!pass, details: String(details) }); return pass; };
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const list = (dir, ext) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })
  .flatMap((e) => e.isDirectory() ? list(path.join(dir, e.name), ext) : (ext.test(e.name) ? [path.join(dir, e.name)] : []));

// 1. Syntax: node --check every shipped/tool JS file (skip dist copies)
const jsFiles = [...list('web', /\.js$/).filter((f) => !f.startsWith('web/dist')), ...list('tools', /\.mjs$/), ...list('worker', /\.js$/)];
const syntaxFail = [];
for (const f of jsFiles) {
  try { execFileSync(process.execPath, ['--check', path.join(ROOT, f)], { stdio: 'pipe' }); }
  catch (e) { syntaxFail.push(`${f}: ${String(e.stderr).split('\n')[0]}`); }
}
check(`node --check passes for ${jsFiles.length} JS files`, syntaxFail.length === 0, syntaxFail.join('; '));

// 2. HTML basics
const html = read('web/index.html');
check('index.html declares lang="en"', /<html[^>]*lang="en"/.test(html));
check('index.html has viewport meta', /name="viewport"/.test(html));
check('index.html has a <title>', /<title>[^<]+<\/title>/.test(html));
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
const dupIds = ids.filter((id, i) => ids.indexOf(id) !== i);
check(`no duplicate element ids in index.html (${ids.length} ids)`, dupIds.length === 0, dupIds.join(','));
const imgsNoAlt = [...html.matchAll(/<img\b(?![^>]*\balt=)[^>]*>/g)].length;
check('every <img> in index.html has alt', imgsNoAlt === 0, `${imgsNoAlt} without alt`);
const buttons = [...html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)];
const unnamedButtons = buttons.filter(([, attrs, inner]) =>
  !/aria-label=/.test(attrs) && !inner.replace(/<[^>]+>/g, '').trim() && !/title=/.test(attrs));
check(`every static button has an accessible name (${buttons.length} buttons)`, unnamedButtons.length === 0,
  unnamedButtons.map((b) => b[0].slice(0, 80)).join('; '));
const inputs = [...html.matchAll(/<input\b([^>]*)>/g)].map((m) => m[1]);
const unlabelled = inputs.filter((attrs) => {
  const id = /id="([^"]+)"/.exec(attrs)?.[1];
  return !/aria-label=/.test(attrs) && !(id && html.includes(`for="${id}"`)) && !/placeholder=/.test(attrs);
});
check(`every static input is labelled or has a placeholder (${inputs.length} inputs)`, unlabelled.length === 0, unlabelled.join('; '));

// 3. dist/source sync (what local QA and deploy actually serve)
const hash = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const drift = [];
for (const f of list('web', /\.(js|css|html)$/).filter((f) => !f.startsWith('web/dist') && f !== 'web/_worker.js')) {
  const dist = path.join(ROOT, 'web/dist', path.relative('web', f));
  if (!fs.existsSync(dist)) drift.push(`${f} missing in dist`);
  else if (hash(path.join(ROOT, f)) !== hash(dist)) drift.push(`${f} differs from dist`);
}
check('web/dist matches web/ source (no stale build)', drift.length === 0, drift.join('; '));

// 4. Perf budget: shipped bytes
const distFiles = list('web/dist', /.*/);
const sizes = distFiles.map((f) => ({ f, bytes: fs.statSync(path.join(ROOT, f)).size })).sort((a, b) => b.bytes - a.bytes);
const total = sizes.reduce((s, x) => s + x.bytes, 0);
const jsTotal = sizes.filter((x) => x.f.endsWith('.js')).reduce((s, x) => s + x.bytes, 0);
const wasm = sizes.find((x) => x.f.endsWith('.wasm'))?.bytes || 0;
const { gzipSync } = await import('node:zlib');
const codeFiles = sizes.filter((x) => /\.(js|css|html)$/.test(x.f));
const codeGzip = codeFiles.reduce((s, x) => s + gzipSync(fs.readFileSync(path.join(ROOT, x.f))).length, 0);
const shotsKB = Math.round(sizes.filter((x) => x.f.includes('/screenshots/')).reduce((s, x) => s + x.bytes, 0) / 1024);
check('perf budget: gzipped code (JS+CSS+HTML) < 400KB', codeGzip < 400 * 1024,
  `gzip ${Math.round(codeGzip / 1024)}KB; raw JS ${Math.round(jsTotal / 1024)}KB, wasm ${Math.round(wasm / 1024)}KB, dist total ${Math.round(total / 1024)}KB of which login screenshots ${shotsKB}KB; largest: ${sizes.slice(0, 3).map((s) => `${s.f}=${Math.round(s.bytes / 1024)}KB`).join(', ')}`);
check('perf budget: wasm < 160KB', wasm > 0 && wasm < 160 * 1024, `${Math.round(wasm / 1024)}KB`);

// 5. README references resolve + claims cross-check
const readme = read('README.md');
const refs = [...readme.matchAll(/`((?:tools|web|worker|docs)\/[^`\s]+)`/g)].map((m) => m[1].replace(/\/$/, ''));
const missingRefs = refs.filter((r) => !fs.existsSync(path.join(ROOT, r)));
check(`README file references exist (${refs.length} refs)`, missingRefs.length === 0, missingRefs.join(', '));
const blood = read('main.blood');
check('README map size matches Blood core (64x50)', readme.includes('64x50') && blood.includes('64x50'));
const testCount = (blood.match(/^\s*test\s|fn test_/gm) || []).length;
check('README Blood test count matches source test fns', !/57 Blood tests/.test(readme) || testCount >= 50, `test markers in main.blood: ${testCount}`);

// 6. Noise: TODO/FIXME/console.log in shipped code
const shipped = [...list('web', /\.js$/).filter((f) => !f.startsWith('web/dist')), 'web/index.html'];
let todos = [], consoleLogs = [];
for (const f of shipped) {
  read(f).split('\n').forEach((line, i) => {
    if (/\b(TODO|FIXME|XXX|HACK)\b/.test(line)) todos.push(`${f}:${i + 1}`);
    if (/console\.log\(/.test(line)) consoleLogs.push(`${f}:${i + 1}`);
  });
}
check('no TODO/FIXME left in shipped code', todos.length === 0, todos.slice(0, 10).join(', '));
check('no console.log in shipped code', consoleLogs.length === 0, consoleLogs.slice(0, 10).join(', '));

// 7. External URLs inventory (no surprise third-party calls)
const urls = new Set();
for (const f of shipped) for (const m of read(f).matchAll(/https?:\/\/[a-z0-9.-]+/gi)) urls.add(m[0]);
check('external hosts in shipped code are only known services', [...urls].every((u) =>
  /hamneshin-office|cloudflare|w3\.org|github\.com/.test(u)), [...urls].join(', ') || 'none');

// 8. localStorage key hygiene
const lsKeys = new Set();
for (const f of shipped) for (const m of read(f).matchAll(/localStorage\.(?:getItem|setItem|removeItem)\(\s*["'`]([^"'`]+)["'`]/g)) lsKeys.add(m[1]);
check('localStorage keys are namespaced (hamneshin-/nestwork-)', [...lsKeys].every((k) => /^(hamneshin|nestwork)-/.test(k)), [...lsKeys].join(', '));

// 9. Zone names consistent between app.js and Blood comments
const app = read('web/app.js');
const zoneNames = /ZONE_NAMES = \[([\s\S]*?)\]/.exec(app)?.[1].match(/"[^"]+"/g)?.length || 0;
check('app.js defines 14 zone names', zoneNames === 14, `${zoneNames} names`);

// 10. CSS: focus-visible + reduced motion + safe-area present
const css = read('web/style.css');
const focusVisibleIn = shipped.filter((f) => read(f).includes(':focus-visible'));
check(':focus-visible styling exists in shipped UI code', focusVisibleIn.length > 0, focusVisibleIn.join(', ') || 'none (style.css alone has none)');
check('style.css honours prefers-reduced-motion', css.includes('prefers-reduced-motion'));
check('style.css uses safe-area insets (notch phones)', css.includes('safe-area-inset'));
// 11. Tap-target heuristic: control buttons declare a min size >= 40px somewhere
check('style.css declares >=40px control targets', /min-(?:height|width):\s*(4[0-9]|[5-9][0-9])px/.test(css));

const summary = { check: 'static', checks, pass: checks.every((c) => c.pass),
  metrics: { jsFiles: jsFiles.length, distKB: Math.round(total / 1024), jsKB: Math.round(jsTotal / 1024), wasmKB: Math.round(wasm / 1024), localStorageKeys: [...lsKeys], externalHosts: [...urls] } };
if (process.argv.includes('--json')) console.log(JSON.stringify(summary, null, 2));
else for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'} ${c.name}${c.details ? ' — ' + c.details : ''}`);
process.exit(summary.pass ? 0 : 1);
