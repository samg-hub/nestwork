// Nestwork — shared map art resolution. Single source of truth for
// WHICH atlas sprite each map component uses and WHERE it is drawn,
// used by BOTH the game renderer (renderer.js, WebGL2) and the map
// editor (edit-map.js, Canvas2D) so the editor shows every component
// with its real in-game picture, size, flip, rotation and tint.
// Atlas painting itself lives in atlas.js (buildAtlas).

export const MAP_W = 64, MAP_H = 50;

// Floor-painting rect per zone id [x, y, w, h] in tiles. Zone rects
// from the core stop one tile short of the walls/partitions between
// rooms, which left a beige corridor strip showing between every
// room floor and its wall. These rects extend each room floor flush
// to its wall/partition centreline (and under the perimeter walls),
// so floors meet walls with no gap strip anywhere. The only true
// corridor floor left is the west hall south of the focus rooms.
// Gameplay zones (zone_at in the core) are unchanged. Verified by
// tools/qa-wall-gaps.mjs (whole-map sweep, zero gap tiles).
export const FLOOR_RECT = [
  [0, 28, 26, 22],   // 0 lobby: west to perimeter, east to terrace partition x26, north to y28 separator
  [49, 0, 15, 12],   // 1 meeting
  [37, 12, 12, 16],  // 2 cafe
  [0, 0, 7, 8],      // 3 focus A
  [7, 0, 7, 8],      // 4 focus B (west strip x7 is B side of the A/B wall)
  [30, 0, 19, 12],   // 5 open work (east strip x48 up to meeting wall)
  [41, 21, 8, 6],    // 6 cafe private corner (inside cafe)
  null,              // 7 corridor remainder
  [14, 0, 16, 12],   // 8 library (west x14, east x29 up to partitions)
  [0, 12, 15, 16],   // 9 game room
  [26, 28, 23, 22],  // 10 terrace (east x48 up to focus C wall)
  [49, 12, 15, 16],  // 11 studio
  [49, 28, 15, 22],  // 12 focus C
  [15, 12, 22, 16],  // 13 lounge (west x15, east x36 up to partitions)
];

