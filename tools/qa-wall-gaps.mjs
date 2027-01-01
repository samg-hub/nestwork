#!/usr/bin/env node
// Nestwork QA: wall/corridor floor-gap sweep (whole map, automated).
// Amir's standing rule: every reported problem gets a full-project
// sweep proving the same problem exists nowhere else.
//
// A "gap" = a corridor-floor tile (zone 7) that sits between a room
// floor and a wall/partition, or between two room floors, i.e. the
// room floor stops one tile short of the wall and a beige corridor
// strip shows through. Real corridor tiles (the west hall south of
// the focus rooms) are not gaps: they touch a room on at most one
// side and no wall separates them from that room's floor edge.
//
// The floor grid is rebuilt exactly as web/gl/renderer.js builds it:
// FLOOR_RECT overrides from renderer.js when present, else the raw
// zone rects from the Blood core (office_zones). Walls/partitions
// come from office_objects (types 0 and 15).
//
// Usage: node tools/qa-wall-gaps.mjs [--shots outDir]
// Exit 1 when any gap tile is found.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MAP_W = 64, MAP_H = 50;
const ZONE_NAMES = ['lobby', 'meeting', 'cafe', 'focusA', 'focusB', 'work',
  'cafe-nook', 'corridor', 'library', 'game', 'terrace', 'studio',
  'focusC', 'lounge'];

// ---- load zones + objects from the built Blood core ----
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
const nz = ex.office_zones(ptr, 512) | 0;
if (!nz) throw new Error('office_zones returned 0');
const zv = new Float32Array(ex.memory.buffer, ptr, nz * 6);
const zones = [];
for (let i = 0; i < nz; i++) {
  const o = i * 6;
  zones.push({ id: zv[o] | 0, x: zv[o + 1], y: zv[o + 2], w: zv[o + 3], h: zv[o + 4] });
}
const no = ex.office_objects(ptr, 16384) | 0;
const ov = new Float32Array(ex.memory.buffer, ptr, no * 7);
const objects = [];
for (let i = 0; i < no; i++) {
  const o = i * 7;
  objects.push({ type: ov[o] | 0, x: ov[o + 1], y: ov[o + 2], w: ov[o + 3], h: ov[o + 4] });
}
const walls = objects.filter((o) => o.type === 0 || o.type === 15);

// ---- floor rects: FLOOR_RECT from renderer.js when present ----
const rendererSrc = fs.readFileSync(path.join(ROOT, 'web/gl/renderer.js'), 'utf8');
let floorRect = null;
const m = rendererSrc.match(/const FLOOR_RECT = (\[[\s\S]*?\n\]);/);
if (m) floorRect = eval(m[1]); // literal array of [x,y,w,h]|null per zone id
console.log(floorRect
  ? 'floor grid source: FLOOR_RECT overrides in renderer.js'
  : 'floor grid source: raw zone rects (no FLOOR_RECT yet)');

// Rebuild the renderer's zoneGrid (smallest overlapping rect wins).
const grid = new Int8Array(MAP_W * MAP_H).fill(7);
for (let zy = 0; zy < MAP_H; zy++) for (let zx = 0; zx < MAP_W; zx++) {
  let best = 7, area = Infinity;
  for (const z of zones) {
    const r = floorRect && floorRect[z.id]
      ? { x: floorRect[z.id][0], y: floorRect[z.id][1], w: floorRect[z.id][2], h: floorRect[z.id][3] }
      : z;
    if (zx + 0.5 >= r.x && zx + 0.5 < r.x + r.w && zy + 0.5 >= r.y && zy + 0.5 < r.y + r.h) {
      const a = r.w * r.h;
      if (a <= area) { area = a; best = z.id; }
    }
  }
  grid[zy * MAP_W + zx] = best;
}
const at = (x, y) => (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) ? -1 : grid[y * MAP_W + x];

