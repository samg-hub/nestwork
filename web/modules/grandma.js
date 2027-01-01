// Grandma Rose — ambient cleaning NPC. Deterministic schedule from
// wall-clock time, so every client sees her in the same place doing
// the same task without any server state. She never blocks players
// (not part of collision/proximity), she just tidies the office:
// sweeps, dusts shelves and desks, rests by the pond, wanders on.
//
// Movement is real pathfinding, not straight lines: on first use the
// route between stops is planned with BFS over a 0.5-tile grid built
// from the map objects (solids expanded past her body radius), then
// string-pulled with a segment-clearance check, so she walks through
// doorways and corridors and never clips a wall or furniture.
// tools/qa-corridors.mjs samples her whole loop and proves she keeps
// >= 0.30 tiles from every solid.
//
// Route stops: [x, y, task, seconds, facingDir]
// task: 'sweep' | 'dust' | 'rest' (dir 0 south 1 north 2 west 3 east)
const STOPS = [
  [12.0, 43.2, 'sweep', 8, 0],   // lobby marble, facing the welcome counter
  [31.1, 41.55, 'rest', 10, 1],  // bench south of the pond, watching koi
  [42.5, 44.5, 'sweep', 7, 2],   // terrace deck
  [40.0, 16.2, 'dust', 7, 1],    // cafe counter
  [42.0, 19.9, 'sweep', 7, 0],   // cafe floor
  [35.2, 9.3, 'dust', 8, 2],     // workspace collaboration table
  [27.0, 2.4, 'dust', 8, 1],     // library north shelves
  [7.0, 9.8, 'sweep', 6, 3],     // hallway outside the focus rooms
  [6.5, 19.3, 'sweep', 8, 0],    // game room
  [17.7, 17.0, 'dust', 7, 2],    // lounge notice board
  [4.9, 42.2, 'dust', 7, 2],     // lobby west nook table
];
const SPEED = 1.15; // tiles per second, unhurried
const CELL = 0.5, GW = 128, GH = 100; // 64x50 map
const BODY_CLEAR = 0.42; // grid cells closer than this to a solid are blocked
const SEG_CLEAR = 0.36;  // string-pulled segments keep this clearance

let SEGMENTS = null;
let SEGMENTS_KEY = "";
let total = 0;
export let GRANDMA_LOOP_SECONDS = 0;

const rectDist = (px, py, o) => Math.hypot(
  Math.max(o.x - px, 0, px - (o.x + o.w)),
  Math.max(o.y - py, 0, py - (o.y + o.h)));

function buildRoute(objects) {
  const solids = objects.filter((o) => o.solid);
  // Stops follow the authoritative (possibly editor-published) map:
  // the rest stop sits on the bench nearest the pond, facing it; if
  // the pond/bench was moved or deleted she rests by what exists.
  const stops = STOPS.map((st) => [...st]);
  const pond = objects.find((o) => o.type === 18);
  if (pond) {
    const pcx = pond.x + pond.w / 2, pcy = pond.y + pond.h / 2;
    let bench = null, bd = Infinity;
    for (const o of objects) {
      if (o.type !== 19) continue;
      const d = Math.hypot(o.x + o.w / 2 - pcx, o.y + o.h / 2 - pcy);
      if (d < bd) { bd = d; bench = o; }
    }
    const rest = stops.find((st) => st[2] === 'rest');
    if (rest && bench && bd < 6) {
      rest[0] = bench.x + bench.w / 2;
      rest[1] = bench.y + bench.h / 2;
      const dx = pcx - rest[0], dy = pcy - rest[1];
      rest[4] = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 3 : 2) : (dy > 0 ? 0 : 1);
    } else if (rest) {
      rest[0] = pcx; rest[1] = pond.y + pond.h + 1.2; rest[4] = 1;
    }
  }
  const clearAt = (x, y) => {
    let m = Infinity;
    for (const o of solids) { const d = rectDist(x, y, o); if (d < m) m = d; }
    return m;
  };
  const blocked = new Uint8Array(GW * GH);
  for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++)
    if (clearAt(gx * CELL + CELL / 2, gy * CELL + CELL / 2) < BODY_CLEAR)
      blocked[gy * GW + gx] = 1;
  const cellOf = (x, y) => [Math.min(GW - 1, Math.max(0, Math.floor(x / CELL))),
    Math.min(GH - 1, Math.max(0, Math.floor(y / CELL)))];
  const nearestFree = (x, y) => {
    let [cx, cy] = cellOf(x, y);
    if (!blocked[cy * GW + cx]) return [cx, cy];
    for (let r = 1; r < 12; r++)
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const nx = cx + dx, ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
        if (!blocked[ny * GW + nx]) return [nx, ny];
      }
    return [cx, cy];
  };
  // BFS shortest path between two world points -> world polyline.
  const bfsPath = (ax, ay, bx, by) => {
    const [sx, sy] = nearestFree(ax, ay);
    const [tx, ty] = nearestFree(bx, by);
    const prev = new Int32Array(GW * GH).fill(-2);
    prev[sy * GW + sx] = -1;
    const q = [[sx, sy]];
    for (let head = 0; head < q.length; head++) {
      const [x, y] = q[head];
      if (x === tx && y === ty) break;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= GW || ny >= GH) continue;
        if (blocked[ny * GW + nx] || prev[ny * GW + nx] !== -2) continue;
        prev[ny * GW + nx] = y * GW + x;
        q.push([nx, ny]);
      }
    }
    if (prev[ty * GW + tx] === -2) return [[ax, ay], [ax, ay]]; // sealed by an edited map: stay put, never clip through
    const cells = [];
    for (let cur = ty * GW + tx; cur !== -1; cur = prev[cur])
      cells.push([cur % GW, Math.floor(cur / GW)]);
    cells.reverse();
    const pts = [[ax, ay],
      ...cells.map(([gx, gy]) => [gx * CELL + CELL / 2, gy * CELL + CELL / 2]),
      [bx, by]];
    // String-pull: skip ahead while the straight segment stays clear.
    const segClear = (p, q2) => {
      const d = Math.hypot(q2[0] - p[0], q2[1] - p[1]);
      const steps = Math.max(1, Math.ceil(d / 0.05));
      for (let i = 0; i <= steps; i++) {
        const x = p[0] + (q2[0] - p[0]) * i / steps;
        const y = p[1] + (q2[1] - p[1]) * i / steps;
        if (clearAt(x, y) < SEG_CLEAR) return false;
      }
      return true;
    };
    const out = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
      let j = pts.length - 1;
      while (j > i + 1 && !segClear(pts[i], pts[j])) j--;
      out.push(pts[j]);
      i = j;
    }
    return out;
  };

  // Snap every stop out of any solid the editor may have moved onto
  // it, so task positions are always standable on the current map.
  for (const st of stops) {
    if (st[2] === 'rest') continue; // bench seat itself is the point
    const [gx, gy] = nearestFree(st[0], st[1]);
    st[0] = gx * CELL + CELL / 2;
    st[1] = gy * CELL + CELL / 2;
  }
  SEGMENTS = [];
  total = 0;
  for (let i = 0; i < stops.length; i++) {
    const from = stops[(i + stops.length - 1) % stops.length];
    const to = stops[i];
    const path = bfsPath(from[0], from[1], to[0], to[1]);
    let dist = 0;
    const cum = [0];
    for (let k = 1; k < path.length; k++) {
      dist += Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]);
      cum.push(dist);
    }
    const walkDur = dist / SPEED;
    SEGMENTS.push({ kind: 'walk', from, to, path, cum, start: total, dur: walkDur, dist });
    total += walkDur;
    SEGMENTS.push({ kind: to[2], from: to, to, start: total, dur: to[3], dist: 0 });
    total += to[3];
  }
  GRANDMA_LOOP_SECONDS = total;
}