// ---- zone styles v2 (ids per CONTRACT-V2) ----
// floors: candidate atlas names, first existing wins; tint multiplies the
// floor sprite so new zones stay distinct even on the v1 atlas.
export const ZONE_STYLE = [
  { floors: ['floor_lobby', 'floor_wood'], tint: [1.05, 1.03, 0.99], inlay: [0.90, 0.70, 0.30], light: [1.0, 0.82, 0.55], lightA: 0.09, span: 2 }, // 0 lobby (marble, gold inlay, warm light)
  { floors: ['floor_meeting', 'floor_carpet'], tint: [0.95, 1.02, 1.0], inlay: [0.55, 0.85, 0.78], light: [0.75, 0.95, 0.90], lightA: 0.06, span: 2 }, // 1 meeting
  { floors: ['floor_cafe'], tint: [1.0, 0.99, 0.96], inlay: [0.78, 0.42, 0.26], light: [1.0, 0.74, 0.46], lightA: 0.08, span: 1 }, // 2 cafe
  { floors: ['floor_focus', 'floor_carpet'], tint: [1.0, 0.98, 1.03], inlay: [0.78, 0.72, 0.95], light: [0.82, 0.78, 1.0], lightA: 0.05, span: 2 }, // 3 focus A
  { floors: ['floor_focus2', 'floor_focus', 'floor_carpet'], tint: [0.97, 1.02, 0.98], inlay: [0.65, 0.88, 0.72], light: [0.78, 0.95, 0.82], lightA: 0.05, span: 2 }, // 4 focus B
  { floors: ['floor_work', 'floor_open', 'floor_carpet'], tint: [1.0, 1.0, 1.02], inlay: [0.62, 0.74, 0.92], light: [0.85, 0.90, 1.0], lightA: 0.05, span: 2 }, // 5 open work
  { floors: ['floor_cafe_nook', 'floor_wood', 'floor_cafe'], tint: [1.04, 0.94, 0.84], inlay: [0.85, 0.62, 0.40], light: [1.0, 0.72, 0.44], lightA: 0.09, span: 2 }, // 6 cafe nook (private)
  { floors: ['floor_stone', 'floor_wood'], tint: [0.96, 0.95, 0.94], inlay: [0.6, 0.55, 0.45], light: [1.0, 0.85, 0.62], lightA: 0.03, span: 2 }, // 7 corridor
  { floors: ['floor_library', 'floor_wood'], tint: [0.88, 0.74, 0.58], inlay: [0.72, 0.52, 0.30], light: [1.0, 0.76, 0.48], lightA: 0.08, span: 2 }, // 8 library
  { floors: ['floor_game', 'floor_carpet'], tint: [0.82, 0.78, 1.08], inlay: [0.95, 0.55, 0.85], light: [0.85, 0.65, 1.0], lightA: 0.07, span: 2 }, // 9 game room
  { floors: ['floor_terrace', 'floor_grass', 'floor_stone'], tint: [0.72, 0.95, 0.66], inlay: [0.55, 0.80, 0.50], light: [1.0, 0.92, 0.66], lightA: 0.06, span: 2 }, // 10 terrace
  { floors: ['floor_studio', 'floor_carpet'], tint: [0.90, 0.98, 1.06], inlay: [0.50, 0.85, 0.95], light: [0.80, 0.92, 1.0], lightA: 0.06, span: 2 }, // 11 studio (private)
  { floors: ['floor_focus3', 'floor_focus2', 'floor_focus', 'floor_carpet'], tint: [0.94, 0.90, 1.04], inlay: [0.70, 0.66, 0.98], light: [0.80, 0.76, 1.0], lightA: 0.05, span: 2 }, // 12 focus C (private)
  { floors: ['floor_lounge', 'floor_wood'], tint: [1.05, 0.92, 0.80], inlay: [0.90, 0.58, 0.38], light: [1.0, 0.74, 0.50], lightA: 0.08, span: 2 }, // 13 lounge
];

// ---- object sprites: type -> [candidate names, extra height, width scale]
export const OBJ_SPRITE = {
  1: [['desk', 'desk2'], 0.55, 1.05], 2: [['chair', 'chair2'], 0.45, 1.10],
  3: [['plant', 'plant2'], 0.90, 1.15], 4: [['sofa', 'sofa2'], 0.38, 1.03],
  5: [['meeting_table'], 0.60, 1.02], 6: [['whiteboard'], 1.35, 1.00],
  7: [['notice'], 1.20, 1.00], 8: [['coffee'], 0.95, 1.10],
  10: [['bookshelf'], 1.55, 1.02], 11: [['lamp'], 1.65, 1.15],
  12: [['counter'], 1.00, 1.02],
  14: [['stool', 'stool2'], 0.42, 1.10], 15: [['partition'], 1.15, 1.02],
  17: [['tree', 'tree2', 'tree3'], 1.70, 1.30],                // tree
  18: [['pond'], 0.0, 1.0],                                    // pond (flat)
  19: [['bench', 'bench2'], 0.40, 1.05],                       // bench
  20: [['arcade', 'arcade2'], 1.15, 1.10],                     // arcade
  21: [['game_table', 'games_table'], 0.55, 1.02],             // game_table
  22: [['piano'], 0.75, 1.05],                                 // piano
  23: [['fountain'], 0.85, 1.05],                              // fountain
  24: [['window', 'window2'], 1.00, 1.00],                     // window
  25: [['fireplace'], 1.00, 1.02],                             // fireplace
  26: [['beanbag', 'beanbag2', 'beanbag3'], 0.32, 1.12],       // beanbag
  27: [['pingpong', 'ping_pong'], 0.55, 1.02],                 // pingpong
  28: [['umbrella', 'umbrella2'], 1.45, 1.25],                 // umbrella
  29: [['flowerbed', 'flowerbed2'], 0.35, 1.05],               // flowerbed
  30: [['taskboard', 'task_board'], 1.35, 1.00],               // taskboard
  31: [['calendar'], 1.15, 1.00],                              // calendar
  32: [['plant_large', 'plant2', 'plant'], 1.35, 1.20],        // plant_large
  33: [['rug_round'], 0.0, 1.0],                               // rug_round (flat)
  34: [['path_stone', 'stone_path'], 0.0, 1.0],                // path_stone (flat)
};
// Zone-aware lobby variants: preferred when the object centre is in
// zone 0 (lobby) and the atlas has the sprite; otherwise the base
// OBJ_SPRITE name is used. Type 4 is width-dependent (see
// lobbySpriteName); types 2 (chair) and 29 (flowerbed) deliberately
// keep their base sprite in the lobby.
export const LOBBY_SPRITE = {
  3: 'plant_lobby', 5: 'round_table_lobby', 11: 'lamp_lobby',
  12: 'counter_lobby', 19: 'bench_lobby', 23: 'fountain_lobby',
  24: 'window_arch_lobby', 32: 'plant_large_lobby',
  33: 'rug_round_lobby', // flat; handled in the flat-object pass
};
export const FLAT_TYPES = { 9: 1, 16: 1, 18: 1, 33: 1, 34: 1 }; // drawn under everything
export const STATUS_COLOR = [[0.24, 0.86, 0.52], [0.63, 0.42, 1.0], [1.0, 0.35, 0.35]];
export const SWAY = { 3: 0.030, 17: 0.020, 28: 0.015, 32: 0.035 }; // type -> sway rad