// A wall/partition segment crossing the shared edge between tile
// (x,y) and its neighbour in direction (dx,dy), or lying inside
// either tile along that edge.
function wallOnEdge(x, y, dx, dy) {
  // Edge line coordinate and span along it.
  const vertical = dx !== 0;
  const line = vertical ? x + (dx > 0 ? 1 : 0) : y + (dy > 0 ? 1 : 0);
  const span0 = vertical ? y : x, span1 = span0 + 1;
  for (const w of walls) {
    const wLine0 = vertical ? w.x : w.y;
    const wLine1 = vertical ? w.x + w.w : w.y + w.h;
    const wSpan0 = vertical ? w.y : w.x;
    const wSpan1 = vertical ? w.y + w.h : w.x + w.w;
    // Wall straddles or hugs the edge line (within 0.45 tile) and
    // covers most of the tile's edge span.
    if (wLine1 - wLine0 <= 0.7 && wLine0 - 0.45 <= line && line <= wLine1 + 0.45 &&
        Math.min(wSpan1, span1) - Math.max(wSpan0, span0) > 0.55)
      return w;
  }
  return null;
}

// Gap detection: corridor tile where a room floor is separated from
// this tile by a wall, OR room floors on two opposite sides (strip
// between rooms). Also: room tile whose neighbour across a wall is
// corridor while the tile beyond that is another room (same strip,
// counted from the corridor side, so the first rule covers it).
const gaps = [];
for (let y = 0; y < MAP_H; y++) for (let x = 0; x < MAP_W; x++) {
  if (at(x, y) !== 7) continue;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const roomSides = [];
  for (const [dx, dy] of dirs) {
    const n = at(x + dx, y + dy);
    if (n > -1 && n !== 7) roomSides.push({ dx, dy, zone: n, wall: !!wallOnEdge(x, y, dx, dy) });
  }
  const opposite = roomSides.some((a) => roomSides.some((b) => a.dx === -b.dx && a.dy === -b.dy && (a.dx || a.dy)));
  // Perimeter strip: corridor tile on the map edge next to a room
  // (room floor stops short of the perimeter wall). A corridor tile
  // with a room on one side only and open corridor on the other
  // (west hall south of the focus rooms) is a real corridor, not a
  // gap, even though a wall separates it from that room.
  // Only when the room is inward-perpendicular to the map edge
  // (tile under the perimeter wall, room floor stopping short of
  // it). Edge corridor tiles with a room along the edge (west hall
  // x0) are real corridor floor meeting the wall flush.
  const perimeter = roomSides.some((s) =>
    (x === 0 && s.dx === 1) || (x === MAP_W - 1 && s.dx === -1) ||
    (y === 0 && s.dy === 1) || (y === MAP_H - 1 && s.dy === -1));
  // Strip inside a room boundary: room floor on one side, and the
  // wall/partition on the tile's far edge (e.g. row 27 north of the
  // y=28 separator, where lounge/cafe floors stop one tile short).
  const insideBoundary = roomSides.some((s) => wallOnEdge(x, y, -s.dx, -s.dy));
  if (opposite || perimeter || insideBoundary)
    gaps.push({ x, y, sides: roomSides.map((s) => ZONE_NAMES[s.zone] + (s.wall ? '(wall)' : '')).join(',') });
}

// Group gaps into contiguous strips for the report.
const seen = new Set(), strips = [];
for (const g of gaps) {
  const key = g.x + ',' + g.y;
  if (seen.has(key)) continue;
  const stack = [g], cells = [];
  seen.add(key);
  while (stack.length) {
    const c = stack.pop(); cells.push(c);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = (c.x + dx) + ',' + (c.y + dy);
      const n = gaps.find((q) => q.x === c.x + dx && q.y === c.y + dy);
      if (n && !seen.has(k)) { seen.add(k); stack.push(n); }
    }
  }
  const xs = cells.map((c) => c.x), ys = cells.map((c) => c.y);
  strips.push({
    n: cells.length,
    box: `x${Math.min(...xs)}..${Math.max(...xs)} y${Math.min(...ys)}..${Math.max(...ys)}`,
    sides: [...new Set(cells.flatMap((c) => c.sides.split(',')))].join(' / '),
  });
}
strips.sort((a, b) => b.n - a.n);
console.log(`walls/partitions checked: ${walls.length}, tiles scanned: ${MAP_W * MAP_H}`);
if (gaps.length === 0) {
  console.log('WALL-GAP SWEEP: PASS - zero corridor strips between room floors and walls anywhere on the map');
} else {
  console.log(`WALL-GAP SWEEP: FAIL - ${gaps.length} gap tiles in ${strips.length} strips:`);
  for (const s of strips) console.log(`  ${s.box}  (${s.n} tiles)  next to: ${s.sides}`);
}

