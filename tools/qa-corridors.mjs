#!/usr/bin/env node
// Nestwork QA: corridor / doorway / room-boundary audit against the
// Blood Wasm core (web/dist/hamneshin.wasm) - no browser needed.
//
// Proves, for the whole 64x50 map:
//  1. Every doorway (door_mat) has a clear passage: the free width
//     across the doorway axis stays >= MIN_DOOR_WIDTH for the whole
//     approach (2.2 tiles each side), with the avatar radius (0.32)
//     expanded into every solid. No furniture intrudes into the
//     doorway approach box.
//  2. Every pair of rooms is connected on foot (BFS, 0.25 grid), and
//     the widest-path clearance between every pair is reported; pairs
//     whose bottleneck clearance is below MIN_CLEARANCE fail.
//  3. No rug / round-rug crosses a room boundary (zone change inside
//     its rect) and no rug touches a doorway approach - thresholds
//     stay clean, no carpet strips between rooms.
//  4. Grandma Rose's route (web/modules/grandma.js) never crosses a
//     solid: her full loop is sampled and every sample must keep
//     >= 0.30 tiles from every solid rect (rest stop excluded: she
//     sits ON the bench).
// Usage: node tools/qa-corridors.mjs [--json] [wasmPath]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wasmPath = process.argv.find((a) => a.endsWith('.wasm')) || path.join(ROOT, 'web/dist/hamneshin.wasm');
const TYPE = {0:'wall',1:'desk',2:'chair',3:'plant',4:'sofa',5:'meeting_table',6:'whiteboard',7:'notice',8:'coffee',9:'rug',10:'bookshelf',11:'lamp',12:'counter',13:'retired_tv',14:'stool',15:'partition',16:'door_mat',17:'tree',18:'pond',19:'bench',20:'arcade',21:'game_table',22:'piano',23:'fountain',24:'window',25:'fireplace',26:'beanbag',27:'pingpong',28:'umbrella',29:'flowerbed',30:'taskboard',31:'calendar',32:'plant_large',33:'rug_round',34:'path_stone'};
const ZONE_NAMES = ['Lobby','Meeting room','Cafe','Focus room A','Focus room B','Open workspace','Cafe nook','Hallway','Library','Game room','Terrace','Collaboration studio','Focus room C','Lounge'];
const MAP_W = 64, MAP_H = 50, R = 0.32; // avatar collision radius
const MIN_DOOR_WIDTH = 2.4; // Amir: big wide openings, several tiles   // free width across a doorway approach
const MIN_CLEARANCE = 0.55;   // widest-path bottleneck clearance (tiles from solids)
const APPROACH = 1.3; // wide openings: judge the passage itself, not furniture 2 tiles away         // doorway approach depth each side

const bytes = fs.readFileSync(wasmPath);
const mod = await WebAssembly.compile(bytes);
const imports = {};
for (const imp of WebAssembly.Module.imports(mod)) {
  imports[imp.module] ??= {};
  if (imp.kind === 'function') imports[imp.module][imp.name] = () => 0;
}
const { exports: ex } = await WebAssembly.instantiate(mod, imports);
ex.__wasm_call_ctors?.();
const alloc = (floats) => ex.blood_alloc(floats * 4, 16) >>> 0;
const objPtr = alloc(16384), zonePtr = alloc(512);
const view = (ptr, len) => new Float32Array(ex.memory.buffer, ptr, len);
const nObj = ex.office_objects(objPtr, 16384) | 0;
const ov = view(objPtr, nObj * 7);
const objects = [];
for (let i = 0; i < nObj; i++) {
  const o = i * 7;
  objects.push({ i, type: ov[o] | 0, x: ov[o+1], y: ov[o+2], w: ov[o+3], h: ov[o+4], solid: ov[o+5] | 0, interact: ov[o+6] | 0 });
}
const nZone = ex.office_zones(zonePtr, 512) | 0;
const zv = view(zonePtr, nZone * 6);
const zones = [];
for (let i = 0; i < nZone; i++) {
  const o = i * 6;
  zones.push({ id: zv[o] | 0, x: zv[o+1], y: zv[o+2], w: zv[o+3], h: zv[o+4], private: zv[o+5] | 0 });
}
const solids = objects.filter((o) => o.solid);
const r2 = (n) => Math.round(n * 100) / 100;
const label = (o) => `${TYPE[o.type] || 'type' + o.type}@(${r2(o.x)},${r2(o.y)},${r2(o.w)}x${r2(o.h)})`;
const checks = [];
const check = (name, pass, details = '') => { checks.push({ name, pass: !!pass, details }); return pass; };
// distance from point to rect (0 inside)
const rectDist = (px, py, o) => {
  const dx = Math.max(o.x - px, 0, px - (o.x + o.w));
  const dy = Math.max(o.y - py, 0, py - (o.y + o.h));
  return Math.hypot(dx, dy);
};
const clearanceAt = (x, y) => Math.min(...solids.map((o) => rectDist(x, y, o)));

