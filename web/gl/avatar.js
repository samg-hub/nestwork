// Nestwork — customizable avatar (procedural Canvas2D, no external assets)
// look = { skin:0..7, hairStyle:0..9, hairColor:0..11, body:0..13,
//          accessory:0..8, extra:0..5, facialHair:0..4, expression:0..4,
//          outfitColor:0..6, blush:0..3 }
// The first five fields keep their original indices (existing saved looks
// render identically in spirit); new values/fields append compatibly.
// Older servers clamp unknown values and drop unknown fields, so a new
// look degrades gracefully until net/worker ranges are extended (see
// LOOK_RANGES below — that object is the exact contract to mirror).
// dir: 0 down (front) 1 up (back) 2 left 3 right
// frame: walk-cycle phase, 4 frames per cycle; fractional = smooth.
// sitting: seated on a chair/sofa. emote: 0 none, 1 dance, 2 wave, 4 typing
//        (3 is the renderer's hearts and intentionally not painted here).
// opts (optional 6th arg): { time: seconds for idle breathing/blink and
//        speaking mouth, typing: bool, speaking: bool, blink: bool }
// buildAvatarCanvas returns a 144x192 canvas; feet at y≈186, the renderer
// draws the ground shadow. Caching by look+dir+frame is the renderer's job;
// use lookKey(look) so every field participates in that cache key.

export const AVATAR_W = 144;
export const AVATAR_H = 192;

// Indices 0..5 are the original tones; 6 (porcelain) and 7 (deep) append.
const SKINS = ['#ffe3c2', '#f6cfa5', '#eab086', '#cf8f5f', '#a96a42', '#7c4a2d', '#fff0dc', '#5d3a22'];
const SKIN_LABELS = ['Fair', 'Light', 'Warm', 'Tan', 'Brown', 'Deep brown', 'Porcelain', 'Rich deep'];
const HAIR_COLORS = ['#211a17', '#3d2718', '#6f4126', '#d9a94f', '#a63d22', '#b9bec7', '#2aa79b', '#e56aa0',
  '#3a5fcd', '#7b4bb7', '#57c7a3', '#ff7a59'];
const HAIR_COLOR_LABELS = ['Black', 'Dark brown', 'Brown', 'Blond', 'Red', 'Gray', 'Teal', 'Pink',
  'Blue', 'Violet', 'Mint', 'Coral'];
const HAIR_STYLES = ['Short', 'Long', 'Curly', 'Bun', 'Hijab', 'Mohawk', 'Bob', 'Ponytail', 'Spiky', 'Bald'];
const ACCESSORIES = ['None', 'Glasses', 'Cap', 'Headphones', 'Bow tie', 'Scarf', 'Beanie', 'Flower', 'Earrings'];
const EXTRAS = ['None', 'Sunglasses', 'Star pin', 'Scarf', 'Earrings', 'Flower'];
const FACIAL_HAIR = ['None', 'Mustache', 'Beard', 'Goatee', 'Stubble'];
const EXPRESSIONS = ['Smile', 'Grin', 'Calm', 'Wink', 'Wow'];
const BLUSHES = ['Soft blush', 'Bright blush', 'No blush', 'Freckles'];
// outfitColor 0 keeps the outfit's own palette; 1..6 recolor the top.
const OUTFIT_COLORS = [null, '#e4572e', '#2a9d8f', '#4361ee', '#9b5de5', '#f15bb5', '#f4a261'];
const OUTFIT_COLOR_LABELS = ['Original', 'Ember', 'Lagoon', 'Royal', 'Violet', 'Bubblegum', 'Apricot'];

// body: full outfit (top + pants/skirt + accent); kind drives painting details
const BODIES = [
  { label: 'Teal hoodie', kind: 'hoodie', top: '#2f8f83', top2: '#227066', pants: '#3d4a63', accent: '#ffd166', shoe: '#f4f1ea' },
  { label: 'Striped sweater', kind: 'stripes', top: '#e07856', top2: '#c45f3f', pants: '#5a4a72', accent: '#fff1d6', shoe: '#3a2e35' },
  { label: 'Navy suit', kind: 'suit', top: '#33456e', top2: '#27365a', pants: '#2b3550', accent: '#c0392b', shoe: '#241d1a' },
  { label: 'Purple tunic', kind: 'tunic', top: '#9c4a7c', top2: '#7f3a64', pants: '#4a4a68', accent: '#ffe9f0', shoe: '#5a3049' },
  { label: 'Green jersey', kind: 'jersey', top: '#57a773', top2: '#478a5e', pants: '#2f3a3a', accent: '#ffffff', shoe: '#e0483e' },
  { label: 'Denim jacket', kind: 'denim', top: '#4a6fa5', top2: '#3a5a88', pants: '#33415c', accent: '#e8eef7', shoe: '#f4f1ea' },
  { label: 'Mustard cardigan', kind: 'cardigan', top: '#e0a83c', top2: '#c48c2a', pants: '#4f5a52', accent: '#7a4a21', shoe: '#4a3423' },
  { label: 'Black T-shirt', kind: 'tee', top: '#33313d', top2: '#26242f', pants: '#3d5a99', accent: '#ffd166', shoe: '#f4f1ea' },
  { label: 'Pink blouse', kind: 'blouse', top: '#e58bb1', top2: '#cf6f97', pants: '#6b5a7a', accent: '#ffffff', shoe: '#7a3a57' },
  { label: 'Gray blazer', kind: 'blazer', top: '#7d8590', top2: '#656d78', pants: '#3a3f47', accent: '#2aa79b', shoe: '#2b2320' },
  { label: 'Lavender dress', kind: 'dress', top: '#b388d9', top2: '#9a6fc4', pants: '#6b5a7a', accent: '#ffffff', shoe: '#5a3a6e' },
  { label: 'Orange overalls', kind: 'overalls', top: '#f2e3c9', top2: '#e07840', pants: '#4a6fa5', accent: '#ffd166', shoe: '#7a4a21' },
  { label: 'Teal tracksuit', kind: 'tracksuit', top: '#1f7a8c', top2: '#186273', pants: '#23404d', accent: '#ffd166', shoe: '#f4f1ea' },
  { label: 'Rose wrap top', kind: 'wrap', top: '#c65d7b', top2: '#a84a66', pants: '#4a3a52', accent: '#ffe9f0', shoe: '#5a3049' },
];

/** Exact field contract for net.js cleanLook + worker/local LOOK_RANGES. */
export const LOOK_RANGES = {
  skin: 7, hairStyle: 9, hairColor: 11, body: 13, accessory: 8,
  extra: 5, facialHair: 4, expression: 4, outfitColor: 6, blush: 3,
};
export const LOOK_FIELDS = Object.keys(LOOK_RANGES);

export const LOOK_OPTIONS = {
  // Skin swatches display light-to-deep even though indices 6/7 append.
  skin: {
    label: 'Skin tone',
    values: [6, 0, 1, 2, 3, 4, 5, 7].map((i) => ({ value: i, label: SKIN_LABELS[i], color: SKINS[i] })),
  },
  hairStyle: { label: 'Hair style', values: HAIR_STYLES.map((label, i) => ({ value: i, label })) },
  hairColor: {
    label: 'Hair color',
    values: HAIR_COLORS.map((color, i) => ({ value: i, color, label: HAIR_COLOR_LABELS[i] })),
  },
  body: { label: 'Outfit', values: BODIES.map((b, i) => ({ value: i, label: b.label, color: b.top })) },
  outfitColor: {
    label: 'Outfit color',
    values: OUTFIT_COLORS.map((color, i) => ({ value: i, color, label: OUTFIT_COLOR_LABELS[i] })),
  },
  accessory: { label: 'Accessory', values: ACCESSORIES.map((label, i) => ({ value: i, label })) },
  extra: { label: 'Extra layer', values: EXTRAS.map((label, i) => ({ value: i, label })) },
  facialHair: { label: 'Facial hair', values: FACIAL_HAIR.map((label, i) => ({ value: i, label })) },
  expression: { label: 'Expression', values: EXPRESSIONS.map((label, i) => ({ value: i, label })) },
  blush: { label: 'Cheeks', values: BLUSHES.map((label, i) => ({ value: i, label })) },
};

