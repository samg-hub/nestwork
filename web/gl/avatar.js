// Nestwork — customizable avatar (procedural Canvas2D, no external assets)
// look = { skin:0..5, hairStyle:0..5, hairColor:0..7, body:0..9, accessory:0..4 }
// dir: 0 down (front) 1 up (back) 2 left 3 right — same contract as the current atlas/renderer
// frame: walk-cycle phase; the cycle has 4 frames (0 neutral, 1 left step, 2 passing, 3 right step)
//        Fractional values are allowed; frame=0 is the neutral standing pose.
// sitting: seated on a chair/sofa. emote: 0 none, 1 dance, 2 wave (hand waving)
// buildAvatarCanvas returns a 144x192 canvas; feet at the bottom of the canvas (y≈186),
// the renderer draws the ground shadow. Caching by look+dir+frame is the renderer's job.

export const AVATAR_W = 144;
export const AVATAR_H = 192;

const SKINS = ['#ffe3c2', '#f6cfa5', '#eab086', '#cf8f5f', '#a96a42', '#7c4a2d'];
const HAIR_COLORS = ['#211a17', '#3d2718', '#6f4126', '#d9a94f', '#a63d22', '#b9bec7', '#2aa79b', '#e56aa0'];
const HAIR_STYLES = ['Short', 'Long', 'Curly', 'Bun', 'Hijab', 'Mohawk'];
const ACCESSORIES = ['None', 'Glasses', 'Cap', 'Headphones', 'Bow tie'];
// body: full outfit (top + pants/skirt + accent); kind drives the painting details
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
];

export const LOOK_OPTIONS = {
  skin: { label: 'Skin tone', values: SKINS.map((color, i) => ({ value: i, label: `Skin ${i + 1}`, color })) },
  hairStyle: { label: 'Hair style', values: HAIR_STYLES.map((label, i) => ({ value: i, label })) },
  hairColor: {
    label: 'Hair color',
    values: HAIR_COLORS.map((color, i) => ({
      value: i, color,
      label: ['Black', 'Dark brown', 'Brown', 'Blond', 'Red', 'Gray', 'Teal', 'Pink'][i],
    })),
  },
  body: { label: 'Outfit', values: BODIES.map((b, i) => ({ value: i, label: b.label, color: b.top })) },
  accessory: { label: 'Accessory', values: ACCESSORIES.map((label, i) => ({ value: i, label })) },
};

export const DEFAULT_LOOK = { skin: 1, hairStyle: 0, hairColor: 1, body: 0, accessory: 0 };

const clampI = (v, hi) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(0, n)) : 0;
};

/** Converts any input (look object, numeric code, null) into a valid, complete look. */
export function normalizeLook(look) {
  if (typeof look === 'number' || (typeof look === 'string' && /^\d+$/.test(look.trim()))) {
    return lookFromCode(Number(look));
  }
  const o = look && typeof look === 'object' ? look : {};
  return {
    skin: clampI(o.skin ?? DEFAULT_LOOK.skin, 5),
    hairStyle: clampI(o.hairStyle ?? DEFAULT_LOOK.hairStyle, 5),
    hairColor: clampI(o.hairColor ?? DEFAULT_LOOK.hairColor, 7),
    body: clampI(o.body ?? DEFAULT_LOOK.body, 9),
    accessory: clampI(o.accessory ?? DEFAULT_LOOK.accessory, 4),
  };
}

export function randomLook() {
  const r = (n) => Math.floor(Math.random() * n);
  return { skin: r(6), hairStyle: r(6), hairColor: r(8), body: r(10), accessory: r(5) };
}

/** Compact numeric code for the protocol (0 to 14399): skin + 6*hairStyle + 36*hairColor + 288*body + 2880*accessory */
export function lookToCode(look) {
  const l = normalizeLook(look);
  return l.skin + 6 * l.hairStyle + 36 * l.hairColor + 288 * l.body + 2880 * l.accessory;
}

export function lookFromCode(code) {
  let n = clampI(code, 14399);
  const skin = n % 6; n = (n / 6) | 0;
  const hairStyle = n % 6; n = (n / 6) | 0;
  const hairColor = n % 8; n = (n / 8) | 0;
  const body = n % 10; n = (n / 10) | 0;
  return { skin, hairStyle, hairColor, body, accessory: n % 5 };
}

/* ---------------- Drawing helpers ---------------- */
function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.min(255, Math.max(0, Math.round(v * f)));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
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

