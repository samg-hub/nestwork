#!/usr/bin/env node
// Nestwork QA: map / movement / sitting audit driven directly against the
// Blood Wasm core (web/dist/hamneshin.wasm) - no browser needed.
// Checks: object bounds, solid-solid overlaps, duplicate objects, seat
// inventory + sit/stand on every seat, interact reachability, spawn
// clearance, BFS reachability of every zone centre and doorway, and
// click-to-move (office_set_target) arrival between zone centres.
// Usage: node tools/qa-map-audit.mjs [--json] [wasmPath]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const wasmPath = process.argv.find((a) => a.endsWith('.wasm')) || path.join(ROOT, 'web/dist/hamneshin.wasm');
const TYPE = {0:'wall',1:'desk',2:'chair',3:'plant',4:'sofa',5:'meeting_table',6:'whiteboard',7:'notice',8:'coffee',9:'rug',10:'bookshelf',11:'lamp',12:'counter',13:'retired_tv',14:'stool',15:'partition',16:'door_mat',17:'tree',18:'pond',19:'bench',20:'arcade',21:'game_table',22:'piano',23:'fountain',24:'window',25:'fireplace',26:'beanbag',27:'pingpong',28:'umbrella',29:'flowerbed',30:'taskboard',31:'calendar',32:'plant_large',33:'rug_round',34:'path_stone'};
const SEAT_TYPES = new Set([2, 4, 14, 19, 26]); // chair sofa stool bench beanbag
const ZONE_NAMES = ['Lobby','Meeting room','Cafe','Focus room A','Focus room B','Open workspace','Cafe nook','Hallway','Library','Game room','Terrace','Collaboration studio','Focus room C','Lounge'];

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
const objPtr = alloc(16384), zonePtr = alloc(512), scenePtr = alloc(1024);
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
const handle = ex.office_create();
const scene = () => { ex.office_scene2(handle, scenePtr, 1024); const v = view(scenePtr, 24);
  return { x: v[0], y: v[1], dir: v[4] | 0, zone: v[7] | 0, interact: v[8] | 0, sitting: !!v[16], targetActive: !!v[17], mapW: v[14], mapH: v[15] }; };
const MAP_W = 64, MAP_H = 50;
const checks = [];
const check = (name, pass, details = '') => { checks.push({ name, pass: !!pass, details }); return pass; };
const r2 = (n) => Math.round(n * 100) / 100;
const label = (o) => `${TYPE[o.type] || 'type' + o.type}@(${r2(o.x)},${r2(o.y)},${r2(o.w)}x${r2(o.h)})`;