// ---- optional screenshots of every boundary type ----
const shotsIdx = process.argv.indexOf('--shots');
if (shotsIdx > -1) {
  const outDir = path.resolve(process.argv[shotsIdx + 1] || path.join(ROOT, 'work/wall-gaps/after'));
  fs.mkdirSync(outDir, { recursive: true });
  const require = createRequire(import.meta.url);
  const load = (n) => { try { return require(n); } catch { return require(path.join(os.homedir(), 'workspace/tools/shot/node_modules', n)); } };
  const puppeteer = load('puppeteer-core');
  const CHROME = process.env.CHROME_PATH
    || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');
  const PORT = Number(process.env.PORT) || 8799;
  const base = (process.env.BASE_URL || `http://127.0.0.1:${PORT}`).replace(/\/+$/, '');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  // [name, standX, standY] covering each boundary type: vertical
  // partition (lobby/terrace, Amir's screenshot spot south of the
  // door), vertical wall (east private column), horizontal
  // separators y12/y28, focus-room walls, perimeter corners.
  const VIEWS = [
    ['lobby-terrace-partition', 23.5, 41],
    ['lobby-terrace-door', 23.5, 36],
    ['game-lounge-partition', 12.5, 17],
    ['library-work-partition', 27.5, 3.5],
    ['lounge-cafe-partition', 34.5, 16],
    ['east-wall-meeting', 46.5, 6],
    ['east-wall-focusc', 46.5, 41],
    ['separator-y12-west', 10, 14.5],
    ['separator-y12-east', 43, 15],
    ['separator-y28-lobby', 12, 30.5],
    ['separator-y28-cafe', 43, 24.5],
    ['focus-walls', 7, 5],
    ['focus-south-corridor', 7, 10],
    ['perimeter-nw', 3.5, 3.5],
    ['perimeter-se', 60.5, 46.5],
    ['cafe-nook-partition', 44, 23.5],
  ];
  let server = null;
  try { const r = await fetch(base + '/', { signal: AbortSignal.timeout(1200) }); if (r.status >= 500) throw 0; }
  catch {
    server = spawn(process.execPath, [path.join(ROOT, 'tools/local-server.mjs')],
      { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
    for (let i = 0; i < 40; i++) { await sleep(250);
      try { const r = await fetch(base + '/', { signal: AbortSignal.timeout(800) }); if (r.status < 500) break; } catch {} }
  }
  const errors = [];
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
    args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
      '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--mute-audio'] });
  try {
    for (const [label, w, h, mobile] of [['desktop', 1440, 900, false], ['mobile', 390, 844, true]]) {
      const page = await browser.newPage();
      await page.setViewport({ width: w, height: h, isMobile: mobile, hasTouch: mobile });
      page.on('console', (msg) => { if (msg.type() === 'error') errors.push(label + ': ' + msg.text()); });
      page.on('pageerror', (e) => errors.push(label + ' pageerror: ' + e.message));
      await page.goto(`${base}/?name=QABot&auto=1&notour=1&day=0&room=wallgaps-${Date.now().toString(36)}`,
        { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForFunction(() => window.__office?.ready(), { timeout: 30000 });
      await sleep(900);
      const views = mobile ? VIEWS.slice(0, 6) : VIEWS;
      for (const [name, x, y] of views) {
        await page.evaluate(([tx, ty]) => window.__office.teleport(tx, ty), [x, y]);
        await sleep(600);
        const file = path.join(outDir, `${label}-${name}.png`);
        await page.screenshot({ path: file });
        console.log(`shot ${label}-${name}: ${Math.round(fs.statSync(file).size / 1024)}KB`);
      }
      await page.close();
    }
  } finally {
    await browser.close();
    if (server) server.kill();
  }
  console.log(errors.length ? `CONSOLE ERRORS:\n${errors.join('\n')}` : 'console clean');
  if (errors.length) process.exit(2);
}
process.exit(gaps.length ? 1 : 0);
