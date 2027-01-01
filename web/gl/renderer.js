// Nestwork — WebGL2 renderer v2. One dynamic quad batch sampling the
// procedural atlas from atlas.js, plus a second small texture atlas for
// customizable avatars from avatar.js (loaded dynamically; if absent the
// 8 built-in models are used). World units are tiles, map 64x50.
// Camera: smooth follow (view.follow or view.me), smooth zoom
// (setZoom / view.zoom). project()/unproject() map between world tiles
// and CSS pixels for DOM labels and click-to-go.
// Day cycle: view.dayPhase 0 day / 1 dusk / 2 night, cross-faded.
// Quality: view.quality 0 low / 1 balanced / 2 high (default high) plus
// an adaptive resolution governor for weak/software GPUs.
// Hot loop: pooled draw list, preallocated vertex buffer, deterministic
// hash-based particles — no per-frame allocation beyond tiny scratch.
import { buildAtlas } from './atlas.js';

const MAP_W = 64, MAP_H = 50;
// Floor-painting rect per zone id [x, y, w, h] in tiles. Zone rects
// from the core stop one tile short of the walls/partitions between
// rooms, which left a beige corridor strip showing between every
// room floor and its wall. These rects extend each room floor flush
// to its wall/partition centreline (and under the perimeter walls),
// so floors meet walls with no gap strip anywhere. The only true
// corridor floor left is the west hall south of the focus rooms.
// Gameplay zones (zone_at in the core) are unchanged. Verified by
// tools/qa-wall-gaps.mjs (whole-map sweep, zero gap tiles).
const FLOOR_RECT = [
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
const MAX_QUADS = 16384;
const FLOATS_PER_VERT = 8; // x, y, u, v, r, g, b, a
const TERRACE = { x: 26, y: 29, w: 22, h: 20 };

const VS = `#version 300 es
layout(location=0) in vec2 aPos;
layout(location=1) in vec2 aUv;
layout(location=2) in vec4 aColor;
uniform vec2 uRes;
out vec2 vUv;
out vec4 vColor;
void main() {
  vUv = aUv;
  vColor = aColor;
  gl_Position = vec4(aPos / uRes * 2.0 - 1.0, 0.0, 1.0);
  gl_Position.y = -gl_Position.y;
}`;
const FS = `#version 300 es
precision mediump float;
uniform sampler2D uTex;
in vec2 vUv;
in vec4 vColor;
out vec4 outColor;
void main() { outColor = texture(uTex, vUv) * vColor; }`;

// ---- zone styles v2 (ids per CONTRACT-V2) ----
// floors: candidate atlas names, first existing wins; tint multiplies the
// floor sprite so new zones stay distinct even on the v1 atlas.
const ZONE_STYLE = [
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
const OBJ_SPRITE = {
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
const LOBBY_SPRITE = {
  3: 'plant_lobby', 5: 'round_table_lobby', 11: 'lamp_lobby',
  12: 'counter_lobby', 19: 'bench_lobby', 23: 'fountain_lobby',
  24: 'window_arch_lobby', 32: 'plant_large_lobby',
  33: 'rug_round_lobby', // flat; handled in the flat-object pass
};
const FLAT_TYPES = { 9: 1, 16: 1, 18: 1, 33: 1, 34: 1 }; // drawn under everything
const SWAY = { 3: 0.030, 17: 0.020, 28: 0.015, 32: 0.035 }; // type -> sway rad
const STATUS_COLOR = [[0.24, 0.86, 0.52], [0.63, 0.42, 1.0], [1.0, 0.35, 0.35]];

// ---- day-cycle palettes: day / dusk / night ----
// shadowDx/Dy/Len: one coherent sun vector. Day sun is high (short
// shadows falling east-south-east), dusk sun is low in the west (long
// shadows stretching east), night shadows are soft and short under
// interior light. winPool/winTint: window light colour per phase;
// ceil: interior ceiling-light intensity (off by day, on at night).
const PHASES = [
  { amb: [1.0, 1.0, 1.0], backTop: [0.42, 0.54, 0.62], backBot: [0.24, 0.32, 0.36],
    glow: 0.35, pool: 0.55, shadowA: 0.30, shadowDx: 0.16, shadowDy: 0.10,
    shadowLen: 1.0, windowA: 0.10, ceil: 0.25,
    winPool: [0.82, 0.92, 1.0], winPoolA: 0.34, winTint: [0.75, 0.90, 1.0], winTintA: 0.16,
    dustA: 0.50, starA: 0.0, fireflyA: 0.0, sunA: 0.50, vig: 0.75 },
  { amb: [1.04, 0.83, 0.67], backTop: [0.40, 0.23, 0.30], backBot: [0.17, 0.11, 0.17],
    glow: 1.0, pool: 1.25, shadowA: 0.36, shadowDx: 0.52, shadowDy: 0.20,
    shadowLen: 1.85, windowA: 0.55, ceil: 0.85,
    winPool: [1.0, 0.62, 0.32], winPoolA: 0.50, winTint: [1.0, 0.58, 0.28], winTintA: 0.34,
    dustA: 0.85, starA: 0.25, fireflyA: 0.35, sunA: 0.85, vig: 1.0 },
  { amb: [0.44, 0.50, 0.68], backTop: [0.06, 0.08, 0.16], backBot: [0.03, 0.04, 0.08],
    glow: 1.7, pool: 1.9, shadowA: 0.17, shadowDx: 0.07, shadowDy: 0.05,
    shadowLen: 0.7, windowA: 0.95, ceil: 1.55,
    winPool: [0.55, 0.68, 1.0], winPoolA: 0.10, winTint: [0.10, 0.16, 0.38], winTintA: 0.52,
    dustA: 0.12, starA: 1.0, fireflyA: 1.0, sunA: 0.55, vig: 1.1 },
];

// Per-room furniture tint (multiplies seat/desk sprites) and floor
// warmth at night, so each room keeps its identity after dark and
// identical furniture stops reading as copy-paste. Index = zone id.
const ZONE_TINT = [
  [1.06, 1.0, 0.94], [0.96, 1.04, 1.02], [1.08, 0.96, 0.86], [1.0, 0.96, 1.10],
  [0.94, 1.06, 0.96], [0.96, 1.0, 1.10], [1.10, 0.94, 0.82], [1, 1, 1],
  [1.08, 0.94, 0.80], [1.04, 0.90, 1.12], [1.02, 1.04, 0.92], [0.94, 1.02, 1.10],
  [1.06, 0.94, 1.04], [1.10, 0.94, 0.84],
];
const ZONE_WARM = [0.55, 0.3, 0.85, 0.5, 0.5, 0.15, 0.85, 0.4, 0.8, 0.6, 0.2, 0.3, 0.7, 0.85];

// Ceiling pendant lights removed everywhere at Amir's order
// (2027-01-01): no hanging fixtures, no pendant pools. Interior
// light comes from floor/desk lamps, fireplace and windows.
// Wall decor on north walls: [sprite, x, y, w, h]. Paintings/clock
// existed in the atlas but were never drawn.
const DECOR = [
  ['wall_clock', 50.0, 0.8, 1.1, 1.2], // meeting
  ['wall_clock', 34.2, 12.7, 1.1, 1.2], // lounge
];
// Terrace string lights: spans between poles/trees [x1,y1,x2,y2].
const STRING_LIGHTS = [
  [27.5, 32.5, 35.5, 31.8], [35.5, 31.8, 44.5, 32.8],
  [27.5, 43.0, 35.5, 46.8], [41.0, 43.4, 46.5, 40.0],
];

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const frac = (v) => v - Math.floor(v);
const hash2 = (x, y) => {
  let n = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  n ^= n >>> 16; n = Math.imul(n, 0x85ebca6b);
  n ^= n >>> 13; n = Math.imul(n, 0xc2b2ae35);
  n ^= n >>> 16;
  return (n >>> 0) / 4294967296;
};
const hash1 = (i) => hash2(i * 17 + 3, i * 131 + 7);

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false });
  if (!gl) throw new Error('WebGL2 not available');

  const atlas = buildAtlas();
  const R = atlas.regions;
  const U = (name) => R[name] || R.white;
  const WHITE = U('white'), DISC = U('disc'), RING = U('ring'), DOT = U('dot'),
    ROUNDED = U('rounded'), VIGNETTE = R.vignette || null;

  // resolve sprite candidates once against whatever atlas we got
  const objSpec = {}; // type -> {names:[existing], extraH, wScale} | null
  for (const t in OBJ_SPRITE) {
    const s = OBJ_SPRITE[t];
    const names = s[0].filter((n) => R[n]);
    objSpec[t] = names.length ? { names, extraH: s[1], wScale: s[2] } : null;
  }
  const zoneFloorReg = ZONE_STYLE.map((z) => {
    for (const n of z.floors) if (R[n]) return R[n];
    return R.floor_wood || WHITE;
  });

  function shader(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
    return s;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, shader(gl.VERTEX_SHADER, VS));
  gl.attachShader(prog, shader(gl.FRAGMENT_SHADER, FS));
  gl.linkProgram(prog);
  gl.useProgram(prog);
  const uRes = gl.getUniformLocation(prog, 'uRes');

  let softwareGPU = false;
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rn = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    softwareGPU = /swiftshader|llvmpipe|software/i.test(rn);
  } catch (_) { /* assume hardware */ }
  const anisoExt = softwareGPU ? null
    : gl.getExtension('EXT_texture_filter_anisotropic');
  function makeTexture(source, useMips) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    if (useMips && !softwareGPU) {
      // Mipmaps + anisotropy: without them every minified sprite (zoomed
      // out, or autoScale lowered the backing store) aliases and the
      // whole scene shimmers / jumps colour while the camera moves.
      // Skipped on software GPUs, where mipmap generation is very slow.
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      if (anisoExt) {
        const maxAniso = gl.getParameter(anisoExt.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1;
        gl.texParameterf(gl.TEXTURE_2D, anisoExt.TEXTURE_MAX_ANISOTROPY_EXT,
          Math.min(4, maxAniso));
      }
    } else {
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return tex;
  }
  // Upload the atlas at native resolution (2048) when the GPU allows it.
  const maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 1024;
  const texSize = Math.min(atlas.canvas.width || 1024, maxTex, 2048);
  let texAtlas;
  if (texSize >= (atlas.canvas.width || 1024)) {
    texAtlas = makeTexture(atlas.canvas, true);
  } else {
    const texCanvas = document.createElement('canvas');
    texCanvas.width = texSize; texCanvas.height = texSize;
    texCanvas.getContext('2d').drawImage(atlas.canvas, 0, 0, texSize, texSize);
    texAtlas = makeTexture(texCanvas, true);
  }

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const vbo = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
  const verts = new Float32Array(MAX_QUADS * 6 * FLOATS_PER_VERT);
  gl.bufferData(gl.ARRAY_BUFFER, verts.byteLength, gl.DYNAMIC_DRAW);
  const stride = FLOATS_PER_VERT * 4;
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, stride, 0);
  gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, stride, 8);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, stride, 16);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  gl.disable(gl.DEPTH_TEST);

  // ---- customizable avatars (avatar.js, optional) ----
  let buildAvatarCanvas = null;
  let avatarLookKey = null;
  import('./avatar.js')
    .then((m) => {
      if (m && typeof m.buildAvatarCanvas === 'function') buildAvatarCanvas = m.buildAvatarCanvas;
      if (m && typeof m.lookKey === 'function') avatarLookKey = m.lookKey;
    })
    .catch(() => { /* fallback to built-in models */ });
  const AV_CELL_W = 128, AV_CELL_H = 160, AV_COLS = 8, AV_ROWS = 8;
  const AV_CELLS = AV_COLS * AV_ROWS;
  let texAvatar = null, avScratch = null, avScratchCtx = null;
  const avCache = new Map(); // key -> {u0,v0,u1,v1,aspect}
  let avNextCell = 0;
  function lookKey(look) {
    if (look == null) return null;
    if (avatarLookKey) { try { return avatarLookKey(look); } catch (_) { /* fall through */ } }
    if (typeof look === 'object')
      return ['skin','hairStyle','hairColor','body','accessory','extra','facialHair',
        'expression','outfitColor','blush'].map((f) => look[f] | 0).join(',');
    return String(look);
  }
  // opts: {time, speaking, typing}. Frame is fractional (walk phase);
  // the cache quantizes it to 1/8 steps and buckets time-based idle /
  // blink / speaking / typing animation so the sprite atlas stays small.
  function avatarRegion(p, dir, frame, sitting, emote, opts) {
    if (!buildAvatarCanvas || p.look == null) return null;
    const frameQ = Math.round((Number(frame) || 0) * 8) / 8;
    const time = opts && Number.isFinite(opts.time) ? opts.time : 0;
    const speaking = !!(opts && opts.speaking);
    const typing = !!(opts && opts.typing) || emote === 4;
    const idle = frameQ === 0 && emote === 0 && !typing;
    const blink = idle && dir !== 1 && (time % 3.7) > 3.56;
    let qTime = time, animKey = '-';
    if (speaking || typing) {
      qTime = Math.floor(time * 8) / 8;
      animKey = (speaking ? 's' : '') + (typing ? 't' : '') + (Math.floor(time * 8) % 8);
    } else if (idle) {
      qTime = Math.floor(time * 2) / 2;
      animKey = 'i' + (Math.floor(time * 2) % 7) + (blink ? 'b' : '');
    }
    const key = lookKey(p.look) + '|' + dir + '|' + frameQ + '|' + (sitting ? 1 : 0) +
      '|' + emote + '|' + animKey;
    let reg = avCache.get(key);
    if (reg) { avCache.delete(key); avCache.set(key, reg); return reg; } // LRU touch
    let cv;
    try {
      const out = buildAvatarCanvas(p.look, dir, frameQ, sitting, emote,
        { time: qTime, speaking, typing, blink });
      cv = out && out.canvas ? out.canvas : out;
    } catch (_) { return null; }
    if (!cv || !cv.width || !cv.height) return null;
    if (!texAvatar) {
      const blank = document.createElement('canvas');
      blank.width = AV_COLS * AV_CELL_W; blank.height = AV_ROWS * AV_CELL_H;
      texAvatar = makeTexture(blank);
      avScratch = document.createElement('canvas');
      avScratch.width = AV_CELL_W; avScratch.height = AV_CELL_H;
      avScratchCtx = avScratch.getContext('2d');
    }
    // Evict only the least-recently-used cell. Clearing the whole cache
    // (the old behaviour) forced every visible avatar to be repainted
    // and re-uploaded over the next frames: a hitch burst while moving.
    let cell;
    if (avNextCell < AV_CELLS) {
      cell = avNextCell++;
    } else {
      const oldestKey = avCache.keys().next().value;
      cell = avCache.get(oldestKey).cell;
      avCache.delete(oldestKey);
    }
    const cx = (cell % AV_COLS) * AV_CELL_W, cy = ((cell / AV_COLS) | 0) * AV_CELL_H;
    const s = Math.min(AV_CELL_W / cv.width, AV_CELL_H / cv.height);
    const dw = Math.max(2, Math.round(cv.width * s)), dh = Math.max(2, Math.round(cv.height * s));
    const dx = ((AV_CELL_W - dw) / 2) | 0, dy = AV_CELL_H - dh;
    avScratchCtx.clearRect(0, 0, AV_CELL_W, AV_CELL_H);
    avScratchCtx.drawImage(cv, dx, dy, dw, dh);
    gl.bindTexture(gl.TEXTURE_2D, texAvatar);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, cx, cy, gl.RGBA, gl.UNSIGNED_BYTE, avScratch);
    // This runs mid-batch (drawPlayer resolves its sprite after the
    // floor/furniture quads are queued). Restore the batch texture:
    // leaving texAvatar bound made the pending atlas quads sample the
    // avatar sheet — pink/yellow avatar slices tiled over the room
    // whenever a walk frame missed the cache (i.e. while moving).
    if (curTex) gl.bindTexture(gl.TEXTURE_2D, curTex);
    const AW = AV_COLS * AV_CELL_W, AH = AV_ROWS * AV_CELL_H;
    reg = {
      u0: (cx + dx + 0.5) / AW, v0: (cy + dy + 0.5) / AH,
      u1: (cx + dx + dw - 0.5) / AW, v1: (cy + dy + dh - 0.5) / AH,
      aspect: dh / dw, cell,
    };
    avCache.set(key, reg);
    return reg;
  }

  // ---- state ----
  let cssW = 0, cssH = 0, dpr = 1;
  let quality = 2;               // 0 low, 1 balanced, 2 high
  let autoScale = softwareGPU ? 0.4 : 1; // adaptive resolution governor
  let slowFrames = 0, fastFrames = 0, lastDrawTs = 0, frameNo = 0;
  let lastScaleChangeTs = 0, pendingScale = 0, pendingScaleSince = 0;
  let pendingCssH = 0, pendingCssSince = 0;
  let camX = 12, camY = 45.2, scale = 48, camInit = false, lastTime = -1;
  let zoomTarget = 1, zoomCur = 1;
  let phaseTarget = 0, phaseVal = 0, phaseInit = false;
  let quadCount = 0, flushStart = 0, curTex = null;
  // current ambient tint multiplied into every vertex; emissive quads
  // temporarily reset it to white so lamps/windows stay bright at night.
  let tR = 1, tG = 1, tB = 1;
  const pal = { // interpolated palette, preallocated
    amb: [1, 1, 1], backTop: [0, 0, 0], backBot: [0, 0, 0],
    glow: 0, pool: 0, shadowA: 0, shadowDx: 0, shadowDy: 0, shadowLen: 1,
    windowA: 0, ceil: 0, winPool: [1, 1, 1], winPoolA: 0,
    winTint: [1, 1, 1], winTintA: 0,
    dustA: 0, starA: 0, fireflyA: 0, sunA: 0, vig: 1,
  };
  const zoneGrid = new Int8Array(MAP_W * MAP_H);
  let zoneChecksum = -1;
  const drawList = []; // pooled Y-sort entries
  const sortByBaseY = (a, b) => a.baseY - b.baseY;
  const lamps = [], fires = [], coffees = [], ponds = [], fountains = [], windows = [];
  const scratch = { reg: null, x: 0, y: 0, w: 0, h: 0, flip: false, rot: 0, tint: null };
  let destroyed = false;

  function targetScale() {
    if (!cssW || !cssH) return 48;
    const portrait = cssH > cssW;
    const s = portrait
      ? Math.min(cssW / 10, cssH / 15)
      : Math.min(cssW / 24, cssH / 15);
    return clamp(s, 26, 72) * zoomCur;
  }
  function resize(force) {
    const w = canvas.clientWidth || canvas.parentElement?.clientWidth || window.innerWidth || 800;
    const h = canvas.clientHeight || canvas.parentElement?.clientHeight || window.innerHeight || 600;
    // A small height-only change is almost always the mobile browser
    // chrome (URL bar) showing/hiding while the user drags to move.
    // Reallocating the backing store for each toggle makes the whole
    // scene pop colour/scale mid-move, so keep the old size (the canvas
    // stretches a few percent via CSS) until the height is stable.
    // Width changes and large height changes (rotation, keyboard,
    // split-screen) still apply immediately.
    if (!force && cssW && w === cssW && h !== cssH && Math.abs(h - cssH) <= 140) {
      if (h !== pendingCssH) { pendingCssH = h; pendingCssSince = performance.now(); }
      return;
    }
    pendingCssH = 0;
    const dprCap = quality === 0 ? 0.9 : quality === 1 ? 1.4 : 1.9;
    dpr = Math.min(window.devicePixelRatio || 1, dprCap) * autoScale;
    cssW = w; cssH = h;
    const pw = Math.max(2, Math.round(w * dpr)), ph = Math.max(2, Math.round(h * dpr));
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    gl.viewport(0, 0, pw, ph);
    if (!camInit) scale = targetScale();
  }
  const onResize = () => resize();
  window.addEventListener('resize', onResize);
  resize();

  function project(x, y) {
    if (!cssW) resize();
    return { sx: (x - camX) * scale + cssW / 2, sy: (y - camY) * scale + cssH / 2, scale };
  }
  function unproject(sx, sy) {
    if (sx && typeof sx === 'object') { sy = sx.sy; sx = sx.sx; }
    if (!cssW) resize();
    return { x: camX + (sx - cssW / 2) / scale, y: camY + (sy - cssH / 2) / scale };
  }
  function setZoom(z) {
    if (isFinite(z)) zoomTarget = clamp(z, 0.45, 2.4);
    return zoomTarget;
  }

  // ---- quad batch (CSS-pixel space), split on texture switch ----
  function flush() {
    if (quadCount <= flushStart) return;
    // The pending quads belong to curTex; rebind defensively so no
    // stray bind (avatar texSubImage upload) can corrupt the batch.
    if (curTex) gl.bindTexture(gl.TEXTURE_2D, curTex);
    const nVerts = (quadCount - flushStart) * 6;
    gl.bufferSubData(gl.ARRAY_BUFFER, flushStart * 6 * FLOATS_PER_VERT * 4,
      verts.subarray(flushStart * 6 * FLOATS_PER_VERT, quadCount * 6 * FLOATS_PER_VERT));
    gl.drawArrays(gl.TRIANGLES, flushStart * 6, nVerts);
    flushStart = quadCount;
  }
  function setTex(tex) {
    if (tex === curTex) return;
    flush();
    curTex = tex;
    gl.bindTexture(gl.TEXTURE_2D, tex);
  }
  let vertI = 0;
  function pushVert(x, y, u, v, r, g, b, a) {
    const o = quadCount * 6 * FLOATS_PER_VERT + vertI * FLOATS_PER_VERT;
    verts[o] = x * dpr; verts[o + 1] = y * dpr;
    verts[o + 2] = u; verts[o + 3] = v;
    verts[o + 4] = r * tR; verts[o + 5] = g * tG; verts[o + 6] = b * tB; verts[o + 7] = a;
    vertI++;
  }
  function quadPx(x, y, w, h, reg, r, g, b, a, flipX = false, uv = null) {
    if (quadCount >= MAX_QUADS || a <= 0.003 || w <= 0 || h <= 0) return;
    const u0 = uv ? uv[0] : flipX ? reg.u1 : reg.u0;
    const u1 = uv ? uv[2] : flipX ? reg.u0 : reg.u1;
    const v0 = uv ? uv[1] : reg.v0;
    const v1 = uv ? uv[3] : reg.v1;
    vertI = 0;
    pushVert(x, y, u0, v0, r, g, b, a);
    pushVert(x + w, y, u1, v0, r, g, b, a);
    pushVert(x, y + h, u0, v1, r, g, b, a);
    pushVert(x + w, y, u1, v0, r, g, b, a);
    pushVert(x + w, y + h, u1, v1, r, g, b, a);
    pushVert(x, y + h, u0, v1, r, g, b, a);
    quadCount++;
  }
  function quadGradPx(x, y, w, h, top, bot) {
    if (quadCount >= MAX_QUADS) return;
    vertI = 0;
    pushVert(x, y, WHITE.u0, WHITE.v0, top[0], top[1], top[2], 1);
    pushVert(x + w, y, WHITE.u1, WHITE.v0, top[0], top[1], top[2], 1);
    pushVert(x, y + h, WHITE.u0, WHITE.v1, bot[0], bot[1], bot[2], 1);
    pushVert(x + w, y, WHITE.u1, WHITE.v0, top[0], top[1], top[2], 1);
    pushVert(x + w, y + h, WHITE.u1, WHITE.v1, bot[0], bot[1], bot[2], 1);
    pushVert(x, y + h, WHITE.u0, WHITE.v1, bot[0], bot[1], bot[2], 1);
    quadCount++;
  }
  function quadW(x, y, w, h, reg, r = 1, g = 1, b = 1, a = 1, flipX = false, uv = null) {
    quadPx((x - camX) * scale + cssW / 2, (y - camY) * scale + cssH / 2,
      w * scale, h * scale, reg, r, g, b, a, flipX, uv);
  }
  // emissive world quad: ignores ambient tint (lamp glow, windows, rings)
  function glowW(x, y, w, h, reg, r, g, b, a) {
    const sr = tR, sg = tG, sb = tB;
    tR = 1; tG = 1; tB = 1;
    quadW(x, y, w, h, reg, r, g, b, a);
    tR = sr; tG = sg; tB = sb;
  }
  function glowPx(x, y, w, h, reg, r, g, b, a) {
    const sr = tR, sg = tG, sb = tB;
    tR = 1; tG = 1; tB = 1;
    quadPx(x, y, w, h, reg, r, g, b, a);
    tR = sr; tG = sg; tB = sb;
  }
  // World quad with per-corner alpha (window light pools): corners
  // are [x, y, alpha] in order TL, TR, BR, BL of the patch. Emissive.
  function quadGradW(corners, r, g, b) {
    if (quadCount >= MAX_QUADS) return;
    const sr = tR, sg = tG, sb = tB; tR = 1; tG = 1; tB = 1;
    const px = corners.map(([x, y, a]) => [
      (x - camX) * scale + cssW / 2, (y - camY) * scale + cssH / 2, a]);
    vertI = 0;
    pushVert(px[0][0], px[0][1], WHITE.u0, WHITE.v0, r, g, b, px[0][2]);
    pushVert(px[1][0], px[1][1], WHITE.u1, WHITE.v0, r, g, b, px[1][2]);
    pushVert(px[3][0], px[3][1], WHITE.u0, WHITE.v1, r, g, b, px[3][2]);
    pushVert(px[1][0], px[1][1], WHITE.u1, WHITE.v0, r, g, b, px[1][2]);
    pushVert(px[2][0], px[2][1], WHITE.u1, WHITE.v1, r, g, b, px[2][2]);
    pushVert(px[3][0], px[3][1], WHITE.u0, WHITE.v1, r, g, b, px[3][2]);
    quadCount++;
    tR = sr; tG = sg; tB = sb;
  }
  // rotated quad, pivot at bottom-center (avatar tilt, plant sway)
  function quadRotW(cx, baseY, w, h, reg, rot, r, g, b, a, flipX = false) {
    if (quadCount >= MAX_QUADS || a <= 0.003) return;
    const cos = Math.cos(rot), sin = Math.sin(rot), hw = w / 2;
    const x0 = (cx - hw * cos + h * sin - camX) * scale + cssW / 2;
    const y0 = (baseY - hw * sin - h * cos - camY) * scale + cssH / 2;
    const x1 = (cx + hw * cos + h * sin - camX) * scale + cssW / 2;
    const y1 = (baseY + hw * sin - h * cos - camY) * scale + cssH / 2;
    const x2 = (cx - hw * cos - camX) * scale + cssW / 2;
    const y2 = (baseY - hw * sin - camY) * scale + cssH / 2;
    const x3 = (cx + hw * cos - camX) * scale + cssW / 2;
    const y3 = (baseY + hw * sin - camY) * scale + cssH / 2;
    const u0 = flipX ? reg.u1 : reg.u0, u1 = flipX ? reg.u0 : reg.u1;
    vertI = 0;
    pushVert(x0, y0, u0, reg.v0, r, g, b, a);
    pushVert(x1, y1, u1, reg.v0, r, g, b, a);
    pushVert(x2, y2, u0, reg.v1, r, g, b, a);
    pushVert(x1, y1, u1, reg.v0, r, g, b, a);
    pushVert(x3, y3, u1, reg.v1, r, g, b, a);
    pushVert(x2, y2, u0, reg.v1, r, g, b, a);
    quadCount++;
  }
  // rotated quad around its center, world units (leaves, hearts)
  function quadRotC(cx, cy, w, h, reg, rot, r, g, b, a) {
    if (quadCount >= MAX_QUADS || a <= 0.003) return;
    const cos = Math.cos(rot), sin = Math.sin(rot), hw = w / 2, hh = h / 2;
    const px = (cx - camX) * scale + cssW / 2, py = (cy - camY) * scale + cssH / 2;
    const ax = hw * cos * scale, ay = hw * sin * scale;
    const bx = -hh * sin * scale, by = hh * cos * scale;
    vertI = 0;
    pushVert(px - ax + bx, py - ay + by, reg.u0, reg.v0, r, g, b, a);
    pushVert(px + ax + bx, py + ay + by, reg.u1, reg.v0, r, g, b, a);
    pushVert(px - ax - bx, py - ay - by, reg.u0, reg.v1, r, g, b, a);
    pushVert(px + ax + bx, py + ay + by, reg.u1, reg.v0, r, g, b, a);
    pushVert(px + ax - bx, py + ay - by, reg.u1, reg.v1, r, g, b, a);
    pushVert(px - ax - bx, py - ay - by, reg.u0, reg.v1, r, g, b, a);
    quadCount++;
  }

  function updatePalette() {
    const i = clamp(Math.floor(phaseVal), 0, 1);
    const t = clamp(phaseVal - i, 0, 1);
    const A = PHASES[i], B = PHASES[i + 1];
    for (let k = 0; k < 3; k++) {
      pal.amb[k] = lerp(A.amb[k], B.amb[k], t);
      pal.backTop[k] = lerp(A.backTop[k], B.backTop[k], t);
      pal.backBot[k] = lerp(A.backBot[k], B.backBot[k], t);
    }
    pal.glow = lerp(A.glow, B.glow, t); pal.pool = lerp(A.pool, B.pool, t);
    pal.shadowA = lerp(A.shadowA, B.shadowA, t); pal.shadowDx = lerp(A.shadowDx, B.shadowDx, t);
    pal.shadowDy = lerp(A.shadowDy, B.shadowDy, t);
    pal.shadowLen = lerp(A.shadowLen, B.shadowLen, t);
    pal.windowA = lerp(A.windowA, B.windowA, t); pal.ceil = lerp(A.ceil, B.ceil, t);
    pal.winPoolA = lerp(A.winPoolA, B.winPoolA, t);
    pal.winTintA = lerp(A.winTintA, B.winTintA, t);
    for (let k = 0; k < 3; k++) {
      pal.winPool[k] = lerp(A.winPool[k], B.winPool[k], t);
      pal.winTint[k] = lerp(A.winTint[k], B.winTint[k], t);
    }
    pal.dustA = lerp(A.dustA, B.dustA, t);
    pal.starA = lerp(A.starA, B.starA, t); pal.fireflyA = lerp(A.fireflyA, B.fireflyA, t);
    pal.sunA = lerp(A.sunA, B.sunA, t); pal.vig = lerp(A.vig, B.vig, t);
  }

  function drawWall(o, objects) {
    const { x, y, w, h } = o;
    const base = y + h;
    if (w >= h) { // horizontal segment: front face + top cap
      const wallH = 1.08, capH = 0.30, top = base - wallH;
      for (let tx = x; tx < x + w - 0.001; tx += 2) {
        const tw = Math.min(2, x + w - tx);
        quadW(tx, top + capH, tw + 0.012, wallH - capH, U('wall_front'), 1, 0.99, 0.96, 1);
        quadW(tx, top, tw + 0.012, capH, U('wall_top'), 1.02, 1.0, 0.97, 1);
      }
      quadW(x, base - 0.045, w, 0.045, WHITE, 0.32, 0.24, 0.16, 0.35);
      // wave100: ambient-occlusion shadow pooling at the wall foot
      quadW(x - 0.05, base, w + 0.10, 0.42, DISC, 0.16, 0.11, 0.07, 0.20);
      quadW(x, base, w, 0.16, WHITE, 0.16, 0.11, 0.07, 0.22);
      // windows on the outer north wall (skip where window objects sit)
      if (y < 1.0 && w >= 7 && R.window) {
        for (let wx = x + 1.6; wx + 1.7 < x + w - 0.6; wx += 5.6) {
          let blocked = false;
          for (const ob of objects) {
            if ((ob.type === 6 || ob.type === 7 || ob.type === 10 || ob.type === 13 || ob.type === 24 || ob.type === 30) &&
                ob.y < 2.4 && ob.x < wx + 1.7 && ob.x + ob.w > wx) { blocked = true; break; }
          }
          if (!blocked) {
            quadW(wx, top + 0.10, 1.7, 0.92, R.window, 1, 1, 1, 0.98);
            if (pal.winTintA > 0.03)
              glowW(wx + 0.10, top + 0.16, 1.5, 0.80, WHITE,
                pal.winTint[0], pal.winTint[1], pal.winTint[2], pal.winTintA * 0.9);
          }
        }
      }
    } else { // vertical segment: column with cap and side shading
      const top = y - 0.55;
      quadW(x, top, w, base - top, U('wall_front'), 0.94, 0.92, 0.89, 1);
      for (let ty = top + 2; ty < base - 0.4; ty += 2)
        quadW(x + 0.06, ty, w - 0.12, 0.035, WHITE, 0.55, 0.44, 0.32, 0.22);
      quadW(x - 0.03, top, w + 0.06, 0.30, U('wall_top'), 1.02, 1.0, 0.97, 1);
      quadW(x, top + 0.30, 0.055, base - top - 0.30, WHITE, 0.45, 0.36, 0.26, 0.30);
      quadW(x + w - 0.055, top + 0.30, 0.055, base - top - 0.30, WHITE, 1, 0.98, 0.92, 0.35);
    }
  }

  // Lobby variant name for an object whose centre is in zone 0, else
  // null. zoneGrid is (re)built in draw() before any object is drawn,
  // and objectDrawRect is only called from draw() (object pass and
  // interact marker), so the grid is current here.
  function lobbySpriteName(o) {
    const cx = clamp(Math.floor(o.x + o.w / 2), 0, MAP_W - 1);
    const cy = clamp(Math.floor(o.y + o.h / 2), 0, MAP_H - 1);
    if (zoneGrid[cy * MAP_W + cx] !== 0) return null;
    if (o.type === 4) return Math.max(o.w, o.h) >= 1.9 ? 'sofa_lobby' : 'armchair_lobby';
    return LOBBY_SPRITE[o.type] || null;
  }

  // fills scratch with draw rect; returns false if no sprite (fallback)
  // Facing of a seat, mirroring Blood's seat_dir: toward the nearest
  // table/counter (gap <= 0.85) or pond/fountain/fireplace (<= 1.8),
  // dominant axis (0 south, 1 north, 2 west, 3 east). Fallback: a
  // vertical long seat faces the room centre side, others south.
  function seatFacing(o, objects) {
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
      // A long seat cannot face along its own length (mirrors Blood).
      if ((o.w > o.h * 1.4 && cand >= 2) || (o.h > o.w * 1.4 && cand < 2)) continue;
      best = gap;
      dir = cand;
    }
    if (dir >= 0) return dir;
    if (o.h > o.w * 1.4) return o.x + o.w / 2 < 32 ? 3 : 2;
    return 0;
  }
  function zoneIdAt(x, y) {
    const cx = clamp(Math.floor(x), 0, MAP_W - 1);
    const cy = clamp(Math.floor(y), 0, MAP_H - 1);
    return zoneGrid[cy * MAP_W + cx];
  }

  // fills scratch with draw rect; returns false if no sprite (fallback)
  function objectDrawRect(o, objects) {
    const spec = objSpec[o.type];
    const lobbyName = lobbySpriteName(o);
    const useLobby = !!(lobbyName && R[lobbyName]);
    if (!spec && !useLobby) return false;
    const hv = hash2(Math.round(o.x * 13 + o.y * 7), Math.round(o.y * 11 - o.x * 5));
    let name = useLobby ? lobbyName
      : spec.names[Math.min(spec.names.length - 1, (hv * spec.names.length) | 0)];
    scratch.flip = false; scratch.rot = 0; scratch.tint = null;
    const zid = zoneIdAt(o.x + o.w / 2, o.y + o.h / 2);
    // Natural variation: hash flip for asymmetric furniture, small
    // angle jitter for loose seats, per-room tint for seats/desks.
    if (o.type === 1 || o.type === 2 || o.type === 4 || o.type === 14 ||
        o.type === 26) scratch.tint = ZONE_TINT[zid];
    if ((o.type === 3 || o.type === 17 || o.type === 22 || o.type === 32) && hv > 0.5)
      scratch.flip = true;
    const jitter = (hv - 0.5) * 2;
    if (o.type === 2) scratch.rot = jitter * 0.045;
    else if (o.type === 14) scratch.rot = jitter * 0.06;
    else if (o.type === 26) scratch.rot = jitter * 0.11;
    else if (o.type === 4 && Math.max(o.w, o.h) < 1.9) scratch.rot = jitter * 0.028;
    if (!useLobby && o.type === 5 && o.w < 2.3 && R.round_table) name = 'round_table';
    // --- orientation views: front / back / side by facing ---
    if (objects && (o.type === 2 || o.type === 4 || o.type === 19)) {
      const dir = seatFacing(o, objects);
      const variant = hv > 0.5 ? '2' : '';
      if (o.type === 2) {
        if (dir === 0 && R.chair_front) name = 'chair_front';
        else if (dir === 2 || dir === 3) {
          if (R['chair_side' + variant]) name = 'chair_side' + variant;
          scratch.flip = dir === 2;
        }
      } else if (o.type === 4 && Math.max(o.w, o.h) >= 1.9) { // sofa (either orientation; vertical sofas are 1.1 wide x ~3 long and were misdrawn as giant stretched armchairs)
        if (o.h > o.w) { // vertical sofa: profile view
          const side = useLobby ? 'sofa_side' : 'sofa_side' + variant;
          if (R[side]) name = side;
          scratch.flip = dir === 2;
        } else if (dir === 1) {
          const back = useLobby ? 'sofa_back_lobby' : 'sofa_back' + variant;
          if (R[back]) name = back;
        } else if (useLobby) name = 'sofa_lobby';
        else name = 'sofa' + variant;
        if (hv > 0.72 && dir !== 2 && dir !== 3) scratch.flip = true;
      } else if (o.type === 4) { // armchair
        if (dir === 1) {
          const back = useLobby ? 'armchair_back_lobby' : 'armchair_back';
          if (R[back]) name = back;
        } else if (dir === 2 || dir === 3) {
          const side = useLobby ? 'armchair_side_lobby' : 'armchair_side';
          if (R[side]) name = side;
          scratch.flip = dir === 2;
        } else if (useLobby) name = 'armchair_lobby';
        else if (R.armchair) name = 'armchair';
      } else if (o.type === 19) { // bench
        if (o.h > o.w) {
          if (R.bench_side) name = 'bench_side';
          scratch.flip = dir === 2;
        } else if (dir === 1 && R.bench_back) name = 'bench_back';
        else if (useLobby) name = 'bench_lobby';
      }
    }
    // Desk seen from behind when its chair sits on the north side.
    if (o.type === 1 && objects) {
      for (const t of objects) {
        if (t.type === 2 && t.y + t.h <= o.y + 0.35 && t.y + t.h > o.y - 1.4 &&
            t.x + t.w > o.x && t.x < o.x + o.w) {
          const back = 'desk_back' + (hv > 0.5 ? '2' : '');
          if (R[back]) name = back;
          break;
        }
      }
      if (name === 'desk' || name === 'desk2') scratch.flip = hv > 0.66;
    }
    const reg = R[name] || R[spec ? spec.names[0] : name];
    if (!reg) return false;
    const raw = OBJ_SPRITE[o.type];
    const wScale = spec ? spec.wScale : raw ? raw[2] : 1;
    const extraH = spec ? spec.extraH : raw ? raw[1] : 0;
    let dw = Math.max(o.w, 0.3) * wScale;
    let dh = clamp(dw * reg.aspect, Math.max(o.h * 0.80, 0.3), o.h + extraH);
    // Furniture scale audit vs avatar (0.98 x 1.30 tiles, Amir
    // 2027-01-01): uniform per-type shrink anchored bottom-centre so
    // seats/tables read believable next to a person. Collision rects
    // (Blood) are unchanged, so corridors/seat positions stay valid;
    // visuals now sit inside their collision footprint.
    const FURN_SCALE = { 1: 0.92, 2: 0.94, 3: 0.90, 5: 0.86, 8: 0.82,
      10: 0.92, 12: 0.86, 14: 0.94, 19: 0.90, 20: 0.94, 21: 0.88,
      22: 0.88, 23: 0.84, 25: 0.88, 26: 0.80, 27: 0.92, 17: 0.94,
      28: 1.08, 32: 0.86 };
    let furnScale = FURN_SCALE[o.type] || 1;
    if (o.type === 4) furnScale = Math.max(o.w, o.h) >= 1.9 ? 0.90 : 0.82;
    if (o.type === 5 && o.w > 3) furnScale = 0.94; // big meeting tables keep footprint
    dw *= furnScale; dh *= furnScale;
    // Vertical sofa/bench: the profile sprite spans the whole rect.
    if ((o.type === 4 || o.type === 19) && o.h > o.w * 1.4) {
      dw = o.w * 1.08; dh = o.h * 1.0;
      scratch.y = o.y + o.h - dh;
      scratch.x = o.x + o.w / 2 - dw / 2;
      scratch.reg = reg; scratch.w = dw; scratch.h = dh;
      return true;
    }
    // Windows on the east/west walls are tall narrow rects: draw the
    // window sprite squeezed into the wall, not sprawling on the floor.
    if (o.type === 24 && o.h > o.w) { dw = o.w * 2.4; dh = o.h * 0.92; }
    if (o.type === 24 && o.y > 48) dh = Math.min(dh, 1.15); // south wall
    scratch.reg = reg;
    scratch.x = o.x + o.w / 2 - dw / 2;
    scratch.y = o.y + o.h - dh;
    // A few desk chairs sit pulled out / pushed in unevenly.
    if (o.type === 2 && hv > 0.78) scratch.y += 0.13;
    else if (o.type === 2 && hv < 0.14) scratch.y -= 0.07;
    scratch.w = dw; scratch.h = dh;
    return true;
  }

  // procedural stand-ins so new types never render as blank boxes,
  // even if the atlas lacks their sprite.
  function drawFallbackObject(o, time) {
    const { x, y, w, h } = o, cx = x + w / 2, base = y + h;
    switch (o.type) {
      case 17: case 32: { // tree / plant_large: trunk + canopy discs
        quadW(cx - 0.09, base - h * 0.55, 0.18, h * 0.55, ROUNDED, 0.42, 0.28, 0.16, 1);
        const sway = Math.sin(time * 1.1 + x * 1.3 + y) * 0.05;
        quadW(cx - w * 0.62 + sway, base - h - w * 0.55, w * 1.24, w * 1.05, DISC, 0.20, 0.48, 0.24, 0.96);
        quadW(cx - w * 0.45 + sway, base - h - w * 0.85, w * 0.9, w * 0.8, DISC, 0.28, 0.60, 0.30, 0.96);
        quadW(cx - w * 0.28 + sway, base - h - w * 0.62, w * 0.5, w * 0.42, DISC, 0.42, 0.74, 0.38, 0.9);
        break;
      }
      case 18: // pond
        quadW(x, y, w, h, DISC, 0.16, 0.42, 0.55, 1);
        quadW(x + w * 0.08, y + h * 0.10, w * 0.84, h * 0.80, DISC, 0.24, 0.58, 0.72, 1);
        break;
      case 19: // bench
        quadW(x, base - 0.42, w, 0.16, ROUNDED, 0.55, 0.36, 0.20, 1);
        quadW(x, base - 0.78, w, 0.14, ROUNDED, 0.62, 0.42, 0.24, 1);
        quadW(x + 0.08, base - 0.28, 0.12, 0.28, WHITE, 0.25, 0.22, 0.20, 1);
        quadW(x + w - 0.20, base - 0.28, 0.12, 0.28, WHITE, 0.25, 0.22, 0.20, 1);
        break;
      case 20: // arcade
        quadW(x, y - 0.55, w, h + 0.55, ROUNDED, 0.30, 0.22, 0.48, 1);
        glowW(x + w * 0.14, y - 0.38, w * 0.72, h * 0.62, ROUNDED, 0.35, 0.85, 0.95, 0.9);
        quadW(x + w * 0.2, base - 0.34, w * 0.6, 0.12, ROUNDED, 0.95, 0.45, 0.55, 1);
        break;
      case 21: case 27: // game_table / pingpong
        quadW(x, y, w, h, ROUNDED, o.type === 27 ? 0.16 : 0.30, o.type === 27 ? 0.42 : 0.24, o.type === 27 ? 0.34 : 0.14, 1);
        quadW(x + 0.08, y + 0.08, w - 0.16, h - 0.16, ROUNDED, o.type === 27 ? 0.22 : 0.78, o.type === 27 ? 0.55 : 0.62, o.type === 27 ? 0.44 : 0.40, 1);
        if (o.type === 27) quadW(cx - 0.03, y + 0.05, 0.06, h - 0.1, WHITE, 1, 1, 1, 0.85);
        break;
      case 22: // piano
        quadW(x, y - 0.25, w, h + 0.25, ROUNDED, 0.14, 0.12, 0.16, 1);
        quadW(x + 0.1, base - 0.42, w - 0.2, 0.20, WHITE, 0.96, 0.94, 0.90, 1);
        for (let i = 1; i < 8; i++) quadW(x + 0.1 + (w - 0.2) * i / 8, base - 0.42, 0.035, 0.20, WHITE, 0.15, 0.13, 0.15, 1);
        break;
      case 23: // fountain
        quadW(x, y + h * 0.25, w, h * 0.75, DISC, 0.55, 0.58, 0.62, 1);
        quadW(x + w * 0.10, y + h * 0.32, w * 0.8, h * 0.6, DISC, 0.30, 0.62, 0.78, 1);
        quadW(cx - 0.11, y - 0.35, 0.22, h * 0.75, ROUNDED, 0.62, 0.65, 0.70, 1);
        quadW(cx - w * 0.24, y - 0.48, w * 0.48, 0.22, DISC, 0.68, 0.71, 0.76, 1);
        break;
      case 24: // window
        quadW(x, y - 0.45, w, h + 0.45, ROUNDED, 0.85, 0.80, 0.72, 1);
        quadW(x + 0.07, y - 0.38, w - 0.14, h + 0.31, WHITE, 0.62, 0.78, 0.88, 1);
        quadW(cx - 0.025, y - 0.38, 0.05, h + 0.31, WHITE, 0.85, 0.80, 0.72, 1);
        break;
      case 25: { // fireplace
        quadW(x, y - 0.45, w, h + 0.45, ROUNDED, 0.48, 0.30, 0.24, 1);
        quadW(x + w * 0.18, base - h * 0.72, w * 0.64, h * 0.72, ROUNDED, 0.16, 0.10, 0.08, 1);
        const fl = 0.85 + 0.15 * Math.sin(time * 11 + x * 7);
        glowW(cx - w * 0.20, base - h * 0.58 * fl, w * 0.40, h * 0.58 * fl, DISC, 1.0, 0.52, 0.16, 0.95);
        glowW(cx - w * 0.11, base - h * 0.40 * fl, w * 0.22, h * 0.40 * fl, DISC, 1.0, 0.80, 0.34, 0.95);
        break;
      }
      case 26: // beanbag
        quadW(x, base - h * 0.95, w, h * 0.95, DISC, 0.78, 0.42, 0.30, 1);
        quadW(x + w * 0.16, base - h * 0.80, w * 0.68, h * 0.55, DISC, 0.88, 0.52, 0.38, 1);
        break;
      case 28: { // umbrella
        quadW(cx - 0.035, base - h - 0.55, 0.07, h + 0.55, WHITE, 0.45, 0.36, 0.28, 1);
        const sway = Math.sin(time * 1.3 + x) * 0.03;
        quadW(cx - w * 0.72 + sway, base - h - 1.05, w * 1.44, 0.85, DISC, 0.85, 0.48, 0.32, 0.97);
        quadW(cx - w * 0.72 + sway, base - h - 0.62, w * 1.44, 0.30, WHITE, 0.72, 0.38, 0.26, 0.55);
        break;
      }
      case 29: // flowerbed
        quadW(x, y + h * 0.3, w, h * 0.7, ROUNDED, 0.36, 0.26, 0.16, 1);
        for (let i = 0; i < Math.max(3, w * 2.4); i++) {
          const fx = x + hash2(i, Math.round(y * 8)) * (w - 0.2), fy = y + hash2(Math.round(x * 8), i) * h * 0.6;
          const c = i % 3;
          quadW(fx, fy, 0.20, 0.20, DISC, c === 0 ? 0.92 : c === 1 ? 0.95 : 0.85,
            c === 0 ? 0.45 : c === 1 ? 0.72 : 0.55, c === 0 ? 0.55 : c === 1 ? 0.30 : 0.90, 1);
        }
        break;
      case 30: case 31: // taskboard / calendar
        quadW(x, y - 0.55, w, h + 0.55, ROUNDED, o.type === 30 ? 0.92 : 0.95, 0.93, 0.88, 1);
        for (let r2 = 0; r2 < 3; r2++) for (let c2 = 0; c2 < 3; c2++)
          quadW(x + 0.14 + c2 * (w - 0.28) / 3, y - 0.38 + r2 * (h + 0.2) / 3,
            (w - 0.28) / 3 - 0.08, (h + 0.2) / 3 - 0.10, ROUNDED,
            c2 === 0 ? 0.95 : c2 === 1 ? 0.55 : 0.45, c2 === 0 ? 0.78 : 0.82, c2 === 2 ? 0.95 : 0.45, 0.95);
        break;
      case 33: // rug_round
        quadW(x, y, w, h, DISC, 0.62, 0.30, 0.34, 0.97);
        quadW(x + w * 0.14, y + h * 0.14, w * 0.72, h * 0.72, DISC, 0.78, 0.48, 0.36, 0.97);
        quadW(x + w * 0.32, y + h * 0.32, w * 0.36, h * 0.36, DISC, 0.90, 0.72, 0.50, 0.97);
        break;
      case 34: // path_stone
        quadW(x + 0.06, y + 0.10, w - 0.12, h - 0.20, DISC, 0.72, 0.70, 0.66, 1);
        quadW(x + 0.16, y + 0.18, w - 0.32, h - 0.36, DISC, 0.82, 0.80, 0.76, 1);
        break;
      default:
        quadW(x, y, w, h, ROUNDED, 0.55, 0.45, 0.38, 1);
    }
  }

  function drawAvatar(p, isMe, time) {
    const x = p.x, y = p.y;
    const dir = clamp(p.dir | 0, 0, 3);
    const moving = !!p.moving && !p.sitting;
    const sitting = !!p.sitting;
    const emote = p.emote && typeof p.emote === 'object' ? (p.emote.kind | 0) : (p.emote | 0);
    const phase = p.walk || 0;
    const step = moving ? Math.sin(phase) : 0;
    const dancing = emote === 1 && !sitting;
    const waving = emote === 2;
    const bounce = dancing ? Math.abs(Math.sin(time * 7 + x)) * 0.13 : 0;
    const bob = moving ? Math.abs(Math.cos(phase)) * 0.075
      : Math.sin(time * 2.1 + x * 1.7 + y) * 0.014;
    // soft shadow (two layers on higher quality), offset by sun angle
    const shA = pal.shadowA * (sitting ? 0.85 : 1);
    if (quality > 0)
      quadW(x - 0.52 + pal.shadowDx, y - 0.02 + pal.shadowDy, 1.04 * pal.shadowLen, 0.44, DISC, 0.10, 0.06, 0.04, shA * 0.45);
    quadW(x - 0.40 + pal.shadowDx * 0.6, y + 0.02 + pal.shadowDy * 0.6, 0.80, 0.34, DISC, 0.10, 0.06, 0.04, shA);
    // rings: me / near / focus / speaking
    if (p.speaking) {
      const cyc = frac(time * 1.4 + x * 0.1);
      glowW(x - 0.62 - cyc * 0.25, y - 0.10 - cyc * 0.12, 1.24 + cyc * 0.5, 0.58 + cyc * 0.24,
        RING, 0.30, 0.95, 0.55, 0.75 * (1 - cyc));
      glowW(x - 0.56, y - 0.06, 1.12, 0.52, RING, 0.30, 0.95, 0.55, 0.85);
    } else if (isMe || p.near) {
      const pulse = 0.72 + 0.28 * Math.sin(time * 4.2);
      const c = isMe ? [0.20, 0.85, 0.74] : [1.0, 0.78, 0.30];
      glowW(x - 0.56, y - 0.06, 1.12, 0.52, RING, c[0], c[1], c[2], 0.85 * pulse);
    } else if ((p.status | 0) === 1) {
      glowW(x - 0.50, y - 0.03, 1.0, 0.46, RING, 0.63, 0.42, 1.0, 0.4);
    }
    // feet: when sitting they shift 0.14 toward the facing direction
    // (dir 0 south, 1 north, 2 west, 3 east), not always south. South
    // keeps the old anchor (feetY = y + 0.40); other facings mirror it.
    const sitDx = sitting ? (dir === 2 ? -0.14 : dir === 3 ? 0.14 : 0) : 0;
    const sitDy = sitting ? (dir === 0 ? 0.14 : dir === 1 ? -0.14 : 0) : 0;
    const feetY = y + (sitting ? 0.26 + sitDy : 0.30);
    const spread = dir === 2 || dir === 3 ? 0.10 : 0.17;
    const liftA = moving ? Math.max(0, step) * 0.09 : 0;
    const liftB = moving ? Math.max(0, -step) * 0.09 : 0;
    const fwdA = (dir === 2 || dir === 3) ? step * 0.16 * (dir === 3 ? 1 : -1) : 0;
    if (sitting && dir === 1) {
      // Facing away: feet are forward, under the desk and behind the
      // chair back, so no foot discs south of the seat.
    } else if (sitting && (dir === 2 || dir === 3)) {
      // Profile seat: both feet land in front of the seat, on the
      // facing side, not one on each side of the chair.
      const fx = dir === 3 ? 1 : -1;
      quadW(x + fx * 0.20 - 0.12, feetY - 0.14, 0.25, 0.15, DISC, 0.16, 0.13, 0.16, 0.95);
      quadW(x + fx * 0.26 - 0.12, feetY - 0.05, 0.25, 0.15, DISC, 0.22, 0.18, 0.22, 0.95);
    } else {
      quadW(x + sitDx - spread - 0.13 + fwdA, feetY - 0.10 - liftA - bounce, 0.27, 0.17, DISC, 0.16, 0.13, 0.16, 0.95);
      quadW(x + sitDx + spread - 0.13 - fwdA, feetY - 0.10 - liftB - bounce, 0.27, 0.17, DISC, 0.22, 0.18, 0.22, 0.95);
    }
    // body: custom avatar if available, else built-in model
    // Fractional frame: smooth walk/dance/wave interpolation in avatar.js.
    const frame = moving ? ((phase / (Math.PI / 2)) % 4 + 4) % 4
      : dancing ? (time * 6) % 4
      : waving ? (time * 4) % 2 : 0;
    const custom = p.npc ? null : avatarRegion(p, dir, frame, sitting, emote,
      { time, speaking: !!p.speaking, typing: !!p.typing });
    let bw = 0.94, bh = 1.30;
    if (custom) { bw = 0.98; bh = clamp(bw * custom.aspect, 1.02, 1.48); }
    // Seated body is narrower and drawn 0.16 higher so the chair back
    // stays visible on both sides and above the shoulders instead of
    // being swallowed by (or swallowing) the avatar.
    if (sitting) { bw *= 0.88; bh *= 0.86; }
    const tilt = dancing ? Math.sin(time * 7 + x) * 0.11
      : waving ? Math.sin(time * 6 + x) * 0.05
      : moving ? step * 0.045 : Math.sin(time * 1.6 + x) * 0.008;
    const bodyX = x + sitDx * 0.3;
    const baseY = (sitting ? y + 0.20 + sitDy * 0.3 : y + 0.26) - bob - bounce;
    if (custom) {
      setTex(texAvatar);
      quadRotW(bodyX, baseY, bw, bh, custom, tilt, 1, 1, 1, 1);
      setTex(texAtlas);
    } else if (p.npc) {
      // Grandma Rose: slight hunch while sweeping/dusting
      const hunch = (p.task === 'sweep' || p.task === 'dust')
        ? Math.sin(time * 2.6) * 0.05 + 0.06 : 0;
      quadRotW(bodyX, baseY, bw * 0.92, bh * 0.94, U('grandma_' + dir),
        tilt + hunch, 1, 1, 1, 1);
    } else {
      const av = clamp(p.avatar | 0, 0, 7);
      quadRotW(bodyX, baseY, bw, bh, U('avatar' + av + '_' + dir), tilt, 1, 1, 1, 1);
    }
    // Grandma's tools + cleaning particles. The broom is anchored
    // by its head on the floor and its handle through her hands:
    // quadRotW rotates around the bottom-centre (the straw head), so
    // given head point H and handle-top point T the rotation is
    // atan2(Tx-Hx, Hy-Ty) and the length is |T-H|. Hands are drawn
    // as skin discs over the handle so the grip reads clearly.
    if (p.npc) {
      const fx = dir === 3 ? 1 : dir === 2 ? -1 : 0;
      const fy = dir === 0 ? 1 : dir === 1 ? -1 : 0;
      const hand = (hx, hy) => {
        quadW(hx - 0.085, hy - 0.075, 0.17, 0.15, DISC, 0.95, 0.77, 0.61, 1);
        quadW(hx - 0.05, hy - 0.045, 0.10, 0.09, DISC, 0.98, 0.83, 0.68, 1);
      };
      const broom = (hx, hy, tx, ty, wdt) => {
        const len = Math.hypot(tx - hx, ty - hy);
        quadRotW(hx, hy, wdt, len, U('broom'),
          Math.atan2(tx - hx, hy - ty), 1, 1, 1, 1);
        return len;
      };
      if (p.task === 'sweep') {
        // Head sweeps an arc on the floor in front of her; hands
        // follow at a fraction of the arc, handle stays in her grip.
        const swing = Math.sin(time * 2.6);
        const arcX = fx !== 0 ? fx * 0.58 : swing * 0.58;
        const arcY = fy !== 0 ? 0.36 + fy * 0.10 : 0.36 + swing * 0.16;
        const hx = x + arcX, hy = y + arcY;
        // swept-clean arc trail on the floor
        quadW(hx - 0.34, hy - 0.10, 0.68, 0.24, DISC, 0.35, 0.28, 0.18, 0.22);
        const handX = x + arcX * 0.38, handY = y - 0.16;
        const topX = handX + (handX - hx) * 0.55;
        const topY = handY + (handY - hy) * 0.55;
        broom(hx, hy, topX, topY, 0.60);
        hand(handX, handY);
        hand(handX + (hx - handX) * 0.34, handY + (hy - handY) * 0.34);
        // dust puffs kicked up at the straw contact point
        if (quality > 0) for (let i = 0; i < 8; i++) {
          const cyc = frac(time / 1.0 + i / 8);
          const px2 = hx + Math.sin(i * 7.3) * 0.16 + swing * cyc * 0.22;
          const py2 = hy - 0.04 - cyc * 0.30;
          const ps = 0.05 + cyc * 0.13;
          glowW(px2 - ps / 2, py2 - ps / 2, ps, ps, DISC, 0.93, 0.87, 0.75,
            0.55 * (1 - cyc));
        }
      } else if (p.task === 'dust') {
        // Duster tip touches the surface in front of her and wipes
        // side to side; handle runs back into her hand.
        const wave = Math.sin(time * 5.2);
        const side = fx !== 0 ? fx : 1;
        const tipX = x + (fx !== 0 ? fx * 0.62 : wave * 0.30);
        const tipY = baseY - bh * 0.80 + (fx !== 0 ? wave * 0.14 : Math.abs(wave) * 0.05);
        const handX = x + side * 0.26, handY = y - 0.18;
        const cx = (tipX + handX) / 2, cy = (tipY + handY) / 2;
        const len = Math.hypot(tipX - handX, tipY - handY) * 1.25;
        quadRotC(cx, cy, 0.44, len, U('duster'),
          Math.atan2(-(tipX - handX), -(tipY - handY)), 1, 1, 1, 1);
        hand(handX, handY);
        // sparkle + contact ring at the wipe point
        quadW(tipX - 0.16, tipY - 0.10, 0.32, 0.20, RING, 1, 0.95, 0.70, 0.55);
        if (quality > 0) for (let i = 0; i < 7; i++) {
          const cyc = frac(time / 0.9 + i / 7);
          const px2 = tipX + Math.sin(i * 5.1 + time * 2) * 0.20;
          const py2 = tipY - 0.06 - cyc * 0.38;
          const ps = 0.045 + cyc * 0.055;
          glowW(px2 - ps / 2, py2 - ps / 2, ps, ps, DOT, 1.0, 0.92, 0.62,
            0.9 * (1 - cyc));
        }
      } else if (p.task === 'walk') {
        // Carried grounded: straw head skims the floor beside her,
        // handle up through her hand, gentle bob with her steps.
        const side = dir === 2 ? -1 : 1;
        const hx = x + side * 0.44, hy = y + 0.34 + Math.abs(step) * 0.03;
        const handX = x + side * 0.30, handY = y - 0.14 + step * 0.03;
        const topX = handX + (handX - hx) * 0.8;
        const topY = handY + (handY - hy) * 0.8;
        broom(hx, hy, topX, topY, 0.46);
        hand(handX, handY);
      } else if (p.task === 'rest') {
        // Broom leans against the bench, head on the floor.
        broom(x + 0.92, y + 0.36, x + 0.58, y - 0.62, 0.46);
      }
    }
    // wave hand / dance notes / hearts (emote 3)
    if (waving && !custom) {
      const hx = x + 0.42 + Math.sin(time * 9) * 0.10, hy = baseY - bh + 0.28;
      quadW(hx - 0.09, hy - 0.09, 0.18, 0.18, DOT, 0.96, 0.78, 0.62, 1);
    }
    if (dancing && quality > 0) {
      for (let i = 0; i < 3; i++) {
        const cyc = frac(time * 0.7 + i / 3 + x * 0.13);
        const nx = x + (i - 1) * 0.34 + Math.sin(time * 3 + i * 2) * 0.08;
        const ny = baseY - bh - 0.05 - cyc * 0.55;
        glowW(nx - 0.055, ny - 0.055, 0.11, 0.11, DOT, 0.55, 0.85, 1.0, 0.9 * (1 - cyc));
        glowW(nx + 0.04, ny - 0.20, 0.035, 0.16, WHITE, 0.55, 0.85, 1.0, 0.9 * (1 - cyc));
      }
    }
    if (emote === 3) {
      for (let i = 0; i < 3; i++) {
        const cyc = frac(time * 0.55 + i / 3 + y * 0.17);
        const hx = x + Math.sin(time * 2.4 + i * 2.1) * 0.30;
        const hy = baseY - bh - cyc * 0.6;
        const s = 0.13 + cyc * 0.05;
        glowW(hx - s / 2, hy - s / 2, s, s, DOT, 0.98, 0.45, 0.62, 0.95 * (1 - cyc));
      }
    }
    // status dot (white rim + colored core), stays readable at night
    const sc = STATUS_COLOR[clamp(p.status | 0, 0, 2)];
    const dx = bodyX + 0.27, dy = baseY - bh + 0.06;
    glowW(dx - 0.145, dy - 0.145, 0.29, 0.29, DOT, 1, 1, 1, 1);
    glowW(dx - 0.105, dy - 0.105, 0.21, 0.21, DOT, sc[0], sc[1], sc[2], 1);
  }

  // ---- ambient particles (deterministic, stateless) ----
  function drawParticles(time, qMul, viewL, viewT, viewW, viewH, feed) {
    // sun / moon + stars + dusk birds live in screen space, drawn earlier.
    // dust motes drifting in light
    if (pal.dustA > 0.03) {
      const n = Math.round(64 * qMul);
      for (let i = 0; i < n; i++) {
        const h1 = hash1(i), h2 = hash1(i + 500), h3 = hash1(i + 1000);
        const px = viewL + frac(h1 + time * 0.006 * (0.5 + h3)) * viewW;
        const py = viewT + frac(h2 + Math.sin(time * 0.24 + i) * 0.012) * viewH;
        const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * (0.7 + h3) + i * 1.7));
        const s = 0.025 + h3 * 0.045;
        glowW(px - s / 2, py - s / 2, s, s, DOT, 1.0, 0.88, 0.66, 0.34 * pal.dustA * tw);
      }
    }
    // terrace leaves
    const terrVisible = viewL < TERRACE.x + TERRACE.w && viewL + viewW > TERRACE.x &&
      viewT < TERRACE.y + TERRACE.h && viewT + viewH > TERRACE.y;
    if (terrVisible) {
      const n = Math.round(26 * qMul);
      for (let i = 0; i < n; i++) {
        const h1 = hash1(i + 2000), h2 = hash1(i + 2500), h3 = hash1(i + 3000);
        const cyc = frac(time / (6 + h3 * 4) + h1);
        const lx = TERRACE.x + 1 + h2 * (TERRACE.w - 3) + cyc * 2.2 + Math.sin(time * 1.6 + i * 2.3) * 0.35;
        const ly = TERRACE.y + 1 + h3 * (TERRACE.h - 4) + cyc * 1.6;
        const a = Math.sin(cyc * Math.PI) * 0.85;
        const amber = h1 > 0.62;
        quadRotC(lx, ly, 0.16, 0.10, DISC,
          time * (1.2 + h3) + i, amber ? 0.90 : 0.38, amber ? 0.58 : 0.66, amber ? 0.24 : 0.30, a);
      }
      // fireflies at dusk/night
      if (pal.fireflyA > 0.03) {
        const nf = Math.round(22 * qMul);
        for (let i = 0; i < nf; i++) {
          const h1 = hash1(i + 4000), h2 = hash1(i + 4500);
          const fx = TERRACE.x + 1 + h1 * (TERRACE.w - 2) + Math.sin(time * 0.5 + i * 1.9) * 0.7;
          const fy = TERRACE.y + 1 + h2 * (TERRACE.h - 2) + Math.cos(time * 0.42 + i * 2.6) * 0.5;
          const blink = Math.pow(Math.max(0, Math.sin(time * (1.1 + h1) + i * 2.4)), 3);
          glowW(fx - 0.16, fy - 0.16, 0.32, 0.32, DISC, 0.85, 1.0, 0.45, 0.5 * pal.fireflyA * blink);
          glowW(fx - 0.035, fy - 0.035, 0.07, 0.07, DOT, 0.95, 1.0, 0.65, 0.95 * pal.fireflyA * blink);
        }
      }
    }
    // coffee steam
    for (let ci = 0; ci < Math.min(coffees.length, 5); ci++) {
      const o = coffees[ci], cx = o.x + o.w / 2, topY = o.y - 0.35;
      const n = Math.round(6 * qMul) + 2;
      for (let i = 0; i < n; i++) {
        const cyc = frac(time / 2.4 + i / n + hash1(ci * 31 + i));
        const sx = cx + Math.sin(cyc * 5.2 + i * 1.8) * 0.09;
        const sy = topY - cyc * 0.95;
        const s = 0.13 + cyc * 0.34;
        glowW(sx - s / 2, sy - s / 2, s, s, DISC, 0.96, 0.94, 0.92,
          0.20 * Math.sin(cyc * Math.PI));
      }
    }
    // pond ripples + sparkle + swimming koi (+ feed-the-fish)
    for (const o of ponds) {
      const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
      // Seven koi swim smooth Lissajous paths inside the pond ellipse,
      // heading along their velocity, tails alternating frames, with a
      // soft shadow under each and an occasional surface ripple/bubble.
      // When feed pellets land (view.feed {x, y, age}), every koi
      // gathers at the feeding point, nibbles there a few seconds,
      // then blends back to its normal path.
      const FISH = 7;
      const feedAge = feed && isFinite(feed.age) ? feed.age : -1;
      const feeding = feedAge >= 0 && feedAge < 8 &&
        feed.x > o.x - 0.5 && feed.x < o.x + o.w + 0.5 &&
        feed.y > o.y - 0.5 && feed.y < o.y + o.h + 0.5;
      const smooth = (a, b, t) => { const u = clamp((t - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
      const gather = feeding ? smooth(0.15, 1.9, feedAge) * (1 - smooth(5.6, 7.6, feedAge)) : 0;
      const fishPos = (i, t) => {
        const h1 = hash1(i * 17 + 400), h2 = hash1(i * 29 + 700);
        const sp = 0.16 + h1 * 0.13;
        const ph = h2 * Math.PI * 2;
        const rx = o.w * (0.20 + h1 * 0.13), ry = o.h * (0.18 + h2 * 0.13);
        const dir = i % 2 ? -1 : 1;
        const a = t * sp * Math.PI * 2 * dir + ph;
        let fx = cx + Math.cos(a) * rx + Math.sin(a * 2.3 + ph) * o.w * 0.045;
        let fy = cy + Math.sin(a) * ry + Math.cos(a * 1.7 + ph) * o.h * 0.05;
        if (gather > 0) {
          // Ring slot around the pellets, slowly circling/nibbling.
          const slot = i / FISH * Math.PI * 2 + t * 0.55 * (i % 2 ? -1 : 1);
          const gr = 0.42 + h1 * 0.5;
          const gx = feed.x + Math.cos(slot) * gr;
          const gy = feed.y + Math.sin(slot) * gr * 0.62;
          fx += (gx - fx) * gather;
          fy += (gy - fy) * gather;
        }
        return [fx, fy];
      };
      for (let i = 0; i < FISH; i++) {
        const h1 = hash1(i * 17 + 400), h2 = hash1(i * 29 + 700);
        const [fx, fy] = fishPos(i, time);
        const [nx2, ny2] = fishPos(i, time + 0.06);
        const heading = Math.atan2(ny2 - fy, nx2 - fx);
        const wiggle = Math.sin(time * (7 + h1 * 4) + i * 2.1) * 0.16;
        const len = 1.05 + h2 * 0.5, wid = len * 0.56;
        const depth = gather > 0.4 ? 1 : 0.82 + 0.18 * Math.sin(time * 0.7 + i * 1.7);
        glowW(fx - len * 0.42 + 0.05, fy - wid * 0.30 + 0.07, len * 0.84, wid * 0.62,
          DISC, 0.05, 0.22, 0.28, 0.30 * depth);
        const frame = Math.sin(time * (7 + h1 * 4) + i * 2.1) > 0 ? 'a' : 'b';
        const reg = U('koi' + (i % 4) + frame);
        quadRotC(fx, fy, len, wid, reg, heading + wiggle,
          0.96, 1.0, 1.0, 0.90 + 0.10 * depth);
        // ripple ring when a fish nears the surface / nibbles pellets
        const surf = gather > 0.4 ? 1 : Math.max(0, Math.sin(time * 0.7 + i * 1.7));
        if (surf > 0.86) {
          const cyc = frac(time / 1.4 + i * 0.37);
          const rw = len * (0.5 + cyc * 1.1);
          glowW(fx - rw / 2, fy - rw * 0.22, rw, rw * 0.44, RING,
            0.85, 0.96, 1.0, 0.4 * (1 - cyc) * surf);
        }
        // rising bubbles (more while feeding)
        if (quality > 0) for (let bI = 0; bI < (gather > 0.4 ? 3 : 2); bI++) {
          const cyc = frac(time / 2.2 + i * 0.31 + bI * 0.5);
          const bx = fx - Math.cos(heading) * len * 0.3 + Math.sin(cyc * 9 + i) * 0.05;
          const by = fy - Math.sin(heading) * len * 0.3 - cyc * 0.22;
          const bs = 0.035 + cyc * 0.05;
          glowW(bx - bs / 2, by - bs / 2, bs, bs, RING, 0.9, 0.98, 1.0, 0.55 * (1 - cyc));
        }
      }
      // Feed pellets: scatter on the water, ripple, then sink away
      // as the koi eat them.
      if (feeding && feedAge < 5.5) {
        for (let i = 0; i < 16; i++) {
          const h1 = hash1(i * 41 + 900), h2 = hash1(i * 53 + 1200);
          const px2 = feed.x + (h1 - 0.5) * 1.15;
          const py2 = feed.y + (h2 - 0.5) * 0.7;
          const sink = clamp(feedAge / 5.5, 0, 1);
          const ps = 0.075 * (1 - sink * 0.55);
          glowW(px2 - ps / 2, py2 - ps / 2, ps, ps, DOT,
            0.55, 0.38, 0.20, 0.95 * (1 - sink * sink));
        }
        if (feedAge < 2.4) for (let i = 0; i < 3; i++) {
          const cyc = frac(feedAge / 1.6 + i / 3);
          const rw = 0.5 + cyc * 2.4;
          glowW(feed.x - rw / 2, feed.y - rw * 0.22, rw, rw * 0.44, RING,
            0.88, 0.97, 1.0, 0.55 * (1 - cyc));
        }
      }
      for (let i = 0; i < 3; i++) {
        const cyc = frac(time / 3.2 + i / 3 + hash2(Math.round(o.x), Math.round(o.y)));
        const rw = o.w * (0.18 + cyc * 0.72), rh = o.h * (0.18 + cyc * 0.72);
        glowW(cx - rw / 2, cy - rh / 2, rw, rh, RING, 0.75, 0.92, 1.0, 0.38 * (1 - cyc));
      }
      if (quality > 0) {
        const n = Math.round(10 * qMul);
        for (let i = 0; i < n; i++) {
          const sx = o.x + hash2(i * 3, Math.round(o.x * 4)) * o.w;
          const sy = o.y + hash2(Math.round(o.y * 4), i * 5) * o.h;
          const tw = Math.pow(Math.max(0, Math.sin(time * 2.2 + i * 2.7)), 4);
          glowW(sx - 0.05, sy - 0.03, 0.10, 0.06, DISC, 0.9, 0.98, 1.0, 0.7 * tw);
        }
      }
    }
    // fountain droplets + base ripple
    for (const o of fountains) {
      const cx = o.x + o.w / 2, topY = o.y - 0.42, baseY = o.y + o.h * 0.55;
      const n = Math.round(20 * qMul) + 4;
      for (let i = 0; i < n; i++) {
        const h1 = hash1(i + 6000), h2 = hash1(i + 6500);
        const cyc = frac(time / 0.95 + h1);
        const vx = (h2 - 0.5) * o.w * 0.85;
        const dx = cx + vx * cyc;
        const dy = topY - (cyc * 1.5 - cyc * cyc * 1.9) * 0.62 + (baseY - topY) * cyc * cyc * 0.55;
        const s = 0.045 + h2 * 0.03;
        glowW(dx - s / 2, dy - s / 2, s, s, DOT, 0.72, 0.90, 1.0, 0.85 * (1 - cyc * 0.4));
      }
      const cyc = frac(time / 2.6 + hash2(Math.round(o.x), 9));
      const rw = o.w * (0.3 + cyc * 0.6);
      glowW(cx - rw / 2, baseY - rw * 0.16, rw, rw * 0.32, RING, 0.75, 0.92, 1.0, 0.35 * (1 - cyc));
    }
    // fireplace embers
    for (const o of fires) {
      const cx = o.x + o.w / 2, baseY = o.y + o.h;
      const n = Math.round(8 * qMul) + 2;
      for (let i = 0; i < n; i++) {
        const cyc = frac(time / 1.6 + hash1(i + 7000));
        const ex = cx + (hash1(i + 7500) - 0.5) * o.w * 0.4 + Math.sin(time * 3 + i * 2) * 0.05;
        const ey = baseY - 0.25 - cyc * 1.05;
        const s = 0.04 * (1 - cyc * 0.6);
        glowW(ex - s / 2, ey - s / 2, s, s, DOT, 1.0, 0.62, 0.22, 0.9 * (1 - cyc));
      }
    }
  }


  // Live clock hands (correct local time, smooth second hand).
  function drawClockHands(cx, cy, r) {
    const now = new Date();
    const sec = now.getSeconds() + now.getMilliseconds() / 1000;
    const min = now.getMinutes() + sec / 60;
    const hr = (now.getHours() % 12) + min / 60;
    const hand = (ang, len, wid, col) => {
      const dx = Math.sin(ang) * len, dy = -Math.cos(ang) * len;
      quadRotC(cx + dx / 2, cy + dy / 2, wid, len, WHITE, -ang, col[0], col[1], col[2], 1);
    };
    hand(hr / 12 * Math.PI * 2, r * 0.55, r * 0.13, [0.16, 0.18, 0.22]);
    hand(min / 60 * Math.PI * 2, r * 0.82, r * 0.09, [0.16, 0.18, 0.22]);
    hand(sec / 60 * Math.PI * 2, r * 0.90, r * 0.035, [0.88, 0.35, 0.22]);
    glowW(cx - r * 0.07, cy - r * 0.07, r * 0.14, r * 0.14, DISC, 0.88, 0.35, 0.22, 1);
  }
  // Animated fireplace flames: layered flickering tongues.
  function drawFlames(d, time) {
    const cx = d.x + d.w / 2, base = d.y + d.h * 0.90;
    const tongues = [[0, 1.0, 0.30], [-0.16, 0.72, 0.22], [0.16, 0.78, 0.22], [-0.07, 0.55, 0.16], [0.07, 0.48, 0.14]];
    tongues.forEach(([off, hf, wf], i) => {
      const flick = 0.82 + 0.18 * Math.sin(time * (7 + i * 1.7) + i * 2.4 + d.x)
        + 0.08 * Math.sin(time * 13.1 + i * 5.0);
      const fh = d.h * 0.62 * hf * flick, fw = d.w * wf * (2 - flick) * 0.9;
      const sway = Math.sin(time * 3.1 + i * 1.9) * d.w * 0.02;
      glowW(cx + off * d.w - fw / 2 + sway, base - fh, fw, fh, DISC, 0.96, 0.42, 0.12, 0.85);
      glowW(cx + off * d.w - fw * 0.32 + sway, base - fh * 0.78, fw * 0.64, fh * 0.78, DISC, 1.0, 0.66, 0.20, 0.9);
      glowW(cx + off * d.w - fw * 0.16 + sway, base - fh * 0.5, fw * 0.32, fh * 0.5, DISC, 1.0, 0.90, 0.55, 0.95);
    });
    // mantel candle flames
    for (const sx of [0.795, 0.86]) {
      const fl = 0.85 + 0.15 * Math.sin(time * 11 + sx * 40);
      glowW(d.x + d.w * sx - 0.035, d.y + d.h * 0.045 - 0.09 * fl, 0.07, 0.11 * fl, DISC, 1.0, 0.72, 0.30, 0.95);
    }
    drawClockHands(cx, d.y + d.h * 0.062, d.w * 0.062);
  }
  function draw(view) {
    const nowTs = performance.now();
    view = view || {};
    // Adaptive-resolution governor. A backing-store resize visibly pops
    // the whole scene's colour/sharpness, so it must be rare and never
    // land mid-move if that can be helped:
    //  - isolated hitches decay away instead of accumulating forever
    //    (the old counter never reset on normal 60Hz frames, so any 12
    //    hitches over a session stepped the resolution down);
    //  - stepping down needs sustained overload, stepping up needs a
    //    long run of on-time frames, with a cooldown between changes
    //    (the old governor could step every 12 slow frames and bounce
    //    back up after 300 fast ones: a resolution yo-yo while moving);
    //  - a pending change is applied once the avatar stops moving, or
    //    after 2.5s at the latest if overload persists.
    if (lastDrawTs) {
      const gap = nowTs - lastDrawTs;
      if (gap > 27 && gap < 400) {
        fastFrames = 0;
        slowFrames = Math.min(slowFrames + 1, 90);
      } else if (gap <= 20) {
        slowFrames = Math.max(0, slowFrames - 2);
        fastFrames++;
      } else if (gap < 400) {
        slowFrames = Math.max(0, slowFrames - 1);
        fastFrames = 0;
      }
      const scaleCap = softwareGPU ? 0.62 : 1;
      if (!pendingScale && nowTs - lastScaleChangeTs > 4000) {
        if (slowFrames >= 45 && autoScale > 0.35) {
          pendingScale = Math.max(0.35, autoScale * 0.85);
          pendingScaleSince = nowTs;
        } else if (fastFrames >= 1200 && autoScale < scaleCap &&
                   nowTs - lastScaleChangeTs > 8000) {
          pendingScale = Math.min(scaleCap, autoScale * 1.06);
          pendingScaleSince = nowTs;
        }
      }
      if (pendingScale) {
        const moving = !!(view.me && view.me.moving);
        if (!moving || nowTs - pendingScaleSince > 2500) {
          autoScale = pendingScale;
          pendingScale = 0;
          slowFrames = 0; fastFrames = 0;
          lastScaleChangeTs = nowTs;
          resize(true);
        }
      }
      // Apply a deferred URL-bar height once it is stable and the
      // avatar has stopped (or after 1.5s regardless, so a genuinely
      // resized window is not left stretched).
      if (pendingCssH && nowTs - pendingCssSince > 300 &&
          (!(view.me && view.me.moving) || nowTs - pendingCssSince > 1500)) {
        resize(true);
      }
    }
    lastDrawTs = nowTs;
    if (destroyed) return;
    const objects = Array.isArray(view.objects) ? view.objects : [];
    const zones = Array.isArray(view.zones) ? view.zones : [];
    const peers = Array.isArray(view.peers) ? view.peers : [];
    const me = view.me && isFinite(view.me.x) ? view.me : null;
    const time = isFinite(view.time) ? view.time : 0;
    frameNo++;
    const q = view.quality == null ? 2 : clamp(view.quality | 0, 0, 2);
    if (q !== quality) { quality = q; resize(true); }
    else if (frameNo % 20 === 0) resize(); // layout reads are not free
    const qMul = quality === 0 ? 0.35 : quality === 1 ? 0.7 : 1.15;

    // ---- day phase (cross-fade) ----
    phaseTarget = view.dayPhase == null ? phaseTarget : clamp(view.dayPhase | 0, 0, 2);
    let dt = lastTime >= 0 ? time - lastTime : 0.016;
    dt = clamp(dt, 0.001, 0.1);
    if (!phaseInit) { phaseVal = phaseTarget; phaseInit = true; }
    else phaseVal += clamp(phaseTarget - phaseVal, -dt / 2.2, dt / 2.2);
    updatePalette();
    tR = pal.amb[0]; tG = pal.amb[1]; tB = pal.amb[2];

    // ---- zoom + camera ----
    if (isFinite(view.zoom)) zoomTarget = clamp(view.zoom, 0.45, 2.4);
    zoomCur += (zoomTarget - zoomCur) * (1 - Math.exp(-dt * 5));
    if (Math.abs(zoomTarget - zoomCur) < 0.001) zoomCur = zoomTarget;
    const follow = view.follow && isFinite(view.follow.x) && isFinite(view.follow.y) ? view.follow : null;
    const ts = targetScale();
    const tx = follow ? follow.x : me ? me.x : MAP_W / 2;
    const ty = follow ? follow.y + 0.2 : me ? me.y + 0.2 : MAP_H / 2;
    if (!camInit || Math.abs(tx - camX) > 16 || Math.abs(ty - camY) > 16) {
      camX = tx; camY = ty; scale = ts; camInit = true;
    } else {
      const k = 1 - Math.exp(-dt * 5.5);
      camX += (tx - camX) * k;
      camY += (ty - camY) * k;
      scale += (ts - scale) * (1 - Math.exp(-dt * 4.5));
    }
    lastTime = time;
    const halfW = cssW / 2 / scale, halfH = cssH / 2 / scale;
    camX = halfW * 2 >= MAP_W + 4 ? MAP_W / 2 : clamp(camX, halfW - 2, MAP_W - halfW + 2);
    camY = halfH * 2 >= MAP_H + 5 ? MAP_H / 2 : clamp(camY, halfH - 2.5, MAP_H - halfH + 2.5);
    const viewL = camX - halfW, viewT = camY - halfH, viewW = halfW * 2, viewH = halfH * 2;
    const inView = (x, y, w, h, m) =>
      x + w > viewL - m && x < viewL + viewW + m && y + h > viewT - m && y < viewT + viewH + m;

    quadCount = 0; flushStart = 0; curTex = null;
    gl.clearColor(pal.backBot[0], pal.backBot[1], pal.backBot[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(prog);
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    setTex(texAtlas);

    // ---- backdrop: sky gradient, stars, sun/moon, dusk birds ----
    {
      const sr = tR, sg = tG, sb = tB; tR = 1; tG = 1; tB = 1;
      quadGradPx(0, 0, cssW, cssH, pal.backTop, pal.backBot);
      if (pal.starA > 0.03) {
        const n = Math.round(90 * qMul);
        for (let i = 0; i < n; i++) {
          const sx = hash1(i + 8000) * cssW, sy = hash1(i + 8500) * cssH * 0.75;
          const tw = 0.4 + 0.6 * Math.abs(Math.sin(time * (0.6 + hash1(i + 9000)) + i));
          const s = 1.2 + hash1(i + 9500) * 1.8;
          quadPx(sx, sy, s, s, DOT, 0.92, 0.95, 1.0, 0.85 * pal.starA * tw);
        }
      }
      // sun (day) -> low orange (dusk) -> moon (night), top-right
      const sunX = cssW * 0.84;
      const sunY = cssH * (phaseVal < 1 ? lerp(0.13, 0.30, phaseVal) : lerp(0.30, 0.12, phaseVal - 1));
      const sunR = Math.min(cssW, cssH) * 0.055;
      const nightMix = clamp(phaseVal - 1, 0, 1);
      const sunCol = [lerp(1.0, 0.88, nightMix), lerp(phaseVal < 1 ? lerp(0.86, 0.55, phaseVal) : 0.55, 0.92, nightMix),
        lerp(0.55, 1.0, nightMix)];
      quadPx(sunX - sunR * 3.2, sunY - sunR * 3.2, sunR * 6.4, sunR * 6.4, DISC,
        sunCol[0], sunCol[1], sunCol[2], 0.20 * pal.sunA);
      quadPx(sunX - sunR, sunY - sunR, sunR * 2, sunR * 2, DOT,
        sunCol[0], sunCol[1], sunCol[2], 0.95 * pal.sunA);
      if (nightMix > 0.4) // moon crescent shadow
        quadPx(sunX - sunR * 0.35, sunY - sunR * 1.05, sunR * 1.7, sunR * 1.7, DOT,
          pal.backTop[0], pal.backTop[1], pal.backTop[2], 0.9 * nightMix);
      const duskW = clamp(1 - Math.abs(phaseVal - 1), 0, 1);
      if (duskW > 0.15 && quality > 0) {
        for (let i = 0; i < 5; i++) {
          const cyc = frac(time * 0.016 + hash1(i + 10000));
          const bx = cyc * (cssW + 160) - 80;
          const by = cssH * (0.10 + hash1(i + 10500) * 0.14) + Math.sin(time * 0.9 + i * 2) * 7;
          const flap = Math.sin(time * 7 + i * 1.8) * 0.55;
          const bw2 = 13, bh2 = 3.2;
          // two wing quads (screen-space rotation via corner math)
          for (let sgn = -1; sgn <= 1; sgn += 2) {
            const rot = sgn * (0.25 + flap * 0.5);
            const cos = Math.cos(rot), sin = Math.sin(rot);
            const ex = bx + sgn * bw2 * cos, ey = by + sgn * bw2 * sin - Math.abs(flap) * 4;
            vertI = 0;
            pushVert(bx, by - bh2 / 2, WHITE.u0, WHITE.v0, 0.10, 0.08, 0.12, 0.75 * duskW);
            pushVert(ex, ey - bh2 / 2, WHITE.u1, WHITE.v0, 0.10, 0.08, 0.12, 0.75 * duskW);
            pushVert(bx, by + bh2 / 2, WHITE.u0, WHITE.v1, 0.10, 0.08, 0.12, 0.75 * duskW);
            pushVert(ex, ey - bh2 / 2, WHITE.u1, WHITE.v0, 0.10, 0.08, 0.12, 0.75 * duskW);
            pushVert(ex, ey + bh2 / 2, WHITE.u1, WHITE.v1, 0.10, 0.08, 0.12, 0.75 * duskW);
            pushVert(bx, by + bh2 / 2, WHITE.u0, WHITE.v1, 0.10, 0.08, 0.12, 0.75 * duskW);
            quadCount++;
          }
        }
      }
      tR = sr; tG = sg; tB = sb;
    }

    // ---- map base / drop shadow ----
    quadW(-0.85, -0.35, MAP_W + 1.7, MAP_H + 1.55, ROUNDED, 0, 0, 0, 0.42);
    quadW(-0.38, -0.42, MAP_W + 0.76, MAP_H + 0.84, ROUNDED, 0.30, 0.21, 0.15, 1);
    quadW(-0.20, -0.24, MAP_W + 0.40, MAP_H + 0.48, ROUNDED, 0.42, 0.30, 0.20, 1);

    // ---- floors (zone grid cached; smallest overlapping zone wins) ----
    let checksum = zones.length * 7919;
    for (const z of zones) checksum += (z.id | 0) * 131 + z.x * 17 + z.y * 31 + z.w * 7 + z.h * 13;
    if (checksum !== zoneChecksum) {
      zoneChecksum = checksum;
      zoneGrid.fill(7);
      for (let zy = 0; zy < MAP_H; zy++) for (let zx = 0; zx < MAP_W; zx++) {
        let best = 7, area = Infinity;
        for (const z of zones) {
          // Paint floors flush to walls (FLOOR_RECT), not just to
          // the gameplay zone rect, so no corridor strip shows
          // between a room floor and its wall/partition.
          const fr = FLOOR_RECT[clamp(z.id | 0, 0, 13)];
          const rx = fr ? fr[0] : z.x, ry = fr ? fr[1] : z.y;
          const rw = fr ? fr[2] : z.w, rh = fr ? fr[3] : z.h;
          if (zx + 0.5 >= rx && zx + 0.5 < rx + rw && zy + 0.5 >= ry && zy + 0.5 < ry + rh) {
            const a = rw * rh;
            if (a <= area) { area = a; best = clamp(z.id | 0, 0, 13); }
          }
        }
        zoneGrid[zy * MAP_W + zx] = best;
      }
    }
    const x0 = Math.max(0, Math.floor(viewL - 1)), x1 = Math.min(MAP_W - 1, Math.ceil(viewL + viewW + 1));
    const y0 = Math.max(0, Math.floor(viewT - 1)), y1 = Math.min(MAP_H - 1, Math.ceil(viewT + viewH + 1));
    const uvScratch = draw.uvScratch || (draw.uvScratch = [0, 0, 0, 0]);
    for (let ty2 = y0; ty2 <= y1; ty2++) for (let tx2 = x0; tx2 <= x1; tx2++) {
      const zid = zoneGrid[ty2 * MAP_W + tx2];
      const st = ZONE_STYLE[zid], reg = zoneFloorReg[zid];
      const t = 0.985 + hash2(tx2, ty2) * 0.03;
      let tr = t * st.tint[0], tg = t * st.tint[1], tb = t * st.tint[2];
      if (zid === 9 && ((tx2 + ty2) & 1)) { tr *= 1.10; tg *= 0.94; tb *= 1.12; } // game checker
      { // warm rooms stay warm after dark, cool rooms go blue
        const nightMix = clamp(phaseVal - 0.6, 0, 1) * ZONE_WARM[zid];
        tr *= 1 + nightMix * 0.30; tg *= 1 + nightMix * 0.12; tb *= 1 - nightMix * 0.10;
      }
      if (zid === 8 && (ty2 & 1)) { tr *= 0.96; tg *= 0.95; }                    // library rows
      const span = st.span;
      const du = (reg.u1 - reg.u0) / span, dv = (reg.v1 - reg.v0) / span;
      const u0 = reg.u0 + (tx2 % span) * du, v0 = reg.v0 + (ty2 % span) * dv;
      uvScratch[0] = u0; uvScratch[1] = v0; uvScratch[2] = u0 + du; uvScratch[3] = v0 + dv;
      quadW(tx2, ty2, 1.012, 1.012, reg, tr, tg, tb, 1, false, uvScratch);
      if (zid === 10 && quality > 0 && hash2(tx2 * 3 + 1, ty2 * 5 + 2) > 0.80)
        quadW(tx2 + 0.08, ty2 + 0.16, 0.84, 0.68, DISC, 0.30, 0.58, 0.28, 0.20); // grass patch
    }
    // zone inlay borders + light pools (brighter/warmer at night)
    for (const z of zones) {
      const zid = clamp(z.id | 0, 0, 13);
      if (zid === 7 || !inView(z.x, z.y, z.w, z.h, 1)) continue;
      const st = ZONE_STYLE[zid], c = st.inlay;
      // Inlay border sits well inside the room (0.55 from the floor
      // edge at the wall) so it reads as a floor border, not as a
      // glowing gap line along the wall/partition.
      const fr = FLOOR_RECT[zid];
      const fx = fr ? fr[0] : z.x, fy = fr ? fr[1] : z.y;
      const fw = fr ? fr[2] : z.w, fh = fr ? fr[3] : z.h;
      const ix = fx + 0.55, iy = fy + 0.55, iw = fw - 1.10, ih = fh - 1.10, lw = 0.07;
      const ia = 0.34 + 0.14 * pal.windowA; // wave100 stronger inlay
      glowW(ix, iy, iw, lw, WHITE, c[0], c[1], c[2], ia);
      glowW(ix, iy + ih - lw, iw, lw, WHITE, c[0], c[1], c[2], ia);
      glowW(ix, iy, lw, ih, WHITE, c[0], c[1], c[2], ia);
      glowW(ix + iw - lw, iy, lw, ih, WHITE, c[0], c[1], c[2], ia);
      // wave100: inner hairline + corner diamonds so room thresholds read
      const jx = ix + 0.22, jy = iy + 0.22, jw = iw - 0.44, jh = ih - 0.44;
      glowW(jx, jy, jw, 0.035, WHITE, c[0], c[1], c[2], ia * 0.8);
      glowW(jx, jy + jh - 0.035, jw, 0.035, WHITE, c[0], c[1], c[2], ia * 0.8);
      glowW(jx, jy, 0.035, jh, WHITE, c[0], c[1], c[2], ia * 0.8);
      glowW(jx + jw - 0.035, jy, 0.035, jh, WHITE, c[0], c[1], c[2], ia * 0.8);
      for (const [cx2, cy2] of [[ix, iy], [ix + iw, iy], [ix, iy + ih], [ix + iw, iy + ih]])
        glowW(cx2 - 0.14, cy2 - 0.14, 0.28, 0.28, DISC, c[0], c[1], c[2], ia + 0.25);
      glowW(z.x + z.w * 0.08, z.y + z.h * 0.08, z.w * 0.55, z.h * 0.55,
        DISC, st.light[0], st.light[1], st.light[2], st.lightA * pal.pool);
      glowW(z.x + z.w * 0.42, z.y + z.h * 0.42, z.w * 0.52, z.h * 0.52,
        DISC, st.light[0], st.light[1], st.light[2], st.lightA * 0.8 * pal.pool);
    }

    // wave100: lobby brass medallion + runner rails + marble sheen.
    // Flat decals on the wide central path: identity without crowding.
    if (inView(8, 36, 9, 13, 1)) {
      const mx = 12, my = 42.6;
      glowW(mx - 1.85, my - 1.12, 3.7, 2.24, RING, 0.72, 0.53, 0.20, 0.55);
      glowW(mx - 1.38, my - 0.82, 2.76, 1.64, RING, 0.08, 0.33, 0.18, 0.50);
      glowW(mx - 0.42, my - 0.26, 0.84, 0.52, DISC, 0.72, 0.53, 0.20, 0.45);
      glowW(mx - 0.16, my - 0.16, 0.32, 0.32, DOT, 0.08, 0.33, 0.18, 0.85);
      for (let i = 0; i < 12; i++) {
        const a = i / 12 * Math.PI * 2;
        glowW(mx + Math.cos(a) * 1.8 - 0.07, my + Math.sin(a) * 1.08 - 0.07,
          0.14, 0.14, DOT, 0.85, 0.65, 0.28, 0.8);
      }
      for (const rx of [10.35, 13.65]) // runner rails toward welcome desk
        glowW(rx - 0.045, 38.2, 0.09, 8.6, WHITE, 0.72, 0.53, 0.20, 0.45);
      for (let i = 0; i < 3; i++) { // glossy sheen bands over marble
        const sx = 3 + i * 7 + Math.sin(time * 0.25 + i * 2) * 0.4;
        quadGradW([[sx, 49.6, 0.10], [sx + 2.4, 49.6, 0.10],
          [sx + 5.2, 36.4, 0], [sx + 2.8, 36.4, 0]], 1, 0.96, 0.86);
      }
    }
    // ---- classify visible objects ----
    lamps.length = 0; fires.length = 0; coffees.length = 0;
    ponds.length = 0; fountains.length = 0; windows.length = 0;
    let n = 0;
    const pushEntry = (kind, obj, peer, baseY) => {
      let e = drawList[n];
      if (!e) { e = {}; drawList[n] = e; }
      e.kind = kind; e.obj = obj; e.peer = peer; e.baseY = baseY;
      n++;
    };
    for (const o of objects) {
      if (!inView(o.x, o.y - 1.6, o.w, o.h + 1.6, 1.5)) continue;
      if (o.type === 11) lamps.push(o);
      else if (o.type === 25) fires.push(o);
      else if (o.type === 8) coffees.push(o);
      else if (o.type === 18) ponds.push(o);
      else if (o.type === 23) fountains.push(o);
      else if (o.type === 24) windows.push(o);
      if (!FLAT_TYPES[o.type]) pushEntry(0, o, null, o.y + o.h);
    }
    // ---- flat objects (rugs, door mats, pond, round rug, path) ----
    for (const o of objects) {
      if (!FLAT_TYPES[o.type] || !inView(o.x, o.y, o.w, o.h, 1)) continue;
      if (o.type === 9) {
        // Per-room rug identity: pick the rug sprite by the zone under
        // the rug centre so each room reads differently at a glance.
        const cx = clamp(Math.floor(o.x + o.w / 2), 0, MAP_W - 1);
        const cy = clamp(Math.floor(o.y + o.h / 2), 0, MAP_H - 1);
        const zid = zoneGrid[cy * MAP_W + cx];
        const rugName = { 0: 'rug_lobby', 1: 'rug_meeting', 2: 'rug_cafe',
          3: 'rug_focus', 4: 'rug_focus', 6: 'rug_cafe', 8: 'rug_library',
          5: 'rug_work', 9: 'rug_game', 11: 'rug_studio', 12: 'rug_focus',
          13: 'rug_lounge' }[zid]
          || (hash2(Math.round(o.x * 4), Math.round(o.y * 4)) > 0.5 ? 'rug2' : 'rug');
        const reg = U(rugName) || U('rug');
        quadW(o.x - 0.04, o.y + 0.05, o.w + 0.08, o.h, ROUNDED, 0.08, 0.05, 0.04, 0.28);
        quadW(o.x, o.y, o.w, o.h, reg, 1, 1, 1, 0.97);
      } else if (o.type === 16) {
        // Clean brass threshold; vertical variant for E-W doorways.
        quadW(o.x, o.y, o.w, o.h, U(o.w >= o.h ? 'door_mat' : 'door_mat_v') || U('door_mat'), 1, 1, 1, 0.97);
      } else {
        // Flat lobby variant (type 33 rug_round -> rug_round_lobby),
        // falling back to the base sprite if the atlas lacks it.
        const lobbyName = o.type === 33 ? lobbySpriteName(o) : null;
        const flatNames = objSpec[o.type] ? objSpec[o.type].names : [];
        const reg = (lobbyName && R[lobbyName]) ||
          (o.type === 33 && R.rug_round2 &&
            hash2(Math.round(o.x * 4), Math.round(o.y * 4)) > 0.5
            ? R.rug_round2 : flatNames.length ? R[flatNames[0]] : null);
        if (reg) quadW(o.x, o.y, o.w, o.h, reg, 1, 1, 1, 0.98);
        else drawFallbackObject(o, time);
      }
    }

    // ---- light pools on the floor (over rugs, under furniture) ----
    // Window light: a parallelogram patch slanting in from each
    // window along the sun vector, split into panes by mullion bars.
    // Day = pale sky light, dusk = long warm west light, night =
    // faint moonlight. Windows blocked by shelves/boards cast none.
    if (pal.winPoolA > 0.02) {
      for (const o of windows) {
        let nx = 0, ny = 1, wall = 'n'; // inward normal
        if (o.y > 48) { ny = -1; wall = 's'; }
        else if (o.x < 1) { nx = 1; ny = 0; wall = 'w'; }
        else if (o.x > 62) { nx = -1; ny = 0; wall = 'e'; }
        else if (o.y > 20) { wall = 'i'; } // interior arch (lobby)
        let blocked = false;
        for (const t of objects) {
          if ((t.type === 6 || t.type === 7 || t.type === 10 || t.type === 20 ||
               t.type === 22 || t.type === 25 || t.type === 30 || t.type === 31) &&
              t.x < o.x + o.w + 0.3 && t.x + t.w > o.x - 0.3 &&
              t.y < o.y + o.h + 1.0 && t.y + t.h > o.y - 0.3) { blocked = true; break; }
        }
        if (blocked) continue;
        const duskW = clamp(1 - Math.abs(phaseVal - 1), 0, 1);
        const wallF = wall === 'w' ? 0.75 + duskW * 0.65
          : wall === 'e' ? 0.9 - duskW * 0.55
          : wall === 's' ? 1.05 : wall === 'i' ? 0.85 : 0.8;
        const len = (2.6 + duskW * 2.6) * (wall === 'w' ? 1 + duskW * 0.4 : 1);
        const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
        const txv = ny !== 0 ? 1 : 0, tyv = ny !== 0 ? 0 : 1; // tangent
        const half = (ny !== 0 ? o.w : o.h) / 2 * 0.92;
        const slantX = pal.shadowDx * 2.4, slantY = pal.shadowDy * 1.2;
        const a0 = pal.winPoolA * wallF;
        for (let pane = 0; pane < 3; pane++) {
          const t0 = -half + (pane * 2 * half) / 3 + 0.07;
          const t1 = -half + ((pane + 1) * 2 * half) / 3 - 0.07;
          const bx0 = cx + txv * t0, by0 = cy + tyv * t0;
          const bx1 = cx + txv * t1, by1 = cy + tyv * t1;
          quadGradW([
            [bx0, by0, a0], [bx1, by1, a0],
            [bx1 + nx * len + slantX, by1 + ny * len + slantY, 0],
            [bx0 + nx * len + slantX, by0 + ny * len + slantY, 0],
          ], pal.winPool[0], pal.winPool[1], pal.winPool[2]);
        }
      }
    }
    // Lamp pools: nearly off by day, the main warm source at night.
    for (const o of lamps) {
      if (o.w < 0.35) continue; // desk lamps get a small glow instead
      const flick = 0.94 + 0.06 * Math.sin(time * 7 + o.x * 3.1);
      glowW(o.x + o.w / 2 - 2.1, o.y + o.h - 1.55, 4.2, 3.1, DISC,
        1.0, 0.78, 0.46, 0.10 * pal.pool * pal.ceil * flick); // main warm source at night (pendants removed)
    }
    for (const o of fires) {
      const flick = 0.85 + 0.15 * Math.sin(time * 9.3 + o.x * 5.7) * Math.sin(time * 3.7 + o.y);
      glowW(o.x + o.w / 2 - 2.4, o.y + o.h - 1.8, 4.8, 3.6, DISC,
        1.0, 0.58, 0.28, 0.075 * pal.pool * pal.ceil * flick);
    }

    // ---- soft shadows under furniture / walls ----
    for (const o of objects) {
      if (FLAT_TYPES[o.type] || !inView(o.x, o.y, o.w, o.h, 1.5)) continue;
      const dx = pal.shadowDx * 0.55, dy = pal.shadowDy * 0.55;
      const tall = o.type === 10 || o.type === 17 || o.type === 32 || o.type === 20;
      const stretch = 1 + (pal.shadowLen - 1) * (tall ? 0.55 : 0.3);
      if (o.type === 0) {
        quadW(o.x - 0.05 + dx, o.y + o.h - 0.06 + dy, o.w + 0.10, 0.34, DISC, 0.10, 0.06, 0.04, pal.shadowA * 0.65);
      } else if (o.type !== 6 && o.type !== 7 && o.type !== 13 && o.type !== 24 &&
                 o.type !== 30 && o.type !== 31) {
        if (quality > 0)
          quadW(o.x - o.w * 0.14 + dx, o.y + o.h - Math.min(o.h, 1) * 0.50 + dy,
            o.w * 1.28 * stretch, Math.min(o.h, 1.1) * 0.78, DISC, 0.10, 0.06, 0.04, pal.shadowA * 0.42);
        quadW(o.x - o.w * 0.06 + dx * 0.6, o.y + o.h - Math.min(o.h, 1) * 0.42 + dy * 0.6,
          o.w * 1.12, Math.min(o.h, 1.1) * 0.62, DISC, 0.10, 0.06, 0.04, pal.shadowA);
      }
    }

    // ---- click-to-go target marker ----
    const target = view.target && isFinite(view.target.x) ? view.target
      : view.goTarget && isFinite(view.goTarget.x) ? view.goTarget : null;
    if (target) {
      const pulse = 0.7 + 0.3 * Math.sin(time * 6);
      glowW(target.x - 0.42, target.y - 0.20, 0.84, 0.40, RING, 0.25, 0.90, 0.80, 0.9 * pulse);
      glowW(target.x - 0.07, target.y - 0.07, 0.14, 0.14, DOT, 0.25, 0.90, 0.80, 0.95);
      if (me && quality > 0) {
        for (let i = 1; i <= 7; i++) {
          const t = i / 8;
          const px = lerp(me.x, target.x, t), py = lerp(me.y + 0.15, target.y, t);
          glowW(px - 0.045, py - 0.045, 0.09, 0.09, DOT, 0.25, 0.90, 0.80, 0.35 + 0.3 * Math.sin(time * 6 - i));
        }
      }
    }

    // ---- interact highlight ----
    const interactId = view.interactId | 0;
    let interactObj = null;
    if (interactId) {
      for (const o of objects) if ((o.interact | 0) === interactId) { interactObj = o; break; }
      if (interactObj && inView(interactObj.x, interactObj.y, interactObj.w, interactObj.h, 2)) {
        const o = interactObj, pulse = 0.7 + 0.3 * Math.sin(time * 5);
        glowW(o.x - 0.22, o.y + o.h - 0.42, o.w + 0.44, 0.72, RING, 1.0, 0.78, 0.30, 0.75 * pulse);
        glowW(o.x - 0.3, o.y - 0.3, o.w + 0.6, o.h + 0.6, DISC, 1.0, 0.80, 0.42, 0.13 * pulse);
      } else interactObj = null;
    }

    // ---- Y-sorted pass: walls, furniture, avatars ----
    // A seated avatar sorts by the seat under it (seat.y + seat.h +
    // 0.01), so it always draws in front of its own chair/sofa/bench
    // yet still behind a table to its north and in front of one to
    // its south. With p.y + 0.30 the chair (base seat.y + 0.7) won or
    // tied depending on the approach direction, swallowing the avatar
    // or vanishing behind it. Fallback when no seat is under the
    // point (margin 0.15): p.y + 0.42.
    const avatarBaseY = (p) => {
      if (!p.sitting) return p.y + 0.30;
      let seat = null;
      for (const o of objects) {
        if ((o.type === 2 || o.type === 4 || o.type === 14 ||
             o.type === 19 || o.type === 26) &&
            p.x >= o.x - 0.15 && p.x <= o.x + o.w + 0.15 &&
            p.y >= o.y - 0.15 && p.y <= o.y + o.h + 0.15 &&
            (!seat || o.w * o.h < seat.w * seat.h)) seat = o;
      }
      return seat ? seat.y + seat.h + 0.01 : p.y + 0.42;
    };
    for (const p of peers) {
      if (p && isFinite(p.x) && isFinite(p.y) && inView(p.x - 0.6, p.y - 1.6, 1.2, 2.0, 0.5))
        pushEntry(1, null, p, avatarBaseY(p));
    }
    if (me) pushEntry(2, null, me, avatarBaseY(me));
    drawList.length = n;
    drawList.sort(sortByBaseY);
    for (let i = 0; i < n; i++) {
      const e = drawList[i];
      if (e.kind !== 0) { drawAvatar(e.peer, e.kind === 2, time); continue; }
      const o = e.obj;
      if (o.type === 0) { drawWall(o, objects); continue; }
      if (objectDrawRect(o, objects)) {
        const d = scratch;
        if (o.type === 11) { // lamp halo, brighter at night
          const flick = 0.94 + 0.06 * Math.sin(time * 7 + o.x * 3.1);
          glowW(d.x - d.w * 0.85, d.y - d.h * 0.32, d.w * 2.7, d.h * 1.0, DISC,
            1.0, 0.78, 0.42, 0.32 * pal.glow * flick);
        } else if (o.type === 25) {
          const flick = 0.85 + 0.15 * Math.sin(time * 9.3 + o.x * 5.7);
          glowW(d.x - d.w * 0.5, d.y - d.h * 0.2, d.w * 2.0, d.h * 1.1, DISC,
            1.0, 0.56, 0.26, 0.22 * pal.glow * flick);
        } else if (o.type === 1 && pal.windowA > 0.25) { // monitor glow at dusk/night
          glowW(d.x + d.w * 0.22, d.y - d.h * 0.12, d.w * 0.56, d.h * 0.62, DISC,
            0.55, 0.78, 1.0, 0.16 * pal.windowA * (0.9 + 0.1 * Math.sin(time * 2.7 + o.x * 3)));
        } else if (o.type === 20) { // arcade screen glow
          glowW(d.x - d.w * 0.35, d.y - d.h * 0.1, d.w * 1.7, d.h * 0.95, DISC,
            0.45, 0.75, 1.0, (0.08 + 0.14 * pal.windowA) * (0.85 + 0.15 * Math.sin(time * 4.3 + o.y)));
        }
        const sway = SWAY[o.type];
        const tint = d.tint || [1, 1, 1];
        if ((sway && quality > 0) || d.rot) {
          const rot = d.rot + (sway && quality > 0
            ? Math.sin(time * 1.15 + o.x * 1.37 + o.y * 0.9) * sway : 0);
          quadRotW(d.x + d.w / 2, d.y + d.h, d.w, d.h, d.reg, rot,
            tint[0], tint[1], tint[2], 1, d.flip);
        } else {
          quadW(d.x, d.y, d.w, d.h, d.reg, tint[0], tint[1], tint[2], 1, d.flip);
        }
        if (o.type === 25) drawFlames(d, time);
        if (o.type === 24 && pal.winTintA > 0.03) {
          // Sky through the glass: pale by day, orange at dusk, deep
          // blue at night (the old code lit windows warm at night,
          // as if the outdoors were a lamp).
          glowW(d.x + d.w * 0.07, d.y + d.h * 0.08, d.w * 0.86, d.h * 0.80, WHITE,
            pal.winTint[0], pal.winTint[1], pal.winTint[2], pal.winTintA);
          if (pal.windowA > 0.4) // interior reflection on the glass
            glowW(d.x + d.w * 0.18, d.y + d.h * 0.30, d.w * 0.30, d.h * 0.34, DISC,
              1.0, 0.78, 0.46, 0.14 * pal.windowA);
        }
      } else {
        drawFallbackObject(o, time);
      }
    }

    // ---- wall decor, terrace string lights ----
    for (const [name, dx2, dy2, dw2, dh2] of DECOR) {
      if (!R[name] || !inView(dx2, dy2, dw2, dh2, 1)) continue;
      quadW(dx2, dy2, dw2, dh2, R[name], 1, 1, 1, 0.98);
      if (name === 'wall_clock') drawClockHands(dx2 + dw2 / 2, dy2 + dh2 / 2, dw2 * 0.40);
      if (pal.ceil > 0.4) // picture light wash at dusk/night
        glowW(dx2 - 0.3, dy2 - 0.2, dw2 + 0.6, dh2 + 0.5, DISC,
          1.0, 0.80, 0.50, 0.10 * pal.ceil);
    }
    // wave100: cafe festoon bunting, visible by day, glowing at night
    for (const [x1, y1, x2, y2] of [[36.6, 15.2, 47.6, 15.2], [36.6, 22.6, 47.6, 22.6]]) {
      if (!inView(x1, y1 - 1, x2 - x1, 2.4, 1)) continue;
      const cols = [[0.94,0.47,0.34],[0.96,0.71,0.25],[0.18,0.56,0.51],[0.71,0.35,0.48]];
      let prevX = x1, prevY = y1;
      for (let i = 0; i <= 26; i++) {
        const t = i / 26, bx = lerp(x1, x2, t);
        const by = lerp(y1, y2, t) + Math.sin(t * Math.PI) * 0.85;
        if (i > 0) quadGradW([[prevX, prevY, 0.55], [bx, by, 0.55],
          [bx, by + 0.035, 0.55], [prevX, prevY + 0.035, 0.55]], 0.25, 0.18, 0.12);
        prevX = bx; prevY = by;
        if (i % 2 === 0) { // pennant
          const c = cols[(i / 2) % 4];
          quadW(bx - 0.16, by, 0.32, 0.20, ROUNDED, c[0], c[1], c[2], 1);
          quadW(bx - 0.10, by + 0.18, 0.20, 0.18, ROUNDED, c[0], c[1], c[2], 1);
          quadW(bx - 0.045, by + 0.34, 0.09, 0.16, ROUNDED, c[0], c[1], c[2], 1);
        } else { // bulb between pennants
          glowW(bx - 0.17, by - 0.05, 0.34, 0.34, DISC, 1.0, 0.78, 0.42,
            0.18 + 0.45 * pal.windowA);
          glowW(bx - 0.06, by + 0.04, 0.12, 0.12, DOT, 1.0, 0.88, 0.62,
            0.65 + 0.35 * pal.windowA);
        }
      }
    }
    if (pal.windowA > 0.12) {
      for (const [x1, y1, x2, y2] of STRING_LIGHTS) {
        if (!inView(Math.min(x1, x2), Math.min(y1, y2) - 1,
            Math.abs(x2 - x1), Math.abs(y2 - y1) + 2, 1)) continue;
        const bulbs = 14;
        for (let i = 0; i <= bulbs; i++) {
          const t = i / bulbs;
          const bx = lerp(x1, x2, t);
          const by = lerp(y1, y2, t) + Math.sin(t * Math.PI) * 0.55;
          const warm = i % 3 !== 2;
          glowW(bx - 0.16, by - 0.16, 0.32, 0.32, DISC,
            warm ? 1.0 : 0.65, warm ? 0.76 : 0.85, warm ? 0.42 : 1.0,
            0.34 * pal.windowA);
          glowW(bx - 0.045, by - 0.045, 0.09, 0.09, DOT,
            1.0, 0.88, 0.66, 0.95 * pal.windowA);
        }
      }
    }

    // ---- ambient particles over the scene ----
    if (quality > 0 || pal.fireflyA > 0.2)
      drawParticles(time, qMul, viewL, viewT, viewW, viewH, view.feed);

    // ---- floating interact marker ----
    if (interactObj) {
      const o = interactObj;
      const has = objectDrawRect(o, objects);
      const topY = has ? scratch.y : o.y - 0.4;
      const bobY = Math.sin(time * 4.5) * 0.09;
      const mx = o.x + o.w / 2, my = topY - 0.42 + bobY;
      glowW(mx - 0.30, my - 0.30, 0.60, 0.60, RING, 1.0, 0.78, 0.30, 0.45);
      glowW(mx - 0.17, my - 0.17, 0.34, 0.34, DOT, 1, 1, 1, 1);
      glowW(mx - 0.125, my - 0.125, 0.25, 0.25, DOT, 0.96, 0.55, 0.18, 1);
      glowW(mx - 0.035, my - 0.10, 0.07, 0.13, WHITE, 1, 1, 1, 1);
      glowW(mx - 0.035, my + 0.055, 0.07, 0.07, DOT, 1, 1, 1, 1);
    }

    // ---- vignette (stronger at dusk/night) ----
    if (VIGNETTE && quality > 0) {
      const sr = tR, sg = tG, sb = tB; tR = 1; tG = 1; tB = 1;
      quadPx(0, 0, cssW, cssH, VIGNETTE, 1, 1, 1, clamp(pal.vig, 0, 1));
      tR = sr; tG = sg; tB = sb;
    }

    flush();
  }

  function destroy() {
    destroyed = true;
    window.removeEventListener('resize', onResize);
    avCache.clear();
    const ext = gl.getExtension('WEBGL_lose_context');
    if (ext) ext.loseContext();
  }

  return { resize, draw, project, unproject, setZoom, destroy, getZoom: () => zoomCur };
}