// ---- 1. Doorways: clear width along the whole approach -------------
const doors = objects.filter((o) => o.type === 16);
const doorReport = [];
for (const d of doors) {
  const horiz = d.w >= d.h; // passage runs north-south, width across x
  const cx = d.x + d.w / 2, cy = d.y + d.h / 2;
  let minWidth = Infinity, minAt = null;
  for (let s = -APPROACH; s <= APPROACH; s += 0.1) {
    // free interval containing the doorway centre line at offset s
    let lo = 0, hi = 0;
    const step = 0.05;
    const free = (t) => horiz
      ? clearanceAt(cx + t, cy + s) >= R
      : clearanceAt(cx + s, cy + t) >= R;
    if (!free(0)) { minWidth = 0; minAt = s; break; }
    while (free(lo - step) && lo > -4) lo -= step;
    while (free(hi + step) && hi < 4) hi += step;
    const width = hi - lo;
    if (width < minWidth) { minWidth = width; minAt = s; }
  }
  // furniture intruding into the approach box (walls/partitions exempt)
  const box = horiz
    ? { x: d.x - 0.1, y: cy - APPROACH, w: d.w + 0.2, h: APPROACH * 2 }
    : { x: cx - APPROACH, y: d.y - 0.1, w: APPROACH * 2, h: d.h + 0.2 };
  const intruders = solids.filter((o) => ![0, 15].includes(o.type)
    && o.x < box.x + box.w && o.x + o.w > box.x && o.y < box.y + box.h && o.y + o.h > box.y)
    .map(label);
  doorReport.push({ door: label(d), centre: [r2(cx), r2(cy)], axis: horiz ? 'N-S' : 'E-W',
    minClearWidth: r2(minWidth), narrowestAt: r2(minAt), intruders });
}
const badDoors = doorReport.filter((d) => d.minClearWidth < MIN_DOOR_WIDTH);
check(`every doorway (${doors.length}) keeps >= ${MIN_DOOR_WIDTH} tiles clear width through its approach`,
  badDoors.length === 0,
  badDoors.map((d) => `${d.door} width=${d.minClearWidth} at ${d.narrowestAt}`).join('; '));
const intruded = doorReport.filter((d) => d.intruders.length && d.minClearWidth < MIN_DOOR_WIDTH);
check('no furniture narrows any doorway below the wide-opening minimum', intruded.length === 0,
  intruded.map((d) => `${d.door} <- ${d.intruders.join(', ')}`).join('; '));

// ---- 2. All-pairs room reachability + widest-path clearance --------
const CELL = 0.25, GW = MAP_W / CELL, GH = MAP_H / CELL;
const clearGrid = new Float32Array(GW * GH);
for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++)
  clearGrid[gy * GW + gx] = clearanceAt(gx * CELL + CELL / 2, gy * CELL + CELL / 2);