/* ---------------- Avatar painting ---------------- */
export function buildAvatarCanvas(look, dir = 0, frame = 0, sitting = false, emote = 0) {
  const l = normalizeLook(look);
  const d = clampI(dir, 3);
  const em = clampI(emote, 2);
  const sit = !!sitting && em === 0;
  const f = Number.isFinite(Number(frame)) ? Number(frame) : 0;
  const p = f * Math.PI / 2;               // cycle phase
  const swing = Math.sin(p);               // 0 neutral, +/-1 at step peak
  const side = d === 2 || d === 3;
  const flip = d === 2 ? -1 : 1;           // facing direction in profile view
  const back = d === 1;

  const skin = SKINS[l.skin];
  const hair = HAIR_COLORS[l.hairColor];
  const outfit = BODIES[l.body];

  const canvas = typeof document !== 'undefined'
    ? document.createElement('canvas')
    : new OffscreenCanvas(AVATAR_W, AVATAR_H);
  canvas.width = AVATAR_W; canvas.height = AVATAR_H;
  const c = canvas.getContext('2d');

  const cx = AVATAR_W / 2;
  const ground = 186;
  // Vertical body offset: walk bounce, sitting, dancing
  let bob = sit ? 13 : -3 * Math.abs(Math.cos(p)) + 1.5;
  if (em === 1) bob = -7 * Math.abs(Math.sin(p));
  if (em === 2) bob = -2 * Math.abs(Math.sin(p));
  if (f === 0 && em === 0 && !sit) bob = 0; // neutral standing

  const headR = 27;
  const headY = 46 + bob;
  const headX = cx + (side ? flip * 4 : 0);
  const torsoY = 76 + bob;
  const torsoH = sit ? 46 : 52;
  const hipY = torsoY + torsoH - 4;
  const torsoW = side ? 46 : (outfit.kind === 'tunic' ? 62 : 56);

  c.save();
  if (em === 1) { // dance sway around the feet
    c.translate(cx, ground); c.rotate(swing * 0.07); c.translate(-cx, -ground);
  } else if (em === 2) {
    c.translate(cx, ground); c.rotate(Math.sin(p) * 0.02); c.translate(-cx, -ground);
  }

  /* ---- Hair behind the body (long / hijab) ---- */
  if (l.hairStyle === 1 && !side) {
    c.fillStyle = shade(hair, 0.88);
    rr(c, cx - headR * 1.14, headY - headR * 0.55, headR * 2.28, back ? 86 : 74, headR * 0.85); c.fill();
  }
  if (l.hairStyle === 1 && side) {
    c.fillStyle = shade(hair, 0.88);
    rr(c, headX - flip * headR * 1.05 - (flip < 0 ? 0 : headR * 0.62), headY - headR * 0.5, headR * 0.62, 78, headR * 0.3); c.fill();
  }
  if (l.hairStyle === 4) { // covers the shoulders
    c.fillStyle = shade(hair, 0.92);
    rr(c, cx - headR * 1.22, headY - headR * 0.4, headR * 2.44, back ? 84 : 66, headR * 0.95); c.fill();
  }

  /* ---- Legs ---- */
  const shoe = (x, y, dirSign) => {
    c.fillStyle = outfit.shoe;
    ell(c, x + dirSign * 4, y, 11, 5.5); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.55)';
    ell(c, x + dirSign * 4, y + 3.4, 11, 2.2); c.fill();
  };
  const leg = (hipX, kneeX, kneeY, ankX, ankY, dark) => {
    const col = dark ? shade(outfit.pants, 0.82) : outfit.pants;
    capsule(c, hipX, hipY, kneeX, kneeY, 15, col);
    capsule(c, kneeX, kneeY, ankX, ankY, 12.5, col);
    c.fillStyle = 'rgba(255,255,255,0.20)'; // pants cuff
    ell(c, ankX, ankY + 1, 7, 3); c.fill();
  };
  if (sit) {
    if (side) {
      // Profile: thighs reach forward (facing side), shins drop in front
      // of the seat, both shoes point the way the sitter faces.
      leg(cx - flip * 4, cx + flip * 26, hipY + 16, cx + flip * 27, ground - 8, true);
      shoe(cx + flip * 27, ground - 5, flip);
      leg(cx + flip * 2, cx + flip * 32, hipY + 18, cx + flip * 33, ground - 6, false);
      shoe(cx + flip * 33, ground - 3, flip);
    } else if (back) {
      // Facing away (north, e.g. at a desk): the thighs reach forward,
      // up-screen under the desk, and the shins/feet are hidden behind
      // the chair back. Only the forward knees peek out beside the
      // torso; drawing shins hanging below the hips put the legs
      // behind the chair, on the wrong side of the backrest.
      const thigh = (s) => {
        capsule(c, cx + s * 11, hipY + 4, cx + s * 33, hipY - 9, 17, outfit.pants);
        circ(c, cx + s * 34, hipY - 10, 9.5); // knee, forward of the seat
        c.fillStyle = shade(outfit.pants, 1.08); c.fill();
      };
      thigh(-1); thigh(1);
    } else {
      // Facing the camera (south): thighs forward toward the viewer,
      // shins drop in front of the seat.
      leg(cx - 12, cx - 19, hipY + 17, cx - 19, ground - 7, false);
      leg(cx + 12, cx + 19, hipY + 17, cx + 19, ground - 7, false);
      shoe(cx - 19, ground - 3, -0.4); shoe(cx + 19, ground - 3, 0.4);
    }
  } else if (side) {
    const stride = em === 1 ? swing * 10 : swing * 17;
    const liftF = Math.max(0, swing) * 7, liftB = Math.max(0, -swing) * 7;
    leg(cx - flip * 3, cx - flip * 3 - stride * 0.55, hipY + 26 - liftB * 0.4, cx - stride, ground - 8 - liftB, true);
    leg(cx + flip * 3, cx + flip * 3 + stride * 0.55 + flip * 4, hipY + 26 - liftF * 0.4, cx + stride + flip * 2, ground - 8 - liftF, false);
    shoe(cx - stride, ground - 4 - liftB, flip);
    shoe(cx + stride + flip * 2, ground - 4 - liftF, flip);
  } else {
    const spread = em === 1 ? 15 + Math.abs(swing) * 5 : 13;
    const liftL = em === 1 ? Math.max(0, swing) * 6 : Math.max(0, swing) * 8;
    const liftR = em === 1 ? Math.max(0, -swing) * 6 : Math.max(0, -swing) * 8;
    leg(cx - 11, cx - spread - 1, hipY + 27 - liftL * 0.5, cx - spread, ground - 8 - liftL, false);
    leg(cx + 11, cx + spread + 1, hipY + 27 - liftR * 0.5, cx + spread, ground - 8 - liftR, false);
    shoe(cx - spread, ground - 4 - liftL, -0.4);
    shoe(cx + spread, ground - 4 - liftR, 0.4);
  }

  /* ---- Arms (behind/in front depending on view) ---- */
  const arm = (sx, sy, hx, hy, dark) => {
    const col = dark ? shade(outfit.top2, 0.85) : outfit.top2;
    const ex = (sx + hx) / 2 + (hx - sx) * 0.12, ey = (sy + hy) / 2 + 4;
    capsule(c, sx, sy, ex, ey, 14, col);
    capsule(c, ex, ey, hx, hy, 11.5, col);
    circ(c, hx, hy + 3, 6.5); c.fillStyle = dark ? shade(skin, 0.9) : skin; c.fill();
  };
  const shoulderY = torsoY + 10;
  const waveArm = () => { // right hand up, waving with the phase
    const hx = cx + 40 + Math.sin(p * 2) * 7, hy = headY - 26 + Math.cos(p * 2) * 3;
    arm(cx + torsoW / 2 - 4, shoulderY, hx, hy, false);
  };
  const danceArms = () => {
    const up = Math.sin(p), up2 = Math.sin(p + Math.PI);
    arm(cx - torsoW / 2 + 4, shoulderY, cx - 42, headY - 8 - Math.max(0, up) * 26 + Math.max(0, -up) * 22, false);
    arm(cx + torsoW / 2 - 4, shoulderY, cx + 42, headY - 8 - Math.max(0, up2) * 26 + Math.max(0, -up2) * 22, false);
  };
  const restArms = () => {
    if (side) {
      const sway = sit ? 0 : swing * 13;
      arm(cx - flip * 6, shoulderY, cx - flip * 8 - sway, torsoY + 44, true); // far arm
    } else {
      const swayL = sit ? 2 : swing * 7, swayR = sit ? -2 : -swing * 7;
      const liftL = sit ? 10 : Math.max(0, -swing) * 5, liftR = sit ? 10 : Math.max(0, swing) * 5;
      arm(cx - torsoW / 2 + 2, shoulderY, cx - torsoW / 2 - 7 + swayL * 0.4, torsoY + 46 - liftL, false);
      if (em !== 2) arm(cx + torsoW / 2 - 2, shoulderY, cx + torsoW / 2 + 7 + swayR * 0.4, torsoY + 46 - liftR, false);
    }
  };
  if (em !== 1) restArms();

  /* ---- Torso ---- */
  const torsoPath = () => {
    const x0 = cx - torsoW / 2, x1 = cx + torsoW / 2;
    const flare = outfit.kind === 'tunic' ? 7 : 2;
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
    }
  } else { // back: accent stripe / light backpack for hoodie and T-shirt
    if (outfit.kind === 'hoodie' || outfit.kind === 'tee' || outfit.kind === 'jersey') {
      c.fillStyle = outfit.accent;
      rr(c, cx - 17, torsoY + 10, 34, 36, 10); c.fill();
      c.fillStyle = 'rgba(0,0,0,0.16)'; rr(c, cx - 17, torsoY + 10, 34, 11, 8); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.55)'; rr(c, cx - 9, torsoY + 27, 18, 12, 5); c.fill();
    } else {
      c.fillStyle = 'rgba(255,255,255,0.16)';
      c.fillRect(cx - torsoW / 2 - 4, torsoY + torsoH - 12, torsoW + 8, 5);
    }
  }
  c.restore();
  c.fillStyle = outfit.top2; // bottom hem of the outfit
  rr(c, cx - torsoW / 2 - 2, torsoY + torsoH - 5, torsoW + 4, 7, 3.5); c.fill();

  /* Near arm in profile view + emote arms over the torso */
  if (side && em === 0) {
    const sway = sit ? flip * 6 : -swing * 13;
    arm(cx + flip * 4, shoulderY, cx + flip * 9 + sway, torsoY + (sit ? 40 : 45), false);
  }
  if (em === 1) danceArms();
  if (em === 2) waveArm();

  /* ---- Neck and head ---- */
  c.fillStyle = shade(skin, 0.92);
  rr(c, cx - 7, headY + headR * 0.55, 14, 16, 6); c.fill();
  if (!side) {
    circ(c, cx - headR * 0.97, headY + 4, 6); c.fillStyle = skin; c.fill();
    circ(c, cx + headR * 0.97, headY + 4, 6); c.fill();
  }
  circ(c, headX, headY, headR);
  c.fillStyle = grad(c, headY - headR, headY + headR, shade(skin, 1.07), skin);
  c.fill();
  if (side) {
    circ(c, headX + flip * headR * 0.95, headY + 6, 5); c.fillStyle = skin; c.fill(); // nose
    circ(c, headX - flip * headR * 0.28, headY + 5, 5.5); c.fill(); // ear
  }

  /* ---- Face ---- */
  if (!back) {
    const happy = em === 1;
    const eye = (x, y) => {
      if (happy) {
        c.strokeStyle = '#2b2320'; c.lineWidth = 2.6; c.lineCap = 'round';
        c.beginPath(); c.arc(x, y + 2, 4.4, Math.PI * 1.08, Math.PI * 1.92); c.stroke();
      } else {
        ell(c, x, y, 3.4, 4.6); c.fillStyle = '#2b2320'; c.fill();
        circ(c, x + 1.2, y - 1.6, 1.3); c.fillStyle = '#fff'; c.fill();
      }
    };
    const brow = (x, y) => {
      c.strokeStyle = shade(hair, 0.9); c.lineWidth = 2.6; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x - 4.5, y); c.quadraticCurveTo(x, y - 2.4, x + 4.5, y); c.stroke();
    };
    if (side) {
      eye(headX + flip * 13, headY + 2);
      brow(headX + flip * 13, headY - 7);
      c.fillStyle = 'rgba(240,120,130,0.35)';
      ell(c, headX + flip * 16, headY + 11, 5, 3.4); c.fill();
      c.strokeStyle = '#8a4a3a'; c.lineWidth = 2.4; c.lineCap = 'round';
      c.beginPath(); c.arc(headX + flip * 17, headY + 11, 4.6, flip > 0 ? 0.25 : Math.PI - 1.1, flip > 0 ? 1.35 : Math.PI - 0.25); c.stroke();
    } else {
      eye(cx - 10, headY + 2); eye(cx + 10, headY + 2);
      brow(cx - 10, headY - 7); brow(cx + 10, headY - 7);
      c.fillStyle = 'rgba(240,120,130,0.35)';
      ell(c, cx - 16, headY + 11, 5.5, 3.6); c.fill();
      ell(c, cx + 16, headY + 11, 5.5, 3.6); c.fill();
      c.strokeStyle = 'rgba(160,100,70,0.7)'; c.lineWidth = 2; c.lineCap = 'round';
      c.beginPath(); c.moveTo(cx, headY + 6); c.quadraticCurveTo(cx + 2, headY + 10, cx, headY + 11); c.stroke();
      if (happy) { // open smiling mouth
        c.fillStyle = '#7c3a34';
        c.beginPath(); c.arc(cx, headY + 13, 6.5, 0.1, Math.PI - 0.1); c.closePath(); c.fill();
        c.fillStyle = '#e58b8b'; ell(c, cx, headY + 17.5, 4, 2.4); c.fill();
      } else {
        c.strokeStyle = '#8a4a3a'; c.lineWidth = 2.6;
        c.beginPath(); c.arc(cx, headY + 11, 7, Math.PI * 0.18, Math.PI * 0.82); c.stroke();
      }
    }
  }

  /* ---- Hair (front/top of head) ---- */
  c.fillStyle = hair;
  const st = l.hairStyle;
  if (back) {
    if (st === 4) {
      circ(c, headX, headY, headR * 1.05); c.fillStyle = hair; c.fill();
      c.fillStyle = shade(hair, 1.14);
      c.beginPath(); c.arc(headX, headY - 3, headR * 0.8, Math.PI * 1.1, Math.PI * 1.7);
      c.lineWidth = 5; c.strokeStyle = shade(hair, 1.14); c.stroke();
    } else if (st === 5) { // mohawk from behind: center strip
      circ(c, headX, headY, headR); c.fillStyle = skin; c.fill();
      c.fillStyle = hair;
      for (let i = 0; i < 5; i++) {
        const y = headY - headR + 4 + i * 10;
        c.beginPath(); c.moveTo(headX - 6, y + 12); c.lineTo(headX, y - 7); c.lineTo(headX + 6, y + 12); c.closePath(); c.fill();
      }
    } else {
      circ(c, headX, headY - 2, headR * 1.02); c.fill();
      c.strokeStyle = 'rgba(255,240,220,0.25)'; c.lineWidth = 5; c.lineCap = 'round';
      c.beginPath(); c.arc(headX, headY - 4, headR * 0.7, Math.PI * 1.15, Math.PI * 1.6); c.stroke();
      if (st === 3) { circ(c, headX, headY - headR - 4, 12); c.fillStyle = hair; c.fill(); }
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
  } else if (st === 2) { // curly
    for (let i = 0; i < 9; i++) {
      const a = Math.PI + i / 8 * Math.PI;
      circ(c, headX + Math.cos(a) * headR * 0.86, headY + Math.sin(a) * headR * 0.8 - 3, 10);
      c.fillStyle = i % 2 ? shade(hair, 1.1) : hair; c.fill();
    }
    circ(c, headX, headY - headR * 0.82, 12); c.fillStyle = hair; c.fill();
  } else if (st === 5) { // mohawk
    c.fillStyle = hair;
    const spikes = side ? 6 : 5;
    for (let i = 0; i < spikes; i++) {
      const t = i / (spikes - 1) - 0.5;
      const bx = side ? headX + flip * t * headR * 1.5 : headX + t * headR * 0.5;
      const by = headY - headR * Math.cos(t * (side ? 1.9 : 0.7)) + 4;
      const lean = side ? -flip * 5 : t * 10;
      c.beginPath();
      c.moveTo(bx - 6, by + 8); c.lineTo(bx + lean, by - 17); c.lineTo(bx + 6, by + 8);
      c.closePath(); c.fill();
    }
    if (!side) { // short sides
      c.beginPath(); c.arc(headX, headY - 6, headR, Math.PI * 1.02, Math.PI * 1.3); c.lineTo(headX - headR * 0.6, headY - 12); c.closePath(); c.fill();
      c.beginPath(); c.arc(headX, headY - 6, headR, Math.PI * 1.7, Math.PI * 1.98); c.lineTo(headX + headR * 0.6, headY - 12); c.closePath(); c.fill();
    }
  } else {
    if (st === 3) { // bun
      circ(c, headX + (side ? -flip * 6 : 0), headY - headR - 3, 12); c.fillStyle = hair; c.fill();
      circ(c, headX + (side ? -flip * 6 : 0) - 3, headY - headR - 7, 4.5); c.fillStyle = shade(hair, 1.25); c.fill();
      circ(c, headX + (side ? -flip * 6 : 0) + 8, headY - headR + 4, 4); c.fillStyle = outfit.accent; c.fill();
    }
    // Hair cap with bangs (short/long/bun)
    c.fillStyle = hair;
    c.beginPath();
    c.arc(headX, headY - 5, headR * 1.01, Math.PI * 0.98, Math.PI * 2.02);
    if (side) {
      c.quadraticCurveTo(headX + flip * headR * 0.5, headY - headR * 0.62, headX, headY - headR * 0.5);
      c.quadraticCurveTo(headX - flip * headR * 0.7, headY - headR * 0.4, headX - flip * headR, headY - 5);
    } else {
      c.quadraticCurveTo(headX + headR * 0.55, headY - headR * 0.6, headX + headR * 0.12, headY - headR * 0.42);
      c.quadraticCurveTo(headX - headR * 0.45, headY - headR * 0.66, headX - headR, headY - 5);
    }
    c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,240,220,0.28)'; c.lineWidth = 4.5; c.lineCap = 'round';
    c.beginPath(); c.arc(headX, headY - 7, headR * 0.72, Math.PI * 1.18, Math.PI * 1.58); c.stroke();
    if (st === 1 && !side) { // strands in front of the shoulders
      c.fillStyle = hair;
      rr(c, cx - headR * 1.08, headY - 6, 11, 52, 5.5); c.fill();
      rr(c, cx + headR * 1.08 - 11, headY - 6, 11, 52, 5.5); c.fill();
    }
  }

  /* ---- Accessory ---- */
  const acc = l.accessory;
  if (acc === 1 && !back) { // glasses
    c.strokeStyle = '#2e2a33'; c.lineWidth = 3;
    if (side) {
      circ(c, headX + flip * 13, headY + 2, 9); c.stroke();
      c.beginPath(); c.moveTo(headX + flip * 5, headY); c.lineTo(headX - flip * headR * 0.8, headY - 3); c.stroke();
    } else {
      circ(c, cx - 11, headY + 2, 9.5); c.stroke();
      circ(c, cx + 11, headY + 2, 9.5); c.stroke();
      c.beginPath(); c.moveTo(cx - 1.5, headY); c.lineTo(cx + 1.5, headY); c.stroke();
      c.beginPath(); c.moveTo(cx - 20.5, headY); c.lineTo(cx - headR, headY - 3); c.stroke();
      c.beginPath(); c.moveTo(cx + 20.5, headY); c.lineTo(cx + headR, headY - 3); c.stroke();
    }
    c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 2.4; c.lineCap = 'round';
    const gx = side ? headX + flip * 13 : cx - 11;
    c.beginPath(); c.moveTo(gx - 4, headY + 6); c.lineTo(gx + 3, headY - 4); c.stroke();
  } else if (acc === 1 && back) { // glasses temples from behind
    c.strokeStyle = '#2e2a33'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(headX - headR, headY - 2); c.lineTo(headX - headR * 0.55, headY - 4); c.stroke();
    c.beginPath(); c.moveTo(headX + headR, headY - 2); c.lineTo(headX + headR * 0.55, headY - 4); c.stroke();
  } else if (acc === 2) { // cap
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
  } else if (acc === 3) { // headphones
    c.strokeStyle = '#2e2a33'; c.lineWidth = 6; c.lineCap = 'round';
    c.beginPath(); c.arc(headX, headY - 3, headR * 1.06, Math.PI * 1.02, Math.PI * 1.98); c.stroke();
    const cup = (x) => {
      c.fillStyle = '#3a3644'; rr(c, x - 7, headY - 8, 14, 24, 7); c.fill();
      c.fillStyle = outfit.accent; rr(c, x - 4, headY - 3, 8, 14, 4); c.fill();
    };
    if (side) cup(headX - flip * 4);
    else { cup(headX - headR * 1.02); cup(headX + headR * 1.02); }
  } else if (acc === 4 && !back) { // bow tie
    const bx = side ? cx + flip * 13 : cx;
    const by = torsoY + 6;
    c.fillStyle = '#c0392b';
    c.beginPath(); c.moveTo(bx, by); c.lineTo(bx - 13, by - 7); c.lineTo(bx - 13, by + 7); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(bx, by); c.lineTo(bx + 13, by - 7); c.lineTo(bx + 13, by + 7); c.closePath(); c.fill();
    circ(c, bx, by, 4.6); c.fillStyle = '#96281b'; c.fill();
  }

  c.restore();
  return canvas;
}