// 1. Bounds / degenerate sizes
const oob = objects.filter((o) => o.x < 0 || o.y < 0 || o.x + o.w > MAP_W + 0.01 || o.y + o.h > MAP_H + 0.01 || o.w <= 0 || o.h <= 0);
check('objects within 64x50 map, positive size', oob.length === 0, oob.map(label).join('; '));
// 2. Retired TV type must not be placed
check('no retired TV objects (type 13)', !objects.some((o) => o.type === 13));
// 3. Unknown types
check('all object types documented 0..34', objects.every((o) => TYPE[o.type]), [...new Set(objects.map((o) => o.type))].join(','));
// 4. Exact duplicates
const seen = new Map(); const dupes = [];
for (const o of objects) { const k = [o.type, o.x, o.y, o.w, o.h].join('|'); if (seen.has(k)) dupes.push(label(o)); seen.set(k, o); }
check('no exact duplicate objects', dupes.length === 0, dupes.join('; '));
// 5. Solid-solid overlaps (furniture vs furniture; walls/partitions excluded,
//    tiny decor lamps/plants on desks excluded by area threshold)
const solids = objects.filter((o) => o.solid && ![0, 15].includes(o.type));
const overlaps = [];
for (let a = 0; a < solids.length; a++) for (let b = a + 1; b < solids.length; b++) {
  const A = solids[a], B = solids[b];
  const ix = Math.min(A.x + A.w, B.x + B.w) - Math.max(A.x, B.x);
  const iy = Math.min(A.y + A.h, B.y + B.h) - Math.max(A.y, B.y);
  if (ix > 0.05 && iy > 0.05 && ix * iy > 0.08) overlaps.push(`${label(A)} x ${label(B)} area=${r2(ix * iy)}`);
}
check('no solid furniture overlaps >0.08 tile^2', overlaps.length === 0, overlaps.slice(0, 20).join('; '));
// 6. Seats: inventory + sit/stand on every seat via office_sit
const seats = objects.filter((o) => SEAT_TYPES.has(o.type));
let sitOk = 0; const sitFail = [];
for (const s of seats) {
  ex.office_teleport(handle, s.x + s.w / 2, s.y + s.h / 2);
  const code = ex.office_sit(handle, 1);
  const sc = scene();
  if (sc.sitting) { sitOk++; ex.office_sit(handle, 0); }
  else sitFail.push(`${label(s)} code=${code} at=(${r2(sc.x)},${r2(sc.y)})`);
}
check(`sit succeeds on every seat (${seats.length} seats)`, sitFail.length === 0, sitFail.slice(0, 20).join('; '));
// 7. Standing on movement input after sitting
{
  const s = seats[0];
  ex.office_teleport(handle, s.x + s.w / 2, s.y + s.h / 2); ex.office_sit(handle, 1);
  const was = scene().sitting;
  for (let i = 0; i < 30; i++) ex.office_step(handle, 8, 16); // east
  check('movement input stands avatar up', was && !scene().sitting);
}
// 8. Interactables reachable: a free point within 1.7 tiles of the rect
const solidAt = (x, y, pad = 0.3) => objects.some((o) => o.solid && x > o.x - pad && x < o.x + o.w + pad && y > o.y - pad && y < o.y + o.h + pad);
const interactables = objects.filter((o) => o.interact > 0);
const unreachableInteract = [];
for (const o of interactables) {
  let ok = false;
  for (let dx = -1.6; dx <= o.w + 1.6 && !ok; dx += 0.4)
    for (let dy = -1.6; dy <= o.h + 1.6 && !ok; dy += 0.4) {
      const x = o.x + dx, y = o.y + dy;
      if (x < 0.6 || y < 0.6 || x > MAP_W - 0.6 || y > MAP_H - 0.6) continue;
      const cx = Math.max(o.x, Math.min(x, o.x + o.w)), cy = Math.max(o.y, Math.min(y, o.y + o.h));
      if (Math.hypot(x - cx, y - cy) <= 1.6 && !solidAt(x, y)) ok = true;
    }
  if (!ok) unreachableInteract.push(`${label(o)} interact=${o.interact}`);
}
check(`every interactable (${interactables.length}) has a reachable standing point`, unreachableInteract.length === 0, unreachableInteract.join('; '));
// 9. Interact ids within documented 1..13, retired TV id 5 unused
check('interact ids in 1..13, none retired-5', interactables.every((o) => o.interact >= 1 && o.interact <= 13 && o.interact !== 5),
  [...new Set(interactables.map((o) => o.interact))].sort((a, b) => a - b).join(','));
// 10. Spawn clearance
ex.office_teleport(handle, 12, 45.2);
check('spawn (12,45.2) is in Lobby and not inside a solid', scene().zone === 0 && !solidAt(12, 45.2, 0.05), JSON.stringify(scene()));
// 11. BFS grid reachability from spawn to every zone centre + door mats
const CELL = 0.5, GW = MAP_W / CELL, GH = MAP_H / CELL;
const blocked = new Uint8Array(GW * GH);
for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++)
  if (solidAt(gx * CELL + CELL / 2, gy * CELL + CELL / 2, 0.28)) blocked[gy * GW + gx] = 1;
const reach = new Uint8Array(GW * GH);
const q = [[Math.floor(12 / CELL), Math.floor(45.2 / CELL)]];
reach[q[0][1] * GW + q[0][0]] = 1;
while (q.length) { const [x, y] = q.pop();
  for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) { const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= GW || ny >= GH || blocked[ny * GW + nx] || reach[ny * GW + nx]) continue;
    reach[ny * GW + nx] = 1; q.push([nx, ny]); } }