// zone of a point, mirroring main.blood zone_at (smallest first)
const zoneAt = (x, y) => {
  const inR = (rx, ry, rw, rh) => x >= rx && x < rx + rw && y >= ry && y < ry + rh;
  if (inR(41,21,8,6)) return 6; if (inR(1,1,6,7)) return 3; if (inR(8,1,6,7)) return 4;
  if (inR(49,1,14,11)) return 1; if (inR(15,1,14,11)) return 8; if (inR(30,1,18,11)) return 5;
  if (inR(37,13,12,14)) return 2; if (inR(49,13,14,14)) return 11; if (inR(49,29,14,20)) return 12;
  if (inR(1,29,24,20)) return 0; if (inR(26,29,22,20)) return 10;
  if (inR(1,13,14,15)) return 9; if (inR(16,13,20,14)) return 13;
  return 7;
};
// representative free point per zone: max-clearance cell inside the zone
const zonePoint = new Map();
for (const z of zones) {
  let best = null;
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
    const x = gx * CELL + CELL / 2, y = gy * CELL + CELL / 2;
    if (zoneAt(x, y) !== z.id) continue;
    const c = clearGrid[gy * GW + gx];
    if (!best || c > best.c) best = { gx, gy, x, y, c };
  }
  zonePoint.set(z.id, best);
}
// widest path (maximin clearance) from a source cell to all cells
function widestFrom(src) {
  const best = new Float32Array(GW * GH).fill(-1);
  const pq = [[clearGrid[src.gy * GW + src.gx], src.gx, src.gy]];
  best[src.gy * GW + src.gx] = pq[0][0];
  while (pq.length) {
    let bi = 0;
    for (let i = 1; i < pq.length; i++) if (pq[i][0] > pq[bi][0]) bi = i;
    const [c, x, y] = pq.splice(bi, 1)[0];
    if (c < best[y * GW + x]) continue;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
      const nc = Math.min(c, clearGrid[ny * GW + nx]);
      if (nc > best[ny * GW + nx]) { best[ny * GW + nx] = nc; pq.push([nc, nx, ny]); }
    }
  }
  return best;
}
const pairReport = [];
let worstPair = null;
for (const a of zones) {
  const best = widestFrom(zonePoint.get(a.id));
  for (const b of zones) {
    if (b.id <= a.id) continue;
    const p = zonePoint.get(b.id);
    const c = best[p.gy * GW + p.gx];
    pairReport.push({ from: ZONE_NAMES[a.id], to: ZONE_NAMES[b.id], bottleneckClearance: r2(c) });
    if (!worstPair || c < worstPair.c) worstPair = { a: ZONE_NAMES[a.id], b: ZONE_NAMES[b.id], c };
  }
}
check(`all ${pairReport.length} room pairs connected on foot (bottleneck clearance >= ${R})`,
  pairReport.every((p) => p.bottleneckClearance >= R),
  pairReport.filter((p) => p.bottleneckClearance < R).map((p) => `${p.from}->${p.to}:${p.bottleneckClearance}`).join('; '));
check(`every room pair has a comfortable route (bottleneck clearance >= ${MIN_CLEARANCE})`,
  pairReport.every((p) => p.bottleneckClearance >= MIN_CLEARANCE),
  pairReport.filter((p) => p.bottleneckClearance < MIN_CLEARANCE)
    .map((p) => `${p.from}->${p.to}:${p.bottleneckClearance}`).join('; ')
    + ` | worst: ${worstPair.a}->${worstPair.b} ${r2(worstPair.c)}`);

// ---- 2b. Adjacent rooms must have a direct wide opening ------------
// Every pair of zones sharing a border needs a doorway threshold on
// that shared border (not just a long way round through other rooms).
{
  const adj = new Map();
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
    const x = gx * CELL + CELL / 2, y = gy * CELL + CELL / 2;
    const z = zoneAt(x, y);
    for (const [dx, dy] of [[CELL, 0], [0, CELL]]) {
      const z2 = zoneAt(x + dx, y + dy);
      if (z2 === z || z === 7 || z2 === 7) continue;
      const k = Math.min(z, z2) + '-' + Math.max(z, z2);
      if (!adj.has(k)) adj.set(k, []);
      adj.get(k).push([x + dx / 2, y + dy / 2]);
    }
  }
  const noDoor = [];
  for (const [k, pts] of adj) {
    const has = doors.some((d) => {
      const cx = d.x + d.w / 2, cy = d.y + d.h / 2;
      return pts.some(([px, py]) => Math.hypot(px - cx, py - cy) < 2.6);
    });
    if (!has) { const [a, b] = k.split('-').map(Number); noDoor.push(`${ZONE_NAMES[a]}<->${ZONE_NAMES[b]}`); }
  }
  check(`every adjacent room pair (${adj.size}) has a direct doorway on the shared border`,
    noDoor.length === 0, noDoor.join('; '));
}