// Per-room furniture tint (multiplies seat/desk sprites) and floor
// warmth at night, so each room keeps its identity after dark and
// identical furniture stops reading as copy-paste. Index = zone id.
export const ZONE_TINT = [
  [1.06, 1.0, 0.94], [0.96, 1.04, 1.02], [1.08, 0.96, 0.86], [1.0, 0.96, 1.10],
  [0.94, 1.06, 0.96], [0.96, 1.0, 1.10], [1.10, 0.94, 0.82], [1, 1, 1],
  [1.08, 0.94, 0.80], [1.04, 0.90, 1.12], [1.02, 1.04, 0.92], [0.94, 1.02, 1.10],
  [1.06, 0.94, 1.04], [1.10, 0.94, 0.84],
];

// light comes from floor/desk lamps, fireplace and windows.
// Wall decor on north walls: [sprite, x, y, w, h]. Paintings/clock
// existed in the atlas but were never drawn.
export const DECOR = [
  ['wall_clock', 50.0, 0.8, 1.1, 1.2], // meeting
  ['wall_clock', 34.2, 12.7, 1.1, 1.2], // lounge
];

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
export const frac = (v) => v - Math.floor(v);
export const hash2 = (x, y) => {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  n ^= n >>> 16; n = Math.imul(n, 0x85ebca6b);
  n ^= n >>> 13; n = Math.imul(n, 0xc2b2ae35);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
};
export const hash1 = (i) => hash2(i * 17 + 3, i * 131 + 7);