const reachableNear = (x, y, rad = 2.0) => {
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++)
    if (reach[gy * GW + gx] && Math.hypot(gx * CELL + 0.25 - x, gy * CELL + 0.25 - y) <= rad) return true;
  return false;
};
const zoneReport = zones.map((z) => ({ ...z, name: ZONE_NAMES[z.id], centreReachable: reachableNear(z.x + z.w / 2, z.y + z.h / 2, 3) }));
check('every zone centre reachable on foot from spawn', zoneReport.every((z) => z.centreReachable),
  zoneReport.filter((z) => !z.centreReachable).map((z) => z.name).join(', '));
const mats = objects.filter((o) => o.type === 16);
const badMats = mats.filter((m) => !reachableNear(m.x + m.w / 2, m.y + m.h / 2, 1.2));
check(`every doorway mat (${mats.length}) reachable`, badMats.length === 0, badMats.map(label).join('; '));
// Free-but-unreachable floor share (sealed pockets)
let free = 0, freeUnreach = 0;
for (let i = 0; i < GW * GH; i++) if (!blocked[i]) { free++; if (!reach[i]) freeUnreach++; }
check('sealed unreachable free floor < 2% of free floor', freeUnreach / free < 0.02, `${freeUnreach}/${free} cells (${r2(100 * freeUnreach / free)}%)`);
// 12. Click-to-move arrival: spawn -> each zone centre (simulated steps)
const arrivals = [];
for (const z of zones.filter((z) => z.id !== 7)) {
  ex.office_teleport(handle, 12, 45.2);
  const tx = z.x + z.w / 2, ty = z.y + z.h / 2;
  ex.office_set_target(handle, tx, ty);
  let steps = 0;
  while (steps < 60 * 45 && scene().targetActive) { ex.office_step(handle, 0, 16); steps++; }
  const sc = scene();
  arrivals.push({ zone: ZONE_NAMES[z.id], arrivedZone: sc.zone, distToCentre: r2(Math.hypot(sc.x - tx, sc.y - ty)), seconds: r2(steps * 0.016) });
}
check('click-to-move from spawn reaches every zone', arrivals.every((a) => a.distToCentre < 3.5),
  arrivals.map((a) => `${a.zone}:${a.distToCentre}t/${a.seconds}s`).join(' '));
// 13. Zone rects match names count, private flags sane
check('14 zones exported', zones.length === 14, zones.map((z) => `${z.id}:${ZONE_NAMES[z.id]}${z.private ? '(private)' : ''}`).join(', '));
// 14. Chair facing heuristic: chair should have a table/desk/sofa within 1.6 tiles
const tables = objects.filter((o) => [1, 5, 21, 27].includes(o.type));
const orphanChairs = objects.filter((o) => o.type === 2).filter((c) =>
  !tables.some((t) => Math.hypot(Math.max(t.x - (c.x + c.w), c.x - (t.x + t.w), 0), Math.max(t.y - (c.y + c.h), c.y - (t.y + t.h), 0)) < 1.2));
check('every chair is next to a desk/table', orphanChairs.length === 0, orphanChairs.map(label).join('; '));

const byType = {};
for (const o of objects) byType[TYPE[o.type]] = (byType[TYPE[o.type]] || 0) + 1;
const summary = { check: 'map-audit', wasm: path.relative(ROOT, wasmPath), objects: objects.length,
  seats: seats.length, sitOk, interactables: interactables.length, byType, zones: zoneReport,
  overlaps, sitFail, arrivals, checks, pass: checks.every((c) => c.pass) };
if (process.argv.includes('--json')) console.log(JSON.stringify(summary, null, 2));
else {
  console.log(`map-audit: ${objects.length} objects, ${seats.length} seats (${sitOk} sit-ok), ${interactables.length} interactables`);
  for (const c of checks) console.log(`${c.pass ? 'PASS' : 'FAIL'} ${c.name}${c.details ? ' — ' + c.details : ''}`);
}
process.exit(summary.pass ? 0 : 1);