export const DEFAULT_LOOK = {
  skin: 1, hairStyle: 0, hairColor: 1, body: 0, accessory: 0,
  extra: 0, facialHair: 0, expression: 0, outfitColor: 0, blush: 0,
};

const clampI = (v, hi) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(0, n)) : 0;
};

/** Converts any input (look object, field array, numeric code, null) into a valid, complete look. */
export function normalizeLook(look) {
  if (typeof look === 'number' || (typeof look === 'string' && /^\d+$/.test(look.trim()))) {
    return lookFromCode(Number(look));
  }
  let o = look && typeof look === 'object' ? look : {};
  if (Array.isArray(o)) {
    const src = o; o = {};
    LOOK_FIELDS.forEach((f, i) => { o[f] = src[i]; });
  }
  const out = {};
  for (const f of LOOK_FIELDS) out[f] = clampI(o[f] ?? DEFAULT_LOOK[f], LOOK_RANGES[f]);
  return out;
}

/** Stable cache/identity key covering every look field (renderer cache). */
export function lookKey(look) {
  if (look == null) return null;
  const l = normalizeLook(look);
  return LOOK_FIELDS.map((f) => l[f]).join(',');
}

export function randomLook() {
  const r = (n) => Math.floor(Math.random() * n);
  const pick = (pairs) => { // weighted [[value, weight], ...]
    let total = 0; for (const [, w] of pairs) total += w;
    let x = Math.random() * total;
    for (const [v, w] of pairs) { x -= w; if (x <= 0) return v; }
    return pairs[0][0];
  };
  const hairStyle = r(HAIR_STYLES.length);
  return {
    skin: r(SKINS.length),
    hairStyle,
    hairColor: r(HAIR_COLORS.length),
    body: r(BODIES.length),
    accessory: pick([[0, 3], [1, 2], [2, 2], [3, 2], [4, 1], [5, 2], [6, 2], [7, 1], [8, 1]]),
    extra: pick([[0, 5], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1]]),
    // Facial hair mostly off, and never with hijab/long/bob/bun styles.
    facialHair: [1, 3, 4, 6].includes(hairStyle) ? 0 : pick([[0, 6], [1, 1], [2, 1], [3, 1], [4, 1]]),
    expression: pick([[0, 4], [1, 3], [2, 2], [3, 1], [4, 1]]),
    outfitColor: pick([[0, 4], [1, 1], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1]]),
    blush: pick([[0, 5], [1, 2], [2, 2], [3, 2]]),
  };
}

/** Compact numeric code (mixed radix over LOOK_FIELDS, v2 field set). */
const RADICES = LOOK_FIELDS.map((f) => LOOK_RANGES[f] + 1);
export function lookToCode(look) {
  const l = normalizeLook(look);
  let code = 0;
  for (let i = LOOK_FIELDS.length - 1; i >= 0; i--) code = code * RADICES[i] + l[LOOK_FIELDS[i]];
  return code;
}
export function lookFromCode(code) {
  let n = Math.max(0, Math.floor(Number(code) || 0));
  const out = {};
  for (let i = 0; i < LOOK_FIELDS.length; i++) {
    out[LOOK_FIELDS[i]] = n % RADICES[i];
    n = Math.floor(n / RADICES[i]);
  }
  return out;
}

/* ---------------- Drawing helpers ---------------- */
function shade(hex, f) {
  let r, g, b;
  if (typeof hex === 'string' && hex.startsWith('rgb')) {
    [r, g, b] = hex.match(/\d+/g).map(Number);
  } else {
    const n = parseInt(String(hex).slice(1), 16);
    r = n >> 16; g = (n >> 8) & 255; b = n & 255;
  }
  const c = (v) => Math.min(255, Math.max(0, Math.round(v * f)));
  return `rgb(${c(r)},${c(g)},${c(b)})`;
}
function rr(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
function circ(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); }
function ell(c, x, y, rx, ry) { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); }
function capsule(c, x1, y1, x2, y2, w, color) {
  c.strokeStyle = color; c.lineWidth = w; c.lineCap = 'round';
  c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
}
function grad(c, y0, y1, a, b) {
  const g = c.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, a); g.addColorStop(1, b);
  return g;
}
const OUTLINE = 'rgba(43,32,28,0.20)';

