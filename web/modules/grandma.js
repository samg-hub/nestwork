// Grandma Rose — ambient cleaning NPC. Deterministic schedule from
// wall-clock time, so every client sees her in the same place doing
// the same task without any server state. She never blocks players
// (not part of collision/proximity), she just tidies the office:
// sweeps, dusts shelves and desks, rests by the pond, wanders on.
//
// Route stops: [x, y, task, seconds, facingDir]
// task: 'sweep' | 'dust' | 'rest' (dir 0 south 1 north 2 west 3 east)
const STOPS = [
  [12.0, 44.0, 'sweep', 8, 0],   // lobby marble
  [18.5, 37.5, 'dust', 7, 1],    // lobby plants / welcome desk
  [25.5, 28.0, 'sweep', 6, 3],   // corridor to terrace
  [35.5, 41.15, 'rest', 10, 1],  // bench by the pond, watching koi
  [42.5, 44.5, 'sweep', 7, 2],   // terrace deck
  [25.5, 28.0, 'sweep', 5, 2],   // corridor back
  [26.0, 20.5, 'dust', 8, 0],    // lounge shelves
  [42.0, 17.5, 'sweep', 8, 0],   // cafe floor
  [36.5, 12.5, 'sweep', 5, 3],   // corridor
  [39.0, 7.5, 'dust', 8, 1],     // workspace desks
  [22.0, 7.0, 'dust', 9, 1],     // library shelves
  [8.0, 20.0, 'sweep', 8, 0],    // game room
  [15.5, 28.0, 'sweep', 5, 0],   // corridor down to lobby
];
const SPEED = 1.15; // tiles per second, unhurried

// Precompute timeline segments: walk to stop, then do its task.
const SEGMENTS = [];
let total = 0;
for (let i = 0; i < STOPS.length; i++) {
  const from = STOPS[(i + STOPS.length - 1) % STOPS.length];
  const to = STOPS[i];
  const dist = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const walkDur = dist / SPEED;
  SEGMENTS.push({ kind: 'walk', from, to, start: total, dur: walkDur, dist });
  total += walkDur;
  SEGMENTS.push({ kind: to[2], from: to, to, start: total, dur: to[3], dist: 0 });
  total += to[3];
}
export const GRANDMA_LOOP_SECONDS = total;

// State at wall-clock second `nowSec` (Date.now()/1000). Same for all
// clients. Returns peer-shaped object for the renderer + label.
export function grandmaState(nowSec) {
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
    const e = k < 0.12 ? (k * k) / 0.12 * 0.5 + k * 0.5
      : k > 0.88 ? 1 - ((1 - k) * (1 - k)) / 0.12 * 0.5 - (1 - k) * 0.5
      : k;
    const x = seg.from[0] + (seg.to[0] - seg.from[0]) * e;
    const y = seg.from[1] + (seg.to[1] - seg.from[1]) * e;
    const vx = seg.to[0] - seg.from[0], vy = seg.to[1] - seg.from[1];
    const dir = Math.abs(vx) > Math.abs(vy) ? (vx > 0 ? 3 : 2) : (vy > 0 ? 0 : 1);
    return {
      x, y, dir, moving: true, sitting: false, task: 'walk',
      walk: local * SPEED * 2.4, taskT: local,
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