export function initGrandma(objects) {
  if (objects && objects.length) {
    // Rebuild whenever the authoritative map changes (published edit).
    const key = objects.length + ':' + objects.reduce(
      (a, o) => a + o.type * 131 + o.x * 17 + o.y * 7 + o.w * 3 + o.h, 0).toFixed(2);
    if (!SEGMENTS || key !== SEGMENTS_KEY) {
      SEGMENTS_KEY = key;
      buildRoute(objects);
    }
  }
  return !!SEGMENTS;
}
// Route introspection for QA: stops + planned polylines.
export function grandmaRoute(objects) {
  initGrandma(objects);
  return SEGMENTS ? SEGMENTS.filter((s) => s.kind === 'walk')
    .map((s) => ({ from: s.from, to: s.to, path: s.path, dist: s.dist })) : [];
}

// State at wall-clock second `nowSec` (Date.now()/1000). Same for all
// clients. `objects` (map objects from the Blood core) is needed once
// to plan the route. Returns peer-shaped object for the renderer.
export function grandmaState(nowSec, objects) {
  initGrandma(objects);
  if (!SEGMENTS) { // map not loaded yet: stand at the first stop
    const s = STOPS[0];
    return { x: s[0], y: s[1], dir: s[4], moving: false, sitting: false,
      task: 'sweep', walk: 0, taskT: 0, name: 'Grandma Rose',
      title: '\u{1F9F9}', status: 0, npc: true };
  }
  let t = nowSec % total;
  if (t < 0) t += total;
  let seg = SEGMENTS[SEGMENTS.length - 1];
  for (const s of SEGMENTS) {
    if (t >= s.start && t < s.start + s.dur) { seg = s; break; }
  }
  const local = t - seg.start;
  if (seg.kind === 'walk') {
    const k = seg.dur > 0 ? local / seg.dur : 1;
    // ease in/out at both ends so she does not start/stop abruptly
    const e = k < 0.08 ? k * k / 0.08 * 0.5 + k * 0.5
      : k > 0.92 ? 1 - (1 - k) * (1 - k) / 0.08 * 0.5 - (1 - k) * 0.5
      : k;
    const target = e * seg.dist;
    let idx = 1;
    while (idx < seg.cum.length - 1 && seg.cum[idx] < target) idx++;
    const segLen = seg.cum[idx] - seg.cum[idx - 1] || 1;
    const f = Math.min(1, Math.max(0, (target - seg.cum[idx - 1]) / segLen));
    const [ax, ay] = seg.path[idx - 1], [bx, by] = seg.path[idx];
    const x = ax + (bx - ax) * f, y = ay + (by - ay) * f;
    const vx = bx - ax, vy = by - ay;
    const dir = Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? 3 : 2) : (vy > 0 ? 0 : 1);
    return {
      x, y, dir, moving: true, sitting: false, task: 'walk',
      walk: target * 2.4, taskT: local,
      name: 'Grandma Rose', title: '\u{1F9F9}', status: 0, npc: true,
    };
  }
  return {
    x: seg.to[0], y: seg.to[1], dir: seg.to[4], moving: false,
    sitting: seg.kind === 'rest', task: seg.kind,
    walk: 0, taskT: local,
    name: 'Grandma Rose',
    title: seg.kind === 'sweep' ? '\u{1F9F9}'
      : seg.kind === 'dust' ? '\u2728' : '\u2615',
    status: 0, npc: true,
  };
}