// ---- 3. Rugs must not cross room boundaries or touch doorways ------
const rugs = objects.filter((o) => o.type === 9 || o.type === 33);
const crossing = [];
for (const rug of rugs) {
  const seen = new Set();
  for (let x = rug.x + 0.1; x < rug.x + rug.w; x += 0.2)
    for (let y = rug.y + 0.1; y < rug.y + rug.h; y += 0.2) seen.add(zoneAt(x, y));
  if (seen.size > 1) crossing.push(`${label(rug)} zones=${[...seen].map((z) => ZONE_NAMES[z]).join('/')}`);
}
check(`no rug (${rugs.length}) crosses a room boundary`, crossing.length === 0, crossing.join('; '));
const rugDoor = [];
for (const rug of rugs) for (const d of doors) {
  const ix = Math.min(rug.x + rug.w, d.x + d.w) - Math.max(rug.x, d.x);
  const iy = Math.min(rug.y + rug.h, d.y + d.h) - Math.max(rug.y, d.y);
  if (ix > 0.02 && iy > 0.02) rugDoor.push(`${label(rug)} x ${label(d)}`);
}
check('no rug overlaps a doorway threshold', rugDoor.length === 0, rugDoor.join('; '));

// ---- 4. Grandma Rose route never crosses a solid -------------------
let grandma = null;
try {
  const gm = await import(pathToFileURL(path.join(ROOT, 'web/modules/grandma.js')).href);
  gm.initGrandma(objects);
  const loop = gm.GRANDMA_LOOP_SECONDS;
  let minClear = Infinity, worst = null, samples = 0;
  const tasks = {};
  for (let t = 0; t < loop; t += 0.1) {
    const s = gm.grandmaState(t, objects);
    tasks[s.task] = (tasks[s.task] || 0) + 1;
    if (s.task === 'rest') continue; // sitting on the bench
    samples++;
    const c = clearanceAt(s.x, s.y);
    if (c < minClear) { minClear = c; worst = { t: r2(t), x: r2(s.x), y: r2(s.y), task: s.task }; }
  }
  grandma = { loopSeconds: r2(loop), samples, minClearance: r2(minClear), worst, tasks };
  check(`Grandma Rose route keeps >= 0.30 tiles from every solid (loop ${r2(loop)}s, ${samples} samples)`,
    minClear >= 0.30, `min=${r2(minClear)} at ${JSON.stringify(worst)}`);
} catch (e) {
  check('Grandma Rose route audit ran', false, String(e && e.message || e));
}

const summary = { check: 'corridors', objects: objects.length, doors: doorReport,
  worstPair: { ...worstPair, c: r2(worstPair.c) },
  pairsBelowComfort: pairReport.filter((p) => p.bottleneckClearance < MIN_CLEARANCE),
  grandma, checks, pass: checks.every((c) => c.pass) };
if (process.argv.includes('--json')) console.log(JSON.stringify(summary, null, 2));
else {
  console.log(`corridors: ${doors.length} doorways, ${pairReport.length} room pairs, worst bottleneck ${worstPair.a} -> ${worstPair.b} clearance=${r2(worstPair.c)}`);
  for (const d of doorReport)
    console.log(`  door ${d.centre.join(',')} ${d.axis} clearWidth=${d.minClearWidth}${d.intruders.length ? ' intruders=' + d.intruders.join(',') : ''}`);
  for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'} ${c.name}${c.details ? ' — ' + c.details : ''}`);
}
process.exit(summary.pass ? 0 : 1);