// ---- zone grid (smallest overlapping floor rect wins; 7=corridor) ----
export function buildZoneGrid(zones) {
  const grid = new Int8Array(MAP_W * MAP_H);
  grid.fill(7);
  for (let zy = 0; zy < MAP_H; zy++) for (let zx = 0; zx < MAP_W; zx++) {
    let best = 7, area = Infinity;
    for (const z of zones) {
      const fr = FLOOR_RECT[clamp(z.id | 0, 0, 13)];
      const rx = fr ? fr[0] : z.x, ry = fr ? fr[1] : z.y;
      const rw = fr ? fr[2] : z.w, rh = fr ? fr[3] : z.h;
      if (zx + 0.5 >= rx && zx + 0.5 < rx + rw && zy + 0.5 >= ry && zy + 0.5 < ry + rh) {
        const a = rw * rh;
        if (a <= area) { area = a; best = clamp(z.id | 0, 0, 13); }
      }
    }
    grid[zy * MAP_W + zx] = best;
  }
  return grid;
}
export function zoneIdAt(grid, x, y) {
  const cx = clamp(Math.floor(x), 0, MAP_W - 1);
  const cy = clamp(Math.floor(y), 0, MAP_H - 1);
  return grid[cy * MAP_W + cx];
}
export function floorRegion(zid, regions) {
  for (const n of ZONE_STYLE[zid].floors) if (regions[n]) return regions[n];
  return regions.floor_wood || regions.white;
}
// One floor tile exactly as the game paints it (day phase): region,
// sub-UV window [u0,v0,u1,v1] and tint.
export function floorTile(grid, tx, ty, regions) {
  const zid = grid[ty * MAP_W + tx];
  const st = ZONE_STYLE[zid], reg = floorRegion(zid, regions);
  const t = 0.985 + hash2(tx, ty) * 0.03;
  let tr = t * st.tint[0], tg = t * st.tint[1], tb = t * st.tint[2];
  if (zid === 9 && ((tx + ty) & 1)) { tr *= 1.10; tg *= 0.94; tb *= 1.12; }
  if (zid === 8 && (ty & 1)) { tr *= 0.96; tg *= 0.95; }
  const span = st.span;
  const du = (reg.u1 - reg.u0) / span, dv = (reg.v1 - reg.v0) / span;
  const u0 = reg.u0 + (tx % span) * du, v0 = reg.v0 + (ty % span) * dv;
  return { zid, reg, uv: [u0, v0, u0 + du, v0 + dv], tint: [tr, tg, tb] };
}

// Editor colour override -> multiply tint (game honours it too, so
// what the editor shows is what players see).
function colorTint(o) {
  if (!o.color || typeof o.color !== 'string') return null;
  const m = /^#?([0-9a-f]{6})$/i.exec(o.color.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
function applyColor(o, tint) {
  const ct = colorTint(o);
  if (!ct) return tint;
  const base = tint || [1, 1, 1];
  return [base[0] * ct[0], base[1] * ct[1], base[2] * ct[2]];
}

// Lobby variant name for an object whose centre is in zone 0, else null.
export function lobbySpriteName(o, grid) {
  if (zoneIdAt(grid, o.x + o.w / 2, o.y + o.h / 2) !== 0) return null;
  if (o.type === 4) return Math.max(o.w, o.h) >= 1.9 ? 'sofa_lobby' : 'armchair_lobby';
  return LOBBY_SPRITE[o.type] || null;
}

// Facing of a seat, mirroring Blood's seat_dir: toward the nearest
// table/counter (gap <= 0.85) or pond/fountain/fireplace (<= 1.8),
// dominant axis (0 south, 1 north, 2 west, 3 east).
export function seatFacing(o, objects) {
  let best = 1e9, dir = -1;
  for (const t of objects) {
    const isTable = t.type === 1 || t.type === 5 || t.type === 12 ||
      t.type === 21 || t.type === 27;
    const isFeature = t.type === 18 || t.type === 23 || t.type === 25;
    if (!isTable && !isFeature) continue;
    const gx = Math.max(t.x - (o.x + o.w), o.x - (t.x + t.w), 0);
    const gy = Math.max(t.y - (o.y + o.h), o.y - (t.y + t.h), 0);
    const gap = Math.hypot(gx, gy);
    if (gap > (isFeature ? 1.8 : 0.85) || gap >= best) continue;
    const dx = (t.x + t.w / 2) - (o.x + o.w / 2);
    const dy = (t.y + t.h / 2) - (o.y + o.h / 2);
    const cand = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 2 : 3) : (dy < 0 ? 1 : 0);
    if ((o.w > o.h * 1.4 && cand >= 2) || (o.h > o.w * 1.4 && cand < 2)) continue;
    best = gap;
    dir = cand;
  }
  if (dir >= 0) return dir;
  if (o.h > o.w * 1.4) return o.x + o.w / 2 < 32 ? 3 : 2;
  return 0;
}

