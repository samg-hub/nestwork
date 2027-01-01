#!/usr/bin/env node
// Nestwork QA: corridor/doorway + Grandma Rose screenshots.
// Usage: node tools/qa-corridor-shots.mjs [outDir]  (env: PORT, BASE_URL)
// Captures every fixed choke point on desktop 1440 + key ones on
// mobile 390, plus Grandma close-ups (sweep/dust/walk/rest) by
// pinning Date.now to a moment when she is doing that task, so the
// deterministic NPC schedule renders the exact pose.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const load = (n) => { try { return require(n); } catch { return require(path.join(os.homedir(), 'workspace/tools/shot/node_modules', n)); } };
const puppeteer = load('puppeteer-core');
const CHROME = process.env.CHROME_PATH
  || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(process.argv[2] || path.join(ROOT, 'work/corridors/after'));
fs.mkdirSync(outDir, { recursive: true });
const PORT = Number(process.env.PORT) || 8798;
const base = (process.env.BASE_URL || `http://127.0.0.1:${PORT}`).replace(/\/+$/, '');
const room = `corridors-${Date.now().toString(36).slice(-6)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// [name, viewX, viewY] - camera centres on the player, so stand a
// little back from the doorway being inspected.
const VIEWS = [
  ['cafe-studio-door', 44.5, 20],
  ['game-lobby-door', 7, 23.5],
  ['library-work-door', 26.5, 6],
  ['lounge-cafe-door', 33.5, 20],
  ['lobby-terrace-door', 22.5, 36],
  ['cafe-nook-door', 45, 17.8],
  ['workspace-south-doors', 40, 8.6],
  ['meeting-studio-door', 55, 9.2],
  ['focus-doors', 7.5, 9.6],
  ['cafe-south-door', 43, 24.6],
];
const MOBILE_VIEWS = VIEWS.slice(0, 5);

// Find wall-clock moments for each Grandma task (deterministic loop).
const gm = await import(pathToFileURL(path.join(ROOT, 'web/modules/grandma.js')).href);
{ // plan her BFS route from the real map objects before hunting moments
  const bytes = fs.readFileSync(path.join(ROOT, 'web/dist/hamneshin.wasm'));
  const mod = await WebAssembly.compile(bytes);
  const imports = {};
  for (const imp of WebAssembly.Module.imports(mod)) {
    imports[imp.module] ??= {};
    if (imp.kind === 'function') imports[imp.module][imp.name] = () => 0;
  }
  const { exports: ex } = await WebAssembly.instantiate(mod, imports);
  ex.__wasm_call_ctors?.();
  const ptr = ex.blood_alloc(16384 * 4, 16) >>> 0;
  const n = ex.office_objects(ptr, 16384) | 0;
  const v = new Float32Array(ex.memory.buffer, ptr, n * 7);
  const objs = [];
  for (let i = 0; i < n; i++) { const o = i * 7;
    objs.push({ type: v[o] | 0, x: v[o+1], y: v[o+2], w: v[o+3], h: v[o+4], solid: v[o+5] | 0 }); }
  gm.initGrandma(objs);
}
const taskMoment = {};
for (let t = 0; t < gm.GRANDMA_LOOP_SECONDS; t += 0.25) {
  const s = gm.grandmaState(t);
  if (!taskMoment[s.task]) taskMoment[s.task] = { t, x: s.x, y: s.y };
}
// Prefer a sweep moment a couple of seconds in (mid-arc).
for (let t = 0; t < gm.GRANDMA_LOOP_SECONDS; t += 0.25) {
  const s = gm.grandmaState(t);
  if (s.task === 'sweep' && s.taskT > 2 && s.taskT < 3) { taskMoment.sweep = { t, x: s.x, y: s.y }; break; }
}

let server = null;
async function ensureServer() {
  try { const r = await fetch(base + '/', { signal: AbortSignal.timeout(1200) }); if (r.status < 500) return; } catch {}
  server = spawn(process.execPath, [path.join(ROOT, 'tools/local-server.mjs')],
    { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { await sleep(250);
    try { const r = await fetch(base + '/', { signal: AbortSignal.timeout(800) }); if (r.status < 500) return; } catch {} }
  throw new Error('local server did not come up on ' + base);
}

const errors = [];
async function join(page, fakeNowMs = null) {
  if (fakeNowMs != null) {
    await page.evaluateOnNewDocument((ms) => { Date.now = () => ms; }, fakeNowMs);
  }
  await page.goto(`${base}/?name=QABot&auto=1&notour=1&day=0&room=${room}`,
    { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__office?.ready(), { timeout: 30000 });
  await sleep(900);
}
async function shotAt(page, name, x, y, clip = null) {
  await page.evaluate(([tx, ty]) => window.__office.teleport(tx, ty), [x, y]);
  await sleep(650);
  const file = path.join(outDir, name + '.png');
  await page.screenshot(clip ? { path: file, clip } : { path: file });
  console.error(`${name}: ${Math.round(fs.statSync(file).size / 1024)}KB`);
}

await ensureServer();
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--mute-audio'] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  page.on('console', (m) => { if (m.type() === 'error') errors.push('desktop: ' + m.text()); });
  page.on('pageerror', (e) => errors.push('desktop pageerror: ' + e.message));
  await join(page);
  for (const [name, x, y] of VIEWS) await shotAt(page, 'desktop-' + name, x, y);
  await page.close();

  // Grandma close-ups, one pinned-clock page per task.
  for (const task of ['sweep', 'dust', 'walk', 'rest']) {
    const m = taskMoment[task];
    if (!m) { console.error(`no moment found for grandma task ${task}`); continue; }
    const gp = await browser.newPage();
    await gp.setViewport({ width: 1100, height: 800 });
    gp.on('console', (msg) => { if (msg.type() === 'error') errors.push(`grandma-${task}: ` + msg.text()); });
    gp.on('pageerror', (e) => errors.push(`grandma-${task} pageerror: ` + e.message));
    await join(gp, Math.round(m.t * 1000));
    const g = await gp.evaluate(() => window.__office.grandma());
    console.error(`grandma ${task}: pinned t=${m.t.toFixed(1)} state=${JSON.stringify(g)}`);
    await gp.mouse.move(550, 400);
    for (let i = 0; i < 6; i++) { await gp.mouse.wheel({ deltaY: -240 }); await sleep(120); }
    await shotAt(gp, 'desktop-grandma-' + task, g.x + 1.1, g.y + 0.4,
      { x: 300, y: 150, width: 500, height: 500 });
    await gp.close();
  }

  const mp = await browser.newPage();
  await mp.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  mp.on('console', (m) => { if (m.type() === 'error') errors.push('mobile: ' + m.text()); });
  mp.on('pageerror', (e) => errors.push('mobile pageerror: ' + e.message));
  await join(mp);
  for (const [name, x, y] of MOBILE_VIEWS) await shotAt(mp, 'mobile-' + name, x, y);
  const m = taskMoment.sweep;
  await mp.close();
  const mg = await browser.newPage();
  await mg.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await join(mg, Math.round(m.t * 1000));
  const g = await mg.evaluate(() => window.__office.grandma());
  await shotAt(mg, 'mobile-grandma-sweep', g.x + 1.4, g.y + 0.4);
  await mg.close();
} finally {
  await browser.close();
  if (server) server.kill();
}
console.error(errors.length ? `CONSOLE ERRORS:\n${errors.join('\n')}` : 'console clean');
process.exit(errors.length ? 1 : 0);