/* ---------------- Avatar painting ---------------- */
export function buildAvatarCanvas(look, dir = 0, frame = 0, sitting = false, emote = 0, opts = null) {
  const l = normalizeLook(look);
  const d = clampI(dir, 3);
  const em = clampI(emote, 4);
  const sit = !!sitting && em !== 1 && em !== 2;
  const typing = em === 4 || !!(opts && opts.typing);
  const f = Number.isFinite(Number(frame)) ? Number(frame) : 0;
  const p = f * Math.PI / 2;               // cycle phase
  const swing = Math.sin(p);               // 0 neutral, +/-1 at step peak
  const side = d === 2 || d === 3;
  const flip = d === 2 ? -1 : 1;           // facing direction in profile view
  const back = d === 1;
  const time = opts && Number.isFinite(Number(opts.time)) ? Number(opts.time) : null;
  const idle = f === 0 && em === 0 && !typing;
  // Idle breathing + periodic blink only when a clock is supplied, so the
  // renderer's static frame-0 sprite stays stable without one.
  const breath = idle && time !== null && !sit ? Math.sin(time * 1.9) * 1.1 : 0;
  const blink = !back && (opts?.blink === true ||
    (time !== null && idle && (time % 3.7) > 3.56));
  const speaking = !back && !!(opts && opts.speaking) && time !== null;

  const skin = SKINS[l.skin];
  const hair = HAIR_COLORS[l.hairColor];
  let outfit = BODIES[l.body];
  if (l.outfitColor > 0 && outfit.kind !== 'overalls') {
    const top = OUTFIT_COLORS[l.outfitColor];
    outfit = { ...outfit, top, top2: shade(top, 0.8) };
  } else if (l.outfitColor > 0) {
    outfit = { ...outfit, top2: OUTFIT_COLORS[l.outfitColor] };
  }

  const canvas = typeof document !== 'undefined'
    ? document.createElement('canvas')
    : new OffscreenCanvas(AVATAR_W, AVATAR_H);
  canvas.width = AVATAR_W; canvas.height = AVATAR_H;
  const c = canvas.getContext('2d');

  const cx = AVATAR_W / 2;
  const ground = 186;
  // Vertical body offset: walk bounce, sitting, dancing, breathing
  let bob = sit ? 13 : -3 * Math.abs(Math.cos(p)) + 1.5;
  if (em === 1) bob = -7 * Math.abs(Math.sin(p));
  if (em === 2) bob = -2 * Math.abs(Math.sin(p));
  if (idle && !sit) bob = breath;
  if (typing && time !== null) bob += Math.sin(time * 2.2) * 0.7; // work nod

  const headR = 29;                        // cuter: bigger head, soft cheeks
  const headY = 47 + bob;
  const lean = side && !sit && em === 0 && !idle ? flip * 2.5 : 0;
  const sway = !side && !sit && em === 0 && !idle ? swing * 1.6 : 0;
  const headX = cx + (side ? flip * 4 : 0) + lean + sway;
  const torsoY = 78 + bob;
  const torsoH = sit ? 44 : 50;
  const hipY = torsoY + torsoH - 4;
  const torsoW = side ? 46 : (outfit.kind === 'tunic' || outfit.kind === 'dress' ? 62 : 56);

  c.save();
  if (em === 1) { // dance sway around the feet
    c.translate(cx, ground); c.rotate(swing * 0.07); c.translate(-cx, -ground);
  } else if (em === 2) {
    c.translate(cx, ground); c.rotate(Math.sin(p) * 0.02); c.translate(-cx, -ground);
  }

  /* ---- Hair behind the body (long / hijab / ponytail / bob) ---- */
  if (l.hairStyle === 1 && !side) {
    c.fillStyle = shade(hair, 0.88);
    rr(c, cx - headR * 1.14, headY - headR * 0.55, headR * 2.28, back ? 88 : 76, headR * 0.85); c.fill();
  }
  if (l.hairStyle === 1 && side) {
    c.fillStyle = shade(hair, 0.88);
    rr(c, headX - flip * headR * 1.05 - (flip < 0 ? 0 : headR * 0.62), headY - headR * 0.5, headR * 0.62, 80, headR * 0.3); c.fill();
  }
  if (l.hairStyle === 4) { // covers the shoulders
    c.fillStyle = shade(hair, 0.92);
    rr(c, cx - headR * 1.22, headY - headR * 0.4, headR * 2.44, back ? 86 : 68, headR * 0.95); c.fill();
  }
  if (l.hairStyle === 7) { // ponytail tail behind the shoulder
    const tx = side ? headX - flip * headR * 0.95 : cx + headR * 0.92;
    capsule(c, tx, headY - headR * 0.55, tx + (side ? -flip * 4 : 7), headY + 52, 17, shade(hair, 0.9));
    capsule(c, tx, headY - headR * 0.55, tx + (side ? -flip * 4 : 7), headY + 52, 11, hair);
  }
  if (l.hairStyle === 6 && !side) { // bob back panel
    c.fillStyle = shade(hair, 0.9);
    rr(c, cx - headR * 1.12, headY - headR * 0.6, headR * 2.24, back ? 62 : 54, headR * 0.8); c.fill();
  }

  /* ---- Legs ---- */
  const shoe = (x, y, dirSign, roll = 0) => {
    c.fillStyle = outfit.shoe;
    ell(c, x + dirSign * 4 + roll, y, 11, 5.5); c.fill();
    c.strokeStyle = OUTLINE; c.lineWidth = 1.6; c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.55)';
    ell(c, x + dirSign * 4 + roll, y + 3.4, 11, 2.2); c.fill();
  };
  const leg = (hipX, kneeX, kneeY, ankX, ankY, dark) => {
    const col = dark ? shade(outfit.pants, 0.82) : outfit.pants;
    capsule(c, hipX, hipY, kneeX, kneeY, 18, OUTLINE);
    capsule(c, kneeX, kneeY, ankX, ankY, 15.5, OUTLINE);
    capsule(c, hipX, hipY, kneeX, kneeY, 15, col);
    capsule(c, kneeX, kneeY, ankX, ankY, 12.5, col);
    c.fillStyle = 'rgba(255,255,255,0.20)'; // pants cuff
    ell(c, ankX, ankY + 1, 7, 3); c.fill();
  };
  if (sit) {
    // Seated leg geometry is the verified fix — do not regress directions.
    if (side) {
      leg(cx - flip * 4, cx + flip * 26, hipY + 16, cx + flip * 27, ground - 8, true);
      shoe(cx + flip * 27, ground - 5, flip);
      leg(cx + flip * 2, cx + flip * 32, hipY + 18, cx + flip * 33, ground - 6, false);
      shoe(cx + flip * 33, ground - 3, flip);
    } else if (back) {
      const thigh = (s) => {
        capsule(c, cx + s * 11, hipY + 4, cx + s * 33, hipY - 9, 20, OUTLINE);
        capsule(c, cx + s * 11, hipY + 4, cx + s * 33, hipY - 9, 17, outfit.pants);
        circ(c, cx + s * 34, hipY - 10, 9.5); // knee, forward of the seat
        c.fillStyle = shade(outfit.pants, 1.08); c.fill();
      };
      thigh(-1); thigh(1);
    } else {
      leg(cx - 12, cx - 19, hipY + 17, cx - 19, ground - 7, false);
      leg(cx + 12, cx + 19, hipY + 17, cx + 19, ground - 7, false);
      shoe(cx - 19, ground - 3, -0.4); shoe(cx + 19, ground - 3, 0.4);
    }
  } else if (side) {
    const stride = em === 1 ? swing * 10 : swing * 17;
    const liftF = Math.pow(Math.max(0, swing), 1.4) * 8, liftB = Math.pow(Math.max(0, -swing), 1.4) * 8;
    leg(cx - flip * 3, cx - flip * 3 - stride * 0.55, hipY + 26 - liftB * 0.5, cx - stride, ground - 8 - liftB, true);
    leg(cx + flip * 3, cx + flip * 3 + stride * 0.55 + flip * 4, hipY + 26 - liftF * 0.5, cx + stride + flip * 2, ground - 8 - liftF, false);
    shoe(cx - stride, ground - 4 - liftB, flip, -liftB * 0.25 * flip);
    shoe(cx + stride + flip * 2, ground - 4 - liftF, flip, liftF * 0.25 * flip);
  } else {
    const spread = em === 1 ? 15 + Math.abs(swing) * 5 : 13;
    const liftL = Math.pow(Math.max(0, swing), 1.4) * (em === 1 ? 8 : 9);
    const liftR = Math.pow(Math.max(0, -swing), 1.4) * (em === 1 ? 8 : 9);
    leg(cx - 11, cx - spread - 1, hipY + 27 - liftL * 0.55, cx - spread, ground - 8 - liftL, false);
    leg(cx + 11, cx + spread + 1, hipY + 27 - liftR * 0.55, cx + spread, ground - 8 - liftR, false);
    shoe(cx - spread, ground - 4 - liftL, -0.4, -liftL * 0.2);
    shoe(cx + spread, ground - 4 - liftR, 0.4, liftR * 0.2);
  }

  /* ---- Arms (behind/in front depending on view) ---- */
  const arm = (sx, sy, hx, hy, dark) => {
    const col = dark ? shade(outfit.top2, 0.85) : outfit.top2;
    const ex = (sx + hx) / 2 + (hx - sx) * 0.12, ey = (sy + hy) / 2 + 4;
    capsule(c, sx, sy, ex, ey, 17, OUTLINE);
    capsule(c, ex, ey, hx, hy, 14.5, OUTLINE);
    capsule(c, sx, sy, ex, ey, 14, col);
    capsule(c, ex, ey, hx, hy, 11.5, col);
    circ(c, hx, hy + 3, 6.5); c.fillStyle = dark ? shade(skin, 0.9) : skin; c.fill();
    c.strokeStyle = OUTLINE; c.lineWidth = 1.4; c.stroke();
  };
  const shoulderY = torsoY + 10;
  const waveArm = () => { // right hand up, waving with fingers + motion arcs
    const hx = cx + 42 + Math.sin(p * 2) * 7, hy = headY - 24 + Math.cos(p * 2) * 3;
    arm(cx + torsoW / 2 - 4, shoulderY, hx, hy, false);
    c.strokeStyle = skin; c.lineWidth = 3.4; c.lineCap = 'round';
    for (const a of [-0.5, 0, 0.5]) {
      c.beginPath(); c.moveTo(hx, hy + 1);
      c.lineTo(hx + Math.sin(a) * 8, hy - 8 + Math.abs(a) * 3); c.stroke();
    }
    c.strokeStyle = 'rgba(47,143,131,0.55)'; c.lineWidth = 2.6;
    for (const r of [13, 19]) {
      c.beginPath(); c.arc(hx, hy + 2, r, -0.9, 0.35); c.stroke();
    }
  };
  const danceArms = () => { // alternating pumps
    const up = Math.sin(p), up2 = Math.sin(p + Math.PI);
    arm(cx - torsoW / 2 + 4, shoulderY, cx - 43, headY - 6 - Math.max(0, up) * 30 + Math.max(0, -up) * 20, false);
    arm(cx + torsoW / 2 - 4, shoulderY, cx + 43, headY - 6 - Math.max(0, up2) * 30 + Math.max(0, -up2) * 20, false);
  };
  const typingArms = () => { // forearms forward, hands tapping on a laptop
    const tap = time !== null ? Math.sin(time * 11) : Math.sin(p * 2);
    if (side) {
      arm(cx - flip * 4, shoulderY, cx + flip * 24, torsoY + 34 - tap * 3, true);
      arm(cx + flip * 4, shoulderY, cx + flip * 30, torsoY + 36 + tap * 3, false);
      // laptop in profile: base + screen facing the sitter
      c.fillStyle = '#3a3644';
      rr(c, cx + flip * 18 - 14, torsoY + 40, 30, 6, 3); c.fill();
      c.save();
      c.translate(cx + flip * 32, torsoY + 40); c.rotate(flip * -0.18);
      rr(c, -3, -26, 6, 27, 3); c.fill();
      c.fillStyle = '#9fe8d8'; rr(c, flip > 0 ? -2.4 : -0.6, -23, 3, 20, 1.5); c.fill();
      c.restore();
    } else if (back) {
      arm(cx - torsoW / 2 + 2, shoulderY, cx - 23, torsoY + 33 - tap * 3, false);
      arm(cx + torsoW / 2 - 2, shoulderY, cx + 23, torsoY + 33 + tap * 3, false);
      // laptop lid seen from behind, below the shoulder line
      c.fillStyle = '#3a3644'; rr(c, cx - 21, torsoY + 30, 42, 27, 5); c.fill();
      c.strokeStyle = OUTLINE; c.lineWidth = 1.8; c.stroke();
      circ(c, cx, torsoY + 43, 5); c.fillStyle = '#9fe8d8'; c.fill();
    } else {
      arm(cx - torsoW / 2 + 2, shoulderY, cx - 14, torsoY + 34 - tap * 3, false);
      arm(cx + torsoW / 2 - 2, shoulderY, cx + 14, torsoY + 34 + tap * 3, false);
      // keyboard deck with key dots, hands tapping above it
      c.fillStyle = '#3a3644'; rr(c, cx - 24, torsoY + 38, 48, 13, 5); c.fill();
      c.strokeStyle = OUTLINE; c.lineWidth = 1.8; c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.55)';
      for (let r2 = 0; r2 < 2; r2++) for (let k2 = 0; k2 < 6; k2++) {
        rr(c, cx - 19 + k2 * 6.6, torsoY + 41 + r2 * 5.4, 4.4, 3.2, 1.2); c.fill();
      }
      circ(c, cx - 14, torsoY + 37 - tap * 3, 6); c.fillStyle = skin; c.fill();
      circ(c, cx + 14, torsoY + 37 + tap * 3, 6); c.fill();
    }
  };
  const restArms = () => {
    if (side) {
      const swayA = sit ? 0 : swing * 13;
      arm(cx - flip * 6, shoulderY, cx - flip * 8 - swayA, torsoY + 44, true); // far arm
    } else if (sit && back) { // hands forward to the desk, elbows out
      arm(cx - torsoW / 2 + 2, shoulderY, cx - 26, torsoY + 38, false);
      arm(cx + torsoW / 2 - 2, shoulderY, cx + 26, torsoY + 38, false);
    } else if (sit) { // hands resting on the lap
      arm(cx - torsoW / 2 + 2, shoulderY, cx - 14, hipY + 6, false);
      if (em !== 2) arm(cx + torsoW / 2 - 2, shoulderY, cx + 14, hipY + 6, false);
    } else {
      const swayL = swing * 7, swayR = -swing * 7;
      const liftL = Math.max(0, -swing) * 5, liftR = Math.max(0, swing) * 5;
      arm(cx - torsoW / 2 + 2, shoulderY, cx - torsoW / 2 - 7 + swayL * 0.4, torsoY + 46 - liftL, false);
      if (em !== 2) arm(cx + torsoW / 2 - 2, shoulderY, cx + torsoW / 2 + 7 + swayR * 0.4, torsoY + 46 - liftR, false);
    }
  };
  if (em !== 1 && !typing) restArms();

  /* ---- Torso ---- */
  const torsoPath = () => {
    const x0 = cx - torsoW / 2, x1 = cx + torsoW / 2;
    const flare = outfit.kind === 'tunic' || outfit.kind === 'dress' ? 8 : 2;
    c.beginPath();
    c.moveTo(x0 + 8, torsoY);
    c.quadraticCurveTo(cx, torsoY - 7, x1 - 8, torsoY);
    c.quadraticCurveTo(x1 + 3, torsoY + torsoH * 0.55, x1 + flare, torsoY + torsoH);
    c.quadraticCurveTo(cx, torsoY + torsoH + 6, x0 - flare, torsoY + torsoH);
    c.quadraticCurveTo(x0 - 3, torsoY + torsoH * 0.55, x0 + 8, torsoY);
    c.closePath();
  };
  if (outfit.kind === 'hoodie' && !side) { // hood behind the neck
    c.fillStyle = shade(outfit.top2, 0.9);
    ell(c, cx, torsoY + 2, 19, 11); c.fill();
  }
  torsoPath();
  c.fillStyle = grad(c, torsoY, torsoY + torsoH, shade(outfit.top, 1.13), outfit.top);
  c.fill();
  c.save(); torsoPath(); c.clip();
  c.fillStyle = 'rgba(0,0,0,0.10)'; // side shading
  c.fillRect(cx + torsoW * 0.28, torsoY - 4, torsoW * 0.3, torsoH + 10);
  c.fillStyle = 'rgba(255,255,255,0.14)'; // soft chest highlight
  ell(c, cx - torsoW * 0.18, torsoY + 13, torsoW * 0.3, 11); c.fill();
  if (!back) {
    const k = outfit.kind;
    if (k === 'stripes') {
      c.fillStyle = outfit.accent;
      for (let i = 0; i < 3; i++) c.fillRect(cx - torsoW / 2 - 4, torsoY + 14 + i * 13, torsoW + 8, 5);
    } else if (k === 'suit' || k === 'blazer') {
      c.fillStyle = '#f2f4f8'; // shirt
      c.beginPath(); c.moveTo(cx - 11, torsoY); c.lineTo(cx + 11, torsoY); c.lineTo(cx, torsoY + 30); c.closePath(); c.fill();
      c.fillStyle = shade(outfit.top, 0.82); // lapels
      c.beginPath(); c.moveTo(cx - 20, torsoY); c.lineTo(cx - 10, torsoY); c.lineTo(cx - 2, torsoY + 30); c.lineTo(cx - 16, torsoY + 34); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(cx + 20, torsoY); c.lineTo(cx + 10, torsoY); c.lineTo(cx + 2, torsoY + 30); c.lineTo(cx + 16, torsoY + 34); c.closePath(); c.fill();
      if (k === 'suit') { // tie
        c.fillStyle = outfit.accent;
        c.beginPath(); c.moveTo(cx - 4, torsoY + 3); c.lineTo(cx + 4, torsoY + 3); c.lineTo(cx + 3, torsoY + 26); c.lineTo(cx, torsoY + 32); c.lineTo(cx - 3, torsoY + 26); c.closePath(); c.fill();
      } else { // pocket square
        c.fillStyle = outfit.accent; rr(c, cx + 13, torsoY + 20, 10, 6, 2); c.fill();
      }
    } else if (k === 'hoodie') {
      c.strokeStyle = outfit.accent; c.lineWidth = 3; c.lineCap = 'round';
      c.beginPath(); c.moveTo(cx - 6, torsoY + 8); c.lineTo(cx - 8, torsoY + 22); c.stroke();
      c.beginPath(); c.moveTo(cx + 6, torsoY + 8); c.lineTo(cx + 8, torsoY + 22); c.stroke();
      c.fillStyle = 'rgba(0,0,0,0.14)'; rr(c, cx - 15, torsoY + torsoH - 20, 30, 15, 6); c.fill();
    } else if (k === 'jersey') {
      c.fillStyle = outfit.accent;
      c.fillRect(cx - torsoW / 2 - 4, torsoY + 8, torsoW + 8, 6);
      c.font = 'bold 24px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText('7', cx, torsoY + 30);
    } else if (k === 'denim') {
      c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(cx, torsoY + 4); c.lineTo(cx, torsoY + torsoH); c.stroke();
      c.fillStyle = outfit.accent;
      for (let i = 0; i < 3; i++) { circ(c, cx, torsoY + 14 + i * 13, 2.4); c.fill(); }
      c.strokeStyle = 'rgba(255,255,255,0.30)';
      rr(c, cx - 22, torsoY + 16, 13, 12, 3); c.stroke();
      rr(c, cx + 9, torsoY + 16, 13, 12, 3); c.stroke();
    } else if (k === 'cardigan') {
      c.fillStyle = '#f6ead8';
      c.beginPath(); c.moveTo(cx - 9, torsoY); c.lineTo(cx + 9, torsoY); c.lineTo(cx + 7, torsoY + torsoH); c.lineTo(cx - 7, torsoY + torsoH); c.closePath(); c.fill();
      c.fillStyle = outfit.accent;
      for (let i = 0; i < 3; i++) { circ(c, cx - 11, torsoY + 16 + i * 13, 2.6); c.fill(); }
    } else if (k === 'tee') {
      circ(c, cx, torsoY + 24, 11); c.fillStyle = outfit.accent; c.fill();
      circ(c, cx, torsoY + 24, 6); c.fillStyle = outfit.top; c.fill();
    } else if (k === 'tunic' || k === 'blouse') {
      c.fillStyle = outfit.accent;
      ell(c, cx, torsoY + 3, 13, 6); c.fill(); // collar
      c.fillRect(cx - torsoW / 2 - 6, torsoY + torsoH - 9, torsoW + 12, 4);
      circ(c, cx, torsoY + 18, 3); c.fill();
    } else if (k === 'dress') {
      c.fillStyle = outfit.accent;
      ell(c, cx, torsoY + 3, 12, 6); c.fill(); // collar
      c.fillRect(cx - torsoW / 2 - 6, torsoY + 26, torsoW + 12, 5); // waist belt
      circ(c, cx, torsoY + 28.5, 4); c.fillStyle = '#ffd166'; c.fill();
      c.fillStyle = 'rgba(255,255,255,0.35)'; // skirt dots
      for (const [dx, dy] of [[-18, 40], [0, 44], [18, 40], [-9, 36], [10, 37]]) {
        circ(c, cx + dx, torsoY + dy, 2.6); c.fill();
      }
    } else if (k === 'overalls') {
      c.fillStyle = outfit.pants; // bib + straps over the tee
      rr(c, cx - 15, torsoY + 18, 30, torsoH - 16, 5); c.fill();
      c.fillRect(cx - 20, torsoY, 8, 22); c.fillRect(cx + 12, torsoY, 8, 22);
      c.fillStyle = outfit.accent;
      circ(c, cx - 16, torsoY + 21, 3.2); c.fill(); circ(c, cx + 16, torsoY + 21, 3.2); c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 2;
      rr(c, cx - 9, torsoY + 30, 18, 13, 4); c.stroke();
    } else if (k === 'tracksuit') {
      c.fillStyle = outfit.accent;
      c.fillRect(cx - torsoW / 2 - 4, torsoY + 12, torsoW + 8, 6); // chest stripe
      c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 2.4;
      c.beginPath(); c.moveTo(cx, torsoY + 2); c.lineTo(cx, torsoY + torsoH); c.stroke();
      circ(c, cx + 16, torsoY + 26, 4.5); c.fillStyle = outfit.accent; c.fill();
    } else if (k === 'wrap') {
      c.strokeStyle = shade(outfit.top, 0.78); c.lineWidth = 4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(cx - 14, torsoY + 2); c.lineTo(cx + 12, torsoY + 30); c.stroke();
      c.beginPath(); c.moveTo(cx + 14, torsoY + 2); c.lineTo(cx - 12, torsoY + 30); c.stroke();
      c.fillStyle = outfit.accent;
      c.fillRect(cx - torsoW / 2 - 6, torsoY + 31, torsoW + 12, 6); // sash
      circ(c, cx + 15, torsoY + 34, 4.5); c.fill();
    }
  } else { // back: accent stripe / light backpack for hoodie and T-shirt
    if (outfit.kind === 'hoodie' || outfit.kind === 'tee' || outfit.kind === 'jersey') {
      c.fillStyle = outfit.accent;
      rr(c, cx - 17, torsoY + 10, 34, 36, 10); c.fill();
      c.fillStyle = 'rgba(0,0,0,0.16)'; rr(c, cx - 17, torsoY + 10, 34, 11, 8); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.55)'; rr(c, cx - 9, torsoY + 27, 18, 12, 5); c.fill();
    } else if (outfit.kind === 'overalls') { // crossed straps
      c.strokeStyle = outfit.pants; c.lineWidth = 8; c.lineCap = 'round';
      c.beginPath(); c.moveTo(cx - 16, torsoY + 2); c.lineTo(cx + 14, torsoY + 34); c.stroke();
      c.beginPath(); c.moveTo(cx + 16, torsoY + 2); c.lineTo(cx - 14, torsoY + 34); c.stroke();
    } else {
      c.fillStyle = 'rgba(255,255,255,0.16)';
      c.fillRect(cx - torsoW / 2 - 4, torsoY + torsoH - 12, torsoW + 8, 5);
    }
  }
  c.restore();
  torsoPath(); c.strokeStyle = OUTLINE; c.lineWidth = 2.4; c.stroke();
  c.fillStyle = outfit.top2; // bottom hem of the outfit
  rr(c, cx - torsoW / 2 - 2, torsoY + torsoH - 5, torsoW + 4, 7, 3.5); c.fill();

  /* Near arm in profile view + emote/typing arms over the torso */
  if (typing) typingArms();
  else if (side && em === 0) {
    const swayA = sit ? flip * 10 : -swing * 13;
    arm(cx + flip * 4, shoulderY, cx + flip * 9 + swayA, torsoY + (sit ? 42 : 45), false);
  }
  if (em === 1) danceArms();
  if (em === 2) waveArm();

  /* ---- Neck and head ---- */
  c.fillStyle = shade(skin, 0.92);
  rr(c, cx - 7, headY + headR * 0.55, 14, 16, 6); c.fill();
  if (!side) {
    circ(c, cx - headR * 0.97, headY + 4, 6.5); c.fillStyle = skin; c.fill();
    circ(c, cx + headR * 0.97, headY + 4, 6.5); c.fill();
  }
  ell(c, headX, headY, headR, headR * 0.95);
  c.fillStyle = grad(c, headY - headR, headY + headR, shade(skin, 1.07), skin);
  c.fill();
  c.strokeStyle = OUTLINE; c.lineWidth = 2.2; c.stroke();
  if (side) {
    circ(c, headX + flip * headR * 0.95, headY + 6, 5); c.fillStyle = skin; c.fill(); // nose
    circ(c, headX - flip * headR * 0.28, headY + 5, 5.5); c.fill(); // ear
  }

  /* ---- Face ---- */
  const expr = em === 1 ? 1 : l.expression; // dancing always grins
  if (!back) {
    const happy = em === 1;
    const eye = (x, y, winkEye = false) => {
      if (happy || blink || winkEye) {
        c.strokeStyle = '#2b2320'; c.lineWidth = 2.8; c.lineCap = 'round';
        c.beginPath();
        if (happy) c.arc(x, y + 2, 4.6, Math.PI * 1.08, Math.PI * 1.92);
        else c.arc(x, y - 1, 4.4, Math.PI * 0.15, Math.PI * 0.85);
        c.stroke();
      } else {
        const big = expr === 4 ? 1.18 : 1;
        ell(c, x, y, 3.9 * big, 5.3 * big); c.fillStyle = '#2b2320'; c.fill();
        circ(c, x + 1.3, y - 1.8, 1.5); c.fillStyle = '#fff'; c.fill();
        circ(c, x - 1.2, y + 2.2, 0.8); c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
        c.strokeStyle = '#2b2320'; c.lineWidth = 2.2; c.lineCap = 'round'; // lid + lash flick
        c.beginPath(); c.arc(x, y - 0.6, 4.6 * big, Math.PI * 1.12, Math.PI * 1.88); c.stroke();
      }
    };
    const brow = (x, y, lift = 0, flat = false) => {
      c.strokeStyle = shade(hair, 0.9); c.lineWidth = 2.8; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x - 5, y - lift);
      c.quadraticCurveTo(x, y - lift - (flat ? 0.6 : 2.6), x + 5, y - lift); c.stroke();
    };
    const browLift = expr === 4 ? 3.5 : 0;
    const blushAt = (x, y) => {
      if (l.blush === 2) return;
      c.fillStyle = l.blush === 1 ? 'rgba(240,105,120,0.55)' : 'rgba(240,120,130,0.36)';
      ell(c, x, y, l.blush === 1 ? 6.4 : 5.8, 3.9); c.fill();
    };
    if (side) {
      eye(headX + flip * 13, headY + 2);
      brow(headX + flip * 13, headY - 7, browLift, expr === 2);
      blushAt(headX + flip * 16, headY + 12);
    } else {
      eye(cx - 10.5, headY + 2, expr === 3);
      eye(cx + 10.5, headY + 2);
      brow(cx - 10.5, headY - 7, browLift + (expr === 3 ? 2 : 0), expr === 2);
      brow(cx + 10.5, headY - 7, browLift, expr === 2);
      blushAt(cx - 17, headY + 12); blushAt(cx + 17, headY + 12);
      if (l.blush === 3) { // freckles across the nose and cheeks
        c.fillStyle = 'rgba(150,90,55,0.65)';
        for (const [dx, dy] of [[-13, 9], [-8, 11], [-3, 9.5], [3, 9.5], [8, 11], [13, 9], [-16, 12], [16, 12]]) {
          circ(c, cx + dx, headY + dy, 1.15); c.fill();
        }
      }
      c.strokeStyle = 'rgba(160,100,70,0.7)'; c.lineWidth = 2; c.lineCap = 'round';
      c.beginPath(); c.moveTo(cx, headY + 6); c.quadraticCurveTo(cx + 2, headY + 10, cx, headY + 11); c.stroke();
    }

    /* Facial hair (under the mouth so lips stay readable) */
    const fh = l.facialHair;
    if (fh > 0) {
      const fhCol = shade(hair, 0.92);
      if (side) {
        if (fh === 2 || fh === 4) {
          c.strokeStyle = fh === 4 ? 'rgba(60,45,38,0.4)' : fhCol;
          c.lineWidth = fh === 4 ? 9 : 12; c.lineCap = 'round';
          c.beginPath(); c.arc(headX + flip * 4, headY + 3, headR * 0.72,
            flip > 0 ? -0.25 : Math.PI - 1.35, flip > 0 ? 1.35 : Math.PI + 0.25); c.stroke();
        }
        if (fh === 1 || fh === 3) {
          c.fillStyle = fhCol;
          ell(c, headX + flip * 19, headY + 11, 6.5, 3.4); c.fill();
        }
        if (fh === 3) { ell(c, headX + flip * 18, headY + 20, 5.5, 6); c.fillStyle = fhCol; c.fill(); }
      } else {
        if (fh === 2 || fh === 4) { // beard / stubble band around the jaw
          c.strokeStyle = fh === 4 ? 'rgba(60,45,38,0.38)' : fhCol;
          c.lineWidth = fh === 4 ? 10 : 13; c.lineCap = 'round';
          c.beginPath(); c.arc(cx, headY + 2, headR * 0.76, Math.PI * 0.08, Math.PI * 0.92); c.stroke();
          if (fh === 2) { // cheek connectors
            capsule(c, cx - headR * 0.82, headY + 2, cx - headR * 0.74, headY + 14, 9, fhCol);
            capsule(c, cx + headR * 0.82, headY + 2, cx + headR * 0.74, headY + 14, 9, fhCol);
          }
        }
        if (fh === 1 || fh === 3) { // mustache wings
          c.fillStyle = fhCol;
          ell(c, cx - 6, headY + 11.5, 6.5, 3.2); c.fill();
          ell(c, cx + 6, headY + 11.5, 6.5, 3.2); c.fill();
        }
        if (fh === 3) { ell(c, cx, headY + 21, 6, 6.5); c.fillStyle = fhCol; c.fill(); }
      }
    }

    /* Mouth per expression (speaking overrides with an open mouth) */
    const mx = side ? headX + flip * 18 : cx;
    const my = headY + 13;
    if (speaking) {
      const open = 2.6 + Math.abs(Math.sin(time * 11)) * 3.4;
      ell(c, mx, my + 1.5, 4.6, open); c.fillStyle = '#7c3a34'; c.fill();
      ell(c, mx, my + 1.5 + open * 0.45, 3, open * 0.4); c.fillStyle = '#e58b8b'; c.fill();
    } else if (expr === 1) { // grin with teeth
      c.fillStyle = '#7c3a34';
      c.beginPath(); c.arc(mx, my - 1, 7, 0.08, Math.PI - 0.08); c.closePath(); c.fill();
      c.fillStyle = '#fff'; rr(c, mx - 5.6, my - 1.6, 11.2, 3.6, 1.8); c.fill();
      c.fillStyle = '#e58b8b'; ell(c, mx, my + 4.4, 4, 2.2); c.fill();
    } else if (expr === 4) { // wow
      ell(c, mx, my + 1, 4.2, 5.2); c.fillStyle = '#7c3a34'; c.fill();
      ell(c, mx, my + 3.4, 2.8, 2.2); c.fillStyle = '#e58b8b'; c.fill();
    } else if (expr === 2) { // calm, small gentle smile
      c.strokeStyle = '#8a4a3a'; c.lineWidth = 2.6; c.lineCap = 'round';
      c.beginPath(); c.arc(mx, my - 2.5, 5.2, Math.PI * 0.25, Math.PI * 0.75); c.stroke();
    } else if (side) {
      c.strokeStyle = '#8a4a3a'; c.lineWidth = 2.5; c.lineCap = 'round';
      c.beginPath(); c.arc(mx - flip * 1, my - 2, 5, flip > 0 ? 0.25 : Math.PI - 1.1, flip > 0 ? 1.35 : Math.PI - 0.25); c.stroke();
    } else { // smile / wink
      c.strokeStyle = '#8a4a3a'; c.lineWidth = 2.8; c.lineCap = 'round';
      c.beginPath(); c.arc(cx, my - 2, 7.4, Math.PI * 0.16, Math.PI * 0.84); c.stroke();
      circ(c, cx - 7.6, my + 1.2, 1.3); c.fillStyle = 'rgba(200,110,90,0.7)'; c.fill();
      circ(c, cx + 7.6, my + 1.2, 1.3); c.fill();
    }
  }

  /* ---- Hair (front/top of head) ---- */
  c.fillStyle = hair;
  const st = l.hairStyle;
  const hairShine = () => {
    c.strokeStyle = 'rgba(255,240,220,0.28)'; c.lineWidth = 4.5; c.lineCap = 'round';
    c.beginPath(); c.arc(headX, headY - 7, headR * 0.72, Math.PI * 1.18, Math.PI * 1.58); c.stroke();
  };
  const spikes = (count, spread, height) => {
    c.fillStyle = hair;
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0 : i / (count - 1) - 0.5;
      const bx = side ? headX + flip * t * headR * spread : headX + t * headR * spread;
      const by = headY - headR * Math.cos(t * 1.9) + 5;
      const leanS = side ? -flip * 5 : t * 12;
      c.beginPath();
      c.moveTo(bx - 6.5, by + 8); c.lineTo(bx + leanS, by - height); c.lineTo(bx + 6.5, by + 8);
      c.closePath(); c.fill();
    }
  };
  const cap = (fringe = 0.45) => { // hair cap with bangs (short/long/bun/ponytail)
    c.fillStyle = hair;
    c.beginPath();
    c.arc(headX, headY - 5, headR * 1.01, Math.PI * 0.98, Math.PI * 2.02);
    if (side) {
      c.quadraticCurveTo(headX + flip * headR * 0.5, headY - headR * 0.62, headX, headY - headR * 0.5);
      c.quadraticCurveTo(headX - flip * headR * 0.7, headY - headR * 0.4, headX - flip * headR, headY - 5);
    } else {
      c.quadraticCurveTo(headX + headR * 0.55, headY - headR * 0.62, headX + headR * 0.12, headY - headR * fringe);
      c.quadraticCurveTo(headX - headR * 0.45, headY - headR * 0.68, headX - headR, headY - 5);
    }
    c.closePath(); c.fill();
    c.strokeStyle = OUTLINE; c.lineWidth = 2; c.stroke();
    hairShine();
  };

  if (back) {
    if (st === 4) {
      circ(c, headX, headY, headR * 1.05); c.fillStyle = hair; c.fill();
      c.beginPath(); c.arc(headX, headY - 3, headR * 0.8, Math.PI * 1.1, Math.PI * 1.7);
      c.lineWidth = 5; c.strokeStyle = shade(hair, 1.14); c.stroke();
    } else if (st === 9) { // bald from behind: shine only
      c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 4; c.lineCap = 'round';
      c.beginPath(); c.arc(headX, headY - 4, headR * 0.68, Math.PI * 1.15, Math.PI * 1.55); c.stroke();
    } else if (st === 5) { // mohawk from behind: center strip
      c.fillStyle = hair;
      for (let i = 0; i < 5; i++) {
        const y = headY - headR + 4 + i * 10;
        c.beginPath(); c.moveTo(headX - 6, y + 12); c.lineTo(headX, y - 7); c.lineTo(headX + 6, y + 12); c.closePath(); c.fill();
      }
    } else if (st === 8) { // spiky from behind
      circ(c, headX, headY - 2, headR * 0.98); c.fillStyle = hair; c.fill();
      spikes(7, 1.7, 15); hairShine();
    } else {
      circ(c, headX, headY - 2, headR * 1.02); c.fill();
      hairShine();
      if (st === 3) { circ(c, headX, headY - headR - 4, 12); c.fillStyle = hair; c.fill(); }
      if (st === 7) { // ponytail tie + tail over the back panel
        circ(c, headX, headY - headR * 0.72, 6); c.fillStyle = outfit.accent; c.fill();
        capsule(c, headX, headY - headR * 0.7, headX + 3, headY + 54, 16, shade(hair, 0.92));
      }
      if (st === 2) for (let i = 0; i < 9; i++) {
        const a = i / 9 * Math.PI * 2;
        circ(c, headX + Math.cos(a) * headR * 0.85, headY - 2 + Math.sin(a) * headR * 0.85, 9.5);
        c.fillStyle = hair; c.fill();
      }
    }
  } else if (st === 4) { // hijab: frame around the face
    c.beginPath();
    c.arc(headX, headY, headR * 1.08, 0, Math.PI * 2);
    c.arc(headX, headY + 3, headR * 0.82, 0, Math.PI * 2, true);
    c.fillStyle = hair; c.fill();
    c.strokeStyle = shade(hair, 1.16); c.lineWidth = 5; c.lineCap = 'round';
    c.beginPath(); c.arc(headX, headY - 4, headR * 0.94, Math.PI * 1.08, Math.PI * 1.92); c.stroke();
  } else if (st === 9) { // bald: shine + tiny side tufts
    c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 4.5; c.lineCap = 'round';
    c.beginPath(); c.arc(headX, headY - 5, headR * 0.66, Math.PI * 1.15, Math.PI * 1.55); c.stroke();
    c.fillStyle = hair;
    if (side) { ell(c, headX - flip * headR * 0.88, headY + 2, 5, 9); c.fill(); }
    else {
      ell(c, headX - headR * 0.94, headY + 2, 5, 9); c.fill();
      ell(c, headX + headR * 0.94, headY + 2, 5, 9); c.fill();
    }
  } else if (st === 2) { // curly
    for (let i = 0; i < 9; i++) {
      const a = Math.PI + i / 8 * Math.PI;
      circ(c, headX + Math.cos(a) * headR * 0.86, headY + Math.sin(a) * headR * 0.8 - 3, 10.5);
      c.fillStyle = i % 2 ? shade(hair, 1.1) : hair; c.fill();
    }
    circ(c, headX, headY - headR * 0.82, 12.5); c.fillStyle = hair; c.fill();
  } else if (st === 5) { // mohawk
    spikes(side ? 6 : 5, side ? 1.5 : 0.5, 16);
    if (!side) { // short sides
      c.fillStyle = hair;
      c.beginPath(); c.arc(headX, headY - 6, headR, Math.PI * 1.02, Math.PI * 1.3); c.lineTo(headX - headR * 0.6, headY - 12); c.closePath(); c.fill();
      c.beginPath(); c.arc(headX, headY - 6, headR, Math.PI * 1.7, Math.PI * 1.98); c.lineTo(headX + headR * 0.6, headY - 12); c.closePath(); c.fill();
    }
  } else if (st === 8) { // spiky all over the top
    cap(0.55);
    spikes(side ? 6 : 7, side ? 1.6 : 1.7, 15);
  } else if (st === 6) { // bob: straight fringe + chin-length sides
    cap(0.38);
    c.fillStyle = hair;
    if (side) {
      rr(c, headX - flip * headR * 1.02 - (flip < 0 ? 0 : 12), headY - 8, 12, 40, 6); c.fill();
    } else {
      rr(c, cx - headR * 1.1, headY - 8, 12, 42, 6); c.fill();
      rr(c, cx + headR * 1.1 - 12, headY - 8, 12, 42, 6); c.fill();
      c.fillRect(cx - headR * 0.72, headY - headR * 0.52, headR * 1.44, 7); // fringe line
    }
  } else {
    if (st === 3) { // bun
      const bx = headX + (side ? -flip * 6 : 0), by = headY - headR - 3;
      circ(c, bx, by, 12); c.fillStyle = hair; c.fill();
      circ(c, bx - 3, by - 4, 4.5); c.fillStyle = shade(hair, 1.25); c.fill();
      circ(c, bx + 8, by + 7, 4); c.fillStyle = outfit.accent; c.fill();
    }
    if (st === 7) { // ponytail tie
      const tx = side ? headX - flip * headR * 0.9 : cx + headR * 0.88;
      circ(c, tx, headY - headR * 0.6, 6.5); c.fillStyle = outfit.accent; c.fill();
    }
    cap();
    if (st === 1 && !side) { // strands in front of the shoulders
      c.fillStyle = hair;
      rr(c, cx - headR * 1.08, headY - 6, 11, 54, 5.5); c.fill();
      rr(c, cx + headR * 1.08 - 11, headY - 6, 11, 54, 5.5); c.fill();
    }
  }

  /* ---- Accessories (main slot + extra layer) ---- */
  const drawGlasses = (dark) => {
    if (back) { // temples from behind
      c.strokeStyle = '#2e2a33'; c.lineWidth = 3;
      c.beginPath(); c.moveTo(headX - headR, headY - 2); c.lineTo(headX - headR * 0.55, headY - 4); c.stroke();
      c.beginPath(); c.moveTo(headX + headR, headY - 2); c.lineTo(headX + headR * 0.55, headY - 4); c.stroke();
      return;
    }
    if (dark) { // sunglasses
      c.fillStyle = '#23202b';
      if (side) {
        rr(c, headX + flip * 13 - 10, headY - 5, 20, 13, 6); c.fill();
        c.strokeStyle = '#23202b'; c.lineWidth = 3.4;
        c.beginPath(); c.moveTo(headX + flip * 4, headY - 2); c.lineTo(headX - flip * headR * 0.8, headY - 4); c.stroke();
      } else {
        rr(c, cx - 21, headY - 5, 19, 13, 6); c.fill();
        rr(c, cx + 2, headY - 5, 19, 13, 6); c.fill();
        c.strokeStyle = '#23202b'; c.lineWidth = 3.4;
        c.beginPath(); c.moveTo(cx - 2, headY - 1); c.lineTo(cx + 2, headY - 1); c.stroke();
      }
      c.strokeStyle = 'rgba(255,255,255,0.65)'; c.lineWidth = 2.6; c.lineCap = 'round';
      const gx = side ? headX + flip * 13 : cx - 11;
      c.beginPath(); c.moveTo(gx - 5, headY + 5); c.lineTo(gx + 2, headY - 3); c.stroke();
      return;
    }
    c.strokeStyle = '#2e2a33'; c.lineWidth = 3;
    if (side) {
      circ(c, headX + flip * 13, headY + 2, 9.5); c.stroke();
      c.beginPath(); c.moveTo(headX + flip * 5, headY); c.lineTo(headX - flip * headR * 0.8, headY - 3); c.stroke();
    } else {
      circ(c, cx - 11, headY + 2, 10); c.stroke();
      circ(c, cx + 11, headY + 2, 10); c.stroke();
      c.beginPath(); c.moveTo(cx - 1.5, headY); c.lineTo(cx + 1.5, headY); c.stroke();
      c.beginPath(); c.moveTo(cx - 21, headY); c.lineTo(cx - headR, headY - 3); c.stroke();
      c.beginPath(); c.moveTo(cx + 21, headY); c.lineTo(cx + headR, headY - 3); c.stroke();
    }
    c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 2.4; c.lineCap = 'round';
    const gx = side ? headX + flip * 13 : cx - 11;
    c.beginPath(); c.moveTo(gx - 4, headY + 6); c.lineTo(gx + 3, headY - 4); c.stroke();
  };
  const drawAcc = (kind) => {
    if (kind === 'glasses') drawGlasses(false);
    else if (kind === 'sunglasses') drawGlasses(true);
    else if (kind === 'cap') {
      const capCol = outfit.accent === '#ffffff' ? '#e0483e' : outfit.accent;
      c.fillStyle = capCol;
      c.beginPath(); c.arc(headX, headY - 9, headR * 1.04, Math.PI, 0); c.closePath(); c.fill();
      c.fillStyle = shade(capCol, 0.85);
      if (side) ell(c, headX + flip * headR * 1.18, headY - 10, 16, 5);
      else if (back) ell(c, headX, headY - 8, headR * 0.9, 5);
      else ell(c, headX, headY - 9, headR * 1.08, 6);
      c.fill();
      circ(c, headX, headY - 9 - headR * 1.02, 4.5); c.fillStyle = shade(capCol, 0.8); c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 2.4;
      c.beginPath(); c.arc(headX, headY - 9, headR * 0.62, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
    } else if (kind === 'beanie') {
      const col = outfit.accent === '#ffffff' ? '#e0483e' : outfit.accent;
      c.fillStyle = col;
      c.beginPath(); c.arc(headX, headY - 8, headR * 1.05, Math.PI, 0); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.16)'; c.lineWidth = 2.2;
      for (const dx of [-16, -8, 0, 8, 16]) {
        c.beginPath(); c.moveTo(headX + dx, headY - 8 - Math.sqrt(Math.max(0, (headR * 1.05) ** 2 - dx * dx)) + 3);
        c.lineTo(headX + dx, headY - 10); c.stroke();
      }
      c.fillStyle = shade(col, 0.82);
      rr(c, headX - headR * 1.06, headY - 14, headR * 2.12, 10, 5); c.fill();
      circ(c, headX, headY - 12 - headR * 1.02, 7); c.fillStyle = '#fff7ea'; c.fill();
      c.strokeStyle = OUTLINE; c.lineWidth = 1.6; c.stroke();
    } else if (kind === 'headphones') {
      c.strokeStyle = '#2e2a33'; c.lineWidth = 6; c.lineCap = 'round';
      c.beginPath(); c.arc(headX, headY - 3, headR * 1.06, Math.PI * 1.02, Math.PI * 1.98); c.stroke();
      const cup = (x) => {
        c.fillStyle = '#3a3644'; rr(c, x - 7, headY - 8, 14, 24, 7); c.fill();
        c.fillStyle = outfit.accent; rr(c, x - 4, headY - 3, 8, 14, 4); c.fill();
      };
      if (side) cup(headX - flip * 4);
      else { cup(headX - headR * 1.02); cup(headX + headR * 1.02); }
    } else if (kind === 'bow' && !back) {
      const bx = side ? cx + flip * 13 : cx;
      const by = torsoY + 6;
      c.fillStyle = '#c0392b';
      c.beginPath(); c.moveTo(bx, by); c.lineTo(bx - 13, by - 7); c.lineTo(bx - 13, by + 7); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(bx, by); c.lineTo(bx + 13, by - 7); c.lineTo(bx + 13, by + 7); c.closePath(); c.fill();
      circ(c, bx, by, 4.6); c.fillStyle = '#96281b'; c.fill();
    } else if (kind === 'scarf') {
      const col = outfit.accent === '#ffffff' ? '#e0483e' : outfit.accent;
      c.fillStyle = col;
      ell(c, cx, torsoY + 3, side ? 17 : 21, 9); c.fill();
      c.strokeStyle = OUTLINE; c.lineWidth = 1.8; c.stroke();
      if (!back) { // tail with fringe
        const tx = side ? cx + flip * 12 : cx + 11;
        rr(c, tx - 6, torsoY + 8, 12, 26, 5); c.fillStyle = shade(col, 0.92); c.fill();
        c.strokeStyle = shade(col, 0.75); c.lineWidth = 2;
        for (const dx of [-3.5, 0, 3.5]) {
          c.beginPath(); c.moveTo(tx + dx, torsoY + 33); c.lineTo(tx + dx, torsoY + 38); c.stroke();
        }
      }
      c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 2.4; c.lineCap = 'round';
      c.beginPath(); c.arc(cx, torsoY + 1, side ? 13 : 16, Math.PI * 1.15, Math.PI * 1.7); c.stroke();
    } else if (kind === 'flower' && !back) {
      const fx = side ? headX + flip * 17 : headX + headR * 0.72;
      const fy = headY - headR * 0.62;
      c.fillStyle = '#ff8fab';
      for (let i = 0; i < 5; i++) {
        const a = i / 5 * Math.PI * 2 - Math.PI / 2;
        ell(c, fx + Math.cos(a) * 6, fy + Math.sin(a) * 6, 5, 5); c.fill();
      }
      circ(c, fx, fy, 4); c.fillStyle = '#ffd166'; c.fill();
    } else if (kind === 'earrings' && !back) {
      const ring = (x, y) => {
        circ(c, x, y, 2.2); c.fillStyle = '#ffd166'; c.fill();
        c.strokeStyle = '#e0a83c'; c.lineWidth = 2.2;
        c.beginPath(); c.arc(x, y + 5.5, 3.6, 0, Math.PI * 2); c.stroke();
      };
      if (side) ring(headX - flip * headR * 0.28, headY + 9);
      else { ring(cx - headR * 0.97, headY + 9); ring(cx + headR * 0.97, headY + 9); }
    } else if (kind === 'starpin' && !back) {
      const sx = side ? cx + flip * 12 : cx - 16, sy = torsoY + 17;
      c.fillStyle = '#ffd166';
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = i / 10 * Math.PI * 2 - Math.PI / 2;
        const rad = i % 2 ? 3.4 : 7.5;
        const px = sx + Math.cos(a) * rad, py = sy + Math.sin(a) * rad;
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.closePath(); c.fill();
      c.strokeStyle = 'rgba(160,110,20,0.6)'; c.lineWidth = 1.4; c.stroke();
    }
  };
  const ACC_KIND = [null, 'glasses', 'cap', 'headphones', 'bow', 'scarf', 'beanie', 'flower', 'earrings'];
  const EXTRA_KIND = [null, 'sunglasses', 'starpin', 'scarf', 'earrings', 'flower'];
  const mainKind = ACC_KIND[l.accessory];
  const extraKind = EXTRA_KIND[l.extra];
  // Sunglasses replace plain glasses instead of stacking both frames.
  if (mainKind && !(mainKind === 'glasses' && extraKind === 'sunglasses')) drawAcc(mainKind);
  if (extraKind && extraKind !== mainKind) drawAcc(extraKind);

  c.restore();
  return canvas;
}