// Resolve a non-flat, non-wall object to its real sprite + draw rect
// (world tiles, bottom-anchored like the game). Returns null when the
// type has no sprite art (caller reports / falls back).
export function objectSprite(o, objects, regions, grid) {
  const raw = OBJ_SPRITE[o.type];
  const names = raw ? raw[0].filter((n) => regions[n]) : [];
  const lobbyName = lobbySpriteName(o, grid);
  const useLobby = !!(lobbyName && regions[lobbyName]);
  if (!names.length && !useLobby) return null;
  const spec = names.length ? { names, extraH: raw[1], wScale: raw[2] } : null;
  const hv = hash2(Math.round(o.x * 13 + o.y * 7), Math.round(o.y * 11 - o.x * 5));
  let name = useLobby ? lobbyName
    : spec.names[Math.min(spec.names.length - 1, (hv * spec.names.length) | 0)];
  let flip = false, rot = 0, tint = null;
  const zid = zoneIdAt(grid, o.x + o.w / 2, o.y + o.h / 2);
  if (o.type === 1 || o.type === 2 || o.type === 4 || o.type === 14 ||
      o.type === 26) tint = ZONE_TINT[zid];
  if ((o.type === 3 || o.type === 17 || o.type === 22 || o.type === 32) && hv > 0.5)
    flip = true;
  const jitter = (hv - 0.5) * 2;
  if (o.type === 2) rot = jitter * 0.045;
  else if (o.type === 14) rot = jitter * 0.06;
  else if (o.type === 26) rot = jitter * 0.11;
  else if (o.type === 4 && Math.max(o.w, o.h) < 1.9) rot = jitter * 0.028;
  if (!useLobby && o.type === 5 && o.w < 2.3 && regions.round_table) name = 'round_table';
  // --- orientation views: front / back / side by facing ---
  if (objects && (o.type === 2 || o.type === 4 || o.type === 19)) {
    const dir = seatFacing(o, objects);
    const variant = hv > 0.5 ? '2' : '';
    if (o.type === 2) {
      if (dir === 0 && regions.chair_front) name = 'chair_front';
      else if (dir === 2 || dir === 3) {
        if (regions['chair_side' + variant]) name = 'chair_side' + variant;
        flip = dir === 2;
      }
    } else if (o.type === 4 && Math.max(o.w, o.h) >= 1.9) {
      if (o.h > o.w) {
        const side = useLobby ? 'sofa_side' : 'sofa_side' + variant;
        if (regions[side]) name = side;
        flip = dir === 2;
      } else if (dir === 1) {
        const back = useLobby ? 'sofa_back_lobby' : 'sofa_back' + variant;
        if (regions[back]) name = back;
      } else if (useLobby) name = 'sofa_lobby';
      else name = 'sofa' + variant;
      if (hv > 0.72 && dir !== 2 && dir !== 3) flip = true;
    } else if (o.type === 4) {
      if (dir === 1) {
        const back = useLobby ? 'armchair_back_lobby' : 'armchair_back';
        if (regions[back]) name = back;
      } else if (dir === 2 || dir === 3) {
        const side = useLobby ? 'armchair_side_lobby' : 'armchair_side';
        if (regions[side]) name = side;
        flip = dir === 2;
      } else if (useLobby) name = 'armchair_lobby';
      else if (regions.armchair) name = 'armchair';
    } else if (o.type === 19) {
      if (o.h > o.w) {
        if (regions.bench_side) name = 'bench_side';
        flip = dir === 2;
      } else if (dir === 1 && regions.bench_back) name = 'bench_back';
      else if (useLobby) name = 'bench_lobby';
    }
  }
  // Desk seen from behind when its chair sits on the north side.
  if (o.type === 1 && objects) {
    for (const t of objects) {
      if (t.type === 2 && t.y + t.h <= o.y + 0.35 && t.y + t.h > o.y - 1.4 &&
          t.x + t.w > o.x && t.x < o.x + o.w) {
        const back = 'desk_back' + (hv > 0.5 ? '2' : '');
        if (regions[back]) name = back;
        break;
      }
    }
    if (name === 'desk' || name === 'desk2') flip = hv > 0.66;
  }
  const reg = regions[name] || regions[spec ? spec.names[0] : name];
  if (!reg) return null;
  if (!regions[name]) name = spec.names[0];
  const wScale = spec ? spec.wScale : raw ? raw[2] : 1;
  const extraH = spec ? spec.extraH : raw ? raw[1] : 0;
  let dw = Math.max(o.w, 0.3) * wScale;
  let dh = clamp(dw * reg.aspect, Math.max(o.h * 0.80, 0.3), o.h + extraH);
  // Furniture scale audit vs avatar: uniform per-type shrink anchored
  // bottom-centre; collision rects unchanged.
  const FURN_SCALE = { 1: 0.92, 2: 0.94, 3: 0.90, 5: 0.86, 8: 0.82,
    10: 0.92, 12: 0.86, 14: 0.94, 19: 0.90, 20: 0.94, 21: 0.88,
    22: 0.88, 23: 0.84, 25: 0.88, 26: 0.80, 27: 0.92, 17: 0.94,
    28: 1.08, 32: 0.86 };
  let furnScale = FURN_SCALE[o.type] || 1;
  if (o.type === 4) furnScale = Math.max(o.w, o.h) >= 1.9 ? 0.90 : 0.82;
  if (o.type === 5 && o.w > 3) furnScale = 0.94;
  dw *= furnScale; dh *= furnScale;
  if (o.flip) flip = !flip;
  tint = applyColor(o, tint);
  // Vertical sofa/bench: the profile sprite spans the whole rect.
  if ((o.type === 4 || o.type === 19) && o.h > o.w * 1.4) {
    dw = o.w * 1.08; dh = o.h * 1.0;
    return { name, reg, x: o.x + o.w / 2 - dw / 2, y: o.y + o.h - dh,
      w: dw, h: dh, flip, rot, tint };
  }
  if (o.type === 24 && o.h > o.w) { dw = o.w * 2.4; dh = o.h * 0.92; }
  if (o.type === 24 && o.y > 48) dh = Math.min(dh, 1.15);
  let y = o.y + o.h - dh;
  if (o.type === 2 && hv > 0.78) y += 0.13;
  else if (o.type === 2 && hv < 0.14) y -= 0.07;
  return { name, reg, x: o.x + o.w / 2 - dw / 2, y, w: dw, h: dh, flip, rot, tint };
}

// Flat ground objects (rug, doorway, pond, round rug, path stone).
export function flatSprite(o, regions, grid) {
  let name = null, alpha = 0.98;
  if (o.type === 9) {
    const zid = zoneIdAt(grid, o.x + o.w / 2, o.y + o.h / 2);
    name = { 0: 'rug_lobby', 1: 'rug_meeting', 2: 'rug_cafe',
      3: 'rug_focus', 4: 'rug_focus', 6: 'rug_cafe', 8: 'rug_library',
      5: 'rug_work', 9: 'rug_game', 11: 'rug_studio', 12: 'rug_focus',
      13: 'rug_lounge' }[zid]
      || (hash2(Math.round(o.x * 4), Math.round(o.y * 4)) > 0.5 ? 'rug2' : 'rug');
    alpha = 0.97;
  } else if (o.type === 16) {
    name = o.w >= o.h ? 'door_mat' : 'door_mat_v';
    alpha = 0.97;
  } else if (o.type === 33) {
    const lobbyName = lobbySpriteName(o, grid);
    name = (lobbyName && regions[lobbyName]) ? lobbyName
      : (regions.rug_round2 && hash2(Math.round(o.x * 4), Math.round(o.y * 4)) > 0.5
        ? 'rug_round2' : 'rug_round');
  } else if (o.type === 18) name = 'pond';
  else if (o.type === 34) name = 'path_stone';
  else return null;
  const reg = regions[name];
  if (!reg) return null;
  return { name, reg, x: o.x, y: o.y, w: o.w, h: o.h,
    flip: !!o.flip, rot: 0, tint: applyColor(o, null), alpha };
}

// Wall segment (type 0) as the game draws it: front face + top cap
// (+ windows punched into long north walls, AO at the foot). Returns
// a list of quads {name, reg, x, y, w, h, tint, alpha}.
export function wallQuads(o, objects, regions) {
  const { x, y, w, h } = o;
  const base = y + h;
  const quads = [];
  const push = (name, qx, qy, qw, qh, tint, alpha) => {
    if (regions[name]) quads.push({ name, reg: regions[name], x: qx, y: qy,
      w: qw, h: qh, tint: applyColor(o, tint), alpha, flip: false, rot: 0 });
  };
  if (w >= h) {
    const wallH = 1.08, capH = 0.30, top = base - wallH;
    for (let tx = x; tx < x + w - 0.001; tx += 2) {
      const tw = Math.min(2, x + w - tx);
      push('wall_front', tx, top + capH, tw + 0.012, wallH - capH, [1, 0.99, 0.96], 1);
      push('wall_top', tx, top, tw + 0.012, capH, [1.02, 1.0, 0.97], 1);
    }
    push('white', x, base - 0.045, w, 0.045, [0.32, 0.24, 0.16], 0.35);
    push('disc', x - 0.05, base, w + 0.10, 0.42, [0.16, 0.11, 0.07], 0.20);
    push('white', x, base, w, 0.16, [0.16, 0.11, 0.07], 0.22);
    if (y < 1.0 && w >= 7 && regions.window) {
      for (let wx = x + 1.6; wx + 1.7 < x + w - 0.6; wx += 5.6) {
        let blocked = false;
        for (const ob of objects || []) {
          if ((ob.type === 6 || ob.type === 7 || ob.type === 10 || ob.type === 13 || ob.type === 24 || ob.type === 30) &&
              ob.y < 2.4 && ob.x < wx + 1.7 && ob.x + ob.w > wx) { blocked = true; break; }
        }
        if (!blocked) push('window', wx, top + 0.10, 1.7, 0.92, [1, 1, 1], 0.98);
      }
    }
  } else {
    const top = y - 0.55;
    push('wall_front', x, top, w, base - top, [0.94, 0.92, 0.89], 1);
    for (let ty = top + 2; ty < base - 0.4; ty += 2)
      push('white', x + 0.06, ty, w - 0.12, 0.035, [0.55, 0.44, 0.32], 0.22);
    push('wall_top', x - 0.03, top, w + 0.06, 0.30, [1.02, 1.0, 0.97], 1);
    push('white', x, top + 0.30, 0.055, base - top - 0.30, [0.45, 0.36, 0.26], 0.30);
    push('white', x + w - 0.055, top + 0.30, 0.055, base - top - 0.30, [1, 0.98, 0.92], 0.35);
  }
  return quads;
}

// Every quad that makes up one component's real picture (1 for most,
// several for walls). Empty array = no real art for this type.
export function componentQuads(o, objects, regions, grid) {
  if (o.type === 0) return wallQuads(o, objects, regions);
  if (FLAT_TYPES[o.type]) {
    const f = flatSprite(o, regions, grid);
    return f ? [f] : [];
  }
  const s = objectSprite(o, objects, regions, grid);
  return s ? [{ ...s, alpha: 1 }] : [];
}

// Representative real sprite name for a palette thumbnail of `type`.
export function typeThumbName(type, regions) {
  if (type === 0) return regions.wall_front ? 'wall_front' : null;
  const grid = new Int8Array(MAP_W * MAP_H).fill(7);
  const sample = { type, x: 30, y: 20, w: 2.4, h: 1.2, solid: 1, interact: 0 };
  if (type === 4) { sample.w = 3; sample.h = 1.1; }
  if (type === 9 || type === 33) { sample.w = 4; sample.h = 3; }
  if (type === 16) { sample.w = 4.2; sample.h = 1; }
  if (type === 18) { sample.w = 7; sample.h = 4; }
  const quads = componentQuads(sample, [sample], regions, grid);
  return quads.length ? quads[0].name : null;
}

// Audit: which of `types` have no real sprite art in this atlas?
export function typesWithoutArt(types, regions) {
  return types.filter((t) => !typeThumbName(t, regions));
}
