// Nestwork - procedural sprite atlas (Canvas2D). All artwork is painted
// here; renderer.js only batches quads sampling this atlas.
// v2: 2048 atlas painted at 0.68 scale so sprites stay sharp when the
// camera zooms in. The renderer must upload atlas.canvas at its native
// size (2048) to get the extra sharpness; downscaling it to 1024 still
// works, just softer. Region names and fields are backward compatible
// with v1: every v1 region keeps its name, size and aspect.
export const ATLAS_SIZE = 2048;
const SIZE = ATLAS_SIZE;
const PAD = 4;
const PAINT_SCALE = 0.68;

function rr(c, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
function ell(c, x, y, rx, ry, rot = 0) {
  c.beginPath(); c.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
}
function circ(c, x, y, r) { c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); }
function line(c, x1, y1, x2, y2) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke(); }
// deterministic pseudo-random for speckles/grain
function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function shade(hex, f) { // f<1 darker, >1 lighter
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) * f), g = Math.min(255, ((n >> 8) & 255) * f), b = Math.min(255, (n & 255) * f);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
function grad(c, x, y, w, h, top, bot) {
  const g = c.createLinearGradient(x, y, x, y + h);
  g.addColorStop(0, top); g.addColorStop(1, bot);
  return g;
}

/* ---------------- floors (256px tiles, seamless) ---------------- */
// Staggered planks (joint offset w/3 on alternate rows, so joints no
// longer line up in columns). Each row is drawn at -w/0/+w with the
// rng reset per copy, so a plank crossing the edge continues with the
// same tone, grain and knot on the next tile. Bevelled plank edges,
// two grain lines and a rare knot per plank; still calm.
function woodFloor(c, w, h, base, dark, seed, plankH = 64) {
  c.fillStyle = shade(base, 0.9); c.fillRect(0, 0, w, h); // gap shadow
  const rows = Math.round(h / plankH), len = w / 2;
  for (let j = 0; j < rows; j++) {
    const y = j * plankH, off = (j % 2) * w / 3;
    for (const dx of [-w, 0, w]) {
      const R = rng(seed + j * 17);
      for (let k = 0; k < 2; k++) {
        const px = dx + off + k * len, tone = 0.96 + R() * 0.07;
        c.fillStyle = grad(c, px, y, len, plankH,
          shade(base, tone * 1.045), shade(base, tone * 0.955));
        c.fillRect(px + 1, y + 1, len - 2, plankH - 2);
        // long grain line + one shorter streak
        c.strokeStyle = 'rgba(120,72,32,0.09)'; c.lineWidth = 2; c.lineCap = 'round';
        const gy = y + plankH * (0.3 + R() * 0.4);
        c.beginPath(); c.moveTo(px + 8, gy);
        c.bezierCurveTo(px + len / 3, gy + (R() - .5) * 6,
          px + len * 2 / 3, gy + (R() - .5) * 6, px + len - 8, gy);
        c.stroke();
        c.strokeStyle = 'rgba(120,72,32,0.055)';
        const sy = y + plankH * (0.18 + R() * 0.64), sx = px + len * (0.15 + R() * 0.4);
        line(c, sx, sy, sx + len * 0.3, sy + (R() - .5) * 4);
        if (R() < 0.16) { // rare knot with a growth ring
          const kx = px + len * (0.2 + R() * 0.6), ky = y + plankH * (0.35 + R() * 0.3);
          c.strokeStyle = 'rgba(110,66,30,0.20)'; c.lineWidth = 2;
          ell(c, kx, ky, 8, 4.5); c.stroke();
          c.fillStyle = 'rgba(110,66,30,0.28)'; ell(c, kx, ky, 3, 1.8); c.fill();
        }
        // bevel: lit top edge, shaded bottom edge, lit end joint
        c.fillStyle = 'rgba(255,238,205,0.16)'; c.fillRect(px + 1, y + 1, len - 2, 2);
        c.fillStyle = 'rgba(90,52,24,0.15)'; c.fillRect(px + 1, y + plankH - 3, len - 2, 2);
        c.fillStyle = 'rgba(255,238,205,0.10)'; c.fillRect(px + 2, y + 2, 1.5, plankH - 4);
      }
    }
    c.fillStyle = dark; c.fillRect(0, y, w, 2);
  }
}
// Plain pile carpet: soft wrapped tonal patches plus fine wrapped
// fibre flecks. The old per-tile seam rectangle is gone, so repeated
// tiles no longer draw a grid over the room; rugs provide contrast.
function carpet(c, w, h, base, seed, seam = 'rgba(0,0,0,0.12)') {
  const R = rng(seed);
  c.fillStyle = base; c.fillRect(0, 0, w, h);
  c.globalAlpha = 0.32;
  for (let i = 0; i < 7; i++) {
    const x = R() * w, y = R() * h, rx = 34 + R() * 44, ry = 22 + R() * 30, rot = R() * 3;
    c.fillStyle = shade(base, 0.965 + R() * 0.07);
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
      ell(c, x + dx, y + dy, rx, ry, rot); c.fill();
    }
  }
  c.globalAlpha = 1;
  floorAO(c, w, h, seed + 1, 270, 'rgba(255,255,255,0.05)', 'rgba(0,0,0,0.06)', 2.6);
}
// Terracotta / cream checker with real grout: cells are inset by half
// the grout width, so edge grout and inner grout match on repeat.
// Glazed terracotta (soft sheen, mineral flecks, double diamond) and
// a quiet diamond on the cream tiles; bevelled tile edges.
function cafeTile(c, w, h) {
  const s = w / 2;
  c.fillStyle = '#b99b78'; c.fillRect(0, 0, w, h); // grout
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const x = i * s, y = j * s, terra = (i + j) % 2 === 1;
    const base = terra ? '#c96a45' : '#f7ecd2';
    const tone = 0.99 + ((i * 2 + j) % 3) * 0.012;
    c.fillStyle = grad(c, x, y, s, s, shade(base, tone * 1.05), shade(base, tone * 0.95));
    c.fillRect(x + 2.5, y + 2.5, s - 5, s - 5);
    c.save(); c.beginPath(); c.rect(x + 2.5, y + 2.5, s - 5, s - 5); c.clip();
    if (terra) { // glaze sheen
      c.fillStyle = 'rgba(255,246,230,0.13)';
      ell(c, x + s * 0.32, y + s * 0.2, s * 0.42, s * 0.2, -0.35); c.fill();
    }
    floorAO(c, w, h, 730 + i * 7 + j * 13, 30,
      terra ? 'rgba(255,235,215,0.10)' : 'rgba(190,155,110,0.10)',
      terra ? 'rgba(120,55,30,0.10)' : 'rgba(255,255,255,0.14)', 2.2);
    c.restore();
    // bevel: lit top/left, shaded bottom/right, just inside the grout
    c.fillStyle = 'rgba(255,250,238,0.35)';
    c.fillRect(x + 2.5, y + 2.5, s - 5, 2); c.fillRect(x + 2.5, y + 2.5, 2, s - 5);
    c.fillStyle = 'rgba(110,70,40,0.20)';
    c.fillRect(x + 2.5, y + s - 4.5, s - 5, 2); c.fillRect(x + s - 4.5, y + 2.5, 2, s - 5);
    // inset frame
    c.strokeStyle = terra ? 'rgba(247,236,210,0.38)' : 'rgba(169,138,104,0.42)';
    c.lineWidth = 3; c.strokeRect(x + 11, y + 11, s - 22, s - 22);
    // centre diamond motif, double-ruled on terracotta
    c.save(); c.translate(x + s / 2, y + s / 2); c.rotate(Math.PI / 4);
    if (terra) {
      c.strokeStyle = 'rgba(247,236,210,0.9)'; c.lineWidth = 4;
      c.strokeRect(-18, -18, 36, 36);
      c.strokeStyle = 'rgba(247,236,210,0.55)'; c.lineWidth = 2.5;
      c.strokeRect(-11, -11, 22, 22);
      c.fillStyle = 'rgba(247,236,210,0.92)'; c.fillRect(-4.5, -4.5, 9, 9);
    } else {
      c.strokeStyle = 'rgba(169,138,104,0.5)'; c.lineWidth = 3;
      c.strokeRect(-11, -11, 22, 22);
      c.fillStyle = 'rgba(201,106,69,0.55)'; c.fillRect(-3.5, -3.5, 7, 7);
    }
    c.restore();
    if (terra) { // four pin dots around the diamond
      c.fillStyle = 'rgba(247,236,210,0.7)';
      for (const [dx, dy] of [[0, -32], [0, 32], [-32, 0], [32, 0]]) {
        circ(c, x + s / 2 + dx, y + s / 2 + dy, 3); c.fill();
      }
    }
  }
}
// Large stone slabs with half-width edge grout (uniform on repeat),
// bevelled edges, one faint mineral vein and sparse flecks per slab.
function stoneFloor(c, w, h) {
  const R = rng(99);
  c.fillStyle = '#b3a184'; c.fillRect(0, 0, w, h); // grout
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const x = i * w / 2, y = j * h / 2, sw = w / 2, sh = h / 2;
    const tone = 0.98 + R() * 0.04;
    c.fillStyle = grad(c, x, y, sw, sh,
      shade('#cdbfa6', tone * 1.03), shade('#cdbfa6', tone * 0.97));
    c.fillRect(x + 2.5, y + 2.5, sw - 5, sh - 5);
    c.save(); c.beginPath(); c.rect(x + 2.5, y + 2.5, sw - 5, sh - 5); c.clip();
    c.strokeStyle = 'rgba(150,132,102,0.20)'; c.lineWidth = 2.2; c.lineCap = 'round';
    const vy = y + sh * (0.3 + R() * 0.4);
    c.beginPath(); c.moveTo(x + 6, vy);
    c.bezierCurveTo(x + sw * 0.35, vy + (R() - .5) * 16,
      x + sw * 0.65, vy + (R() - .5) * 16, x + sw - 6, vy + (R() - .5) * 10);
    c.stroke();
    floorAO(c, w, h, 910 + i * 7 + j * 13, 42,
      'rgba(255,250,235,0.12)', 'rgba(120,100,70,0.10)', 2.4);
    c.restore();
    c.fillStyle = 'rgba(255,250,238,0.32)';
    c.fillRect(x + 2.5, y + 2.5, sw - 5, 2); c.fillRect(x + 2.5, y + 2.5, 2, sh - 5);
    c.fillStyle = 'rgba(110,90,60,0.20)';
    c.fillRect(x + 2.5, y + sh - 4.5, sw - 5, 2); c.fillRect(x + sw - 4.5, y + 2.5, 2, sh - 5);
  }
}

/* ---------------- furniture ---------------- */
function monitor(c, x, y, w, hue) {
  const sh = w * .66; // screen housing height, footprint unchanged
  seatShadow(c, x + w / 2, y + w * .855, w * .30, w * .05, .22);
  // stand: tapered neck with a chrome collar and a weighted oval foot
  c.fillStyle = '#2c3038';
  c.beginPath(); c.moveTo(x + w * .445, y + sh - 4); c.lineTo(x + w * .555, y + sh - 4);
  c.lineTo(x + w * .575, y + w * .80); c.lineTo(x + w * .425, y + w * .80); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.16)'; rr(c, x + w * .462, y + sh, w * .028, w * .13, 3); c.fill();
  c.fillStyle = '#22262f'; ell(c, x + w / 2, y + w * .845, w * .265, w * .052); c.fill();
  c.fillStyle = grad(c, x, y + w * .78, w, w * .1, '#4a515f', '#31363f');
  ell(c, x + w / 2, y + w * .83, w * .26, w * .052); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.20)'; ell(c, x + w * .42, y + w * .815, w * .10, w * .016); c.fill();
  // housing: dark bezel with a lit top edge and a deeper chin
  c.fillStyle = '#191d24'; rr(c, x, y + 3, w, sh, 10); c.fill();
  c.fillStyle = grad(c, x, y, w, sh, '#343b47', '#20242d'); rr(c, x, y, w, sh, 10); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(x + 10, y + 2.5); c.lineTo(x + w - 10, y + 2.5); c.stroke();
  // display glass
  const sx = x + 7, sy = y + 7, sw = w - 14, shh = sh - 16;
  c.fillStyle = grad(c, sx, sy, sw, shh, '#3d84ad', '#22445c'); rr(c, sx, sy, sw, shh, 6); c.fill();
  c.save(); rr(c, sx, sy, sw, shh, 6); c.clip();
  // editor UI: title bar with window dots, file tab, sidebar, status bar
  c.fillStyle = hue; c.fillRect(sx, sy, sw, 17);
  c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(sx, sy + 17, sw, 2);
  for (let i = 0; i < 3; i++) { circ(c, sx + 11 + i * 13, sy + 8.5, 4); c.fillStyle = ['#ff8a7a', '#ffd166', '#8fe3b0'][i]; c.fill(); }
  c.fillStyle = 'rgba(255,255,255,0.92)'; rr(c, sx + 52, sy + 4.5, sw * .30, 8, 4); c.fill();
  c.fillStyle = 'rgba(16,34,48,0.55)'; c.fillRect(sx, sy + 19, sw * .20, shh - 19);
  const R = rng(7);
  for (let i = 0; i < 5; i++) {
    c.fillStyle = i === 1 ? 'rgba(255,209,102,0.95)' : 'rgba(210,235,245,0.55)';
    rr(c, sx + 8, sy + 27 + i * (shh - 44) / 5, sw * (.085 + R() * .06), 6, 3); c.fill();
  }
  // code lines with indent steps and syntax colours
  for (let i = 0; i < 6; i++) {
    const ly = sy + 28 + i * (shh - 46) / 6, indent = [0, 1, 2, 1, 2, 0][i] * sw * .055;
    c.fillStyle = i % 3 ? 'rgba(235,250,255,0.95)' : 'rgba(255,205,110,1)';
    rr(c, sx + sw * .26 + indent, ly, sw * (.20 + R() * .26), 7, 3.5); c.fill();
    c.fillStyle = 'rgba(140,225,205,0.85)';
    rr(c, sx + sw * .26 + indent + sw * (.23 + R() * .2), ly, sw * .10, 7, 3.5); c.fill();
  }
  c.fillStyle = 'rgba(12,26,38,0.65)'; c.fillRect(sx, sy + shh - 13, sw, 13);
  c.fillStyle = '#7ee0c8'; rr(c, sx + 8, sy + shh - 9, sw * .16, 5, 2.5); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.6)'; rr(c, sx + sw * .78, sy + shh - 9, sw * .14, 5, 2.5); c.fill();
  // diagonal glass glare, kept off the code block
  c.fillStyle = 'rgba(255,255,255,0.10)';
  c.beginPath(); c.moveTo(x + w * .62, y); c.lineTo(x + w, y); c.lineTo(x + w * .66, y + sh); c.lineTo(x + w * .34, y + sh); c.closePath(); c.fill();
  c.restore();
  c.strokeStyle = 'rgba(0,0,0,0.45)'; c.lineWidth = 2; rr(c, sx, sy, sw, shh, 6); c.stroke();
  // chin details: centred logo dot + power LED
  circ(c, x + w / 2, y + sh - 5, 2.6); c.fillStyle = 'rgba(255,255,255,0.45)'; c.fill();
  circ(c, x + w - 14, y + sh - 5, 2.2); c.fillStyle = '#7ee0c8'; c.fill();
}
function deskSprite(c, w, h, variant) {
  const topY = h * 0.34, topH = h * 0.40;
  seatShadow(c, w * .5, h * .975, w * .46, h * .045, .20);
  // tapered wooden legs with grain and foot shadow
  const leg = (lx) => {
    c.fillStyle = grad(c, lx, topY + topH, 16, h, '#7c522e', '#5a3d24');
    c.beginPath(); c.moveTo(lx, topY + topH - 8); c.lineTo(lx + 16, topY + topH - 8);
    c.lineTo(lx + 13.5, h - 2); c.lineTo(lx + 2.5, h - 2); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(60,36,18,0.45)'; c.lineWidth = 2;
    line(c, lx + 5, topY + topH + 4, lx + 6, h - 8); line(c, lx + 11, topY + topH + 4, lx + 10.5, h - 8);
    c.fillStyle = 'rgba(255,230,190,0.35)'; c.fillRect(lx + 1.5, topY + topH - 6, 2.5, h - topY - topH - 4);
  };
  leg(w * .06); leg(w * .94 - 16);
  // drawer pedestal: two drawer fronts, recessed gaps, bar handles
  c.fillStyle = '#6e4a2c'; rr(c, w * .76, topY + topH - 4, w * .18, h * .30, 8); c.fill();
  for (let i = 0; i < 2; i++) {
    const dy = topY + topH + h * (.015 + i * .145);
    c.fillStyle = grad(c, 0, dy, w, h * .13, '#96693f', '#7c522e');
    rr(c, w * .775, dy, w * .15, h * .125, 6); c.fill();
    c.strokeStyle = 'rgba(70,44,22,0.5)'; c.lineWidth = 2; rr(c, w * .775, dy, w * .15, h * .125, 6); c.stroke();
    c.fillStyle = '#3a2c1c'; rr(c, w * .825, dy + h * .052, w * .05, 6, 3); c.fill();
    c.fillStyle = 'rgba(255,230,190,0.5)'; rr(c, w * .825, dy + h * .052, w * .05, 2.2, 1); c.fill();
  }
  // desktop: thick front edge (apron face) under a grained top
  c.fillStyle = '#6e4a2c'; rr(c, 4, topY + 13, w - 8, topH, 16); c.fill();
  c.strokeStyle = 'rgba(50,30,14,0.35)'; c.lineWidth = 2.5;
  for (let i = 0; i < 3; i++) line(c, 20, topY + topH + 4 + i * 5, w - 20, topY + topH + 4 + i * 5);
  c.fillStyle = grad(c, 0, topY, w, topH, '#eec493', '#d69c5c');
  rr(c, 4, topY, w - 8, topH, 16); c.fill();
  c.save(); rr(c, 4, topY, w - 8, topH, 16); c.clip();
  const R = rng(41 + variant);
  for (let i = 0; i < 9; i++) { // long wavy grain, denser near the back edge
    const gy = topY + 8 + i * (topH - 16) / 8, amp = 2 + R() * 3;
    c.strokeStyle = i % 3 ? 'rgba(150,98,50,0.28)' : 'rgba(120,74,36,0.38)'; c.lineWidth = i % 3 ? 2 : 3;
    c.beginPath(); c.moveTo(8, gy);
    for (let px = 8; px <= w - 8; px += w / 6) c.quadraticCurveTo(px + w / 12, gy + (R() - .5) * amp * 2, px + w / 6, gy + (R() - .5) * amp);
    c.stroke();
  }
  for (const [kx, ky] of [[.18, .30], [.86, .72]]) { // two quiet knots
    ell(c, w * kx, topY + topH * ky, 9, 5); c.strokeStyle = 'rgba(120,74,36,0.45)'; c.lineWidth = 2.5; c.stroke();
    ell(c, w * kx, topY + topH * ky, 4, 2.4); c.fillStyle = 'rgba(110,66,30,0.55)'; c.fill();
  }
  c.fillStyle = 'rgba(255,246,222,0.20)'; c.fillRect(4, topY, w - 8, 7);
  c.restore();
  c.strokeStyle = 'rgba(255,240,210,0.55)'; c.lineWidth = 3;
  rr(c, 7, topY + 3, w - 14, topH - 6, 14); c.stroke();
  monitor(c, w * (variant ? .38 : .27), h * 0.0, w * .40, variant ? '#e07856' : '#2f8f83');
  // stitched desk mat
  seatShadow(c, w * .56, topY + topH * .93, w * .27, topH * .06, .16);
  c.fillStyle = grad(c, 0, topY + topH * .5, w, topH * .42, 'rgba(58,110,104,0.92)', 'rgba(40,84,80,0.92)');
  rr(c, w * .30, topY + topH * .50, w * .52, topH * .42, 14); c.fill();
  c.strokeStyle = 'rgba(255,240,210,0.5)'; c.lineWidth = 2.5; c.setLineDash([7, 5]);
  rr(c, w * .315, topY + topH * .53, w * .49, topH * .36, 11); c.stroke(); c.setLineDash([]);
  // sticky notes on the bezel corner, with shadow and curled foot
  const monX = w * (variant ? .38 : .27);
  for (let i = 0; i < 2; i++) {
    c.save(); c.translate(monX + w * .40 - 14, h * .06 + i * 40); c.rotate(i ? 0.16 : -0.10);
    c.fillStyle = 'rgba(40,26,14,0.25)'; rr(c, -15, -13, 34, 34, 4); c.fill();
    c.fillStyle = grad(c, 0, -17, 34, 34, i ? '#ffb3c2' : '#ffda85', i ? '#ff9db0' : '#ffd166');
    rr(c, -17, -17, 34, 34, 4); c.fill();
    c.fillStyle = 'rgba(90,70,40,0.55)';
    c.fillRect(-11, -8, 22, 4.5); c.fillRect(-11, 1, 16, 4.5);
    c.fillStyle = 'rgba(255,255,255,0.45)';
    c.beginPath(); c.moveTo(6, 17); c.lineTo(17, 17); c.lineTo(17, 6); c.closePath(); c.fill();
    c.restore();
  }
  // headphones: padded band, yokes, cushioned cups with inner shadow
  seatShadow(c, w * .872, topY + topH * .95, 42, 9, .18);
  c.strokeStyle = '#2c3038'; c.lineWidth = 10; c.lineCap = 'round';
  c.beginPath(); c.arc(w * .872, topY + topH * .62, 28, Math.PI * 0.95, Math.PI * 2.05); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 3;
  c.beginPath(); c.arc(w * .872, topY + topH * .62, 31, Math.PI * 1.15, Math.PI * 1.6); c.stroke();
  for (const sgn of [-1, 1]) {
    const hx = w * .872 + sgn * 28 - 10;
    c.fillStyle = shade(variant ? '#2f8f83' : '#e07856', .82); rr(c, hx, topY + topH * .60 + 3, 20, 34, 9); c.fill();
    c.fillStyle = variant ? '#2f8f83' : '#e07856'; rr(c, hx, topY + topH * .60, 20, 34, 9); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.22)'; ell(c, hx + 10, topY + topH * .60 + 17, 6, 11); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.35)'; ell(c, hx + 6, topY + topH * .60 + 9, 3.5, 6); c.fill();
  }
  // pencil cup with three pencils at rest angles
  c.strokeStyle = '#f4b942'; c.lineWidth = 6; c.lineCap = 'round';
  line(c, w * .055 + 9, topY + topH * .54, w * .055 + 2, topY + topH * .52 - 27);
  c.strokeStyle = '#e0483e'; line(c, w * .055 + 18, topY + topH * .54, w * .055 + 25, topY + topH * .52 - 31);
  c.strokeStyle = '#2f6fd0'; line(c, w * .055 + 14, topY + topH * .54, w * .055 + 14, topY + topH * .52 - 24);
  c.fillStyle = grad(c, w * .055, topY, 30, topH, '#6f93c9', '#4a6da3');
  rr(c, w * .055, topY + topH * .52, 30, 36, 6); c.fill();
  ell(c, w * .055 + 15, topY + topH * .52 + 2, 15, 5); c.fillStyle = '#33507c'; c.fill();
  c.fillStyle = 'rgba(255,255,255,0.35)'; rr(c, w * .055 + 4, topY + topH * .56, 5, 26, 2.5); c.fill();
  // keyboard: deck, four key rows, wide spacebar; mouse with wheel
  const kx = w * .34, ky = topY + topH * .62, kw = w * .32, kh = topH * .24;
  c.fillStyle = 'rgba(40,26,14,0.25)'; rr(c, kx + 2, ky + 4, kw, kh, 7); c.fill();
  c.fillStyle = grad(c, 0, ky, w, kh, '#f4efe4', '#ddd5c4'); rr(c, kx, ky, kw, kh, 7); c.fill();
  for (let r2 = 0; r2 < 3; r2++) for (let i = 0; i < 10; i++) {
    const px = kx + 6 + i * (kw - 12) / 10, py = ky + 3.5 + r2 * (kh - 7) / 4;
    c.fillStyle = 'rgba(90,90,100,0.28)'; rr(c, px, py + 1.2, (kw - 12) / 10 - 3, (kh - 7) / 4 - 2, 2); c.fill();
    c.fillStyle = (r2 === 0 && i === 9) ? '#e07856' : '#fdfaf2';
    rr(c, px, py, (kw - 12) / 10 - 3, (kh - 7) / 4 - 2, 2); c.fill();
  }
  c.fillStyle = '#fdfaf2'; rr(c, kx + kw * .28, ky + 3.5 + 3 * (kh - 7) / 4, kw * .44, (kh - 7) / 4 - 2, 3); c.fill();
  c.fillStyle = 'rgba(40,26,14,0.25)'; ell(c, w * .72 + 2, topY + topH * .74 + 4, 13, 17); c.fill();
  c.fillStyle = grad(c, w * .72 - 13, topY, 26, topH, '#5d646f', '#3a3f4a');
  ell(c, w * .72, topY + topH * .74, 13, 17); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 2.5;
  line(c, w * .72, topY + topH * .74 - 15, w * .72, topY + topH * .74 - 4);
  c.fillStyle = '#e07856'; rr(c, w * .72 - 2.5, topY + topH * .74 - 13, 5, 8, 2.5); c.fill();
  // papers with a soft shadow, ruled lines and a red margin
  c.save(); c.translate(w * .16, topY + topH * .55); c.rotate(-0.16);
  c.fillStyle = 'rgba(40,26,14,0.22)'; rr(c, -w * .09 + 3, -topH * .20 + 4, w * .18, topH * .42, 4); c.fill();
  c.fillStyle = '#fdfaf2'; rr(c, -w * .09, -topH * .20, w * .18, topH * .42, 4); c.fill();
  c.strokeStyle = 'rgba(224,120,86,0.6)'; c.lineWidth = 2.5; line(c, -w * .062, -topH * .18, -w * .062, topH * .20);
  c.fillStyle = 'rgba(100,110,130,0.55)';
  for (let i = 0; i < 4; i++) c.fillRect(-w * .045, -topH * .12 + i * 11, w * (.11 - (i % 2) * .025), 5);
  c.restore();
  // mug: handle behind, coffee surface with a crema swirl
  c.strokeStyle = variant ? '#2f8f83' : '#e07856'; c.lineWidth = 6;
  c.beginPath(); c.arc(w * .855 + 31, topY + topH * .30 + 15, 10, -1.2, 1.2); c.stroke();
  c.fillStyle = grad(c, w * .855, topY, 26, topH, shade(variant ? '#2f8f83' : '#e07856', 1.12), variant ? '#2f8f83' : '#e07856');
  rr(c, w * .855, topY + topH * .30, 26, 30, 6); c.fill();
  ell(c, w * .855 + 13, topY + topH * .30 + 2, 13, 5); c.fillStyle = '#5a3a22'; c.fill();
  ell(c, w * .855 + 10, topY + topH * .30 + 1.5, 6, 2.4); c.fillStyle = 'rgba(232,181,126,0.8)'; c.fill();
  c.fillStyle = 'rgba(255,255,255,0.4)'; rr(c, w * .855 + 4, topY + topH * .30 + 8, 4.5, 17, 2); c.fill();
  if (variant) { // desk lamp: jointed arm, shaded cone, warm pool of light
    ell(c, w * .16, topY + topH * .34, w * .11, topH * .16); c.fillStyle = 'rgba(255,214,130,0.28)'; c.fill();
    c.strokeStyle = '#3a3f4a'; c.lineWidth = 8; c.lineCap = 'round';
    line(c, w * .10, topY + topH * .30, w * .13, topY - h * .02);
    line(c, w * .13, topY - h * .02, w * .165, topY - h * .10);
    circ(c, w * .13, topY - h * .02, 7); c.fillStyle = '#565d6a'; c.fill();
    ell(c, w * .10, topY + topH * .315, 17, 6); c.fillStyle = '#2c3038'; c.fill();
    c.fillStyle = grad(c, 0, topY - h * .16, w, h * .07, '#ffd166', '#f4b942');
    c.beginPath(); c.moveTo(w * .16 - 22, topY - h * .10); c.lineTo(w * .16 + 26, topY - h * .10);
    c.lineTo(w * .16 + 12, topY - h * .10 - 34); c.lineTo(w * .16 - 8, topY - h * .10 - 34); c.closePath(); c.fill();
    ell(c, w * .16 + 2, topY - h * .10, 23, 5.5); c.fillStyle = '#fff3cf'; c.fill();
  } else { // small succulent: terracotta pot, layered rosette leaves
    c.fillStyle = grad(c, w * .075, topY, 34, topH, '#d97e57', '#b85738');
    c.beginPath(); c.moveTo(w * .075, topY + topH * .18); c.lineTo(w * .075 + 34, topY + topH * .18);
    c.lineTo(w * .075 + 29, topY + topH * .18 + 28); c.lineTo(w * .075 + 5, topY + topH * .18 + 28); c.closePath(); c.fill();
    c.fillStyle = '#c96a45'; rr(c, w * .075 - 2, topY + topH * .18 - 6, 38, 9, 4); c.fill();
    ell(c, w * .075 + 17, topY + topH * .18 - 5, 16, 4); c.fillStyle = '#4a3220'; c.fill();
    for (let i = -2; i <= 2; i++) {
      ell(c, w * .075 + 17 + i * 9, topY + topH * .18 - 12 - (2 - Math.abs(i)) * 6, 8, 16, i * .4);
      c.fillStyle = ['#2f8a58', '#3e9e6a', '#57b57e', '#3e9e6a', '#2f8a58'][i + 2]; c.fill();
      ell(c, w * .075 + 17 + i * 9 - 2, topY + topH * .18 - 16 - (2 - Math.abs(i)) * 6, 3, 8, i * .4);
      c.fillStyle = 'rgba(255,255,255,0.30)'; c.fill();
    }
  }
}
function chairSprite(c, w, h, color) {
  const cx = w / 2;
  seatShadow(c, cx, h * .975, w * .42, h * .035, .20);
  // five-star base: tapered spokes ending in twin-wheel casters
  for (let i = -2; i <= 2; i++) {
    const ex = cx + i * w * .17, ey = h * .95 - Math.abs(i) * 4;
    c.strokeStyle = '#3a3f4a'; c.lineWidth = 10 - Math.abs(i); c.lineCap = 'round';
    line(c, cx, h * .84, ex, ey);
    c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 3;
    line(c, cx, h * .835, ex, ey - 3);
    c.fillStyle = '#22262f';
    ell(c, ex - 5, ey + 7, 6.5, 8); c.fill(); ell(c, ex + 5, ey + 7, 6.5, 8); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.35)';
    ell(c, ex - 7, ey + 4, 2.2, 3); c.fill(); ell(c, ex + 3, ey + 4, 2.2, 3); c.fill();
  }
  // gas lift: chrome piston inside a dark shroud
  c.fillStyle = '#3a3f4a'; rr(c, cx - 9, h * .72, 18, h * .13, 6); c.fill();
  c.fillStyle = grad(c, cx - 7, h * .66, 14, h * .1, '#c8cfd8', '#8b95a3');
  rr(c, cx - 7, h * .66, 14, h * .09, 5); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.55)'; rr(c, cx - 5, h * .665, 3.5, h * .08, 2); c.fill();
  // seat cushion with a waterfall front edge and stitched piping
  c.fillStyle = shade(color, 0.78); ell(c, cx, h * .705, w * .34, h * .085); c.fill();
  c.fillStyle = grad(c, 0, h * .58, w, h * .16, shade(color, 1.16), color);
  ell(c, cx, h * .67, w * .34, h * .085); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.32)'; c.lineWidth = 3.5;
  ell(c, cx, h * .67, w * .285, h * .064); c.stroke();
  c.fillStyle = 'rgba(255,255,255,0.20)'; ell(c, cx - w * .10, h * .645, w * .16, h * .028); c.fill();
  // armrests: L posts with padded tops
  for (const sgn of [-1, 1]) {
    c.strokeStyle = '#3a3f4a'; c.lineWidth = 10; c.lineCap = 'round';
    line(c, cx + sgn * w * .36, h * .66, cx + sgn * w * .36, h * .50);
    c.fillStyle = '#2c3038'; rr(c, cx + sgn * w * .36 - w * .085, h * .472, w * .17, 15, 7); c.fill();
    c.fillStyle = grad(c, 0, h * .46, w, 16, '#4a515f', '#343b47');
    rr(c, cx + sgn * w * .36 - w * .085, h * .465, w * .17, 15, 7); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.28)';
    rr(c, cx + sgn * w * .36 - w * .07, h * .468, w * .14, 4, 2); c.fill();
  }
  // backrest from behind: framed mesh panel over a solid shell rim
  c.fillStyle = shade(color, 0.72); rr(c, cx - w * .33, h * .06, w * .66, h * .56, w * .20); c.fill();
  c.fillStyle = grad(c, 0, h * .04, w, h * .6, shade(color, 1.14), color);
  rr(c, cx - w * .31, h * .035, w * .62, h * .56, w * .19); c.fill();
  c.save(); rr(c, cx - w * .255, h * .085, w * .51, h * .46, w * .155); c.clip();
  c.fillStyle = shade(color, 0.94); c.fillRect(cx - w * .26, h * .08, w * .52, h * .47);
  c.strokeStyle = 'rgba(0,0,0,0.13)'; c.lineWidth = 2;
  for (let i = -8; i <= 8; i++) {
    line(c, cx + i * w * .045 - h * .2, h * .08, cx + i * w * .045 + h * .2, h * .55);
    line(c, cx + i * w * .045 + h * .2, h * .08, cx + i * w * .045 - h * .2, h * .55);
  }
  c.fillStyle = 'rgba(255,255,255,0.13)'; ell(c, cx - w * .11, h * .20, w * .17, h * .13, -.5); c.fill();
  c.restore();
  c.strokeStyle = shade(color, 0.80); c.lineWidth = 5;
  rr(c, cx - w * .255, h * .085, w * .51, h * .46, w * .155); c.stroke();
  // lumbar pad + stitched seams + small brand patch
  c.fillStyle = 'rgba(0,0,0,0.15)'; rr(c, cx - w * .20, h * .425, w * .40, h * .085, 12); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.20)'; rr(c, cx - w * .20, h * .425, w * .40, 5, 2.5); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.42)'; c.lineWidth = 3.5; c.setLineDash([8, 7]);
  line(c, cx - w * .17, h * .12, cx - w * .17, h * .40);
  line(c, cx + w * .17, h * .12, cx + w * .17, h * .40);
  c.setLineDash([]);
  c.fillStyle = 'rgba(255,255,255,0.38)'; rr(c, cx - w * .09, h * .20, w * .18, h * .045, 8); c.fill();
  c.fillStyle = shade(color, 0.85); rr(c, cx - w * .055, h * .214, w * .11, h * .017, 4); c.fill();
  // headrest on two posts
  c.strokeStyle = '#3a3f4a'; c.lineWidth = 6; c.lineCap = 'round';
  line(c, cx - w * .09, h * .07, cx - w * .09, h * .03);
  line(c, cx + w * .09, h * .07, cx + w * .09, h * .03);
  c.fillStyle = shade(color, 0.82); rr(c, cx - w * .17, h * .008, w * .34, h * .072, 14); c.fill();
  c.fillStyle = grad(c, 0, 0, w, h * .08, shade(color, 1.14), shade(color, 0.94));
  rr(c, cx - w * .17, h * .002, w * .34, h * .072, 14); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 3;
  rr(c, cx - w * .135, h * .016, w * .27, h * .045, 10); c.stroke();
}
function chairFrontSprite(c, w, h, color) {
  const cx = w / 2;
  seatShadow(c, cx, h * .985, w * .42, h * .032, .20);
  for (let i = -2; i <= 2; i++) {
    const ex = cx + i * w * .17, ey = h * .96 - Math.abs(i) * 4;
    c.strokeStyle = '#3a3f4a'; c.lineWidth = 10 - Math.abs(i); c.lineCap = 'round';
    line(c, cx, h * .86, ex, ey);
    c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 3;
    line(c, cx, h * .855, ex, ey - 3);
    c.fillStyle = '#22262f';
    ell(c, ex - 5, ey + 6, 6.5, 7.5); c.fill(); ell(c, ex + 5, ey + 6, 6.5, 7.5); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.35)';
    ell(c, ex - 7, ey + 3.5, 2.2, 3); c.fill(); ell(c, ex + 3, ey + 3.5, 2.2, 3); c.fill();
  }
  c.fillStyle = '#3a3f4a'; rr(c, cx - 9, h * .74, 18, h * .13, 6); c.fill();
  c.fillStyle = grad(c, cx - 7, h * .68, 14, h * .1, '#c8cfd8', '#8b95a3');
  rr(c, cx - 7, h * .68, 14, h * .09, 5); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.55)'; rr(c, cx - 5, h * .685, 3.5, h * .08, 2); c.fill();
  // backrest: mesh panel in a coloured frame, lumbar curve shaded low
  c.fillStyle = shade(color, 0.74); rr(c, cx - w * .32, h * .05, w * .64, h * .52, w * .19); c.fill();
  c.fillStyle = grad(c, 0, h * .03, w, h * .55, shade(color, 1.12), shade(color, 0.94));
  rr(c, cx - w * .30, h * .03, w * .60, h * .52, w * .18); c.fill();
  c.save(); rr(c, cx - w * .245, h * .08, w * .49, h * .43, w * .145); c.clip();
  c.fillStyle = shade(color, 1.02); c.fillRect(cx - w * .25, h * .075, w * .50, h * .44);
  c.strokeStyle = 'rgba(0,0,0,0.12)'; c.lineWidth = 2;
  for (let i = -8; i <= 8; i++) {
    line(c, cx + i * w * .045 - h * .19, h * .075, cx + i * w * .045 + h * .19, h * .515);
    line(c, cx + i * w * .045 + h * .19, h * .075, cx + i * w * .045 - h * .19, h * .515);
  }
  c.fillStyle = 'rgba(0,0,0,0.13)'; ell(c, cx, h * .475, w * .24, h * .07); c.fill(); // lumbar AO
  c.fillStyle = 'rgba(255,255,255,0.14)'; ell(c, cx - w * .10, h * .19, w * .16, h * .12, -.5); c.fill();
  c.restore();
  c.strokeStyle = shade(color, 0.82); c.lineWidth = 5;
  rr(c, cx - w * .245, h * .08, w * .49, h * .43, w * .145); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.40)'; c.lineWidth = 3.5; c.setLineDash([8, 7]);
  line(c, cx - w * .16, h * .11, cx - w * .16, h * .44);
  line(c, cx + w * .16, h * .11, cx + w * .16, h * .44);
  c.setLineDash([]);
  // headrest on posts
  c.strokeStyle = '#3a3f4a'; c.lineWidth = 6; c.lineCap = 'round';
  line(c, cx - w * .085, h * .06, cx - w * .085, h * .028);
  line(c, cx + w * .085, h * .06, cx + w * .085, h * .028);
  c.fillStyle = shade(color, 0.84); rr(c, cx - w * .16, h * .008, w * .32, h * .068, 13); c.fill();
  c.fillStyle = grad(c, 0, 0, w, h * .075, shade(color, 1.14), shade(color, 0.96));
  rr(c, cx - w * .16, h * .002, w * .32, h * .068, 13); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 3;
  rr(c, cx - w * .125, h * .015, w * .25, h * .042, 9); c.stroke();
  // armrests
  for (const sgn of [-1, 1]) {
    c.strokeStyle = '#3a3f4a'; c.lineWidth = 10; c.lineCap = 'round';
    line(c, cx + sgn * w * .37, h * .68, cx + sgn * w * .37, h * .52);
    c.fillStyle = '#2c3038'; rr(c, cx + sgn * w * .37 - w * .085, h * .492, w * .17, 15, 7); c.fill();
    c.fillStyle = grad(c, 0, h * .48, w, 16, '#4a515f', '#343b47');
    rr(c, cx + sgn * w * .37 - w * .085, h * .485, w * .17, 15, 7); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.28)';
    rr(c, cx + sgn * w * .37 - w * .07, h * .488, w * .14, 4, 2); c.fill();
  }
  // seat cushion in front: crown, piping, waterfall edge, weave speckle
  c.fillStyle = shade(color, 0.76); ell(c, cx, h * .685, w * .36, h * .10); c.fill();
  c.fillStyle = grad(c, 0, h * .52, w, h * .22, shade(color, 1.18), color);
  ell(c, cx, h * .635, w * .36, h * .105); c.fill();
  c.save(); ell(c, cx, h * .635, w * .36, h * .105); c.clip();
  const R = rng(97);
  for (let i = 0; i < 130; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
    c.fillRect(cx + (R() - .5) * w * .66, h * (.55 + R() * .17), 3, 2);
  }
  c.fillStyle = 'rgba(255,255,255,0.20)'; ell(c, cx - w * .11, h * .60, w * .18, h * .032); c.fill();
  c.restore();
  c.strokeStyle = 'rgba(255,255,255,0.34)'; c.lineWidth = 3.5;
  ell(c, cx, h * .635, w * .295, h * .078); c.stroke();
  c.strokeStyle = 'rgba(0,0,0,0.16)'; c.lineWidth = 4;
  c.beginPath(); c.ellipse(cx, h * .648, w * .35, h * .10, 0, Math.PI * .15, Math.PI * .85); c.stroke();
}

function leafShape(c, x, y, len, wid, ang, col, curve, shadow) {
  // One asymmetric, gently curved leaf: base at (x,y), tip len away in
  // direction ang (0 = up). Wider on one side, shaded half along the
  // midrib, lit edge on front leaves, veins on larger leaves. Points are
  // rotated manually (no save/translate/rotate: this runs ~1300x/atlas).
  const bend = (curve === undefined ? 0.10 : curve) * len;
  const cs = Math.cos(ang), sn = Math.sin(ang);
  const X = (px, py) => x + px * cs - py * sn;
  const Y = (px, py) => y + px * sn + py * cs;
  const path = (dx, dy) => {
    c.beginPath(); c.moveTo(X(dx, dy), Y(dx, dy));
    c.bezierCurveTo(X(dx + wid * 1.02, dy - len * .16), Y(dx + wid * 1.02, dy - len * .16),
      X(dx + wid * .66 + bend * .55, dy - len * .66), Y(dx + wid * .66 + bend * .55, dy - len * .66),
      X(dx + bend, dy - len), Y(dx + bend, dy - len));
    c.bezierCurveTo(X(dx - wid * .52 + bend * .45, dy - len * .68), Y(dx - wid * .52 + bend * .45, dy - len * .68),
      X(dx - wid * .82, dy - len * .20), Y(dx - wid * .82, dy - len * .20),
      X(dx, dy), Y(dx, dy));
    c.closePath();
  };
  if (shadow) { path(2.5, 3.5); c.fillStyle = 'rgba(14,42,26,0.20)'; c.fill(); }
  path(0, 0); c.fillStyle = col; c.fill();
  if (len >= 22) { // shaded half right of the midrib
    c.beginPath(); c.moveTo(X(0, -len * .03), Y(0, -len * .03));
    c.quadraticCurveTo(X(bend * .45 + wid * .10, -len * .5), Y(bend * .45 + wid * .10, -len * .5),
      X(bend, -len * .97), Y(bend, -len * .97));
    c.bezierCurveTo(X(wid * .60 + bend * .55, -len * .66), Y(wid * .60 + bend * .55, -len * .66),
      X(wid * .95, -len * .18), Y(wid * .95, -len * .18),
      X(0, -len * .03), Y(0, -len * .03));
    c.fillStyle = 'rgba(8,38,22,0.16)'; c.fill();
  }
  c.lineCap = 'round';
  if (shadow) { // lit left edge, front leaves only
    c.strokeStyle = 'rgba(240,255,230,0.26)'; c.lineWidth = Math.max(1, wid * .06);
    c.beginPath(); c.moveTo(X(-wid * .18, -len * .10), Y(-wid * .18, -len * .10));
    c.quadraticCurveTo(X(-wid * .62 + bend * .3, -len * .45), Y(-wid * .62 + bend * .3, -len * .45),
      X(bend * .82, -len * .90), Y(bend * .82, -len * .90));
    c.stroke();
  }
  // midrib
  c.strokeStyle = 'rgba(238,255,228,0.38)'; c.lineWidth = Math.max(1.1, wid * .075);
  c.beginPath(); c.moveTo(X(0, -len * .04), Y(0, -len * .04));
  c.quadraticCurveTo(X(bend * .4, -len * .5), Y(bend * .4, -len * .5),
    X(bend, -len * .94), Y(bend, -len * .94));
  c.stroke();
  // side veins (larger leaves only: detail where it reads, cheap elsewhere)
  if (len >= 44) {
    c.strokeStyle = 'rgba(238,255,228,0.18)'; c.lineWidth = 1.1;
    for (const t of [.34, .54]) {
      const mx = bend * t * t, my = -len * t, vw = wid * (.62 - t * .35);
      c.beginPath(); c.moveTo(X(mx, my), Y(mx, my));
      c.quadraticCurveTo(X(mx + vw * .6, my - len * .05), Y(mx + vw * .6, my - len * .05),
        X(mx + vw, my - len * .11), Y(mx + vw, my - len * .11));
      c.stroke();
      c.beginPath(); c.moveTo(X(mx, my), Y(mx, my));
      c.quadraticCurveTo(X(mx - vw * .55, my - len * .05), Y(mx - vw * .55, my - len * .05),
        X(mx - vw * .85, my - len * .11), Y(mx - vw * .85, my - len * .11));
      c.stroke();
    }
  }
}
function foliage(c, cx, cy, rx, ry, seed, n = 42) {
  // Layered canopy inside the ellipse (rx, ry): dark depth core, then
  // back/mid/front leaf layers, darker and larger at the back, lighter
  // with soft shadows at the front. Leaf tips are scaled to stay inside
  // the ellipse, so callers control the footprint exactly and leaves
  // never clip at sprite edges. ~1.12n leaves total (was 3n).
  const R = rng(seed);
  const flat = ry < rx * .35; // planter trough: upright leaves, faint core
  for (let i = 0; i < 5; i++) { // irregular depth core, mostly covered
    const a = R() * Math.PI * 2, d = R() * .28;
    ell(c, cx + Math.cos(a) * rx * d + rx * .04, cy + Math.sin(a) * ry * d + ry * .06,
      rx * (flat ? .30 : .46 + R() * .14), ry * (flat ? 1.1 : .44 + R() * .14), R() * .8);
    c.fillStyle = flat ? 'rgba(18,52,34,0.20)' : 'rgba(18,52,34,0.40)'; c.fill();
  }
  const base = Math.sqrt(rx * ry);
  // very flat ellipses (planter troughs): let leaves rise above ry
  const ryEff = Math.max(ry, rx * .42), upBias = flat ? .92 : .38;
  const layers = [
    { f: .40, cols: ['#1c4630', '#214f35', '#26573a'], ls: 1.14, sh: false },
    { f: .34, cols: ['#2a6540', '#32734a', '#3a7f50'], ls: 1.00, sh: false },
    { f: .26, cols: ['#438c57', '#529c62', '#65ad6d', '#7fbc7c'], ls: .84, sh: true },
  ];
  for (const L of layers) {
    const count = Math.max(4, Math.round(n * L.f * (flat ? 1.9 : 1.12)));
    for (let i = 0; i < count; i++) {
      const a = R() * Math.PI * 2, d = Math.sqrt(R()) * .74;
      const x = cx + Math.cos(a) * rx * d, y = cy + Math.sin(a) * ry * d;
      let vx = Math.cos(a) * .92, vy = Math.sin(a) * .92 - upBias; // outward, up-biased
      const vm = Math.hypot(vx, vy) || 1; vx /= vm; vy /= vm;
      let len = base * (.36 + R() * .34) * L.ls;
      const q = ((x + vx * len - cx) / (rx * .97)) ** 2 + ((y + vy * len - cy) / (ryEff * .97)) ** 2;
      if (q > 1) len /= Math.sqrt(q); // keep the tip inside the ellipse
      const round = R() < .16; // occasional rounder leaf among the lanceolate
      leafShape(c, x, y, len, len * (round ? .44 : .21 + R() * .15),
        Math.atan2(vx, -vy) + (R() - .5) * .95,
        L.cols[(R() * L.cols.length) | 0], (R() - .5) * .45, L.sh);
    }
  }
}
function plantSprite(c, w, h, variant, pot) {
  // Potted plant: layered canopy + stemmed sprigs fanning from the soil,
  // a few leaves drooping over the rim. Pot material follows the caller:
  // explicit pot colour = polished brass (lobby), variant 1 = teal glaze,
  // otherwise terracotta. Saucer + soft ground shadow.
  const cx = w / 2, potY = h * .76, R = rng(variant ? 31 : 17);
  const brass = !!pot, potCol = pot || (variant ? '#2e5f57' : '#a85f43');
  c.fillStyle = 'rgba(30,24,16,0.16)'; ell(c, cx, h * .988, w * .34, h * .018); c.fill();
  c.fillStyle = 'rgba(30,24,16,0.12)'; ell(c, cx, h * .982, w * .27, h * .015); c.fill();
  // canopy back layer, then stems, then front sprigs
  foliage(c, cx, h * .37, w * .44, h * .34, variant ? 31 : 17, 32);
  c.strokeStyle = 'rgba(74,104,58,0.95)'; c.lineCap = 'round';
  for (let i = -2; i <= 2; i++) {
    c.lineWidth = 4.5 - Math.abs(i) * .7;
    c.beginPath(); c.moveTo(cx + i * w * .045, potY - 6);
    c.quadraticCurveTo(cx + i * w * .10, h * .60, cx + i * w * .13, h * (.44 + Math.abs(i) * .035));
    c.stroke();
  }
  const cols = variant
    ? ['#2a6540', '#3a7f50', '#529c62', '#6db374']
    : ['#26573a', '#32734a', '#438c57', '#65ad6d'];
  for (let i = -3; i <= 3; i++) {
    const t = i / 3;
    leafCluster(c, cx + t * w * .15, potY - 8, h * (.33 + .15 * (1 - Math.abs(t))) * (0.92 + R() * .16),
      t * .66 + (R() - .5) * .12, cols, R, h * (variant ? .034 : .027));
  }
  // saucer
  ell(c, cx, h * .972, w * .315, h * .026); c.fillStyle = shade(potCol, .78); c.fill();
  ell(c, cx, h * .966, w * .29, h * .021); c.fillStyle = shade(potCol, 1.02); c.fill();
  // pot body with curved sides + horizontal shading
  const body = () => {
    c.beginPath();
    c.moveTo(cx - w * .26, potY);
    c.quadraticCurveTo(cx - w * .245, h * .90, cx - w * .19, h * .968);
    c.lineTo(cx + w * .19, h * .968);
    c.quadraticCurveTo(cx + w * .245, h * .90, cx + w * .26, potY);
    c.closePath();
  };
  body(); c.fillStyle = grad(c, 0, potY, w, h * .22, shade(potCol, 1.10), shade(potCol, .80)); c.fill();
  c.save(); body(); c.clip();
  ell(c, cx - w * .15, h * .87, w * .10, h * .10); c.fillStyle = brass ? 'rgba(255,240,200,0.38)' : 'rgba(255,245,225,0.16)'; c.fill();
  ell(c, cx + w * .20, h * .88, w * .11, h * .11); c.fillStyle = 'rgba(20,12,6,0.20)'; c.fill();
  if (brass) { // polished band + engraved double line
    c.strokeStyle = 'rgba(255,236,190,0.75)'; c.lineWidth = 3;
    line(c, cx - w * .235, potY + h * .075, cx + w * .235, potY + h * .075);
    c.strokeStyle = 'rgba(90,60,20,0.55)'; c.lineWidth = 2.5;
    line(c, cx - w * .225, potY + h * .105, cx + w * .225, potY + h * .105);
  } else if (variant) { // glaze drip band
    c.fillStyle = 'rgba(190,230,215,0.20)';
    c.beginPath(); c.moveTo(cx - w * .26, potY + h * .02);
    for (let i = 0; i <= 6; i++) c.quadraticCurveTo(cx - w * .26 + (i + .5) * w * .087, potY + h * (.055 + (i % 2) * .03), cx - w * .26 + (i + 1) * w * .087, potY + h * .02);
    c.lineTo(cx + w * .26, potY); c.lineTo(cx - w * .26, potY); c.closePath(); c.fill();
  } else { // terracotta throwing lines + speckle
    c.strokeStyle = 'rgba(90,45,25,0.28)'; c.lineWidth = 2.5;
    for (const fy of [.07, .125]) line(c, cx - w * .24, potY + h * fy, cx + w * .24, potY + h * fy);
    for (let i = 0; i < 26; i++) {
      c.fillStyle = R() > .5 ? 'rgba(255,225,195,0.16)' : 'rgba(70,35,18,0.16)';
      c.fillRect(cx + (R() - .5) * w * .44, potY + R() * h * .18, 3, 3);
    }
  }
  c.restore();
  // rim + soil
  c.fillStyle = grad(c, 0, potY - 14, w, 24, shade(potCol, 1.24), shade(potCol, .94));
  rr(c, cx - w * .29, potY - 14, w * .58, 24, 9); c.fill();
  ell(c, cx, potY - 12, w * .24, 7.5); c.fillStyle = '#3a2a1e'; c.fill();
  for (let i = 0; i < 22; i++) { // soil crumbs + pebbles
    const sx = cx + (R() - .5) * w * .46, sy = potY - 12 + (R() - .5) * 11;
    c.fillStyle = ['#57402c', '#6e5638', '#8a7a63', '#2c1f14'][(R() * 4) | 0];
    ell(c, sx, sy, 2 + R() * 3.2, 1.6 + R() * 2); c.fill();
  }
  c.strokeStyle = brass ? 'rgba(255,240,200,0.8)' : 'rgba(255,240,215,0.45)'; c.lineWidth = 3;
  c.beginPath(); c.ellipse(cx, potY - 13, w * .285, 9, 0, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
  // leaves drooping over the rim
  leafShape(c, cx - w * .17, potY - 4, h * .095, h * .028, -2.35, cols[1], .25, true);
  leafShape(c, cx + w * .18, potY - 4, h * .085, h * .025, 2.45, cols[2], -.2, true);
  leafShape(c, cx + w * .05, potY - 2, h * .07, h * .021, 2.95, cols[0], .15, true);
}
function sofaSprite(c, w, h, color, pillow) {
  seatShadow(c, w * .5, h * .975, w * .47, h * .05, .20);
  // turned wooden legs: taper, grain line, brass-free dark foot
  for (const lx of [w * .07, w * .93 - 16]) {
    c.fillStyle = grad(c, lx, h * .86, 16, h * .14, '#6e4a2c', '#4a3220');
    c.beginPath(); c.moveTo(lx, h * .87); c.lineTo(lx + 16, h * .87);
    c.lineTo(lx + 13, h * .995); c.lineTo(lx + 3, h * .995); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(40,24,12,0.5)'; c.lineWidth = 2; line(c, lx + 8, h * .89, lx + 8, h * .98);
    c.fillStyle = 'rgba(255,230,190,0.35)'; c.fillRect(lx + 2, h * .88, 2.5, h * .10);
  }
  // back shell with woven fabric speckle clipped inside
  c.fillStyle = shade(color, 0.76); rr(c, w * .05, h * .10, w * .90, h * .52, 42); c.fill();
  c.fillStyle = grad(c, 0, h * .05, w, h * .6, shade(color, 1.13), color);
  rr(c, w * .05, h * .055, w * .90, h * .52, 42); c.fill();
  c.save(); rr(c, w * .05, h * .055, w * .90, h * .52, 42); c.clip();
  const R = rng(131);
  for (let i = 0; i < 260; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
    c.fillRect(w * (.06 + R() * .88), h * (.07 + R() * .48), 3.5, 2);
  }
  c.restore();
  // back cushions: crown highlight, piping, AO in the gaps between them
  for (let i = 0; i < 3; i++) {
    const bx = w * (.115 + i * .27);
    if (i) { c.fillStyle = 'rgba(0,0,0,0.20)'; rr(c, bx - w * .016, h * .16, w * .020, h * .34, 8); c.fill(); }
    c.fillStyle = grad(c, 0, h * .12, w, h * .42, shade(color, 1.16 + (i % 2) * .04), shade(color, 1.0 + (i % 2) * .04));
    rr(c, bx, h * .13, w * .245, h * .40, 30); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.16)'; ell(c, bx + w * .10, h * .20, w * .085, h * .055); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.16)'; c.lineWidth = 4; rr(c, bx, h * .13, w * .245, h * .40, 30); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 2.5;
    rr(c, bx + 7, h * .13 + 7, w * .245 - 14, h * .40 - 14, 24); c.stroke();
    // two soft tuft dimples with crease ticks, kept low-contrast
    for (const fx of [.32, .68]) {
      const tx = bx + w * .245 * fx, ty = h * .315;
      circ(c, tx, ty, 5); c.fillStyle = 'rgba(0,0,0,0.20)'; c.fill();
      circ(c, tx - 1.5, ty - 1.5, 2); c.fillStyle = 'rgba(255,255,255,0.35)'; c.fill();
    }
  }
  // rolled arms: side face, top roll, front scroll shading
  for (const sgn of [0, 1]) {
    const ax = sgn ? w * .87 : w * .015;
    c.fillStyle = grad(c, ax, h * .32, w * .115, h * .58, shade(color, 1.02), shade(color, 0.86));
    rr(c, ax, h * .34, w * .115, h * .55, 34); c.fill();
    c.fillStyle = shade(color, 1.18); ell(c, ax + w * .057, h * .36, w * .055, h * .07); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.22)'; ell(c, ax + w * .045, h * .335, w * .032, h * .038); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.15)'; c.lineWidth = 3.5;
    rr(c, ax + 6, h * .40, w * .115 - 12, h * .44, 26); c.stroke();
    c.fillStyle = 'rgba(0,0,0,0.13)'; rr(c, ax + (sgn ? 2 : w * .115 - 10), h * .42, 8, h * .40, 4); c.fill();
  }
  // seat cushions with crown, front welt and gap AO
  for (let i = 0; i < 3; i++) {
    const bx = w * (.135 + i * .255);
    if (i) { c.fillStyle = 'rgba(0,0,0,0.20)'; rr(c, bx - w * .014, h * .58, w * .018, h * .18, 7); c.fill(); }
    c.fillStyle = grad(c, 0, h * .53, w, h * .27, shade(color, 1.20), shade(color, 1.04));
    rr(c, bx, h * .55, w * .24, h * .24, 24); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.18)'; ell(c, bx + w * .10, h * .605, w * .085, h * .042); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.12)'; rr(c, bx + 4, h * .73, w * .24 - 8, h * .05, 12); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.30)'; c.lineWidth = 2.5;
    rr(c, bx + 6, h * .55 + 6, w * .24 - 12, h * .24 - 12, 19); c.stroke();
  }
  // base front plinth with a shadow line under the seat cushions
  c.fillStyle = grad(c, 0, h * .76, w, h * .15, shade(color, 0.92), shade(color, 0.80));
  rr(c, w * .05, h * .78, w * .90, h * .13, 20); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.18)'; rr(c, w * .06, h * .775, w * .88, 6, 3); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.20)'; c.lineWidth = 2.5; c.setLineDash([8, 6]);
  line(c, w * .10, h * .855, w * .90, h * .855); c.setLineDash([]);
  // plump pillows: cast shadow, crown, piping, corner creases
  const pil = (x, col, rot) => {
    c.save(); c.translate(x, h * .50); c.rotate(rot);
    c.fillStyle = 'rgba(0,0,0,0.20)'; rr(c, -w * .082 + 4, -h * .17 + 6, w * .164, h * .34, 22); c.fill();
    c.fillStyle = grad(c, 0, -h * .17, w, h * .34, shade(col, 1.14), shade(col, 0.94));
    rr(c, -w * .082, -h * .17, w * .164, h * .34, 22); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.22)'; ell(c, -w * .02, -h * .07, w * .045, h * .085); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 3.5;
    rr(c, -w * .068, -h * .152, w * .136, h * .304, 17); c.stroke();
    c.strokeStyle = 'rgba(0,0,0,0.16)'; c.lineWidth = 2.5; c.lineCap = 'round';
    for (const [px, py] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
      line(c, px * w * .068, py * h * .145, px * w * .038, py * h * .095);
    circ(c, 0, 0, 6); c.fillStyle = 'rgba(0,0,0,0.16)'; c.fill();
    circ(c, -1.5, -1.5, 2.4); c.fillStyle = 'rgba(255,240,210,0.9)'; c.fill();
    c.restore();
  };
  pil(w * .20, pillow, -0.14); pil(w * .80, '#f4e3c2', 0.14);
  // throw over the right arm: fold shading, stripes, fringe
  c.fillStyle = grad(c, w * .84, h * .34, w * .14, h * .5, shade(pillow, 1.10), shade(pillow, 0.92));
  c.beginPath(); c.moveTo(w * .845, h * .40);
  c.quadraticCurveTo(w * .93, h * .34, w * .975, h * .44);
  c.lineTo(w * .965, h * .78); c.quadraticCurveTo(w * .91, h * .84, w * .855, h * .76);
  c.closePath(); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.14)';
  c.beginPath(); c.moveTo(w * .90, h * .375); c.quadraticCurveTo(w * .915, h * .58, w * .905, h * .80);
  c.lineTo(w * .885, h * .79); c.quadraticCurveTo(w * .89, h * .57, w * .878, h * .39); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 5;
  line(c, w * .862, h * .52, w * .968, h * .54);
  line(c, w * .860, h * .64, w * .966, h * .66);
  c.strokeStyle = 'rgba(255,240,210,0.85)'; c.lineWidth = 4; c.lineCap = 'round';
  for (let i = 0; i < 5; i++)
    line(c, w * (.868 + i * .024), h * .795, w * (.868 + i * .024), h * .845);
}
function meetingTable(c, w, h) {
  seatShadow(c, w * .5, h * .975, w * .44, h * .045, .20);
  // panel legs with grain and a shadowed inner face
  for (const lx of [w * .10, w * .90 - 26]) {
    c.fillStyle = grad(c, lx, h * .76, 26, h * .22, '#63503a', '#453322');
    rr(c, lx, h * .78, 26, h * .20, 8); c.fill();
    c.strokeStyle = 'rgba(30,20,10,0.45)'; c.lineWidth = 2.5;
    line(c, lx + 8, h * .81, lx + 8, h * .95); line(c, lx + 17, h * .81, lx + 17, h * .95);
    c.fillStyle = 'rgba(255,230,190,0.28)'; c.fillRect(lx + 2.5, h * .80, 3, h * .16);
  }
  c.fillStyle = '#4c3826'; rr(c, w * .46, h * .80, w * .08, h * .18, 8); c.fill();
  c.fillStyle = 'rgba(255,230,190,0.22)'; c.fillRect(w * .475, h * .82, 4, h * .14);
  // slab: dark edge thickness under a grained top
  c.fillStyle = '#5f4126'; rr(c, 6, h * .20, w - 12, h * .62, 70); c.fill();
  c.strokeStyle = 'rgba(40,24,12,0.4)'; c.lineWidth = 3;
  c.beginPath(); c.ellipse(w / 2, h * .51, w * .485, h * .305, 0, Math.PI * .12, Math.PI * .88); c.stroke();
  c.fillStyle = grad(c, 0, h * .12, w, h * .7, '#d29a5e', '#a9713d');
  rr(c, 6, h * .12, w - 12, h * .62, 70); c.fill();
  c.save(); rr(c, 6, h * .12, w - 12, h * .62, 70); c.clip();
  const R = rng(53);
  for (let i = 0; i < 11; i++) {
    const gy = h * (.16 + i * .054), amp = 2 + R() * 3.5;
    c.strokeStyle = i % 3 ? 'rgba(130,84,42,0.26)' : 'rgba(105,64,30,0.36)'; c.lineWidth = i % 3 ? 2 : 3;
    c.beginPath(); c.moveTo(10, gy);
    for (let px = 10; px <= w - 10; px += w / 7) c.quadraticCurveTo(px + w / 14, gy + (R() - .5) * amp * 2, px + w / 7, gy + (R() - .5) * amp);
    c.stroke();
  }
  for (const [kx, ky] of [[.14, .30], [.88, .58], [.62, .20]]) {
    ell(c, w * kx, h * ky, 10, 5.5); c.strokeStyle = 'rgba(110,66,30,0.45)'; c.lineWidth = 2.5; c.stroke();
    ell(c, w * kx, h * ky, 4.5, 2.6); c.fillStyle = 'rgba(100,58,28,0.55)'; c.fill();
  }
  c.fillStyle = 'rgba(255,246,222,0.16)'; c.fillRect(6, h * .12, w - 12, 9);
  c.restore();
  c.strokeStyle = 'rgba(255,235,200,0.40)'; c.lineWidth = 4;
  rr(c, 26, h * .17, w - 52, h * .52, 56); c.stroke();
  // centre runner with stitched border and end fringe
  seatShadow(c, w * .5, h * .555, w * .21, h * .035, .15);
  c.fillStyle = grad(c, 0, h * .33, w, h * .22, 'rgba(58,110,104,0.95)', 'rgba(40,84,80,0.95)');
  rr(c, w * .30, h * .34, w * .40, h * .20, 26); c.fill();
  c.strokeStyle = 'rgba(255,240,210,0.55)'; c.lineWidth = 2.5; c.setLineDash([7, 5]);
  rr(c, w * .315, h * .365, w * .37, h * .15, 20); c.stroke(); c.setLineDash([]);
  c.strokeStyle = 'rgba(244,227,194,0.85)'; c.lineWidth = 3.5; c.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const fy = h * (.375 + i * .033);
    line(c, w * .298, fy, w * .282, fy); line(c, w * .702, fy, w * .718, fy);
  }
  // laptops seen from above: lid, screen UI, hinge shadow
  const laptop = (x, y, rot) => {
    c.save(); c.translate(x, y); c.rotate(rot);
    c.fillStyle = 'rgba(40,26,14,0.28)'; rr(c, -36, -23, 76, 54, 9); c.fill();
    c.fillStyle = grad(c, 0, -27, 76, 54, '#4a515f', '#31363f'); rr(c, -38, -27, 76, 54, 9); c.fill();
    c.fillStyle = grad(c, 0, -20, 62, 40, '#cfe9f2', '#a8cede'); rr(c, -31, -20, 62, 40, 6); c.fill();
    c.fillStyle = '#2f8f83'; c.fillRect(-31, -20, 62, 8);
    for (let i = 0; i < 3; i++) { circ(c, -24 + i * 8, -16, 2.4); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill(); }
    c.fillStyle = 'rgba(47,110,120,0.85)';
    for (let i = 0; i < 3; i++) c.fillRect(-25, -7 + i * 9, 30 + (i % 2) * 16, 5);
    c.fillStyle = 'rgba(255,255,255,0.35)';
    c.beginPath(); c.moveTo(8, -20); c.lineTo(31, -20); c.lineTo(14, 20); c.lineTo(-4, 20); c.closePath(); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(-38, 23, 76, 4);
    c.restore();
  };
  laptop(w * .24, h * .40, -0.12); laptop(w * .76, h * .48, 0.18);
  const paper = (x, y, rot) => {
    c.save(); c.translate(x, y); c.rotate(rot);
    c.fillStyle = 'rgba(40,26,14,0.24)'; rr(c, -23, -30, 50, 66, 5); c.fill();
    c.fillStyle = '#fdfaf2'; rr(c, -25, -33, 50, 66, 5); c.fill();
    c.fillStyle = '#e07856'; c.fillRect(-17, -25, 20, 6);
    c.fillStyle = 'rgba(100,110,130,0.55)';
    for (let i = 0; i < 5; i++) c.fillRect(-17, -13 + i * 10, 34 - (i % 3) * 7, 4.5);
    c.restore();
  };
  paper(w * .42, h * .58, 0.2); paper(w * .60, h * .30, -0.3);
  // mugs on coasters, handles out, coffee with crema
  for (const [mx, my, col, sgn] of [[.34, .30, '#e07856', 1], [.66, .60, '#2f8f83', -1], [.52, .62, '#f4b942', 1]]) {
    circ(c, w * mx, h * my + 3, 16); c.fillStyle = 'rgba(90,58,32,0.35)'; c.fill();
    c.strokeStyle = col; c.lineWidth = 5;
    c.beginPath(); c.arc(w * mx + sgn * 14, h * my, 7, sgn > 0 ? -1.2 : Math.PI - 1.2, sgn > 0 ? 1.2 : Math.PI + 1.2); c.stroke();
    circ(c, w * mx, h * my, 13); c.fillStyle = col; c.fill();
    circ(c, w * mx, h * my, 9); c.fillStyle = '#fdfaf2'; c.fill();
    circ(c, w * mx, h * my, 7.5); c.fillStyle = '#5a3a22'; c.fill();
    ell(c, w * mx - 2.5, h * my - 2, 3.6, 2); c.fillStyle = 'rgba(232,181,126,0.85)'; c.fill();
  }
  // small potted herb at the centre: pot rim, soil, tidy leaf rosette
  circ(c, w * .5, h * .44 + 3, 19); c.fillStyle = 'rgba(40,26,14,0.25)'; c.fill();
  circ(c, w * .5, h * .44, 18); c.fillStyle = '#c96a45'; c.fill();
  circ(c, w * .5, h * .44, 14); c.fillStyle = '#4a3220'; c.fill();
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    ell(c, w * .5 + Math.cos(a) * 11, h * .44 + Math.sin(a) * 8, 6, 12, a + Math.PI / 2);
    c.fillStyle = i % 2 ? '#3e9e6a' : '#2f8a58'; c.fill();
  }
  circ(c, w * .5, h * .44, 5); c.fillStyle = '#57b57e'; c.fill();
  // water glasses on coasters, conference puck with LED ring, pens
  for (const [gx, gy] of [[.18, .62], [.82, .30]]) {
    circ(c, w * gx, h * gy + 4, 16); c.fillStyle = 'rgba(90,58,32,0.35)'; c.fill();
    circ(c, w * gx, h * gy, 14); c.fillStyle = 'rgba(190,228,240,0.88)'; c.fill();
    circ(c, w * gx, h * gy, 10.5); c.fillStyle = 'rgba(150,205,228,0.85)'; c.fill();
    circ(c, w * gx - 4, h * gy - 5, 4.5); c.fillStyle = 'rgba(255,255,255,0.92)'; c.fill();
  }
  ell(c, w * .5, h * .665, 34, 20); c.fillStyle = 'rgba(40,26,14,0.28)'; c.fill();
  ell(c, w * .5, h * .66, 34, 20); c.fillStyle = '#22262f'; c.fill();
  ell(c, w * .5, h * .645, 30, 17); c.fillStyle = grad(c, 0, h * .61, w, h * .07, '#4a515f', '#31363f'); c.fill();
  c.strokeStyle = 'rgba(126,224,200,0.8)'; c.lineWidth = 3;
  ell(c, w * .5, h * .645, 21, 11.5); c.stroke();
  circ(c, w * .5, h * .645, 6.5); c.fillStyle = '#7ee0c8'; c.fill();
  circ(c, w * .5 - 2, h * .645 - 2, 2.2); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
  c.lineCap = 'round';
  c.strokeStyle = '#e0483e'; c.lineWidth = 6; line(c, w * .30, h * .66, w * .345, h * .60);
  c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 2.5; line(c, w * .335, h * .615, w * .345, h * .60);
  c.strokeStyle = '#2f6fd0'; c.lineWidth = 6; line(c, w * .68, h * .24, w * .715, h * .305);
  c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 2.5; line(c, w * .707, h * .29, w * .715, h * .305);
}
function whiteboardSprite(c, w, h) {
  // soft layered shadow, walnut frame with grain, brass pinstripe
  c.fillStyle = 'rgba(45,32,20,0.16)'; rr(c, 16, 20, w - 18, h - 30, 20); c.fill();
  c.fillStyle = 'rgba(45,32,20,0.14)'; rr(c, 10, 14, w - 12, h - 26, 20); c.fill();
  c.fillStyle = grad(c, 0, 0, w, h, '#86643f', '#5a3f26'); rr(c, 4, 4, w - 8, h - 34, 20); c.fill();
  const R = rng(41);
  c.strokeStyle = 'rgba(52,34,18,0.28)'; c.lineWidth = 2; c.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const gy = 9 + R() * 6, gy2 = h - 42 + R() * 6;
    c.beginPath(); c.moveTo(18, gy); c.bezierCurveTo(w * 0.35, gy + 3, w * 0.65, gy - 3, w - 18, gy + 1); c.stroke();
    c.beginPath(); c.moveTo(18, gy2); c.bezierCurveTo(w * 0.35, gy2 - 3, w * 0.65, gy2 + 3, w - 18, gy2); c.stroke();
  }
  c.strokeStyle = 'rgba(255,232,190,0.35)'; c.lineWidth = 2.5; rr(c, 7, 7, w - 14, h - 40, 17); c.stroke();
  c.strokeStyle = '#c9a24d'; c.lineWidth = 3; rr(c, 14, 14, w - 28, h - 54, 15); c.stroke();
  // board face: warm white, inner bevel shadow, faint aligned dot grid
  c.fillStyle = grad(c, 0, 14, w, h, '#fffef9', '#f1eee1'); rr(c, 19, 19, w - 38, h - 64, 12); c.fill();
  c.strokeStyle = 'rgba(96,80,58,0.20)'; c.lineWidth = 3; rr(c, 20.5, 20.5, w - 41, h - 67, 11); c.stroke();
  c.fillStyle = 'rgba(90,110,120,0.10)';
  for (let x = w * 0.10; x < w * 0.80; x += w * 0.07)
    for (let y = h * 0.17; y < h * 0.77; y += h * 0.10) { circ(c, x, y, 2.1); c.fill(); }
  // title block, left aligned
  c.fillStyle = '#33565a'; rr(c, w * 0.085, h * 0.115, w * 0.29, 13, 6); c.fill();
  c.fillStyle = 'rgba(70,90,100,0.52)';
  rr(c, w * 0.085, h * 0.115 + 23, w * 0.21, 9, 5); c.fill();
  rr(c, w * 0.085, h * 0.115 + 40, w * 0.15, 9, 5); c.fill();
  // chart: faint gridlines, gradient area, smoothed line, ringed points
  const pts = [[0.10, 0.68], [0.24, 0.54], [0.36, 0.61], [0.50, 0.40], [0.63, 0.47], [0.77, 0.27]];
  c.strokeStyle = 'rgba(90,105,120,0.14)'; c.lineWidth = 2;
  for (const gy of [0.34, 0.48, 0.62]) line(c, w * 0.08, h * gy, w * 0.80, h * gy);
  const area = c.createLinearGradient(0, h * 0.25, 0, h * 0.76);
  area.addColorStop(0, 'rgba(47,143,131,0.30)'); area.addColorStop(1, 'rgba(47,143,131,0.03)');
  c.beginPath(); c.moveTo(w * pts[0][0], h * pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const [px, py] = pts[i], [qx, qy] = pts[i - 1];
    c.quadraticCurveTo(w * qx, h * qy, w * (qx + px) / 2, h * (qy + py) / 2);
  }
  c.lineTo(w * 0.77, h * 0.27); c.lineTo(w * 0.77, h * 0.76); c.lineTo(w * 0.10, h * 0.76);
  c.closePath(); c.fillStyle = area; c.fill();
  c.strokeStyle = 'rgba(90,105,120,0.5)'; c.lineWidth = 3; c.lineCap = 'round';
  line(c, w * 0.08, h * 0.76, w * 0.80, h * 0.76); line(c, w * 0.08, h * 0.76, w * 0.08, h * 0.22);
  for (const [px] of pts) line(c, w * px, h * 0.76, w * px, h * 0.785);
  c.strokeStyle = '#237a6e'; c.lineWidth = 6; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(w * pts[0][0], h * pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const [px, py] = pts[i], [qx, qy] = pts[i - 1];
    c.quadraticCurveTo(w * qx, h * qy, w * (qx + px) / 2, h * (qy + py) / 2);
  }
  c.lineTo(w * 0.77, h * 0.27); c.stroke();
  for (const [px, py] of pts) {
    circ(c, w * px, h * py, 8.5); c.fillStyle = '#fffdf6'; c.fill();
    c.strokeStyle = '#237a6e'; c.lineWidth = 2.5; c.stroke();
    circ(c, w * px, h * py, 4.8); c.fillStyle = '#d97757'; c.fill();
    circ(c, w * px - 1.6, h * py - 1.6, 1.6); c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
  }
  // sticky notes: one aligned column, folded corner, pinned
  const notes = [[0.205, '#f7dc8f'], [0.435, '#f3c6cf'], [0.665, '#bfe3cf']];
  for (const [ny, col] of notes) {
    const nx = w * 0.862, cy = h * ny;
    c.fillStyle = 'rgba(0,0,0,0.14)'; rr(c, nx - 30, cy - 25, 62, 56, 6); c.fill();
    c.fillStyle = grad(c, 0, cy - 29, 62, 58, shade(col, 1.07), col); rr(c, nx - 33, cy - 29, 62, 58, 6); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.10)';
    c.beginPath(); c.moveTo(nx + 17, cy + 29); c.lineTo(nx + 29, cy + 17); c.lineTo(nx + 29, cy + 29); c.closePath(); c.fill();
    circ(c, nx - 2, cy - 22, 6); c.fillStyle = '#b8577a'; c.fill();
    circ(c, nx - 4, cy - 24, 2); c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
    c.fillStyle = 'rgba(80,70,50,0.55)';
    for (let i = 0; i < 3; i++) { rr(c, nx - 23, cy - 8 + i * 13, 42 - i * 9, 6, 3); c.fill(); }
  }
  glassSheen(c, 19, 19, w - 38, h - 64, 0.07);
  // marker tray: walnut ledge, brass lip, capped markers, eraser
  c.fillStyle = 'rgba(45,32,20,0.18)'; rr(c, w * 0.33, h - 16, w * 0.36, 9, 5); c.fill();
  c.fillStyle = grad(c, 0, h - 30, w, 16, '#966f45', '#6e4f30'); rr(c, w * 0.315, h - 28, w * 0.37, 12, 6); c.fill();
  c.fillStyle = '#c9a24d'; rr(c, w * 0.315, h - 28, w * 0.37, 3.5, 2); c.fill();
  const marker = (mx, col) => {
    c.fillStyle = col; rr(c, mx, h - 38, 44, 11, 6); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.75)'; c.fillRect(mx + 30, h - 38, 4, 11);
    c.fillStyle = shade(col, 0.72); rr(c, mx + 34, h - 38, 10, 11, 5); c.fill();
  };
  marker(w * 0.385, '#c94f43'); marker(w * 0.515, '#2f6f8f');
  c.fillStyle = '#e8e2d4'; rr(c, w * 0.63, h - 40, 50, 13, 6); c.fill();
  c.fillStyle = '#8a7a63'; rr(c, w * 0.63, h - 31, 50, 4, 2); c.fill();
}
function noticeSprite(c, w, h) {
  c.fillStyle = 'rgba(45,32,20,0.16)'; rr(c, 14, 18, w - 16, h - 24, 18); c.fill();
  c.fillStyle = 'rgba(45,32,20,0.13)'; rr(c, 9, 12, w - 10, h - 20, 18); c.fill();
  c.fillStyle = grad(c, 0, 0, w, h, '#86643f', '#5a3f26'); rr(c, 4, 4, w - 8, h - 14, 18); c.fill();
  const R = rng(55);
  c.strokeStyle = 'rgba(52,34,18,0.26)'; c.lineWidth = 2; c.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const gy = 8 + R() * 5;
    c.beginPath(); c.moveTo(18, gy); c.bezierCurveTo(w * 0.4, gy + 3, w * 0.7, gy - 3, w - 18, gy); c.stroke();
  }
  c.strokeStyle = 'rgba(255,232,190,0.32)'; c.lineWidth = 2.5; rr(c, 7, 7, w - 14, h - 20, 15); c.stroke();
  c.strokeStyle = '#c9a24d'; c.lineWidth = 3; rr(c, 14, 14, w - 28, h - 34, 13); c.stroke();
  // cork field: warm gradient, two-tone speckle, inner shadow
  c.fillStyle = grad(c, 0, 18, w, h, '#ecd9b4', '#ddc69c'); rr(c, 20, 20, w - 40, h - 46, 10); c.fill();
  for (let i = 0; i < 300; i++) {
    c.fillStyle = R() < 0.5 ? 'rgba(150,118,74,0.20)' : 'rgba(255,246,222,0.28)';
    c.fillRect(24 + R() * (w - 48), 24 + R() * (h - 54), 3, 2.4);
  }
  c.strokeStyle = 'rgba(96,72,42,0.30)'; c.lineWidth = 4; rr(c, 22, 22, w - 44, h - 50, 9); c.stroke();
  // aligned note cards; bottom-left is left clear for the checklist
  // card in noticeExtras, top-right corner for the award rosette
  const note = (px, py, col, pin, kind) => {
    const nw = w * 0.175, nh = h * 0.235;
    c.save(); c.translate(w * px, h * py); c.rotate((R() - 0.5) * 0.035);
    c.fillStyle = 'rgba(60,42,22,0.20)'; rr(c, -nw / 2 + 4, -nh / 2 + 5, nw, nh, 5); c.fill();
    c.fillStyle = grad(c, 0, -nh / 2, nw, nh, '#fffef8', col); rr(c, -nw / 2, -nh / 2, nw, nh, 5); c.fill();
    c.fillStyle = pin; rr(c, -nw / 2, -nh / 2, nw, 7, 3); c.fill();
    if (kind === 'chart') {
      c.strokeStyle = 'rgba(90,105,120,0.45)'; c.lineWidth = 2.5;
      line(c, -nw / 2 + 10, nh / 2 - 12, nw / 2 - 8, nh / 2 - 12);
      const bars = [0.35, 0.55, 0.45, 0.75];
      bars.forEach((bv, i) => {
        c.fillStyle = ['#2f8f83', '#f4b942', '#e07856', '#2f8f83'][i];
        rr(c, -nw / 2 + 13 + i * (nw - 26) / 4, nh / 2 - 12 - bv * (nh - 34), 9, bv * (nh - 34), 3); c.fill();
      });
    } else if (kind === 'list') {
      for (let k = 0; k < 3; k++) {
        const ly = -nh / 2 + 20 + k * 15;
        c.strokeStyle = '#2f8f83'; c.lineWidth = 3; c.lineCap = 'round'; c.lineJoin = 'round';
        c.beginPath(); c.moveTo(-nw / 2 + 9, ly); c.lineTo(-nw / 2 + 13, ly + 4); c.lineTo(-nw / 2 + 19, ly - 5); c.stroke();
        c.fillStyle = 'rgba(90,90,110,0.55)'; rr(c, -nw / 2 + 25, ly - 3, nw - 38 - (k % 2) * 12, 6, 3); c.fill();
      }
    } else {
      c.fillStyle = 'rgba(70,85,105,0.72)'; rr(c, -nw / 2 + 10, -nh / 2 + 14, nw * 0.52, 7, 3); c.fill();
      c.fillStyle = 'rgba(90,90,110,0.48)';
      for (let k = 0; k < 3; k++) { rr(c, -nw / 2 + 10, -nh / 2 + 29 + k * 12, nw - 22 - (k % 2) * 16, 6, 3); c.fill(); }
    }
    circ(c, 0, -nh / 2 + 3, 7); c.fillStyle = pin; c.fill();
    circ(c, -2.2, -nh / 2 + 0.8, 2.2); c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
    c.restore();
  };
  note(0.165, 0.215, '#f7e3e8', '#c94f43', 'text');
  note(0.395, 0.215, '#e2f0e6', '#237a6e', 'list');
  note(0.625, 0.215, '#fbeecd', '#d9a441', 'chart');
  note(0.845, 0.215, '#e4ecf7', '#4f83cc', 'text');
  note(0.395, 0.535, '#fffaf0', '#c94f43', 'chart');
  note(0.625, 0.535, '#f7e3e8', '#b8577a', 'list');
  note(0.845, 0.535, '#e2f0e6', '#d9a441', 'text');
  note(0.565, 0.845, '#fbeecd', '#237a6e', 'text');
  note(0.805, 0.845, '#fffaf0', '#c94f43', 'list');
}
function noticeExtras(c, w, h) {
  // pinned team checklist card, bottom left (replaces the old photo)
  c.save(); c.translate(w * 0.175, h * 0.725); c.rotate(-0.035);
  c.fillStyle = 'rgba(60,42,22,0.22)'; rr(c, -44, -50, 96, 112, 8); c.fill();
  c.fillStyle = grad(c, 0, -56, 96, 112, '#fffef8', '#f4ecd8'); rr(c, -48, -56, 96, 112, 8); c.fill();
  c.fillStyle = '#237a6e'; rr(c, -48, -56, 96, 26, 8); c.fill();
  c.fillRect(-48, -40, 96, 10);
  c.fillStyle = 'rgba(255,255,255,0.92)'; rr(c, -36, -47, 46, 9, 5); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.55)'; rr(c, 18, -47, 20, 9, 5); c.fill();
  for (let k = 0; k < 4; k++) {
    const ly = -14 + k * 19, done = k < 3;
    c.strokeStyle = done ? '#237a6e' : 'rgba(90,105,120,0.55)'; c.lineWidth = 3;
    rr(c, -36, ly - 7, 14, 14, 4); c.stroke();
    if (done) {
      c.lineCap = 'round'; c.lineJoin = 'round';
      c.beginPath(); c.moveTo(-33, ly); c.lineTo(-29.5, ly + 3.5); c.lineTo(-24.5, ly - 4); c.stroke();
    }
    c.fillStyle = done ? 'rgba(70,85,105,0.62)' : 'rgba(70,85,105,0.85)';
    rr(c, -14, ly - 3.5, 48 - (k % 3) * 9, 7, 3.5); c.fill();
  }
  c.fillStyle = '#e07856'; rr(c, -36, 44, 30, 5, 2.5); c.fill();
  circ(c, 0, -54, 8); c.fillStyle = '#e0483e'; c.fill();
  circ(c, -2.5, -56.5, 2.6); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
  c.restore();
  // award rosette, top right: scalloped gold seal + folded ribbons
  const ax = w * 0.93, ay = h * 0.27;
  for (const s of [-1, 1]) {
    c.fillStyle = s < 0 ? '#a34a68' : '#b8577a';
    c.beginPath();
    c.moveTo(ax + s * 4, ay + 14); c.lineTo(ax + s * 17, ay + 46);
    c.lineTo(ax + s * 8, ay + 40); c.lineTo(ax + s * 1, ay + 47);
    c.closePath(); c.fill();
  }
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    circ(c, ax + Math.cos(a) * 21, ay + Math.sin(a) * 21, 7.5);
    c.fillStyle = i % 2 ? '#eaa94e' : '#f4b942'; c.fill();
  }
  circ(c, ax, ay, 23); c.fillStyle = grad(c, 0, ay - 23, 46, 46, '#ffd166', '#e09a2e'); c.fill();
  circ(c, ax, ay, 16.5); c.strokeStyle = 'rgba(160,105,30,0.75)'; c.lineWidth = 3; c.stroke();
  c.fillStyle = '#fff3d6';
  c.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 5.5 : 12;
    const sx = ax + Math.cos(a) * r, sy = ay + Math.sin(a) * r;
    if (i) c.lineTo(sx, sy); else c.moveTo(sx, sy);
  }
  c.closePath(); c.fill();
}
function coffeeSprite(c, w, h) {
  // walnut stand: top slab with grain, inset front panel, brass lip
  c.fillStyle = 'rgba(45,32,20,0.20)'; rr(c, w * 0.07, h * 0.965, w * 0.86, h * 0.03, 8); c.fill();
  c.fillStyle = grad(c, 0, h * 0.82, w, h * 0.16, '#7c522e', '#5a3a20'); rr(c, w * 0.08, h * 0.82, w * 0.84, h * 0.16, 10); c.fill();
  c.strokeStyle = 'rgba(255,232,190,0.22)'; c.lineWidth = 3; rr(c, w * 0.14, h * 0.865, w * 0.72, h * 0.085, 8); c.stroke();
  c.fillStyle = grad(c, 0, h * 0.775, w, h * 0.07, '#a06c3e', '#7c522e'); rr(c, w * 0.04, h * 0.775, w * 0.92, h * 0.07, 8); c.fill();
  c.strokeStyle = 'rgba(52,34,18,0.30)'; c.lineWidth = 2; c.lineCap = 'round';
  c.beginPath(); c.moveTo(w * 0.08, h * 0.80); c.bezierCurveTo(w * 0.4, h * 0.815, w * 0.65, h * 0.79, w * 0.92, h * 0.805); c.stroke();
  c.fillStyle = '#c9a24d'; rr(c, w * 0.04, h * 0.775, w * 0.92, 3.5, 2); c.fill();
  // machine body: brushed steel, shaded sides, top cup-warmer rail
  c.fillStyle = grad(c, 0, h * 0.12, w, h * 0.66, '#d3d8df', '#8d95a1'); rr(c, w * 0.14, h * 0.14, w * 0.72, h * 0.645, 22); c.fill();
  c.fillStyle = 'rgba(70,78,92,0.35)'; rr(c, w * 0.14, h * 0.14, w * 0.075, h * 0.645, 20); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.38)'; rr(c, w * 0.765, h * 0.16, w * 0.055, h * 0.60, 14); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 2;
  for (let i = 0; i < 4; i++) line(c, w * (0.27 + i * 0.15), h * 0.345, w * (0.27 + i * 0.15), h * 0.74);
  // dark glass control panel, display, ringed buttons
  c.fillStyle = grad(c, 0, h * 0.14, w, h * 0.17, '#454c5a', '#2c3038'); rr(c, w * 0.14, h * 0.14, w * 0.72, h * 0.17, 22); c.fill();
  c.fillRect(w * 0.14, h * 0.26, w * 0.72, h * 0.05);
  c.fillStyle = '#17352f'; rr(c, w * 0.565, h * 0.185, w * 0.225, h * 0.075, 7); c.fill();
  c.fillStyle = '#7ee0c8';
  rr(c, w * 0.59, h * 0.205, w * 0.075, 8, 4); c.fill();
  rr(c, w * 0.685, h * 0.205, w * 0.05, 8, 4); c.fill();
  circ(c, w * 0.76, h * 0.222, 4); c.fill();
  for (const [bx, col] of [[0.255, '#ffd166'], [0.375, '#7ee0c8'], [0.485, '#e8ecf1']]) {
    circ(c, w * bx, h * 0.225, 12); c.fillStyle = '#20242e'; c.fill();
    circ(c, w * bx, h * 0.225, 8.5); c.fillStyle = col; c.fill();
    circ(c, w * bx - 2.5, h * 0.225 - 3, 2.6); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
  }
  glassSheen(c, w * 0.14, h * 0.14, w * 0.72, h * 0.17, 0.13);
  // bean hopper: smoked shell, visible beans, lid with knob
  c.save();
  c.beginPath(); c.moveTo(w * 0.335, h * 0.145); c.lineTo(w * 0.665, h * 0.145);
  c.lineTo(w * 0.605, h * 0.02); c.lineTo(w * 0.395, h * 0.02); c.closePath(); c.clip();
  c.fillStyle = '#4a2e1a'; c.fillRect(w * 0.32, 0, w * 0.36, h * 0.15);
  const R = rng(83);
  for (let i = 0; i < 46; i++) {
    const bx = w * (0.36 + R() * 0.28), by = h * (0.035 + R() * 0.10), a = R() * 3;
    ell(c, bx, by, 8, 5.6, a); c.fillStyle = ['#6b4226', '#7c4f2c', '#5a3a22'][i % 3]; c.fill();
    c.strokeStyle = 'rgba(35,20,10,0.65)'; c.lineWidth = 1.8;
    line(c, bx - Math.cos(a) * 5, by - Math.sin(a) * 5, bx + Math.cos(a) * 5, by + Math.sin(a) * 5);
  }
  c.fillStyle = 'rgba(255,244,220,0.16)'; c.fillRect(w * 0.40, 0, w * 0.07, h * 0.15);
  c.restore();
  c.strokeStyle = 'rgba(44,48,56,0.55)'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(w * 0.335, h * 0.145); c.lineTo(w * 0.665, h * 0.145);
  c.lineTo(w * 0.605, h * 0.02); c.lineTo(w * 0.395, h * 0.02); c.closePath(); c.stroke();
  c.fillStyle = grad(c, 0, 0, w, h * 0.04, '#454c5a', '#2c3038'); rr(c, w * 0.375, 0, w * 0.25, h * 0.035, 6); c.fill();
  ell(c, w * 0.5, h * 0.012, w * 0.045, 5); c.fillStyle = '#c9a24d'; c.fill();
  // group head, portafilter basket + walnut handle, twin streams
  c.fillStyle = grad(c, 0, h * 0.39, w, h * 0.11, '#7d8593', '#4c535f'); rr(c, w * 0.35, h * 0.395, w * 0.30, h * 0.105, 9); c.fill();
  c.fillStyle = '#c9a24d'; rr(c, w * 0.35, h * 0.395, w * 0.30, 4, 2); c.fill();
  c.fillStyle = '#333945'; rr(c, w * 0.415, h * 0.49, w * 0.17, h * 0.035, 6); c.fill();
  c.strokeStyle = '#5a3a20'; c.lineWidth = 15; c.lineCap = 'round';
  line(c, w * 0.60, h * 0.475, w * 0.825, h * 0.555);
  c.strokeStyle = '#8a5f38'; c.lineWidth = 7;
  line(c, w * 0.615, h * 0.468, w * 0.815, h * 0.545);
  circ(c, w * 0.835, h * 0.558, 8); c.fillStyle = '#c9a24d'; c.fill();
  c.strokeStyle = 'rgba(140,84,36,0.9)'; c.lineWidth = 5;
  line(c, w * 0.468, h * 0.525, w * 0.472, h * 0.625);
  line(c, w * 0.532, h * 0.525, w * 0.528, h * 0.625);
  // cup on saucer: tapered porcelain, crema surface, handle
  ell(c, w * 0.50, h * 0.772, w * 0.165, 9); c.fillStyle = '#e6ddcb'; c.fill();
  ell(c, w * 0.50, h * 0.765, w * 0.145, 7.5); c.fillStyle = '#fdfaf2'; c.fill();
  c.fillStyle = grad(c, 0, h * 0.63, w, h * 0.13, '#ffffff', '#e9e2d2');
  c.beginPath(); c.moveTo(w * 0.395, h * 0.635); c.lineTo(w * 0.605, h * 0.635);
  c.lineTo(w * 0.575, h * 0.755); c.quadraticCurveTo(w * 0.50, h * 0.772, w * 0.425, h * 0.755);
  c.closePath(); c.fill();
  c.strokeStyle = '#fdfaf2'; c.lineWidth = 8; c.lineCap = 'round';
  c.beginPath(); c.arc(w * 0.625, h * 0.695, 14, -1.25, 1.25); c.stroke();
  c.strokeStyle = 'rgba(170,150,125,0.55)'; c.lineWidth = 3;
  c.beginPath(); c.arc(w * 0.625, h * 0.695, 18, -1.1, 1.1); c.stroke();
  ell(c, w * 0.50, h * 0.638, w * 0.104, 8); c.fillStyle = '#6b4226'; c.fill();
  ell(c, w * 0.475, h * 0.636, w * 0.055, 4.6); c.fillStyle = '#a06c3e'; c.fill();
  c.strokeStyle = 'rgba(255,240,214,0.8)'; c.lineWidth = 3;
  c.beginPath(); c.arc(w * 0.51, h * 0.638, 9, Math.PI * 0.15, Math.PI * 1.25); c.stroke();
  c.fillStyle = '#2f8f83'; rr(c, w * 0.395, h * 0.705, w * 0.20, 5, 2.5); c.fill();
  // steam wand with joint + knob, drip-tray grille, feet
  circ(c, w * 0.185, h * 0.43, 11); c.fillStyle = '#333945'; c.fill();
  circ(c, w * 0.185, h * 0.43, 6); c.fillStyle = '#c9a24d'; c.fill();
  c.strokeStyle = '#aab2bd'; c.lineWidth = 8; c.lineCap = 'round';
  line(c, w * 0.185, h * 0.44, w * 0.105, h * 0.66);
  c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 3;
  line(c, w * 0.175, h * 0.45, w * 0.105, h * 0.645);
  circ(c, w * 0.10, h * 0.675, 7); c.fillStyle = '#565d6a'; c.fill();
  c.fillStyle = '#333945'; rr(c, w * 0.20, h * 0.752, w * 0.60, h * 0.035, 6); c.fill();
  c.strokeStyle = 'rgba(200,210,220,0.65)'; c.lineWidth = 3;
  for (let i = 0; i < 7; i++) line(c, w * (0.25 + i * 0.085), h * 0.757, w * (0.25 + i * 0.085), h * 0.782);
  c.fillStyle = '#2c3038';
  rr(c, w * 0.20, h * 0.78, w * 0.07, h * 0.02, 4); c.fill();
  rr(c, w * 0.73, h * 0.78, w * 0.07, h * 0.02, 4); c.fill();
  // fine double steam curls rising from the cup
  for (const sx of [0.462, 0.538]) {
    c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 5.5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(w * sx, h * 0.605);
    c.bezierCurveTo(w * (sx - 0.045), h * 0.565, w * (sx + 0.045), h * 0.535, w * sx, h * 0.495); c.stroke();
    c.strokeStyle = 'rgba(210,228,235,0.55)'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(w * sx + 4, h * 0.605);
    c.bezierCurveTo(w * (sx - 0.03), h * 0.565, w * (sx + 0.06), h * 0.535, w * sx + 4, h * 0.50); c.stroke();
  }
}
function coffeeExtras(c, w, h) {
  // steel milk pitcher: spout lip, shaded body, handle, milk surface
  c.fillStyle = 'rgba(45,32,20,0.18)'; ell(c, w * 0.195, h * 0.80, w * 0.065, 6); c.fill();
  c.fillStyle = grad(c, 0, h * 0.69, w, h * 0.11, '#dde2e9', '#98a1ad');
  c.beginPath(); c.moveTo(w * 0.148, h * 0.698); c.lineTo(w * 0.242, h * 0.698);
  c.lineTo(w * 0.23, h * 0.795); c.quadraticCurveTo(w * 0.195, h * 0.805, w * 0.16, h * 0.795);
  c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.5)'; rr(c, w * 0.205, h * 0.705, w * 0.022, h * 0.08, 5); c.fill();
  ell(c, w * 0.195, h * 0.698, w * 0.047, 7); c.fillStyle = '#fdfaf2'; c.fill();
  ell(c, w * 0.195, h * 0.698, w * 0.034, 4.8); c.fillStyle = '#f3e7d3'; c.fill();
  c.fillStyle = '#c7ccd4';
  c.beginPath(); c.moveTo(w * 0.148, h * 0.698); c.lineTo(w * 0.128, h * 0.685); c.lineTo(w * 0.155, h * 0.715); c.closePath(); c.fill();
  c.strokeStyle = '#8d95a1'; c.lineWidth = 6.5; c.lineCap = 'round';
  c.beginPath(); c.arc(w * 0.252, h * 0.745, 13, -1.25, 1.25); c.stroke();
  // stacked spare cups with rims and handles, right of the machine
  for (let i = 0; i < 2; i++) {
    const cy = h * 0.752 - i * 21;
    c.fillStyle = 'rgba(45,32,20,0.14)'; rr(c, w * 0.805, cy + 17, 40, 6, 3); c.fill();
    c.fillStyle = grad(c, 0, cy, 40, 21, '#ffffff', '#e9e2d2'); rr(c, w * 0.80, cy, 40, 21, 6); c.fill();
    c.strokeStyle = 'rgba(150,130,110,0.55)'; c.lineWidth = 3; rr(c, w * 0.80, cy, 40, 21, 6); c.stroke();
    ell(c, w * 0.80 + 20, cy + 2, 17, 4.5); c.fillStyle = '#f3e7d3'; c.fill();
    c.strokeStyle = '#e9e2d2'; c.lineWidth = 5;
    c.beginPath(); c.arc(w * 0.80 + 42, cy + 11, 8, -1.2, 1.2); c.stroke();
    c.fillStyle = i ? '#2f8f83' : '#e07856'; c.fillRect(w * 0.80 + 3, cy + 13, 34, 3.5);
  }
  // a few beans scattered on the stand, each with its centre crease
  const R = rng(97);
  for (let i = 0; i < 9; i++) {
    const bx = w * (0.31 + R() * 0.40), by = h * (0.798 + R() * 0.028), a = R() * 3;
    ell(c, bx, by, 7.5, 5.2, a); c.fillStyle = i % 2 ? '#5a3a22' : '#6b4226'; c.fill();
    c.strokeStyle = 'rgba(30,18,10,0.75)'; c.lineWidth = 2;
    line(c, bx - Math.cos(a) * 5, by - Math.sin(a) * 5, bx + Math.cos(a) * 5, by + Math.sin(a) * 5);
    circ(c, bx - 2, by - 2, 1.4); c.fillStyle = 'rgba(255,235,205,0.55)'; c.fill();
  }
  // small brass label plate on the hopper
  c.fillStyle = grad(c, 0, h * 0.055, w * 0.09, h * 0.05, '#e3bc6a', '#b8863c');
  rr(c, w * 0.455, h * 0.055, w * 0.09, h * 0.052, 6); c.fill();
  ell(c, w * 0.50, h * 0.081, 7, 5, 0.6); c.fillStyle = '#5a3a22'; c.fill();
  c.strokeStyle = 'rgba(30,18,10,0.8)'; c.lineWidth = 2;
  line(c, w * 0.50 - 4, h * 0.081 - 3, w * 0.50 + 4, h * 0.081 + 3);
}
function bookshelfSprite(c, w, h) {
  // walnut carcass, planked back, thick shelves with lit front edges
  c.fillStyle = 'rgba(45,32,20,0.20)'; rr(c, 10, 14, w - 12, h - 16, 16); c.fill();
  c.fillStyle = grad(c, 0, 0, w, h, '#7c5636', '#54381f'); rr(c, 4, 4, w - 8, h - 8, 14); c.fill();
  c.strokeStyle = 'rgba(255,232,190,0.28)'; c.lineWidth = 2.5; rr(c, 7, 7, w - 14, h - 14, 12); c.stroke();
  c.fillStyle = grad(c, 0, 18, w, h, '#4a3018', '#3a2612'); rr(c, 20, 20, w - 40, h - 40, 8); c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.28)'; c.lineWidth = 3;
  for (let i = 1; i < 4; i++) line(c, 20 + i * (w - 40) / 4, 24, 20 + i * (w - 40) / 4, h - 24);
  const shelf = (y) => {
    c.fillStyle = 'rgba(0,0,0,0.30)'; rr(c, 18, y + 9, w - 36, 7, 3); c.fill();
    c.fillStyle = grad(c, 0, y, w, 12, '#9a6c40', '#6e4a2c'); rr(c, 16, y, w - 32, 12, 5); c.fill();
    c.fillStyle = 'rgba(255,232,190,0.38)'; rr(c, 16, y, w - 32, 3.5, 2); c.fill();
    c.fillStyle = '#c9a24d'; rr(c, 16, y + 9, w - 32, 2.5, 1); c.fill();
  };
  // one book: varied spine, gold/cream bands, title lines, lit edge
  const book = (x, base, bw, bh, col, lean) => {
    c.save(); c.translate(x + bw / 2, base); if (lean) c.rotate(lean);
    c.fillStyle = grad(c, 0, -bh, bw, bh, shade(col, 1.14), shade(col, 0.88));
    rr(c, -bw / 2, -bh, bw, bh, 3.5); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.30)'; c.fillRect(-bw / 2 + 2, -bh + 3, 3, bh - 6);
    c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(bw / 2 - 4, -bh + 3, 3, bh - 6);
    c.fillStyle = 'rgba(255,240,205,0.85)';
    c.fillRect(-bw / 2 + 3, -bh + 8, bw - 6, 3.5);
    c.fillRect(-bw / 2 + 3, -13, bw - 6, 3.5);
    c.fillStyle = 'rgba(255,255,255,0.55)';
    rr(c, -bw / 2 + 4, -bh + 19, bw - 8, 5, 2.5); c.fill();
    rr(c, -bw / 2 + 5, -bh + 29, bw - 11, 4, 2); c.fill();
    circ(c, 0, -bh * 0.52, Math.min(5, bw * 0.22)); c.fillStyle = 'rgba(255,240,205,0.75)'; c.fill();
    c.restore();
  };
  const stack = (x, base, cols) => {
    cols.forEach((col, k) => {
      const bw = 56 - k * 5, by = base - 15 - k * 16;
      c.fillStyle = grad(c, 0, by, bw, 15, shade(col, 1.12), shade(col, 0.9)); rr(c, x, by, bw, 15, 4); c.fill();
      c.fillStyle = '#f4ecd8'; rr(c, x + 4, by + 4, bw - 12, 7, 3); c.fill();
      c.strokeStyle = 'rgba(160,140,105,0.6)'; c.lineWidth = 1.8;
      line(c, x + 7, by + 7.5, x + bw - 11, by + 7.5);
      c.fillStyle = 'rgba(255,240,205,0.85)'; c.fillRect(x + bw - 7, by + 2, 3.5, 11);
    });
  };
  const leaf = (x, y, len, ang, col) => {
    c.save(); c.translate(x, y); c.rotate(ang); c.fillStyle = col;
    c.beginPath(); c.moveTo(0, 0);
    c.quadraticCurveTo(len * 0.30, -len * 0.45, 0, -len);
    c.quadraticCurveTo(-len * 0.30, -len * 0.45, 0, 0); c.fill();
    c.strokeStyle = 'rgba(255,255,240,0.40)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, -len * 0.08); c.quadraticCurveTo(len * 0.07, -len * 0.5, 0, -len * 0.9); c.stroke();
    c.restore();
  };
  const plant = (cx, base, s) => {
    const cols = ['#2a7048', '#357f52', '#43945f', '#57a86b'];
    for (let i = -3; i <= 3; i++)
      leaf(cx + i * 6 * s, base - 24 * s, (30 - Math.abs(i) * 4) * s, i * 0.34, cols[(i + 3) % 4]);
    c.fillStyle = grad(c, 0, base - 26 * s, 44 * s, 26 * s, '#d47c52', '#a6533c');
    c.beginPath(); c.moveTo(cx - 20 * s, base - 24 * s); c.lineTo(cx + 20 * s, base - 24 * s);
    c.lineTo(cx + 15 * s, base); c.lineTo(cx - 15 * s, base); c.closePath(); c.fill();
    c.fillStyle = '#e08a5f'; rr(c, cx - 22 * s, base - 29 * s, 44 * s, 9 * s, 4 * s); c.fill();
    ell(c, cx, base - 27 * s, 17 * s, 3.6 * s); c.fillStyle = '#3d2a1c'; c.fill();
  };
  // top shelf: books + plant in the corner
  let x = 30;
  for (const [bw, bh, col] of [[24, 56, '#1fae9d'], [19, 50, '#8a6fd6'], [27, 58, '#ffc233'], [20, 52, '#f0784f'], [25, 57, '#3fbf72'], [18, 48, '#d14f7e']]) {
    book(x, 90, bw, bh, col, 0); x += bw + 4;
  }
  plant(w - 52, 90, 1.05);
  shelf(90);
  // middle shelf: stack, uprights, leaning pair on a brass bookend,
  // ceramic vase with stems where the framed photo used to sit
  stack(30, 168, ['#4f83cc', '#d14f7e', '#f0784f']);
  x = 98;
  for (const [bw, bh, col] of [[22, 58, '#1fae9d'], [26, 62, '#f2e6c8'], [19, 54, '#8a6fd6']]) {
    book(x, 168, bw, bh, col, 0); x += bw + 4;
  }
  book(x + 4, 168, 21, 56, '#ffc233', 0.15);
  c.fillStyle = '#c9a24d'; rr(c, x + 34, 168 - 36, 6, 36, 3); c.fill();
  rr(c, x + 26, 168 - 6, 24, 6, 3); c.fill();
  const vx = w - 46;
  for (let i = -2; i <= 2; i++) leaf(vx + i * 4, 168 - 34, 30 - Math.abs(i) * 5, i * 0.30, ['#357f52', '#43945f', '#57a86b'][(i + 2) % 3]);
  c.fillStyle = grad(c, 0, 168 - 40, 40, 40, '#7fb5b0', '#3d7a76');
  c.beginPath(); c.moveTo(vx - 9, 168 - 40); c.lineTo(vx + 9, 168 - 40);
  c.quadraticCurveTo(vx + 21, 168 - 22, vx + 15, 168 - 4);
  c.quadraticCurveTo(vx, 168 + 2, vx - 15, 168 - 4);
  c.quadraticCurveTo(vx - 21, 168 - 22, vx - 9, 168 - 40); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.45)'; rr(c, vx - 12, 168 - 32, 6, 24, 3); c.fill();
  c.strokeStyle = 'rgba(255,240,205,0.8)'; c.lineWidth = 3; line(c, vx - 16, 168 - 16, vx + 16, 168 - 16);
  shelf(168);
  // bottom shelf: uprights, labelled storage box, trailing plant
  x = 30;
  for (const [bw, bh, col] of [[25, 60, '#f0784f'], [20, 54, '#e07856'], [27, 62, '#d14f7e'], [22, 56, '#f0784f']]) {
    book(x, 246, bw, bh, col, 0); x += bw + 4;
  }
  c.fillStyle = grad(c, 0, 246 - 52, 62, 52, '#e8dcc0', '#cdbb96'); rr(c, x + 4, 246 - 52, 62, 52, 6); c.fill();
  c.fillStyle = '#b39b6e'; rr(c, x + 4, 246 - 52, 62, 13, 6); c.fill();
  c.fillStyle = '#fffaf0'; rr(c, x + 18, 246 - 32, 34, 20, 4); c.fill();
  c.fillStyle = 'rgba(90,80,60,0.6)';
  rr(c, x + 24, 246 - 27, 22, 5, 2.5); c.fill(); rr(c, x + 27, 246 - 19, 16, 4, 2); c.fill();
  c.strokeStyle = '#8a6f45'; c.lineWidth = 4; c.lineCap = 'round';
  c.beginPath(); c.arc(x + 35, 246 - 45, 10, Math.PI, 0); c.stroke();
  plant(w - 48, 246, 0.92);
  shelf(246);
  // warm bulb swag along the top frame, clear of the books
  c.strokeStyle = 'rgba(40,26,14,0.65)'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(22, 13); c.quadraticCurveTo(w / 2, 34, w - 22, 13); c.stroke();
  for (let i = 0; i < 9; i++) {
    const t = i / 8, bx = 22 + t * (w - 44);
    const by = 13 + Math.sin(t * Math.PI) * 11 + 7;
    circ(c, bx, by, 9); c.fillStyle = 'rgba(255,196,110,0.30)'; c.fill();
    circ(c, bx, by, 5.2); c.fillStyle = i % 2 ? '#ffd166' : '#ffe9b8'; c.fill();
    circ(c, bx - 1.6, by - 1.6, 1.7); c.fillStyle = 'rgba(255,255,255,0.95)'; c.fill();
  }
}
function lampSprite(c, w, h, pal) {
  const cx = w / 2;
  const metal = (pal && pal.metal) || '#565d6a';
  const baseCol = (pal && pal.base) || '#3a3f4a';
  const shadeTop = (pal && pal.shadeTop) || '#ffe3ae';
  const shadeBot = (pal && pal.shadeBot) || '#f4b942';
  const big = !!(pal && pal.big);
  const shHalf = w * (big ? 0.47 : 0.38), shTopHalf = w * (big ? 0.30 : 0.24);
  const shTopY = h * (big ? 0.02 : 0.035), shBotY = h * (big ? 0.34 : 0.27);
  // warm glow behind the shade and a soft pool at the floor
  const glow = c.createRadialGradient(cx, shBotY * 0.6, 8, cx, shBotY * 0.6, w * (big ? 0.64 : 0.54));
  glow.addColorStop(0, big ? 'rgba(255,196,110,0.60)' : 'rgba(255,214,140,0.50)');
  glow.addColorStop(1, 'rgba(255,214,140,0)');
  c.fillStyle = glow; c.fillRect(0, 0, w, h * 0.58);
  const pool = c.createRadialGradient(cx, h * 0.968, 6, cx, h * 0.968, w * 0.5);
  pool.addColorStop(0, 'rgba(255,214,140,0.38)'); pool.addColorStop(1, 'rgba(255,214,140,0)');
  c.fillStyle = pool; ell(c, cx, h * 0.968, w * 0.5, h * 0.042); c.fill();
  // domed base in two tiers, stem with a lit edge and collar rings
  ell(c, cx, h * 0.972, w * (big ? 0.33 : 0.27), h * 0.027); c.fillStyle = shade(baseCol, 0.85); c.fill();
  ell(c, cx, h * 0.962, w * (big ? 0.28 : 0.22), h * 0.021); c.fillStyle = baseCol; c.fill();
  ell(c, cx - w * 0.08, h * 0.956, w * 0.10, h * 0.008); c.fillStyle = 'rgba(255,240,205,0.45)'; c.fill();
  const stemW = big ? 13 : 15;
  c.fillStyle = grad(c, cx - stemW / 2, 0, stemW, h, shade(metal, 1.18), shade(metal, 0.82));
  rr(c, cx - stemW / 2, shBotY - h * 0.02, stemW, h * 0.965 - shBotY + h * 0.02, 6); c.fill();
  c.fillStyle = 'rgba(255,240,200,0.55)'; rr(c, cx - stemW / 2 + 2, shBotY, 3.5, h * 0.62, 2); c.fill();
  for (const ry of [shBotY + h * 0.018, h * 0.90]) {
    ell(c, cx, ry, w * 0.105, h * 0.014); c.fillStyle = big ? '#c9a24d' : shade(metal, 1.25); c.fill();
    ell(c, cx, ry - 2, w * 0.105, h * 0.007); c.fillStyle = 'rgba(255,244,214,0.65)'; c.fill();
  }
  // fabric shade: curved silhouette, vertical warmth, side shading,
  // fine pleats following the taper, trim bands top and bottom
  const shadePath = () => {
    c.beginPath();
    c.moveTo(cx - shTopHalf, shTopY);
    c.quadraticCurveTo(cx - shHalf * 0.96, (shTopY + shBotY) / 2, cx - shHalf, shBotY);
    c.lineTo(cx + shHalf, shBotY);
    c.quadraticCurveTo(cx + shHalf * 0.96, (shTopY + shBotY) / 2, cx + shTopHalf, shTopY);
    c.closePath();
  };
  shadePath();
  c.fillStyle = grad(c, 0, shTopY, w, shBotY - shTopY, shadeTop, shadeBot); c.fill();
  c.save(); shadePath(); c.clip();
  const side = c.createLinearGradient(cx - shHalf, 0, cx + shHalf, 0);
  side.addColorStop(0, 'rgba(146,92,32,0.38)');
  side.addColorStop(0.32, 'rgba(255,246,220,0.20)');
  side.addColorStop(0.55, 'rgba(255,255,255,0)');
  side.addColorStop(1, 'rgba(146,92,32,0.42)');
  c.fillStyle = side; c.fillRect(cx - shHalf, shTopY, shHalf * 2, shBotY - shTopY);
  const core = c.createRadialGradient(cx, shBotY - h * 0.05, 6, cx, shBotY - h * 0.05, shHalf * 1.05);
  core.addColorStop(0, 'rgba(255,252,238,0.75)'); core.addColorStop(1, 'rgba(255,252,238,0)');
  c.fillStyle = core; c.fillRect(cx - shHalf, shTopY, shHalf * 2, shBotY - shTopY);
  c.lineCap = 'round';
  for (let i = -5; i <= 5; i++) {
    const t = i / 5;
    c.strokeStyle = i % 2 ? 'rgba(190,130,50,0.34)' : 'rgba(255,244,214,0.42)';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(cx + t * shTopHalf * 0.92, shTopY + 3);
    c.quadraticCurveTo(cx + t * shHalf * 0.90, (shTopY + shBotY) / 2, cx + t * shHalf * 0.94, shBotY - 3);
    c.stroke();
  }
  c.restore();
  // top opening, bottom lining, bulb, finial
  ell(c, cx, shTopY, shTopHalf, h * 0.016); c.fillStyle = shade(shadeTop, 0.92); c.fill();
  ell(c, cx, shTopY, shTopHalf * 0.8, h * 0.010); c.fillStyle = 'rgba(255,248,226,0.9)'; c.fill();
  c.strokeStyle = shade(shadeBot, 0.82); c.lineWidth = 4;
  c.beginPath(); c.moveTo(cx - shHalf, shBotY - 2);
  c.quadraticCurveTo(cx, shBotY + h * 0.018, cx + shHalf, shBotY - 2); c.stroke();
  ell(c, cx, shBotY, shHalf * 0.96, h * 0.030); c.fillStyle = big ? '#ffe9bd' : '#fff3d6'; c.fill();
  const bulb = c.createRadialGradient(cx, shBotY - h * 0.018, 2, cx, shBotY - h * 0.018, big ? 20 : 17);
  bulb.addColorStop(0, '#fffdf4'); bulb.addColorStop(0.55, '#fff3d6'); bulb.addColorStop(1, 'rgba(255,227,174,0.25)');
  circ(c, cx, shBotY - h * 0.018, big ? 15 : 13); c.fillStyle = bulb; c.fill();
  circ(c, cx, shTopY - h * 0.004, big ? 5 : 4.2); c.fillStyle = big ? '#c9a24d' : shade(metal, 1.2); c.fill();
  // beaded pull chain with a teardrop pull
  const chainX = cx + shHalf * (big ? 0.84 : 0.80);
  for (let i = 0; i < 7; i++) {
    circ(c, chainX, shBotY + 4 + i * h * 0.019, 3.2);
    c.fillStyle = i % 2 ? '#9aa3ae' : '#c7ccd4'; c.fill();
  }
  const py = shBotY + h * 0.155;
  c.fillStyle = grad(c, 0, py - 10, 16, 20, shade(shadeBot, 1.12), shade(shadeBot, 0.85));
  c.beginPath(); c.moveTo(chainX, py - 11);
  c.quadraticCurveTo(chainX + 9, py + 2, chainX, py + 11);
  c.quadraticCurveTo(chainX - 9, py + 2, chainX, py - 11); c.fill();
  circ(c, chainX - 2.5, py - 2, 2.4); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
}
function counterSprite(c, w, h) {
  seatShadow(c, w * .5, h * .975, w * .47, h * .045, .20);
  // front: vertical timber slats with grain, shadow gaps and a brass rail
  c.fillStyle = '#5f4126'; rr(c, w * .03, h * .34, w * .94, h * .62, 14); c.fill();
  const R = rng(71);
  for (let i = 0; i < 14; i++) {
    const sx = w * (.055 + i * .064);
    c.fillStyle = grad(c, sx, h * .36, w * .042, h * .58, i % 2 ? '#96693f' : '#a57548', i % 2 ? '#7c522e' : '#8a5f38');
    rr(c, sx, h * .38, w * .042, h * .54, 8); c.fill();
    c.strokeStyle = 'rgba(80,50,24,0.40)'; c.lineWidth = 2;
    const gx = sx + w * (.012 + R() * .018);
    c.beginPath(); c.moveTo(gx, h * .40);
    c.quadraticCurveTo(gx + (R() - .5) * 6, h * .65, gx + (R() - .5) * 4, h * .90); c.stroke();
    c.fillStyle = 'rgba(255,230,190,0.30)'; c.fillRect(sx + 2.5, h * .40, 2.5, h * .50);
  }
  c.fillStyle = 'rgba(0,0,0,0.22)'; rr(c, w * .03, h * .90, w * .94, h * .06, 10); c.fill();
  c.fillStyle = grad(c, 0, h * .895, w, h * .02, '#e0bc72', '#b8863c');
  rr(c, w * .045, h * .895, w * .91, 5, 2.5); c.fill(); // brass foot rail
  // stone top slab: thick edge, pale surface, faint veins
  c.fillStyle = '#8a7350'; rr(c, 0, h * .27, w, h * .11, 12); c.fill();
  c.fillStyle = 'rgba(60,44,26,0.35)'; rr(c, 0, h * .345, w, 5, 2.5); c.fill();
  c.fillStyle = grad(c, 0, h * .20, w, h * .16, '#f4e8d2', '#dcc7a2');
  rr(c, 0, h * .20, w, h * .11, 12); c.fill();
  c.save(); rr(c, 0, h * .20, w, h * .11, 12); c.clip();
  c.strokeStyle = 'rgba(176,155,120,0.40)'; c.lineWidth = 2.5; c.lineCap = 'round';
  for (const [x1, x2, x3] of [[.04, .26, .48], [.40, .62, .86], [.16, .38, .58]]) {
    c.beginPath(); c.moveTo(w * x1, h * .29);
    c.quadraticCurveTo(w * x2, h * .225, w * x3, h * .275); c.stroke();
  }
  c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(0, h * .20, w, 5);
  c.restore();
  // pastry case: framed glass, shelf line, four distinct bakes on plates
  c.fillStyle = 'rgba(40,26,14,0.18)'; rr(c, w * .06 + 3, h * .03, w * .40, h * .20, 14); c.fill();
  c.fillStyle = 'rgba(214,238,244,0.40)'; rr(c, w * .06, h * .015, w * .40, h * .20, 14); c.fill();
  c.fillStyle = 'rgba(253,250,242,0.85)'; rr(c, w * .075, h * .185, w * .37, 7, 3.5); c.fill(); // shelf
  for (let i = 0; i < 4; i++) {
    const px = w * (.12 + i * .095), py = h * .155;
    ell(c, px, py + 16, 34, 8); c.fillStyle = 'rgba(253,250,242,0.95)'; c.fill();
    ell(c, px, py + 15, 26, 5.5); c.strokeStyle = 'rgba(160,130,90,0.5)'; c.lineWidth = 2.5; c.stroke();
    c.fillStyle = ['#e0a35c', '#c97b4a', '#f0c987', '#b8577a'][i];
    ell(c, px, py, 34, 20); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.28)'; ell(c, px - 10, py - 8, 14, 7, -.4); c.fill();
    c.strokeStyle = 'rgba(120,70,30,0.55)'; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath(); c.arc(px, py - 2, 16, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
    c.beginPath(); c.arc(px, py - 1, 8, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
    if (i === 3) { circ(c, px, py - 14, 6); c.fillStyle = '#8e2f4f'; c.fill(); circ(c, px - 2, py - 16, 2); c.fillStyle = 'rgba(255,255,255,0.8)'; c.fill(); }
  }
  c.fillStyle = 'rgba(255,255,255,0.32)';
  c.beginPath(); c.moveTo(w * .16, h * .02); c.lineTo(w * .25, h * .02); c.lineTo(w * .175, h * .21); c.lineTo(w * .105, h * .21); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(110,150,165,0.9)'; c.lineWidth = 5; rr(c, w * .06, h * .015, w * .40, h * .20, 14); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 2.5; rr(c, w * .06 + 5, h * .015 + 5, w * .40 - 10, h * .20 - 10, 10); c.stroke();
  // (cup stack removed: the cookie jars in counterExtras own this stretch
  // of counter, so the top reads case / jars / menu / plant, uncluttered)
  // menu stand: dark board, brass frame, titled lines with prices
  c.save(); c.translate(w * .74, h * .13); c.rotate(-0.06);
  c.fillStyle = 'rgba(40,26,14,0.25)'; rr(c, -41, -h * .105, 88, h * .23, 8); c.fill();
  c.fillStyle = grad(c, 0, -h * .115, 88, h * .23, '#37443f', '#26312d');
  rr(c, -44, -h * .115, 88, h * .23, 8); c.fill();
  c.strokeStyle = 'rgba(201,162,77,0.85)'; c.lineWidth = 3; rr(c, -44, -h * .115, 88, h * .23, 8); c.stroke();
  c.fillStyle = '#ffd166'; rr(c, -20, -h * .092, 40, 8, 4); c.fill();
  for (let i = 0; i < 4; i++) {
    c.fillStyle = 'rgba(255,240,210,0.92)';
    c.fillRect(-32, -h * .058 + i * h * .042, 44 - (i % 2) * 12, 6.5);
    c.fillStyle = 'rgba(255,209,102,0.95)';
    c.fillRect(20, -h * .058 + i * h * .042, 13, 6.5);
  }
  c.restore();
  // potted plant, kept compact and fully inside the sprite
  c.fillStyle = grad(c, w * .875, h * .08, 44, h * .14, '#37a892', '#257a6c');
  c.beginPath(); c.moveTo(w * .875, h * .10); c.lineTo(w * .875 + 44, h * .10);
  c.lineTo(w * .875 + 38, h * .10 + 38); c.lineTo(w * .875 + 6, h * .10 + 38); c.closePath(); c.fill();
  c.fillStyle = '#2f8f83'; rr(c, w * .875 - 2, h * .10 - 7, 48, 10, 5); c.fill();
  ell(c, w * .875 + 22, h * .10 - 6, 20, 4.5); c.fillStyle = '#4a3220'; c.fill();
  for (let i = -2; i <= 2; i++) {
    ell(c, w * .875 + 22 + i * 11, h * .085 - (2 - Math.abs(i)) * 8, 9, 21, i * .42);
    c.fillStyle = ['#2f8a58', '#3e9e6a', '#57b57e', '#3e9e6a', '#2f8a58'][i + 2]; c.fill();
    ell(c, w * .875 + 22 + i * 11 - 2.5, h * .078 - (2 - Math.abs(i)) * 8, 3.5, 10, i * .42);
    c.fillStyle = 'rgba(255,255,255,0.28)'; c.fill();
  }
}
function counterExtras(c, w, h) {
  // warm bulb string: sagging cable, sockets, glowing bulbs with halos
  c.strokeStyle = 'rgba(60,40,24,0.6)'; c.lineWidth = 3.5; c.lineCap = 'round';
  c.beginPath(); c.moveTo(w * .05, h * .40);
  c.quadraticCurveTo(w * .30, h * .50, w * .55, h * .40);
  c.quadraticCurveTo(w * .78, h * .50, w * .95, h * .40); c.stroke();
  for (let i = 0; i < 13; i++) {
    const t = i / 12, bx = w * (.05 + t * .90);
    const by = h * (.40 + Math.abs(Math.sin(t * Math.PI * 2)) * .055) + 10;
    circ(c, bx, by, 17); c.fillStyle = 'rgba(255,196,96,0.20)'; c.fill();
    c.fillStyle = '#4a3826'; rr(c, bx - 4, by - 15, 8, 9, 3); c.fill();
    circ(c, bx, by, 10.5); c.fillStyle = i % 2 ? '#ffb84d' : '#ffe9b8'; c.fill();
    circ(c, bx, by + 2, 6.5); c.fillStyle = i % 2 ? 'rgba(255,220,150,0.9)' : 'rgba(255,250,230,0.95)'; c.fill();
    circ(c, bx - 3, by - 3.5, 2.8); c.fillStyle = 'rgba(255,255,255,0.95)'; c.fill();
  }
  // cookie jars in the clear stretch between case and menu
  for (const [jx, fill] of [[.485,'#c98d54'],[.54,'#e8b57e']]) {
    seatShadow(c, w * jx + 20, h * .215, 26, 6, .18);
    c.fillStyle = 'rgba(205,232,240,0.50)'; rr(c, w * jx, h * .075, 40, h * .125, 10); c.fill();
    for (let i = 0; i < 5; i++) {
      const cxp = w * jx + 11 + (i % 2) * 18, cyp = h * (.118 + ((i / 2) | 0) * .034);
      circ(c, cxp, cyp, 9.5); c.fillStyle = fill; c.fill();
      c.fillStyle = 'rgba(90,52,26,0.75)';
      circ(c, cxp - 3, cyp - 2, 1.9); c.fill(); circ(c, cxp + 3.5, cyp + 1, 1.9); c.fill(); circ(c, cxp, cyp + 4, 1.7); c.fill();
      circ(c, cxp - 3.5, cyp - 4, 2.6); c.fillStyle = 'rgba(255,240,210,0.55)'; c.fill();
    }
    c.fillStyle = 'rgba(255,255,255,0.40)'; rr(c, w * jx + 5, h * .085, 6, h * .10, 3); c.fill();
    c.fillStyle = grad(c, 0, h * .05, w, h * .03, '#a57548', '#7c522e');
    rr(c, w * jx - 3, h * .058, 46, 14, 7); c.fill();
    circ(c, w * jx + 20, h * .055, 5.5); c.fillStyle = '#8a5f38'; c.fill();
    c.strokeStyle = 'rgba(140,175,190,0.85)'; c.lineWidth = 3.5;
    rr(c, w * jx, h * .075, 40, h * .125, 10); c.stroke();
  }
}
function stoolSprite(c, w, h, color) {
  const cx = w / 2;
  seatShadow(c, cx, h * .985, w * .40, h * .035, .20);
  // splayed wooden legs with grain, plus a centre back leg for depth
  const leg = (x1, x2, tone) => {
    c.strokeStyle = tone; c.lineWidth = 12; c.lineCap = 'round';
    line(c, x1, h * .42, x2, h * .97);
    c.strokeStyle = 'rgba(60,36,18,0.45)'; c.lineWidth = 2.5;
    line(c, x1 + 2, h * .48, x2 + 2, h * .93);
    c.strokeStyle = 'rgba(255,230,190,0.35)'; c.lineWidth = 3;
    line(c, x1 - 3.5, h * .46, x2 - 3.5, h * .94);
  };
  leg(cx, cx, '#5f4126');
  leg(cx - w * .20, cx - w * .30, '#7c522e');
  leg(cx + w * .20, cx + w * .30, '#6e4a2c');
  // side stretchers
  c.strokeStyle = 'rgba(110,74,44,0.85)'; c.lineWidth = 7; c.lineCap = 'round';
  line(c, cx - w * .27, h * .78, cx + w * .27, h * .78);
  c.strokeStyle = 'rgba(255,230,190,0.35)'; c.lineWidth = 2.5;
  line(c, cx - w * .27, h * .77, cx + w * .27, h * .77);
  // round cushion: deep side wall, crowned top, piping, weave, dimple
  c.fillStyle = shade(color, 0.74); ell(c, cx, h * .405, w * .40, h * .15); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.16)';
  c.beginPath(); c.ellipse(cx, h * .405, w * .40, h * .15, 0, Math.PI * .12, Math.PI * .88); c.fill();
  c.fillStyle = grad(c, 0, h * .16, w, h * .3, shade(color, 1.18), color);
  ell(c, cx, h * .34, w * .40, h * .16); c.fill();
  c.save(); ell(c, cx, h * .34, w * .40, h * .16); c.clip();
  const R = rng(149);
  for (let i = 0; i < 150; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.08)';
    c.fillRect(cx + (R() - .5) * w * .76, h * (.20 + R() * .28), 3.5, 2);
  }
  c.fillStyle = 'rgba(255,255,255,0.20)'; ell(c, cx - w * .13, h * .285, w * .17, h * .05); c.fill();
  c.restore();
  c.strokeStyle = 'rgba(255,255,255,0.42)'; c.lineWidth = 3.5; c.setLineDash([7, 6]);
  ell(c, cx, h * .34, w * .345, h * .135); c.stroke(); c.setLineDash([]);
  c.strokeStyle = 'rgba(0,0,0,0.14)'; c.lineWidth = 3;
  ell(c, cx, h * .34, w * .30, h * .115); c.stroke();
  circ(c, cx, h * .34, 8); c.fillStyle = shade(color, 0.72); c.fill();
  circ(c, cx - 2, h * .34 - 2, 3); c.fillStyle = 'rgba(255,255,255,0.5)'; c.fill();
  // brass foot ring with a lit arc
  c.strokeStyle = '#a87c34'; c.lineWidth = 8;
  ell(c, cx, h * .805, w * .265, h * .042); c.stroke();
  c.strokeStyle = '#c9a24d'; c.lineWidth = 6;
  ell(c, cx, h * .80, w * .265, h * .042); c.stroke();
  c.strokeStyle = 'rgba(255,240,200,0.85)'; c.lineWidth = 3;
  c.beginPath(); c.ellipse(cx, h * .80, w * .265, h * .042, 0, Math.PI * 1.08, Math.PI * 1.72); c.stroke();
}
function partitionSprite(c, w, h) {
  // Interior glass partition, not a window: slim bronze posts, frosted
  // eye-level band, blurred room shapes behind clear glass, a sliding
  // panel with a brass pull, floor track and a planted trough.
  const top = 12, bot = h - 58, left = 14, right = w - 14;
  c.fillStyle = 'rgba(45,32,20,0.16)'; rr(c, left + 5, top + 7, right - left, bot - top, 10); c.fill();
  // glass field
  const g = c.createLinearGradient(0, top, w, bot);
  g.addColorStop(0, 'rgba(224,240,236,0.97)');
  g.addColorStop(0.55, 'rgba(196,224,218,0.96)');
  g.addColorStop(1, 'rgba(178,210,205,0.97)');
  c.fillStyle = g; rr(c, left, top, right - left, bot - top, 9); c.fill();
  c.save(); rr(c, left, top, right - left, bot - top, 9); c.clip();
  // blurred interior behind the glass: shelving block, doorway glow,
  // a plant mass - all soft and desaturated, no sky anywhere
  c.fillStyle = 'rgba(122,102,78,0.20)'; rr(c, w * 0.10, h * 0.20, w * 0.20, h * 0.42, 8); c.fill();
  c.fillStyle = 'rgba(255,240,205,0.30)'; rr(c, w * 0.66, h * 0.14, w * 0.17, h * 0.52, 8); c.fill();
  c.fillStyle = 'rgba(84,130,96,0.22)';
  for (let i = 0; i < 7; i++) { circ(c, w * (0.40 + (i % 3) * 0.055), h * (0.52 + ((i / 3) | 0) * 0.09), 17); c.fill(); }
  c.fillStyle = 'rgba(90,110,120,0.14)'; rr(c, w * 0.08, h * 0.66, w * 0.84, h * 0.10, 8); c.fill();
  // frosted band at eye level with fine etched lines and dot matrix
  const fbY = h * 0.30, fbH = h * 0.30;
  const fg = c.createLinearGradient(0, fbY, 0, fbY + fbH);
  fg.addColorStop(0, 'rgba(246,250,247,0.88)');
  fg.addColorStop(0.5, 'rgba(233,244,240,0.94)');
  fg.addColorStop(1, 'rgba(246,250,247,0.88)');
  c.fillStyle = fg; c.fillRect(left, fbY, right - left, fbH);
  c.strokeStyle = 'rgba(140,175,168,0.45)'; c.lineWidth = 2;
  line(c, left, fbY + 3, right, fbY + 3); line(c, left, fbY + fbH - 3, right, fbY + fbH - 3);
  c.fillStyle = 'rgba(120,160,152,0.28)';
  for (let x = left + 16; x < right - 8; x += 17)
    for (let y = fbY + 15; y < fbY + fbH - 8; y += 15) { circ(c, x, y, 2.1); c.fill(); }
  glassSheen(c, left, top, right - left, bot - top, 0.20);
  c.restore();
  // frame: outer posts, two mullions, transom rail above the frost band
  const post = (x, pw) => {
    c.fillStyle = grad(c, 0, top, pw, bot - top, '#6e5638', '#4a3823');
    rr(c, x, top, pw, bot - top, 5); c.fill();
    c.fillStyle = 'rgba(255,232,190,0.35)'; c.fillRect(x + 2, top + 4, 2.5, bot - top - 8);
  };
  post(left, 11); post(right - 11, 11);
  post(left + (right - left) / 3 - 4, 8); post(left + (right - left) * 2 / 3 - 4, 8);
  c.fillStyle = grad(c, 0, top, w, 11, '#6e5638', '#4a3823'); rr(c, left, top, right - left, 11, 5); c.fill();
  c.fillStyle = '#c9a24d'; c.fillRect(left, top + 11, right - left, 2.5);
  c.fillStyle = '#57432b'; rr(c, left, bot - 10, right - left, 10, 5); c.fill();
  // sliding panel (right third): its own slim frame, offset shadow,
  // vertical brass pull handle, rollers on the bottom track
  const sx = left + (right - left) * 2 / 3 + 5, sw = (right - left) / 3 - 14;
  c.strokeStyle = 'rgba(74,56,35,0.85)'; c.lineWidth = 6; rr(c, sx, top + 16, sw, bot - top - 30, 7); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 2; rr(c, sx + 4, top + 20, sw - 8, bot - top - 38, 5); c.stroke();
  const hx = sx + 13;
  c.strokeStyle = 'rgba(60,44,26,0.45)'; c.lineWidth = 9; c.lineCap = 'round';
  line(c, hx + 2, h * 0.34 + 3, hx + 2, h * 0.58 + 3);
  c.strokeStyle = '#c9a24d'; c.lineWidth = 7;
  line(c, hx, h * 0.34, hx, h * 0.58);
  c.strokeStyle = 'rgba(255,244,214,0.8)'; c.lineWidth = 2.5;
  line(c, hx - 1.5, h * 0.35, hx - 1.5, h * 0.57);
  for (const mx of [sx + 10, sx + sw - 10]) {
    circ(c, mx, bot - 4, 6); c.fillStyle = '#33302a'; c.fill();
    circ(c, mx, bot - 4, 2.6); c.fillStyle = '#c9a24d'; c.fill();
  }
  // floor track the panel runs in
  c.fillStyle = '#8d8578'; rr(c, 8, bot + 2, w - 16, 7, 3.5); c.fill();
  c.fillStyle = 'rgba(60,54,44,0.55)'; c.fillRect(14, bot + 4.5, w - 28, 2);
  // stone planter trough with layered natural foliage
  c.fillStyle = grad(c, 0, h - 50, w, 44, '#b3a893', '#8d8578'); rr(c, 8, h - 50, w - 16, 42, 10); c.fill();
  c.fillStyle = '#c6bba6'; rr(c, 8, h - 50, w - 16, 12, 7); c.fill();
  c.strokeStyle = 'rgba(90,82,68,0.35)'; c.lineWidth = 2.5;
  for (let i = 1; i < 4; i++) line(c, 8 + i * (w - 16) / 4, h - 36, 8 + i * (w - 16) / 4, h - 12);
  ell(c, w / 2, h - 45, w * 0.44, 8); c.fillStyle = '#3d2a1c'; c.fill();
  const R = rng(67);
  const leaf = (x, y, len, ang, col) => {
    c.save(); c.translate(x, y); c.rotate(ang); c.fillStyle = col;
    c.beginPath(); c.moveTo(0, 0);
    c.quadraticCurveTo(len * 0.38, -len * 0.45, 0, -len);
    c.quadraticCurveTo(-len * 0.38, -len * 0.45, 0, 0); c.fill();
    c.strokeStyle = 'rgba(255,255,240,0.35)'; c.lineWidth = 1.8;
    c.beginPath(); c.moveTo(0, -len * 0.08); c.quadraticCurveTo(len * 0.06, -len * 0.5, 0, -len * 0.9); c.stroke();
    c.restore();
  };
  const cols = ['#1f5c3d', '#2a7048', '#357f52', '#43945f', '#57a86b'];
  for (let layer = 0; layer < 3; layer++) {
    const n = 26 - layer * 5;
    for (let i = 0; i < n; i++) {
      const fx = w * (0.09 + (i + R() * 0.8) / n * 0.82);
      const len = 21 + R() * 22 - layer * 4;
      const sway = (fx - w / 2) / w * 0.9 + (R() - 0.5) * 0.55;
      leaf(fx, h - 44 + layer * 3, len, sway, cols[Math.min(4, layer + ((R() * 2) | 0))]);
    }
  }
  // a few leaves trailing over the trough front
  for (const fx of [0.20, 0.47, 0.78])
    leaf(w * fx, h - 40, 20, Math.PI + (fx - 0.5) * 0.7, '#357f52');
}
// Rectangular rug with real fringe in the side margins, a dotted
// guard band inside the accent border, double-ruled medallions placed
// symmetrically about the field centre, corner motifs aligned to the
// inner frame, and fine pile flecks. Deep base keeps floor contrast.
function rugSprite(c, w, h, base, accent) {
  const bx = 15, by = 6, bw = w - 30, bh = h - 16, fh = bh - 5;
  const cy = by + fh / 2;
  c.fillStyle = 'rgba(30,18,12,0.35)'; rr(c, bx - 2, by + 9, bw + 4, bh - 4, 22); c.fill();
  c.fillStyle = shade(base, 0.6); rr(c, bx, by + 5, bw, fh, 20); c.fill(); // dark edge
  c.fillStyle = grad(c, bx, by, bw, fh, shade(base, 1.06), shade(base, 0.93));
  rr(c, bx, by, bw, fh, 20); c.fill();
  c.save(); rr(c, bx, by, bw, fh, 20); c.clip();
  floorAO(c, w, h, 1234, 190, 'rgba(255,255,255,0.045)', 'rgba(0,0,0,0.06)', 2.4);
  c.restore();
  // border: outer hairline, accent band with guard dots, inner hairline
  c.strokeStyle = accent; c.globalAlpha = 0.55; c.lineWidth = 2;
  rr(c, bx + 6, by + 5, bw - 12, fh - 10, 17); c.stroke();
  c.globalAlpha = 1; c.lineWidth = 9;
  rr(c, bx + 14, by + 12, bw - 28, fh - 24, 14); c.stroke();
  c.fillStyle = shade(base, 0.72);
  const gx0 = bx + 14, gy0 = by + 12, gx1 = bx + bw - 14, gy1 = by + fh - 12;
  for (let x = gx0 + 14; x < gx1 - 8; x += 26) {
    circ(c, x, gy0, 2.7); c.fill(); circ(c, x, gy1, 2.7); c.fill();
  }
  for (let y = gy0 + 14; y < gy1 - 8; y += 26) {
    circ(c, gx0, y, 2.7); c.fill(); circ(c, gx1, y, 2.7); c.fill();
  }
  c.strokeStyle = 'rgba(255,240,210,0.72)'; c.lineWidth = 2.5;
  rr(c, bx + 25, by + 21, bw - 50, fh - 42, 10); c.stroke();
  // double-ruled diamond medallions, symmetric about the centre
  const dia = (x, y, s, col) => {
    c.save(); c.translate(x, y); c.rotate(Math.PI / 4);
    c.strokeStyle = col; c.lineWidth = 4.5; c.strokeRect(-s, -s, s * 2, s * 2);
    c.globalAlpha = 0.6; c.lineWidth = 2.2;
    c.strokeRect(-s * 0.62, -s * 0.62, s * 1.24, s * 1.24);
    c.globalAlpha = 1; c.fillStyle = col;
    c.fillRect(-s * 0.26, -s * 0.26, s * 0.52, s * 0.52);
    c.restore();
  };
  const ms = Math.min(w, h) * 0.075;
  for (let i = 0; i < 3; i++) for (const sy of [-1, 1])
    dia(bx + bw * (0.24 + i * 0.26), cy + sy * fh * 0.21, ms,
      i % 2 ? accent : 'rgba(255,240,210,0.8)');
  for (const sx of [-1, 1]) for (const sy of [-1, 1])
    dia(bx + bw / 2 + sx * (bw / 2 - 40), cy + sy * (fh / 2 - 36),
      Math.min(w, h) * 0.036, accent);
  // faint dot lattice between the medallions
  c.fillStyle = 'rgba(255,240,210,0.35)';
  for (const fx of [0.37, 0.63]) { circ(c, bx + bw * fx, cy, 3); c.fill(); }
  circ(c, bx + bw / 2, cy, 3); c.fill();
  // fringe: knotted strands in both side margins
  c.strokeStyle = 'rgba(244,227,194,0.92)'; c.lineWidth = 3; c.lineCap = 'round';
  for (let i = 0; i < 18; i++) {
    const fy = by + 10 + i * (fh - 20) / 17, sway = i % 2 ? 2.5 : -2.5;
    line(c, 3, fy + sway, bx + 2, fy);
    line(c, w - 3, fy - sway, w - bx - 2, fy);
    c.fillStyle = shade(base, 0.7);
    circ(c, bx + 1, fy, 2.6); c.fill();
    circ(c, w - bx - 1, fy, 2.6); c.fill();
  }
}
// Clean doorway threshold: a slim brass strip inset in the floor
// with a soft shadow line either side. Mostly transparent so the
// two room floors meet naturally - no carpet strip between rooms.
// `vertical` draws the strip along the other axis for E-W doorways.
// Woven coir threshold mat: checker weave with fibre lines, stitched
// border, brass end caps with screws, three small diamond motifs.
// Still a slim centred strip, so the two room floors meet around it.
function doorMat(c, w, h, vertical = false) {
  c.save();
  if (vertical) { c.translate(w / 2, h / 2); c.rotate(Math.PI / 2); c.translate(-h / 2, -w / 2); const t = w; w = h; h = t; }
  const y0 = h * 0.30, sh = h * 0.40, cy = h / 2;
  c.fillStyle = 'rgba(70,55,40,0.20)'; rr(c, 12, y0 + 5, w - 24, sh, 8); c.fill();
  c.fillStyle = grad(c, 0, y0, w, sh, '#bb905f', '#9d7447');
  rr(c, 10, y0, w - 20, sh, 8); c.fill();
  c.save(); rr(c, 10, y0, w - 20, sh, 8); c.clip();
  const cw = 13, chh = sh / 4;
  for (let j = 0; j < 4; j++) for (let i = 0; i * cw < w; i++) {
    c.fillStyle = (i + j) % 2 ? 'rgba(255,240,210,0.10)' : 'rgba(80,55,30,0.13)';
    c.fillRect(10 + i * cw, y0 + j * chh, cw, chh);
  }
  c.fillStyle = 'rgba(90,60,35,0.10)';
  for (let y = y0 + 4; y < y0 + sh; y += 5) c.fillRect(10, y, w - 20, 1.4);
  c.restore();
  c.strokeStyle = 'rgba(90,60,35,0.55)'; c.lineWidth = 3;
  rr(c, 17, y0 + 5, w - 34, sh - 10, 6); c.stroke();
  c.strokeStyle = 'rgba(255,240,210,0.35)'; c.lineWidth = 1.6;
  rr(c, 22, y0 + 9, w - 44, sh - 18, 5); c.stroke();
  for (const fx of [0.32, 0.5, 0.68]) { // woven diamond motifs
    c.save(); c.translate(w * fx, cy); c.rotate(Math.PI / 4);
    c.strokeStyle = 'rgba(255,240,210,0.55)'; c.lineWidth = 2.4;
    c.strokeRect(-7, -7, 14, 14);
    c.fillStyle = 'rgba(90,60,35,0.5)'; c.fillRect(-2.4, -2.4, 4.8, 4.8);
    c.restore();
  }
  for (const ex of [10, w - 17]) { // brass end caps + screws
    c.fillStyle = grad(c, ex, y0, 7, sh, '#d9b264', '#b08a3e');
    c.fillRect(ex, y0, 7, sh);
    c.fillStyle = 'rgba(255,246,220,0.6)'; c.fillRect(ex + 1, y0, 1.6, sh);
    c.fillStyle = '#6e5326'; circ(c, ex + 3.5, cy, 2.7); c.fill();
    c.strokeStyle = 'rgba(255,246,220,0.7)'; c.lineWidth = 1.3;
    line(c, ex + 1.6, cy, ex + 5.4, cy);
  }
  c.restore();
}
function roundTable(c, w, h) {
  const cx = w / 2;
  seatShadow(c, cx, h * .975, w * .34, h * .045, .20);
  // pedestal: turned column with collars on a disc base
  ell(c, cx, h * .965, w * .26, h * .045); c.fillStyle = '#33261a'; c.fill();
  ell(c, cx, h * .945, w * .26, h * .045); c.fillStyle = grad(c, 0, h * .89, w, h * .1, '#63503a', '#453322'); c.fill();
  c.fillStyle = 'rgba(255,230,190,0.30)'; ell(c, cx - w * .08, h * .93, w * .10, h * .014); c.fill();
  c.fillStyle = grad(c, cx - 14, h * .52, 28, h * .44, '#63503a', '#453322');
  rr(c, cx - 14, h * .55, 28, h * .40, 8); c.fill();
  c.fillStyle = 'rgba(255,230,190,0.30)'; rr(c, cx - 10, h * .57, 5, h * .36, 2.5); c.fill();
  ell(c, cx, h * .63, w * .075, h * .026); c.fillStyle = '#54402c'; c.fill();
  ell(c, cx, h * .86, w * .068, h * .024); c.fill();
  // top: edge thickness under a grained round surface
  c.fillStyle = '#6e4a2c'; ell(c, cx, h * .42, w * .48, h * .30); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.16)';
  c.beginPath(); c.ellipse(cx, h * .42, w * .48, h * .30, 0, Math.PI * .15, Math.PI * .85); c.fill();
  c.fillStyle = grad(c, 0, h * .06, w, h * .6, '#f0cda0', '#d69c5c');
  ell(c, cx, h * .36, w * .48, h * .30); c.fill();
  c.save(); ell(c, cx, h * .36, w * .48, h * .30); c.clip();
  const R = rng(67);
  for (let i = 0; i < 8; i++) { // long grain following the round
    const gy = h * (.14 + i * .062), amp = 2 + R() * 3;
    c.strokeStyle = i % 3 ? 'rgba(150,98,50,0.26)' : 'rgba(120,74,36,0.34)'; c.lineWidth = i % 3 ? 2 : 3;
    c.beginPath(); c.moveTo(w * .04, gy);
    for (let px = w * .04; px <= w * .96; px += w / 6)
      c.quadraticCurveTo(px + w / 12, gy + (R() - .5) * amp * 2, px + w / 6, gy + (R() - .5) * amp);
    c.stroke();
  }
  ell(c, w * .24, h * .52, 10, 5.5); c.strokeStyle = 'rgba(120,74,36,0.45)'; c.lineWidth = 2.5; c.stroke();
  ell(c, w * .24, h * .52, 4.5, 2.6); c.fillStyle = 'rgba(110,66,30,0.55)'; c.fill();
  c.fillStyle = 'rgba(255,246,222,0.18)'; ell(c, cx - w * .14, h * .20, w * .24, h * .09); c.fill();
  c.restore();
  c.strokeStyle = 'rgba(140,90,45,0.42)'; c.lineWidth = 4;
  ell(c, cx, h * .36, w * .425, h * .26); c.stroke();
  c.strokeStyle = 'rgba(255,240,210,0.45)'; c.lineWidth = 2.5;
  ell(c, cx, h * .355, w * .465, h * .288); c.stroke();
  // coffee cup on a saucer with handle and crema
  circ(c, w * .36, h * .305, 23); c.fillStyle = 'rgba(90,58,32,0.30)'; c.fill();
  circ(c, w * .36, h * .30, 21); c.fillStyle = '#fdfaf2'; c.fill();
  circ(c, w * .36, h * .30, 16); c.strokeStyle = 'rgba(160,110,60,0.45)'; c.lineWidth = 2.5; c.stroke();
  c.strokeStyle = '#fdfaf2'; c.lineWidth = 5;
  c.beginPath(); c.arc(w * .36 + 15, h * .30, 7, -1.2, 1.2); c.stroke();
  circ(c, w * .36, h * .30, 13); c.fillStyle = '#6b4226'; c.fill();
  ell(c, w * .36 - 4, h * .295, 6, 3.4); c.fillStyle = 'rgba(232,181,126,0.9)'; c.fill();
  // book with page block, spine and a ribbon marker
  c.save(); c.translate(w * .64, h * .42); c.rotate(.3);
  c.fillStyle = 'rgba(40,26,14,0.26)'; rr(c, -27, -36, 60, 80, 6); c.fill();
  c.fillStyle = grad(c, -30, -40, 60, 80, '#c96a8d', '#a34a6c'); rr(c, -30, -40, 60, 80, 6); c.fill();
  c.fillStyle = '#fdfaf2'; rr(c, -22, -34, 48, 68, 4); c.fill();
  c.strokeStyle = 'rgba(160,130,90,0.5)'; c.lineWidth = 2;
  for (let i = 0; i < 3; i++) line(c, 24, -28 + i * 4, 24, 28 - i * 4);
  c.fillStyle = 'rgba(100,110,130,0.55)';
  for (let i = 0; i < 5; i++) c.fillRect(-15, -24 + i * 11, 32 - (i % 2) * 8, 4.5);
  c.fillStyle = '#e0483e'; c.fillRect(8, 18, 7, 26);
  c.beginPath(); c.moveTo(8, 44); c.lineTo(11.5, 38); c.lineTo(15, 44); c.closePath(); c.fill();
  c.restore();
  // small bud vase: narrow neck, three stems, tiny flower heads
  c.strokeStyle = '#2f8a58'; c.lineWidth = 3.5; c.lineCap = 'round';
  line(c, cx, h * .30, cx - 13, h * .225); line(c, cx, h * .30, cx + 2, h * .21); line(c, cx, h * .30, cx + 15, h * .235);
  c.fillStyle = grad(c, cx - 15, h * .28, 30, h * .1, '#37a892', '#257a6c');
  c.beginPath(); c.moveTo(cx - 7, h * .285); c.lineTo(cx + 7, h * .285);
  c.quadraticCurveTo(cx + 16, h * .325, cx + 11, h * .365);
  c.quadraticCurveTo(cx, h * .385, cx - 11, h * .365);
  c.quadraticCurveTo(cx - 16, h * .325, cx - 7, h * .285); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.4)'; ell(c, cx - 6, h * .325, 3.5, 9); c.fill();
  for (const [fx, fy, col] of [[-15, .215, '#e07856'], [2, .198, '#ffd166'], [17, .225, '#ff9db0']]) {
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      circ(c, cx + fx + Math.cos(a) * 6.5, h * fy + Math.sin(a) * 5.5, 5.5); c.fillStyle = col; c.fill();
    }
    circ(c, cx + fx, h * fy, 3.6); c.fillStyle = '#fff3cf'; c.fill();
  }
  ell(c, cx - 10, h * .265, 4.5, 9, -.7); c.fillStyle = '#3e9e6a'; c.fill();
  ell(c, cx + 11, h * .275, 4.5, 9, .7); c.fill();
  // plate with a segmented croissant
  circ(c, w * .80, h * .625, 27); c.fillStyle = 'rgba(90,58,32,0.28)'; c.fill();
  circ(c, w * .80, h * .62, 26); c.fillStyle = '#fdfaf2'; c.fill();
  circ(c, w * .80, h * .62, 19); c.strokeStyle = 'rgba(160,110,60,0.45)'; c.lineWidth = 3; c.stroke();
  ell(c, w * .80, h * .62, 17, 10.5, 0.4); c.fillStyle = '#e0a35c'; c.fill();
  c.strokeStyle = 'rgba(120,70,30,0.55)'; c.lineWidth = 3.5; c.lineCap = 'round';
  c.beginPath(); c.arc(w * .80, h * .615, 10.5, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
  c.beginPath(); c.arc(w * .80, h * .618, 5.5, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
  ell(c, w * .80 - 6, h * .605, 7, 3.5, .4); c.fillStyle = 'rgba(255,240,210,0.55)'; c.fill();
}
function armchair(c, w, h, color, pillow, leg, throwCol) {
  seatShadow(c, w * .5, h * .975, w * .44, h * .045, .20);
  for (const lx of [w * .12, w * .88 - 14]) {
    c.fillStyle = grad(c, lx, h * .86, 14, h * .14, shade(leg || '#5a3d24', 1.15), leg || '#5a3d24');
    c.beginPath(); c.moveTo(lx, h * .87); c.lineTo(lx + 14, h * .87);
    c.lineTo(lx + 11.5, h * .995); c.lineTo(lx + 2.5, h * .995); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(40,24,12,0.45)'; c.lineWidth = 2; line(c, lx + 7, h * .89, lx + 7, h * .98);
    c.fillStyle = 'rgba(255,230,190,0.35)'; c.fillRect(lx + 2, h * .88, 2.5, h * .10);
  }
  // back shell with weave, then a channel-stitched back cushion
  // (vertical channels replace the old row of buttons that read as a face)
  c.fillStyle = shade(color, 0.76); rr(c, w * .10, h * .12, w * .80, h * .50, 40); c.fill();
  c.fillStyle = grad(c, 0, h * .05, w, h * .6, shade(color, 1.14), color);
  rr(c, w * .10, h * .06, w * .80, h * .50, 40); c.fill();
  c.save(); rr(c, w * .10, h * .06, w * .80, h * .50, 40); c.clip();
  const R = rng(163);
  for (let i = 0; i < 180; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
    c.fillRect(w * (.11 + R() * .78), h * (.07 + R() * .48), 3.5, 2);
  }
  c.restore();
  c.fillStyle = grad(c, 0, h * .13, w, h * .42, shade(color, 1.17), shade(color, 1.02));
  rr(c, w * .24, h * .15, w * .52, h * .38, 30); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.16)'; ell(c, w * .42, h * .215, w * .13, h * .06); c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.15)'; c.lineWidth = 4; rr(c, w * .24, h * .15, w * .52, h * .38, 30); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 2.5;
  rr(c, w * .24 + 7, h * .15 + 7, w * .52 - 14, h * .38 - 14, 24); c.stroke();
  for (const fx of [.375, .5, .625]) { // channel seams with a soft valley shadow
    c.strokeStyle = 'rgba(0,0,0,0.15)'; c.lineWidth = 5; c.lineCap = 'round';
    line(c, w * fx, h * .185, w * fx, h * .495);
    c.strokeStyle = 'rgba(255,255,255,0.30)'; c.lineWidth = 2.5; c.setLineDash([7, 6]);
    line(c, w * fx + 4, h * .19, w * fx + 4, h * .49); c.setLineDash([]);
  }
  // rolled arms
  for (const sgn of [0, 1]) {
    const ax = sgn ? w * .78 : w * .02;
    c.fillStyle = grad(c, ax, h * .34, w * .20, h * .56, shade(color, 1.02), shade(color, 0.86));
    rr(c, ax, h * .36, w * .20, h * .52, 30); c.fill();
    c.fillStyle = shade(color, 1.18); ell(c, ax + w * .10, h * .38, w * .095, h * .065); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.22)'; ell(c, ax + w * .08, h * .355, w * .05, h * .035); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.15)'; c.lineWidth = 3.5;
    rr(c, ax + 7, h * .43, w * .20 - 14, h * .38, 24); c.stroke();
    c.fillStyle = 'rgba(0,0,0,0.13)'; rr(c, ax + (sgn ? 3 : w * .20 - 11), h * .44, 8, h * .36, 4); c.fill();
  }
  // seat cushion: crown, piping, front welt AO
  c.fillStyle = grad(c, 0, h * .54, w, h * .27, shade(color, 1.20), shade(color, 1.05));
  rr(c, w * .22, h * .56, w * .56, h * .24, 22); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.18)'; ell(c, w * .44, h * .615, w * .14, h * .045); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.12)'; rr(c, w * .235, h * .735, w * .53, h * .05, 12); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.30)'; c.lineWidth = 2.5;
  rr(c, w * .22 + 6, h * .56 + 6, w * .56 - 12, h * .24 - 12, 17); c.stroke();
  // base plinth
  c.fillStyle = grad(c, 0, h * .77, w, h * .15, shade(color, 0.92), shade(color, 0.80));
  rr(c, w * .10, h * .79, w * .80, h * .12, 18); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.18)'; rr(c, w * .11, h * .785, w * .78, 6, 3); c.fill();
  // plump pillow tucked left, seat centre stays clear
  c.save(); c.translate(w * .33, h * .47); c.rotate(-.16);
  c.fillStyle = 'rgba(0,0,0,0.20)'; rr(c, -w * .115 + 4, -h * .125 + 6, w * .23, h * .25, w * .07); c.fill();
  c.fillStyle = grad(c, 0, -h * .125, w, h * .25, shade(pillow || '#e07856', 1.14), shade(pillow || '#e07856', 0.94));
  rr(c, -w * .115, -h * .125, w * .23, h * .25, w * .07); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.22)'; ell(c, -w * .03, -h * .05, w * .055, h * .06); c.fill();
  c.strokeStyle = 'rgba(255,240,210,0.65)'; c.lineWidth = 3.5;
  rr(c, -w * .095, -h * .105, w * .19, h * .21, 13); c.stroke();
  c.strokeStyle = 'rgba(0,0,0,0.16)'; c.lineWidth = 2.5; c.lineCap = 'round';
  for (const [px, py] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
    line(c, px * w * .092, py * h * .10, px * w * .055, py * h * .062);
  c.restore();
  // folded throw over the left arm with fold shading and stripes
  c.fillStyle = grad(c, w * .01, h * .36, w * .20, h * .44, shade(throwCol || '#f4e3c2', 1.05), shade(throwCol || '#f4e3c2', 0.92));
  c.beginPath(); c.moveTo(w * .015, h * .44);
  c.quadraticCurveTo(w * .10, h * .36, w * .20, h * .44);
  c.lineTo(w * .19, h * .74); c.quadraticCurveTo(w * .10, h * .80, w * .03, h * .72);
  c.closePath(); c.fill();
  c.fillStyle = 'rgba(120,90,50,0.16)';
  c.beginPath(); c.moveTo(w * .105, h * .40); c.quadraticCurveTo(w * .12, h * .58, w * .11, h * .77);
  c.lineTo(w * .09, h * .765); c.quadraticCurveTo(w * .095, h * .57, w * .085, h * .41); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(184,140,60,0.55)'; c.lineWidth = 5;
  line(c, w * .03, h * .56, w * .195, h * .56);
  line(c, w * .032, h * .66, w * .192, h * .66);
  c.strokeStyle = 'rgba(255,240,210,0.85)'; c.lineWidth = 3.5; c.lineCap = 'round';
  for (let i = 0; i < 4; i++)
    line(c, w * (.055 + i * .04), h * .755, w * (.055 + i * .04), h * .80);
}

/* ---------------- avatars: 8 models x 4 dirs ----------------
   dir: 0 down, 1 up, 2 left, 3 right (right is painted, not mirrored,
   so hair/accessories stay consistent). Feet are drawn by the renderer
   so the walk cycle can step; sprites end at the trouser cuffs. */
const MODELS = [
  { skin: '#f2c49b', hair: '#3a2a20', hairStyle: 'short', top: '#2f8f83', top2: '#25766c', pants: '#3d4a63', accent: '#ffd166' },
  { skin: '#e8b088', hair: '#6b3a24', hairStyle: 'long', top: '#e07856', top2: '#c45f3f', pants: '#5a4a72', accent: '#fff1d6' },
  { skin: '#c98a5e', hair: '#1e1a18', hairStyle: 'curly', top: '#f4b942', top2: '#d99a2b', pants: '#4a5d4f', accent: '#2f3a3a', glasses: true },
  { skin: '#f6d2ac', hair: '#23202a', hairStyle: 'short', top: '#3d5a99', top2: '#2f4678', pants: '#33383f', accent: '#e8eef7', beard: true },
  { skin: '#f2c49b', hair: '#7fc8bc', hairStyle: 'hijab', top: '#b8577a', top2: '#9c4566', pants: '#4a4a68', accent: '#ffe9f0' },
  { skin: '#a96f47', hair: '#17130f', hairStyle: 'cap', top: '#57a773', top2: '#478a5e', pants: '#6b5136', accent: '#e0483e' },
  { skin: '#f6d2ac', hair: '#8a4a2a', hairStyle: 'bun', top: '#7a5fa8', top2: '#644c8c', pants: '#37414f', accent: '#ffd9e2' },
  { skin: '#e8b088', hair: '#cfd4da', hairStyle: 'grey', top: '#e08a3c', top2: '#c2732c', pants: '#4f5a52', accent: '#2f3a3a', glasses: true },
];

function avatarSprite(c, w, h, m, dir) {
  const cx = w / 2;
  const side = dir === 2 || dir === 3;
  const flip = dir === 2 ? -1 : 1; // facing direction for profiles
  const headR = w * 0.30;
  const headY = h * 0.30;
  const bodyY = h * 0.52, bodyH = h * 0.34;
  const bodyW = side ? w * 0.46 : w * 0.62;
  const R = rng(401 + dir * 7 + (m.top.charCodeAt(1) || 0));

  // long hair / hijab drape behind the body, with strand and fold lines
  if (m.hairStyle === 'long' && dir === 0) {
    c.fillStyle = grad(c, 0, headY, w, h * .5, shade(m.hair, 1.08), shade(m.hair, 0.82));
    rr(c, cx - headR * 1.12, headY - headR * .6, headR * 2.24, h * .46, headR * .8); c.fill();
    c.strokeStyle = 'rgba(255,230,205,0.30)'; c.lineWidth = 3; c.lineCap = 'round';
    for (const fx of [-.85, -.45, .45, .85]) {
      c.beginPath(); c.moveTo(cx + fx * headR, headY + headR * .2);
      c.quadraticCurveTo(cx + fx * headR * 1.08, headY + h * .22, cx + fx * headR * .95, headY + h * .40);
      c.stroke();
    }
  }
  if (m.hairStyle === 'hijab' && dir !== 1) {
    c.fillStyle = grad(c, 0, headY, w, h * .46, shade(m.hair, 1.02), shade(m.hair, 0.82));
    rr(c, cx - headR * 1.18, headY - headR * 1.05, headR * 2.36, h * .44, headR * 1.0); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 3; c.lineCap = 'round';
    for (const fx of [-.8, .8]) {
      c.beginPath(); c.moveTo(cx + fx * headR, headY + headR * .5);
      c.quadraticCurveTo(cx + fx * headR * 1.05, headY + h * .18, cx + fx * headR * .9, headY + h * .30);
      c.stroke();
    }
  }

  // legs / trousers: crease line, shaded inner edge, ribbed cuffs
  // (shoes are animated by the renderer; leg length unchanged)
  const leg = (lx, lw) => {
    c.fillStyle = grad(c, lx, bodyY, lw, h * .16, shade(m.pants, 1.10), shade(m.pants, 0.88));
    rr(c, lx, bodyY + bodyH - 8, lw, h * .155, 11); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = 2.5; c.lineCap = 'round';
    line(c, lx + lw / 2, bodyY + bodyH + 2, lx + lw / 2, bodyY + bodyH + h * .10);
    c.fillStyle = 'rgba(255,255,255,0.20)';
    rr(c, lx, bodyY + bodyH + h * .105, lw, 9, 4); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.20)'; c.lineWidth = 2;
    line(c, lx + 3, bodyY + bodyH + h * .105 + 4.5, lx + lw - 3, bodyY + bodyH + h * .105 + 4.5);
  };
  if (side) leg(cx - w * .13, w * .26);
  else { leg(cx - w * .20, w * .17); leg(cx + w * .03, w * .17); }

  // arms: shaded sleeves, cuff band, hand with thumb and knuckle line
  const arm = (ax, ay, len, ang) => {
    c.save(); c.translate(ax, ay); c.rotate(ang);
    c.fillStyle = grad(c, -w * .075, 0, w * .15, len, shade(m.top2, 1.12), shade(m.top2, 0.88));
    rr(c, -w * .075, 0, w * .15, len, w * .07); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.22)'; rr(c, -w * .075, len * .30, w * .045, len * .55, 5); c.fill();
    c.fillStyle = m.accent; rr(c, -w * .078, len - 9, w * .156, 10, 5); c.fill();
    circ(c, 0, len + 7, w * .066); c.fillStyle = m.skin; c.fill();
    circ(c, w * .048, len + 2, w * .030); c.fill();
    c.strokeStyle = 'rgba(140,90,60,0.5)'; c.lineWidth = 2;
    c.beginPath(); c.arc(0, len + 7, w * .042, Math.PI * .25, Math.PI * .75); c.stroke();
    c.restore();
  };
  if (side) arm(cx - flip * w * .05, bodyY + h * .045, h * .24, flip * 0.10);
  else {
    arm(cx - bodyW / 2 - w * .015, bodyY + h * .04, h * .235, 0.13);
    arm(cx + bodyW / 2 + w * .015, bodyY + h * .04, h * .235, -0.13);
  }

  // torso: gradient, side shading, hem band with stitching
  c.fillStyle = grad(c, 0, bodyY, w, bodyH, shade(m.top, 1.14), shade(m.top, 0.94));
  rr(c, cx - bodyW / 2, bodyY, bodyW, bodyH, w * .16); c.fill();
  c.save(); rr(c, cx - bodyW / 2, bodyY, bodyW, bodyH, w * .16); c.clip();
  const torsoShade = c.createLinearGradient(cx - bodyW / 2, 0, cx + bodyW / 2, 0);
  torsoShade.addColorStop(0, 'rgba(255,255,255,0.20)'); torsoShade.addColorStop(.4, 'rgba(255,255,255,0)');
  torsoShade.addColorStop(1, 'rgba(0,0,0,0.20)');
  c.fillStyle = torsoShade; c.fillRect(cx - bodyW / 2, bodyY, bodyW, bodyH);
  for (let i = 0; i < 60; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
    c.fillRect(cx - bodyW / 2 + R() * bodyW, bodyY + R() * bodyH, 3, 3);
  }
  c.restore();
  c.fillStyle = m.top2; rr(c, cx - bodyW / 2, bodyY + bodyH - h * .045, bodyW, h * .045, 10); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 2; c.setLineDash([5, 4]);
  line(c, cx - bodyW / 2 + 7, bodyY + bodyH - h * .045 + 5, cx + bodyW / 2 - 7, bodyY + bodyH - h * .045 + 5);
  c.setLineDash([]);
  if (dir === 1) { // backpack: shaded shell, flap, zip, front pocket, straps
    const bw2 = bodyW * .68, bx = cx - bw2 / 2, by = bodyY + h * .05, bh2 = bodyH * .68;
    c.fillStyle = 'rgba(0,0,0,0.28)'; rr(c, bx + 3, by + 4, bw2, bh2, 18); c.fill();
    c.fillStyle = grad(c, 0, by, w, bh2, shade(m.accent, 1.12), shade(m.accent, 0.88));
    rr(c, bx, by, bw2, bh2, 18); c.fill();
    c.save(); rr(c, bx, by, bw2, bh2, 18); c.clip();
    const packShade = c.createLinearGradient(bx, 0, bx + bw2, 0);
    packShade.addColorStop(0, 'rgba(255,255,255,0.22)'); packShade.addColorStop(.45, 'rgba(255,255,255,0)');
    packShade.addColorStop(1, 'rgba(0,0,0,0.22)');
    c.fillStyle = packShade; c.fillRect(bx, by, bw2, bh2);
    c.restore();
    c.fillStyle = 'rgba(0,0,0,0.18)'; rr(c, bx, by, bw2, bh2 * .24, 18); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 3;
    c.beginPath(); c.moveTo(bx + 6, by + bh2 * .24);
    c.quadraticCurveTo(cx, by + bh2 * .33, bx + bw2 - 6, by + bh2 * .24); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.65)'; c.lineWidth = 2.5; c.setLineDash([4, 3.5]);
    line(c, bx + 9, by + bh2 * .30, bx + bw2 - 9, by + bh2 * .30); c.setLineDash([]);
    circ(c, bx + bw2 - 12, by + bh2 * .30, 4); c.fillStyle = '#c7ccd4'; c.fill();
    c.fillStyle = 'rgba(255,255,255,0.55)'; rr(c, cx - bodyW * .16, bodyY + bodyH * .44, bodyW * .32, bodyH * .21, 11); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = 2.5;
    rr(c, cx - bodyW * .16, bodyY + bodyH * .44, bodyW * .32, bodyH * .21, 11); c.stroke();
    line(c, cx - bodyW * .16 + 6, bodyY + bodyH * .44 + 9, cx + bodyW * .16 - 6, bodyY + bodyH * .44 + 9);
    c.fillStyle = m.top2;
    rr(c, cx - bodyW * .40, bodyY + h * .035, bodyW * .11, bodyH * .34, 8); c.fill();
    rr(c, cx + bodyW * .29, bodyY + h * .035, bodyW * .11, bodyH * .34, 8); c.fill();
    circ(c, cx, by + bh2 * .13, 5); c.fillStyle = 'rgba(255,255,255,0.75)'; c.fill();
  } else if (!side) { // collar, placket with buttons, chest pocket, badge
    c.fillStyle = m.accent;
    c.beginPath(); c.moveTo(cx - w * .11, bodyY + 2); c.lineTo(cx + w * .11, bodyY + 2);
    c.lineTo(cx, bodyY + h * .085); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.20)'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(cx - w * .11, bodyY + 2); c.lineTo(cx, bodyY + h * .085);
    c.lineTo(cx + w * .11, bodyY + 2); c.stroke();
    c.strokeStyle = 'rgba(0,0,0,0.20)'; c.lineWidth = 4; c.lineCap = 'round';
    line(c, cx, bodyY + h * .085, cx, bodyY + bodyH - h * .05);
    for (let i = 0; i < 3; i++) {
      const by = bodyY + h * (.135 + i * .062);
      circ(c, cx, by, 3.1); c.fillStyle = m.accent; c.fill();
      circ(c, cx - 1.4, by - 1.4, 1.5); c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
    }
    c.fillStyle = 'rgba(255,255,255,0.30)';
    rr(c, cx + bodyW * .16, bodyY + bodyH * .38, bodyW * .20, bodyH * .20, 8); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 2.5;
    rr(c, cx + bodyW * .16, bodyY + bodyH * .38, bodyW * .20, bodyH * .20, 8); c.stroke();
    line(c, cx + bodyW * .16, bodyY + bodyH * .44, cx + bodyW * .36, bodyY + bodyH * .44);
    circ(c, cx - bodyW * .26, bodyY + bodyH * .30, 6); c.fillStyle = m.accent; c.fill();
    circ(c, cx - bodyW * .26 - 2, bodyY + bodyH * .30 - 2, 2);
    c.fillStyle = 'rgba(255,255,255,0.8)'; c.fill();
  } else { // profile: shoulder seam, side pocket, hem stitch
    c.strokeStyle = 'rgba(0,0,0,0.20)'; c.lineWidth = 3; c.lineCap = 'round';
    c.beginPath(); c.arc(cx - flip * w * .02, bodyY + h * .075, bodyW * .30,
      flip > 0 ? Math.PI * .55 : Math.PI * -.05, flip > 0 ? Math.PI * 1.05 : Math.PI * .45);
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.30)';
    rr(c, cx + flip * bodyW * .10 - bodyW * .10, bodyY + bodyH * .40, bodyW * .20, bodyH * .20, 8); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 2.5;
    rr(c, cx + flip * bodyW * .10 - bodyW * .10, bodyY + bodyH * .40, bodyW * .20, bodyH * .20, 8); c.stroke();
    circ(c, cx + flip * bodyW * .30, bodyY + bodyH * .24, 5); c.fillStyle = m.accent; c.fill();
  }

  // neck with shadow, ears with inner ear, head with soft top light
  c.fillStyle = shade(m.skin, 0.88); rr(c, cx - w * .07, headY + headR * .62, w * .14, h * .07, 8); c.fill();
  ell(c, cx, headY + headR * .78, w * .075, h * .016); c.fillStyle = 'rgba(120,70,40,0.30)'; c.fill();
  const hx = side ? cx + flip * w * .045 : cx;
  if (!side) {
    for (const s of [-1, 1]) {
      circ(c, cx + s * headR * .98, headY + headR * .12, headR * .20);
      c.fillStyle = m.skin; c.fill();
      circ(c, cx + s * headR * .98, headY + headR * .12, headR * .10);
      c.fillStyle = shade(m.skin, 0.86); c.fill();
    }
  }
  circ(c, hx, headY, headR);
  c.fillStyle = grad(c, 0, headY - headR, w, headR * 2, shade(m.skin, 1.07), shade(m.skin, 0.96)); c.fill();
  ell(c, hx - headR * .32, headY - headR * .44, headR * .40, headR * .28, -0.5);
  c.fillStyle = 'rgba(255,245,230,0.30)'; c.fill();
  if (side) {
    circ(c, hx + flip * headR * .96, headY + headR * .18, headR * .17);
    c.fillStyle = m.skin; c.fill();
    circ(c, hx - flip * headR * .25, headY + headR * .14, headR * .20); c.fill();
    circ(c, hx - flip * headR * .25, headY + headR * .14, headR * .10);
    c.fillStyle = shade(m.skin, 0.86); c.fill();
  }

  // hair / headwear per model, strand highlights in every direction
  const strandArc = (r, a0, a1, alpha, lw) => {
    c.strokeStyle = `rgba(255,238,215,${alpha})`; c.lineWidth = lw; c.lineCap = 'round';
    c.beginPath(); c.arc(hx, headY - headR * .14, headR * r, a0, a1); c.stroke();
  };
  c.fillStyle = m.hair;
  if (dir === 1) {
    if (m.hairStyle === 'hijab') {
      circ(c, hx, headY, headR * 1.06);
      c.fillStyle = grad(c, 0, headY - headR, w, headR * 2.2, shade(m.hair, 1.10), shade(m.hair, 0.86));
      c.fill();
      c.fillStyle = shade(m.hair, 0.88);
      rr(c, hx - headR * 1.05, headY + headR * .2, headR * 2.1, h * .20, headR * .7); c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 2.6; c.lineCap = 'round';
      for (const fx of [-.55, 0, .55]) {
        c.beginPath(); c.moveTo(hx + fx * headR, headY - headR * .55);
        c.quadraticCurveTo(hx + fx * headR * 1.15, headY + h * .10, hx + fx * headR * .95, headY + h * .24);
        c.stroke();
      }
      circ(c, hx, headY - headR * .72, 5); c.fillStyle = m.accent; c.fill();
    } else if (m.hairStyle === 'cap') {
      circ(c, hx, headY, headR); c.fillStyle = m.hair; c.fill();
      strandArc(.78, Math.PI * 1.2, Math.PI * 1.7, .22, headR * .13);
      c.fillStyle = grad(c, 0, headY - headR * 1.1, w, headR, shade(m.accent, 1.15), m.accent);
      c.beginPath(); c.arc(hx, headY - headR * .08, headR * 1.02, Math.PI, 0); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 2.5;
      for (const fx of [-.5, 0, .5]) {
        c.beginPath(); c.moveTo(hx + fx * headR, headY - headR * 1.02);
        c.quadraticCurveTo(hx + fx * headR * 1.25, headY - headR * .55, hx + fx * headR * 1.9, headY - headR * .10);
        c.stroke();
      }
      c.fillStyle = shade(m.accent, 0.82);
      rr(c, hx - headR * 1.02, headY - headR * .16, headR * 2.04, headR * .22, 10); c.fill();
      rr(c, hx - headR * .30, headY - headR * .10, headR * .60, headR * .13, 6);
      c.fillStyle = shade(m.accent, 0.66); c.fill();
      circ(c, hx, headY - headR * 1.10, headR * .15); c.fillStyle = shade(m.accent, 0.85); c.fill();
    } else {
      circ(c, hx, headY - headR * .06, headR * 1.02);
      c.fillStyle = grad(c, 0, headY - headR * 1.1, w, headR * 2.1, shade(m.hair, 1.14), shade(m.hair, 0.86));
      c.fill();
      strandArc(.74, Math.PI * 1.12, Math.PI * 1.66, .30, headR * .15);
      strandArc(.55, Math.PI * 1.25, Math.PI * 1.75, .18, headR * .10);
      if (m.hairStyle === 'long') {
        c.fillStyle = grad(c, 0, headY, w, h * .3, shade(m.hair, 1.02), shade(m.hair, 0.80));
        rr(c, hx - headR * 1.05, headY, headR * 2.1, h * .30, headR * .8); c.fill();
        c.strokeStyle = 'rgba(255,230,205,0.30)'; c.lineWidth = 3; c.lineCap = 'round';
        for (const fx of [-.7, -.3, .3, .7]) {
          c.beginPath(); c.moveTo(hx + fx * headR, headY + headR * .3);
          c.quadraticCurveTo(hx + fx * headR * 1.05, headY + h * .16, hx + fx * headR * .92, headY + h * .28);
          c.stroke();
        }
      }
      if (m.hairStyle === 'bun') {
        circ(c, hx, headY - headR * 1.04, headR * .43);
        c.fillStyle = grad(c, 0, headY - headR * 1.47, w, headR * .86, shade(m.hair, 1.16), shade(m.hair, 0.88));
        c.fill();
        c.strokeStyle = 'rgba(255,238,215,0.4)'; c.lineWidth = 2.8; c.lineCap = 'round';
        c.beginPath(); c.arc(hx, headY - headR * 1.04, headR * .28, Math.PI * .3, Math.PI * 1.6); c.stroke();
        circ(c, hx + headR * .34, headY - headR * 1.20, headR * .14);
        c.fillStyle = m.accent; c.fill();
      }
      if (m.hairStyle === 'curly') {
        for (let i = 0; i < 8; i++) {
          const a = i / 8 * Math.PI * 2;
          circ(c, hx + Math.cos(a) * headR * .84, headY - headR * .06 + Math.sin(a) * headR * .84, headR * .35);
          c.fillStyle = shade(m.hair, 1.02 + (i % 3) * .07); c.fill();
          circ(c, hx + Math.cos(a) * headR * .84 - 4, headY - headR * .06 + Math.sin(a) * headR * .84 - 5, headR * .11);
          c.fillStyle = 'rgba(255,238,215,0.18)'; c.fill();
        }
      }
      if (m.hairStyle === 'grey') {
        c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 3; c.lineCap = 'round';
        for (let i = 0; i < 3; i++) {
          c.beginPath(); c.arc(hx, headY - headR * .16, headR * (.5 + i * .17),
            Math.PI * (1.15 + i * .05), Math.PI * (1.85 - i * .05)); c.stroke();
        }
      }
    }
  } else if (m.hairStyle === 'hijab') {
    c.beginPath(); c.arc(hx, headY, headR * 1.07, 0, Math.PI * 2);
    c.arc(hx, headY + headR * .10, headR * .80, 0, Math.PI * 2, true);
    c.fillStyle = grad(c, 0, headY - headR * 1.1, w, headR * 2.2, shade(m.hair, 1.12), shade(m.hair, 0.88));
    c.fill();
    c.strokeStyle = shade(m.hair, 1.16); c.lineWidth = headR * .17; c.lineCap = 'round';
    c.beginPath(); c.arc(hx, headY - headR * .10, headR * .94, Math.PI * 1.08, Math.PI * 1.92); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 2.8;
    c.beginPath(); c.arc(hx, headY + headR * .10, headR * .82, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
    if (!side) {
      circ(c, hx + headR * .82, headY - headR * .55, 5.5); c.fillStyle = m.accent; c.fill();
      circ(c, hx + headR * .82 - 1.6, headY - headR * .55 - 1.6, 1.8);
      c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
    }
  } else if (m.hairStyle === 'cap') {
    c.fillStyle = m.hair;
    c.beginPath(); c.arc(hx, headY - headR * .28, headR * .98, Math.PI * .95, Math.PI * 2.05);
    c.closePath(); c.fill();
    c.fillStyle = grad(c, 0, headY - headR * 1.25, w, headR, shade(m.accent, 1.16), m.accent);
    c.beginPath(); c.arc(hx, headY - headR * .22, headR * 1.0, Math.PI, 0); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 2.5;
    for (const fx of (side ? [-.45, .1] : [-.55, 0, .55])) {
      c.beginPath(); c.moveTo(hx + fx * headR * .4, headY - headR * 1.18);
      c.quadraticCurveTo(hx + fx * headR * 1.2, headY - headR * .72, hx + fx * headR * 1.75, headY - headR * .24);
      c.stroke();
    }
    c.fillStyle = shade(m.accent, 0.80);
    if (side) { ell(c, hx + flip * headR * 1.05, headY - headR * .28, headR * .55, headR * .15); c.fill(); }
    else { ell(c, hx, headY - headR * .28, headR * 1.02, headR * .19); c.fill(); }
    c.fillStyle = shade(m.accent, 1.08);
    if (side) { ell(c, hx + flip * headR * 1.05, headY - headR * .33, headR * .55, headR * .14); c.fill(); }
    else { ell(c, hx, headY - headR * .33, headR * 1.02, headR * .18); c.fill(); }
    c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 2; c.setLineDash([4, 3.5]);
    if (side) { ell(c, hx + flip * headR * 1.05, headY - headR * .33, headR * .44, headR * .10); c.stroke(); }
    else { ell(c, hx, headY - headR * .33, headR * .90, headR * .13); c.stroke(); }
    c.setLineDash([]);
    circ(c, hx, headY - headR * 1.22, headR * .15); c.fillStyle = shade(m.accent, 0.85); c.fill();
    circ(c, hx - 2, headY - headR * 1.22 - 2, 1.8); c.fillStyle = 'rgba(255,255,255,0.8)'; c.fill();
  } else if (m.hairStyle === 'curly') {
    for (let i = 0; i < 8; i++) {
      const a = Math.PI + i / 7 * Math.PI;
      const px2 = hx + Math.cos(a) * headR * .84, py = headY + Math.sin(a) * headR * .78 - headR * .10;
      circ(c, px2, py, headR * .36); c.fillStyle = shade(m.hair, 1.0 + (i % 3) * .08); c.fill();
      circ(c, px2 - 4, py - 5, headR * .12); c.fillStyle = 'rgba(255,238,215,0.38)'; c.fill();
    }
    circ(c, hx, headY - headR * .78, headR * .42); c.fillStyle = shade(m.hair, 1.08); c.fill();
    circ(c, hx - 5, headY - headR * .88, headR * .13);
    c.fillStyle = 'rgba(255,238,215,0.4)'; c.fill();
  } else if (m.hairStyle === 'bun') {
    circ(c, hx, headY - headR * 1.04, headR * .44);
    c.fillStyle = grad(c, 0, headY - headR * 1.48, w, headR * .88, shade(m.hair, 1.16), shade(m.hair, 0.88));
    c.fill();
    c.strokeStyle = 'rgba(255,238,215,0.42)'; c.lineWidth = 2.8; c.lineCap = 'round';
    c.beginPath(); c.arc(hx, headY - headR * 1.04, headR * .29, Math.PI * .3, Math.PI * 1.6); c.stroke();
    c.fillStyle = grad(c, 0, headY - headR * 1.2, w, headR, shade(m.hair, 1.12), shade(m.hair, 0.90));
    c.beginPath(); c.arc(hx, headY - headR * .16, headR * 1.0, Math.PI * 1.02, Math.PI * 1.98);
    c.quadraticCurveTo(hx, headY - headR * .52, hx - headR, headY - headR * .16);
    c.closePath(); c.fill();
    strandArc(.72, Math.PI * 1.15, Math.PI * 1.65, .32, headR * .11);
    circ(c, hx + headR * .55, headY - headR * .88, headR * .15); c.fillStyle = m.accent; c.fill();
    circ(c, hx + headR * .55 - 1.6, headY - headR * .88 - 1.6, 1.8);
    c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
  } else if (m.hairStyle === 'long') {
    if (side) {
      c.fillStyle = grad(c, 0, headY, w, h * .36, shade(m.hair, 1.04), shade(m.hair, 0.80));
      rr(c, hx - flip * headR * 1.05, headY - headR * .5, headR * .62, h * .34, headR * .3); c.fill();
      c.strokeStyle = 'rgba(255,230,205,0.32)'; c.lineWidth = 2.8; c.lineCap = 'round';
      c.beginPath(); c.moveTo(hx - flip * headR * .82, headY);
      c.quadraticCurveTo(hx - flip * headR * .92, headY + h * .16, hx - flip * headR * .80, headY + h * .30);
      c.stroke();
    }
    c.fillStyle = grad(c, 0, headY - headR * 1.2, w, headR, shade(m.hair, 1.12), shade(m.hair, 0.90));
    c.beginPath(); c.arc(hx, headY - headR * .14, headR * 1.02, Math.PI * .98, Math.PI * 2.02);
    c.quadraticCurveTo(hx + headR * .4, headY - headR * .62, hx, headY - headR * .40);
    c.quadraticCurveTo(hx - headR * .5, headY - headR * .66, hx - headR * 1.02, headY - headR * .14);
    c.closePath(); c.fill();
    strandArc(.74, Math.PI * 1.12, Math.PI * 1.68, .32, headR * .12);
    if (!side) {
      c.fillStyle = shade(m.hair, 0.94);
      rr(c, hx - headR * 1.08, headY - headR * .25, headR * .30, h * .24, headR * .14); c.fill();
      rr(c, hx + headR * .78, headY - headR * .25, headR * .30, h * .24, headR * .14); c.fill();
    }
  } else { // short / grey
    c.fillStyle = grad(c, 0, headY - headR * 1.25, w, headR, shade(m.hair, 1.16), shade(m.hair, 0.90));
    c.beginPath(); c.arc(hx, headY - headR * .20, headR * 1.0, Math.PI * 1.0, Math.PI * 2.0);
    c.quadraticCurveTo(hx + headR * .55, headY - headR * .58, hx + headR * .1, headY - headR * .44);
    c.quadraticCurveTo(hx - headR * .6, headY - headR * .62, hx - headR, headY - headR * .20);
    c.closePath(); c.fill();
    strandArc(.72, Math.PI * 1.14, Math.PI * 1.66, m.hairStyle === 'grey' ? .55 : .30, headR * .12);
    strandArc(.52, Math.PI * 1.28, Math.PI * 1.72, .16, headR * .08);
    if (m.hairStyle === 'grey') {
      circ(c, hx - headR * .95, headY - headR * .05, headR * .26); c.fillStyle = m.hair; c.fill();
      circ(c, hx + headR * .95, headY - headR * .05, headR * .26); c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.8)'; c.lineWidth = 2.5; c.lineCap = 'round';
      c.beginPath(); c.arc(hx - headR * .95, headY - headR * .05, headR * .16, Math.PI * 1.1, Math.PI * 1.7); c.stroke();
      c.beginPath(); c.arc(hx + headR * .95, headY - headR * .05, headR * .16, Math.PI * 1.3, Math.PI * 1.9); c.stroke();
    }
  }

  if (dir === 1) return; // no face from behind

  // face: brows, eyes with lashes, nose, cheeks, smile
  const eyeY = headY + headR * .10;
  const browCol = m.hairStyle === 'grey' ? '#9a968e' : shade(m.hair, 0.9);
  c.strokeStyle = browCol; c.globalAlpha = 0.72; c.lineWidth = 3.4; c.lineCap = 'round';
  const brow = (bx) => {
    c.beginPath(); c.moveTo(bx - headR * .14, eyeY - headR * .30);
    c.quadraticCurveTo(bx, eyeY - headR * .40, bx + headR * .14, eyeY - headR * .31);
    c.stroke();
  };
  if (side) brow(hx + flip * headR * .48);
  else for (const s of [-1, 1]) brow(hx + s * headR * .36);
  c.globalAlpha = 1;
  c.fillStyle = '#2c2420';
  if (side) {
    ell(c, hx + flip * headR * .48, eyeY, headR * .085, headR * .13); c.fill();
    circ(c, hx + flip * headR * .51, eyeY - headR * .045, headR * .035);
    c.fillStyle = '#fff'; c.fill();
    c.strokeStyle = '#2c2420'; c.lineWidth = 3; c.lineCap = 'round';
    line(c, hx + flip * headR * .55, eyeY - headR * .10, hx + flip * headR * .63, eyeY - headR * .16);
    c.strokeStyle = '#8a4a3a'; c.lineWidth = 4.5;
    c.beginPath(); c.arc(hx + flip * headR * .58, headY + headR * .40, headR * .15,
      flip > 0 ? 0.25 : Math.PI - 1.05, flip > 0 ? 1.05 : Math.PI - 0.25); c.stroke();
    ell(c, hx + flip * headR * .30, headY + headR * .42, headR * .20, headR * .12);
    c.fillStyle = 'rgba(240,130,120,0.45)'; c.fill();
  } else {
    for (const s of [-1, 1]) {
      ell(c, hx + s * headR * .36, eyeY, headR * .095, headR * .14);
      c.fillStyle = '#2c2420'; c.fill();
      circ(c, hx + s * headR * .36 + headR * .03, eyeY - headR * .05, headR * .04);
      c.fillStyle = '#fff'; c.fill();
      c.strokeStyle = '#2c2420'; c.lineWidth = 3; c.lineCap = 'round';
      line(c, hx + s * headR * .44, eyeY - headR * .10, hx + s * headR * .52, eyeY - headR * .16);
      ell(c, hx + s * headR * .62, headY + headR * .44, headR * .20, headR * .12);
      c.fillStyle = 'rgba(240,130,120,0.40)'; c.fill();
    }
    c.strokeStyle = 'rgba(170,110,80,0.6)'; c.lineWidth = 2.5;
    c.beginPath(); c.arc(hx, headY + headR * .22, headR * .11, Math.PI * .3, Math.PI * .7); c.stroke();
    c.strokeStyle = '#8a4a3a'; c.lineWidth = 5.5;
    c.beginPath(); c.arc(hx, headY + headR * .40, headR * .26, Math.PI * .18, Math.PI * .82); c.stroke();
    c.strokeStyle = 'rgba(190,120,110,0.75)'; c.lineWidth = 3;
    c.beginPath(); c.arc(hx, headY + headR * .50, headR * .15, Math.PI * .25, Math.PI * .75); c.stroke();
  }
  if (m.beard) {
    c.fillStyle = 'rgba(35,32,42,0.90)';
    if (!side) {
      c.beginPath(); c.arc(hx, headY + headR * .28, headR * .82, Math.PI * .12, Math.PI * .88);
      c.quadraticCurveTo(hx, headY + headR * .52, hx - headR * .80, headY + headR * .30);
      c.closePath(); c.fill();
      c.strokeStyle = 'rgba(200,205,220,0.30)'; c.lineWidth = 2.5; c.lineCap = 'round';
      for (let i = 0; i < 4; i++) {
        c.beginPath(); c.arc(hx, headY + headR * .30, headR * (.45 + i * .11),
          Math.PI * (.30 + i * .03), Math.PI * (.70 - i * .03)); c.stroke();
      }
      c.strokeStyle = '#e8b088'; c.lineWidth = 5.5;
      c.beginPath(); c.arc(hx, headY + headR * .52, headR * .20, Math.PI * .2, Math.PI * .8); c.stroke();
    } else {
      c.beginPath();
      c.moveTo(hx + flip * headR * .92, headY + headR * .38);
      c.quadraticCurveTo(hx + flip * headR * .95, headY + headR * .78, hx + flip * headR * .45, headY + headR * .92);
      c.quadraticCurveTo(hx - flip * headR * .10, headY + headR * .88, hx - flip * headR * .05, headY + headR * .55);
      c.quadraticCurveTo(hx + flip * headR * .35, headY + headR * .62, hx + flip * headR * .62, headY + headR * .50);
      c.closePath(); c.fill();
      c.strokeStyle = '#e8b088'; c.lineWidth = 5;
      c.beginPath(); c.arc(hx + flip * headR * .58, headY + headR * .50, headR * .17,
        flip > 0 ? 0.2 : Math.PI - 1.15, flip > 0 ? 1.15 : Math.PI - 0.2); c.stroke();
    }
  }
  if (m.glasses) {
    c.strokeStyle = '#2f3a3a'; c.lineWidth = 5.5;
    const lens = (lx) => {
      circ(c, lx, eyeY, headR * .30); c.stroke();
      c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 3;
      c.beginPath(); c.arc(lx, eyeY, headR * .23, Math.PI * 1.15, Math.PI * 1.5); c.stroke();
      c.strokeStyle = '#2f3a3a'; c.lineWidth = 5.5;
    };
    if (side) {
      lens(hx + flip * headR * .48);
      line(c, hx + flip * headR * .20, eyeY - headR * .08, hx - flip * headR * .28, eyeY - headR * .14);
    } else {
      lens(hx - headR * .36); lens(hx + headR * .36);
      line(c, hx - headR * .06, eyeY - headR * .04, hx + headR * .06, eyeY - headR * .04);
      line(c, hx - headR * .66, eyeY - headR * .06, hx - headR * .92, eyeY - headR * .12);
      line(c, hx + headR * .66, eyeY - headR * .06, hx + headR * .92, eyeY - headR * .12);
    }
  }
}

/* ---------------- small utility sprites ---------------- */
function softDisc(c, w, h) { // white radial, tinted by renderer (shadow/glow)
  const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  // near-gaussian falloff: dense core, long smooth tail, no visible steps
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.97)');
  g.addColorStop(0.36, 'rgba(255,255,255,0.88)');
  g.addColorStop(0.52, 'rgba(255,255,255,0.72)');
  g.addColorStop(0.66, 'rgba(255,255,255,0.52)');
  g.addColorStop(0.78, 'rgba(255,255,255,0.34)');
  g.addColorStop(0.88, 'rgba(255,255,255,0.18)');
  g.addColorStop(0.95, 'rgba(255,255,255,0.07)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
}
function ringSprite(c, w, h) {
  // layered strokes build a soft-edged band: wide faint halo, bright core
  const layers = [
    [0.30, 0.10], [0.24, 0.16], [0.185, 0.26], [0.14, 0.42],
    [0.105, 0.68], [0.078, 0.92], [0.052, 1],
  ];
  for (const [lw, alpha] of layers) {
    c.strokeStyle = `rgba(255,255,255,${alpha})`;
    c.lineWidth = w * lw;
    ell(c, w / 2, h / 2, w * .40, h * .40); c.stroke();
  }
}
function dotSprite(c, w, h) { // status dot: white rim, white core (tinted)
  // soft alpha rim for clean scaling, solid core, small specular
  const g = c.createRadialGradient(w / 2, h / 2, w * .30, w / 2, h / 2, w * .48);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.72, 'rgba(255,255,255,1)');
  g.addColorStop(0.9, 'rgba(255,255,255,0.72)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  circ(c, w / 2, h / 2, w * .48); c.fillStyle = g; c.fill();
  circ(c, w / 2, h / 2, w * .345); c.fillStyle = 'rgba(255,255,255,1)'; c.fill();
  ell(c, w * .40, h * .37, w * .105, w * .075, -0.5);
  c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
}
function roundedWhite(c, w, h) {
  // tinted panel shape: solid core with a 2px alpha-softened edge so
  // scaled quads anti-alias cleanly; footprint and radius unchanged
  const r = Math.min(w, h) * .22;
  c.fillStyle = 'rgba(255,255,255,0.35)';
  rr(c, 1, 1, w - 2, h - 2, r); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.7)';
  rr(c, 1.6, 1.6, w - 3.2, h - 3.2, r); c.fill();
  c.fillStyle = '#ffffff';
  rr(c, 2.2, 2.2, w - 4.4, h - 4.4, r); c.fill();
}
function vignetteSprite(c, w, h) {
  // elliptical, multi-stop falloff: clear centre, gentle warm edge darkening
  c.save();
  c.translate(w / 2, h / 2); c.scale(1, h / w); c.translate(-w / 2, -h / 2);
  const g = c.createRadialGradient(w / 2, h / 2, w * .26, w / 2, h / 2, w * .72);
  g.addColorStop(0, 'rgba(30,18,10,0)');
  g.addColorStop(0.45, 'rgba(30,18,10,0.015)');
  g.addColorStop(0.68, 'rgba(30,18,10,0.06)');
  g.addColorStop(0.82, 'rgba(28,16,9,0.15)');
  g.addColorStop(0.92, 'rgba(26,15,8,0.27)');
  g.addColorStop(1, 'rgba(24,14,8,0.42)');
  c.fillStyle = g; c.fillRect(0, -h * .3, w, h * 1.6);
  c.restore();
  const warm = c.createRadialGradient(w / 2, h * .38, 8, w / 2, h * .38, w * .62);
  warm.addColorStop(0, 'rgba(255,196,120,0.10)');
  warm.addColorStop(0.55, 'rgba(255,196,120,0.045)');
  warm.addColorStop(1, 'rgba(255,196,120,0)');
  c.fillStyle = warm; c.fillRect(0, 0, w, h);
}
// Plaster wall tile: picture rail, brass chair rail with cast shadow,
// double-moulded wainscot panel (lit inner bevel, shaded outer bevel),
// bevelled skirting board. Damask and flecks wrap horizontally, rails
// run full width, so wall runs tile without seams.
function wallFront(c, w, h) {
  c.fillStyle = grad(c, 0, 0, w, h, '#f3e7d3', '#e0cdb0');
  c.fillRect(0, 0, w, h);
  floorAO(c, w, h, 4242, 90, 'rgba(255,252,244,0.05)', 'rgba(150,118,80,0.045)', 2.4);
  // damask sprigs in the upper field, wrapped
  c.fillStyle = 'rgba(180,145,100,0.17)';
  for (let j = 0; j < 2; j++) for (let i = 0; i < 4; i++) {
    const dx = w * ((i + 0.5) / 4 + (j % 2) * 0.125), dy = h * (0.115 + j * 0.085);
    for (const ox of [-w, 0, w]) { ell(c, dx + ox, dy, 5, 8, 0.5); c.fill(); }
  }
  // crown shadow + picture rail
  c.fillStyle = 'rgba(120,90,55,0.16)'; c.fillRect(0, 0, w, 5);
  c.fillStyle = 'rgba(255,250,238,0.6)'; c.fillRect(0, 5, w, 3);
  c.fillStyle = 'rgba(150,118,80,0.38)'; c.fillRect(0, h * 0.055, w, 4);
  c.fillStyle = 'rgba(255,250,238,0.55)'; c.fillRect(0, h * 0.055 + 4, w, 2.5);
  // brass chair rail with highlight and cast shadow
  c.fillStyle = grad(c, 0, h * 0.245, w, 7, '#cfa557', '#a67c3a');
  c.fillRect(0, h * 0.245, w, 7);
  c.fillStyle = 'rgba(255,244,214,0.75)'; c.fillRect(0, h * 0.245, w, 2);
  c.fillStyle = 'rgba(90,64,38,0.20)'; c.fillRect(0, h * 0.245 + 7, w, 5);
  c.fillStyle = 'rgba(90,64,38,0.10)'; c.fillRect(0, h * 0.245 + 12, w, 6);
  // wainscot panel: recessed field, double moulding
  const py = h * 0.335, ph = h * 0.50;
  c.fillStyle = grad(c, 0, py, w, ph, '#ecdcc0', '#e2d0b0');
  rr(c, 20, py, w - 40, ph, 8); c.fill();
  c.strokeStyle = 'rgba(140,105,62,0.5)'; c.lineWidth = 5;
  rr(c, 20, py, w - 40, ph, 8); c.stroke();
  c.strokeStyle = 'rgba(255,250,238,0.65)'; c.lineWidth = 2;
  rr(c, 25, py + 5, w - 50, ph - 10, 6); c.stroke();
  c.strokeStyle = 'rgba(140,105,62,0.34)'; c.lineWidth = 3;
  rr(c, 34, py + 14, w - 68, ph - 28, 6); c.stroke();
  c.strokeStyle = 'rgba(255,250,238,0.4)'; c.lineWidth = 1.6;
  rr(c, 38, py + 18, w - 76, ph - 36, 5); c.stroke();
  // skirting board: bevelled top, groove, shaded foot
  c.fillStyle = grad(c, 0, h - 21, w, 21, '#96754c', '#75582f');
  c.fillRect(0, h - 21, w, 21);
  c.fillStyle = 'rgba(255,240,210,0.55)'; c.fillRect(0, h - 21, w, 3);
  c.fillStyle = 'rgba(60,42,22,0.28)'; c.fillRect(0, h - 9, w, 2.5);
  c.fillStyle = 'rgba(40,28,16,0.35)'; c.fillRect(0, h - 3, w, 3);
}
// Cornice cap: stepped moulding bands, a dentil row on a 16px period
// (divides the tile, so it wraps), brass edge with a shadow beneath.
function wallTop(c, w, h) {
  c.fillStyle = grad(c, 0, 0, w, h, '#fbf3e2', '#ead9ba');
  c.fillRect(0, 0, w, h);
  floorAO(c, w, h, 4343, 42, 'rgba(255,252,244,0.06)', 'rgba(150,118,80,0.05)', 2.2);
  c.fillStyle = 'rgba(255,255,255,0.85)'; c.fillRect(0, 0, w, 5);
  for (const fy of [0.16, 0.62]) { // moulding steps: shade then light
    c.fillStyle = 'rgba(180,150,108,0.32)'; c.fillRect(0, h * fy, w, 4.5);
    c.fillStyle = 'rgba(255,252,244,0.75)'; c.fillRect(0, h * fy + 4.5, w, 3.5);
  }
  // dentils
  const dy = h * 0.34, dh = h * 0.20;
  c.fillStyle = 'rgba(150,118,80,0.22)'; c.fillRect(0, dy - 3, w, 3);
  for (let x = 3; x < w; x += 16) {
    c.fillStyle = grad(c, x, dy, 10, dh, '#f6ead0', '#e3d0aa');
    c.fillRect(x, dy, 10, dh);
    c.fillStyle = 'rgba(255,252,244,0.7)'; c.fillRect(x, dy, 10, 2.5);
    c.fillStyle = 'rgba(140,108,66,0.35)'; c.fillRect(x + 8, dy, 2, dh);
  }
  c.fillStyle = 'rgba(120,92,56,0.28)'; c.fillRect(0, dy + dh, w, 3.5);
  // brass cornice edge + shadow line above it
  c.fillStyle = 'rgba(120,92,56,0.30)'; c.fillRect(0, h - 12, w, 3);
  c.fillStyle = grad(c, 0, h - 9, w, 9, '#d9b264', '#a67c3a');
  c.fillRect(0, h - 9, w, 9);
  c.fillStyle = 'rgba(255,246,220,0.7)'; c.fillRect(0, h - 9, w, 2);
}
function windowSprite(c, w, h) {
  // cream frame with depth, layered sky/hills/foliage, folded curtains
  c.fillStyle = 'rgba(45,32,20,0.18)'; rr(c, 12, 16, w - 14, h - 22, 16); c.fill();
  c.fillStyle = grad(c, 0, 0, w, h, '#fbf3df', '#e8d9ba'); rr(c, 4, 4, w - 8, h - 14, 16); c.fill();
  c.strokeStyle = 'rgba(150,120,80,0.35)'; c.lineWidth = 3; rr(c, 9, 9, w - 18, h - 24, 13); c.stroke();
  const gx = 20, gy = 20, gw = w - 40, gh = h - 46;
  const sky = c.createLinearGradient(0, gy, 0, gy + gh);
  sky.addColorStop(0, '#6fbde8'); sky.addColorStop(0.45, '#a8dcf2');
  sky.addColorStop(0.72, '#dcf0e2'); sky.addColorStop(1, '#cfe8c0');
  c.fillStyle = sky; rr(c, gx, gy, gw, gh, 10); c.fill();
  c.save(); rr(c, gx, gy, gw, gh, 10); c.clip();
  // sun with a soft halo, upper right
  const sun = c.createRadialGradient(w * 0.77, h * 0.25, 6, w * 0.77, h * 0.25, 72);
  sun.addColorStop(0, 'rgba(255,240,190,0.95)');
  sun.addColorStop(0.42, 'rgba(255,226,150,0.55)');
  sun.addColorStop(1, 'rgba(255,226,150,0)');
  c.fillStyle = sun; c.fillRect(w * 0.77 - 76, h * 0.25 - 76, 152, 152);
  circ(c, w * 0.77, h * 0.25, 26); c.fillStyle = '#ffedb5'; c.fill();
  // soft layered clouds with shaded undersides
  const cloud = (cx, cy, s, a) => {
    c.fillStyle = 'rgba(190,215,230,' + (a * 0.55) + ')';
    ell(c, cx, cy + 9 * s, 52 * s, 17 * s); c.fill();
    c.fillStyle = 'rgba(255,255,255,' + a + ')';
    ell(c, cx - 30 * s, cy + 4 * s, 34 * s, 16 * s); c.fill();
    ell(c, cx + 4 * s, cy - 7 * s, 40 * s, 21 * s); c.fill();
    ell(c, cx + 36 * s, cy + 5 * s, 30 * s, 14 * s); c.fill();
    ell(c, cx + 2 * s, cy + 7 * s, 48 * s, 15 * s); c.fill();
  };
  cloud(w * 0.34, h * 0.26, 1.0, 0.92);
  cloud(w * 0.60, h * 0.15, 0.62, 0.75);
  cloud(w * 0.16, h * 0.44, 0.55, 0.6);
  // distant blue-green ridge with a bumpy tree line
  const R = rng(131);
  const ridge = (baseY, amp, col, seed) => {
    const RR = rng(seed);
    c.fillStyle = col; c.beginPath(); c.moveTo(gx - 4, gy + gh + 4);
    c.lineTo(gx - 4, baseY);
    for (let x = gx; x <= gx + gw + 20; x += 20) {
      const y = baseY - Math.sin((x - gx) / gw * Math.PI * 1.6 + seed) * amp - RR() * amp * 0.5;
      c.quadraticCurveTo(x - 10, y - 7 - RR() * 7, x, y);
    }
    c.lineTo(gx + gw + 4, gy + gh + 4); c.closePath(); c.fill();
  };
  ridge(h * 0.70, 20, 'rgba(110,168,150,0.75)', 7);
  ridge(h * 0.79, 17, 'rgba(84,152,104,0.88)', 13);
  // near foliage: many small varied crowns, lit tops, dark bases
  for (let layer = 0; layer < 3; layer++) {
    const n = 30 - layer * 6, baseY = h * (0.90 + layer * 0.045);
    for (let i = 0; i < n; i++) {
      const fx = gx + (i + R() * 0.9) / n * gw;
      const r = 13 + R() * 15 - layer * 2;
      const fy = baseY - R() * h * 0.075;
      circ(c, fx, fy, r);
      c.fillStyle = ['#2f7a4c', '#3e9460', '#57a86b'][Math.min(2, layer + (R() < 0.4 ? 1 : 0))];
      c.fill();
      circ(c, fx - r * 0.3, fy - r * 0.35, r * 0.42);
      c.fillStyle = 'rgba(190,230,170,0.35)'; c.fill();
    }
  }
  // birds, small and distant
  c.strokeStyle = 'rgba(60,80,100,0.65)'; c.lineWidth = 3.5; c.lineCap = 'round';
  for (const [bx, by, bs] of [[0.30, 0.46, 9], [0.42, 0.53, 7], [0.55, 0.43, 6]]) {
    c.beginPath(); c.arc(w * bx - bs, h * by, bs, Math.PI * 1.18, Math.PI * 1.82); c.stroke();
    c.beginPath(); c.arc(w * bx + bs, h * by, bs, Math.PI * 1.18, Math.PI * 1.82); c.stroke();
  }
  glassSheen(c, gx, gy, gw, gh, 0.15);
  c.restore();
  // mullions with a shadow edge, warm light shaft over the glass
  c.fillStyle = 'rgba(120,95,60,0.30)';
  c.fillRect(w / 2 - 4, gy, 14, gh); c.fillRect(gx, h * 0.485 + 3, gw, 12);
  c.fillStyle = '#fbf3df';
  c.fillRect(w / 2 - 7, gy - 2, 14, gh + 4); c.fillRect(gx - 2, h * 0.485, gw + 4, 12);
  c.fillStyle = 'rgba(255,255,255,0.65)'; c.fillRect(w / 2 - 7, gy - 2, 4, gh + 4);
  const shaft = c.createLinearGradient(0, 0, w * 0.4, h);
  shaft.addColorStop(0, 'rgba(255,226,160,0.22)'); shaft.addColorStop(1, 'rgba(255,226,160,0)');
  c.fillStyle = shaft;
  c.beginPath(); c.moveTo(w * 0.34, h * 0.05); c.lineTo(w * 0.86, h * 0.05);
  c.lineTo(w * 0.60, h * 0.94); c.lineTo(w * 0.10, h * 0.94); c.closePath(); c.fill();
  // curtains: gathered fabric, fold shading, wavy hem, brass tieback
  for (const s of [-1, 1]) {
    const edge = w / 2 + s * w * 0.485, inner = w / 2 + s * w * 0.335;
    const tieY = h * 0.58;
    const fabric = c.createLinearGradient(Math.min(edge, inner), 0, Math.max(edge, inner), 0);
    fabric.addColorStop(0, s < 0 ? '#c45f3f' : '#e8835f');
    fabric.addColorStop(0.5, '#e8835f');
    fabric.addColorStop(1, s < 0 ? '#eda07c' : '#c45f3f');
    c.fillStyle = fabric;
    c.beginPath();
    c.moveTo(edge, h * 0.03);
    c.quadraticCurveTo(w / 2 + s * w * 0.37, h * 0.34, w / 2 + s * w * 0.425, tieY);
    c.quadraticCurveTo(w / 2 + s * w * 0.49, h * 0.76, w / 2 + s * w * 0.465, h * 0.93);
    c.quadraticCurveTo(w / 2 + s * w * 0.405, h * 0.905, w / 2 + s * w * 0.35, h * 0.93);
    c.quadraticCurveTo(w / 2 + s * w * 0.325, h * 0.76, w / 2 + s * w * 0.345, tieY);
    c.quadraticCurveTo(w / 2 + s * w * 0.325, h * 0.30, inner, h * 0.10);
    c.quadraticCurveTo(w / 2 + s * w * 0.38, h * 0.05, edge, h * 0.03);
    c.closePath(); c.fill();
    c.save(); c.clip();
    for (let i = 0; i < 5; i++) {
      const fx = w / 2 + s * w * (0.355 + i * 0.028);
      c.strokeStyle = i % 2 ? 'rgba(120,50,28,0.30)' : 'rgba(255,205,170,0.38)';
      c.lineWidth = 5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(fx, h * 0.05);
      c.quadraticCurveTo(fx + s * w * 0.018, h * 0.34, w / 2 + s * w * 0.40, tieY);
      c.quadraticCurveTo(fx + s * w * 0.03, h * 0.78, fx + s * w * 0.012, h * 0.93);
      c.stroke();
    }
    c.fillStyle = 'rgba(120,50,28,0.22)'; c.fillRect(Math.min(edge, inner), tieY - 7, Math.abs(edge - inner), 13);
    c.restore();
    ell(c, w / 2 + s * w * 0.40, tieY, 13, 9, s * 0.5); c.fillStyle = '#c9a24d'; c.fill();
    ell(c, w / 2 + s * w * 0.40 - 3, tieY - 3, 5, 3.4, s * 0.5); c.fillStyle = 'rgba(255,244,214,0.85)'; c.fill();
  }
  // brass curtain rod with finials and rings
  c.strokeStyle = '#8a6528'; c.lineWidth = 8; c.lineCap = 'round';
  line(c, w * 0.02, h * 0.035, w * 0.98, h * 0.035);
  c.strokeStyle = 'rgba(255,240,200,0.65)'; c.lineWidth = 2.5;
  line(c, w * 0.03, h * 0.028, w * 0.97, h * 0.028);
  for (const fx of [0.02, 0.98]) {
    circ(c, w * fx, h * 0.035, 11); c.fillStyle = '#b8863c'; c.fill();
    circ(c, w * fx - 3, h * 0.035 - 3, 3.4); c.fillStyle = 'rgba(255,244,214,0.9)'; c.fill();
  }
  c.strokeStyle = '#c9a24d'; c.lineWidth = 3.5;
  for (const rx of [0.07, 0.13, 0.87, 0.93]) {
    c.beginPath(); c.arc(w * rx, h * 0.045, 8, 0, Math.PI * 2); c.stroke();
  }
  // sill, flower box with leafy blooms, small potted plant
  c.fillStyle = grad(c, 0, h - 22, w, 16, '#fbf3df', '#ddc9a2'); rr(c, w * 0.03, h - 20, w * 0.94, 15, 7); c.fill();
  const flower = (fx, fy, r, col) => {
    c.fillStyle = '#3e9460';
    ell(c, fx - r * 0.9, fy + r * 0.55, r * 0.62, r * 0.34, -0.6); c.fill();
    ell(c, fx + r * 0.9, fy + r * 0.55, r * 0.62, r * 0.34, 0.6); c.fill();
    c.fillStyle = col;
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2 - Math.PI / 2;
      ell(c, fx + Math.cos(a) * r * 0.66, fy + Math.sin(a) * r * 0.66, r * 0.52, r * 0.38, a); c.fill();
    }
    circ(c, fx, fy, r * 0.40); c.fillStyle = '#fff3d6'; c.fill();
    circ(c, fx, fy, r * 0.20); c.fillStyle = '#e8a13c'; c.fill();
  };
  c.fillStyle = grad(c, 0, h - 38, w * 0.42, 28, '#b85c40', '#8f4430'); rr(c, w * 0.34, h - 38, w * 0.42, 28, 8); c.fill();
  c.fillStyle = '#c96a45'; rr(c, w * 0.34, h - 38, w * 0.42, 8, 4); c.fill();
  ell(c, w * 0.55, h - 36, w * 0.19, 5); c.fillStyle = '#3d2a1c'; c.fill();
  for (let i = 0; i < 7; i++)
    flower(w * (0.385 + i * 0.058), h - 46 - (i % 2) * 5, 11.5, ['#ff9db0', '#ffd166', '#f7c3d4'][i % 3]);
  c.fillStyle = grad(c, 0, h - 36, 42, 28, '#d47c52', '#a6533c');
  c.beginPath(); c.moveTo(w * 0.115, h - 34); c.lineTo(w * 0.115 + 42, h - 34);
  c.lineTo(w * 0.115 + 36, h - 9); c.lineTo(w * 0.115 + 6, h - 9); c.closePath(); c.fill();
  c.fillStyle = '#e08a5f'; rr(c, w * 0.115 - 2, h - 38, 46, 9, 4); c.fill();
  for (let i = -2; i <= 2; i++) {
    c.save(); c.translate(w * 0.115 + 21 + i * 7, h - 36); c.rotate(i * 0.38);
    c.fillStyle = ['#2a7048', '#357f52', '#43945f', '#57a86b', '#357f52'][i + 2];
    c.beginPath(); c.moveTo(0, 0);
    c.quadraticCurveTo(7, -13, 0, -27 + Math.abs(i) * 4);
    c.quadraticCurveTo(-7, -13, 0, 0); c.fill(); c.restore();
  }
}

/* ---------------- v2 sprites: types 17..34 + decor ----------------
   Same visual language as v1 (warm wood, teal, coral, mustard, cream,
   soft gradients, rounded shapes) with richer detail. Flat ground
   items (pond, path, round rug) are painted top-down; upright items
   use the same gentle front view as the v1 furniture. */
function flowerDot(c, x, y, r, petal, center) {
  // Layered bloom: shaded back petals, lit front petals rotated half a
  // step, domed centre with stamen dots. Footprint ~1.25r as before.
  const dark = petal[0] === '#' ? shade(petal, .80) : petal;
  const lite = petal[0] === '#' ? shade(petal, 1.14) : petal;
  c.fillStyle = 'rgba(20,50,30,0.18)'; ell(c, x + r * .14, y + r * .20, r * .92, r * .78); c.fill();
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 - Math.PI / 2;
    ell(c, x + Math.cos(a) * r * .70, y + Math.sin(a) * r * .70, r * .56, r * .40, a);
    c.fillStyle = dark; c.fill();
  }
  for (let i = 0; i < 5; i++) {
    const a = (i + .5) / 5 * Math.PI * 2 - Math.PI / 2;
    ell(c, x + Math.cos(a) * r * .58, y + Math.sin(a) * r * .58, r * .50, r * .35, a);
    c.fillStyle = i % 2 ? petal : lite; c.fill();
    if (r >= 10) {
      c.strokeStyle = 'rgba(120,60,80,0.16)'; c.lineWidth = Math.max(1, r * .07);
      line(c, x + Math.cos(a) * r * .30, y + Math.sin(a) * r * .30,
           x + Math.cos(a) * r * .92, y + Math.sin(a) * r * .92);
    }
  }
  circ(c, x, y, r * .40); c.fillStyle = center; c.fill();
  circ(c, x - r * .10, y - r * .12, r * .26);
  c.fillStyle = center[0] === '#' ? shade(center, 1.18) : center; c.fill();
  c.fillStyle = 'rgba(140,90,30,0.55)';
  for (let i = 0; i < 6; i++) {
    const a = i / 6 * Math.PI * 2 + .4;
    circ(c, x + Math.cos(a) * r * .22, y + Math.sin(a) * r * .22, Math.max(1, r * .07)); c.fill();
  }
}
function leafBlob(c, x, y, r, cols, R) {
  // A small leafy tuft of real leaves (was flat circles): dark core,
  // radiating varied leaves, a few pale new-growth leaves on top.
  ell(c, x, y + r * .08, r * .62, r * .54); c.fillStyle = 'rgba(18,52,34,0.45)'; c.fill();
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2 + (R() - .5) * .7;
    const bx = x + Math.cos(a) * r * .16, by = y + Math.sin(a) * r * .14;
    const len = r * (.62 + R() * .30);
    leafShape(c, bx, by, len, len * (.26 + R() * .14),
      Math.atan2(Math.cos(a), -Math.sin(a)) + (R() - .5) * .5,
      cols[(R() * cols.length) | 0], (R() - .5) * .4, i >= n - 3);
  }
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (R() - .5) * 1.6;
    leafShape(c, x, y, r * (.45 + R() * .2), r * .15,
      Math.atan2(Math.cos(a), -Math.sin(a)), '#8fc98a', (R() - .5) * .3, true);
  }
}
function sparkle(c, x, y, s, col) {
  // Slim four-point glint with a soft centre glow (less cartoon-star).
  c.fillStyle = col;
  c.beginPath();
  c.moveTo(x, y - s);
  c.quadraticCurveTo(x + s * .10, y - s * .10, x + s * .72, y);
  c.quadraticCurveTo(x + s * .10, y + s * .10, x, y + s);
  c.quadraticCurveTo(x - s * .10, y + s * .10, x - s * .72, y);
  c.quadraticCurveTo(x - s * .10, y - s * .10, x, y - s);
  c.fill();
  circ(c, x, y, s * .16); c.fill();
}

/* --- 17 tree (0 lush, 1 blossom, 2 pine) --- */
function treeSprite(c, w, h, variant) {
  // 0 fruit tree, 1 blossom tree, 2 pine. Tapered bark-textured trunk,
  // branching into a layered canopy with depth; fruit/blossom nestled
  // inside the leaves; pine tiers are drooping needle fans with cones.
  const cx = w / 2, R = rng(100 + variant * 37);
  c.fillStyle = 'rgba(30,24,16,0.16)'; ell(c, cx, h * .988, w * .21, h * .016); c.fill();
  const bark = (x0, y0, x1, y1, w0, w1) => { // tapered trunk/branch segment
    const a = Math.atan2(y1 - y0, x1 - x0) + Math.PI / 2;
    c.beginPath();
    c.moveTo(x0 + Math.cos(a) * w0 / 2, y0 + Math.sin(a) * w0 / 2);
    c.quadraticCurveTo((x0 + x1) / 2 + Math.cos(a) * (w0 + w1) / 4 + 3, (y0 + y1) / 2,
      x1 + Math.cos(a) * w1 / 2, y1 + Math.sin(a) * w1 / 2);
    c.lineTo(x1 - Math.cos(a) * w1 / 2, y1 - Math.sin(a) * w1 / 2);
    c.quadraticCurveTo((x0 + x1) / 2 - Math.cos(a) * (w0 + w1) / 4 + 3, (y0 + y1) / 2,
      x0 - Math.cos(a) * w0 / 2, y0 - Math.sin(a) * w0 / 2);
    c.closePath();
    c.fillStyle = grad(c, 0, y1, w, y0 - y1, '#7c5636', '#5d3f24'); c.fill();
  };
  const barkLines = (topY, botY, halfW) => {
    c.lineCap = 'round';
    for (let i = -2; i <= 2; i++) {
      c.strokeStyle = i % 2 ? 'rgba(46,30,16,0.50)' : 'rgba(150,110,70,0.45)';
      c.lineWidth = 3;
      c.beginPath(); c.moveTo(cx + i * halfW * .42, botY);
      c.bezierCurveTo(cx + i * halfW * .30 + (R() - .5) * 6, (topY + botY) / 2,
        cx + i * halfW * .22, (topY + botY) / 2, cx + i * halfW * .16, topY);
      c.stroke();
    }
  };
  if (variant === 2) { // pine
    bark(cx, h * .995, cx - 3, h * .60, 34, 17);
    barkLines(h * .66, h * .97, 15);
    ell(c, cx - w * .10, h * .982, w * .09, 9, .25); c.fillStyle = '#5d3f24'; c.fill();
    ell(c, cx + w * .10, h * .982, w * .09, 9, -.25); c.fill();
    const tiers = 5;
    for (let i = tiers - 1; i >= 0; i--) { // paint bottom tier first
      const t = i / (tiers - 1), ty = h * (.13 + t * .50), tw = w * (.17 + t * .30);
      const droop = h * .075;
      // dark under-layer with scalloped lower edge
      c.fillStyle = ['#1e4d33', '#22563a', '#1c4630'][i % 3];
      c.beginPath(); c.moveTo(cx, ty - h * .115);
      c.quadraticCurveTo(cx + tw * .62, ty - h * .01, cx + tw, ty + droop);
      for (let sIdx = 4; sIdx >= -4; sIdx--)
        c.quadraticCurveTo(cx + tw * (sIdx + .5) / 4.6, ty + droop + h * .028,
          cx + tw * sIdx / 4.6, ty + droop - Math.abs(sIdx) * 1.5);
      c.quadraticCurveTo(cx - tw * .62, ty - h * .01, cx, ty - h * .115);
      c.fill();
      // needle fans along the tier, darker below, lit on top
      c.lineCap = 'round';
      for (let k = 0; k < 34; k++) {
        const u = (k / 33 - .5) * 2 + (R() - .5) * .06;
        const ex = cx + u * tw * .97, ey = ty + droop * (0.55 + Math.abs(u) * .45) + (R() - .5) * 6;
        const sx = cx + u * tw * .30, sy = ty - h * .045 + Math.abs(u) * h * .03;
        c.strokeStyle = ['#2a6540', '#35794e', '#3f8a58', '#26573a'][(R() * 4) | 0];
        c.lineWidth = 4.5;
        c.beginPath(); c.moveTo(sx, sy);
        c.quadraticCurveTo((sx + ex) / 2, (sy + ey) / 2 - 5, ex, ey + h * .018); c.stroke();
      }
      for (let k = 0; k < 12; k++) { // sunlit needle tips, upper left
        const u = -0.85 + R() * 1.1;
        c.strokeStyle = 'rgba(150,210,150,0.55)'; c.lineWidth = 3;
        line(c, cx + u * tw * .55, ty - h * .03, cx + u * tw * .88, ty + droop * .45);
      }
    }
    for (let i = 0; i < 8; i++) { // cones with scale arcs
      const px = cx + (R() - .5) * w * .62, py = h * (.30 + R() * .42), s = 7 + R() * 4;
      ell(c, px, py, s * .72, s); c.fillStyle = '#8a5f38'; c.fill();
      c.strokeStyle = 'rgba(70,45,22,0.7)'; c.lineWidth = 2;
      for (const fy of [-.35, 0, .35]) {
        c.beginPath(); c.ellipse(px, py + fy * s, s * .6, s * .3, 0, .15, Math.PI - .15); c.stroke();
      }
      ell(c, px - s * .25, py - s * .4, s * .22, s * .3); c.fillStyle = 'rgba(255,230,190,0.5)'; c.fill();
    }
    for (let i = 0; i < 6; i++) { // a few warm lights, subtle glow
      const px = cx + (R() - .5) * w * .58, py = h * (.26 + R() * .44);
      circ(c, px, py, 10); c.fillStyle = 'rgba(255,209,102,0.20)'; c.fill();
      circ(c, px, py, 4.5); c.fillStyle = '#ffd166'; c.fill();
    }
    return;
  }
  // trunk, root flare, branches reaching into the canopy
  bark(cx, h * .995, cx - 5, h * .56, 40, 20);
  bark(cx - 4, h * .68, cx - w * .23, h * .45, 19, 8);
  bark(cx - 2, h * .63, cx + w * .24, h * .43, 18, 8);
  bark(cx - 5, h * .58, cx + w * .04, h * .34, 16, 7);
  bark(cx - w * .16, h * .52, cx - w * .30, h * .40, 9, 4);
  bark(cx + w * .15, h * .50, cx + w * .30, h * .38, 9, 4);
  barkLines(h * .62, h * .97, 17);
  circ(c, cx + 6, h * .80, 6); c.fillStyle = 'rgba(46,30,16,0.55)'; c.fill(); // knot
  circ(c, cx + 6, h * .80, 2.8); c.fillStyle = 'rgba(150,110,70,0.8)'; c.fill();
  ell(c, cx - w * .13, h * .98, w * .10, 10, .28); c.fillStyle = '#5d3f24'; c.fill();
  ell(c, cx + w * .13, h * .98, w * .10, 10, -.28); c.fill();
  // canopy: overlapping layered blobs, contained in the sprite
  const blobs = [[0, .32, .28], [-.21, .43, .20], [.21, .43, .21], [-.12, .23, .19], [.13, .22, .18], [0, .48, .20]];
  for (const [bx, by, br] of blobs)
    foliage(c, cx + bx * w, h * by, br * w, br * h * .82, 100 + variant * 37 + ((bx * 10) | 0), 24);
  // sunlit new-growth leaves along the upper-left rim
  for (let i = 0; i < 11; i++) {
    const a = Math.PI * (1.02 + R() * .55);
    const px = cx + Math.cos(a) * w * .30, py = h * .34 + Math.sin(a) * h * .235;
    leafShape(c, px, py, 26 + R() * 16, 9 + R() * 4,
      Math.atan2(Math.cos(a), -Math.sin(a)) + (R() - .5) * .6,
      variant === 1 ? '#7fbc7c' : '#8fc98a', (R() - .5) * .4, true);
  }
  if (variant === 1) { // blossom clusters nestled in the green
    for (let i = 0; i < 17; i++) {
      const a = R() * Math.PI * 2, d = Math.sqrt(R()) * .95;
      const px = cx + Math.cos(a) * w * .33 * d, py = h * .34 + Math.sin(a) * h * .25 * d;
      ell(c, px, py, 17, 13); c.fillStyle = 'rgba(247,195,212,0.26)'; c.fill();
      for (let k = 0; k < 5; k++)
        flowerDot(c, px + (R() - .5) * 30, py + (R() - .5) * 22, 5 + R() * 2.5,
          ['#f7c3d4', '#fbe3ec', '#f2a9c0'][(R() * 3) | 0], '#ffd166');
    }
  } else { // fruit with shadow, highlight and a leaf pair
    for (let i = 0; i < 15; i++) {
      const a = R() * Math.PI * 2, d = Math.sqrt(R()) * .84;
      const px = cx + Math.cos(a) * w * .33 * d, py = h * .35 + Math.sin(a) * h * .25 * d;
      const fr = 8 + R() * 4.5, col = i % 4 ? '#e07856' : '#f0a04e';
      circ(c, px + 2.5, py + 3.5, fr); c.fillStyle = 'rgba(18,52,34,0.35)'; c.fill();
      circ(c, px, py, fr); c.fillStyle = col; c.fill();
      circ(c, px - fr * .34, py - fr * .38, fr * .34); c.fillStyle = 'rgba(255,240,215,0.75)'; c.fill();
      leafShape(c, px + fr * .4, py - fr * .8, 17, 6, .8 + R() * .5, '#3a7f50', .2, false);
    }
  }
  // falling leaves / petals
  for (let i = 0; i < 7; i++) {
    const px = cx + (R() - .5) * w * .78, py = h * (.64 + R() * .28);
    if (variant === 1) {
      ell(c, px, py, 8, 5, R() * 3); c.fillStyle = 'rgba(247,195,212,0.85)'; c.fill();
    } else {
      leafShape(c, px, py, 16 + R() * 8, 6, R() * Math.PI * 2, 'rgba(101,173,109,0.85)', .3, false);
    }
  }
  // birdhouse: planked wood, shingled roof, perch
  const bx = cx + w * .10, by = h * .60;
  c.fillStyle = 'rgba(30,24,16,0.20)'; rr(c, bx + 3, by + 4, 36, 42, 6); c.fill();
  c.fillStyle = grad(c, 0, by, w, 42, '#d17a52', '#b85c3a'); rr(c, bx, by, 36, 42, 6); c.fill();
  c.strokeStyle = 'rgba(110,55,30,0.55)'; c.lineWidth = 2.5;
  line(c, bx + 12, by + 3, bx + 12, by + 39); line(c, bx + 24, by + 3, bx + 24, by + 39);
  c.fillStyle = '#8a4a2a';
  c.beginPath(); c.moveTo(bx - 6, by + 2); c.lineTo(bx + 18, by - 19); c.lineTo(bx + 42, by + 2); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(60,32,16,0.6)'; c.lineWidth = 2.5;
  line(c, bx + 2, by - 5, bx + 34, by - 5);
  circ(c, bx + 18, by + 16, 8.5); c.fillStyle = '#3a2a1c'; c.fill();
  c.strokeStyle = 'rgba(255,230,200,0.55)'; c.lineWidth = 2.5;
  c.beginPath(); c.arc(bx + 18, by + 16, 8.5, Math.PI * 1.1, Math.PI * 1.7); c.stroke();
  c.strokeStyle = '#6e4a2c'; c.lineWidth = 5; c.lineCap = 'round';
  line(c, bx + 18, by + 30, bx + 18, by + 36);
  circ(c, bx + 18, by + 37, 3.5); c.fillStyle = '#8a5f38'; c.fill();
}


// Animated koi for the terrace pond: top-down, head +x, two tail
// frames (tail bent left/right) the renderer alternates while swimming.
function koiSprite(c, w, h, body, patch, tailBend) {
  // Top-down koi, head +x. The two tail frames share the identical body,
  // pattern, fins and eyes; only the flowing forked tail bends. Blunt
  // rounded head, barbels, small inset eyes, organic clipped patches,
  // faint scale arcs, translucent rayed fins.
  const cx = w / 2, cy = h / 2, bend = tailBend * h * .17;
  c.save(); c.translate(cx, cy);
  const bodyPath = () => {
    c.beginPath();
    c.moveTo(w * .455, 0); // blunt snout
    c.bezierCurveTo(w * .44, -h * .20, w * .30, -h * .30, w * .14, -h * .295);
    c.bezierCurveTo(-w * .06, -h * .285, -w * .24, -h * .17, -w * .315, -h * .055);
    c.quadraticCurveTo(-w * .335, 0, -w * .315, h * .055);
    c.bezierCurveTo(-w * .24, h * .17, -w * .06, h * .285, w * .14, h * .295);
    c.bezierCurveTo(w * .30, h * .30, w * .44, h * .20, w * .455, 0);
    c.closePath();
  };
  // soft shadow in the water
  c.save(); c.translate(2, 4); bodyPath(); c.fillStyle = 'rgba(16,60,70,0.16)'; c.fill(); c.restore();
  // forked flowing tail (the only part that changes between frames)
  const tailCol = patch === '#fdfaf2' ? body : patch;
  const tg = c.createLinearGradient(-w * .30, 0, -w * .50, bend);
  tg.addColorStop(0, tailCol); tg.addColorStop(1, shade(tailCol, 1.18));
  c.globalAlpha = .82; c.fillStyle = tg;
  c.beginPath();
  c.moveTo(-w * .30, -h * .05);
  c.bezierCurveTo(-w * .40, -h * .16 + bend * .5, -w * .47, -h * .30 + bend, -w * .495, -h * .36 + bend);
  c.bezierCurveTo(-w * .45, -h * .16 + bend * .8, -w * .43, -h * .05 + bend * .75, -w * .425, bend * .72);
  c.bezierCurveTo(-w * .43, h * .05 + bend * .75, -w * .45, h * .16 + bend * .8, -w * .495, h * .36 + bend);
  c.bezierCurveTo(-w * .47, h * .30 + bend, -w * .40, h * .16 + bend * .5, -w * .30, h * .05);
  c.closePath(); c.fill();
  c.globalAlpha = .5; c.strokeStyle = 'rgba(255,255,255,0.65)'; c.lineWidth = 1.8; c.lineCap = 'round';
  for (const fy of [-.30, -.16, 0, .16, .30]) {
    c.beginPath(); c.moveTo(-w * .315, fy * h * .25);
    c.quadraticCurveTo(-w * .41, fy * h * .8 + bend * .8, -w * .475, fy * h * 1.08 + bend);
    c.stroke();
  }
  c.globalAlpha = 1;
  // pectoral + pelvic fins: translucent rounded fans with rays
  for (const sg of [-1, 1]) {
    c.globalAlpha = .55; c.fillStyle = tailCol;
    c.beginPath(); c.moveTo(w * .16, sg * h * .20);
    c.bezierCurveTo(w * .06, sg * h * .40, -w * .06, sg * h * .46, -w * .13, sg * h * .42);
    c.bezierCurveTo(-w * .05, sg * h * .30, w * .05, sg * h * .20, w * .16, sg * h * .20);
    c.closePath(); c.fill();
    c.beginPath(); c.moveTo(-w * .14, sg * h * .17);
    c.quadraticCurveTo(-w * .22, sg * h * .33, -w * .28, sg * h * .30);
    c.quadraticCurveTo(-w * .20, sg * h * .16, -w * .14, sg * h * .17);
    c.closePath(); c.fill();
    c.globalAlpha = .45; c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 1.6;
    for (const fx of [.10, .02, -.06]) {
      c.beginPath(); c.moveTo(w * .14, sg * h * .21);
      c.quadraticCurveTo(w * (fx + .04), sg * h * .34, w * fx, sg * h * .425); c.stroke();
    }
    c.globalAlpha = 1;
  }
  // body with cross-width shading (lit spine, shaded flanks)
  const g = c.createLinearGradient(0, -h * .30, 0, h * .30);
  g.addColorStop(0, shade(body, .86)); g.addColorStop(.42, shade(body, 1.06));
  g.addColorStop(.58, shade(body, 1.06)); g.addColorStop(1, shade(body, .86));
  bodyPath(); c.fillStyle = g; c.fill();
  c.save(); bodyPath(); c.clip();
  // organic colour patches, identical in both frames, soft-edged
  const blob = (px, py, rx, ry, rot) => {
    for (const [s, alpha] of [[1.22, .30], [1, .92]]) {
      c.save(); c.translate(px, py); c.rotate(rot); c.scale(s, s);
      c.beginPath();
      c.moveTo(rx, 0);
      c.bezierCurveTo(rx * .7, -ry * 1.05, -rx * .25, -ry * 1.15, -rx * .85, -ry * .45);
      c.bezierCurveTo(-rx * 1.1, ry * .25, -rx * .4, ry * 1.05, rx * .3, ry * .9);
      c.bezierCurveTo(rx * .95, ry * .75, rx * 1.05, ry * .35, rx, 0);
      c.closePath();
      c.globalAlpha = alpha; c.fillStyle = patch; c.fill(); c.restore();
    }
    c.globalAlpha = 1;
  };
  blob(w * .31, -h * .10, w * .082, h * .135, -.25); // head patch
  blob(w * .03, h * .11, w * .115, h * .165, .35);
  blob(-w * .19, -h * .07, w * .078, h * .12, -.5);
  blob(-w * .05, -h * .16, w * .06, h * .09, .2);
  // faint scale arcs over the mid-body
  c.lineWidth = 1.6;
  for (let row = -2; row <= 2; row++) {
    for (let i = 0; i < 7; i++) {
      const sx = w * (.16 - i * .062) + (row % 2 ? w * .03 : 0), sy = row * h * .105;
      c.strokeStyle = 'rgba(90,50,30,0.09)';
      c.beginPath(); c.arc(sx, sy, h * .085, -1.15, 1.15); c.stroke();
    }
  }
  // dorsal ridge highlight + lateral lines
  c.strokeStyle = 'rgba(255,255,255,0.40)'; c.lineWidth = 3; c.lineCap = 'round';
  c.beginPath(); c.moveTo(w * .40, 0);
  c.quadraticCurveTo(w * .05, -h * .035, -w * .29, 0); c.stroke();
  c.strokeStyle = 'rgba(90,50,30,0.16)'; c.lineWidth = 1.8;
  for (const sg of [-1, 1]) {
    c.beginPath(); c.moveTo(w * .24, sg * h * .17);
    c.quadraticCurveTo(-w * .02, sg * h * .20, -w * .28, sg * h * .05); c.stroke();
    // gill curve
    c.strokeStyle = 'rgba(90,50,30,0.28)'; c.lineWidth = 2.4;
    c.beginPath(); c.arc(w * .235, sg * h * .02, h * .27, sg > 0 ? .35 : -1.25, sg > 0 ? 1.25 : -.35); c.stroke();
    c.strokeStyle = 'rgba(90,50,30,0.16)'; c.lineWidth = 1.8;
  }
  c.restore();
  // eyes: small, inset, with a highlight
  for (const sg of [-1, 1]) {
    circ(c, w * .325, sg * h * .165, 4.6); c.fillStyle = 'rgba(90,50,30,0.25)'; c.fill();
    circ(c, w * .325, sg * h * .165, 3.4); c.fillStyle = '#22303a'; c.fill();
    circ(c, w * .325 - 1.2, sg * h * .165 - 1.2, 1.3); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
  }
  // mouth + barbels
  c.strokeStyle = 'rgba(90,50,30,0.45)'; c.lineWidth = 2.2; c.lineCap = 'round';
  c.beginPath(); c.arc(w * .435, 0, h * .075, -1.05, 1.05); c.stroke();
  for (const sg of [-1, 1]) {
    c.beginPath(); c.moveTo(w * .445, sg * h * .055);
    c.quadraticCurveTo(w * .475, sg * h * .13, w * .44, sg * h * .20); c.stroke();
  }
  c.restore();
}


// Grandma Rose, the cleaning NPC: grey bun, glasses, floral dress,
// white apron. dir 0 south, 1 north (back), 2 west, 3 east.
function grandmaSprite(c, w, h, dir) {
  const cx = w / 2, side = dir === 2 || dir === 3, flip = dir === 2 ? -1 : 1;
  const headR = w * 0.29, headY = h * 0.30;
  const skin = '#f2c49b', dress = '#7a5fa8', dress2 = '#644a8f';
  const R = rng(307);
  const flower = (x, y, s, petal) => {
    for (let p = 0; p < 5; p++) {
      const a = p / 5 * Math.PI * 2 - Math.PI / 2;
      circ(c, x + Math.cos(a) * s * .62, y + Math.sin(a) * s * .62, s * .52);
      c.fillStyle = petal; c.fill();
    }
    circ(c, x, y, s * .38); c.fillStyle = '#ffd166'; c.fill();
  };
  // dress skirt: curved trapezoid, side shading, floral print, lace hem
  const topW = side ? w * .24 : w * .30, botW = side ? w * .30 : w * .42;
  const skirt = () => {
    c.beginPath();
    c.moveTo(cx - topW, h * .48);
    c.quadraticCurveTo(cx - botW * 1.02, h * .72, cx - botW, h * .90);
    c.quadraticCurveTo(cx, h * .925, cx + botW, h * .90);
    c.quadraticCurveTo(cx + botW * 1.02, h * .72, cx + topW, h * .48);
    c.quadraticCurveTo(cx, h * .455, cx - topW, h * .48);
    c.closePath();
  };
  skirt(); c.fillStyle = grad(c, 0, h * .48, w, h * .44, shade(dress, 1.14), dress2); c.fill();
  c.save(); skirt(); c.clip();
  const skirtShade = c.createLinearGradient(cx - botW, 0, cx + botW, 0);
  skirtShade.addColorStop(0, 'rgba(255,255,255,0.20)'); skirtShade.addColorStop(.45, 'rgba(255,255,255,0)');
  skirtShade.addColorStop(1, 'rgba(30,18,60,0.30)');
  c.fillStyle = skirtShade; c.fillRect(cx - botW, h * .46, botW * 2, h * .47);
  c.strokeStyle = 'rgba(40,25,80,0.28)'; c.lineWidth = 3; c.lineCap = 'round';
  for (const fx of [-.55, -.22, .22, .55]) {
    if (side && fx * flip < 0) continue;
    c.beginPath(); c.moveTo(cx + fx * topW, h * .52);
    c.quadraticCurveTo(cx + fx * botW * 1.05, h * .72, cx + fx * botW, h * .895); c.stroke();
  }
  const blooms = [[-.62, .60], [-.18, .66], [.30, .58], [.62, .70], [-.42, .78],
    [.08, .82], [.48, .86], [-.70, .86], [.72, .56], [-.05, .55]];
  for (const [fx, fy] of blooms) {
    if (side && fx * flip < -.15) continue;
    const bx = cx + fx * botW * (side ? .8 : 1);
    ell(c, bx + 7, fy * h + 5, 6, 3.4, 0.6); c.fillStyle = 'rgba(140,220,170,0.75)'; c.fill();
    flower(bx, fy * h, 7.5, 'rgba(247,195,212,0.92)');
  }
  for (let i = 0; i < 26; i++) {
    circ(c, cx + (R() - .5) * botW * 1.8, h * (.52 + R() * .36), 2.2);
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.fill();
  }
  c.restore();
  // scalloped lace hem
  c.fillStyle = '#fdf6ec';
  const hemN = side ? 5 : 7;
  for (let i = 0; i < hemN; i++) {
    const hx = cx - botW + (i + .5) * (botW * 2 / hemN);
    ell(c, hx, h * .900, botW / hemN * .95, h * .020); c.fill();
  }
  c.fillStyle = 'rgba(180,140,90,0.5)';
  for (let i = 0; i < hemN; i++) {
    const hx = cx - botW + (i + .5) * (botW * 2 / hemN);
    circ(c, hx, h * .902, 2.2); c.fill();
  }
  // apron with bib, straps, stitched pocket, lace edge (bow at back)
  if (dir !== 1) {
    const aw = side ? w * .20 : w * .24;
    const ax = side ? cx + flip * w * .06 : cx;
    c.fillStyle = 'rgba(40,25,80,0.28)';
    c.beginPath();
    c.moveTo(ax - aw + 3, h * .525); c.lineTo(ax + aw + 3, h * .525);
    c.lineTo(ax + aw * 1.25 + 3, h * .862); c.lineTo(ax - aw * 1.25 + 3, h * .862);
    c.closePath(); c.fill();
    c.fillStyle = grad(c, 0, h * .52, w, h * .34, '#fffaf0', '#f3e6d2');
    c.beginPath();
    c.moveTo(ax - aw, h * .52); c.lineTo(ax + aw, h * .52);
    c.lineTo(ax + aw * 1.25, h * .86); c.lineTo(ax - aw * 1.25, h * .86);
    c.closePath(); c.fill();
    c.strokeStyle = '#e8b4c8'; c.lineWidth = 3.5;
    c.beginPath(); c.moveTo(ax - aw * .92, h * .545); c.lineTo(ax + aw * .92, h * .545);
    c.lineTo(ax + aw * 1.14, h * .835); c.lineTo(ax - aw * 1.14, h * .835);
    c.closePath(); c.stroke();
    // waist ties and neck strap
    c.strokeStyle = '#e8b4c8'; c.lineWidth = 6; c.lineCap = 'round';
    if (!side) {
      line(c, ax - aw, h * .565, cx - topW - 4, h * .575);
      line(c, ax + aw, h * .565, cx + topW + 4, h * .575);
      c.strokeStyle = '#fdf6ec'; c.lineWidth = 4;
      c.beginPath(); c.arc(cx, h * .50, w * .13, Math.PI * .15, Math.PI * .85); c.stroke();
    } else {
      line(c, ax - flip * aw, h * .565, cx - flip * topW, h * .58);
    }
    // pocket with stitching and a hanky peeking out
    c.fillStyle = '#ffffff';
    c.beginPath(); c.moveTo(ax - aw * .30, h * .705); c.lineTo(ax - aw * .05, h * .678);
    c.lineTo(ax + aw * .16, h * .705); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(180,140,90,0.75)'; c.lineWidth = 2.5; c.setLineDash([5, 4]);
    rr(c, ax - aw * .45, h * .70, aw * .9, h * .10, 8); c.stroke(); c.setLineDash([]);
    c.strokeStyle = 'rgba(180,140,90,0.45)'; c.lineWidth = 2.5;
    rr(c, ax - aw * .45, h * .70, aw * .9, h * .10, 8); c.stroke();
    flower(ax, h * .615, 8, '#f7c3d4');
    ell(c, ax - aw * .5, h * .60, 6, 3.4, -0.6); c.fillStyle = 'rgba(140,220,170,0.8)'; c.fill();
  } else {
    // apron bow with ribbon tails over the floral back
    c.fillStyle = '#fdf6ec';
    for (const s of [-1, 1]) {
      c.save(); c.translate(cx + s * w * .115, h * .555); c.rotate(s * 0.35);
      ell(c, 0, 0, w * .115, h * .040); c.fill();
      c.strokeStyle = 'rgba(200,160,110,0.6)'; c.lineWidth = 2.5;
      ell(c, 0, 0, w * .085, h * .026); c.stroke();
      c.restore();
      c.fillStyle = '#f3e6d2';
      c.beginPath(); c.moveTo(cx + s * w * .03, h * .575); c.lineTo(cx + s * w * .11, h * .665);
      c.lineTo(cx + s * w * .055, h * .675); c.lineTo(cx + s * w * .015, h * .60);
      c.closePath(); c.fill();
      c.fillStyle = '#fdf6ec';
    }
    circ(c, cx, h * .555, 8.5); c.fill();
    circ(c, cx - 2.5, h * .555 - 2.5, 2.6); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
    c.strokeStyle = '#e8b4c8'; c.lineWidth = 6; c.lineCap = 'round';
    line(c, cx - topW, h * .565, cx + topW, h * .565);
  }
  // cardigan arms: shaded sleeves, ribbed cuffs, hands with thumb
  const arm = (ax, ay, ang) => {
    c.save(); c.translate(ax, ay); c.rotate(ang);
    c.fillStyle = grad(c, -w * .07, 0, w * .14, h * .22, '#c96a8c', '#a34a6e');
    rr(c, -w * .07, 0, w * .14, h * .22, w * .06); c.fill();
    c.strokeStyle = 'rgba(90,35,60,0.4)'; c.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) line(c, -w * .055, h * (.16 + i * .022), w * .055, h * (.16 + i * .022));
    c.fillStyle = '#e8b4c8'; rr(c, -w * .072, h * .205, w * .144, h * .028, 6); c.fill();
    circ(c, 0, h * .252, w * .060); c.fillStyle = skin; c.fill();
    circ(c, w * .045, h * .238, w * .028); c.fill();
    c.strokeStyle = 'rgba(160,100,70,0.55)'; c.lineWidth = 2;
    c.beginPath(); c.arc(0, h * .252, w * .04, Math.PI * .2, Math.PI * .8); c.stroke();
    c.restore();
  };
  if (side) arm(cx + flip * w * .10, h * .52, flip * -0.35);
  else { arm(cx - w * .33, h * .52, 0.30); arm(cx + w * .33, h * .52, -0.30); }
  // neck, ears, head with soft shading and profile nose
  c.fillStyle = shade(skin, 0.90); rr(c, cx - w * .065, headY + headR * .60, w * .13, h * .065, 7); c.fill();
  const hx = side ? cx + flip * w * .03 : cx;
  if (!side) {
    for (const s of [-1, 1]) {
      circ(c, hx + s * headR * .97, headY + headR * .14, headR * .19);
      c.fillStyle = skin; c.fill();
      circ(c, hx + s * headR * .97, headY + headR * .14, headR * .09);
      c.fillStyle = shade(skin, 0.88); c.fill();
      circ(c, hx + s * headR * .97, headY + headR * .34, 3.6);
      c.fillStyle = '#ffd166'; c.fill();
    }
  } else {
    circ(c, hx - flip * headR * .28, headY + headR * .14, headR * .18);
    c.fillStyle = skin; c.fill();
    circ(c, hx - flip * headR * .28, headY + headR * .14, headR * .085);
    c.fillStyle = shade(skin, 0.88); c.fill();
    circ(c, hx + flip * headR * .97, headY + headR * .22, headR * .16);
    c.fillStyle = skin; c.fill();
  }
  circ(c, hx, headY, headR);
  c.fillStyle = grad(c, 0, headY - headR, w, headR * 2, shade(skin, 1.07), shade(skin, 0.96)); c.fill();
  ell(c, hx - headR * .34, headY - headR * .42, headR * .42, headR * .30, -0.5);
  c.fillStyle = 'rgba(255,245,230,0.35)'; c.fill();
  // grey hair: waved cap with strand arcs, swirled bun, side wisps
  const bunX = hx + (side ? -flip * headR * .52 : 0), bunY = headY - headR * 1.04;
  if (dir === 1) {
    circ(c, hx, headY + headR * .04, headR * 1.0); c.fillStyle = '#e8e6e2'; c.fill();
    c.strokeStyle = 'rgba(160,158,152,0.38)'; c.lineWidth = 2.4; c.lineCap = 'round';
    for (const fx of [-.68, -.36, 0, .36, .68]) {
      c.beginPath(); c.moveTo(hx + fx * headR * .55, headY - headR * .88);
      c.bezierCurveTo(hx + fx * headR * 1.05, headY - headR * .35,
        hx + fx * headR * 1.02, headY + headR * .35, hx + fx * headR * .72, headY + headR * .88);
      c.stroke();
    }
    c.strokeStyle = 'rgba(255,255,255,0.8)';
    c.beginPath(); c.arc(hx - headR * .18, headY - headR * .22, headR * .62, Math.PI * 1.1, Math.PI * 1.55); c.stroke();
  } else {
    c.fillStyle = '#e8e6e2';
    c.beginPath(); c.arc(hx, headY - headR * .16, headR * 1.03, Math.PI * 0.94, Math.PI * 2.06);
    c.quadraticCurveTo(hx + headR * .45, headY - headR * .60, hx, headY - headR * .42);
    c.quadraticCurveTo(hx - headR * .5, headY - headR * .64, hx - headR * 1.03, headY - headR * .16);
    c.closePath(); c.fill();
    c.strokeStyle = 'rgba(160,158,152,0.36)'; c.lineWidth = 2.3; c.lineCap = 'round';
    for (let i = 0; i < 4; i++) {
      c.beginPath();
      c.arc(hx, headY - headR * .30, headR * (.52 + i * .15),
        Math.PI * (1.08 + i * .05), Math.PI * (1.92 - i * .05));
      c.stroke();
    }
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.beginPath(); c.arc(hx - headR * .15, headY - headR * .34, headR * .66, Math.PI * 1.12, Math.PI * 1.5); c.stroke();
    if (!side) {
      circ(c, hx - headR * .96, headY - headR * .02, headR * .22); c.fillStyle = '#e8e6e2'; c.fill();
      circ(c, hx + headR * .96, headY - headR * .02, headR * .22); c.fill();
    }
  }
  circ(c, bunX, bunY, headR * .44);
  c.fillStyle = grad(c, 0, bunY - headR * .44, w, headR * .88, '#f4f2ee', '#cfccc6'); c.fill();
  c.strokeStyle = 'rgba(150,148,142,0.42)'; c.lineWidth = 2.3; c.lineCap = 'round';
  c.beginPath(); c.arc(bunX, bunY, headR * .29, Math.PI * .35, Math.PI * 1.55); c.stroke();
  circ(c, bunX, bunY, 3); c.fillStyle = '#b8b4ac'; c.fill();
  flower(bunX + headR * .34, bunY - headR * .18, 6.5, '#f7c3d4');
  if (dir === 1) {
    // slippers below the hem
    c.fillStyle = '#8a5a7a';
    ell(c, cx - w * .16, h * .945, w * .13, h * .035); c.fill();
    ell(c, cx + w * .16, h * .945, w * .13, h * .035); c.fill();
    return;
  }
  // face: rosy cheeks, smile lines, nose, brows, glasses with glint
  c.fillStyle = 'rgba(240,140,140,0.50)';
  const cheekX = side ? flip * headR * .42 : headR * .56;
  ell(c, hx + cheekX, headY + headR * .36, headR * .21, headR * .15); c.fill();
  if (!side) { ell(c, hx - cheekX, headY + headR * .36, headR * .21, headR * .15); c.fill(); }
  c.strokeStyle = 'rgba(170,110,80,0.65)'; c.lineWidth = 2.5; c.lineCap = 'round';
  if (!side) {
    c.beginPath(); c.arc(hx, headY + headR * .16, headR * .13, Math.PI * .25, Math.PI * .75); c.stroke();
    c.beginPath(); c.arc(hx - headR * .34, headY + headR * .34, headR * .17, Math.PI * .55, Math.PI * 1.05); c.stroke();
    c.beginPath(); c.arc(hx + headR * .34, headY + headR * .34, headR * .17, Math.PI * -.05, Math.PI * .45); c.stroke();
  }
  c.strokeStyle = '#8a5a44'; c.lineWidth = 4.5;
  c.beginPath();
  if (side) c.arc(hx + flip * headR * .50, headY + headR * .30, headR * .22,
    flip > 0 ? 0.3 : Math.PI - 1.9, flip > 0 ? 1.9 : Math.PI - 0.3);
  else c.arc(hx, headY + headR * .24, headR * .32, Math.PI * .18, Math.PI * .82);
  c.stroke();
  c.strokeStyle = 'rgba(190,120,110,0.8)'; c.lineWidth = 3;
  c.beginPath();
  if (side) c.arc(hx + flip * headR * .52, headY + headR * .38, headR * .13,
    flip > 0 ? 0.4 : Math.PI - 1.6, flip > 0 ? 1.6 : Math.PI - 0.4);
  else c.arc(hx, headY + headR * .34, headR * .18, Math.PI * .25, Math.PI * .75);
  c.stroke();
  const eyeY = headY + headR * .04;
  c.strokeStyle = '#9a968e'; c.lineWidth = 4; c.lineCap = 'round';
  if (side) {
    c.beginPath(); c.arc(hx + flip * headR * .42, eyeY - headR * .34, headR * .17,
      Math.PI * 1.15, Math.PI * 1.85); c.stroke();
  } else {
    for (const s of [-1, 1]) {
      c.beginPath(); c.arc(hx + s * headR * .38, eyeY - headR * .34, headR * .17,
        Math.PI * 1.15, Math.PI * 1.85); c.stroke();
    }
  }
  c.fillStyle = '#2c3038';
  if (side) {
    ell(c, hx + flip * headR * .42, eyeY, headR * .075, headR * .11); c.fill();
    circ(c, hx + flip * headR * .45, eyeY - headR * .04, headR * .032);
    c.fillStyle = '#fff'; c.fill();
  } else {
    for (const s of [-1, 1]) {
      ell(c, hx + s * headR * .38, eyeY, headR * .08, headR * .115);
      c.fillStyle = '#2c3038'; c.fill();
      circ(c, hx + s * headR * .38 + headR * .03, eyeY - headR * .045, headR * .034);
      c.fillStyle = '#fff'; c.fill();
    }
  }
  c.strokeStyle = '#5a4a6a'; c.lineWidth = 4.5;
  const lens = (lx) => {
    circ(c, lx, eyeY, headR * .30); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 3;
    c.beginPath(); c.arc(lx, eyeY, headR * .23, Math.PI * 1.15, Math.PI * 1.5); c.stroke();
    c.strokeStyle = '#5a4a6a'; c.lineWidth = 4.5;
  };
  if (side) {
    lens(hx + flip * headR * .42);
    line(c, hx + flip * headR * .14, eyeY - headR * .10, hx - flip * headR * .30, eyeY - headR * .16);
  } else {
    lens(hx - headR * .38); lens(hx + headR * .38);
    line(c, hx - headR * .08, eyeY - headR * .05, hx + headR * .08, eyeY - headR * .05);
    line(c, hx - headR * .68, eyeY - headR * .08, hx - headR * .94, eyeY - headR * .14);
    line(c, hx + headR * .68, eyeY - headR * .08, hx + headR * .94, eyeY - headR * .14);
  }
  // slippers with bows and soles
  const slipper = (sx, dirn) => {
    ell(c, sx, h * .958, w * .135, h * .026); c.fillStyle = '#5e3a52'; c.fill();
    ell(c, sx, h * .942, w * .13, h * .034);
    c.fillStyle = grad(c, 0, h * .91, w, h * .06, '#a06a8e', '#7c4a6c'); c.fill();
    ell(c, sx - w * .04, h * .930, w * .06, h * .013, -0.3);
    c.fillStyle = 'rgba(255,235,245,0.4)'; c.fill();
    c.fillStyle = '#f7c3d4';
    ell(c, sx + dirn * w * .055, h * .922, w * .038, h * .016, dirn * 0.5); c.fill();
    ell(c, sx + dirn * w * .115, h * .922, w * .038, h * .016, dirn * -0.5); c.fill();
    circ(c, sx + dirn * w * .085, h * .924, 3.6); c.fillStyle = '#e8b4c8'; c.fill();
  };
  if (side) slipper(cx + flip * w * .08, flip);
  else { slipper(cx - w * .16, -1); slipper(cx + w * .16, 1); }
}
// Broom (handle up, straw head down) and duster cloth for Grandma.
function broomSprite(c, w, h) {
  const cx = w / 2, R = rng(311);
  // handle: wood grain, hanging loop and hole, worn grip band
  c.strokeStyle = '#8a5f38'; c.lineWidth = 5; c.lineCap = 'round';
  c.beginPath(); c.arc(cx, h * .045, w * .11, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
  c.fillStyle = grad(c, cx - 5, 0, 10, h, '#c08a4e', '#96683e');
  rr(c, cx - 5, h * .035, 10, h * .60, 5); c.fill();
  c.strokeStyle = 'rgba(110,70,35,0.55)'; c.lineWidth = 2;
  for (const gx of [-2.5, 1.5]) {
    c.beginPath(); c.moveTo(cx + gx, h * .06);
    c.bezierCurveTo(cx + gx + 2, h * .24, cx + gx - 2, h * .42, cx + gx + 1, h * .60);
    c.stroke();
  }
  c.fillStyle = 'rgba(255,235,200,0.45)'; c.fillRect(cx - 3.5, h * .05, 2.4, h * .52);
  circ(c, cx, h * .062, 3.2); c.fillStyle = '#5a3d24'; c.fill();
  c.fillStyle = 'rgba(90,58,32,0.35)'; rr(c, cx - 5, h * .30, 10, h * .10, 5); c.fill();
  // straw head: layered fanned strands with varied tone and ragged tips
  const strawCols = ['#e3b959', '#d9a83e', '#edca76', '#c9962e'];
  for (let layer = 0; layer < 3; layer++) {
    const spread = w * (.40 - layer * .045), topY = h * (.60 + layer * .012);
    for (let i = 0; i < 26; i++) {
      const t = i / 25 - .5;
      const tipX = cx + t * spread * 2 + (R() - .5) * 5;
      const tipY = h * (.955 + R() * .035 - Math.abs(t) * .02);
      c.strokeStyle = strawCols[(i + layer) % 4];
      c.lineWidth = 3.6 - layer * .5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(cx + t * 12, topY);
      c.quadraticCurveTo(cx + t * spread * 1.15, h * .80, tipX, tipY);
      c.stroke();
    }
  }
  c.strokeStyle = 'rgba(150,100,35,0.5)'; c.lineWidth = 2;
  for (let i = -4; i <= 4; i++) {
    c.beginPath(); c.moveTo(cx + i * 2.5, h * .63);
    c.quadraticCurveTo(cx + i * w * .055, h * .81, cx + i * w * .095, h * .965);
    c.stroke();
  }
  // binding: twine wraps with knot over a pink band, stitched seam
  c.fillStyle = grad(c, cx - 14, h * .555, 28, h * .10, '#c96a8c', '#a34a6e');
  rr(c, cx - 14, h * .555, 28, h * .095, 7); c.fill();
  c.strokeStyle = 'rgba(255,235,245,0.55)'; c.lineWidth = 2; c.setLineDash([4, 3.5]);
  line(c, cx - 10, h * .575, cx + 10, h * .575);
  line(c, cx - 10, h * .632, cx + 10, h * .632);
  c.setLineDash([]);
  c.strokeStyle = '#8a5f38'; c.lineWidth = 3.5; c.lineCap = 'round';
  for (let i = 0; i < 3; i++) line(c, cx - 15, h * (.655 + i * .026), cx + 15, h * (.648 + i * .026));
  circ(c, cx + 15, h * .672, 4.5); c.fillStyle = '#8a5f38'; c.fill();
  c.strokeStyle = '#8a5f38'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(cx + 16, h * .678);
  c.quadraticCurveTo(cx + 24, h * .71, cx + 19, h * .74); c.stroke();
}
function dusterSprite(c, w, h) {
  const cx = w / 2, R = rng(313);
  // handle with grain, end cap and hanging hole
  c.fillStyle = grad(c, cx - 4.5, h * .55, 9, h * .45, '#c08a4e', '#96683e');
  rr(c, cx - 4.5, h * .55, 9, h * .44, 4.5); c.fill();
  c.strokeStyle = 'rgba(110,70,35,0.55)'; c.lineWidth = 1.8;
  c.beginPath(); c.moveTo(cx - 1.5, h * .62);
  c.bezierCurveTo(cx + 1, h * .74, cx - 2, h * .86, cx, h * .96); c.stroke();
  c.fillStyle = 'rgba(255,235,200,0.45)'; c.fillRect(cx - 3.2, h * .60, 2.2, h * .34);
  circ(c, cx, h * .955, 3); c.fillStyle = '#5a3d24'; c.fill();
  ell(c, cx, h * .992, 7, 3.5); c.fillStyle = '#7c522e'; c.fill();
  // layered feathers: back plumes, mid plumes, fluffy front down
  const cols = ['#f7c3d4', '#fdf6ec', '#a8d8ea', '#f2a9c4'];
  const feather = (ang, len, wid, col, alpha) => {
    const tx = cx + Math.cos(ang) * len, ty = h * .58 + Math.sin(ang) * len;
    const mx = cx + Math.cos(ang) * len * .55, my = h * .58 + Math.sin(ang) * len * .55;
    c.save(); c.globalAlpha = alpha;
    c.strokeStyle = col; c.lineCap = 'round'; c.lineWidth = wid;
    c.beginPath(); c.moveTo(cx, h * .58);
    c.quadraticCurveTo(mx + Math.cos(ang + Math.PI / 2) * 5,
      my + Math.sin(ang + Math.PI / 2) * 5, tx, ty);
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.65)'; c.lineWidth = Math.max(1.6, wid * .32);
    c.beginPath(); c.moveTo(cx, h * .58);
    c.quadraticCurveTo(mx, my, tx, ty); c.stroke();
    c.strokeStyle = col; c.lineWidth = 1.8;
    for (let b = .35; b < .95; b += .15) {
      const bx = cx + Math.cos(ang) * len * b, by = h * .58 + Math.sin(ang) * len * b;
      const bl = wid * 1.15 * (1 - b * .45);
      line(c, bx, by, bx + Math.cos(ang + .85) * bl, by + Math.sin(ang + .85) * bl);
      line(c, bx, by, bx + Math.cos(ang - .85) * bl, by + Math.sin(ang - .85) * bl);
    }
    c.restore();
  };
  for (let i = 0; i < 15; i++) {
    const a = -Math.PI / 2 + (i / 14 - .5) * 1.65;
    feather(a, h * (0.36 + (i % 3) * 0.055), 8.5, shade(cols[i % 4], 0.92), 0.92);
  }
  for (let i = 0; i < 13; i++) {
    const a = -Math.PI / 2 + (i / 12 - .5) * 1.4 + 0.05;
    feather(a, h * (0.33 + ((i + 1) % 3) * 0.05), 7.5, cols[(i + 1) % 4], 0.96);
  }
  for (let i = 0; i < 11; i++) {
    const a = -Math.PI / 2 + (i / 10 - .5) * 1.1;
    feather(a, h * (0.27 + (i % 2) * 0.045), 6.5, i % 2 ? '#fff6fa' : '#fbd9e6', 0.98);
  }
  // stray down puffs at the plume edges
  c.fillStyle = 'rgba(255,246,250,0.85)';
  for (let i = 0; i < 12; i++) {
    const a = -Math.PI / 2 + (R() - .5) * 1.7;
    const d = h * (.30 + R() * .16);
    circ(c, cx + Math.cos(a) * d, h * .58 + Math.sin(a) * d, 3 + R() * 3.5); c.fill();
  }
  // brass ferrule clamping the plumes to the handle, with crimp rings
  c.fillStyle = metalSheen(c, cx - 7.5, h * .535, 15, h * .085, '#c9a24d');
  rr(c, cx - 7.5, h * .535, 15, h * .085, 5); c.fill();
  c.strokeStyle = 'rgba(110,80,30,0.65)'; c.lineWidth = 2.2;
  line(c, cx - 7.5, h * .558, cx + 7.5, h * .558);
  line(c, cx - 7.5, h * .592, cx + 7.5, h * .592);
  c.fillStyle = 'rgba(255,250,230,0.8)'; rr(c, cx - 4.5, h * .54, 3.2, h * .075, 2); c.fill();
}

/* --- 18 pond (top-down) --- */
function pondSprite(c, w, h) {
  // Top-down garden pond: irregular mossy stone rim, depth-graded water
  // with caustic light, broken ripples, veined lily pads and a layered
  // lotus, curved reed blades with cattails. Koi swim over it (renderer).
  const cx = w / 2, cy = h / 2, R = rng(181);
  c.fillStyle = 'rgba(30,36,24,0.20)'; ell(c, cx, cy + h * .035, w * .49, h * .465); c.fill();
  // dark soil/moss bed showing between the rim stones
  ell(c, cx, cy, w * .485, h * .46); c.fillStyle = '#4a4234'; c.fill();
  for (let i = 0; i < 26; i++) {
    const a = R() * Math.PI * 2;
    ell(c, cx + Math.cos(a) * w * .465, cy + Math.sin(a) * h * .44, 12 + R() * 16, 7 + R() * 8, a);
    c.fillStyle = R() > .45 ? 'rgba(84,120,70,0.55)' : 'rgba(60,52,40,0.6)'; c.fill();
  }
  // water: shallow lit edge, deep centre, sky reflection top-left
  const g = c.createRadialGradient(cx - w * .10, cy - h * .12, 24, cx, cy, w * .48);
  g.addColorStop(0, '#82c9c9'); g.addColorStop(.45, '#419cae');
  g.addColorStop(.82, '#2d7a90'); g.addColorStop(1, '#256a80');
  ell(c, cx, cy, w * .44, h * .42); c.fillStyle = g; c.fill();
  c.save(); ell(c, cx, cy, w * .44, h * .42); c.clip();
  c.fillStyle = 'rgba(18,80,100,0.28)'; // deep patches
  ell(c, cx + w * .17, cy + h * .17, w * .23, h * .21, .4); c.fill();
  ell(c, cx - w * .25, cy + h * .05, w * .15, h * .17, -.3); c.fill();
  ell(c, cx - w * .16, cy - h * .20, w * .20, h * .13, -.35); // sky sheen
  c.fillStyle = 'rgba(240,252,250,0.16)'; c.fill();
  for (let i = 0; i < 30; i++) { // pebbles in the shallows near the rim
    const a = R() * Math.PI * 2, d = .80 + R() * .17;
    ell(c, cx + Math.cos(a) * w * .44 * d, cy + Math.sin(a) * h * .42 * d, 4 + R() * 7, 3 + R() * 4, a);
    c.fillStyle = R() > .5 ? 'rgba(220,235,225,0.20)' : 'rgba(30,80,95,0.22)'; c.fill();
  }
  c.lineCap = 'round'; // caustic light web: short wavy arcs
  for (let i = 0; i < 34; i++) {
    const px = cx + (R() - .5) * w * .78, py = cy + (R() - .5) * h * .72;
    const s = 12 + R() * 26, a = R() * Math.PI;
    c.strokeStyle = `rgba(235,255,252,${.08 + R() * .12})`; c.lineWidth = 2.4;
    c.beginPath(); c.moveTo(px - Math.cos(a) * s, py - Math.sin(a) * s * .5);
    c.quadraticCurveTo(px, py - s * .22, px + Math.cos(a) * s, py + Math.sin(a) * s * .5);
    c.stroke();
  }
  // broken ripple arcs around pad/reed points (not perfect rings)
  const ripple = (px, py, r) => {
    for (let k = 0; k < 3; k++) {
      c.strokeStyle = `rgba(255,255,255,${.34 - k * .09})`; c.lineWidth = 2.6;
      const start = R() * Math.PI * 2;
      c.beginPath();
      c.ellipse(px, py, r * (1 + k * .42), r * .72 * (1 + k * .42), 0, start, start + 2.4 + R() * 1.6);
      c.stroke();
    }
  };
  ripple(cx - w * .29, cy - h * .19, 30);
  ripple(cx + w * .30, cy + h * .19, 36);
  ripple(cx + w * .05, cy - h * .26, 22);
  // lily pads: notch, upturned rim, radiating veins, water shadow
  const pad = (x, y, r, rot, col) => {
    ell(c, x + 4, y + 6, r * .98, r * .9); c.fillStyle = 'rgba(14,64,80,0.30)'; c.fill();
    c.save(); c.translate(x, y); c.rotate(rot);
    const pg = c.createRadialGradient(-r * .3, -r * .3, r * .1, 0, 0, r);
    pg.addColorStop(0, shade(col, 1.18)); pg.addColorStop(1, shade(col, .82));
    c.beginPath(); c.moveTo(0, 0);
    c.arc(0, 0, r, .42, Math.PI * 2 - .42); c.closePath();
    c.fillStyle = pg; c.fill();
    c.strokeStyle = shade(col, 1.30); c.lineWidth = 3.5;
    c.beginPath(); c.arc(0, 0, r - 2, .5, Math.PI * 2 - .5); c.stroke();
    c.strokeStyle = 'rgba(235,255,235,0.35)'; c.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const a = .65 + i * (Math.PI * 2 - 1.3) / 6;
      c.beginPath(); c.moveTo(0, 0);
      c.quadraticCurveTo(Math.cos(a) * r * .5, Math.sin(a) * r * .5,
        Math.cos(a) * r * .86, Math.sin(a) * r * .86);
      c.stroke();
    }
    circ(c, 0, 0, 3.5); c.fillStyle = shade(col, 1.25); c.fill();
    c.restore();
  };
  pad(cx - w * .29, cy - h * .19, 36, .7, '#3e9e6a');
  pad(cx + w * .30, cy + h * .20, 42, 2.6, '#35915e');
  pad(cx + w * .14, cy + h * .30, 27, 4.4, '#46a86e');
  pad(cx - w * .08, cy + h * .28, 21, 1.9, '#2f8a58');
  // lotus: layered petals + stamen centre, and a bud
  const lotus = (x, y, s) => {
    ell(c, x + 3, y + 5, s * 1.05, s * .8); c.fillStyle = 'rgba(14,64,80,0.25)'; c.fill();
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + .3;
      ell(c, x + Math.cos(a) * s * .62, y + Math.sin(a) * s * .5, s * .55, s * .34, a);
      c.fillStyle = '#efa9c4'; c.fill();
    }
    for (let i = 0; i < 5; i++) {
      const a = (i + .5) / 5 * Math.PI * 2 + .3;
      ell(c, x + Math.cos(a) * s * .40, y + Math.sin(a) * s * .32, s * .46, s * .28, a);
      c.fillStyle = '#fbd9e6'; c.fill();
    }
    circ(c, x, y, s * .30); c.fillStyle = '#ffd166'; c.fill();
    c.fillStyle = 'rgba(160,100,30,0.6)';
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2;
      circ(c, x + Math.cos(a) * s * .17, y + Math.sin(a) * s * .17, 1.8); c.fill();
    }
  };
  lotus(cx + w * .305, cy + h * .165, 19);
  lotus(cx - w * .295, cy - h * .235, 13);
  c.strokeStyle = '#2f8a58'; c.lineWidth = 4; c.lineCap = 'round';
  c.beginPath(); c.moveTo(cx + w * .20, cy + h * .26);
  c.quadraticCurveTo(cx + w * .215, cy + h * .16, cx + w * .20, cy + h * .10); c.stroke();
  ell(c, cx + w * .20, cy + h * .075, 8, 13, .15); c.fillStyle = '#f2a9c0'; c.fill();
  ell(c, cx + w * .20 - 3, cy + h * .06, 4, 8, .15); c.fillStyle = '#fbd9e6'; c.fill();
  for (let i = 0; i < 5; i++)
    sparkle(c, cx + (R() - .5) * w * .7, cy + (R() - .5) * h * .6, 5 + R() * 4, 'rgba(255,255,255,0.65)');
  c.restore();
  // inner rim shadow on the water edge
  ell(c, cx, cy, w * .44, h * .42);
  c.strokeStyle = 'rgba(20,60,70,0.35)'; c.lineWidth = 7; c.stroke();
  // irregular rim stones: varied size, tone, rotation, mossy tops
  const stones = 24;
  for (let i = 0; i < stones; i++) {
    const a = i / stones * Math.PI * 2 + (R() - .5) * .08;
    const sx = cx + Math.cos(a) * w * .462, sy = cy + Math.sin(a) * h * .442;
    const sw = w * (.085 + R() * .045), sh = h * (.085 + R() * .04);
    c.save(); c.translate(sx, sy); c.rotate(a + Math.PI / 2 + (R() - .5) * .35);
    ell(c, 2, 4, sw * .52, sh * .52); c.fillStyle = 'rgba(30,28,20,0.35)'; c.fill();
    const tone = shade('#a89a84', 0.88 + R() * 0.26);
    c.beginPath(); // lumpy rounded stone outline
    for (let k = 0; k <= 8; k++) {
      const ka = k / 8 * Math.PI * 2, jitter = .88 + R() * .2;
      const px = Math.cos(ka) * sw * .52 * jitter, py = Math.sin(ka) * sh * .52 * jitter;
      if (k === 0) c.moveTo(px, py);
      else c.quadraticCurveTo(Math.cos(ka - .39) * sw * .56, Math.sin(ka - .39) * sh * .56, px, py);
    }
    c.closePath(); c.fillStyle = tone; c.fill();
    ell(c, -sw * .16, -sh * .20, sw * .30, sh * .24, -.3);
    c.fillStyle = 'rgba(255,250,235,0.38)'; c.fill();
    if (R() > .45) { // moss patch
      ell(c, sw * .18, sh * .14, sw * .24, sh * .18, .4);
      c.fillStyle = 'rgba(96,140,80,0.55)'; c.fill();
    }
    for (let k = 0; k < 7; k++) {
      c.fillStyle = R() > .5 ? 'rgba(255,250,235,0.25)' : 'rgba(90,78,58,0.25)';
      c.fillRect((R() - .5) * sw * .8, (R() - .5) * sh * .8, 3, 3);
    }
    c.restore();
  }
  // reeds: curved blades + cattails at both lower corners, small tuft top-right
  const reeds = (bx, by, scale, flip) => {
    c.lineCap = 'round';
    for (let i = -3; i <= 3; i++) {
      const lean = i * 9 * flip, tall = h * (.30 - Math.abs(i) * .028) * scale;
      c.strokeStyle = ['#2f8a58', '#3e9e6a', '#26573a'][(i + 3) % 3];
      c.lineWidth = 5.5 - Math.abs(i) * .5;
      c.beginPath(); c.moveTo(bx + i * 8, by);
      c.quadraticCurveTo(bx + i * 8 + lean * .4, by - tall * .6, bx + i * 8 + lean, by - tall);
      c.stroke();
    }
    for (const i of [-1, 1]) { // cattails
      const tx = bx + i * 15 * flip, ty = by - h * .27 * scale;
      c.strokeStyle = '#3a7f50'; c.lineWidth = 4;
      line(c, bx + i * 8, by, tx, ty + 16);
      ell(c, tx, ty, 6.5, 17); c.fillStyle = '#7a5230'; c.fill();
      ell(c, tx - 2, ty - 5, 2.4, 10); c.fillStyle = 'rgba(255,230,195,0.5)'; c.fill();
      c.strokeStyle = '#a8763e'; c.lineWidth = 3;
      line(c, tx, ty - 16, tx + 2 * flip, ty - 30);
    }
  };
  reeds(w * .075, h * .90, 1, 1);
  reeds(w * .925, h * .90, 1, -1);
  reeds(w * .86, h * .30, .55, -1);
}

/* --- 19 bench --- */
function benchSprite(c, w, h, variant) {
  const wood = variant ? '#a9713d' : '#b9834f', iron = '#3a4a4a';
  seatShadow(c, w * .5, h * .975, w * .46, h * .045, .20);
  // iron side frames with scrolls, arm supports and disc feet
  for (const sx of [.09, .91]) {
    c.strokeStyle = iron; c.lineWidth = 13; c.lineCap = 'round';
    line(c, w * sx, h * .30, w * sx, h * .96);
    line(c, w * sx, h * .62, w * (sx + (sx < .5 ? .055 : -.055)), h * .62);
    c.beginPath(); c.arc(w * sx, h * .80, w * .035, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 3;
    line(c, w * sx - 4, h * .34, w * sx - 4, h * .92);
    ell(c, w * sx, h * .972, w * .055, 8); c.fillStyle = '#26332f'; c.fill();
    ell(c, w * sx, h * .965, w * .055, 8); c.fillStyle = iron; c.fill();
  }
  // grained slats: back row, then seat row stepping toward the viewer
  const slat = (y, hh, tone, seed) => {
    c.fillStyle = 'rgba(0,0,0,0.20)'; rr(c, w * .05, y + hh - 2, w * .90, 7, 3.5); c.fill();
    c.fillStyle = grad(c, 0, y, w, hh, shade(wood, tone + .16), shade(wood, tone));
    rr(c, w * .045, y, w * .91, hh, 13); c.fill();
    c.save(); rr(c, w * .045, y, w * .91, hh, 13); c.clip();
    const R = rng(seed);
    for (let g2 = 0; g2 < 3; g2++) {
      const gy = y + hh * (.28 + g2 * .24), amp = 1.5 + R() * 2;
      c.strokeStyle = 'rgba(110,66,30,0.34)'; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(w * .055, gy);
      for (let px = w * .055; px <= w * .945; px += w / 6)
        c.quadraticCurveTo(px + w / 12, gy + (R() - .5) * amp * 2, px + w / 6, gy + (R() - .5) * amp);
      c.stroke();
    }
    c.fillStyle = 'rgba(255,240,210,0.32)'; c.fillRect(w * .045, y, w * .91, 4.5);
    c.fillStyle = 'rgba(0,0,0,0.16)'; c.fillRect(w * .045, y + hh - 5, w * .91, 5);
    c.restore();
    for (const bx of [.09, .91]) {
      circ(c, w * bx, y + hh / 2, 5.5); c.fillStyle = '#5a3d24'; c.fill();
      c.strokeStyle = 'rgba(30,20,10,0.8)'; c.lineWidth = 2;
      line(c, w * bx - 3, y + hh / 2, w * bx + 3, y + hh / 2);
      circ(c, w * bx - 1.8, y + hh / 2 - 1.8, 1.8); c.fillStyle = 'rgba(255,240,210,0.8)'; c.fill();
    }
  };
  for (let i = 0; i < 3; i++) slat(h * (.08 + i * .17), h * .125, 1.02, 290 + i * 7);
  for (let i = 0; i < 3; i++) slat(h * (.585 + i * .10), h * .095, 1.14 - i * .07, 320 + i * 7);
  c.fillStyle = shade(wood, 0.72); rr(c, w * .045, h * .875, w * .91, h * .05, 10); c.fill();
  c.fillStyle = 'rgba(255,240,210,0.22)'; rr(c, w * .045, h * .875, w * .91, 4, 2); c.fill();
  // iron legs below the seat front
  c.strokeStyle = iron; c.lineWidth = 13; c.lineCap = 'round';
  line(c, w * .09, h * .90, w * .09, h * .965);
  line(c, w * .91, h * .90, w * .91, h * .965);
  // plump seat cushion with piping and corner creases
  c.fillStyle = 'rgba(0,0,0,0.25)'; rr(c, w * .14 + 3, h * .60 + 5, w * .30, h * .12, 20); c.fill();
  c.fillStyle = grad(c, 0, h * .585, w, h * .14, shade(variant ? '#2f8f83' : '#e07856', 1.16), variant ? '#2f8f83' : '#e07856');
  rr(c, w * .14, h * .60, w * .30, h * .12, 20); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.20)'; ell(c, w * .26, h * .635, w * .09, h * .03); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.48)'; c.lineWidth = 3.5;
  rr(c, w * .165, h * .62, w * .25, h * .08, 15); c.stroke();
  c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 2.5; c.lineCap = 'round';
  line(c, w * .175, h * .628, w * .21, h * .648); line(c, w * .405, h * .628, w * .37, h * .648);
  // open book: cover, page block, ruled text, centre crease shadow
  c.save(); c.translate(w * .68, h * .665); c.rotate(-0.10);
  c.fillStyle = 'rgba(40,26,14,0.28)'; rr(c, -40, -9, 84, 26, 6); c.fill();
  c.fillStyle = grad(c, -42, -13, 84, 26, '#c96a8d', '#a34a6c'); rr(c, -42, -13, 84, 26, 6); c.fill();
  c.fillStyle = '#fdfaf2'; rr(c, -37, -10, 35, 20, 4); c.fill(); rr(c, 2, -10, 35, 20, 4); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(-3, -10, 6, 20);
  c.fillStyle = 'rgba(100,110,130,0.6)';
  for (let i = 0; i < 2; i++) {
    c.fillRect(-31, -5 + i * 8, 24 - i * 5, 3.5);
    c.fillRect(8, -5 + i * 8, 24 - (1 - i) * 5, 3.5);
  }
  c.restore();
  // mug with handle and coffee
  c.strokeStyle = '#f4b942'; c.lineWidth = 6;
  c.beginPath(); c.arc(w * .845 + 29, h * .615 + 16, 9.5, -1.2, 1.2); c.stroke();
  c.fillStyle = grad(c, w * .845, h * .6, 28, h * .16, '#ffd166', '#f4b942');
  rr(c, w * .845, h * .615, 28, 34, 7); c.fill();
  ell(c, w * .845 + 14, h * .615 + 3, 14, 6); c.fillStyle = '#6b4226'; c.fill();
  ell(c, w * .845 + 11, h * .615 + 2, 6.5, 2.8); c.fillStyle = 'rgba(232,181,126,0.85)'; c.fill();
  c.fillStyle = 'rgba(255,255,255,0.45)'; rr(c, w * .845 + 4.5, h * .615 + 9, 5, 19, 2.5); c.fill();
}

/* --- 20 arcade cabinet --- */
function arcadeSprite(c, w, h, variant) {
  const body = variant ? '#2f8f83' : '#6a4a9e', trim = variant ? '#ffd166' : '#ff9db0';
  const R = rng(variant ? 77 : 71);
  // side cheek with perspective, side art stripes and T-molding edge
  c.fillStyle = grad(c, w * .84, 0, w * .16, h, shade(body, 0.82), shade(body, 0.58));
  c.beginPath(); c.moveTo(w * .86, h * .06); c.lineTo(w * .98, h * .13);
  c.lineTo(w * .98, h * .97); c.lineTo(w * .86, h * .97); c.closePath(); c.fill();
  c.save();
  c.beginPath(); c.moveTo(w * .86, h * .06); c.lineTo(w * .98, h * .13);
  c.lineTo(w * .98, h * .97); c.lineTo(w * .86, h * .97); c.closePath(); c.clip();
  c.fillStyle = trim;
  c.beginPath(); c.moveTo(w * .84, h * .30); c.lineTo(w * 1.0, h * .22);
  c.lineTo(w * 1.0, h * .30); c.lineTo(w * .84, h * .42); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.35)';
  c.beginPath(); c.moveTo(w * .84, h * .45); c.lineTo(w * 1.0, h * .36);
  c.lineTo(w * 1.0, h * .41); c.lineTo(w * .84, h * .53); c.closePath(); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(w * .955, 0, w * .03, h);
  c.restore();
  // front cabinet: vertical gradient, lit left edge, shaded right edge
  c.fillStyle = grad(c, 0, 0, w, h, shade(body, 1.14), shade(body, 0.92));
  rr(c, w * .06, h * .04, w * .82, h * .94, 18); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.20)'; rr(c, w * .06, h * .04, w * .035, h * .94, 14); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.20)'; rr(c, w * .845, h * .04, w * .035, h * .94, 14); c.fill();
  c.strokeStyle = 'rgba(20,14,34,0.45)'; c.lineWidth = 3;
  rr(c, w * .06, h * .04, w * .82, h * .94, 18); c.stroke();
  // top trim strip with end caps
  c.fillStyle = grad(c, 0, h * .04, w, h * .05, shade(trim, 1.15), trim);
  rr(c, w * .06, h * .04, w * .82, h * .045, 14); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.55)'; rr(c, w * .09, h * .047, w * .76, h * .012, 5); c.fill();
  // marquee: recessed light box, bulb rows, pixel lettering blocks, star
  c.fillStyle = 'rgba(0,0,0,0.35)'; rr(c, w * .125, h * .10, w * .69, h * .125, 12); c.fill();
  c.fillStyle = grad(c, 0, h * .105, w, h * .115, '#3a3054', '#241d3a');
  rr(c, w * .13, h * .105, w * .68, h * .115, 11); c.fill();
  const glow = c.createRadialGradient(w * .47, h * .162, 4, w * .47, h * .162, w * .40);
  glow.addColorStop(0, 'rgba(255,209,102,0.50)'); glow.addColorStop(1, 'rgba(255,209,102,0)');
  c.fillStyle = glow; c.fillRect(w * .05, h * .03, w * .85, h * .28);
  for (let i = 0; i < 7; i++) {
    for (const by of [.122, .202]) {
      circ(c, w * (.18 + i * .097), h * by, 6.5);
      c.fillStyle = 'rgba(255,240,200,0.35)'; c.fill();
      circ(c, w * (.18 + i * .097), h * by, 4);
      c.fillStyle = (i + (by > .15 ? 1 : 0)) % 2 ? '#7ee0c8' : '#ff9db0'; c.fill();
      circ(c, w * (.18 + i * .097) - 1.4, h * by - 1.4, 1.5);
      c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
    }
  }
  // chunky pixel letters spelling the cabinet name, variant-tinted
  const letters = variant
    ? ['1110 1001 1000 1110', '1111 1000 1110 1000', '1111 1010 1010 1001', '1111 1000 1110 1000']
    : ['1111 1000 1110 1000', '1111 1001 1111 1001', '1001 1010 1100 1001', '1111 1000 1110 1000'];
  const lw = w * .028, lh = h * .0135, lx0 = w * .47 - lw * 9.5, ly0 = h * .140;
  letters.forEach((glyph, li) => {
    glyph.split(' ').forEach((row, j) => {
      for (let i = 0; i < 4; i++) if (row[i] === '1') {
        c.fillStyle = 'rgba(0,0,0,0.45)';
        c.fillRect(lx0 + (li * 5 + i) * lw + 1.5, ly0 + j * lh + 2, lw * .86, lh * .82);
        c.fillStyle = li % 2 ? '#7ee0c8' : '#ffd166';
        c.fillRect(lx0 + (li * 5 + i) * lw, ly0 + j * lh, lw * .86, lh * .82);
      }
    });
  });
  // speaker slots between marquee and screen
  c.fillStyle = 'rgba(0,0,0,0.38)';
  for (let i = 0; i < 9; i++) { rr(c, w * (.20 + i * .068), h * .232, w * .038, h * .010, 3); c.fill(); }
  // screen bezel: outer shadow, bevel highlight, inner recess
  c.fillStyle = 'rgba(0,0,0,0.35)'; rr(c, w * .115, h * .252, w * .71, h * .35, 15); c.fill();
  c.fillStyle = grad(c, 0, h * .255, w, h * .34, '#313743', '#1c2029');
  rr(c, w * .12, h * .255, w * .70, h * .34, 14); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 2.5;
  rr(c, w * .135, h * .263, w * .67, h * .324, 11); c.stroke();
  const sg = c.createLinearGradient(0, h * .27, 0, h * .58);
  sg.addColorStop(0, '#22366b'); sg.addColorStop(.55, '#173a5e'); sg.addColorStop(1, '#0f3446');
  c.fillStyle = sg; rr(c, w * .165, h * .285, w * .61, h * .28, 9); c.fill();
  c.save(); rr(c, w * .165, h * .285, w * .61, h * .28, 9); c.clip();
  // starfield in two depths
  for (let i = 0; i < 34; i++) {
    const sx = w * (.18 + R() * .58), sy = h * (.29 + R() * .26), big = R() > .78;
    c.fillStyle = big ? 'rgba(255,255,255,0.95)' : 'rgba(200,225,255,0.55)';
    c.fillRect(sx, sy, big ? 4 : 2.6, big ? 4 : 2.6);
  }
  // distant pixel planet + ground line
  circ(c, w * .70, h * .345, w * .045); c.fillStyle = 'rgba(255,157,176,0.85)'; c.fill();
  c.strokeStyle = 'rgba(255,209,102,0.8)'; c.lineWidth = 3;
  ell(c, w * .70, h * .345, w * .075, w * .022, -0.35); c.stroke();
  c.fillStyle = 'rgba(126,224,200,0.5)'; c.fillRect(w * .165, h * .552, w * .61, 3);
  // pixel invader with shaded lower rows and glowing eyes
  const px = w * .045, ix = w * .47 - px * 3.5, iy = h * .330;
  const inv = ['1000001', '0100010', '1111111', '1101011', '1111111', '0010100', '0100010'];
  inv.forEach((row, j) => {
    for (let i = 0; i < 7; i++) if (row[i] === '1') {
      c.fillStyle = shade(variant ? '#7ee0c8' : '#9fe870', 1.08 - j * 0.07);
      c.fillRect(ix + i * px, iy + j * px * .92, px * .9, px * .82);
    }
  });
  c.fillStyle = '#123a2a';
  c.fillRect(ix + 2 * px, iy + 3 * px * .92, px * .9, px * .5);
  c.fillRect(ix + 4 * px, iy + 3 * px * .92, px * .9, px * .5);
  // player ship with canopy, wings and engine glow
  const shipGlow = c.createRadialGradient(w * .47, h * .552, 2, w * .47, h * .552, w * .09);
  shipGlow.addColorStop(0, 'rgba(255,157,80,0.9)'); shipGlow.addColorStop(1, 'rgba(255,157,80,0)');
  c.fillStyle = shipGlow; c.fillRect(w * .38, h * .50, w * .18, h * .07);
  c.fillStyle = '#e0483e';
  c.beginPath(); c.moveTo(w * .40, h * .545); c.lineTo(w * .345, h * .562); c.lineTo(w * .415, h * .562); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(w * .54, h * .545); c.lineTo(w * .595, h * .562); c.lineTo(w * .525, h * .562); c.closePath(); c.fill();
  c.fillStyle = '#ffd166';
  c.beginPath(); c.moveTo(w * .47, h * .498); c.lineTo(w * .545, h * .560); c.lineTo(w * .395, h * .560); c.closePath(); c.fill();
  c.fillStyle = '#5b7fb8';
  c.beginPath(); c.moveTo(w * .47, h * .518); c.lineTo(w * .50, h * .548); c.lineTo(w * .44, h * .548); c.closePath(); c.fill();
  // shots with bright cores
  for (const [sx, sy, sl] of [[.462, .452, 24], [.30, .40, 19], [.63, .428, 19]]) {
    c.fillStyle = 'rgba(255,120,150,0.55)'; c.fillRect(w * sx - 2, h * sy, 10, sl);
    c.fillStyle = '#ffd9e2'; c.fillRect(w * sx + 1, h * sy, 4, sl);
  }
  // CRT scanlines + corner vignette + glass reflection
  c.fillStyle = 'rgba(0,0,0,0.13)';
  for (let y = h * .29; y < h * .56; y += 6) c.fillRect(w * .165, y, w * .61, 2);
  const vg = c.createRadialGradient(w * .47, h * .425, w * .18, w * .47, h * .425, w * .46);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,10,0.38)');
  c.fillStyle = vg; c.fillRect(w * .165, h * .285, w * .61, h * .28);
  c.fillStyle = 'rgba(255,255,255,0.13)';
  c.beginPath(); c.moveTo(w * .53, h * .285); c.lineTo(w * .74, h * .285);
  c.lineTo(w * .47, h * .565); c.lineTo(w * .32, h * .565); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.07)';
  c.beginPath(); c.moveTo(w * .76, h * .285); c.lineTo(w * .80, h * .285);
  c.lineTo(w * .53, h * .565); c.lineTo(w * .49, h * .565); c.closePath(); c.fill();
  c.restore();
  // control deck: sloped panel, front lip, printed ring art
  c.fillStyle = 'rgba(0,0,0,0.30)';
  c.beginPath(); c.moveTo(w * .08, h * .632); c.lineTo(w * .90, h * .632);
  c.lineTo(w * .965, h * .738); c.lineTo(w * .015, h * .738); c.closePath(); c.fill();
  c.fillStyle = grad(c, 0, h * .62, w, h * .11, shade(body, 0.98), shade(body, 0.78));
  c.beginPath(); c.moveTo(w * .08, h * .625); c.lineTo(w * .90, h * .625);
  c.lineTo(w * .96, h * .73); c.lineTo(w * .02, h * .73); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 3;
  line(c, w * .085, h * .628, w * .895, h * .628);
  c.strokeStyle = 'rgba(255,255,255,0.20)'; c.lineWidth = 3;
  ell(c, w * .315, h * .688, w * .105, h * .034); c.stroke();
  ell(c, w * .645, h * .680, w * .175, h * .042); c.stroke();
  // joystick: dust washer, shaft, glossy ball
  ell(c, w * .305, h * .700, w * .062, h * .016); c.fillStyle = '#22262f'; c.fill();
  ell(c, w * .305, h * .696, w * .05, h * .012); c.fillStyle = '#3a404c'; c.fill();
  c.strokeStyle = '#22262f'; c.lineWidth = 8; c.lineCap = 'round';
  line(c, w * .305, h * .698, w * .338, h * .642);
  c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 2.5;
  line(c, w * .312, h * .690, w * .340, h * .648);
  circ(c, w * .342, h * .634, 16);
  c.fillStyle = grad(c, 0, h * .60, w, h * .07, '#ff7a6a', '#c93327'); c.fill();
  ell(c, w * .336, h * .624, 6, 4.5, -0.5); c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
  // buttons: dark rim, domed top, specular dot
  const btns = ['#ffd166', '#7ee0c8', '#ff9db0', '#5b7fb8'];
  btns.forEach((col, i) => {
    const bx = w * (.555 + (i % 2) * .155), by = h * (.658 + ((i / 2) | 0) * .046);
    ell(c, bx, by + 3, 18, 12.5); c.fillStyle = 'rgba(0,0,0,0.4)'; c.fill();
    ell(c, bx, by, 17, 12); c.fillStyle = shade(col, 0.72); c.fill();
    ell(c, bx, by - 2.5, 15, 10); c.fillStyle = grad(c, 0, by - 13, w, 22, shade(col, 1.22), col); c.fill();
    ell(c, bx - 5, by - 6, 5.5, 3.2, -0.4); c.fillStyle = 'rgba(255,255,255,0.8)'; c.fill();
  });
  // coin door: inset panel, hinges, sheened plates, slots, return buttons, lock
  c.fillStyle = 'rgba(0,0,0,0.30)'; rr(c, w * .155, h * .772, w * .63, h * .158, 12); c.fill();
  c.fillStyle = grad(c, 0, h * .775, w, h * .15, shade(body, 0.86), shade(body, 0.70));
  rr(c, w * .16, h * .775, w * .62, h * .15, 11); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.18)'; c.lineWidth = 2.5;
  rr(c, w * .175, h * .783, w * .59, h * .134, 9); c.stroke();
  c.fillStyle = 'rgba(0,0,0,0.4)';
  rr(c, w * .163, h * .80, w * .018, h * .035, 4); c.fill();
  rr(c, w * .163, h * .875, w * .018, h * .035, 4); c.fill();
  for (const sx of [.30, .58]) {
    c.fillStyle = metalSheen(c, w * sx, h * .80, w * .13, h * .085, '#c7ccd4');
    rr(c, w * sx, h * .80, w * .13, h * .085, 7); c.fill();
    c.strokeStyle = 'rgba(40,48,60,0.55)'; c.lineWidth = 2;
    rr(c, w * sx, h * .80, w * .13, h * .085, 7); c.stroke();
    c.fillStyle = '#22262f'; rr(c, w * (sx + .048), h * .810, w * .034, h * .042, 4); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.65)'; c.fillRect(w * (sx + .048), h * .810, 2.5, h * .042);
    circ(c, w * (sx + .065), h * .870, 6.5); c.fillStyle = '#8d95a1'; c.fill();
    circ(c, w * (sx + .065), h * .868, 5); c.fillStyle = '#e0483e'; c.fill();
    circ(c, w * (sx + .058), h * .864, 1.8); c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
  }
  circ(c, w * .735, h * .85, 7); c.fillStyle = metalSheen(c, w * .71, h * .83, w * .05, h * .04, '#c7ccd4'); c.fill();
  circ(c, w * .735, h * .85, 2.6); c.fillStyle = '#22262f'; c.fill();
  // kick plate with real vent rows + feet shadow line
  c.fillStyle = '#241d3a'; rr(c, w * .06, h * .938, w * .82, h * .042, 8); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.16)';
  for (let r2 = 0; r2 < 2; r2++)
    for (let i = 0; i < 10; i++) { rr(c, w * (.14 + i * .07), h * (.947 + r2 * .016), w * .042, 3.5, 2); c.fill(); }
}

/* --- 21 game table (board games) --- */
function gameTableSprite(c, w, h) {
  const R = rng(213);
  // legs with taper shading, stretchers and foot pads
  for (const lx of [.09, .91]) {
    c.fillStyle = grad(c, w * lx - 13, 0, 26, h, '#6e5138', '#463322');
    c.beginPath(); c.moveTo(w * lx - 13, h * .72); c.lineTo(w * lx + 13, h * .72);
    c.lineTo(w * lx + 10, h * .975); c.lineTo(w * lx - 10, h * .975); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,235,200,0.20)'; c.fillRect(w * lx - 11, h * .74, 5, h * .22);
    ell(c, w * lx, h * .982, 15, 5); c.fillStyle = '#33241a'; c.fill();
  }
  c.fillStyle = '#54402c'; rr(c, w * .09, h * .875, w * .82, h * .045, 8); c.fill();
  c.fillStyle = 'rgba(255,235,200,0.16)'; rr(c, w * .09, h * .875, w * .82, h * .014, 6); c.fill();
  // apron / table edge thickness under the top
  c.fillStyle = grad(c, 0, h * .20, w, h * .58, '#7c5636', '#5a3d24');
  rr(c, 6, h * .22, w - 12, h * .56, 36); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.25)'; rr(c, 6, h * .72, w - 12, h * .06, 24); c.fill();
  // wooden top with grain streaks and a polished rim highlight
  c.fillStyle = grad(c, 0, h * .13, w, h * .56, '#d29a5e', '#a9713d');
  rr(c, 6, h * .13, w - 12, h * .56, 36); c.fill();
  c.save(); rr(c, 6, h * .13, w - 12, h * .56, 36); c.clip();
  c.strokeStyle = 'rgba(120,74,38,0.30)'; c.lineCap = 'round';
  for (let i = 0; i < 16; i++) {
    const gy = h * (.16 + R() * .50);
    c.lineWidth = 2 + R() * 2.5;
    c.beginPath(); c.moveTo(-6, gy);
    c.bezierCurveTo(w * .3, gy + (R() - .5) * 14, w * .7, gy + (R() - .5) * 14, w + 6, gy + (R() - .5) * 10);
    c.stroke();
  }
  c.strokeStyle = 'rgba(255,230,190,0.20)';
  for (let i = 0; i < 8; i++) {
    const gy = h * (.17 + R() * .48); c.lineWidth = 2;
    c.beginPath(); c.moveTo(-6, gy); c.quadraticCurveTo(w * .5, gy + (R() - .5) * 12, w + 6, gy); c.stroke();
  }
  const sheen = c.createLinearGradient(0, h * .13, w, h * .69);
  sheen.addColorStop(0, 'rgba(255,245,220,0.20)'); sheen.addColorStop(.45, 'rgba(255,245,220,0)');
  sheen.addColorStop(1, 'rgba(60,35,15,0.16)');
  c.fillStyle = sheen; c.fillRect(0, h * .13, w, h * .56);
  c.restore();
  c.strokeStyle = 'rgba(255,235,200,0.45)'; c.lineWidth = 3.5;
  rr(c, 14, h * .148, w - 28, h * .524, 30); c.stroke();
  // green felt playing inlay, stitched border, nap speckle
  c.fillStyle = 'rgba(0,0,0,0.28)'; rr(c, w * .075, h * .205, w * .85, h * .435, 26); c.fill();
  c.fillStyle = grad(c, 0, h * .195, w, h * .435, '#2e6b52', '#24543f');
  rr(c, w * .075, h * .195, w * .85, h * .435, 26); c.fill();
  c.save(); rr(c, w * .075, h * .195, w * .85, h * .435, 26); c.clip();
  for (let i = 0; i < 240; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)';
    c.fillRect(w * (.08 + R() * .84), h * (.20 + R() * .42), 3, 3);
  }
  const feltLight = c.createRadialGradient(w * .5, h * .36, 20, w * .5, h * .41, w * .55);
  feltLight.addColorStop(0, 'rgba(255,250,220,0.13)'); feltLight.addColorStop(1, 'rgba(0,0,0,0.14)');
  c.fillStyle = feltLight; c.fillRect(w * .075, h * .195, w * .85, h * .435);
  c.restore();
  c.strokeStyle = 'rgba(240,220,180,0.55)'; c.lineWidth = 2.5; c.setLineDash([8, 6]);
  rr(c, w * .09, h * .212, w * .82, h * .401, 21); c.stroke(); c.setLineDash([]);
  // inset checker board: frame, coordinate ticks, shaded squares
  const bx = w * .30, by = h * .205, bs = w * .40, cell = bs / 8, ch = cell * .76;
  c.fillStyle = 'rgba(0,0,0,0.35)'; rr(c, bx - 11, by - 7, bs + 22, ch * 8 + 22, 13); c.fill();
  c.fillStyle = grad(c, 0, by - 12, w, ch * 8 + 24, '#6e4a2c', '#4c3018');
  rr(c, bx - 12, by - 12, bs + 24, ch * 8 + 24, 13); c.fill();
  c.strokeStyle = 'rgba(255,225,180,0.4)'; c.lineWidth = 2.5;
  rr(c, bx - 7, by - 7, bs + 14, ch * 8 + 14, 10); c.stroke();
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
    const darkSq = (i + j) % 2;
    c.fillStyle = darkSq ? grad(c, 0, by + j * ch, w, ch, '#96683e', '#7c522e')
      : grad(c, 0, by + j * ch, w, ch, '#f6e6c6', '#ecd3a8');
    c.fillRect(bx + i * cell, by + j * ch, cell, ch);
    c.fillStyle = 'rgba(255,255,255,0.18)'; c.fillRect(bx + i * cell, by + j * ch, cell, 2);
    c.fillStyle = 'rgba(80,50,20,0.16)'; c.fillRect(bx + i * cell, by + (j + 1) * ch - 2, cell, 2);
  }
  c.fillStyle = 'rgba(255,230,190,0.75)';
  for (let i = 0; i < 8; i++) {
    circ(c, bx + (i + .5) * cell, by - 6, 2.2); c.fill();
    circ(c, bx - 6, by + (i + .5) * ch, 2.2); c.fill();
  }
  // draughts pieces: shadow, bevelled rim, groove rings, crowned pair
  const piece = (i, j, col, crown) => {
    const x = bx + (i + .5) * cell, y = by + (j + .5) * ch;
    ell(c, x + 2, y + 4, cell * .39, ch * .40); c.fillStyle = 'rgba(0,0,0,0.32)'; c.fill();
    ell(c, x, y + 2.5, cell * .39, ch * .40); c.fillStyle = shade(col, 0.62); c.fill();
    ell(c, x, y, cell * .39, ch * .40);
    c.fillStyle = grad(c, 0, y - ch * .4, w, ch * .8, shade(col, 1.28), col); c.fill();
    ell(c, x, y, cell * .27, ch * .27);
    c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 2.5; c.stroke();
    ell(c, x, y, cell * .16, ch * .16);
    c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = 2; c.stroke();
    ell(c, x - cell * .14, y - ch * .17, cell * .11, ch * .09, -0.5);
    c.fillStyle = 'rgba(255,255,255,0.5)'; c.fill();
    if (crown) {
      c.fillStyle = '#ffd166';
      c.beginPath();
      c.moveTo(x - 8, y + 4); c.lineTo(x - 8, y - 4); c.lineTo(x - 3, y + 1);
      c.lineTo(x, y - 6); c.lineTo(x + 3, y + 1); c.lineTo(x + 8, y - 4); c.lineTo(x + 8, y + 4);
      c.closePath(); c.fill();
    }
  };
  [[0, 1], [2, 1], [4, 0], [6, 1], [1, 2], [5, 2]].forEach(([i, j]) => piece(i, j, '#3a3f4a'));
  [[1, 6], [3, 5], [5, 6], [7, 5], [2, 7], [6, 7]].forEach(([i, j]) => piece(i, j, '#e0483e'));
  piece(4, 3, '#e0483e', true); piece(3, 4, '#3a3f4a', true);
  // dice: cast shadow, bevelled faces, inset pips with top light
  const die = (x, y, rot, n) => {
    c.save(); c.translate(x, y); c.rotate(rot);
    ell(c, 3, 26, 24, 7); c.fillStyle = 'rgba(0,0,0,0.30)'; c.fill();
    c.fillStyle = grad(c, 0, -24, 48, 48, '#ffffff', '#e9e0cc');
    rr(c, -24, -24, 48, 48, 11); c.fill();
    c.strokeStyle = 'rgba(120,90,60,0.45)'; c.lineWidth = 2.5; rr(c, -24, -24, 48, 48, 11); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.9)'; c.lineWidth = 2; rr(c, -20, -20, 40, 40, 8); c.stroke();
    const spots = [[-12, -12], [12, -12], [0, 0], [-12, 12], [12, 12], [12, 0], [-12, 0]];
    const use = { 2: [0, 4], 5: [0, 1, 2, 3, 4] }[n] || [2];
    for (const s of use) {
      circ(c, spots[s][0], spots[s][1] + 1.5, 6); c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
      circ(c, spots[s][0], spots[s][1], 6);
      c.fillStyle = s === 2 && n === 5 ? '#e0483e' : '#2c3038'; c.fill();
      circ(c, spots[s][0] - 2, spots[s][1] - 2, 1.8); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fill();
    }
    c.restore();
  };
  die(w * .155, h * .335, 0.3, 5); die(w * .195, h * .515, -0.2, 2);
  // fanned cards: shadows, corner pips, centre suit, patterned back
  const suit = (x, y, s, col) => {
    c.fillStyle = col;
    c.beginPath(); c.moveTo(x, y - s); c.lineTo(x + s * .72, y); c.lineTo(x, y + s);
    c.lineTo(x - s * .72, y); c.closePath(); c.fill();
  };
  for (let i = 0; i < 3; i++) {
    c.save(); c.translate(w * (.845 + i * .012), h * (.365 + i * .02)); c.rotate(-0.35 + i * 0.3);
    c.fillStyle = 'rgba(0,0,0,0.30)'; rr(c, -28, -40, 60, 88, 8); c.fill();
    c.fillStyle = i === 1 ? grad(c, 0, -44, 60, 88, '#35998c', '#25766c')
      : grad(c, 0, -44, 60, 88, '#ffffff', '#f1e8d4');
    rr(c, -30, -44, 60, 88, 8); c.fill();
    c.strokeStyle = 'rgba(120,90,60,0.4)'; c.lineWidth = 2.5; rr(c, -30, -44, 60, 88, 8); c.stroke();
    if (i === 1) {
      c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 2;
      rr(c, -24, -38, 48, 76, 6); c.stroke();
      c.fillStyle = 'rgba(255,255,255,0.35)';
      for (let gx = -16; gx <= 16; gx += 11) for (let gy = -30; gy <= 30; gy += 12) {
        c.beginPath(); c.moveTo(gx, gy - 4); c.lineTo(gx + 4, gy); c.lineTo(gx, gy + 4);
        c.lineTo(gx - 4, gy); c.closePath(); c.fill();
      }
    } else {
      const col = i ? '#e0483e' : '#2c3038';
      suit(0, 0, 16, col); suit(-20, -32, 6, col); suit(20, 32, 6, col);
      c.fillStyle = col; c.fillRect(-24, -42, 7, 3); c.fillRect(17, 39, 7, 3);
    }
    c.restore();
  }
  // score pad with ruled columns, tally marks and a pencil
  c.save(); c.translate(w * .16, h * .705); c.rotate(0.14);
  c.fillStyle = 'rgba(0,0,0,0.28)'; rr(c, -44, -26, 92, 60, 7); c.fill();
  c.fillStyle = grad(c, 0, -30, 92, 60, '#fffaf0', '#f3e6c8'); rr(c, -46, -30, 92, 60, 7); c.fill();
  c.fillStyle = '#e0483e'; c.fillRect(-46, -30, 92, 7);
  c.strokeStyle = 'rgba(100,110,130,0.55)'; c.lineWidth = 2;
  line(c, 0, -20, 0, 26);
  for (let i = 0; i < 4; i++) line(c, -38, -12 + i * 13, 38, -12 + i * 13);
  c.strokeStyle = 'rgba(60,70,90,0.8)'; c.lineWidth = 2.5; c.lineCap = 'round';
  for (let i = 0; i < 4; i++) line(c, -32 + i * 7, -17, -30 + i * 7, -7);
  line(c, -34, -10, -6, -15);
  for (let i = 0; i < 3; i++) line(c, 8 + i * 7, -17, 10 + i * 7, -7);
  c.restore();
  c.save(); c.translate(w * .225, h * .775); c.rotate(0.5);
  c.fillStyle = '#f4b942'; rr(c, -34, -4, 58, 8, 4); c.fill();
  c.fillStyle = '#e8c9a0';
  c.beginPath(); c.moveTo(24, -4); c.lineTo(38, 0); c.lineTo(24, 4); c.closePath(); c.fill();
  c.fillStyle = '#2c3038';
  c.beginPath(); c.moveTo(33, -1.6); c.lineTo(38, 0); c.lineTo(33, 1.6); c.closePath(); c.fill();
  c.fillStyle = '#ff9db0'; rr(c, -40, -4, 8, 8, 3); c.fill();
  c.restore();
  // mugs seen from above: handle, rim, coffee surface with crema swirl
  for (const [mx, my, col] of [[.865, .665, '#f4b942'], [.248, .592, '#2f8f83']]) {
    ell(c, w * mx + 3, h * my + 4, 18, 15); c.fillStyle = 'rgba(0,0,0,0.28)'; c.fill();
    c.strokeStyle = shade(col, 0.85); c.lineWidth = 6;
    c.beginPath(); c.arc(w * mx + 18, h * my, 9, -1.1, 1.1); c.stroke();
    circ(c, w * mx, h * my, 17); c.fillStyle = grad(c, 0, h * my - 17, w, 34, shade(col, 1.2), col); c.fill();
    circ(c, w * mx, h * my, 12.5); c.fillStyle = '#fdfaf2'; c.fill();
    circ(c, w * mx, h * my, 10.5); c.fillStyle = '#6b4226'; c.fill();
    c.strokeStyle = 'rgba(232,201,160,0.8)'; c.lineWidth = 2.5;
    c.beginPath(); c.arc(w * mx, h * my, 6, 0.4, 3.6); c.stroke();
    ell(c, w * mx - 6, h * my - 9, 5, 3, -0.5); c.fillStyle = 'rgba(255,255,255,0.65)'; c.fill();
  }
  // connect-four discs in a grooved tray
  c.fillStyle = 'rgba(0,0,0,0.30)'; rr(c, w * .74, h * .785, w * .20, h * .09, 12); c.fill();
  c.fillStyle = grad(c, 0, h * .78, w, h * .09, '#6e4a2c', '#4c3018');
  rr(c, w * .74, h * .78, w * .20, h * .09, 12); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.35)'; rr(c, w * .755, h * .795, w * .17, h * .06, 9); c.fill();
  for (let i = 0; i < 4; i++) {
    const dx = w * (.778 + i * .045), dy = h * .825, col = i % 2 ? '#f4b942' : '#e0483e';
    circ(c, dx, dy + 2, 13); c.fillStyle = shade(col, 0.65); c.fill();
    circ(c, dx, dy, 13); c.fillStyle = grad(c, 0, dy - 13, w, 26, shade(col, 1.25), col); c.fill();
    circ(c, dx, dy, 7.5); c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 2.5; c.stroke();
    ell(c, dx - 5, dy - 6, 4, 2.6, -0.5); c.fillStyle = 'rgba(255,255,255,0.7)'; c.fill();
  }
}

/* --- 22 piano (upright + bench) --- */
function pianoSprite(c, w, h) {
  const body = '#4a3226', dark = '#38251b', R = rng(221);
  // bench: turned legs, tufted cushion with piping and buttons
  for (const lx of [.30, .70]) {
    c.fillStyle = grad(c, w * lx - 7, 0, 14, h, '#4c3524', dark);
    rr(c, w * lx - 7, h * .895, 14, h * .095, 5); c.fill();
    ell(c, w * lx, h * .925, 9, 5); c.fillStyle = '#2c1c12'; c.fill();
    ell(c, w * lx, h * .992, 11, 4); c.fillStyle = 'rgba(0,0,0,0.3)'; c.fill();
  }
  c.fillStyle = 'rgba(0,0,0,0.28)'; rr(c, w * .265, h * .855, w * .48, h * .075, 15); c.fill();
  c.fillStyle = grad(c, 0, h * .845, w, h * .075, '#8f4a60', '#6e3049');
  rr(c, w * .26, h * .845, w * .48, h * .075, 15); c.fill();
  c.strokeStyle = 'rgba(255,220,230,0.45)'; c.lineWidth = 2.5;
  rr(c, w * .285, h * .855, w * .43, h * .052, 11); c.stroke();
  for (let i = 0; i < 5; i++) {
    const bx = w * (.34 + i * .08);
    circ(c, bx, h * .882, 4.5); c.fillStyle = 'rgba(60,20,35,0.65)'; c.fill();
    circ(c, bx - 1.4, h * .882 - 1.4, 1.6); c.fillStyle = 'rgba(255,220,230,0.7)'; c.fill();
    c.strokeStyle = 'rgba(60,20,35,0.35)'; c.lineWidth = 2;
    line(c, bx, h * .855, bx, h * .872); line(c, bx, h * .892, bx, h * .91);
  }
  ell(c, w * .40, h * .858, w * .13, h * .012, -0.04);
  c.fillStyle = 'rgba(255,235,240,0.28)'; c.fill();
  // cabinet with side cheeks, wood grain and a long gloss streak
  c.fillStyle = shade(body, 0.66); rr(c, w * .885, h * .115, w * .045, h * .70, 12); c.fill();
  c.fillStyle = grad(c, 0, h * .10, w, h * .72, '#654634', body);
  rr(c, w * .07, h * .10, w * .86, h * .72, 16); c.fill();
  c.save(); rr(c, w * .07, h * .10, w * .86, h * .72, 16); c.clip();
  c.strokeStyle = 'rgba(30,18,10,0.28)'; c.lineCap = 'round';
  for (let i = 0; i < 22; i++) {
    const gx = w * (.09 + R() * .82); c.lineWidth = 1.6 + R() * 2;
    c.beginPath(); c.moveTo(gx, h * .10);
    c.bezierCurveTo(gx + (R() - .5) * 16, h * .34, gx + (R() - .5) * 16, h * .58, gx + (R() - .5) * 10, h * .82);
    c.stroke();
  }
  c.strokeStyle = 'rgba(255,225,190,0.13)';
  for (let i = 0; i < 10; i++) {
    const gx = w * (.10 + R() * .80); c.lineWidth = 2;
    c.beginPath(); c.moveTo(gx, h * .10); c.quadraticCurveTo(gx + 8, h * .46, gx - 4, h * .82); c.stroke();
  }
  const gloss = c.createLinearGradient(w * .07, 0, w * .93, 0);
  gloss.addColorStop(0, 'rgba(255,240,215,0.20)'); gloss.addColorStop(.22, 'rgba(255,240,215,0.05)');
  gloss.addColorStop(.55, 'rgba(0,0,0,0)'); gloss.addColorStop(1, 'rgba(0,0,0,0.24)');
  c.fillStyle = gloss; c.fillRect(w * .07, h * .10, w * .86, h * .72);
  c.fillStyle = 'rgba(255,245,225,0.10)';
  c.beginPath(); c.moveTo(w * .20, h * .10); c.lineTo(w * .34, h * .10);
  c.lineTo(w * .24, h * .82); c.lineTo(w * .12, h * .82); c.closePath(); c.fill();
  c.restore();
  c.strokeStyle = 'rgba(20,12,6,0.5)'; c.lineWidth = 3;
  rr(c, w * .07, h * .10, w * .86, h * .72, 16); c.stroke();
  // top lid with polished edge and hinge knuckles
  c.fillStyle = grad(c, 0, h * .065, w, h * .055, '#4c3524', dark);
  rr(c, w * .05, h * .065, w * .90, h * .055, 12); c.fill();
  c.fillStyle = 'rgba(255,235,200,0.32)'; rr(c, w * .06, h * .068, w * .88, h * .014, 6); c.fill();
  c.fillStyle = metalSheen(c, w * .2, h * .11, w * .6, 6, '#c9a24d');
  for (const hx of [.22, .47, .72]) { rr(c, w * hx, h * .112, w * .06, 6, 3); c.fill(); }
  // upper panel: double moulding with corner rosettes
  c.strokeStyle = 'rgba(232,181,126,0.60)'; c.lineWidth = 4;
  rr(c, w * .13, h * .155, w * .74, h * .20, 12); c.stroke();
  c.strokeStyle = 'rgba(232,181,126,0.32)'; c.lineWidth = 2.5;
  rr(c, w * .155, h * .172, w * .69, h * .166, 9); c.stroke();
  for (const [rx, ry] of [[.13, .155], [.87, .155], [.13, .355], [.87, .355]]) {
    circ(c, w * rx, h * ry, 6); c.fillStyle = '#e8b57e'; c.fill();
    circ(c, w * rx, h * ry, 2.6); c.fillStyle = '#8a5f38'; c.fill();
  }
  // sheet music: page shadows, staves, beamed notes, title flourish
  for (const sx of [.375, .505]) {
    c.save(); c.translate(w * sx, h * .255); c.rotate(sx < .5 ? -0.045 : 0.045);
    c.fillStyle = 'rgba(0,0,0,0.35)'; rr(c, -w * .060, -h * .098, w * .124, h * .21, 5); c.fill();
    c.fillStyle = grad(c, 0, -h * .105, w * .124, h * .21, '#fffdf6', '#f0e6d0');
    rr(c, -w * .062, -h * .105, w * .124, h * .21, 5); c.fill();
    c.strokeStyle = 'rgba(120,100,70,0.4)'; c.lineWidth = 2;
    rr(c, -w * .062, -h * .105, w * .124, h * .21, 5); c.stroke();
    c.strokeStyle = 'rgba(90,90,110,0.6)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(-w * .028, -h * .088);
    c.quadraticCurveTo(0, -h * .098, w * .028, -h * .088); c.stroke();
    for (let s = 0; s < 3; s++) {
      for (let l = 0; l < 5; l++)
        line(c, -w * .05, -h * .068 + s * h * .066 + l * 5.5, w * .05, -h * .068 + s * h * .066 + l * 5.5);
      line(c, -w * .05, -h * .068 + s * h * .066, -w * .05, -h * .068 + s * h * .066 + 22);
      line(c, w * .05, -h * .068 + s * h * .066, w * .05, -h * .068 + s * h * .066 + 22);
    }
    const NR = rng(sx < .5 ? 5 : 9);
    c.fillStyle = 'rgba(44,48,56,0.9)';
    for (let n = 0; n < 11; n++) {
      const nx = -w * .044 + NR() * w * .088;
      const ny = -h * .062 + ((NR() * 3) | 0) * h * .066 + NR() * 20;
      ell(c, nx, ny, 4.2, 3.3, -0.4); c.fill();
      c.fillRect(nx + 3.4, ny - 13, 2, 13);
      if (n % 3 === 0) c.fillRect(nx + 3.4, ny - 13, 7, 3.4);
    }
    c.restore();
  }
  // music desk ledge under the pages
  c.fillStyle = dark; rr(c, w * .30, h * .362, w * .40, h * .022, 7); c.fill();
  c.fillStyle = 'rgba(255,235,200,0.30)'; rr(c, w * .30, h * .362, w * .40, h * .008, 4); c.fill();
  // fallboard, brass name plate with engraved ticks, key cheeks
  c.fillStyle = grad(c, 0, h * .40, w, h * .085, '#453023', dark);
  rr(c, w * .10, h * .40, w * .80, h * .085, 10); c.fill();
  c.fillStyle = 'rgba(255,235,200,0.18)'; rr(c, w * .11, h * .404, w * .78, h * .012, 5); c.fill();
  c.fillStyle = metalSheen(c, w * .42, h * .425, w * .16, h * .032, '#c9a24d');
  rr(c, w * .42, h * .425, w * .16, h * .032, 7); c.fill();
  c.strokeStyle = 'rgba(90,60,20,0.7)'; c.lineWidth = 2;
  for (let i = 0; i < 5; i++) line(c, w * (.455 + i * .022), h * .436, w * (.455 + i * .022), h * .448);
  c.fillStyle = '#2c2018';
  rr(c, w * .085, h * .488, w * .035, h * .125, 8); c.fill();
  rr(c, w * .88, h * .488, w * .035, h * .125, 8); c.fill();
  // keys: key bed shadow, ivory fronts with seams, glossy ebony sharps, felt
  const kx = w * .115, kw = w * .77, ky = h * .495, kh = h * .105;
  c.fillStyle = '#1e150f'; rr(c, kx - 8, ky - 6, kw + 16, kh + 18, 9); c.fill();
  const whites = 28, ww = kw / whites;
  for (let i = 0; i < whites; i++) {
    c.fillStyle = grad(c, 0, ky, ww, kh, i % 2 ? '#f8f2e4' : '#fffdf6', '#e7dcc4');
    c.fillRect(kx + i * ww + 0.8, ky, ww - 1.6, kh);
    c.fillStyle = 'rgba(255,255,255,0.75)'; c.fillRect(kx + i * ww + 0.8, ky, ww - 1.6, 3);
    c.fillStyle = 'rgba(120,100,70,0.35)'; c.fillRect(kx + i * ww + 0.8, ky + kh - 4, ww - 1.6, 4);
  }
  for (let i = 0; i < whites - 1; i++) {
    if (![0, 1, 3, 4, 5].includes(i % 7)) continue;
    const bx2 = kx + (i + 1) * ww - ww * .30;
    c.fillStyle = 'rgba(0,0,0,0.4)'; rr(c, bx2 + 1.5, ky + 3, ww * .60, kh * .62, 3); c.fill();
    c.fillStyle = grad(c, bx2, ky, ww * .6, kh * .62, '#3a2c22', '#17100b');
    rr(c, bx2, ky, ww * .60, kh * .62, 3); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(bx2 + 1.5, ky + 2, 2.4, kh * .5);
  }
  c.fillStyle = '#a63d40'; c.fillRect(kx, ky + kh - 6, kw, 4.5);
  c.fillStyle = 'rgba(255,200,200,0.5)'; c.fillRect(kx, ky + kh - 6, kw, 1.6);
  // lower panel moulding, toe blocks, brass pedals on a lyre, casters
  c.strokeStyle = 'rgba(232,181,126,0.42)'; c.lineWidth = 4;
  rr(c, w * .16, h * .645, w * .68, h * .13, 11); c.stroke();
  c.strokeStyle = 'rgba(232,181,126,0.22)'; c.lineWidth = 2.5;
  rr(c, w * .185, h * .662, w * .63, h * .096, 8); c.stroke();
  c.fillStyle = dark;
  rr(c, w * .095, h * .775, w * .075, h * .05, 8); c.fill();
  rr(c, w * .83, h * .775, w * .075, h * .05, 8); c.fill();
  c.strokeStyle = '#2c1c12'; c.lineWidth = 7; c.lineCap = 'round';
  line(c, w * .455, h * .79, w * .455, h * .832); line(c, w * .545, h * .79, w * .545, h * .832);
  c.fillStyle = dark; rr(c, w * .40, h * .788, w * .20, h * .030, 8); c.fill();
  for (let i = -1; i <= 1; i++) {
    const px2 = w * .5 + i * w * .045;
    c.fillStyle = 'rgba(0,0,0,0.35)'; rr(c, px2 - 8, h * .806, 18, h * .042, 7); c.fill();
    c.fillStyle = metalSheen(c, px2 - 9, h * .80, 18, h * .045, '#c9a24d');
    rr(c, px2 - 9, h * .80, 18, h * .045, 7); c.fill();
    c.fillStyle = 'rgba(255,250,230,0.8)'; rr(c, px2 - 6, h * .803, 5, h * .03, 3); c.fill();
  }
  for (const cx2 of [.13, .87]) {
    circ(c, w * cx2, h * .838, 13); c.fillStyle = '#17100b'; c.fill();
    circ(c, w * cx2, h * .838, 8); c.fillStyle = metalSheen(c, w * cx2 - 8, h * .82, 16, 16, '#a87c34'); c.fill();
    circ(c, w * cx2, h * .838, 3); c.fillStyle = '#38251b'; c.fill();
    ell(c, w * cx2 - 5, h * .828, 4, 2.6, -0.5); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fill();
  }
  // metronome with scale ticks, swinging arm and weight
  c.fillStyle = 'rgba(0,0,0,0.3)';
  c.beginPath(); c.moveTo(w * .180, h * .068); c.lineTo(w * .210, h * .020);
  c.lineTo(w * .250, h * .020); c.lineTo(w * .280, h * .068); c.closePath(); c.fill();
  c.fillStyle = grad(c, 0, h * .018, w, h * .05, '#96683e', '#6e4a2c');
  c.beginPath(); c.moveTo(w * .175, h * .065); c.lineTo(w * .205, h * .018);
  c.lineTo(w * .245, h * .018); c.lineTo(w * .275, h * .065); c.closePath(); c.fill();
  c.fillStyle = '#f3e6c8';
  c.beginPath(); c.moveTo(w * .205, h * .060); c.lineTo(w * .218, h * .026);
  c.lineTo(w * .232, h * .026); c.lineTo(w * .245, h * .060); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(90,70,40,0.8)'; c.lineWidth = 1.8;
  for (let i = 0; i < 4; i++) line(c, w * .214, h * (.034 + i * .008), w * .236, h * (.034 + i * .008));
  c.strokeStyle = '#8a5f38'; c.lineWidth = 3.5; c.lineCap = 'round';
  line(c, w * .225, h * .058, w * .253, h * .024);
  circ(c, w * .247, h * .033, 6); c.fillStyle = metalSheen(c, w * .235, h * .02, 24, 24, '#c9a24d'); c.fill();
  circ(c, w * .225, h * .058, 3.5); c.fillStyle = '#38251b'; c.fill();
  // potted plant with shaded leaves and pot rim
  c.fillStyle = 'rgba(0,0,0,0.3)'; ell(c, w * .855, h * .066, 24, 5); c.fill();
  c.fillStyle = grad(c, w * .78, h * .03, 42, 30, '#35998c', '#1f6a60');
  c.beginPath(); c.moveTo(w * .78, h * .032); c.lineTo(w * .78 + 42, h * .032);
  c.lineTo(w * .78 + 37, h * .065); c.lineTo(w * .78 + 5, h * .065); c.closePath(); c.fill();
  c.fillStyle = '#3aa08f'; rr(c, w * .78 - 3, h * .026, 48, 10, 5); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.35)'; rr(c, w * .78 - 3, h * .026, 48, 3.5, 2); c.fill();
  for (let i = -2; i <= 2; i++) {
    const lx = w * .78 + 21 + i * 12, ly = h * .024 - (2 - Math.abs(i)) * 5;
    ell(c, lx, ly, 8, 15, i * .45); c.fillStyle = i % 2 ? '#357a52' : '#3e9e6a'; c.fill();
    c.strokeStyle = 'rgba(220,255,230,0.55)'; c.lineWidth = 1.8;
    line(c, lx - Math.sin(i * .45) * 11, ly + Math.cos(i * .45) * 11,
      lx + Math.sin(i * .45) * 11, ly - Math.cos(i * .45) * 11);
  }
  // candle in a brass holder with warm glow
  const glow2 = c.createRadialGradient(w * .66, h * .03, 3, w * .66, h * .03, 58);
  glow2.addColorStop(0, 'rgba(255,214,140,0.60)'); glow2.addColorStop(1, 'rgba(255,214,140,0)');
  c.fillStyle = glow2; c.fillRect(w * .52, -h * .06, w * .28, h * .18);
  ell(c, w * .66, h * .066, 15, 4.5);
  c.fillStyle = metalSheen(c, w * .66 - 15, h * .058, 30, 9, '#c9a24d'); c.fill();
  c.fillStyle = grad(c, w * .645, h * .025, 16, h * .04, '#fffdf6', '#e9dcc2');
  rr(c, w * .645, h * .025, 16, h * .04, 5); c.fill();
  c.fillStyle = 'rgba(255,190,120,0.55)'; rr(c, w * .645, h * .025, 16, 6, 3); c.fill();
  ell(c, w * .66, h * .016, 7, 12); c.fillStyle = '#ffb84d'; c.fill();
  ell(c, w * .66, h * .022, 3.5, 6.5); c.fillStyle = '#fff3d6'; c.fill();
  // floating notes with soft shadows
  for (const [nx, ny, s] of [[.16, .30, 1], [.86, .24, 1.25], [.80, .38, .8]]) {
    for (const [ox, oy, col] of [[3, 4, 'rgba(0,0,0,0.25)'], [0, 0, 'rgba(122,95,168,0.88)']]) {
      c.fillStyle = col;
      ell(c, w * nx + ox, h * ny + oy, 9 * s, 7 * s, -0.4); c.fill();
      c.fillRect(w * nx + 7 * s + ox, h * ny - 34 * s + oy, 4 * s, 34 * s);
      c.beginPath(); c.moveTo(w * nx + 7 * s + ox, h * ny - 34 * s + oy);
      c.quadraticCurveTo(w * nx + 24 * s + ox, h * ny - 28 * s + oy, w * nx + 18 * s + ox, h * ny - 12 * s + oy);
      c.quadraticCurveTo(w * nx + 14 * s + ox, h * ny - 22 * s + oy, w * nx + 7 * s + ox, h * ny - 20 * s + oy);
      c.closePath(); c.fill();
    }
  }
}

/* --- 23 fountain --- */
function fountainSprite(c, w, h, brass) {
  const cx = w / 2, R = rng(231);
  const centre = brass ? '#c9a24d' : '#aab2bd';
  const centreDark = brass ? '#a87c34' : '#9aa3ae';
  const stone = brass ? '#b8b0a0' : '#aab2bd';
  // basin outer wall: shaded drum, stone block joints, base plinth
  ell(c, cx, h * .905, w * .455, h * .075); c.fillStyle = 'rgba(70,80,90,0.35)'; c.fill();
  c.fillStyle = grad(c, 0, h * .74, w, h * .20, shade(stone, 0.92), shade(stone, 0.66));
  c.beginPath();
  c.moveTo(cx - w * .47, h * .775);
  c.quadraticCurveTo(cx - w * .47, h * .93, cx, h * .945);
  c.quadraticCurveTo(cx + w * .47, h * .93, cx + w * .47, h * .775);
  c.closePath(); c.fill();
  c.save();
  c.beginPath();
  c.moveTo(cx - w * .47, h * .775);
  c.quadraticCurveTo(cx - w * .47, h * .93, cx, h * .945);
  c.quadraticCurveTo(cx + w * .47, h * .93, cx + w * .47, h * .775);
  c.closePath(); c.clip();
  c.strokeStyle = 'rgba(80,90,102,0.55)'; c.lineWidth = 3.5;
  for (let i = -4; i <= 4; i++) {
    const jx = cx + i * w * .105;
    c.beginPath(); c.moveTo(jx, h * .80);
    c.quadraticCurveTo(jx + i * 3, h * .87, jx + i * 5, h * .945); c.stroke();
  }
  c.beginPath(); c.moveTo(cx - w * .47, h * .862);
  c.quadraticCurveTo(cx, h * .925, cx + w * .47, h * .862); c.stroke();
  for (let i = 0; i < 90; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.10)' : 'rgba(60,70,82,0.12)';
    c.fillRect(cx + (R() - .5) * w * .9, h * (.80 + R() * .13), 4, 3);
  }
  c.fillStyle = 'rgba(87,167,115,0.55)';
  for (let i = 0; i < 8; i++) ell(c, cx + (R() - .5) * w * .82, h * (.885 + R() * .045), 15, 7, R()), c.fill();
  const wallShade = c.createLinearGradient(cx - w * .47, 0, cx + w * .47, 0);
  wallShade.addColorStop(0, 'rgba(255,255,255,0.20)'); wallShade.addColorStop(.4, 'rgba(255,255,255,0)');
  wallShade.addColorStop(1, 'rgba(40,50,62,0.28)');
  c.fillStyle = wallShade; c.fillRect(cx - w * .47, h * .74, w * .94, h * .21);
  c.restore();
  // rim: torus-like ring with segment joints and top highlight
  ell(c, cx, h * .775, w * .47, h * .155);
  c.fillStyle = grad(c, 0, h * .62, w, h * .31, shade(stone, 1.18), shade(stone, 0.82)); c.fill();
  c.strokeStyle = 'rgba(80,90,102,0.5)'; c.lineWidth = 3.5;
  for (let i = 0; i < 10; i++) {
    const a = i / 10 * Math.PI * 2 + .31;
    line(c, cx + Math.cos(a) * w * .408, h * .775 + Math.sin(a) * h * .133,
      cx + Math.cos(a) * w * .468, h * .775 + Math.sin(a) * h * .154);
  }
  c.strokeStyle = 'rgba(255,255,255,0.65)'; c.lineWidth = 4; c.lineCap = 'round';
  c.beginPath(); c.ellipse(cx, h * .775, w * .462, h * .150, 0, Math.PI * 1.08, Math.PI * 1.72); c.stroke();
  // basin water: depth gradient, caustic arcs, coins, foam ring
  const wg = c.createRadialGradient(cx - w * .10, h * .72, 14, cx, h * .775, w * .45);
  wg.addColorStop(0, '#9fe6ea'); wg.addColorStop(.55, '#45b3c4'); wg.addColorStop(1, '#24748c');
  ell(c, cx, h * .765, w * .405, h * .125); c.fillStyle = wg; c.fill();
  c.save(); ell(c, cx, h * .765, w * .405, h * .125); c.clip();
  c.fillStyle = 'rgba(18,84,104,0.35)';
  ell(c, cx + w * .20, h * .805, w * .20, h * .055); c.fill();
  ell(c, cx - w * .25, h * .725, w * .15, h * .042); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineCap = 'round';
  for (const [rx, ry, rr2, a0, a1] of [[0, 0, .30, .3, 2.6], [0, 0, .17, 3.4, 5.9],
    [-.22, .03, .09, .2, 3.4], [.24, -.02, .11, 2.8, 6.0], [.05, .055, .20, .1, 2.2]]) {
    c.lineWidth = 3.5;
    c.beginPath(); c.ellipse(cx + rx * w, h * (.765 + ry), rr2 * w, rr2 * h * .42, 0, a0, a1); c.stroke();
  }
  for (let i = 0; i < 12; i++) {
    const coinX = cx + (R() - .5) * w * .64, coinY = h * .765 + (R() - .5) * h * .14;
    ell(c, coinX, coinY, 7, 4.5); c.fillStyle = i % 3 ? '#e8c95e' : '#d9a45e'; c.fill();
    ell(c, coinX - 2, coinY - 1.4, 2.6, 1.5); c.fillStyle = 'rgba(255,250,220,0.85)'; c.fill();
  }
  c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 5;
  c.beginPath(); c.ellipse(cx, h * .765, w * .395, h * .119, 0, Math.PI * .12, Math.PI * .88); c.stroke();
  c.restore();
  // pedestal: fluted column, collar rings, foot
  c.fillStyle = grad(c, cx - w * .08, 0, w * .16, h, shade(stone, 1.12), shade(stone, 0.72));
  c.beginPath(); c.moveTo(cx - w * .078, h * .79); c.lineTo(cx - w * .046, h * .44);
  c.lineTo(cx + w * .046, h * .44); c.lineTo(cx + w * .078, h * .79); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(80,90,102,0.45)'; c.lineWidth = 3;
  for (const fx of [-.038, -.013, .013, .038])
    line(c, cx + fx * w * 1.55, h * .775, cx + fx * w, h * .455);
  c.fillStyle = 'rgba(255,255,255,0.35)'; c.fillRect(cx - w * .058, h * .47, w * .018, h * .30);
  ell(c, cx, h * .792, w * .135, h * .036); c.fillStyle = shade(stone, 0.78); c.fill();
  ell(c, cx, h * .782, w * .125, h * .032); c.fillStyle = shade(stone, 1.02); c.fill();
  ell(c, cx, h * .605, w * .088, h * .028);
  c.fillStyle = brass ? metalSheen(c, cx - w * .088, h * .577, w * .176, h * .056, centre) : centre; c.fill();
  ell(c, cx, h * .598, w * .088, h * .026);
  c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 2.5; c.stroke();
  // upper tier bowl: scalloped underside, rim, water, brass band
  c.fillStyle = grad(c, 0, h * .36, w, h * .12, centre, centreDark);
  c.beginPath();
  c.moveTo(cx - w * .27, h * .405);
  for (let i = 0; i < 6; i++) {
    const x0 = cx - w * .27 + i * w * .09;
    c.quadraticCurveTo(x0 + w * .045, h * .50, x0 + w * .09, h * .405);
  }
  c.closePath(); c.fill();
  c.strokeStyle = 'rgba(70,60,40,0.35)'; c.lineWidth = 2.5;
  for (let i = 1; i < 6; i++) {
    const sx = cx - w * .27 + i * w * .09;
    c.beginPath(); c.moveTo(sx, h * .41); c.quadraticCurveTo(sx, h * .46, sx, h * .475); c.stroke();
  }
  ell(c, cx, h * .405, w * .27, h * .075);
  c.fillStyle = grad(c, 0, h * .33, w, h * .15, brass ? '#f0d9a0' : '#dfe5ec', centre); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.7)'; c.lineWidth = 3.5; c.lineCap = 'round';
  c.beginPath(); c.ellipse(cx, h * .405, w * .262, h * .071, 0, Math.PI * 1.1, Math.PI * 1.7); c.stroke();
  const tg2 = c.createRadialGradient(cx - w * .06, h * .38, 8, cx, h * .395, w * .24);
  tg2.addColorStop(0, '#9fe6ea'); tg2.addColorStop(1, '#2b8aa0');
  ell(c, cx, h * .395, w * .225, h * .058); c.fillStyle = tg2; c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.65)'; c.lineWidth = 3;
  c.beginPath(); c.ellipse(cx, h * .395, w * .15, h * .038, 0, .4, 3.4); c.stroke();
  c.beginPath(); c.ellipse(cx, h * .395, w * .085, h * .021, 0, 3.6, 6.1); c.stroke();
  // finial stem and orb with sheen and nozzle
  c.fillStyle = brass ? metalSheen(c, cx - 9, h * .26, 18, h * .13, centre) : centre;
  rr(c, cx - 9, h * .26, 18, h * .13, 8); c.fill();
  ell(c, cx, h * .385, w * .055, h * .018); c.fillStyle = centreDark; c.fill();
  circ(c, cx, h * .225, 24);
  c.fillStyle = grad(c, 0, h * .16, w, h * .13, brass ? '#f6e3b2' : '#eef2f7', centreDark); c.fill();
  c.strokeStyle = 'rgba(90,80,55,0.4)'; c.lineWidth = 2.5;
  c.beginPath(); c.arc(cx, h * .225, 24, Math.PI * .15, Math.PI * .85); c.stroke();
  ell(c, cx - 9, h * .202, 8, 11, -0.4); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
  circ(c, cx, h * .192, 5); c.fillStyle = centreDark; c.fill();
  // falling water: layered crown jets, tier curtains, foam, droplets
  c.lineCap = 'round';
  for (const [alpha, mul] of [[0.35, 1.7], [0.85, 1]]) {
    c.strokeStyle = `rgba(165,228,238,${alpha})`;
    for (let i = -3; i <= 3; i++) {
      c.lineWidth = (i === 0 ? 6.5 : 4.5) * mul;
      c.beginPath(); c.moveTo(cx, h * .195);
      c.quadraticCurveTo(cx + i * w * .058, h * .095, cx + i * w * .088, h * .385);
      c.stroke();
    }
    c.lineWidth = 4.5 * mul;
    for (let i = -4; i <= 4; i++) {
      if (!i) continue;
      const sx = cx + i * w * .058;
      c.beginPath(); c.moveTo(sx, h * .45);
      c.quadraticCurveTo(sx + i * 7, h * .62, sx + i * w * .024, h * .752);
      c.stroke();
    }
  }
  c.fillStyle = 'rgba(255,255,255,0.55)';
  for (let i = -3; i <= 3; i++) ell(c, cx + i * w * .088, h * .394, 6.5, 2.8), c.fill();
  for (let i = -4; i <= 4; i++) if (i) ell(c, cx + i * w * .082, h * .760, 7.5, 3.2), c.fill();
  c.fillStyle = 'rgba(195,240,248,0.9)';
  for (let i = 0; i < 30; i++) {
    const a = R() * Math.PI * 2;
    ell(c, cx + Math.cos(a) * w * (.15 + R() * .22), h * (.47 + R() * .27), 3.4, 6.5, (R() - .5) * .6);
    c.fill();
  }
  for (let i = 0; i < 9; i++) {
    const sx = cx + (R() - .5) * w * .72, sy = h * (.15 + R() * .56), s = 6 + R() * 5;
    c.fillStyle = 'rgba(255,255,255,0.85)';
    c.beginPath(); c.moveTo(sx, sy - s); c.quadraticCurveTo(sx, sy, sx + s, sy);
    c.quadraticCurveTo(sx, sy, sx, sy + s); c.quadraticCurveTo(sx, sy, sx - s, sy);
    c.quadraticCurveTo(sx, sy, sx, sy - s); c.fill();
  }
  // base planting: lobby clipped tufts, garden five-petal flowers
  for (let i = 0; i < 9; i++) {
    const fx = w * (.08 + i * .105), fy = h * (.955 + (i % 2) * .02);
    if (brass) {
      ell(c, fx, fy + 3, 18, 10); c.fillStyle = '#256b44'; c.fill();
      ell(c, fx, fy, 17, 10); c.fillStyle = i % 2 ? '#2f8a58' : '#3e9e6a'; c.fill();
      ell(c, fx - 6, fy - 4, 8, 4.5, -0.4); c.fillStyle = 'rgba(200,255,220,0.45)'; c.fill();
    } else {
      c.strokeStyle = '#2f8a58'; c.lineWidth = 3.5; c.lineCap = 'round';
      line(c, fx, fy + 10, fx, fy + 2);
      ell(c, fx - 8, fy + 7, 8, 4, -0.5); c.fillStyle = '#3e9e6a'; c.fill();
      ell(c, fx + 8, fy + 7, 8, 4, 0.5); c.fill();
      const petal = ['#f7c3d4', '#ffd166', '#ff9db0'][i % 3];
      for (let p = 0; p < 5; p++) {
        const a = p / 5 * Math.PI * 2 - Math.PI / 2;
        circ(c, fx + Math.cos(a) * 7, fy + Math.sin(a) * 7, 6);
        c.fillStyle = petal; c.fill();
      }
      circ(c, fx, fy, 4.5); c.fillStyle = '#fff3d6'; c.fill();
      circ(c, fx - 1.4, fy - 1.4, 1.6); c.fillStyle = '#e8a13c'; c.fill();
    }
  }
}

/* --- 24 window v2 (arched variant; plain window enriched below) --- */
function windowArchSprite(c, w, h, opts) {
  const leafCols = ['#2f7a4c', '#3e9460', '#57a86b'];
  const crownRow = (cx, baseY, halfW, n, rBase, seed, alpha) => {
    const R = rng(seed);
    for (let i = 0; i < n; i++) {
      const fx = cx - halfW + (i + R() * 0.9) / n * halfW * 2;
      const r = rBase * (0.75 + R() * 0.55);
      const fy = baseY - R() * rBase * 1.1;
      circ(c, fx, fy, r);
      c.fillStyle = leafCols[(R() * 3) | 0];
      c.globalAlpha = alpha; c.fill(); c.globalAlpha = 1;
      circ(c, fx - r * 0.3, fy - r * 0.35, r * 0.4);
      c.fillStyle = 'rgba(190,230,170,' + (0.32 * alpha) + ')'; c.fill();
    }
  };
  const cloud = (cx, cy, s, a) => {
    c.fillStyle = 'rgba(190,215,230,' + (a * 0.5) + ')';
    ell(c, cx, cy + 8 * s, 46 * s, 15 * s); c.fill();
    c.fillStyle = 'rgba(255,255,255,' + a + ')';
    ell(c, cx - 26 * s, cy + 3 * s, 30 * s, 14 * s); c.fill();
    ell(c, cx + 3 * s, cy - 7 * s, 36 * s, 19 * s); c.fill();
    ell(c, cx + 32 * s, cy + 4 * s, 26 * s, 13 * s); c.fill();
    ell(c, cx + 1 * s, cy + 6 * s, 42 * s, 13 * s); c.fill();
  };
  if (opts && opts.gold) {
    // Lobby arch: semicircular top, cream + brass frame, pale sky and
    // layered soft greenery, no curtains and no flower box.
    const cx = w / 2, bot = h * 0.94;
    const rOut = w * 0.36, springY = h * 0.05 + rOut;
    const archPath = (r, b) => {
      c.beginPath();
      c.moveTo(cx - r, b); c.lineTo(cx - r, springY);
      c.arc(cx, springY, r, Math.PI, 0);
      c.lineTo(cx + r, b); c.closePath();
    };
    const glow = c.createRadialGradient(cx, h * 0.40, 16, cx, h * 0.40, w * 0.58);
    glow.addColorStop(0, 'rgba(255,238,196,0.42)'); glow.addColorStop(1, 'rgba(255,238,196,0)');
    c.fillStyle = glow; c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(45,32,20,0.16)'; archPath(rOut, bot + 6); c.fill();
    c.fillStyle = grad(c, 0, 0, w, h, '#fbf4e2', '#e9d8b4'); archPath(rOut, bot); c.fill();
    c.strokeStyle = '#b8863c'; c.lineWidth = 5; archPath(rOut - 4, bot - 2); c.stroke();
    c.strokeStyle = 'rgba(201,162,77,0.75)'; c.lineWidth = 3; archPath(rOut - 13, bot - 2); c.stroke();
    const rIn = rOut - 19;
    const g = c.createLinearGradient(0, springY - rIn, 0, bot);
    g.addColorStop(0, '#b5e0ef'); g.addColorStop(0.45, '#e8f2dc'); g.addColorStop(1, '#c9dfc0');
    c.fillStyle = g; archPath(rIn, bot - 8); c.fill();
    c.save(); archPath(rIn, bot - 8); c.clip();
    const sun = c.createRadialGradient(cx + rIn * 0.42, springY - rIn * 0.45, 4, cx + rIn * 0.42, springY - rIn * 0.45, rIn * 0.85);
    sun.addColorStop(0, 'rgba(255,242,196,0.9)'); sun.addColorStop(1, 'rgba(255,242,196,0)');
    c.fillStyle = sun; c.fillRect(cx - rIn, springY - rIn, rIn * 2, rIn * 2);
    cloud(cx - rIn * 0.34, springY - rIn * 0.42, 0.62, 0.8);
    crownRow(cx, bot - h * 0.10, rIn * 0.98, 24, rIn * 0.14, 211, 0.42);
    crownRow(cx, bot - h * 0.035, rIn * 1.0, 26, rIn * 0.16, 223, 0.62);
    glassSheen(c, cx - rIn, springY - rIn, rIn * 2, bot - springY + rIn, 0.16);
    c.restore();
    // mullions with shadow edge, brass hub
    c.strokeStyle = 'rgba(150,120,80,0.40)'; c.lineCap = 'round'; c.lineWidth = 10;
    line(c, cx + 2, springY - rIn + 3, cx + 2, bot - 7);
    c.strokeStyle = '#f3e7cb'; c.lineWidth = 9;
    line(c, cx, springY - rIn + 2, cx, bot - 8);
    line(c, cx - rIn, springY, cx + rIn, springY);
    c.lineWidth = 7;
    line(c, cx, springY, cx - rIn * 0.71, springY - rIn * 0.71);
    line(c, cx, springY, cx + rIn * 0.71, springY - rIn * 0.71);
    c.strokeStyle = 'rgba(184,134,60,0.65)'; c.lineWidth = 2.5;
    line(c, cx, springY - rIn + 2, cx, bot - 8);
    circ(c, cx, springY, 8); c.fillStyle = '#c9a24d'; c.fill();
    circ(c, cx - 2.5, springY - 2.5, 2.6); c.fillStyle = 'rgba(255,244,214,0.95)'; c.fill();
    // sill with brass edge
    c.fillStyle = grad(c, 0, bot - 4, w, h * 0.045, '#fbf4e2', '#e2d0aa');
    rr(c, cx - rOut - w * 0.045, bot - 4, (rOut + w * 0.045) * 2, h * 0.04, 8); c.fill();
    c.fillStyle = '#b8863c'; rr(c, cx - rOut - w * 0.045, bot + h * 0.022, (rOut + w * 0.045) * 2, 4, 2); c.fill();
    return;
  }
  // generic arched window with teal curtains and a flower box
  const glow = c.createRadialGradient(w / 2, h * 0.42, 20, w / 2, h * 0.42, w * 0.62);
  glow.addColorStop(0, 'rgba(255,226,160,0.45)'); glow.addColorStop(1, 'rgba(255,226,160,0)');
  c.fillStyle = glow; c.fillRect(0, 0, w, h);
  const archPath = (inset, b) => {
    c.beginPath();
    c.moveTo(w * 0.10 + inset, b); c.lineTo(w * 0.10 + inset, h * 0.32);
    c.arc(w / 2, h * 0.32, w * 0.40 - inset, Math.PI, 0);
    c.lineTo(w * 0.90 - inset, b); c.closePath();
  };
  c.fillStyle = 'rgba(45,32,20,0.17)'; archPath(6, h * 0.955); c.fill();
  c.fillStyle = grad(c, 0, 0, w, h, '#fbf3df', '#e8d9ba'); archPath(0, h * 0.94); c.fill();
  c.strokeStyle = 'rgba(150,120,80,0.38)'; c.lineWidth = 3; archPath(8, h * 0.935); c.stroke();
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#8fd0ee'); g.addColorStop(0.5, '#d8f0e4'); g.addColorStop(1, '#bfe0b8');
  c.fillStyle = g; archPath(w * 0.07, h * 0.90); c.fill();
  c.save(); archPath(w * 0.07, h * 0.90); c.clip();
  const sun = c.createRadialGradient(w * 0.69, h * 0.25, 5, w * 0.69, h * 0.25, 64);
  sun.addColorStop(0, 'rgba(255,242,196,0.95)');
  sun.addColorStop(0.4, 'rgba(255,226,150,0.5)');
  sun.addColorStop(1, 'rgba(255,226,150,0)');
  c.fillStyle = sun; c.fillRect(w * 0.69 - 68, h * 0.25 - 68, 136, 136);
  circ(c, w * 0.69, h * 0.25, 23); c.fillStyle = '#ffedb5'; c.fill();
  cloud(w * 0.38, h * 0.27, 0.92, 0.92);
  cloud(w * 0.58, h * 0.14, 0.55, 0.7);
  // layered ridges, then varied tree crowns - no flat blobs
  const ridge = (baseY, amp, col, seed) => {
    const RR = rng(seed);
    c.fillStyle = col; c.beginPath(); c.moveTo(w * 0.08, h * 0.92); c.lineTo(w * 0.08, baseY);
    for (let x = w * 0.14; x <= w * 0.94; x += 18) {
      const y = baseY - Math.sin(x / w * Math.PI * 1.7 + seed) * amp - RR() * amp * 0.5;
      c.quadraticCurveTo(x - 9, y - 6 - RR() * 6, x, y);
    }
    c.lineTo(w * 0.92, h * 0.92); c.closePath(); c.fill();
  };
  ridge(h * 0.72, 16, 'rgba(110,168,150,0.72)', 17);
  ridge(h * 0.80, 14, 'rgba(84,152,104,0.88)', 23);
  crownRow(w / 2, h * 0.885, w * 0.35, 22, 17, 239, 0.95);
  crownRow(w / 2, h * 0.925, w * 0.36, 20, 19, 251, 1);
  c.strokeStyle = 'rgba(60,80,100,0.65)'; c.lineWidth = 3.5; c.lineCap = 'round';
  for (const [bx, by, bs] of [[0.34, 0.45, 9], [0.47, 0.51, 7]]) {
    c.beginPath(); c.arc(w * bx - bs, h * by, bs, Math.PI * 1.18, Math.PI * 1.82); c.stroke();
    c.beginPath(); c.arc(w * bx + bs, h * by, bs, Math.PI * 1.18, Math.PI * 1.82); c.stroke();
  }
  glassSheen(c, w * 0.17, h * 0.02, w * 0.66, h * 0.88, 0.15);
  c.restore();
  // mullions: centre post, rail, arch spokes, brass hub
  c.strokeStyle = 'rgba(150,120,80,0.35)'; c.lineCap = 'round'; c.lineWidth = 13;
  line(c, w / 2 + 2, h * 0.03, w / 2 + 2, h * 0.90);
  c.strokeStyle = '#fbf3df'; c.lineWidth = 12;
  line(c, w / 2, h * 0.02, w / 2, h * 0.90);
  line(c, w * 0.17, h * 0.58, w * 0.83, h * 0.58);
  c.lineWidth = 9;
  line(c, w / 2, h * 0.33, w * 0.265, h * 0.125);
  line(c, w / 2, h * 0.33, w * 0.735, h * 0.125);
  circ(c, w / 2, h * 0.33, 8); c.fillStyle = '#c9a24d'; c.fill();
  circ(c, w / 2 - 2.5, h * 0.33 - 2.5, 2.6); c.fillStyle = 'rgba(255,244,214,0.95)'; c.fill();
  c.fillStyle = grad(c, 0, h * 0.92, w, h * 0.05, '#fbf3df', '#ddc9a2');
  rr(c, w * 0.05, h * 0.92, w * 0.90, h * 0.045, 10); c.fill();
  // teal curtains: folded fabric gathered to brass tiebacks
  for (const s of [-1, 1]) {
    const base = (opts && (s < 0 ? opts.curtain : opts.curtain2)) || (s < 0 ? '#2f8f83' : '#35998c');
    const fabric = c.createLinearGradient(w / 2 + s * w * 0.26, 0, w / 2 + s * w * 0.44, 0);
    fabric.addColorStop(0, shade(base, s < 0 ? 1.18 : 0.82));
    fabric.addColorStop(0.55, base);
    fabric.addColorStop(1, shade(base, s < 0 ? 0.80 : 1.16));
    c.fillStyle = fabric;
    c.beginPath();
    c.moveTo(w / 2 + s * w * 0.405, h * 0.09);
    c.quadraticCurveTo(w / 2 + s * w * 0.305, h * 0.42, w / 2 + s * w * 0.365, h * 0.62);
    c.quadraticCurveTo(w / 2 + s * w * 0.44, h * 0.79, w / 2 + s * w * 0.42, h * 0.93);
    c.quadraticCurveTo(w / 2 + s * w * 0.36, h * 0.905, w / 2 + s * w * 0.305, h * 0.93);
    c.quadraticCurveTo(w / 2 + s * w * 0.27, h * 0.76, w / 2 + s * w * 0.295, h * 0.60);
    c.quadraticCurveTo(w / 2 + s * w * 0.28, h * 0.30, w / 2 + s * w * 0.30, h * 0.15);
    c.quadraticCurveTo(w / 2 + s * w * 0.34, h * 0.09, w / 2 + s * w * 0.405, h * 0.09);
    c.closePath(); c.fill();
    c.save(); c.clip();
    for (let i = 0; i < 5; i++) {
      const fx = w / 2 + s * w * (0.305 + i * 0.026);
      c.strokeStyle = i % 2 ? 'rgba(10,50,44,0.42)' : 'rgba(210,245,235,0.45)';
      c.lineWidth = 5; c.lineCap = 'round';
      c.beginPath(); c.moveTo(fx, h * 0.11);
      c.quadraticCurveTo(fx + s * w * 0.014, h * 0.40, w / 2 + s * w * 0.345, h * 0.62);
      c.quadraticCurveTo(fx + s * w * 0.026, h * 0.80, fx + s * w * 0.01, h * 0.93);
      c.stroke();
    }
    c.fillStyle = 'rgba(10,50,44,0.20)';
    c.fillRect(Math.min(w / 2 + s * w * 0.26, w / 2 + s * w * 0.44), h * 0.62 - 7, w * 0.18, 13);
    c.restore();
    ell(c, w / 2 + s * w * 0.345, h * 0.62, 13, 9, s * 0.5); c.fillStyle = '#c9a24d'; c.fill();
    ell(c, w / 2 + s * w * 0.345 - 3, h * 0.62 - 3, 5, 3.4, s * 0.5); c.fillStyle = 'rgba(255,244,214,0.85)'; c.fill();
  }
  // flower box on the sill
  c.fillStyle = grad(c, 0, h * 0.89, w * 0.40, h * 0.06, '#b85c40', '#8f4430');
  rr(c, w * 0.30, h * 0.89, w * 0.40, h * 0.055, 9); c.fill();
  c.fillStyle = '#c96a45'; rr(c, w * 0.30, h * 0.89, w * 0.40, 8, 4); c.fill();
  ell(c, w * 0.50, h * 0.892, w * 0.17, 5); c.fillStyle = '#3d2a1c'; c.fill();
  for (let i = 0; i < 6; i++) {
    const fx = w * (0.35 + i * 0.062), fy = h * 0.878 - (i % 2) * 5, r = 11.5;
    c.fillStyle = '#3e9460';
    ell(c, fx - 10, fy + 6, 7, 4, -0.6); c.fill();
    ell(c, fx + 10, fy + 6, 7, 4, 0.6); c.fill();
    c.fillStyle = ['#ff9db0', '#ffd166', '#f7c3d4'][i % 3];
    for (let p = 0; p < 5; p++) {
      const a = p / 5 * Math.PI * 2 - Math.PI / 2;
      ell(c, fx + Math.cos(a) * r * 0.66, fy + Math.sin(a) * r * 0.66, r * 0.52, r * 0.38, a); c.fill();
    }
    circ(c, fx, fy, r * 0.40); c.fillStyle = '#fff3d6'; c.fill();
    circ(c, fx, fy, r * 0.20); c.fillStyle = '#e8a13c'; c.fill();
  }
}

/* --- 25 fireplace --- */
function fireplaceSprite(c, w, h) {
  const R = rng(251);
  const arch = (inset) => {
    const r = w * .22 - inset, x0 = w / 2 - r, x1 = w / 2 + r;
    c.beginPath(); c.moveTo(x0, h * .92); c.lineTo(x0, h * .52);
    c.arc(w / 2, h * .52, r, Math.PI, 0); c.lineTo(x1, h * .92); c.closePath();
  };
  // hearth stone: two slabs with joints, bevel and warm light pool
  c.fillStyle = '#7d8794'; rr(c, w * .06, h * .925, w * .88, h * .065, 12); c.fill();
  c.fillStyle = grad(c, 0, h * .92, w, h * .07, '#c3cad3', '#9aa3ae');
  rr(c, w * .06, h * .92, w * .88, h * .055, 12); c.fill();
  c.strokeStyle = 'rgba(90,100,112,0.6)'; c.lineWidth = 3;
  for (const jx of [.28, .50, .72]) line(c, w * jx, h * .925, w * jx, h * .972);
  ell(c, w / 2, h * .945, w * .30, h * .022); c.fillStyle = 'rgba(255,170,80,0.30)'; c.fill();
  c.fillStyle = 'rgba(255,255,255,0.5)'; rr(c, w * .075, h * .923, w * .85, 4, 2); c.fill();
  // brick surround: mortar bed, clipped staggered courses, per-brick tone
  c.fillStyle = '#8a6a58'; rr(c, w * .10, h * .16, w * .80, h * .78, 16); c.fill();
  c.save(); rr(c, w * .10, h * .16, w * .80, h * .78, 16); c.clip();
  const bh = h * .085, bw = w * .155;
  for (let j = 0; j < 10; j++) {
    const off = (j % 2) * bw / 2;
    for (let i = -1; i < 7; i++) {
      const bx = w * .10 + i * bw + off, by = h * .16 + j * bh;
      c.fillStyle = shade(j % 3 ? '#b85c40' : '#a6533c', 0.88 + R() * 0.26);
      rr(c, bx + 3, by + 3, bw - 6, bh - 6, 6); c.fill();
      c.fillStyle = 'rgba(255,220,195,0.20)'; rr(c, bx + 6, by + 5, bw - 12, 4, 2); c.fill();
      c.fillStyle = 'rgba(60,25,15,0.22)'; rr(c, bx + 6, by + bh - 9, bw - 12, 4, 2); c.fill();
      for (let s = 0; s < 4; s++) {
        c.fillStyle = R() > .5 ? 'rgba(255,225,200,0.13)' : 'rgba(60,25,15,0.13)';
        c.fillRect(bx + 8 + R() * (bw - 18), by + 7 + R() * (bh - 15), 4, 3);
      }
    }
  }
  const surroundShade = c.createLinearGradient(w * .10, 0, w * .90, 0);
  surroundShade.addColorStop(0, 'rgba(255,235,210,0.14)'); surroundShade.addColorStop(.5, 'rgba(0,0,0,0)');
  surroundShade.addColorStop(1, 'rgba(40,15,8,0.22)');
  c.fillStyle = surroundShade; c.fillRect(w * .10, h * .16, w * .80, h * .78);
  c.restore();
  c.strokeStyle = 'rgba(70,35,22,0.5)'; c.lineWidth = 3;
  rr(c, w * .10, h * .16, w * .80, h * .78, 16); c.stroke();
  // firebox: soot-dark interior, inner back brick courses, ember glow bed
  // (animated flame tongues are painted by the renderer over this)
  arch(0); c.fillStyle = '#241209'; c.fill();
  c.save(); arch(0); c.clip();
  const inner = c.createRadialGradient(w / 2, h * .84, 8, w / 2, h * .72, w * .36);
  inner.addColorStop(0, 'rgba(255,185,95,0.92)'); inner.addColorStop(.45, 'rgba(225,105,45,0.55)');
  inner.addColorStop(.8, 'rgba(90,40,20,0.25)'); inner.addColorStop(1, 'rgba(20,10,5,0.55)');
  c.fillStyle = inner; c.fillRect(w * .26, h * .28, w * .48, h * .64);
  c.strokeStyle = 'rgba(0,0,0,0.45)'; c.lineWidth = 3;
  for (let j = 0; j < 7; j++) {
    const yy = h * (.40 + j * .075);
    line(c, w * .28, yy, w * .72, yy);
    for (let i = 0; i < 4; i++) {
      const jx = w * (.34 + i * .11 + (j % 2) * .05);
      line(c, jx, yy, jx, yy + h * .075);
    }
  }
  c.fillStyle = 'rgba(10,5,2,0.55)';
  c.beginPath(); c.ellipse(w / 2, h * .40, w * .20, h * .13, 0, Math.PI, 0); c.fill();
  // ash bed and glowing embers under the grate
  ell(c, w / 2, h * .905, w * .19, h * .032); c.fillStyle = '#4a3428'; c.fill();
  ell(c, w / 2, h * .898, w * .155, h * .026); c.fillStyle = '#6e4a34'; c.fill();
  for (let i = 0; i < 26; i++) {
    const ex = w * (.36 + R() * .28), ey = h * (.862 + R() * .045);
    circ(c, ex, ey, 3.5 + R() * 4.5);
    c.fillStyle = ['#ffb84d', '#ff7a3c', '#ffd98a', '#c94f26'][i % 4]; c.fill();
    circ(c, ex - 1.2, ey - 1.2, 1.4); c.fillStyle = 'rgba(255,250,225,0.9)'; c.fill();
  }
  c.restore();
  // arch voussoirs: wedge bricks radiating around the opening + keystone
  for (let i = 0; i < 11; i++) {
    const a = Math.PI + i / 10 * Math.PI;
    const r0 = w * .225, r1 = w * .285;
    const x0 = w / 2 + Math.cos(a) * r0, y0 = h * .52 + Math.sin(a) * r0;
    const x1 = w / 2 + Math.cos(a) * r1, y1 = h * .52 + Math.sin(a) * r1;
    c.strokeStyle = i === 5 ? '#c97a54' : shade('#b85c40', 0.92 + (i % 3) * 0.09);
    c.lineWidth = w * .052; c.lineCap = 'butt';
    line(c, x0, y0, x1, y1);
    c.strokeStyle = 'rgba(255,225,200,0.35)'; c.lineWidth = 2.5;
    line(c, x0, y0 - 3, x1, y1 - 3);
  }
  arch(0); c.strokeStyle = 'rgba(30,15,8,0.65)'; c.lineWidth = 4; c.stroke();
  // grate: front bars, feet and finials in front of the logs
  const log = (x1, y1, x2, y2, wid) => {
    c.strokeStyle = '#3c2413'; c.lineCap = 'round'; c.lineWidth = wid + 4;
    line(c, x1, y1, x2, y2);
    c.strokeStyle = '#6e4526'; c.lineWidth = wid; line(c, x1, y1, x2, y2);
    c.strokeStyle = 'rgba(255,180,110,0.35)'; c.lineWidth = 3;
    line(c, x1, y1 - wid * .28, x2, y2 - wid * .28);
    c.strokeStyle = 'rgba(20,10,4,0.55)'; c.lineWidth = 2.5;
    for (let t = .18; t < .95; t += .18)
      line(c, x1 + (x2 - x1) * t, y1 + (y2 - y1) * t - wid * .34,
        x1 + (x2 - x1) * t + 5, y1 + (y2 - y1) * t + wid * .30);
  };
  log(w * .365, h * .888, w * .615, h * .838, 24);
  log(w * .635, h * .892, w * .405, h * .828, 20);
  log(w * .44, h * .862, w * .58, h * .852, 15);
  for (const [ex, ey, er] of [[.358, .890, 13], [.642, .894, 11]]) {
    circ(c, w * ex, h * ey, er); c.fillStyle = '#c98d54'; c.fill();
    circ(c, w * ex, h * ey, er * .68); c.strokeStyle = '#96683e'; c.lineWidth = 2.5; c.stroke();
    circ(c, w * ex, h * ey, er * .38); c.stroke();
    circ(c, w * ex, h * ey, 2.2); c.fillStyle = '#6e4a2c'; c.fill();
  }
  c.strokeStyle = '#22262f'; c.lineCap = 'round';
  c.lineWidth = 6; line(c, w * .335, h * .898, w * .665, h * .898);
  c.lineWidth = 5;
  for (let i = 0; i < 7; i++) {
    const gx = w * (.355 + i * .048);
    line(c, gx, h * .898, gx, h * .848);
    circ(c, gx, h * .844, 4.5); c.fillStyle = '#2c3038'; c.fill();
  }
  line(c, w * .345, h * .898, w * .335, h * .918); line(c, w * .655, h * .898, w * .665, h * .918);
  // mantel shelf: wood grain, polished top, corbels
  for (const cx2 of [.17, .83]) {
    c.fillStyle = grad(c, 0, h * .17, w, h * .07, '#7c5636', '#54381f');
    c.beginPath(); c.moveTo(w * (cx2 - .045), h * .17); c.lineTo(w * (cx2 + .045), h * .17);
    c.lineTo(w * (cx2 + .02), h * .245); c.quadraticCurveTo(w * cx2, h * .26, w * (cx2 - .02), h * .245);
    c.closePath(); c.fill();
    circ(c, w * cx2, h * .205, 6); c.fillStyle = 'rgba(255,225,190,0.35)'; c.fill();
  }
  c.fillStyle = 'rgba(0,0,0,0.30)'; rr(c, w * .05, h * .122, w * .90, h * .055, 11); c.fill();
  c.fillStyle = grad(c, 0, h * .115, w, h * .055, '#96683e', '#6e4a2c');
  rr(c, w * .05, h * .115, w * .90, h * .055, 11); c.fill();
  c.save(); rr(c, w * .05, h * .115, w * .90, h * .055, 11); c.clip();
  c.strokeStyle = 'rgba(60,38,18,0.4)'; c.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const gy = h * (.122 + i * .009);
    c.beginPath(); c.moveTo(w * .05, gy);
    c.bezierCurveTo(w * .35, gy + 3, w * .65, gy - 3, w * .95, gy + 2); c.stroke();
  }
  c.restore();
  c.fillStyle = 'rgba(255,240,215,0.4)'; rr(c, w * .06, h * .117, w * .88, h * .013, 6); c.fill();
  // garland swags: leafy strokes, berries, tiny warm bulbs
  for (const [gx0, gx1] of [[.10, .50], [.50, .90]]) {
    c.strokeStyle = '#256b44'; c.lineWidth = 11; c.lineCap = 'round';
    c.beginPath(); c.moveTo(w * gx0, h * .185);
    c.quadraticCurveTo(w * ((gx0 + gx1) / 2), h * .285, w * gx1, h * .185); c.stroke();
    c.strokeStyle = '#2f8a58'; c.lineWidth = 7;
    c.beginPath(); c.moveTo(w * gx0, h * .182);
    c.quadraticCurveTo(w * ((gx0 + gx1) / 2), h * .278, w * gx1, h * .182); c.stroke();
  }
  for (let i = 0; i < 26; i++) {
    const t = i / 25, gx = w * (.10 + t * .80);
    const gy = h * (.205 + Math.abs(Math.sin(t * Math.PI * 2)) * .038);
    ell(c, gx, gy, 8, 4.5, (i % 5 - 2) * .5);
    c.fillStyle = i % 2 ? '#3e9e6a' : '#2f8a58'; c.fill();
  }
  for (let i = 0; i < 14; i++) {
    const t = i / 13, gx = w * (.115 + t * .77);
    const gy = h * (.20 + Math.abs(Math.sin(t * Math.PI * 2)) * .04);
    circ(c, gx, gy, 6.5); c.fillStyle = 'rgba(255,220,150,0.35)'; c.fill();
    circ(c, gx, gy, 4.2); c.fillStyle = i % 3 ? '#e0483e' : '#ffd166'; c.fill();
    circ(c, gx - 1.4, gy - 1.4, 1.4); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
  }
  // mantel clock: rim, face, tick marks (hands drawn live by renderer)
  circ(c, w * .50, h * .064, 24); c.fillStyle = 'rgba(0,0,0,0.28)'; c.fill();
  circ(c, w * .50, h * .062, 23);
  c.fillStyle = metalSheen(c, w * .50 - 23, h * .062 - 23, 46, 46, '#a87c34'); c.fill();
  circ(c, w * .50, h * .062, 18.5); c.fillStyle = grad(c, 0, h * .062 - 18, w, 37, '#fffaf0', '#f0e2c8'); c.fill();
  c.strokeStyle = '#6e4a2c'; c.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    c.lineWidth = i % 3 ? 2 : 3.5;
    line(c, w * .50 + Math.cos(a) * 14.5, h * .062 + Math.sin(a) * 14.5,
      w * .50 + Math.cos(a) * 17, h * .062 + Math.sin(a) * 17);
  }
  ell(c, w * .50 - 8, h * .062 - 10, 7, 4, -0.6); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fill();
  rr(c, w * .465, h * .108, w * .07, h * .014, 5); c.fillStyle = '#6e4a2c'; c.fill();
  // vase with flowers, candles in brass holders (flames flicker in renderer)
  c.fillStyle = 'rgba(0,0,0,0.25)'; ell(c, w * .205, h * .117, 17, 4); c.fill();
  c.fillStyle = grad(c, w * .155, h * .03, w * .10, h * .09, '#3aa08f', '#1f6a60');
  c.beginPath(); c.moveTo(w * .185, h * .115); c.quadraticCurveTo(w * .150, h * .06, w * .185, h * .032);
  c.lineTo(w * .225, h * .032); c.quadraticCurveTo(w * .260, h * .06, w * .225, h * .115);
  c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.4)'; rr(c, w * .176, h * .045, 6, h * .055, 3); c.fill();
  ell(c, w * .205, h * .032, w * .022, 4.5); c.fillStyle = '#18544c'; c.fill();
  c.strokeStyle = '#2f8a58'; c.lineWidth = 3.5; c.lineCap = 'round';
  for (let i = -1; i <= 1; i++) line(c, w * .205, h * .035, w * .205 + i * 19, h * .030 - (1 - Math.abs(i)) * 6);
  for (let i = -1; i <= 1; i++) {
    const fx = w * .205 + i * 19, fy = h * .028 - (1 - Math.abs(i)) * 6;
    for (let p = 0; p < 5; p++) {
      const a = p / 5 * Math.PI * 2 - Math.PI / 2;
      circ(c, fx + Math.cos(a) * 6.5, fy + Math.sin(a) * 6.5, 5.5);
      c.fillStyle = i ? '#ff9db0' : '#f7c3d4'; c.fill();
    }
    circ(c, fx, fy, 4); c.fillStyle = '#ffd166'; c.fill();
  }
  for (const sx of [.78, .845]) {
    ell(c, w * (sx + .026), h * .117, 14, 4);
    c.fillStyle = metalSheen(c, w * sx, h * .108, w * .052, 9, '#c9a24d'); c.fill();
    c.fillStyle = grad(c, w * sx, h * .052, 17, h * .063, '#fffdf6', '#e9dcc2');
    rr(c, w * sx, h * .052, 17, h * .063, 5); c.fill();
    c.fillStyle = 'rgba(255,190,120,0.5)'; rr(c, w * sx, h * .052, 17, 7, 3); c.fill();
    c.strokeStyle = '#4a3428'; c.lineWidth = 2.5; c.lineCap = 'round';
    line(c, w * sx + 8.5, h * .052, w * sx + 8.5, h * .044);
    c.fillStyle = 'rgba(255,255,255,0.65)'; c.fillRect(w * sx + 2.5, h * .058, 3, h * .045);
  }
  // log basket: woven bands, rim, spare logs with end rings, handle
  c.strokeStyle = '#6e4a2c'; c.lineWidth = 6; c.lineCap = 'round';
  c.beginPath(); c.arc(w * .075, h * .80, w * .062, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
  log(w * .052, h * .815, w * .037, h * .715, 15);
  log(w * .097, h * .815, w * .112, h * .705, 15);
  for (const [ex, ey] of [[.035, .71], [.114, .70]]) {
    circ(c, w * ex, h * ey, 9.5); c.fillStyle = '#c98d54'; c.fill();
    circ(c, w * ex, h * ey, 5.5); c.strokeStyle = '#96683e'; c.lineWidth = 2; c.stroke();
    circ(c, w * ex, h * ey, 2); c.fillStyle = '#6e4a2c'; c.fill();
  }
  c.fillStyle = grad(c, 0, h * .80, w, h * .15, '#a9713d', '#7c522e');
  c.beginPath(); c.moveTo(w * .015, h * .80); c.lineTo(w * .135, h * .80);
  c.lineTo(w * .12, h * .95); c.lineTo(w * .03, h * .95); c.closePath(); c.fill();
  c.save();
  c.beginPath(); c.moveTo(w * .015, h * .80); c.lineTo(w * .135, h * .80);
  c.lineTo(w * .12, h * .95); c.lineTo(w * .03, h * .95); c.closePath(); c.clip();
  c.strokeStyle = 'rgba(80,50,24,0.55)'; c.lineWidth = 3.5;
  for (const yy of [.845, .885, .925]) line(c, w * .01, h * yy, w * .14, h * yy);
  for (let i = 0; i < 6; i++) line(c, w * (.025 + i * .02), h * .80, w * (.035 + i * .017), h * .95);
  c.fillStyle = 'rgba(255,230,190,0.20)'; c.fillRect(w * .02, h * .80, w * .025, h * .15);
  c.restore();
  c.fillStyle = '#8a5f38'; rr(c, w * .010, h * .79, w * .13, h * .026, 9); c.fill();
  c.fillStyle = 'rgba(255,235,200,0.4)'; rr(c, w * .014, h * .792, w * .122, 4, 2); c.fill();
}

/* --- 26 beanbag --- */
function beanbagSprite(c, w, h, variant) {
  const col = ['#e07856', '#2f8f83', '#f4b942'][variant % 3];
  const cx = w / 2;
  seatShadow(c, cx, h * .95, w * .44, h * .07, .20);
  // squashy blob body, defined once so weave and shading clip to it
  const body = (dy) => {
    c.beginPath();
    c.moveTo(cx - w * .44, h * (.86 + dy));
    c.bezierCurveTo(cx - w * .50, h * (.45 + dy), cx - w * .34, h * (.14 + dy), cx - w * .10, h * (.10 + dy));
    c.bezierCurveTo(cx + w * .16, h * (.06 + dy), cx + w * .42, h * (.22 + dy), cx + w * .46, h * (.52 + dy));
    c.bezierCurveTo(cx + w * .49, h * (.78 + dy), cx + w * .38, h * (.93 + dy), cx + w * .16, h * (.95 + dy));
    c.lineTo(cx - w * .20, h * (.95 + dy));
    c.bezierCurveTo(cx - w * .36, h * (.94 + dy), cx - w * .42, h * (.92 + dy), cx - w * .44, h * (.86 + dy));
    c.closePath();
  };
  c.fillStyle = shade(col, 0.76); body(0); c.fill();
  c.fillStyle = grad(c, 0, h * .03, w, h * .92, shade(col, 1.18), shade(col, 0.98));
  body(-0.04); c.fill();
  c.save(); body(-0.04); c.clip();
  // fabric weave speckle, denser than before so the surface reads cloth
  const R = rng(260 + variant);
  for (let i = 0; i < 420; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.09)';
    c.fillRect(cx + (R() - .5) * w * .92, h * (.04 + R() * .88), 3.5, 2);
  }
  // form shading: lit upper-left, deep AO low and at the right flank
  c.fillStyle = 'rgba(255,255,255,0.18)'; ell(c, cx - w * .20, h * .26, w * .22, h * .17, -.5); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.16)'; ell(c, cx + w * .34, h * .72, w * .20, h * .26, .4); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.14)'; ell(c, cx, h * .90, w * .40, h * .10); c.fill();
  c.restore();
  // seat dimple: soft nested depression, not a hard target
  ell(c, cx + w * .02, h * .345, w * .25, h * .155); c.fillStyle = 'rgba(0,0,0,0.10)'; c.fill();
  ell(c, cx + w * .02, h * .33, w * .21, h * .125); c.fillStyle = shade(col, 0.93); c.fill();
  ell(c, cx + w * .02, h * .315, w * .155, h * .09); c.fillStyle = shade(col, 0.99); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.30)'; c.lineWidth = 3.5;
  c.beginPath(); c.ellipse(cx + w * .02, h * .345, w * .25, h * .155, 0, Math.PI * .15, Math.PI * .85); c.stroke();
  // panel seams radiating from the dimple, double-stitched
  for (const a of [-2.6, -1.9, -0.6, 0.15, 0.9, 2.2]) {
    const x1 = cx + w * .02 + Math.cos(a) * w * .11, y1 = h * .33 + Math.sin(a) * h * .075;
    const x2 = cx + Math.cos(a) * w * .30, y2 = h * .45 + Math.sin(a) * h * .24;
    const x3 = cx + Math.cos(a) * w * .425, y3 = h * .58 + Math.sin(a) * h * .30;
    c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 4.5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x1, y1); c.quadraticCurveTo(x2, y2, x3, y3); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.38)'; c.lineWidth = 2.5; c.setLineDash([7, 6]);
    c.beginPath(); c.moveTo(x1 + 4, y1 + 2); c.quadraticCurveTo(x2 + 4, y2 + 2, x3 + 3, y3 + 2); c.stroke();
    c.setLineDash([]);
  }
  circ(c, cx + w * .02, h * .33, 9); c.fillStyle = shade(col, 0.80); c.fill();
  circ(c, cx + w * .02 - 2.5, h * .33 - 2.5, 3.5); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fill();
  // rim highlight and carry handle with stitched mounts
  c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 8; c.lineCap = 'round';
  c.beginPath(); c.arc(cx - w * .13, h * .42, w * .30, Math.PI * 1.05, Math.PI * 1.45); c.stroke();
  c.strokeStyle = shade(col, 0.70); c.lineWidth = 10;
  c.beginPath(); c.arc(cx + w * .30, h * .16, w * .085, Math.PI * 1.1, Math.PI * 1.95); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 3; c.setLineDash([6, 5]);
  c.beginPath(); c.arc(cx + w * .30, h * .16, w * .085, Math.PI * 1.15, Math.PI * 1.9); c.stroke();
  c.setLineDash([]);
  for (const a of [Math.PI * 1.1, Math.PI * 1.95]) {
    circ(c, cx + w * .30 + Math.cos(a) * w * .085, h * .16 + Math.sin(a) * w * .085, 7);
    c.fillStyle = shade(col, 0.78); c.fill();
  }
  // plump cushion resting on it: shadow, crown, piping, corner creases
  // (the old flat patches read as bandages; these sit ON the bag)
  c.save(); c.translate(cx - w * .24, h * .52); c.rotate(-0.18);
  c.fillStyle = 'rgba(0,0,0,0.22)'; rr(c, -w * .13 + 5, -h * .15 + 8, w * .26, h * .30, 22); c.fill();
  c.fillStyle = grad(c, 0, -h * .15, w, h * .30, '#f9efdb', '#ecd9b8');
  rr(c, -w * .13, -h * .15, w * .26, h * .30, 22); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.35)'; ell(c, -w * .035, -h * .06, w * .06, h * .07); c.fill();
  c.strokeStyle = 'rgba(160,110,60,0.55)'; c.lineWidth = 3.5;
  rr(c, -w * .105, -h * .125, w * .21, h * .25, 17); c.stroke();
  c.strokeStyle = 'rgba(160,110,60,0.45)'; c.lineWidth = 2.5; c.lineCap = 'round';
  for (const [px, py] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
    line(c, px * w * .10, py * h * .115, px * w * .06, py * h * .07);
  circ(c, 0, 0, 6); c.fillStyle = 'rgba(160,110,60,0.35)'; c.fill();
  circ(c, -1.8, -1.8, 2.4); c.fillStyle = 'rgba(255,255,255,0.8)'; c.fill();
  c.restore();
  // open book with cover, page block and ruled text, angled on the bag
  c.save(); c.translate(cx + w * .19, h * .62); c.rotate(0.28);
  c.fillStyle = 'rgba(0,0,0,0.24)'; rr(c, -40 + 4, -15 + 6, 84, 34, 7); c.fill();
  c.fillStyle = grad(c, -42, -17, 84, 34, '#6f93c9', '#4a6da3'); rr(c, -42, -17, 84, 34, 7); c.fill();
  c.fillStyle = '#fdfaf2'; rr(c, -38, -13, 36, 26, 4); c.fill(); rr(c, 2, -13, 36, 26, 4); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.12)'; c.fillRect(-3, -13, 6, 26);
  c.fillStyle = 'rgba(100,110,130,0.6)';
  for (let i = 0; i < 3; i++) {
    c.fillRect(-32, -8 + i * 8, 26 - (i % 2) * 6, 3.5);
    c.fillRect(8, -8 + i * 8, 26 - ((i + 1) % 2) * 6, 3.5);
  }
  c.restore();
}

/* --- 27 ping-pong table --- */
function pingpongSprite(c, w, h) {
  const R = rng(271);
  // leg frames: shaded square tubing, cross braces, caster forks and wheels
  const tube = (x1, y1, x2, y2, wid) => {
    c.strokeStyle = '#262b33'; c.lineCap = 'round'; c.lineWidth = wid;
    line(c, x1, y1, x2, y2);
    c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = Math.max(2, wid * .28);
    line(c, x1 - wid * .18, y1, x2 - wid * .18, y2);
  };
  tube(w * .12, h * .60, w * .09, h * .955, 14); tube(w * .88, h * .60, w * .91, h * .955, 14);
  tube(w * .30, h * .64, w * .30, h * .935, 13); tube(w * .70, h * .64, w * .70, h * .935, 13);
  tube(w * .10, h * .855, w * .30, h * .855, 9); tube(w * .70, h * .855, w * .90, h * .855, 9);
  tube(w * .115, h * .70, w * .30, h * .845, 7); tube(w * .885, h * .70, w * .70, h * .845, 7);
  tube(w * .30, h * .90, w * .70, h * .90, 8);
  for (const lx of [.09, .30, .70, .91]) {
    c.strokeStyle = '#3a404c'; c.lineWidth = 5; c.lineCap = 'round';
    line(c, w * lx - 7, h * .945, w * lx - 7, h * .978);
    line(c, w * lx + 7, h * .945, w * lx + 7, h * .978);
    circ(c, w * lx, h * .978, 11); c.fillStyle = '#1c2029'; c.fill();
    circ(c, w * lx, h * .978, 6); c.fillStyle = metalSheen(c, w * lx - 6, h * .978 - 6, 12, 12, '#9aa3ae'); c.fill();
    circ(c, w * lx, h * .978, 2.4); c.fillStyle = '#2c3038'; c.fill();
    ell(c, w * lx - 5, h * .970, 3.5, 2.2, -0.5); c.fillStyle = 'rgba(255,255,255,0.6)'; c.fill();
  }
  // apron under the top edge
  c.fillStyle = grad(c, 0, h * .60, w, h * .10, '#274b5e', '#18333f');
  c.beginPath(); c.moveTo(w * .015, h * .70); c.lineTo(w * .985, h * .70);
  c.lineTo(w * .955, h * .635); c.lineTo(w * .045, h * .635); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(w * .03, h * .668, w * .94, 3);
  // table top: matte blue-green with fine nap speckle and soft sheen
  const topPath = (dy) => {
    c.beginPath(); c.moveTo(w * .015, h * .665 + dy); c.lineTo(w * .085, h * .225 + dy);
    c.lineTo(w * .915, h * .225 + dy); c.lineTo(w * .985, h * .665 + dy); c.closePath();
  };
  topPath(h * .035); c.fillStyle = '#16323f'; c.fill();
  const tg = c.createLinearGradient(0, h * .2, 0, h * .7);
  tg.addColorStop(0, '#31879e'); tg.addColorStop(.55, '#2b7f96'); tg.addColorStop(1, '#226276');
  topPath(0); c.fillStyle = tg; c.fill();
  c.save(); topPath(0); c.clip();
  for (let i = 0; i < 260; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.05)';
    c.fillRect(w * (.03 + R() * .94), h * (.23 + R() * .43), 3, 3);
  }
  c.fillStyle = 'rgba(255,255,255,0.10)';
  c.beginPath(); c.moveTo(w * .30, h * .225); c.lineTo(w * .47, h * .225);
  c.lineTo(w * .33, h * .665); c.lineTo(w * .14, h * .665); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.05)';
  c.beginPath(); c.moveTo(w * .62, h * .225); c.lineTo(w * .70, h * .225);
  c.lineTo(w * .60, h * .665); c.lineTo(w * .50, h * .665); c.closePath(); c.fill();
  c.restore();
  // regulation lines: boundary, doubles centre line, net shadow line
  c.strokeStyle = 'rgba(0,0,0,0.25)'; c.lineWidth = 8;
  c.beginPath(); c.moveTo(w * .048, h * .642); c.lineTo(w * .108, h * .272);
  c.lineTo(w * .898, h * .272); c.lineTo(w * .958, h * .642); c.closePath(); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.95)'; c.lineWidth = 6.5; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(w * .045, h * .635); c.lineTo(w * .105, h * .265);
  c.lineTo(w * .895, h * .265); c.lineTo(w * .955, h * .635); c.closePath(); c.stroke();
  c.lineWidth = 4.5; line(c, w * .5, h * .228, w * .5, h * .662);
  c.strokeStyle = 'rgba(0,0,0,0.20)'; c.lineWidth = 10;
  line(c, w * .06, h * .462, w * .94, h * .462);
  // net: fine mesh with perspective rows, white top cord with gentle sag
  c.fillStyle = 'rgba(24,44,62,0.42)';
  c.beginPath(); c.moveTo(w * .055, h * .445); c.lineTo(w * .945, h * .445);
  c.lineTo(w * .945, h * .302); c.lineTo(w * .055, h * .302); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(235,245,250,0.55)'; c.lineWidth = 2;
  for (let i = 0; i <= 36; i++) {
    const nx = w * (.055 + i * .0247);
    line(c, nx, h * .302, nx, h * .445);
  }
  for (let j = 0; j <= 6; j++) {
    const ny = h * (.302 + j * .0238);
    c.strokeStyle = `rgba(235,245,250,${0.35 + j * 0.05})`;
    line(c, w * .055, ny, w * .945, ny);
  }
  c.fillStyle = grad(c, 0, h * .283, w, h * .034, '#ffffff', '#dfe5ec');
  c.beginPath(); c.moveTo(w * .045, h * .285); c.lineTo(w * .955, h * .285);
  c.lineTo(w * .955, h * .314);
  c.quadraticCurveTo(w * .5, h * .330, w * .045, h * .314);
  c.closePath(); c.fill();
  c.strokeStyle = 'rgba(90,110,130,0.5)'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(w * .045, h * .314);
  c.quadraticCurveTo(w * .5, h * .330, w * .955, h * .314); c.stroke();
  // net posts with clamp jaws and round caps
  for (const px2 of [.042, .958]) {
    c.fillStyle = '#22262f'; rr(c, w * px2 - 16, h * .452, 32, h * .055, 7); c.fill();
    c.fillStyle = metalSheen(c, w * px2 - 7, h * .26, 14, h * .21, '#5a6470');
    rr(c, w * px2 - 7, h * .262, 14, h * .205, 6); c.fill();
    circ(c, w * px2, h * .256, 11); c.fillStyle = '#2c3038'; c.fill();
    ell(c, w * px2 - 4, h * .250, 4, 2.6, -0.5); c.fillStyle = 'rgba(255,255,255,0.65)'; c.fill();
    circ(c, w * px2, h * .478, 5); c.fillStyle = '#c7ccd4'; c.fill();
  }
  // paddles: wooden blade edge, rubber face with stipple, flared handle
  const paddle = (x, y, ang, col) => {
    c.save(); c.translate(x, y); c.rotate(ang);
    ell(c, 5, 12, 42, 48); c.fillStyle = 'rgba(0,0,0,0.28)'; c.fill();
    c.fillStyle = grad(c, -11, 24, 22, 56, '#d9a868', '#a9713d');
    c.beginPath(); c.moveTo(-9, 24); c.lineTo(9, 24); c.lineTo(12, 76);
    c.quadraticCurveTo(0, 84, -12, 76); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(110,70,35,0.55)'; c.lineWidth = 2;
    line(c, -4, 30, -5, 72); line(c, 4, 30, 5, 72);
    ell(c, 0, 4, 41, 47); c.fillStyle = '#8a5f38'; c.fill();
    ell(c, 0, 4, 39, 45); c.fillStyle = '#c98d54'; c.fill();
    ell(c, 0, 0, 38, 44);
    c.fillStyle = grad(c, 0, -44, 76, 88, shade(col, 1.22), shade(col, 0.88)); c.fill();
    c.save(); ell(c, 0, 0, 38, 44); c.clip();
    for (let i = 0; i < 80; i++) {
      c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.10)';
      c.fillRect(-36 + R() * 72, -42 + R() * 84, 2.6, 2.6);
    }
    c.restore();
    ell(c, 0, 0, 38, 44); c.strokeStyle = 'rgba(0,0,0,0.35)'; c.lineWidth = 2.5; c.stroke();
    ell(c, -12, -16, 14, 19, -0.4); c.fillStyle = 'rgba(255,255,255,0.26)'; c.fill();
    c.restore();
  };
  paddle(w * .24, h * .545, 0.7, '#e0483e');
  paddle(w * .78, h * .515, -2.4, '#2c3038');
  // balls: contact shadow, shaded sphere, seam arc, specular
  for (const [bx, by] of [[.38, .385], [.63, .58], [.55, .345]]) {
    ell(c, w * bx + 3, h * by + 11, 13, 5); c.fillStyle = 'rgba(0,0,0,0.30)'; c.fill();
    circ(c, w * bx, h * by, 13);
    const bg = c.createRadialGradient(w * bx - 5, h * by - 6, 2, w * bx, h * by, 14);
    bg.addColorStop(0, '#ffffff'); bg.addColorStop(.7, '#f3ecdc'); bg.addColorStop(1, '#d8cbb2');
    c.fillStyle = bg; c.fill();
    c.strokeStyle = 'rgba(224,120,86,0.85)'; c.lineWidth = 2.5;
    c.beginPath(); c.arc(w * bx, h * by, 9.5, 0.4, 2.2); c.stroke();
    circ(c, w * bx - 4.5, h * by - 5.5, 3.6); c.fillStyle = 'rgba(255,255,255,0.95)'; c.fill();
  }
  // score flip cards: stand, hinged cards, printed digits as segment bars
  c.fillStyle = 'rgba(0,0,0,0.30)'; rr(c, w * .848, h * .728, w * .115, h * .17, 10); c.fill();
  c.fillStyle = grad(c, 0, h * .72, w, h * .17, '#3a404c', '#22262f');
  rr(c, w * .845, h * .72, w * .115, h * .17, 10); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.18)'; rr(c, w * .845, h * .72, w * .115, h * .02, 8); c.fill();
  const digit = (dx, segs) => {
    c.fillStyle = grad(c, 0, h * .745, w * .04, h * .12, '#ffffff', '#ece2cc');
    rr(c, w * dx, h * .745, w * .04, h * .12, 6); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(w * dx, h * .802, w * .04, 3);
    circ(c, w * dx + 5, h * .758, 2.6); c.fillStyle = '#9aa3ae'; c.fill();
    circ(c, w * (dx + .04) - 5, h * .758, 2.6); c.fill();
    c.fillStyle = '#2c3038';
    const x0 = w * (dx + .009), x1 = w * (dx + .031), ym = h * .805;
    const seg = (x, y, sw, sh) => { rr(c, x, y, sw, sh, 2.5); c.fill(); };
    if (segs.includes('t')) seg(x0, h * .762, x1 - x0, 5);
    if (segs.includes('m')) seg(x0, ym - 2.5, x1 - x0, 5);
    if (segs.includes('b')) seg(x0, h * .843, x1 - x0, 5);
    if (segs.includes('ul')) seg(x0, h * .764, 5, ym - h * .766);
    if (segs.includes('ur')) seg(x1 - 5, h * .764, 5, ym - h * .766);
    if (segs.includes('ll')) seg(x0, ym, 5, h * .845 - ym);
    if (segs.includes('lr')) seg(x1 - 5, ym, 5, h * .845 - ym);
  };
  digit(.858, ['t', 'ul', 'ur', 'll', 'lr', 'b']); // 0
  digit(.906, ['t', 'ul', 'ur', 'm', 'll', 'lr', 'b']); // 8
}

/* --- 28 umbrella (parasol) --- */
function umbrellaSprite(c, w, h, variant) {
  // Parasol: eight fabric panels with per-panel shading and stitched
  // seams, scalloped valance, curved ribs, wooden pole with crank,
  // string lights with glow, planted terracotta base.
  const cx = w / 2, R = rng(variant ? 287 : 281);
  const cols = variant ? ['#2f8f83', '#f4e3c2'] : ['#e07856', '#fbe3d6'];
  c.fillStyle = 'rgba(30,24,16,0.16)'; ell(c, cx, h * .988, w * .20, h * .016); c.fill();
  // pole with wood grain + hub
  c.strokeStyle = '#8a5f38'; c.lineWidth = 13; c.lineCap = 'round';
  line(c, cx, h * .28, cx, h * .94);
  c.strokeStyle = 'rgba(90,58,32,0.55)'; c.lineWidth = 3;
  line(c, cx - 3, h * .34, cx - 3, h * .90);
  c.strokeStyle = 'rgba(255,230,195,0.35)';
  line(c, cx + 3.5, h * .34, cx + 3.5, h * .90);
  circ(c, cx, h * .40, 13); c.fillStyle = '#6e4a2c'; c.fill();
  circ(c, cx - 4, h * .40 - 4, 4.5); c.fillStyle = 'rgba(255,230,195,0.6)'; c.fill();
  // underside ribs from the hub
  c.strokeStyle = 'rgba(110,74,44,0.55)'; c.lineWidth = 4.5;
  for (let i = 0; i <= 8; i++) {
    const x = w * (0.035 + i * 0.93 / 8);
    const lift = Math.pow(Math.abs(i - 4) / 4, 2) * h * .095;
    c.beginPath(); c.moveTo(cx, h * .40);
    c.quadraticCurveTo((cx + x) / 2, h * .40 + lift * .4, x, h * .425 + lift);
    c.stroke();
  }
  // canopy panels
  const topY = h * .05, rimY = h * .405, segs = 8;
  const panelPath = (i) => {
    const x0 = w * (0.035 + i * 0.93 / segs), x1 = w * (0.035 + (i + 1) * 0.93 / segs);
    const xm = (x0 + x1) / 2;
    const lift = Math.pow(Math.abs(i - (segs - 1) / 2) / (segs / 2), 2) * h * .095;
    c.beginPath(); c.moveTo(cx, topY);
    c.quadraticCurveTo(x0 + (cx - x0) * .16, rimY - h * .21 + lift * .4, x0, rimY + lift);
    c.quadraticCurveTo(xm, rimY + lift + h * .052, x1, rimY + lift);
    c.quadraticCurveTo(x1 + (cx - x1) * .16, rimY - h * .21 + lift * .4, cx, topY);
    c.closePath();
    return { x0, x1, xm, lift };
  };
  for (let i = 0; i < segs; i++) {
    const { x0, x1, lift } = panelPath(i);
    c.fillStyle = grad(c, 0, topY, w, rimY - topY + h * .06,
      shade(cols[i % 2], 1.10), shade(cols[i % 2], .90));
    c.fill();
    c.save(); panelPath(i); c.clip();
    // fabric shading: dark toward the rib, soft sheen mid-panel
    const fg = c.createLinearGradient(x0, 0, x1, 0);
    fg.addColorStop(0, 'rgba(70,40,25,0.20)'); fg.addColorStop(.45, 'rgba(255,255,245,0.13)');
    fg.addColorStop(1, 'rgba(70,40,25,0.20)');
    c.fillStyle = fg; c.fillRect(x0, 0, x1 - x0, rimY + lift + h * .07);
    c.restore();
  }
  // scalloped valance hanging below the rim
  for (let i = 0; i < segs; i++) {
    const x0 = w * (0.035 + i * 0.93 / segs), x1 = w * (0.035 + (i + 1) * 0.93 / segs);
    const xm = (x0 + x1) / 2;
    const lift = Math.pow(Math.abs(i - (segs - 1) / 2) / (segs / 2), 2) * h * .095;
    c.fillStyle = shade(cols[i % 2], .88);
    c.beginPath(); c.moveTo(x0, rimY + lift);
    c.quadraticCurveTo(xm, rimY + lift + h * .052, x1, rimY + lift);
    c.quadraticCurveTo(xm, rimY + lift + h * .105, x0, rimY + lift);
    c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,250,240,0.55)'; c.lineWidth = 2.5; c.setLineDash([6, 5]);
    c.beginPath(); c.moveTo(x0 + 3, rimY + lift + h * .018);
    c.quadraticCurveTo(xm, rimY + lift + h * .082, x1 - 3, rimY + lift + h * .018);
    c.stroke(); c.setLineDash([]);
  }
  // ribs over the seams + stitched seam lines
  c.lineCap = 'round';
  for (let i = 0; i <= segs; i++) {
    const x = w * (0.035 + i * 0.93 / segs);
    const lift = Math.pow(Math.abs(i - segs / 2) / (segs / 2), 2) * h * .095;
    c.strokeStyle = 'rgba(90,58,32,0.38)'; c.lineWidth = 4;
    c.beginPath(); c.moveTo(cx, topY + 5);
    c.quadraticCurveTo(x + (cx - x) * .16, rimY - h * .21 + lift * .4, x, rimY + lift + 3);
    c.stroke();
  }
  c.fillStyle = 'rgba(255,255,255,0.18)'; // broad sheen, upper left
  ell(c, cx - w * .17, h * .20, w * .19, h * .07, -0.42); c.fill();
  // cap + brass finial
  c.fillStyle = shade(cols[0], .92);
  c.beginPath(); c.moveTo(cx - 26, topY + 14);
  c.quadraticCurveTo(cx, topY - 16, cx + 26, topY + 14);
  c.quadraticCurveTo(cx, topY + 24, cx - 26, topY + 14); c.fill();
  c.strokeStyle = '#8a5f38'; c.lineWidth = 7;
  line(c, cx, topY - 2, cx, h * .014);
  circ(c, cx, h * .016, 11); c.fillStyle = '#f4b942'; c.fill();
  circ(c, cx - 3.5, h * .016 - 3.5, 3.5); c.fillStyle = 'rgba(255,250,230,0.9)'; c.fill();
  // string lights under the rim, with glow and sockets
  c.strokeStyle = 'rgba(90,58,32,0.55)'; c.lineWidth = 3.5;
  c.beginPath(); c.moveTo(w * .08, rimY + h * .115);
  c.quadraticCurveTo(cx, rimY + h * .235, w * .92, rimY + h * .115); c.stroke();
  for (let i = 0; i < 9; i++) {
    const t = i / 8, lx = w * (.08 + t * .84);
    const ly = rimY + h * (.115 + Math.sin(t * Math.PI) * .085) + 13;
    circ(c, lx, ly, 17); c.fillStyle = 'rgba(255,209,102,0.20)'; c.fill();
    rr(c, lx - 4, ly - 14, 8, 8, 3); c.fillStyle = '#565d6a'; c.fill();
    circ(c, lx, ly, 9); c.fillStyle = i % 2 ? '#ffd166' : '#ffe9b8'; c.fill();
    circ(c, lx - 3, ly - 3, 3); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
  }
  // crank handle
  c.strokeStyle = '#565d6a'; c.lineWidth = 8;
  line(c, cx, h * .66, cx + w * .07, h * .66); line(c, cx + w * .07, h * .66, cx + w * .07, h * .715);
  circ(c, cx + w * .07, h * .725, 9); c.fillStyle = '#2c3038'; c.fill();
  circ(c, cx + w * .07 - 3, h * .725 - 3, 3); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fill();
  // planted terracotta base: soil, leafy sprigs, asymmetric flowers
  const baseY = h * .90;
  c.beginPath(); c.moveTo(cx - w * .13, baseY); c.lineTo(cx + w * .13, baseY);
  c.quadraticCurveTo(cx + w * .11, h * .96, cx + w * .095, h * .99);
  c.lineTo(cx - w * .095, h * .99);
  c.quadraticCurveTo(cx - w * .11, h * .96, cx - w * .13, baseY); c.closePath();
  c.fillStyle = grad(c, 0, baseY, w, h * .09, '#c96a45', '#a6533c'); c.fill();
  ell(c, cx - w * .07, h * .945, w * .045, h * .03); c.fillStyle = 'rgba(255,240,215,0.18)'; c.fill();
  c.fillStyle = shade('#c96a45', 1.18); rr(c, cx - w * .145, h * .875, w * .29, h * .04, 10); c.fill();
  ell(c, cx, h * .878, w * .125, 7); c.fillStyle = '#3a2a1e'; c.fill();
  const gcols = ['#2a6540', '#3a7f50', '#529c62'];
  leafCluster(c, cx - w * .07, h * .882, h * .055, -.7, gcols, R, 7);
  leafCluster(c, cx + w * .06, h * .882, h * .065, .55, gcols, R, 7);
  leafCluster(c, cx, h * .885, h * .05, .05, gcols, R, 6);
  for (let i = 0; i < 6; i++)
    flowerDot(c, cx - w * .105 + i * w * .042 + (R() - .5) * 8, h * .862 + (R() - .5) * 9,
      9 + R() * 3.5, ['#ff9db0', '#ffd166', '#f7c3d4'][i % 3], '#fff3d6');
}

/* --- 29 flowerbed --- */
function flowerbedSprite(c, w, h, variant) {
  // Stone-edged bed (same footprint): irregular border stones with moss,
  // mulched soil with visible gaps, asymmetric planting mounds and
  // rosettes, colour-drift flower clusters with buds on curved stems.
  const R = rng(290 + variant * 13);
  c.fillStyle = 'rgba(0,0,0,0.16)'; rr(c, w * .02, h * .36, w * .96, h * .60, 28); c.fill();
  c.fillStyle = '#6e665a'; rr(c, w * .02, h * .30, w * .96, h * .66, 28); c.fill(); // mortar
  // soil with mulch chips, moist patches, pebbles
  c.fillStyle = grad(c, 0, h * .36, w, h * .56, '#5a4030', '#3f2c20');
  rr(c, w * .055, h * .375, w * .89, h * .545, 22); c.fill();
  c.save(); rr(c, w * .055, h * .375, w * .89, h * .545, 22); c.clip();
  for (let i = 0; i < 7; i++) {
    ell(c, w * (.12 + R() * .76), h * (.45 + R() * .42), w * (.06 + R() * .07), h * .07, R());
    c.fillStyle = 'rgba(24,16,10,0.30)'; c.fill();
  }
  for (let i = 0; i < 130; i++) { // mulch chips (manual quads, no transforms)
    const mx = w * (.065 + R() * .87), my = h * (.39 + R() * .51);
    const ma = R() * Math.PI, ml = 4 + R() * 5, mw2 = 1.8;
    const ux = Math.cos(ma) * ml, uy = Math.sin(ma) * ml, vx = -Math.sin(ma) * mw2, vy = Math.cos(ma) * mw2;
    c.fillStyle = ['#6e4f33', '#7d5c3d', '#4c3624', '#8a6a45'][(R() * 4) | 0];
    c.beginPath();
    c.moveTo(mx - ux - vx, my - uy - vy); c.lineTo(mx + ux - vx, my + uy - vy);
    c.lineTo(mx + ux + vx, my + uy + vy); c.lineTo(mx - ux + vx, my - uy + vy);
    c.closePath(); c.fill();
  }
  for (let i = 0; i < 26; i++) {
    ell(c, w * (.07 + R() * .86), h * (.40 + R() * .49), 3 + R() * 4, 2.4 + R() * 3);
    c.fillStyle = R() > .5 ? 'rgba(200,185,160,0.5)' : 'rgba(0,0,0,0.25)'; c.fill();
  }
  c.restore();
  // asymmetric planting mounds (varied position/size, soil gaps between)
  const mounds = variant
    ? [[.15, .60, .105, .19], [.34, .55, .12, .22], [.55, .63, .10, .18], [.72, .54, .115, .21], [.88, .62, .09, .17]]
    : [[.14, .57, .11, .20], [.33, .64, .10, .18], [.52, .54, .125, .22], [.71, .63, .105, .19], [.87, .56, .095, .19]];
  mounds.forEach(([mx, my, mrx, mry], i) =>
    foliage(c, w * mx, h * my, w * mrx, h * mry, 300 + variant * 17 + i * 7, 19));
  // rosette sprigs + grass tufts in the gaps
  const gcols = ['#2a6540', '#3a7f50', '#529c62', '#65ad6d'];
  for (let i = 0; i < 8; i++) {
    const gx = w * (.10 + R() * .80), gy = h * (.66 + R() * .20);
    leafCluster(c, gx, gy, h * (.10 + R() * .07), (R() - .5) * 1.1, gcols, R, 8);
  }
  c.strokeStyle = '#4f9a5f'; c.lineCap = 'round';
  for (let i = 0; i < 22; i++) {
    const gx = w * (.08 + R() * .84), gy = h * (.58 + R() * .30);
    c.lineWidth = 3;
    for (let k = -1; k <= 1; k++) {
      c.beginPath(); c.moveTo(gx, gy);
      c.quadraticCurveTo(gx + k * 5, gy - 13, gx + k * 10, gy - 20 - R() * 9); c.stroke();
    }
  }
  // flower drifts: clustered by colour, varied height/size, buds mixed in
  const petals = variant ? ['#c39bff', '#ff9db0', '#fff3d6'] : ['#ff7d9c', '#ffd166', '#ff9d5c'];
  const drifts = [[.20, .54], [.47, .49], [.68, .58], [.86, .51], [.33, .73], [.61, .75]];
  drifts.forEach(([dx, dy], di) => {
    const count = 5 + ((R() * 3) | 0);
    for (let i = 0; i < count; i++) {
      const fx = w * (dx + (R() - .5) * .17), fy = h * (dy + (R() - .5) * .20);
      const fr = 8 + R() * 6;
      c.strokeStyle = '#2e6b45'; c.lineWidth = 3.2; c.lineCap = 'round';
      c.beginPath(); c.moveTo(fx + (R() - .5) * 8, fy + h * .10);
      c.quadraticCurveTo(fx - 4, fy + h * .05, fx, fy + fr * .5); c.stroke();
      leafShape(c, fx, fy + h * .055, 17, 6, (R() > .5 ? 1 : -1) * (1.0 + R() * .5), '#3a7f50', .2, false);
      if (R() < .22) { // bud
        ell(c, fx, fy, fr * .48, fr * .66, (R() - .5) * .5);
        c.fillStyle = petals[(di + i) % 3]; c.fill();
        ell(c, fx - fr * .16, fy - fr * .25, fr * .18, fr * .3, -.3);
        c.fillStyle = 'rgba(255,255,255,0.55)'; c.fill();
        leafShape(c, fx, fy + fr * .55, fr * .9, fr * .3, Math.PI + (R() - .5) * .6, '#2e6b45', .1, false);
      } else {
        flowerDot(c, fx, fy, fr, petals[(di + (i > 2 ? 1 : 0)) % 3], '#fff3d6');
      }
    }
  });
  // a few leaves trailing over the front stones
  for (const tx of [.16, .44, .78]) {
    leafCluster(c, w * tx, h * .86, h * .085, Math.PI + (R() - .5) * .7, gcols, R, 8);
  }
  // border stones: irregular, mossy, larger along the top edge
  const stone = (sx, sy, sw, sh) => {
    c.save(); c.translate(sx, sy); c.rotate((R() - .5) * .3);
    ell(c, 2, 3.5, sw * .52, sh * .52); c.fillStyle = 'rgba(30,28,20,0.35)'; c.fill();
    c.beginPath();
    for (let k = 0; k <= 8; k++) {
      const ka = k / 8 * Math.PI * 2, jitter = .88 + R() * .2;
      const px = Math.cos(ka) * sw * .52 * jitter, py = Math.sin(ka) * sh * .52 * jitter;
      if (k === 0) c.moveTo(px, py);
      else c.quadraticCurveTo(Math.cos(ka - .39) * sw * .56, Math.sin(ka - .39) * sh * .56, px, py);
    }
    c.closePath(); c.fillStyle = shade('#a79c8b', .88 + R() * .24); c.fill();
    ell(c, -sw * .15, -sh * .2, sw * .3, sh * .24, -.3);
    c.fillStyle = 'rgba(255,250,235,0.36)'; c.fill();
    if (R() > .5) {
      ell(c, sw * .2, sh * .16, sw * .22, sh * .17, .4);
      c.fillStyle = 'rgba(96,140,80,0.5)'; c.fill();
    }
    c.restore();
  };
  for (let i = 0; i < 11; i++) stone(w * (.065 + i * .087), h * .345, w * .080, h * .092);
  for (let i = 0; i < 11; i++) stone(w * (.065 + i * .087), h * .925, w * .078, h * .09);
  for (let i = 0; i < 4; i++) {
    stone(w * .045, h * (.47 + i * .13), w * .055, h * .11);
    stone(w * .955, h * (.47 + i * .13), w * .055, h * .11);
  }
}
function taskboardSprite(c, w, h) {
  // slate frame with brass pinstripe, clean aligned kanban columns
  c.fillStyle = 'rgba(45,32,20,0.18)'; rr(c, 14, 18, w - 16, h - 26, 18); c.fill();
  c.fillStyle = grad(c, 0, 0, w, h, '#66788a', '#46545f'); rr(c, 4, 4, w - 8, h - 18, 18); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.30)'; c.lineWidth = 2.5; rr(c, 7, 7, w - 14, h - 24, 15); c.stroke();
  c.strokeStyle = '#c9a24d'; c.lineWidth = 2.5; rr(c, 13, 13, w - 26, h - 36, 13); c.stroke();
  c.fillStyle = grad(c, 0, 16, w, h, '#f7faf8', '#e4ece8'); rr(c, 17, 17, w - 34, h - 44, 12); c.fill();
  // header bar: title left, progress pill right with segment ticks
  c.fillStyle = grad(c, 0, 17, w, h * 0.13, '#37474a', '#26333a'); rr(c, 17, 17, w - 34, h * 0.13, 12); c.fill();
  c.fillRect(17, 17 + h * 0.09, w - 34, h * 0.04);
  circ(c, w * 0.072, 17 + h * 0.065, 11); c.fillStyle = '#ffd166'; c.fill();
  circ(c, w * 0.072 - 3, 17 + h * 0.065 - 3.5, 3.4); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
  c.fillStyle = 'rgba(255,255,255,0.94)'; rr(c, w * 0.112, 17 + h * 0.040, w * 0.28, 13, 6); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.55)'; rr(c, w * 0.112, 17 + h * 0.040 + 21, w * 0.18, 9, 5); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.20)'; rr(c, w * 0.665, 17 + h * 0.038, w * 0.275, 21, 10.5); c.fill();
  c.fillStyle = grad(c, 0, 17 + h * 0.038, w * 0.18, 21, '#8fe8d2', '#4fc4a8');
  rr(c, w * 0.665, 17 + h * 0.038, w * 0.18, 21, 10.5); c.fill();
  c.strokeStyle = 'rgba(23,53,47,0.35)'; c.lineWidth = 2.5;
  for (let i = 1; i < 4; i++) line(c, w * (0.665 + i * 0.045), 17 + h * 0.038 + 4, w * (0.665 + i * 0.045), 17 + h * 0.038 + 17);
  // three aligned columns; middle column ends in a dashed add slot
  const cols = [
    { col: '#e07856', cards: 3 }, { col: '#e8a13c', cards: 2 }, { col: '#2f8f83', cards: 3 },
  ];
  const R = rng(301);
  cols.forEach(({ col, cards }, ci) => {
    const x = w * (0.052 + ci * 0.315), cw = w * 0.288;
    c.fillStyle = 'rgba(90,110,120,0.11)'; rr(c, x, h * 0.20, cw, h * 0.675, 14); c.fill();
    c.strokeStyle = 'rgba(90,110,120,0.14)'; c.lineWidth = 2; rr(c, x, h * 0.20, cw, h * 0.675, 14); c.stroke();
    circ(c, x + 20, h * 0.245, 10); c.fillStyle = col; c.fill();
    circ(c, x + 17, h * 0.245 - 3, 3); c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
    c.fillStyle = 'rgba(60,75,90,0.85)'; rr(c, x + 39, h * 0.245 - 7, cw * 0.50, 13, 6); c.fill();
    c.fillStyle = col; rr(c, x + cw - 42, h * 0.245 - 13, 31, 26, 9); c.fill();
    c.fillStyle = '#fff';
    circ(c, x + cw - 31, h * 0.245, 3.6); c.fill();
    circ(c, x + cw - 21, h * 0.245, 3.6); c.fill();
    for (let k = 0; k < 3; k++) {
      const y = h * (0.315 + k * 0.188), ch = h * 0.158;
      if (k >= cards) { // dashed add-card slot, same grid cell
        c.strokeStyle = 'rgba(90,110,120,0.45)'; c.lineWidth = 3; c.setLineDash([8, 7]);
        rr(c, x + 10, y, cw - 22, ch, 11); c.stroke(); c.setLineDash([]);
        c.strokeStyle = 'rgba(90,110,120,0.55)'; c.lineWidth = 5; c.lineCap = 'round';
        line(c, x + cw / 2 - 11, y + ch / 2, x + cw / 2 + 11, y + ch / 2);
        line(c, x + cw / 2, y + ch / 2 - 11, x + cw / 2, y + ch / 2 + 11);
        continue;
      }
      c.fillStyle = 'rgba(45,55,65,0.13)'; rr(c, x + 13, y + 5, cw - 22, ch, 11); c.fill();
      c.fillStyle = grad(c, 0, y, cw, ch, '#ffffff', '#f2f4f1'); rr(c, x + 10, y, cw - 22, ch, 11); c.fill();
      c.fillStyle = col; rr(c, x + 10, y, 9, ch, 5); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.45)'; c.fillRect(x + 12, y + 5, 2.5, ch - 10);
      c.fillStyle = 'rgba(70,85,105,0.80)';
      rr(c, x + 31, y + 12, (cw - 78) * (0.68 + R() * 0.28), 10, 5); c.fill();
      c.fillStyle = 'rgba(70,85,105,0.45)';
      rr(c, x + 31, y + 30, (cw - 86) * (0.52 + R() * 0.32), 8, 4); c.fill();
      // tag pill, avatar, done check in a filled disc
      c.fillStyle = ['#ffd9e2', '#d7f0e2', '#ffe9b8'][(ci + k) % 3];
      rr(c, x + 31, y + ch - 25, 46, 16, 8); c.fill();
      c.fillStyle = 'rgba(90,80,70,0.55)'; rr(c, x + 39, y + ch - 20, 30, 6, 3); c.fill();
      const avx = x + cw - 37, avy = y + ch - 18;
      circ(c, avx, avy, 12.5); c.fillStyle = '#fff'; c.fill();
      circ(c, avx, avy, 11); c.fillStyle = ['#e8b088', '#c98a5e', '#f2c49b'][(ci + k) % 3]; c.fill();
      c.fillStyle = '#3a2a20';
      c.beginPath(); c.arc(avx, avy - 2, 7.5, Math.PI * 1.02, Math.PI * 1.98); c.fill();
      if (ci === 2) {
        circ(c, x + cw - 40, y + 19, 12); c.fillStyle = '#2f8f83'; c.fill();
        c.strokeStyle = '#fff'; c.lineWidth = 4; c.lineCap = 'round'; c.lineJoin = 'round';
        c.beginPath(); c.moveTo(x + cw - 46, y + 19); c.lineTo(x + cw - 41.5, y + 24);
        c.lineTo(x + cw - 34, y + 14); c.stroke();
      }
    }
  });
  glassSheen(c, 17, 17, w - 34, h - 44, 0.05);
  // marker tray with capped markers
  c.fillStyle = 'rgba(45,32,20,0.16)'; rr(c, w * 0.35, h - 15, w * 0.32, 8, 4); c.fill();
  c.fillStyle = grad(c, 0, h - 27, w * 0.32, 12, '#93a1ae', '#6b7885'); rr(c, w * 0.34, h - 27, w * 0.32, 12, 6); c.fill();
  const marker = (mx, col) => {
    c.fillStyle = col; rr(c, mx, h - 37, 44, 11, 6); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.75)'; c.fillRect(mx + 30, h - 37, 4, 11);
    c.fillStyle = shade(col, 0.72); rr(c, mx + 34, h - 37, 10, 11, 5); c.fill();
  };
  marker(w * 0.40, '#e0483e'); marker(w * 0.52, '#2f8f83');
}

/* --- 31 calendar --- */
function calendarSprite(c, w, h) {
  // clean wall calendar: no badge clutter, one ringed today, few dots
  c.fillStyle = 'rgba(45,32,20,0.16)'; rr(c, 16, 22, w - 18, h - 28, 16); c.fill();
  c.save(); c.translate(w / 2, h / 2); c.rotate(0.03);
  c.fillStyle = '#e3d8be'; rr(c, -w * 0.42, -h * 0.44, w * 0.84, h * 0.88, 14); c.fill(); c.restore();
  c.save(); c.translate(w / 2, h / 2); c.rotate(-0.015);
  c.fillStyle = '#efe6cf'; rr(c, -w * 0.42, -h * 0.44, w * 0.84, h * 0.88, 14); c.fill(); c.restore();
  c.fillStyle = grad(c, 0, h * 0.05, w, h * 0.9, '#fffef8', '#f6f0dd');
  rr(c, w * 0.07, h * 0.055, w * 0.86, h * 0.90, 16); c.fill();
  c.strokeStyle = 'rgba(150,130,95,0.30)'; c.lineWidth = 2.5; rr(c, w * 0.07, h * 0.055, w * 0.86, h * 0.90, 16); c.stroke();
  // teal header with a soft diagonal sheen and month bars
  const hg = c.createLinearGradient(0, 0, w, h * 0.25);
  hg.addColorStop(0, '#35998c'); hg.addColorStop(1, '#237a6e');
  c.fillStyle = hg; rr(c, w * 0.07, h * 0.055, w * 0.86, h * 0.20, 16); c.fill();
  c.fillRect(w * 0.07, h * 0.20, w * 0.86, h * 0.055);
  c.save(); rr(c, w * 0.07, h * 0.055, w * 0.86, h * 0.20, 16); c.clip();
  c.fillStyle = 'rgba(255,255,255,0.14)';
  c.beginPath(); c.moveTo(w * 0.52, h * 0.05); c.lineTo(w * 0.78, h * 0.05);
  c.lineTo(w * 0.58, h * 0.26); c.lineTo(w * 0.36, h * 0.26); c.closePath(); c.fill();
  c.restore();
  c.fillStyle = 'rgba(255,255,255,0.96)'; rr(c, w * 0.16, h * 0.105, w * 0.40, 17, 8); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.62)'; rr(c, w * 0.16, h * 0.105 + 28, w * 0.25, 11, 6); c.fill();
  // small leaf sprig in the header corner in place of a star
  c.save(); c.translate(w * 0.815, h * 0.155);
  for (let i = -1; i <= 1; i++) {
    c.save(); c.rotate(i * 0.55); c.fillStyle = i ? 'rgba(150,225,200,0.85)' : '#8fd8c2';
    c.beginPath(); c.moveTo(0, 12);
    c.quadraticCurveTo(10, -4, 0, -24);
    c.quadraticCurveTo(-10, -4, 0, 12); c.fill(); c.restore();
  }
  c.restore();
  // binder rings with punched holes
  for (let i = 0; i < 6; i++) {
    const x = w * (0.16 + i * 0.136);
    circ(c, x, h * 0.082, 7); c.fillStyle = 'rgba(20,60,54,0.55)'; c.fill();
    c.strokeStyle = '#8d97a3'; c.lineWidth = 6.5; c.lineCap = 'round';
    c.beginPath(); c.arc(x, h * 0.058, 13, Math.PI * 0.95, Math.PI * 2.05); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 2.2;
    c.beginPath(); c.arc(x, h * 0.058, 13, Math.PI * 1.25, Math.PI * 1.65); c.stroke();
    circ(c, x, h * 0.082, 4); c.fillStyle = '#c7ccd4'; c.fill();
  }
  // weekday header: short bars, weekend in coral
  for (let i = 0; i < 7; i++) {
    const x = w * (0.155 + i * 0.115);
    c.fillStyle = i >= 5 ? '#e07856' : 'rgba(90,110,120,0.60)';
    rr(c, x - 11, h * 0.305, 22, 8, 4); c.fill();
  }
  c.strokeStyle = 'rgba(150,140,115,0.35)'; c.lineWidth = 2;
  line(c, w * 0.11, h * 0.345, w * 0.89, h * 0.345);
  // day grid on aligned cells; today is a single teal ring
  const events = { '0,4': '#f4b942', '1,1': '#2f8f83', '1,5': '#b8577a', '3,2': '#f4b942', '3,6': '#2f8f83', '4,3': '#b8577a' };
  for (let j = 0; j < 5; j++) for (let i = 0; i < 7; i++) {
    const x = w * (0.155 + i * 0.115), y = h * (0.405 + j * 0.098);
    const faded = (j === 0 && i < 2) || (j === 4 && i > 4);
    if (i >= 5 && !faded) { // weekend column tint
      c.fillStyle = 'rgba(224,120,86,0.08)'; rr(c, x - 15, y - 17, 30, 36, 8); c.fill();
    }
    if (j === 1 && i >= 3 && i <= 4) { // soft highlighted span
      c.fillStyle = 'rgba(244,185,66,0.30)';
      rr(c, x - 16, y - 16, 32, 34, i === 3 ? 9 : 9); c.fill();
    }
    const today = (j === 2 && i === 3);
    if (today) {
      circ(c, x, y - 1, 19); c.fillStyle = '#237a6e'; c.fill();
      circ(c, x, y - 1, 19); c.strokeStyle = 'rgba(255,255,255,0.85)'; c.lineWidth = 3; c.stroke();
      circ(c, x - 6, y - 8, 3.4); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fill();
    }
    c.fillStyle = today ? '#ffffff' : faded ? 'rgba(140,150,160,0.38)' : 'rgba(70,85,105,0.82)';
    if (today) { // two digit bars inside the disc
      rr(c, x - 9, y - 6, 7, 10, 3.5); c.fill();
      rr(c, x + 2, y - 6, 7, 10, 3.5); c.fill();
    } else {
      const dw = 12 + ((i + j * 7) % 3) * 3.5;
      rr(c, x - dw / 2, y - 6, dw, 10, 5); c.fill();
    }
    const ev = events[j + ',' + i];
    if (ev && !today) { circ(c, x, y + 13, 4.6); c.fillStyle = ev; c.fill(); }
  }
  // taped sticky note, bottom right, kept small and aligned
  c.save(); c.translate(w * 0.795, h * 0.865); c.rotate(0.045);
  c.fillStyle = 'rgba(60,42,22,0.16)'; rr(c, -40, -32, 84, 70, 7); c.fill();
  c.fillStyle = grad(c, 0, -36, 84, 70, '#ffe08a', '#ffd166'); rr(c, -42, -36, 84, 70, 7); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.09)';
  c.beginPath(); c.moveTo(30, 34); c.lineTo(42, 22); c.lineTo(42, 34); c.closePath(); c.fill();
  c.fillStyle = 'rgba(90,70,40,0.60)';
  for (let i = 0; i < 3; i++) { rr(c, -30, -18 + i * 16, 58 - i * 12, 7, 3.5); c.fill(); }
  c.fillStyle = 'rgba(255,248,226,0.75)'; rr(c, -20, -44, 40, 14, 4); c.fill();
  c.strokeStyle = 'rgba(190,170,130,0.5)'; c.lineWidth = 2; rr(c, -20, -44, 40, 14, 4); c.stroke();
  c.restore();
  // pencil on a string, bottom left: lacquer, ferrule, eraser, point
  c.strokeStyle = 'rgba(120,90,60,0.55)'; c.lineWidth = 3;
  c.beginPath(); c.moveTo(w * 0.12, h * 0.79);
  c.quadraticCurveTo(w * 0.095, h * 0.90, w * 0.165, h * 0.945); c.stroke();
  c.save(); c.translate(w * 0.185, h * 0.935); c.rotate(0.68);
  c.fillStyle = 'rgba(60,42,22,0.16)'; rr(c, -6, -32, 16, 66, 6); c.fill();
  c.fillStyle = grad(c, -8, -34, 16, 54, '#ffc94d', '#e8a13c'); rr(c, -8, -34, 16, 52, 5); c.fill();
  c.fillStyle = 'rgba(255,244,214,0.65)'; c.fillRect(-5, -32, 3.5, 48);
  c.fillStyle = '#c7ccd4'; rr(c, -8, -42, 16, 10, 3); c.fill();
  c.fillStyle = '#ff9db0'; rr(c, -8, -50, 16, 10, 4); c.fill();
  c.fillStyle = '#f0dcba';
  c.beginPath(); c.moveTo(-8, 18); c.lineTo(8, 18); c.lineTo(0, 37); c.closePath(); c.fill();
  c.fillStyle = '#2c3038';
  c.beginPath(); c.moveTo(-3, 29.5); c.lineTo(3, 29.5); c.lineTo(0, 37); c.closePath(); c.fill();
  c.restore();
}

/* --- 32 large plant --- */
function plantLargeSprite(c, w, h, pot) {
  // Large statement plant: woody stemlets, broad layered canopy with
  // fanning sprigs and drooping lower leaves; terracotta by default,
  // polished brass when a pot colour is given (lobby). Saucer + soil.
  const potCol = pot || '#a85f43', cx = w / 2, potY = h * .78, R = rng(321);
  const brass = !!pot;
  c.fillStyle = 'rgba(30,24,16,0.16)'; ell(c, cx, h * .988, w * .37, h * .016); c.fill();
  c.fillStyle = 'rgba(30,24,16,0.12)'; ell(c, cx, h * .982, w * .30, h * .013); c.fill();
  foliage(c, cx, h * .36, w * .45, h * .35, 321, 36);
  // woody stemlets rising from the soil into the canopy
  c.lineCap = 'round';
  for (let i = -2; i <= 2; i++) {
    c.strokeStyle = '#6e5638'; c.lineWidth = 8 - Math.abs(i) * 1.6;
    c.beginPath(); c.moveTo(cx + i * w * .05, potY - 8);
    c.quadraticCurveTo(cx + i * w * .11, h * .58, cx + i * w * .14, h * (.40 + Math.abs(i) * .04));
    c.stroke();
    c.strokeStyle = 'rgba(160,125,85,0.6)'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(cx + i * w * .05 - 2, potY - 10);
    c.quadraticCurveTo(cx + i * w * .11 - 2, h * .58, cx + i * w * .14 - 2, h * (.42 + Math.abs(i) * .04));
    c.stroke();
  }
  const cols = ['#26573a', '#32734a', '#438c57', '#65ad6d'];
  for (let i = -4; i <= 4; i++) {
    const t = i / 4;
    leafCluster(c, cx + t * w * .15, potY - 10, h * (.36 + .17 * (1 - Math.abs(t))) * (0.92 + R() * .16),
      t * .66 + (R() - .5) * .12, cols, R, h * .030);
  }
  // saucer
  ell(c, cx, h * .972, w * .355, h * .024); c.fillStyle = shade(potCol, .78); c.fill();
  ell(c, cx, h * .966, w * .33, h * .019); c.fillStyle = shade(potCol, 1.02); c.fill();
  // pot body
  const body = () => {
    c.beginPath();
    c.moveTo(cx - w * .30, potY);
    c.quadraticCurveTo(cx - w * .285, h * .90, cx - w * .225, h * .968);
    c.lineTo(cx + w * .225, h * .968);
    c.quadraticCurveTo(cx + w * .285, h * .90, cx + w * .30, potY);
    c.closePath();
  };
  body(); c.fillStyle = grad(c, 0, potY, w, h * .20, shade(potCol, 1.12), shade(potCol, .80)); c.fill();
  c.save(); body(); c.clip();
  ell(c, cx - w * .17, h * .87, w * .11, h * .095); c.fillStyle = brass ? 'rgba(255,240,200,0.38)' : 'rgba(255,245,225,0.16)'; c.fill();
  ell(c, cx + w * .23, h * .88, w * .12, h * .105); c.fillStyle = 'rgba(20,12,6,0.20)'; c.fill();
  if (brass) {
    c.strokeStyle = 'rgba(255,236,190,0.75)'; c.lineWidth = 3.5;
    line(c, cx - w * .27, potY + h * .07, cx + w * .27, potY + h * .07);
    c.strokeStyle = 'rgba(90,60,20,0.55)'; c.lineWidth = 2.5;
    line(c, cx - w * .26, potY + h * .10, cx + w * .26, potY + h * .10);
    c.fillStyle = 'rgba(90,60,20,0.6)';
    for (let i = -3; i <= 3; i++) { circ(c, cx + i * w * .075, potY + h * .085, 2.6); c.fill(); }
  } else {
    c.strokeStyle = 'rgba(90,45,25,0.28)'; c.lineWidth = 3;
    for (const fy of [.065, .115]) line(c, cx - w * .275, potY + h * fy, cx + w * .275, potY + h * fy);
    for (let i = 0; i < 34; i++) {
      c.fillStyle = R() > .5 ? 'rgba(255,225,195,0.16)' : 'rgba(70,35,18,0.16)';
      c.fillRect(cx + (R() - .5) * w * .52, potY + R() * h * .17, 3.5, 3.5);
    }
  }
  c.restore();
  // rim + soil
  c.fillStyle = grad(c, 0, potY - 16, w, 28, shade(potCol, 1.24), shade(potCol, .94));
  rr(c, cx - w * .33, potY - 16, w * .66, 28, 10); c.fill();
  ell(c, cx, potY - 14, w * .29, 10); c.fillStyle = '#3a2a1e'; c.fill();
  for (let i = 0; i < 28; i++) {
    const sx = cx + (R() - .5) * w * .54, sy = potY - 14 + (R() - .5) * 13;
    c.fillStyle = ['#57402c', '#6e5638', '#8a7a63', '#2c1f14'][(R() * 4) | 0];
    ell(c, sx, sy, 2.4 + R() * 3.8, 1.8 + R() * 2.4); c.fill();
  }
  c.strokeStyle = brass ? 'rgba(255,240,200,0.8)' : 'rgba(255,240,215,0.45)'; c.lineWidth = 3.5;
  c.beginPath(); c.ellipse(cx, potY - 15, w * .325, 10.5, 0, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
  // drooping lower leaves over the rim
  leafShape(c, cx - w * .20, potY - 5, h * .10, h * .030, -2.30, cols[1], .25, true);
  leafShape(c, cx + w * .21, potY - 5, h * .09, h * .027, 2.40, cols[2], -.2, true);
  leafShape(c, cx - w * .04, potY - 3, h * .075, h * .023, -2.95, cols[0], .15, true);
  leafShape(c, cx + w * .08, potY - 3, h * .07, h * .021, 3.0, cols[1], -.15, true);
}
// Oval rug: radial pile shading, accent band with a 24-dot guard ring
// aligned to the petal ring, double-ruled centre medallion with a
// flower, and knotted tassels that now end inside the sprite (the old
// rim sat at 0.485w and the tassels were clipped by the region edge).
function rugRoundSprite(c, w, h, variant, baseCol, accentCol) {
  const cx = w / 2, cy = h / 2, rx = w * 0.458, ry = h * 0.448;
  const base = baseCol || (variant ? '#1e4d5c' : '#7e2a35');
  const accent = accentCol || (variant ? '#e8c987' : '#e8b57e');
  ell(c, cx, cy + 8, rx, ry); c.fillStyle = 'rgba(30,18,12,0.30)'; c.fill();
  ell(c, cx, cy + 4, rx, ry); c.fillStyle = shade(base, 0.62); c.fill();
  const g = c.createRadialGradient(cx, cy - ry * 0.25, 12, cx, cy, rx);
  g.addColorStop(0, shade(base, 1.1)); g.addColorStop(1, shade(base, 0.92));
  ell(c, cx, cy, rx, ry); c.fillStyle = g; c.fill();
  c.save(); ell(c, cx, cy, rx, ry); c.clip();
  floorAO(c, w, h, 2318, 170, 'rgba(255,255,255,0.04)', 'rgba(0,0,0,0.06)', 2.4);
  c.restore();
  ell(c, cx, cy, rx * 0.94, ry * 0.94);
  c.strokeStyle = accent; c.lineWidth = 7; c.stroke();
  ell(c, cx, cy, rx * 0.868, ry * 0.868);
  c.strokeStyle = 'rgba(255,240,210,0.55)'; c.lineWidth = 2.5; c.stroke();
  for (let i = 0; i < 24; i++) { // guard dots on the accent band
    const a = i / 24 * Math.PI * 2;
    circ(c, cx + Math.cos(a) * rx * 0.94, cy + Math.sin(a) * ry * 0.94, 3.4);
    c.fillStyle = i % 2 ? shade(base, 0.7) : 'rgba(255,240,210,0.85)'; c.fill();
  }
  for (let i = 0; i < 8; i++) { // petal ring
    const a = i / 8 * Math.PI * 2;
    c.save(); c.translate(cx + Math.cos(a) * rx * 0.70, cy + Math.sin(a) * ry * 0.70);
    c.rotate(a + Math.PI / 2);
    c.strokeStyle = accent; c.lineWidth = 4.5;
    ell(c, 0, 0, w * 0.035, h * 0.062); c.stroke();
    c.strokeStyle = 'rgba(255,240,210,0.45)'; c.lineWidth = 2;
    ell(c, 0, 0, w * 0.021, h * 0.038); c.stroke();
    circ(c, 0, 0, 5); c.fillStyle = accent; c.fill();
    c.restore();
  }
  const dia = (s, col, fill, lw) => {
    c.save(); c.translate(cx, cy); c.scale(1, h / w); c.rotate(Math.PI / 4);
    if (fill) { c.fillStyle = col; c.fillRect(-s, -s, s * 2, s * 2); }
    else { c.strokeStyle = col; c.lineWidth = lw; c.strokeRect(-s, -s, s * 2, s * 2); }
    c.restore();
  };
  dia(w * 0.17, accent, false, 6);
  dia(w * 0.128, 'rgba(255,240,210,0.65)', false, 3.5);
  dia(w * 0.072, accent, true, 0);
  circ(c, cx, cy, 14); c.fillStyle = '#fff3d6'; c.fill();
  c.fillStyle = variant ? '#7fc8bc' : '#e07856';
  for (let p = 0; p < 6; p++) {
    const a = p / 6 * Math.PI * 2;
    circ(c, cx + Math.cos(a) * 9, cy + Math.sin(a) * 9, 6.5); c.fill();
  }
  c.fillStyle = '#ffd166'; circ(c, cx, cy, 5.5); c.fill();
  // dark rim, then knotted tassels ending inside the sprite
  ell(c, cx, cy, rx, ry);
  c.strokeStyle = shade(base, 0.55); c.lineWidth = 5; c.stroke();
  c.strokeStyle = accent; c.lineWidth = 3.6; c.lineCap = 'round';
  for (let i = 0; i < 28; i++) {
    const a = i / 28 * Math.PI * 2;
    const x0 = cx + Math.cos(a) * rx, y0 = cy + Math.sin(a) * ry;
    line(c, x0, y0, cx + Math.cos(a) * (rx + 11), cy + Math.sin(a) * (ry + 10));
    c.fillStyle = shade(base, 0.7); circ(c, x0, y0, 2.5); c.fill();
  }
}

/* --- 34 stepping-stone path (transparent gaps show the floor) --- */
// Stepping stones: each stone keeps its irregular outline for fill,
// clip and rim (the old rim was a plain ellipse that disagreed with
// the stone edge), sits on a soft drop shadow, and carries fewer,
// larger mineral flecks. Moss dots gather at stone edges, grass
// tufts are curved, blooms are drawn inline.
function pathStoneSprite(c, w, h) {
  const R = rng(341);
  const stones = [
    [.22, .26, .165, .24], [.56, .20, .19, .27], [.87, .34, .14, .22],
    [.13, .62, .15, .24], [.45, .54, .20, .29], [.81, .70, .165, .24],
    [.28, .88, .16, .19], [.63, .92, .14, .16],
  ];
  const outline = (x, y, rw, rh, pts, scale) => {
    c.beginPath();
    for (let i = 0; i <= pts.length; i++) {
      const [a, jitter] = pts[i % pts.length];
      const px = x + Math.cos(a) * rw * jitter * scale;
      const py = y + Math.sin(a) * rh * jitter * scale;
      if (i === 0) c.moveTo(px, py);
      else {
        const pa = a - Math.PI / pts.length;
        c.quadraticCurveTo(x + Math.cos(pa) * rw * 1.04 * scale,
          y + Math.sin(pa) * rh * 1.04 * scale, px, py);
      }
    }
    c.closePath();
  };
  for (const [sx, sy, srw, srh] of stones) {
    const x = w * sx, y = h * sy, rw = w * srw, rh = h * srh;
    const pts = [];
    for (let i = 0; i < 9; i++) pts.push([i / 9 * Math.PI * 2, 0.88 + R() * 0.20]);
    ell(c, x, y + rh * 0.32, rw * 0.95, rh * 0.72);
    c.fillStyle = 'rgba(60,45,30,0.25)'; c.fill(); // drop shadow
    c.fillStyle = grad(c, x, y - rh, rw, rh * 2,
      shade('#a89478', 1.0 + R() * 0.09), shade('#a89478', 0.84 + R() * 0.08));
    outline(c, x, y, rw, rh, pts, 1); c.fill();
    c.save(); outline(c, x, y, rw, rh, pts, 1); c.clip();
    c.fillStyle = 'rgba(255,250,235,0.26)';
    ell(c, x - rw * .3, y - rh * .38, rw * .55, rh * .42, -0.3); c.fill();
    c.fillStyle = 'rgba(100,82,54,0.16)';
    ell(c, x + rw * .35, y + rh * .45, rw * .6, rh * .4, -0.3); c.fill();
    for (let i = 0; i < 34; i++) {
      c.fillStyle = R() > .5 ? 'rgba(255,250,235,0.15)' : 'rgba(110,90,60,0.15)';
      c.fillRect(x + (R() - .5) * rw * 1.7, y + (R() - .5) * rh * 1.7, 3.5, 3.5);
    }
    c.strokeStyle = 'rgba(110,90,60,0.32)'; c.lineWidth = 2.6; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x - rw * .5, y + rh * .2);
    c.quadraticCurveTo(x - rw * .1, y - rh * .1, x + rw * .45, y + rh * .28); c.stroke();
    c.restore();
    outline(c, x, y, rw, rh, pts, 1);
    c.strokeStyle = 'rgba(92,74,48,0.65)'; c.lineWidth = 4.5; c.stroke();
    outline(c, x, y, rw, rh, pts, 0.9);
    c.strokeStyle = 'rgba(255,250,235,0.20)'; c.lineWidth = 2.5; c.stroke();
    for (let i = 0; i < 5; i++) { // moss at the stone edge
      const a = R() * Math.PI * 2;
      c.fillStyle = 'rgba(74,140,84,0.5)';
      circ(c, x + Math.cos(a) * rw * 1.02, y + Math.sin(a) * rh * 1.02, 2.6 + R() * 2.4);
      c.fill();
    }
  }
  c.lineCap = 'round';
  for (let i = 0; i < 14; i++) { // curved grass tufts in the gaps
    const gx = R() * w, gy = R() * h;
    c.strokeStyle = '#357a52'; c.lineWidth = 3.4;
    for (let k = -1; k <= 1; k++) {
      c.beginPath(); c.moveTo(gx, gy);
      c.quadraticCurveTo(gx + k * 4, gy - 8, gx + k * 7.5, gy - 13 - R() * 8);
      c.stroke();
    }
  }
  for (let i = 0; i < 6; i++) { // tiny blooms
    const x = R() * w, y = R() * h;
    c.fillStyle = ['#fdfaf2', '#ffd166', '#f7c3d4'][i % 3];
    for (let p = 0; p < 5; p++) {
      const a = p / 5 * Math.PI * 2;
      circ(c, x + Math.cos(a) * 5.5, y + Math.sin(a) * 5.5, 4.2); c.fill();
    }
    c.fillStyle = '#f4b942'; circ(c, x, y, 3.2); c.fill();
  }
}


function wallClockSprite(c, w, h) {
  // Walnut rim, brass bezel, precise ticks. Centre stays clear: the
  // renderer draws live hands over (cx, cy) with radius 0.40 * width.
  const cx = w / 2, cy = h / 2;
  circ(c, cx + 6, cy + 11, w * 0.44); c.fillStyle = 'rgba(45,32,20,0.18)'; c.fill();
  circ(c, cx + 3, cy + 6, w * 0.455); c.fillStyle = 'rgba(45,32,20,0.14)'; c.fill();
  // walnut rim with a lit upper arc and grain flecks
  circ(c, cx, cy, w * 0.465); c.fillStyle = grad(c, 0, cy - w * 0.465, w, w * 0.93, '#8a5f38', '#5d3f24'); c.fill();
  const R = rng(271);
  c.strokeStyle = 'rgba(52,34,18,0.30)'; c.lineWidth = 2.2; c.lineCap = 'round';
  for (let i = 0; i < 14; i++) {
    const a = R() * Math.PI * 2, r = w * (0.428 + R() * 0.026);
    c.beginPath(); c.arc(cx, cy, r, a, a + 0.35 + R() * 0.4); c.stroke();
  }
  c.strokeStyle = 'rgba(255,232,190,0.55)'; c.lineWidth = 4;
  c.beginPath(); c.arc(cx, cy, w * 0.452, Math.PI * 1.12, Math.PI * 1.62); c.stroke();
  // brass bezel ring
  circ(c, cx, cy, w * 0.425); c.fillStyle = '#c9a24d'; c.fill();
  circ(c, cx, cy, w * 0.425); c.strokeStyle = 'rgba(140,100,40,0.8)'; c.lineWidth = 2.5; c.stroke();
  c.strokeStyle = 'rgba(255,244,214,0.85)'; c.lineWidth = 3;
  c.beginPath(); c.arc(cx, cy, w * 0.418, Math.PI * 1.15, Math.PI * 1.55); c.stroke();
  // cream face, radial warmth, faint inner minute track
  const face = c.createRadialGradient(cx, cy - w * 0.10, w * 0.08, cx, cy, w * 0.41);
  face.addColorStop(0, '#fffef8'); face.addColorStop(0.75, '#fdf6e6'); face.addColorStop(1, '#f0e4c8');
  circ(c, cx, cy, w * 0.408); c.fillStyle = face; c.fill();
  circ(c, cx, cy, w * 0.408); c.strokeStyle = 'rgba(120,95,60,0.28)'; c.lineWidth = 3; c.stroke();
  circ(c, cx, cy, w * 0.335); c.strokeStyle = 'rgba(120,140,150,0.16)'; c.lineWidth = 2; c.stroke();
  // 60 minute ticks
  c.lineCap = 'round';
  for (let i = 0; i < 60; i++) {
    if (i % 5 === 0) continue;
    const a = i / 60 * Math.PI * 2;
    const r1 = w * 0.372, r2 = w * 0.392;
    c.strokeStyle = 'rgba(90,110,120,0.55)'; c.lineWidth = 2.6;
    line(c, cx + Math.sin(a) * r1, cy - Math.cos(a) * r1, cx + Math.sin(a) * r2, cy - Math.cos(a) * r2);
  }
  // 12 hour batons; quarters longer, teal with a brass cap dot
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2, quarter = i % 3 === 0;
    const r1 = w * (quarter ? 0.322 : 0.342), r2 = w * 0.394;
    c.strokeStyle = quarter ? '#237a6e' : '#46545f';
    c.lineWidth = quarter ? 10 : 7;
    line(c, cx + Math.sin(a) * r1, cy - Math.cos(a) * r1, cx + Math.sin(a) * r2, cy - Math.cos(a) * r2);
    if (quarter) {
      circ(c, cx + Math.sin(a) * w * 0.298, cy - Math.cos(a) * w * 0.298, 4.6);
      c.fillStyle = '#c9a24d'; c.fill();
    }
  }
  // glass sheen clipped to the face, kept off the centre
  c.save(); circ(c, cx, cy, w * 0.408); c.clip();
  c.fillStyle = 'rgba(255,255,255,0.16)';
  c.beginPath();
  c.moveTo(cx - w * 0.34, cy - w * 0.42); c.lineTo(cx - w * 0.10, cy - w * 0.42);
  c.lineTo(cx - w * 0.38, cy + w * 0.10); c.lineTo(cx - w * 0.48, cy + w * 0.02);
  c.closePath(); c.fill();
  ell(c, cx - w * 0.19, cy - w * 0.24, w * 0.13, w * 0.065, -0.7);
  c.fillStyle = 'rgba(255,255,255,0.20)'; c.fill();
  c.restore();
  // pendulum below the case: brass rod and bob with a highlight
  c.strokeStyle = 'rgba(60,42,22,0.35)'; c.lineWidth = 8; c.lineCap = 'round';
  line(c, cx + 2, cy + w * 0.44 + 2, cx + w * 0.062 + 2, h * 0.918 + 2);
  c.strokeStyle = '#8a6528'; c.lineWidth = 6.5;
  line(c, cx, cy + w * 0.44, cx + w * 0.062, h * 0.918);
  circ(c, cx + w * 0.065, h * 0.928, 15);
  c.fillStyle = grad(c, 0, h * 0.928 - 15, 30, 30, '#ffd166', '#d99a2b'); c.fill();
  circ(c, cx + w * 0.065, h * 0.928, 15); c.strokeStyle = 'rgba(140,100,40,0.8)'; c.lineWidth = 2.5; c.stroke();
  circ(c, cx + w * 0.065 - 5, h * 0.928 - 5, 4); c.fillStyle = 'rgba(255,248,226,0.95)'; c.fill();
}

/* --- v2 floors for the new zones --- */
// Mown lawn: faint mowing stripes, soft wrapped tonal patches, and
// curved blades in tufts (varied length, lean and green) instead of
// straight strokes. Blades, clover and blooms all wrap at the edges.
// About 440 blades, down from 900 straight strokes plus blobs.
function grassFloor(c, w, h) {
  const R = rng(501);
  c.fillStyle = '#5da862'; c.fillRect(0, 0, w, h);
  c.fillStyle = 'rgba(255,255,240,0.045)';
  for (let i = 1; i < 4; i += 2) c.fillRect(i * w / 4, 0, w / 4, h); // mow stripes
  c.globalAlpha = 0.3;
  for (let i = 0; i < 8; i++) {
    const x = R() * w, y = R() * h, rx = 30 + R() * 40, ry = 18 + R() * 26, rot = R() * 3;
    c.fillStyle = shade('#5da862', 0.95 + R() * 0.1);
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
      ell(c, x + dx, y + dy, rx, ry, rot); c.fill();
    }
  }
  c.globalAlpha = 1; c.lineCap = 'round';
  const greens = ['rgba(46,107,69,0.55)', 'rgba(140,210,140,0.5)', 'rgba(87,181,126,0.55)'];
  for (let t = 0; t < 110; t++) {
    const x = R() * w, y = R() * h;
    const xs = [x]; if (x < 24) xs.push(x + w); if (x > w - 24) xs.push(x - w);
    const ys = [y]; if (y < 24) ys.push(y + h); if (y > h - 8) ys.push(y - h);
    const blades = [];
    for (let b = 0; b < 4; b++)
      blades.push([(R() - .5) * 9, 10 + R() * 11, (R() - .5) * 11, greens[(R() * 3) | 0]]);
    for (const ox of xs) for (const oy of ys) for (const [bx, len, lean, col] of blades) {
      c.strokeStyle = col; c.lineWidth = 2.6;
      c.beginPath(); c.moveTo(ox + bx, oy);
      c.quadraticCurveTo(ox + bx + lean * 0.3, oy - len * 0.65, ox + bx + lean, oy - len);
      c.stroke();
    }
  }
  floorAO(c, w, h, 502, 46, 'rgba(190,240,170,0.32)', 'rgba(35,90,50,0.32)', 2.6);
  for (let i = 0; i < 4; i++) { // tiny blooms, wrapped
    const x = R() * w, y = R() * h;
    const petal = ['#fdfaf2', '#ffd166', '#f7c3d4'][i % 3];
    const xs = [x]; if (x < 12) xs.push(x + w); if (x > w - 12) xs.push(x - w);
    const ys = [y]; if (y < 12) ys.push(y + h); if (y > h - 12) ys.push(y - h);
    for (const ox of xs) for (const oy of ys) {
      c.fillStyle = petal;
      for (let p = 0; p < 5; p++) {
        const a = p / 5 * Math.PI * 2;
        circ(c, ox + Math.cos(a) * 4, oy + Math.sin(a) * 4, 3); c.fill();
      }
      c.fillStyle = '#f4b942'; circ(c, ox, oy, 2.4); c.fill();
    }
  }
}
// Terrace decking: full-length boards with staggered butt joints.
// Rows are redrawn at -w/0/+w with the rng reset, so a board crossing
// the edge keeps its tone, grain and screw pairs on the next tile.
// Dark gaps, bevelled board edges, paired screws with slots.
function deckFloor(c, w, h) {
  c.fillStyle = '#5f452a'; c.fillRect(0, 0, w, h); // gap shadow
  const plankH = h / 4;
  for (let j = 0; j < 4; j++) {
    const y = j * plankH, jx = (j % 2 ? 0.68 : 0.32) * w;
    for (const dx of [-w, 0, w]) {
      const R = rng(511 + j * 13);
      for (let seg = 0; seg < 2; seg++) {
        const px = dx + jx + (seg - 1) * w, tone = 0.93 + R() * 0.14;
        c.fillStyle = grad(c, px, y, w, plankH,
          shade('#a87f52', tone * 1.05), shade('#a87f52', tone * 0.94));
        c.fillRect(px + 1.5, y + 2, w - 3, plankH - 4);
        c.strokeStyle = 'rgba(90,58,30,0.30)'; c.lineWidth = 2.6; c.lineCap = 'round';
        for (let gLine = 0; gLine < 2; gLine++) {
          const gy = y + plankH * (0.28 + R() * 0.44);
          c.beginPath(); c.moveTo(px + 10, gy);
          c.bezierCurveTo(px + w / 3, gy + (R() - .5) * 6,
            px + w * 2 / 3, gy + (R() - .5) * 6, px + w - 10, gy);
          c.stroke();
        }
        c.fillStyle = 'rgba(255,240,210,0.20)'; c.fillRect(px + 1.5, y + 2, w - 3, 2.5);
        c.fillStyle = 'rgba(50,32,16,0.22)'; c.fillRect(px + 1.5, y + plankH - 4.5, w - 3, 2.5);
        for (const sx of [px + 17, px + w - 17]) for (const sy of [-1, 1]) {
          const yy = y + plankH / 2 + sy * plankH * 0.22;
          c.fillStyle = 'rgba(70,50,32,0.78)'; circ(c, sx, yy, 2.7); c.fill();
          c.fillStyle = 'rgba(255,240,210,0.45)'; circ(c, sx - 0.8, yy - 0.8, 1); c.fill();
          c.strokeStyle = 'rgba(30,20,10,0.45)'; c.lineWidth = 1.2;
          line(c, sx - 1.8, yy, sx + 1.8, yy);
        }
      }
    }
    c.fillStyle = 'rgba(50,32,16,0.55)'; c.fillRect(0, y, w, 3);
  }
}
// True 90-degree herringbone: plank pairs on the lattice (G,G),(L,-L)
// with L = 3G, drawn in a 45-degree rotated frame. With G = w/(6*sqrt2)
// a tile step is exactly 6 lattice steps vertically and 2 horizontally,
// so the pattern repeats seamlessly on both axes. Tone is keyed to
// (a mod 6, b mod 2) so edge continuations keep their plank tone.
// Bevelled planks with a grain line along each length.
function herringboneFloor(c, w, h) {
  c.fillStyle = '#6b4a2c'; c.fillRect(0, 0, w, h); // joint shadow
  const G = w / (6 * Math.SQRT2), L = 3 * G, lim = w * 0.8;
  const plank = (x, y, pw, ph, tone, horiz) => {
    c.fillStyle = shade('#8f653c', tone);
    c.fillRect(x + 1.4, y + 1.4, pw - 2.8, ph - 2.8);
    c.fillStyle = 'rgba(255,238,205,0.15)';
    if (horiz) c.fillRect(x + 1.4, y + 1.4, pw - 2.8, 2.2);
    else c.fillRect(x + 1.4, y + 1.4, 2.2, ph - 2.8);
    c.fillStyle = 'rgba(70,44,22,0.20)';
    if (horiz) c.fillRect(x + 1.4, y + ph - 3.6, pw - 2.8, 2.2);
    else c.fillRect(x + pw - 3.6, y + 1.4, 2.2, ph - 2.8);
    c.strokeStyle = 'rgba(80,50,26,0.16)'; c.lineWidth = 2; c.lineCap = 'round';
    if (horiz) line(c, x + 7, y + ph / 2, x + pw - 7, y + ph / 2);
    else line(c, x + pw / 2, y + 7, x + pw / 2, y + ph - 7);
  };
  c.save();
  c.translate(w / 2, h / 2); c.rotate(Math.PI / 4);
  for (let a = -8; a <= 8; a++) for (let b = -3; b <= 3; b++) {
    const tx = a * G + b * L, ty = a * G - b * L;
    const key = 521 + (((a % 6) + 6) % 6) * 31 + (((b % 2) + 2) % 2) * 57;
    if (tx < lim && tx + L > -lim && ty < lim && ty + G > -lim)
      plank(tx, ty, L, G, 0.92 + rng(key)() * 0.16, true);
    const vx = tx + L, vy = ty + G - L;
    if (vx < lim && vx + G > -lim && vy < lim && vy + L > -lim)
      plank(vx, vy, G, L, 0.92 + rng(key + 7)() * 0.16, false);
  }
  c.restore();
}
// Arcade carpet: confetti shapes with a soft drop shadow, all wrapped
// at the edges (no more half-shapes cut by the tile boundary), over
// sparse wrapped flecks. Playful but calmer than before.
function gameFloor(c, w, h) {
  const R = rng(531);
  c.fillStyle = '#2c3550'; c.fillRect(0, 0, w, h);
  c.globalAlpha = 0.3;
  for (let i = 0; i < 5; i++) {
    const x = R() * w, y = R() * h, rx = 36 + R() * 42, ry = 24 + R() * 28, rot = R() * 3;
    c.fillStyle = shade('#2c3550', 0.94 + R() * 0.12);
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
      ell(c, x + dx, y + dy, rx, ry, rot); c.fill();
    }
  }
  c.globalAlpha = 1;
  floorAO(c, w, h, 532, 110, 'rgba(255,255,255,0.05)', 'rgba(0,0,0,0.13)', 2.6);
  const cols = ['#e07856', '#f4b942', '#2f8f83', '#b8577a', '#5b7fb8'];
  const shape = (x, y, kind, col, s, rot) => {
    c.fillStyle = col; c.strokeStyle = col; c.lineCap = 'round';
    if (kind === 0) { circ(c, x, y, s * 0.55); c.fill(); }
    else if (kind === 1) {
      c.beginPath();
      c.moveTo(x, y - s); c.lineTo(x + s, y + s * 0.8); c.lineTo(x - s, y + s * 0.8);
      c.closePath(); c.fill();
    } else if (kind === 2) {
      c.lineWidth = 5;
      line(c, x - s, y + Math.sin(rot) * s * 0.5, x + s, y - Math.sin(rot) * s * 0.5);
    } else if (kind === 3) {
      c.lineWidth = 4.5; ell(c, x, y, s, s * 0.68, rot); c.stroke();
    } else {
      c.save(); c.translate(x, y); c.rotate(Math.PI / 4);
      c.fillRect(-s * 0.55, -s * 0.55, s * 1.1, s * 1.1); c.restore();
    }
  };
  for (let i = 0; i < 13; i++) {
    const x = R() * w, y = R() * h, kind = (R() * 5) | 0;
    const col = cols[(R() * 5) | 0], s = 8 + R() * 5, rot = R() * 3;
    const xs = [x]; if (x < 28) xs.push(x + w); if (x > w - 28) xs.push(x - w);
    const ys = [y]; if (y < 28) ys.push(y + h); if (y > h - 28) ys.push(y - h);
    for (const ox of xs) for (const oy of ys) {
      shape(ox + 2, oy + 3, kind, 'rgba(0,0,0,0.20)', s, rot);
      c.globalAlpha = 0.92; shape(ox, oy, kind, col, s, rot); c.globalAlpha = 1;
    }
  }
}
// Slate carpet with continuous double chevron pinstripes: the stripe
// polyline runs past both edges on a w/2 period, so it joins up on
// repeat. Wrapped fibre flecks, no per-tile border rectangle.
function workFloor(c, w, h) {
  const R = rng(561);
  c.fillStyle = '#54657e'; c.fillRect(0, 0, w, h);
  c.globalAlpha = 0.3;
  for (let i = 0; i < 6; i++) {
    const x = R() * w, y = R() * h, rx = 34 + R() * 42, ry = 22 + R() * 28, rot = R() * 3;
    c.fillStyle = shade('#54657e', 0.96 + R() * 0.08);
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
      ell(c, x + dx, y + dy, rx, ry, rot); c.fill();
    }
  }
  c.globalAlpha = 1; c.lineCap = 'round'; c.lineJoin = 'round';
  for (let j = 0; j < 4; j++) {
    const y0 = j * h / 4 + 10;
    for (const [off, alpha, lw] of [[0, 0.20, 4.5], [11, 0.12, 3]]) {
      c.strokeStyle = `rgba(190,215,240,${alpha})`; c.lineWidth = lw;
      c.beginPath();
      for (let k = -1; k <= 5; k++) {
        const x = -w / 4 + k * w / 4, y = y0 + off + (k % 2 ? h / 8 : 0);
        if (k === -1) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
    }
  }
  floorAO(c, w, h, 562, 200, 'rgba(255,255,255,0.055)', 'rgba(0,0,0,0.085)', 2.4);
}
// Deep teal carpet with a double diamond lattice. Diamonds sit on the
// corners and centre (wrapped by construction), small diamonds mark
// the edge midpoints, dots pin each intersection. Wrapped flecks.
function meetingFloor(c, w, h) {
  const R = rng(571);
  c.fillStyle = '#27524d'; c.fillRect(0, 0, w, h);
  c.globalAlpha = 0.3;
  for (let i = 0; i < 6; i++) {
    const x = R() * w, y = R() * h, rx = 34 + R() * 42, ry = 22 + R() * 28, rot = R() * 3;
    c.fillStyle = shade('#27524d', 0.95 + R() * 0.1);
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
      ell(c, x + dx, y + dy, rx, ry, rot); c.fill();
    }
  }
  c.globalAlpha = 1;
  const dia = (cx, cy, s, alpha, lw) => {
    c.save(); c.translate(cx, cy); c.rotate(Math.PI / 4);
    c.strokeStyle = `rgba(150,220,205,${alpha})`; c.lineWidth = lw;
    c.strokeRect(-s, -s, s * 2, s * 2); c.restore();
  };
  for (const [cx, cy] of [[0, 0], [w, 0], [0, h], [w, h], [w / 2, h / 2]]) {
    dia(cx, cy, w * 0.21, 0.18, 4);
    dia(cx, cy, w * 0.145, 0.10, 3);
    c.fillStyle = 'rgba(190,240,225,0.35)'; circ(c, cx, cy, 3.5); c.fill();
  }
  for (const [cx, cy] of [[w / 2, 0], [w / 2, h], [0, h / 2], [w, h / 2]])
    dia(cx, cy, w * 0.062, 0.24, 3);
  floorAO(c, w, h, 572, 170, 'rgba(255,255,255,0.045)', 'rgba(0,0,0,0.09)', 2.4);
}
// Terracotta carpet (shared pile painter) with a faint cream diamond
// lattice echoing the meeting floor, so the lounge reads as its own
// room while staying calm under the rug.
function loungeFloor(c, w, h) {
  carpet(c, w, h, '#a85f4a', 541, 'rgba(0,0,0,0.08)');
  const dia = (cx, cy, s, alpha, lw) => {
    c.save(); c.translate(cx, cy); c.rotate(Math.PI / 4);
    c.strokeStyle = `rgba(255,238,214,${alpha})`; c.lineWidth = lw;
    c.strokeRect(-s, -s, s * 2, s * 2); c.restore();
  };
  for (const [cx, cy] of [[0, 0], [w, 0], [0, h], [w, h], [w / 2, h / 2]]) {
    dia(cx, cy, w * 0.21, 0.09, 4);
    c.fillStyle = 'rgba(255,238,214,0.16)'; circ(c, cx, cy, 3.5); c.fill();
  }
  for (const [cx, cy] of [[w / 2, 0], [w / 2, h], [0, h / 2], [w, h / 2]])
    dia(cx, cy, w * 0.062, 0.12, 3);
}
// Pale concrete slabs: half-width edge grout, bevelled edges, faint
// trowel arcs and sparse aggregate flecks per slab.
function studioFloor(c, w, h) {
  const R = rng(551);
  c.fillStyle = '#b8ae9c'; c.fillRect(0, 0, w, h); // grout
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    const x = i * w / 2, y = j * h / 2, sw = w / 2, sh = h / 2;
    const tone = 0.985 + R() * 0.03;
    c.fillStyle = grad(c, x, y, sw, sh,
      shade('#ddd6c8', tone * 1.025), shade('#ddd6c8', tone * 0.975));
    c.fillRect(x + 2.5, y + 2.5, sw - 5, sh - 5);
    c.save(); c.beginPath(); c.rect(x + 2.5, y + 2.5, sw - 5, sh - 5); c.clip();
    c.strokeStyle = 'rgba(150,140,118,0.07)'; c.lineWidth = 5; c.lineCap = 'round';
    for (let a = 0; a < 2; a++) {
      c.beginPath();
      c.arc(x + sw * (0.25 + R() * 0.5), y + sh * (0.3 + R() * 0.4),
        sw * (0.28 + R() * 0.2), R() * 3, R() * 3 + 1.6);
      c.stroke();
    }
    floorAO(c, w, h, 1051 + i * 7 + j * 13, 38,
      'rgba(255,255,255,0.15)', 'rgba(120,110,90,0.11)', 2.4);
    c.restore();
    c.fillStyle = 'rgba(255,252,244,0.4)';
    c.fillRect(x + 2.5, y + 2.5, sw - 5, 2); c.fillRect(x + 2.5, y + 2.5, 2, sh - 5);
    c.fillStyle = 'rgba(120,110,90,0.18)';
    c.fillRect(x + 2.5, y + sh - 4.5, sw - 5, 2); c.fillRect(x + sw - 4.5, y + 2.5, 2, sh - 5);
  }
}

/* --- lobby (zone 0) garden-atrium set: cream marble, emerald,
   terracotta velvet, dark wood and brass --- */
// Cream marble for the lobby: warm tonal patches, layered veins (soft
// wide underlay, fine core, one branch) drawn at all nine wrap offsets
// so no vein is cut by the repeat, a hairline gold-thread seam on the
// boundary, and a double-diamond brass inlay with emerald centre at
// each repeat corner. Calm under furniture, precise at the joints.
function marbleFloor(c, w, h) {
  const R = rng(601);
  c.fillStyle = '#f0dfc0'; c.fillRect(0, 0, w, h);
  c.globalAlpha = 0.35;
  for (let i = 0; i < 6; i++) {
    const x = R() * w, y = R() * h, rx = 38 + R() * 46, ry = 24 + R() * 30, rot = R() * 3;
    c.fillStyle = shade('#f0dfc0', 0.97 + R() * 0.055);
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
      ell(c, x + dx, y + dy, rx, ry, rot); c.fill();
    }
  }
  c.globalAlpha = 1; c.lineCap = 'round';
  const veins = [
    { pts: [[-.05, .27], [.32, .35], [.65, .26], [1.05, .42]], gold: false },
    { pts: [[.19, -.04], [.29, .35], [.23, .74], [.39, 1.04]], gold: true },
    { pts: [[-.03, .82], [.30, .75], [.57, .88], [.89, .79]], gold: false },
    { pts: [[.48, .30], [.62, .48], [.58, .68], [.72, .86]], gold: true },
  ];
  for (const vein of veins) {
    const pts = vein.pts.map(([fx, fy]) => [fx * w, fy * h]);
    for (const [lw, alpha] of [[6, 0.06], [2.2, 0.22]]) {
      c.strokeStyle = vein.gold
        ? `rgba(184,140,60,${alpha + 0.02})` : `rgba(150,138,118,${alpha})`;
      c.lineWidth = lw;
      for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
        c.beginPath();
        c.moveTo(pts[0][0] + dx, pts[0][1] + dy);
        c.bezierCurveTo(pts[1][0] + dx, pts[1][1] + dy,
          pts[2][0] + dx, pts[2][1] + dy, pts[3][0] + dx, pts[3][1] + dy);
        c.stroke();
      }
    }
  }
  floorAO(c, w, h, 602, 36, 'rgba(255,255,255,0.10)', 'rgba(190,170,135,0.08)', 2.2);
  // hairline seam on the repeat boundary, gold thread through grout
  for (const p of [0, w]) {
    c.fillStyle = 'rgba(198,182,150,0.20)'; c.fillRect(p - 1.5, 0, 3, h);
    c.fillStyle = 'rgba(184,140,60,0.26)'; c.fillRect(p - 0.5, 0, 1, h);
  }
  for (const p of [0, h]) {
    c.fillStyle = 'rgba(198,182,150,0.20)'; c.fillRect(0, p - 1.5, w, 3);
    c.fillStyle = 'rgba(184,140,60,0.26)'; c.fillRect(0, p - 0.5, w, 1);
  }
  // brass corner inlay, drawn at all four corners so it wraps
  for (const dx of [0, w]) for (const dy of [0, h]) {
    c.save(); c.translate(dx, dy); c.rotate(Math.PI / 4);
    c.strokeStyle = 'rgba(184,140,60,0.8)'; c.lineWidth = 3;
    c.strokeRect(-15, -15, 30, 30);
    c.strokeStyle = 'rgba(184,140,60,0.5)'; c.lineWidth = 2;
    c.strokeRect(-9.5, -9.5, 19, 19);
    c.fillStyle = 'rgba(20,83,45,0.88)'; c.fillRect(-5, -5, 10, 10);
    c.restore();
    c.fillStyle = 'rgba(212,175,95,0.95)'; circ(c, dx, dy, 2.2); c.fill();
  }
}
// Emerald lobby rug: geometry is symmetric about the field (the old
// frame and corners sat a few px low), cream/gold double frame with a
// dotted guard line between them, stepped corner ornaments, three
// double-ruled centre motifs, fine pile flecks. No fringe, per the
// approved reference style.
function rugLobbySprite(c, w, h) {
  const bx = 8, by = 4, bw = w - 16, bh = h - 14, fh = bh - 5;
  const cy = by + fh / 2;
  c.fillStyle = 'rgba(30,18,12,0.32)'; rr(c, bx - 2, by + 9, bw + 4, bh - 4, 20); c.fill();
  c.fillStyle = shade('#14532d', 0.6); rr(c, bx, by + 5, bw, fh, 18); c.fill();
  c.fillStyle = grad(c, bx, by, bw, fh, shade('#14532d', 1.09), shade('#14532d', 0.92));
  rr(c, bx, by, bw, fh, 18); c.fill();
  c.save(); rr(c, bx, by, bw, fh, 18); c.clip();
  floorAO(c, w, h, 1453, 150, 'rgba(255,255,255,0.04)', 'rgba(0,0,0,0.07)', 2.4);
  c.restore();
  c.strokeStyle = '#f4e3c2'; c.lineWidth = 5;
  rr(c, bx + 12, by + 10, bw - 24, fh - 20, 10); c.stroke();
  c.strokeStyle = '#d4af5f'; c.lineWidth = 3;
  rr(c, bx + 21, by + 18, bw - 42, fh - 36, 8); c.stroke();
  c.strokeStyle = 'rgba(244,227,194,0.45)'; c.lineWidth = 1.8;
  rr(c, bx + 28, by + 24, bw - 56, fh - 48, 6); c.stroke();
  // dotted guard line between the cream and gold frames
  c.fillStyle = 'rgba(212,175,95,0.85)';
  const gx0 = bx + 16.5, gy0 = by + 14, gx1 = bx + bw - 16.5, gy1 = by + fh - 14;
  for (let x = gx0 + 22; x < gx1 - 14; x += 24) {
    circ(c, x, gy0, 2.1); c.fill(); circ(c, x, gy1, 2.1); c.fill();
  }
  for (let y = gy0 + 22; y < gy1 - 14; y += 24) {
    circ(c, gx0, y, 2.1); c.fill(); circ(c, gx1, y, 2.1); c.fill();
  }
  // stepped geometric corner ornaments, mirrored on both axes
  const corner = (x, y, sx, sy) => {
    c.strokeStyle = '#f4e3c2'; c.lineWidth = 3.5; c.lineCap = 'square';
    c.beginPath();
    c.moveTo(x + sx * 26, y); c.lineTo(x + sx * 10, y); c.lineTo(x + sx * 10, y + sy * 10);
    c.lineTo(x, y + sy * 10); c.lineTo(x, y + sy * 26);
    c.stroke();
    c.fillStyle = '#d4af5f'; c.fillRect(x + sx * 13 - 3, y + sy * 13 - 3, 6, 6);
  };
  corner(bx + 17, by + 15, 1, 1); corner(bx + bw - 17, by + 15, -1, 1);
  corner(bx + 17, by + fh - 15, 1, -1); corner(bx + bw - 17, by + fh - 15, -1, -1);
  // three sparse centre motifs with dot accents
  const motif = (x, y) => {
    c.save(); c.translate(x, y); c.rotate(Math.PI / 4);
    c.strokeStyle = 'rgba(212,175,95,0.9)'; c.lineWidth = 2.6;
    c.strokeRect(-9, -9, 18, 18);
    c.strokeStyle = 'rgba(244,227,194,0.5)'; c.lineWidth = 1.8;
    c.strokeRect(-5.5, -5.5, 11, 11);
    c.fillStyle = 'rgba(244,227,194,0.92)'; c.fillRect(-2.5, -2.5, 5, 5);
    c.restore();
  };
  motif(bx + bw * 0.30, cy); motif(bx + bw * 0.50, cy); motif(bx + bw * 0.70, cy);
  c.fillStyle = 'rgba(244,227,194,0.55)';
  for (const fx of [0.40, 0.60]) { circ(c, bx + bw * fx, cy, 3); c.fill(); }
}
function marbleRoundTable(c, w, h) {
  const cx = w / 2;
  seatShadow(c, cx, h * .975, w * .32, h * .045, .20);
  // brass pedestal: disc base, slim column, two collars
  ell(c, cx, h * .955, w * .25, h * .042); c.fillStyle = '#8a6528'; c.fill();
  ell(c, cx, h * .935, w * .25, h * .042); c.fillStyle = grad(c, 0, h * .88, w, h * .1, '#e0bc72', '#b8863c'); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.5)'; ell(c, cx - w * .09, h * .925, w * .09, h * .013); c.fill();
  c.fillStyle = grad(c, cx - w * .035, h * .5, w * .07, h * .44, '#e0bc72', '#a87c34');
  rr(c, cx - w * .035, h * .52, w * .07, h * .42, 6); c.fill();
  c.fillStyle = 'rgba(255,240,200,0.6)'; rr(c, cx - w * .035, h * .52, w * .02, h * .42, 5); c.fill();
  c.fillStyle = 'rgba(90,60,20,0.35)'; rr(c, cx + w * .018, h * .52, w * .017, h * .42, 5); c.fill();
  ell(c, cx, h * .60, w * .085, h * .030); c.fillStyle = '#c9a24d'; c.fill();
  ell(c, cx, h * .588, w * .085, h * .026); c.fillStyle = '#e0bc72'; c.fill();
  ell(c, cx, h * .86, w * .075, h * .026); c.fillStyle = '#c9a24d'; c.fill();
  ell(c, cx, h * .85, w * .075, h * .022); c.fillStyle = '#e0bc72'; c.fill();
  // marble top: shadowed edge, veined surface, brass rim and inlay ring
  c.fillStyle = '#c9b48c'; ell(c, cx, h * .405, w * .48, h * .29); c.fill();
  c.fillStyle = 'rgba(120,95,55,0.30)';
  c.beginPath(); c.ellipse(cx, h * .405, w * .48, h * .29, 0, Math.PI * .15, Math.PI * .85); c.fill();
  c.fillStyle = grad(c, 0, h * .05, w, h * .6, '#fbf6ea', '#eee2c8');
  ell(c, cx, h * .355, w * .48, h * .29); c.fill();
  c.save(); ell(c, cx, h * .355, w * .48, h * .29); c.clip();
  c.strokeStyle = 'rgba(176,162,138,0.38)'; c.lineWidth = 2.5; c.lineCap = 'round';
  for (const [x1, y1, x2, y2, x3, y3] of [[.08, .30, .34, .22, .58, .34], [.30, .52, .55, .40, .88, .46], [.16, .44, .40, .52, .66, .44], [.52, .18, .72, .26, .92, .22]]) {
    c.beginPath(); c.moveTo(w * x1, h * y1);
    c.quadraticCurveTo(w * x2, h * y2, w * x3, h * y3); c.stroke();
  }
  c.strokeStyle = 'rgba(201,162,77,0.35)'; c.lineWidth = 1.8;
  c.beginPath(); c.moveTo(w * .20, h * .24); c.quadraticCurveTo(w * .44, h * .34, w * .70, h * .30); c.stroke();
  const R = rng(181);
  for (let i = 0; i < 40; i++) { // sparse gold flecks in the stone
    c.fillStyle = 'rgba(201,162,77,0.35)';
    c.fillRect(w * (.08 + R() * .84), h * (.12 + R() * .46), 2.5, 2.5);
  }
  c.fillStyle = 'rgba(255,255,255,0.35)'; ell(c, cx - w * .16, h * .20, w * .20, h * .08); c.fill();
  c.restore();
  ell(c, cx, h * .355, w * .48, h * .29);
  c.strokeStyle = '#c9a24d'; c.lineWidth = 5; c.stroke();
  ell(c, cx, h * .355, w * .415, h * .24);
  c.strokeStyle = 'rgba(184,140,60,0.5)'; c.lineWidth = 2.5; c.stroke();
  // emerald book with page block and gilt border
  c.save(); c.translate(w * .30, h * .44); c.rotate(-0.22);
  c.fillStyle = 'rgba(60,45,25,0.28)'; rr(c, -27, -19, 60, 44, 6); c.fill();
  c.fillStyle = grad(c, -30, -22, 60, 44, '#1c6b3c', '#14532d'); rr(c, -30, -22, 60, 44, 6); c.fill();
  c.fillStyle = '#f7efe0'; rr(c, -23, -17, 48, 34, 4); c.fill();
  c.strokeStyle = 'rgba(160,130,90,0.55)'; c.lineWidth = 2;
  for (let i = 0; i < 3; i++) line(c, 23, -12 + i * 4, 23, 12 - i * 4);
  c.strokeStyle = '#c9a24d'; c.lineWidth = 3; rr(c, -26, -18, 54, 38, 5); c.stroke();
  c.fillStyle = 'rgba(100,110,130,0.5)';
  for (let i = 0; i < 3; i++) c.fillRect(-16, -9 + i * 9, 28 - (i % 2) * 7, 4);
  c.restore();
  // low brass bud vase with three slender stems and tiny cream blooms
  // (replaces the old leafy tuft that read as broccoli on the table)
  const vx = cx + w * .17;
  c.strokeStyle = '#2f8a58'; c.lineWidth = 3; c.lineCap = 'round';
  line(c, vx, h * .30, vx - 12, h * .215); line(c, vx, h * .30, vx + 1, h * .20); line(c, vx, h * .30, vx + 13, h * .225);
  ell(c, vx - 8, h * .26, 4, 8, -.7); c.fillStyle = '#3e9e6a'; c.fill();
  ell(c, vx + 9, h * .27, 4, 8, .7); c.fill();
  c.fillStyle = grad(c, vx - 13, h * .28, 26, h * .1, '#e0bc72', '#a87c34');
  c.beginPath(); c.moveTo(vx - 6, h * .285); c.lineTo(vx + 6, h * .285);
  c.quadraticCurveTo(vx + 14, h * .325, vx + 10, h * .36);
  c.quadraticCurveTo(vx, h * .378, vx - 10, h * .36);
  c.quadraticCurveTo(vx - 14, h * .325, vx - 6, h * .285); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.55)'; ell(c, vx - 5, h * .325, 3, 8); c.fill();
  ell(c, vx, h * .285, 7, 2.8); c.fillStyle = '#8a6528'; c.fill();
  for (const [fx, fy, col] of [[-13, .205, '#f7efe0'], [1, .19, '#ff9db0'], [14, .215, '#f7efe0']]) {
    for (let i = 0; i < 5; i++) {
      const a = i / 5 * Math.PI * 2;
      circ(c, vx + fx + Math.cos(a) * 5.5, h * fy + Math.sin(a) * 4.8, 4.8); c.fillStyle = col; c.fill();
    }
    circ(c, vx + fx, h * fy, 3.2); c.fillStyle = '#e0bc72'; c.fill();
  }
}
function welcomeDesk(c, w, h) {
  seatShadow(c, w * .5, h * .975, w * .47, h * .045, .20);
  // dark-wood front with grain and brass panel mouldings
  c.fillStyle = grad(c, 0, h * .34, w, h * .62, '#5a3f24', '#3a2817');
  rr(c, w * .03, h * .34, w * .94, h * .62, 12); c.fill();
  c.save(); rr(c, w * .03, h * .34, w * .94, h * .62, 12); c.clip();
  const R = rng(191);
  for (let i = 0; i < 26; i++) { // vertical grain streaks in the dark wood
    const gx = w * (.05 + R() * .90);
    c.strokeStyle = R() > .5 ? 'rgba(255,220,175,0.07)' : 'rgba(0,0,0,0.16)'; c.lineWidth = 2.5;
    c.beginPath(); c.moveTo(gx, h * .36);
    c.quadraticCurveTo(gx + (R() - .5) * 8, h * .65, gx + (R() - .5) * 5, h * .94); c.stroke();
  }
  c.restore();
  for (let i = 0; i < 3; i++) {
    const px = w * (.075 + i * .305);
    c.fillStyle = 'rgba(0,0,0,0.20)'; rr(c, px + 3, h * .44 + 4, w * .26, h * .40, 8); c.fill();
    c.fillStyle = 'rgba(255,225,180,0.07)'; rr(c, px, h * .44, w * .26, h * .40, 8); c.fill();
    c.strokeStyle = 'rgba(201,162,77,0.85)'; c.lineWidth = 3.5;
    rr(c, px, h * .44, w * .26, h * .40, 8); c.stroke();
    c.strokeStyle = 'rgba(201,162,77,0.40)'; c.lineWidth = 2;
    rr(c, px + 9, h * .44 + 9, w * .26 - 18, h * .40 - 18, 6); c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.10)'; c.fillRect(px + 4, h * .44 + 4, w * .26 - 8, 4);
  }
  c.fillStyle = grad(c, 0, h * .90, w, h * .05, '#e0bc72', '#a87c34');
  rr(c, w * .03, h * .905, w * .94, h * .045, 8); c.fill(); // brass kick
  c.fillStyle = 'rgba(255,240,200,0.55)'; rr(c, w * .03, h * .905, w * .94, 3, 2); c.fill();
  // marble top slab with brass edge and veins
  c.fillStyle = '#a87c34'; rr(c, 0, h * .285, w, h * .075, 9); c.fill();
  c.fillStyle = 'rgba(90,60,20,0.4)'; rr(c, 0, h * .335, w, 5, 2.5); c.fill();
  c.fillStyle = grad(c, 0, h * .20, w, h * .12, '#fbf6ea', '#ecdfc4');
  rr(c, 0, h * .205, w, h * .095, 9); c.fill();
  c.save(); rr(c, 0, h * .205, w, h * .095, 9); c.clip();
  c.strokeStyle = 'rgba(176,162,138,0.42)'; c.lineWidth = 2.5; c.lineCap = 'round';
  for (const [x1, x2, x3] of [[.06, .30, .52], [.44, .66, .90], [.18, .40, .62]]) {
    c.beginPath(); c.moveTo(w * x1, h * .27);
    c.quadraticCurveTo(w * x2, h * .225, w * x3, h * .265); c.stroke();
  }
  c.fillStyle = 'rgba(255,255,255,0.4)'; c.fillRect(0, h * .205, w, 5);
  c.restore();
  // small potted plant, left: brass pot, compact layered tuft, inside bounds
  c.strokeStyle = '#2e6b45'; c.lineWidth = 3.5; c.lineCap = 'round';
  for (let i = -2; i <= 2; i++)
    line(c, w * .125, h * .15, w * .125 + i * 7, h * (.105 - (2 - Math.abs(i)) * .012));
  for (let i = -2; i <= 2; i++) {
    ell(c, w * .125 + i * 7, h * (.095 - (2 - Math.abs(i)) * .014), 5.5, 12, i * .38);
    c.fillStyle = ['#2f8a58', '#3e9e6a', '#57b57e', '#3e9e6a', '#2f8a58'][i + 2]; c.fill();
    ell(c, w * .125 + i * 7 - 1.8, h * (.088 - (2 - Math.abs(i)) * .014), 2.2, 6, i * .38);
    c.fillStyle = 'rgba(255,255,255,0.30)'; c.fill();
  }
  c.fillStyle = grad(c, w * .095, h * .13, w * .06, h * .09, '#e0bc72', '#a87c34');
  c.beginPath(); c.moveTo(w * .098, h * .148); c.lineTo(w * .152, h * .148);
  c.lineTo(w * .144, h * .215); c.lineTo(w * .106, h * .215); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.45)'; rr(c, w * .108, h * .155, 4, h * .05, 2); c.fill();
  c.fillStyle = '#c9a24d'; rr(c, w * .094, h * .138, w * .062, h * .022, 4); c.fill();
  ell(c, w * .125, h * .140, w * .027, 3.5); c.fillStyle = '#4a3220'; c.fill();
  // open guest book, centre, with gilt cover edge and ruled entries
  c.save(); c.translate(w * .50, h * .175); c.rotate(-0.04);
  c.fillStyle = 'rgba(60,45,25,0.28)'; rr(c, -w * .112, -h * .038, w * .23, h * .095, 7); c.fill();
  c.fillStyle = grad(c, -w * .115, -h * .045, w * .23, h * .095, '#1c6b3c', '#14532d');
  rr(c, -w * .115, -h * .045, w * .23, h * .095, 7); c.fill();
  c.strokeStyle = 'rgba(201,162,77,0.8)'; c.lineWidth = 2.5;
  rr(c, -w * .115 + 4, -h * .045 + 4, w * .23 - 8, h * .095 - 8, 5); c.stroke();
  c.fillStyle = '#fdfaf2';
  rr(c, -w * .105, -h * .055, w * .102, h * .09, 5); c.fill();
  rr(c, w * .003, -h * .055, w * .102, h * .09, 5); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.10)'; c.fillRect(-4, -h * .055, 8, h * .09);
  c.strokeStyle = 'rgba(120,105,80,0.55)'; c.lineWidth = 2.5;
  line(c, 0, -h * .055, 0, h * .035);
  c.fillStyle = 'rgba(100,110,130,0.55)';
  for (let i = 0; i < 3; i++) {
    c.fillRect(-w * .09, -h * .035 + i * h * .026, w * .07, 4);
    c.fillRect(w * .02, -h * .035 + i * h * .026, w * .07 - (i % 2) * w * .02, 4);
  }
  c.restore();
  // brass service bell, right, on its base disc
  ell(c, w * .855, h * .222, w * .048, h * .020); c.fillStyle = 'rgba(60,45,25,0.30)'; c.fill();
  ell(c, w * .855, h * .215, w * .045, h * .020); c.fillStyle = '#8a6528'; c.fill();
  ell(c, w * .855, h * .21, w * .045, h * .018); c.fillStyle = '#c9a24d'; c.fill();
  c.fillStyle = grad(c, w * .81, h * .10, w * .09, h * .12, '#f0d9a0', '#b8863c');
  c.beginPath(); c.arc(w * .855, h * .21, w * .038, Math.PI, 0); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(138,101,40,0.7)'; c.lineWidth = 2.5;
  c.beginPath(); c.arc(w * .855, h * .21, w * .038, Math.PI * 1.08, Math.PI * 1.92); c.stroke();
  circ(c, w * .855, h * .105, 7); c.fillStyle = '#c9a24d'; c.fill();
  circ(c, w * .852, h * .102, 2.6); c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
  ell(c, w * .838, h * .155, 6, 10, -.4); c.fillStyle = 'rgba(255,255,255,0.7)'; c.fill();
}
function benchLobby(c, w, h) {
  const wood = '#4a3226', brass = '#b8863c';
  seatShadow(c, w * .5, h * .975, w * .46, h * .05, .20);
  // brass side frames with arm supports and disc feet
  for (const sx of [.09, .91]) {
    c.strokeStyle = brass; c.lineWidth = 11; c.lineCap = 'round';
    line(c, w * sx, h * .30, w * sx, h * .95);
    line(c, w * sx, h * .62, w * (sx + (sx < .5 ? .055 : -.055)), h * .62);
    c.strokeStyle = 'rgba(255,240,200,0.55)'; c.lineWidth = 3;
    line(c, w * sx - 3, h * .34, w * sx - 3, h * .92);
    ell(c, w * sx, h * .972, w * .055, 8); c.fillStyle = '#8a6528'; c.fill();
    ell(c, w * sx, h * .965, w * .055, 8); c.fillStyle = brass; c.fill();
    ell(c, w * sx - w * .018, h * .962, w * .02, 3); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fill();
  }
  // dark-wood slats with grain, top highlight and brass bolt heads
  const slat = (y, hh, tone) => {
    c.fillStyle = grad(c, 0, y, w, hh, shade(wood, tone + .22), shade(wood, tone));
    rr(c, w * .05, y, w * .90, hh, 14); c.fill();
    c.save(); rr(c, w * .05, y, w * .90, hh, 14); c.clip();
    const R = rng(200 + (y * 100 | 0));
    for (let i = 0; i < 4; i++) {
      const gy = y + hh * (.22 + i * .2), amp = 1.5 + R() * 2;
      c.strokeStyle = 'rgba(255,220,175,0.13)'; c.lineWidth = 2;
      c.beginPath(); c.moveTo(w * .06, gy);
      for (let px = w * .06; px <= w * .94; px += w / 6)
        c.quadraticCurveTo(px + w / 12, gy + (R() - .5) * amp * 2, px + w / 6, gy + (R() - .5) * amp);
      c.stroke();
    }
    c.fillStyle = 'rgba(255,235,200,0.20)'; c.fillRect(w * .05, y, w * .90, 4);
    c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(w * .05, y + hh - 5, w * .90, 5);
    c.restore();
    for (const bx of [.09, .91]) {
      circ(c, w * bx, y + hh / 2, 5.5); c.fillStyle = '#e0bc72'; c.fill();
      c.strokeStyle = 'rgba(90,60,20,0.8)'; c.lineWidth = 2;
      line(c, w * bx - 3, y + hh / 2, w * bx + 3, y + hh / 2);
      circ(c, w * bx - 1.8, y + hh / 2 - 1.8, 1.8); c.fillStyle = 'rgba(255,255,255,0.8)'; c.fill();
    }
  };
  for (let i = 0; i < 3; i++) slat(h * (.08 + i * .17), h * .125, 1.05);
  for (let i = 0; i < 3; i++) slat(h * (.585 + i * .10), h * .095, 1.18 - i * .08);
  c.fillStyle = shade(wood, 0.72); rr(c, w * .045, h * .875, w * .91, h * .05, 10); c.fill();
  // emerald cushion: plump, gilt piping, corner creases
  c.fillStyle = 'rgba(0,0,0,0.25)'; rr(c, w * .13 + 3, h * .595 + 5, w * .28, h * .125, 20); c.fill();
  c.fillStyle = grad(c, 0, h * .58, w, h * .15, '#1c6b3c', '#14532d');
  rr(c, w * .13, h * .595, w * .28, h * .125, 20); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.16)'; ell(c, w * .24, h * .632, w * .09, h * .032); c.fill();
  c.strokeStyle = 'rgba(212,175,95,0.85)'; c.lineWidth = 3.5;
  rr(c, w * .155, h * .615, w * .23, h * .085, 15); c.stroke();
  c.strokeStyle = 'rgba(0,0,0,0.22)'; c.lineWidth = 2.5; c.lineCap = 'round';
  line(c, w * .165, h * .622, w * .20, h * .645); line(c, w * .375, h * .622, w * .34, h * .645);
  // cream throw over the right seat: fold shading, stripes, fringe
  c.fillStyle = grad(c, w * .56, h * .53, w * .33, h * .38, '#f9efdb', '#ecd9b8');
  c.beginPath(); c.moveTo(w * .56, h * .575);
  c.quadraticCurveTo(w * .72, h * .53, w * .88, h * .585);
  c.lineTo(w * .875, h * .86); c.quadraticCurveTo(w * .72, h * .905, w * .575, h * .85);
  c.closePath(); c.fill();
  c.fillStyle = 'rgba(160,125,75,0.18)';
  c.beginPath(); c.moveTo(w * .70, h * .555); c.quadraticCurveTo(w * .715, h * .71, w * .705, h * .885);
  c.lineTo(w * .68, h * .88); c.quadraticCurveTo(w * .685, h * .71, w * .675, h * .56); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(184,140,60,0.75)'; c.lineWidth = 5;
  line(c, w * .575, h * .70, w * .878, h * .71);
  line(c, w * .578, h * .79, w * .876, h * .80);
  c.strokeStyle = 'rgba(244,227,194,0.95)'; c.lineWidth = 4; c.lineCap = 'round';
  for (let i = 0; i < 7; i++)
    line(c, w * (.60 + i * .042), h * .885, w * (.60 + i * .042), h * .935);
}

/* ---------------- atlas assembly ---------------- */
/* --- seat orientation views (night300 rooms wave) ---
   Every seat used to be painted front-facing, so a sofa on the south
   side of a table showed its cushions to the viewer instead of its
   back, and side seats had no profile at all. These painters add the
   missing views; the renderer picks front/back/side from the nearest
   table (mirroring Blood's seat_dir) and flips side views for west.
   Side sofas/benches are painted tall: their rect is vertical
   (w < h), backrest along the west edge, seat facing east. */
function sofaBackSprite(c, w, h, color, pillow) {
  seatShadow(c, w * .5, h * .975, w * .47, h * .05, .20);
  for (const lx of [w * .07, w * .93 - 14]) {
    c.fillStyle = grad(c, lx, h * .86, 14, h * .14, '#6e4a2c', '#4a3220');
    c.beginPath(); c.moveTo(lx, h * .87); c.lineTo(lx + 14, h * .87);
    c.lineTo(lx + 11.5, h * .995); c.lineTo(lx + 2.5, h * .995); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(40,24,12,0.5)'; c.lineWidth = 2; line(c, lx + 7, h * .89, lx + 7, h * .98);
    c.fillStyle = 'rgba(255,230,190,0.35)'; c.fillRect(lx + 2, h * .88, 2.5, h * .10);
  }
  // tall back panel with weave, what the viewer sees from behind
  c.fillStyle = shade(color, 0.74); rr(c, w * .04, h * .10, w * .92, h * .72, 40); c.fill();
  c.fillStyle = grad(c, 0, h * .04, w, h * .8, shade(color, 1.10), shade(color, 0.92));
  rr(c, w * .04, h * .05, w * .92, h * .72, 40); c.fill();
  c.save(); rr(c, w * .04, h * .05, w * .92, h * .72, 40); c.clip();
  const R = rng(211);
  for (let i = 0; i < 240; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
    c.fillRect(w * (.05 + R() * .90), h * (.06 + R() * .69), 3.5, 2);
  }
  c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(w * .04, h * .05, w * .92, 8);
  c.restore();
  // cushion tops peeking over the back rail, crowned with piping
  for (let i = 0; i < 3; i++) {
    const bx = w * (.12 + i * .27);
    c.fillStyle = grad(c, 0, h * .01, w, h * .14, shade(color, 1.22 + (i % 2) * .04), shade(color, 1.08));
    rr(c, bx, h * .015, w * .24, h * .13, 26); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.22)'; ell(c, bx + w * .10, h * .05, w * .08, h * .032); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.14)'; c.lineWidth = 3.5; rr(c, bx, h * .015, w * .24, h * .13, 26); c.stroke();
  }
  // stitched panel seams with valley shading, plus inset piping
  for (const sx of [.365, .635]) {
    c.strokeStyle = 'rgba(0,0,0,0.16)'; c.lineWidth = 5; c.lineCap = 'round';
    line(c, w * sx, h * .16, w * sx, h * .68);
    c.strokeStyle = 'rgba(255,255,255,0.34)'; c.lineWidth = 3; c.setLineDash([9, 7]);
    line(c, w * sx + 4, h * .16, w * sx + 4, h * .68); c.setLineDash([]);
  }
  c.strokeStyle = 'rgba(0,0,0,0.14)'; c.lineWidth = 5; line(c, w * .10, h * .66, w * .90, h * .66);
  c.strokeStyle = 'rgba(255,255,255,0.30)'; c.lineWidth = 3; c.setLineDash([9, 7]);
  line(c, w * .10, h * .66 + 4, w * .90, h * .66 + 4); c.setLineDash([]);
  c.strokeStyle = 'rgba(0,0,0,0.15)'; c.lineWidth = 4;
  rr(c, w * .075, h * .13, w * .85, h * .58, 32); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 2.5;
  rr(c, w * .075 + 6, h * .13 + 6, w * .85 - 12, h * .58 - 12, 27); c.stroke();
  // arms wrap around the sides
  for (const sgn of [0, 1]) {
    const ax = sgn ? w * .895 : w * .005;
    c.fillStyle = grad(c, ax, h * .28, w * .10, h * .62, shade(color, 0.98), shade(color, 0.82));
    rr(c, ax, h * .30, w * .10, h * .58, 30); c.fill();
    c.fillStyle = shade(color, 1.14); ell(c, ax + w * .05, h * .32, w * .048, h * .06); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.22)'; ell(c, ax + w * .038, h * .30, w * .028, h * .032); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.15)'; c.lineWidth = 3;
    rr(c, ax + 5, h * .38, w * .10 - 10, h * .42, 22); c.stroke();
  }
  // throw draped over the back, fold shading, stripes, fringe
  c.fillStyle = grad(c, w * .70, 0, w * .19, h * .58, shade(pillow, 1.12), shade(pillow, 0.94));
  c.beginPath(); c.moveTo(w * .70, h * .06);
  c.quadraticCurveTo(w * .80, h * .0, w * .88, h * .08);
  c.lineTo(w * .865, h * .52); c.quadraticCurveTo(w * .79, h * .58, w * .715, h * .50);
  c.closePath(); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.14)';
  c.beginPath(); c.moveTo(w * .795, h * .035); c.quadraticCurveTo(w * .805, h * .29, w * .795, h * .545);
  c.lineTo(w * .772, h * .54); c.quadraticCurveTo(w * .778, h * .29, w * .77, h * .045); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 4.5;
  line(c, w * .718, h * .20, w * .872, h * .22);
  line(c, w * .716, h * .34, w * .868, h * .36);
  c.strokeStyle = 'rgba(255,240,210,0.85)'; c.lineWidth = 3.5; c.lineCap = 'round';
  for (let i = 0; i < 5; i++)
    line(c, w * (.725 + i * .032), h * .535, w * (.725 + i * .032), h * .585);
  // base shadow line above the legs
  c.fillStyle = 'rgba(0,0,0,0.18)'; rr(c, w * .06, h * .78, w * .88, h * .09, 16); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.14)'; rr(c, w * .06, h * .78, w * .88, 4, 2); c.fill();
}
function sofaSideSprite(c, w, h, color, pillow) {
  // vertical rect: length runs north-south, back on the west edge.
  // Painted with the same elevation cues as the front/back views
  // (rolled arms, crowned cushions, plinth, legs) so it no longer
  // reads as a flat top-down plan next to the other seats.
  seatShadow(c, w * .52, h * .5, w * .48, h * .49, .13);
  // legs peeking at the corners, east pair in front
  for (const [lx, ly] of [[.10, .035], [.10, .925], [.80, .925], [.80, .035]]) {
    c.fillStyle = grad(c, w * lx, h * ly, 13, h * .05, '#6e4a2c', '#4a3220');
    rr(c, w * lx, h * ly, 13, h * .045, 5); c.fill();
    c.fillStyle = 'rgba(255,230,190,0.35)'; c.fillRect(w * lx + 2, h * ly + 3, 2.5, h * .038);
  }
  // backrest along the west side: shell, weave, three crowned cushions
  c.fillStyle = shade(color, 0.76); rr(c, w * .03, h * .045, w * .34, h * .91, 34); c.fill();
  c.fillStyle = grad(c, w * .03, 0, w * .34, h, shade(color, 1.12), color);
  rr(c, w * .03, h * .035, w * .34, h * .91, 34); c.fill();
  c.save(); rr(c, w * .03, h * .035, w * .34, h * .91, 34); c.clip();
  const R = rng(223);
  for (let i = 0; i < 170; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
    c.fillRect(w * (.04 + R() * .31), h * (.04 + R() * .90), 3.5, 2);
  }
  c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(w * .03, h * .035, 7, h * .91);
  c.restore();
  for (let i = 0; i < 3; i++) {
    const by = h * (.075 + i * .305);
    if (i) { c.fillStyle = 'rgba(0,0,0,0.20)'; rr(c, w * .11, by - h * .014, w * .20, h * .018, 7); c.fill(); }
    c.fillStyle = grad(c, w * .09, by, w * .24, h * .27, shade(color, 1.18 + (i % 2) * .04), shade(color, 1.02));
    rr(c, w * .09, by, w * .24, h * .27, 24); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.16)'; ell(c, w * .17, by + h * .07, w * .07, h * .05); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.14)'; c.lineWidth = 3.5; rr(c, w * .09, by, w * .24, h * .27, 24); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 2.5;
    rr(c, w * .09 + 6, by + 6, w * .24 - 12, h * .27 - 12, 19); c.stroke();
    // soft tuft dimple per cushion, as on the front view
    const tx = w * .21, ty = by + h * .135;
    circ(c, tx, ty, 5); c.fillStyle = 'rgba(0,0,0,0.18)'; c.fill();
    circ(c, tx - 1.5, ty - 1.5, 2); c.fillStyle = 'rgba(255,255,255,0.35)'; c.fill();
  }
  // AO valley where seat meets backrest
  c.fillStyle = 'rgba(0,0,0,0.18)'; rr(c, w * .345, h * .06, w * .045, h * .88, 10); c.fill();
  // seat cushions east of the backrest: crown, piping, thick front welt
  for (let i = 0; i < 3; i++) {
    const by = h * (.085 + i * .305);
    if (i) { c.fillStyle = 'rgba(0,0,0,0.20)'; rr(c, w * .42, by - h * .014, w * .42, h * .018, 7); c.fill(); }
    c.fillStyle = grad(c, w * .38, by, w * .50, h * .26, shade(color, 1.22), shade(color, 1.06));
    rr(c, w * .38, by, w * .50, h * .26, 22); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.18)'; ell(c, w * .56, by + h * .07, w * .11, h * .045); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.30)'; c.lineWidth = 2.5;
    rr(c, w * .38 + 6, by + 6, w * .50 - 12, h * .26 - 12, 17); c.stroke();
    c.fillStyle = shade(color, 0.90); rr(c, w * .80, by + 4, w * .08, h * .26 - 8, 10); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.25)'; rr(c, w * .80, by + 4, 4, h * .26 - 8, 2); c.fill();
  }
  // plinth shadow along the east face
  c.fillStyle = 'rgba(0,0,0,0.14)'; rr(c, w * .885, h * .07, w * .045, h * .86, 10); c.fill();
  // rolled arms at the north and south ends, scroll ends facing east
  for (const sgn of [0, 1]) {
    const ay = sgn ? h * .92 : h * .005;
    c.fillStyle = grad(c, w * .05, ay, w * .90, h * .075, shade(color, 1.04), shade(color, 0.88));
    rr(c, w * .05, ay, w * .90, h * .075, 26); c.fill();
    c.fillStyle = shade(color, 1.18); ell(c, w * .82, ay + h * .037, w * .11, h * .030); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.24)'; ell(c, w * .79, ay + h * .028, w * .06, h * .016); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.15)'; c.lineWidth = 3;
    rr(c, w * .05 + 6, ay + 5, w * .90 - 12, h * .075 - 10, 20); c.stroke();
  }
  // plump pillows against the backrest, as on the front view
  const pil = (y, col, rot) => {
    c.save(); c.translate(w * .44, y); c.rotate(rot);
    c.fillStyle = 'rgba(0,0,0,0.20)'; rr(c, -w * .13 + 4, -h * .055 + 5, w * .26, h * .11, 18); c.fill();
    c.fillStyle = grad(c, 0, -h * .055, w, h * .11, shade(col, 1.14), shade(col, 0.94));
    rr(c, -w * .13, -h * .055, w * .26, h * .11, 18); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.22)'; ell(c, -w * .03, -h * .018, w * .06, h * .026); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 3;
    rr(c, -w * .105, -h * .043, w * .21, h * .086, 13); c.stroke();
    c.strokeStyle = 'rgba(0,0,0,0.16)'; c.lineWidth = 2.5; c.lineCap = 'round';
    for (const [px, py] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
      line(c, px * w * .10, py * h * .040, px * w * .062, py * h * .024);
    circ(c, 0, 0, 5); c.fillStyle = 'rgba(0,0,0,0.16)'; c.fill();
    c.restore();
  };
  pil(h * .22, pillow, -0.12); pil(h * .78, '#f4e3c2', 0.12);
}
function armchairBackSprite(c, w, h, color, pillow, leg) {
  seatShadow(c, w * .5, h * .975, w * .44, h * .045, .20);
  for (const lx of [w * .12, w * .88 - 13]) {
    c.fillStyle = grad(c, lx, h * .86, 13, h * .14, shade(leg || '#5a3d24', 1.15), leg || '#5a3d24');
    c.beginPath(); c.moveTo(lx, h * .87); c.lineTo(lx + 13, h * .87);
    c.lineTo(lx + 10.5, h * .995); c.lineTo(lx + 2.5, h * .995); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(40,24,12,0.45)'; c.lineWidth = 2; line(c, lx + 6.5, h * .89, lx + 6.5, h * .98);
    c.fillStyle = 'rgba(255,230,190,0.35)'; c.fillRect(lx + 2, h * .88, 2.5, h * .10);
  }
  // back panel with weave
  c.fillStyle = shade(color, 0.74); rr(c, w * .09, h * .11, w * .82, h * .70, 38); c.fill();
  c.fillStyle = grad(c, 0, h * .05, w, h * .78, shade(color, 1.10), shade(color, 0.92));
  rr(c, w * .09, h * .055, w * .82, h * .70, 38); c.fill();
  c.save(); rr(c, w * .09, h * .055, w * .82, h * .70, 38); c.clip();
  const R = rng(227);
  for (let i = 0; i < 170; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
    c.fillRect(w * (.10 + R() * .80), h * (.06 + R() * .68), 3.5, 2);
  }
  c.fillStyle = 'rgba(255,255,255,0.14)'; c.fillRect(w * .09, h * .055, w * .82, 8);
  c.restore();
  // cushion top peeking over the rail
  c.fillStyle = grad(c, 0, h * .005, w, h * .14, shade(color, 1.24), shade(color, 1.10));
  rr(c, w * .24, h * .01, w * .52, h * .13, 26); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.22)'; ell(c, w * .42, h * .045, w * .13, h * .032); c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.14)'; c.lineWidth = 3.5; rr(c, w * .24, h * .01, w * .52, h * .13, 26); c.stroke();
  // stitched seams with valley shading + inset piping
  for (const sx of [.20, .80]) {
    c.strokeStyle = 'rgba(0,0,0,0.15)'; c.lineWidth = 5; c.lineCap = 'round';
    line(c, w * sx, h * .18, w * sx, h * .66);
    c.strokeStyle = 'rgba(255,255,255,0.34)'; c.lineWidth = 3; c.setLineDash([8, 7]);
    line(c, w * sx + 4, h * .18, w * sx + 4, h * .66); c.setLineDash([]);
  }
  c.strokeStyle = 'rgba(0,0,0,0.14)'; c.lineWidth = 3.5;
  rr(c, w * .145, h * .13, w * .71, h * .55, 30); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.20)'; c.lineWidth = 2.5;
  rr(c, w * .145 + 6, h * .13 + 6, w * .71 - 12, h * .55 - 12, 25); c.stroke();
  // arms wrapping the sides
  for (const sgn of [0, 1]) {
    const ax = sgn ? w * .83 : w * .01;
    c.fillStyle = grad(c, ax, h * .30, w * .16, h * .60, shade(color, 0.98), shade(color, 0.82));
    rr(c, ax, h * .32, w * .16, h * .56, 28); c.fill();
    c.fillStyle = shade(color, 1.14); ell(c, ax + w * .08, h * .34, w * .075, h * .055); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.22)'; ell(c, ax + w * .062, h * .322, w * .042, h * .03); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.15)'; c.lineWidth = 3;
    rr(c, ax + 6, h * .40, w * .16 - 12, h * .40, 22); c.stroke();
  }
  // throw over one corner of the back, fold shading and stripes
  c.fillStyle = grad(c, w * .60, 0, w * .25, h * .52, shade(pillow || '#e07856', 1.12), shade(pillow || '#e07856', 0.94));
  c.beginPath(); c.moveTo(w * .60, h * .07);
  c.quadraticCurveTo(w * .74, h * .01, w * .84, h * .10);
  c.lineTo(w * .825, h * .46); c.quadraticCurveTo(w * .72, h * .52, w * .615, h * .44);
  c.closePath(); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.14)';
  c.beginPath(); c.moveTo(w * .725, h * .04); c.quadraticCurveTo(w * .735, h * .26, w * .725, h * .49);
  c.lineTo(w * .70, h * .485); c.quadraticCurveTo(w * .705, h * .26, w * .70, h * .05); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 4;
  line(c, w * .615, h * .22, w * .832, h * .24);
  line(c, w * .615, h * .34, w * .828, h * .36);
  c.strokeStyle = 'rgba(255,240,210,0.85)'; c.lineWidth = 3.5; c.lineCap = 'round';
  for (let i = 0; i < 4; i++)
    line(c, w * (.64 + i * .055), h * .475, w * (.64 + i * .055), h * .525);
  c.fillStyle = 'rgba(0,0,0,0.18)'; rr(c, w * .12, h * .76, w * .76, h * .09, 15); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.14)'; rr(c, w * .12, h * .76, w * .76, 4, 2); c.fill();
}
function armchairSideSprite(c, w, h, color, pillow, leg) {
  // profile facing east: backrest west, seat and arm toward viewer-east
  seatShadow(c, w * .5, h * .975, w * .44, h * .045, .20);
  for (const lx of [w * .14, w * .80]) {
    c.fillStyle = grad(c, lx, h * .86, 13, h * .14, shade(leg || '#5a3d24', 1.15), leg || '#5a3d24');
    c.beginPath(); c.moveTo(lx, h * .87); c.lineTo(lx + 13, h * .87);
    c.lineTo(lx + 10.5, h * .995); c.lineTo(lx + 2.5, h * .995); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(40,24,12,0.45)'; c.lineWidth = 2; line(c, lx + 6.5, h * .89, lx + 6.5, h * .98);
    c.fillStyle = 'rgba(255,230,190,0.35)'; c.fillRect(lx + 2, h * .88, 2.5, h * .10);
  }
  // backrest shell with weave, channel-stitched inner cushion
  c.fillStyle = shade(color, 0.76); rr(c, w * .06, h * .08, w * .34, h * .72, 34); c.fill();
  c.fillStyle = grad(c, w * .06, h * .04, w * .34, h * .8, shade(color, 1.13), color);
  rr(c, w * .06, h * .04, w * .34, h * .72, 34); c.fill();
  c.save(); rr(c, w * .06, h * .04, w * .34, h * .72, 34); c.clip();
  const R = rng(229);
  for (let i = 0; i < 110; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.07)';
    c.fillRect(w * (.07 + R() * .32), h * (.05 + R() * .70), 3.5, 2);
  }
  c.fillStyle = 'rgba(255,255,255,0.16)'; c.fillRect(w * .06, h * .04, 7, h * .72);
  c.restore();
  c.fillStyle = grad(c, w * .13, h * .10, w * .22, h * .56, shade(color, 1.17), shade(color, 1.02));
  rr(c, w * .13, h * .12, w * .22, h * .52, 26); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.16)'; ell(c, w * .20, h * .20, w * .06, h * .07); c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.14)'; c.lineWidth = 3.5; rr(c, w * .13, h * .12, w * .22, h * .52, 26); c.stroke();
  c.strokeStyle = 'rgba(0,0,0,0.14)'; c.lineWidth = 4.5; c.lineCap = 'round';
  line(c, w * .24, h * .16, w * .24, h * .60);
  c.strokeStyle = 'rgba(255,255,255,0.30)'; c.lineWidth = 2.5; c.setLineDash([7, 6]);
  line(c, w * .24 + 4, h * .17, w * .24 + 4, h * .59); c.setLineDash([]);
  // seat cushion reaching east: crown, piping, front welt
  c.fillStyle = grad(c, w * .36, h * .54, w * .56, h * .27, shade(color, 1.20), shade(color, 1.05));
  rr(c, w * .36, h * .56, w * .56, h * .24, 22); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.18)'; ell(c, w * .58, h * .615, w * .13, h * .045); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.12)'; rr(c, w * .375, h * .735, w * .53, h * .05, 12); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.30)'; c.lineWidth = 2.5;
  rr(c, w * .36 + 6, h * .56 + 6, w * .56 - 12, h * .24 - 12, 17); c.stroke();
  // near arm in front of the seat: rolled top, scroll front, side panel
  c.fillStyle = grad(c, w * .30, h * .38, w * .62, h * .24, shade(color, 1.04), shade(color, 0.88));
  rr(c, w * .30, h * .40, w * .62, h * .20, 30); c.fill();
  c.fillStyle = shade(color, 1.18); ell(c, w * .86, h * .44, w * .10, h * .06); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.24)'; ell(c, w * .83, h * .422, w * .055, h * .032); c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.15)'; c.lineWidth = 3.5;
  rr(c, w * .30 + 7, h * .40 + 6, w * .62 - 14, h * .20 - 12, 24); c.stroke();
  c.fillStyle = 'rgba(0,0,0,0.13)'; rr(c, w * .315, h * .46, 8, h * .11, 4); c.fill();
  // base plinth
  c.fillStyle = grad(c, 0, h * .77, w, h * .15, shade(color, 0.92), shade(color, 0.80));
  rr(c, w * .10, h * .79, w * .82, h * .12, 18); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.18)'; rr(c, w * .11, h * .785, w * .80, 6, 3); c.fill();
  // plump pillow leaning on the backrest
  c.save(); c.translate(w * .42, h * .44); c.rotate(-0.18);
  c.fillStyle = 'rgba(0,0,0,0.20)'; rr(c, -w * .10 + 4, -h * .13 + 6, w * .20, h * .26, w * .06); c.fill();
  c.fillStyle = grad(c, 0, -h * .13, w, h * .26, shade(pillow || '#e07856', 1.14), shade(pillow || '#e07856', 0.94));
  rr(c, -w * .10, -h * .13, w * .20, h * .26, w * .06); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.22)'; ell(c, -w * .025, -h * .055, w * .045, h * .065); c.fill();
  c.strokeStyle = 'rgba(255,240,210,0.65)'; c.lineWidth = 3.5;
  rr(c, -w * .08, -h * .11, w * .16, h * .22, 13); c.stroke();
  c.strokeStyle = 'rgba(0,0,0,0.16)'; c.lineWidth = 2.5; c.lineCap = 'round';
  for (const [px, py] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
    line(c, px * w * .078, py * h * .105, px * w * .045, py * h * .065);
  c.restore();
}
function benchBackSprite(c, w, h, variant) {
  const wood = variant ? '#a9713d' : '#b9834f', iron = '#3a4a4a';
  seatShadow(c, w * .5, h * .975, w * .46, h * .05, .20);
  // iron side frames with scroll detail and disc feet
  for (const sx of [.09, .91]) {
    c.strokeStyle = iron; c.lineWidth = 12; c.lineCap = 'round';
    line(c, w * sx, h * .30, w * sx, h * .96);
    c.beginPath(); c.arc(w * sx, h * .80, w * .035, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 3;
    line(c, w * sx - 3.5, h * .34, w * sx - 3.5, h * .92);
    ell(c, w * sx, h * .972, w * .055, 8); c.fillStyle = '#26332f'; c.fill();
    ell(c, w * sx, h * .965, w * .055, 8); c.fillStyle = iron; c.fill();
  }
  // back slats fill the view: grain, top light, shadow gap, bolt heads
  for (let i = 0; i < 4; i++) {
    const y = h * (.06 + i * .185), hh = h * .14;
    c.fillStyle = 'rgba(0,0,0,0.20)'; rr(c, w * .05, y + hh - 2, w * .90, 7, 3.5); c.fill();
    c.fillStyle = grad(c, 0, y, w, hh, shade(wood, 1.16), shade(wood, 0.96));
    rr(c, w * .05, y, w * .90, hh, 14); c.fill();
    c.save(); rr(c, w * .05, y, w * .90, hh, 14); c.clip();
    const R = rng(240 + i * 7);
    for (let g2 = 0; g2 < 3; g2++) {
      const gy = y + hh * (.28 + g2 * .24), amp = 1.5 + R() * 2;
      c.strokeStyle = 'rgba(110,66,30,0.34)'; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(w * .06, gy);
      for (let px = w * .06; px <= w * .94; px += w / 6)
        c.quadraticCurveTo(px + w / 12, gy + (R() - .5) * amp * 2, px + w / 6, gy + (R() - .5) * amp);
      c.stroke();
    }
    c.fillStyle = 'rgba(255,240,210,0.30)'; c.fillRect(w * .05, y, w * .90, 4.5);
    c.fillStyle = 'rgba(0,0,0,0.16)'; c.fillRect(w * .05, y + hh - 5, w * .90, 5);
    c.restore();
    for (const bx of [.09, .91]) {
      circ(c, w * bx, y + hh / 2, 5.5); c.fillStyle = '#5a3d24'; c.fill();
      c.strokeStyle = 'rgba(30,20,10,0.8)'; c.lineWidth = 2;
      line(c, w * bx - 3, y + hh / 2, w * bx + 3, y + hh / 2);
      circ(c, w * bx - 1.8, y + hh / 2 - 1.8, 1.8); c.fillStyle = 'rgba(255,240,210,0.8)'; c.fill();
    }
  }
  // cushion top peeking over the top slat, plump with piping
  c.fillStyle = grad(c, 0, 0, w, h * .09, shade(variant ? '#2f8f83' : '#e07856', 1.16), variant ? '#2f8f83' : '#e07856');
  rr(c, w * .16, h * .005, w * .28, h * .075, 16); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.24)'; ell(c, w * .26, h * .028, w * .08, h * .02); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 3;
  rr(c, w * .185, h * .018, w * .23, h * .05, 12); c.stroke();
  c.fillStyle = 'rgba(0,0,0,0.16)'; rr(c, w * .05, h * .83, w * .90, h * .06, 10); c.fill();
}
function benchSideSprite(c, w, h, variant) {
  // vertical rect: length runs north-south, back on the west edge.
  // The back now reads as a raised backrest (thick top rail, stacked
  // slats stepping down to a shadow valley) and the seat as separate
  // lighter slats over a dark under-frame, instead of one striped slab.
  const wood = variant ? '#a9713d' : '#b9834f', iron = '#3a4a4a';
  seatShadow(c, w * .52, h * .5, w * .48, h * .49, .13);
  // dark under-frame showing through the seat slat gaps
  c.fillStyle = '#4c3826'; rr(c, w * .40, h * .045, w * .56, h * .91, 16); c.fill();
  // backrest: three stacked slats, darkest/highest at the west edge,
  // each with a lit west face and a shadow step down to the next
  for (let i = 0; i < 3; i++) {
    const x = w * (.03 + i * .115), tone = 0.82 + i * .13;
    c.fillStyle = 'rgba(0,0,0,0.28)'; rr(c, x + w * .085, h * .04, w * .035, h * .92, 8); c.fill();
    c.fillStyle = grad(c, x, 0, w * .105, h, shade(wood, tone + .18), shade(wood, tone));
    rr(c, x, h * .04, w * .105, h * .92, 12); c.fill();
    c.save(); rr(c, x, h * .04, w * .105, h * .92, 12); c.clip();
    const R = rng(250 + i * 11);
    for (let g2 = 0; g2 < 3; g2++) {
      const gx = x + w * (.025 + g2 * .03);
      c.strokeStyle = 'rgba(110,66,30,0.36)'; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(gx, h * .05);
      c.quadraticCurveTo(gx + (R() - .5) * 5, h * .5, gx + (R() - .5) * 4, h * .95); c.stroke();
    }
    c.fillStyle = 'rgba(255,240,210,0.34)'; c.fillRect(x, h * .04, 4.5, h * .92);
    c.restore();
  }
  // top rail caps the backrest, with end grain at both ends
  c.fillStyle = grad(c, w * .015, 0, w * .10, h, shade(wood, 1.02), shade(wood, 0.84));
  rr(c, w * .015, h * .03, w * .10, h * .94, 14); c.fill();
  c.fillStyle = 'rgba(255,240,210,0.38)'; c.fillRect(w * .015 + 3, h * .04, 4, h * .92);
  for (const ey of [.045, .955]) {
    ell(c, w * .065, h * ey, w * .038, h * .016); c.fillStyle = shade(wood, 1.18); c.fill();
    ell(c, w * .065, h * ey, w * .020, h * .009); c.strokeStyle = 'rgba(110,66,30,0.55)'; c.lineWidth = 2; c.stroke();
  }
  // shadow valley between backrest and seat
  c.fillStyle = 'rgba(0,0,0,0.30)'; rr(c, w * .365, h * .05, w * .05, h * .90, 10); c.fill();
  // seat slats: lighter, grained, gaps show the dark frame beneath
  for (let i = 0; i < 3; i++) {
    const x = w * (.44 + i * .175);
    c.fillStyle = grad(c, x, 0, w * .15, h, shade(wood, 1.24 - i * .06), shade(wood, 1.06 - i * .06));
    rr(c, x, h * .05, w * .15, h * .90, 12); c.fill();
    c.save(); rr(c, x, h * .05, w * .15, h * .90, 12); c.clip();
    const R = rng(270 + i * 13);
    for (let g2 = 0; g2 < 3; g2++) {
      const gx = x + w * (.035 + g2 * .04);
      c.strokeStyle = 'rgba(110,66,30,0.32)'; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(gx, h * .06);
      c.quadraticCurveTo(gx + (R() - .5) * 5, h * .5, gx + (R() - .5) * 4, h * .94); c.stroke();
    }
    c.fillStyle = 'rgba(255,240,210,0.32)'; c.fillRect(x, h * .05, 4.5, h * .90);
    c.fillStyle = 'rgba(0,0,0,0.16)'; c.fillRect(x + w * .15 - 5, h * .05, 5, h * .90);
    c.restore();
  }
  // iron end frames across the width at both ends, with bolt heads
  for (const sy of [.07, .93]) {
    c.strokeStyle = iron; c.lineWidth = 11; c.lineCap = 'round';
    line(c, w * .10, h * sy, w * .90, h * sy);
    c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 3;
    line(c, w * .10, h * sy - 3.5, w * .90, h * sy - 3.5);
    for (const bx of [.16, .84]) {
      circ(c, w * bx, h * sy, 5.5); c.fillStyle = '#26332f'; c.fill();
      circ(c, w * bx - 1.8, h * sy - 1.8, 1.8); c.fillStyle = 'rgba(255,255,255,0.7)'; c.fill();
    }
  }
  // plump seat cushion with piping and corner creases
  c.fillStyle = 'rgba(0,0,0,0.25)'; rr(c, w * .48 + 3, h * .14 + 6, w * .42, h * .26, 18); c.fill();
  c.fillStyle = grad(c, w * .48, h * .13, w * .42, h * .28, shade(variant ? '#2f8f83' : '#e07856', 1.16), variant ? '#2f8f83' : '#e07856');
  rr(c, w * .48, h * .14, w * .42, h * .26, 18); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.20)'; ell(c, w * .63, h * .20, w * .11, h * .045); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.48)'; c.lineWidth = 3.5;
  rr(c, w * .52, h * .165, w * .34, h * .21, 14); c.stroke();
  c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 2.5; c.lineCap = 'round';
  line(c, w * .53, h * .175, w * .58, h * .21); line(c, w * .85, h * .175, w * .80, h * .21);
  line(c, w * .53, h * .365, w * .58, h * .33); line(c, w * .85, h * .365, w * .80, h * .33);
}
function chairSideSprite(c, w, h, color) {
  // profile facing east
  seatShadow(c, w * .5, h * .985, w * .44, h * .035, .20);
  // three visible spokes only (the far pair hides behind the near ones
  // in profile), each ending in a clear twin-wheel caster with a fork
  for (const [ex, ey, tone] of [[w * .16, h * .955, '#2c3038'], [w * .46, h * .97, '#3a3f4a'], [w * .78, h * .955, '#3a3f4a']]) {
    c.strokeStyle = tone; c.lineWidth = 10; c.lineCap = 'round';
    line(c, w * .46, h * .85, ex, ey - 6);
    c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 3;
    line(c, w * .46, h * .845, ex, ey - 9);
    c.fillStyle = '#565d6a'; rr(c, ex - 3, ey - 12, 6, 10, 3); c.fill(); // caster fork stem
    c.fillStyle = '#22262f';
    ell(c, ex - 5.5, ey + 2, 6, 8); c.fill(); ell(c, ex + 5.5, ey + 2, 6, 8); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.38)';
    ell(c, ex - 7.5, ey - 1, 2.2, 3.2); c.fill(); ell(c, ex + 3.5, ey - 1, 2.2, 3.2); c.fill();
    circ(c, ex, ey + 2, 2.4); c.fillStyle = '#8b95a3'; c.fill(); // axle cap
  }
  // gas lift with chrome piston
  c.fillStyle = '#3a3f4a'; rr(c, w * .42, h * .72, 15, h * .14, 6); c.fill();
  c.fillStyle = grad(c, w * .42, h * .66, 15, h * .09, '#c8cfd8', '#8b95a3');
  rr(c, w * .435, h * .66, 11, h * .09, 5); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.55)'; rr(c, w * .445, h * .665, 3, h * .08, 1.5); c.fill();
  // backrest on the west side, slightly reclined: frame + mesh panel
  c.save(); c.translate(w * .24, h * .38); c.rotate(-0.07);
  c.fillStyle = shade(color, 0.72); rr(c, -w * .17, -h * .34, w * .34, h * .62, w * .16); c.fill();
  c.fillStyle = grad(c, 0, -h * .36, w, h * .66, shade(color, 1.13), color);
  rr(c, -w * .15, -h * .36, w * .32, h * .62, w * .15); c.fill();
  c.save(); rr(c, -w * .095, -h * .295, w * .21, h * .47, w * .10); c.clip();
  c.fillStyle = shade(color, 0.98); c.fillRect(-w * .10, -h * .30, w * .22, h * .48);
  c.strokeStyle = 'rgba(0,0,0,0.13)'; c.lineWidth = 2;
  for (let i = -5; i <= 5; i++) {
    line(c, i * w * .04 - h * .16, -h * .30, i * w * .04 + h * .16, h * .18);
    line(c, i * w * .04 + h * .16, -h * .30, i * w * .04 - h * .16, h * .18);
  }
  c.fillStyle = 'rgba(255,255,255,0.15)'; ell(c, -w * .03, -h * .18, w * .07, h * .11, -.4); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.14)'; ell(c, 0, h * .13, w * .10, h * .055); c.fill(); // lumbar AO
  c.restore();
  c.strokeStyle = shade(color, 0.80); c.lineWidth = 4.5;
  rr(c, -w * .095, -h * .295, w * .21, h * .47, w * .10); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.40)'; c.lineWidth = 3; c.setLineDash([7, 6]);
  line(c, w * .075, -h * .26, w * .075, h * .14); c.setLineDash([]);
  // headrest on a post
  c.strokeStyle = '#3a3f4a'; c.lineWidth = 6; c.lineCap = 'round';
  line(c, 0, -h * .34, 0, -h * .36);
  c.fillStyle = shade(color, 0.84); rr(c, -w * .13, -h * .372, w * .26, h * .072, 13); c.fill();
  c.fillStyle = grad(c, 0, -h * .38, w, h * .08, shade(color, 1.14), shade(color, 0.96));
  rr(c, -w * .13, -h * .378, w * .26, h * .072, 13); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 3;
  rr(c, -w * .095, -h * .364, w * .19, h * .044, 9); c.stroke();
  c.restore();
  // seat reaching east: crown, piping, waterfall front, weave
  c.fillStyle = shade(color, 0.76); ell(c, w * .58, h * .70, w * .34, h * .085); c.fill();
  c.fillStyle = grad(c, 0, h * .52, w, h * .22, shade(color, 1.16), color);
  ell(c, w * .58, h * .665, w * .34, h * .09); c.fill();
  c.save(); ell(c, w * .58, h * .665, w * .34, h * .09); c.clip();
  const R = rng(283);
  for (let i = 0; i < 90; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.10)' : 'rgba(0,0,0,0.08)';
    c.fillRect(w * (.28 + R() * .60), h * (.59 + R() * .15), 3, 2);
  }
  c.fillStyle = 'rgba(255,255,255,0.20)'; ell(c, w * .50, h * .632, w * .15, h * .028); c.fill();
  c.restore();
  c.strokeStyle = 'rgba(255,255,255,0.34)'; c.lineWidth = 3.5;
  ell(c, w * .58, h * .665, w * .275, h * .066); c.stroke();
  c.strokeStyle = 'rgba(0,0,0,0.16)'; c.lineWidth = 4;
  c.beginPath(); c.ellipse(w * .58, h * .678, w * .33, h * .086, 0, Math.PI * .1, Math.PI * .7); c.stroke();
  // near armrest: post and padded top
  c.strokeStyle = '#3a3f4a'; c.lineWidth = 10; c.lineCap = 'round';
  line(c, w * .78, h * .66, w * .78, h * .50);
  c.fillStyle = '#2c3038'; rr(c, w * .52, h * .472, w * .40, 15, 7); c.fill();
  c.fillStyle = grad(c, 0, h * .46, w, 16, '#4a515f', '#343b47');
  rr(c, w * .52, h * .465, w * .40, 15, 7); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.28)'; rr(c, w * .545, h * .468, w * .35, 4, 2); c.fill();
}
function deskBackSprite(c, w, h, variant) {
  // desk seen from behind: monitor back to the viewer, user sits north
  const topY = h * 0.34, topH = h * 0.40;
  seatShadow(c, w * .5, h * .975, w * .46, h * .045, .20);
  for (const lx of [w * .06, w * .94 - 16]) {
    c.fillStyle = grad(c, lx, topY + topH, 16, h, '#7c522e', '#5a3d24');
    c.beginPath(); c.moveTo(lx, topY + topH - 8); c.lineTo(lx + 16, topY + topH - 8);
    c.lineTo(lx + 13.5, h - 2); c.lineTo(lx + 2.5, h - 2); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(60,36,18,0.45)'; c.lineWidth = 2;
    line(c, lx + 5, topY + topH + 4, lx + 6, h - 8); line(c, lx + 11, topY + topH + 4, lx + 10.5, h - 8);
    c.fillStyle = 'rgba(255,230,190,0.35)'; c.fillRect(lx + 1.5, topY + topH - 6, 2.5, h - topY - topH - 4);
  }
  // drawer pedestal on the west side (mirrored from the front view)
  c.fillStyle = '#6e4a2c'; rr(c, w * .06, topY + topH - 4, w * .18, h * .30, 8); c.fill();
  for (let i = 0; i < 2; i++) {
    const dy = topY + topH + h * (.015 + i * .145);
    c.fillStyle = grad(c, 0, dy, w, h * .13, '#96693f', '#7c522e');
    rr(c, w * .075, dy, w * .15, h * .125, 6); c.fill();
    c.strokeStyle = 'rgba(70,44,22,0.5)'; c.lineWidth = 2; rr(c, w * .075, dy, w * .15, h * .125, 6); c.stroke();
    c.fillStyle = '#3a2c1c'; rr(c, w * .125, dy + h * .052, w * .05, 6, 3); c.fill();
    c.fillStyle = 'rgba(255,230,190,0.5)'; rr(c, w * .125, dy + h * .052, w * .05, 2.2, 1); c.fill();
  }
  // desktop: thick front edge under a grained top
  c.fillStyle = '#6e4a2c'; rr(c, 4, topY + 13, w - 8, topH, 16); c.fill();
  c.strokeStyle = 'rgba(50,30,14,0.35)'; c.lineWidth = 2.5;
  for (let i = 0; i < 3; i++) line(c, 20, topY + topH + 4 + i * 5, w - 20, topY + topH + 4 + i * 5);
  c.fillStyle = grad(c, 0, topY, w, topH, '#eec493', '#d69c5c');
  rr(c, 4, topY, w - 8, topH, 16); c.fill();
  c.save(); rr(c, 4, topY, w - 8, topH, 16); c.clip();
  const R = rng(43 + variant);
  for (let i = 0; i < 8; i++) {
    const gy = topY + 8 + i * (topH - 16) / 7, amp = 2 + R() * 3;
    c.strokeStyle = i % 3 ? 'rgba(150,98,50,0.28)' : 'rgba(120,74,36,0.38)'; c.lineWidth = i % 3 ? 2 : 3;
    c.beginPath(); c.moveTo(8, gy);
    for (let px = 8; px <= w - 8; px += w / 6) c.quadraticCurveTo(px + w / 12, gy + (R() - .5) * amp * 2, px + w / 6, gy + (R() - .5) * amp);
    c.stroke();
  }
  c.fillStyle = 'rgba(255,246,222,0.20)'; c.fillRect(4, topY, w - 8, 7);
  c.restore();
  c.strokeStyle = 'rgba(255,240,210,0.55)'; c.lineWidth = 3;
  rr(c, 7, topY + 3, w - 14, topH - 6, 14); c.stroke();
  // monitor back panel: vents, logo, stand, cable dropping to the desk
  const mx = w * (variant ? .34 : .44), mw = w * .40;
  seatShadow(c, mx + mw / 2, mw * .865, mw * .30, mw * .05, .20);
  c.fillStyle = '#2c3038';
  c.beginPath(); c.moveTo(mx + mw * .445, mw * .62); c.lineTo(mx + mw * .555, mw * .62);
  c.lineTo(mx + mw * .575, mw * .80); c.lineTo(mx + mw * .425, mw * .80); c.closePath(); c.fill();
  c.fillStyle = '#22262f'; ell(c, mx + mw / 2, mw * .845, mw * .265, mw * .052); c.fill();
  c.fillStyle = grad(c, mx, mw * .78, mw, mw * .1, '#4a515f', '#31363f');
  ell(c, mx + mw / 2, mw * .83, mw * .26, mw * .052); c.fill();
  c.fillStyle = '#191d24'; rr(c, mx, 3, mw, mw * .66, 10); c.fill();
  c.fillStyle = grad(c, mx, 0, mw, mw * .66, '#454c5a', '#2c3038');
  rr(c, mx, 0, mw, mw * .66, 10); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.20)'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(mx + 10, 2.5); c.lineTo(mx + mw - 10, 2.5); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.16)'; c.lineWidth = 3.5;
  rr(c, mx + 10, 10, mw - 20, mw * .66 - 20, 8); c.stroke();
  c.fillStyle = 'rgba(0,0,0,0.35)'; // vent slots along the top of the shell
  for (let i = 0; i < 6; i++) rr(c, mx + mw * (.16 + i * .115), 14, mw * .07, 5, 2.5), c.fill();
  circ(c, mx + mw / 2, mw * .30, 15); c.fillStyle = variant ? '#e07856' : '#2f8f83'; c.fill();
  circ(c, mx + mw / 2, mw * .30, 15); c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 2.5; c.stroke();
  circ(c, mx + mw / 2 - 4, mw * .30 - 4, 5); c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
  c.fillStyle = 'rgba(255,255,255,0.30)'; rr(c, mx + mw * .38, mw * .47, mw * .24, 6, 3); c.fill(); // model label
  c.strokeStyle = '#22262f'; c.lineWidth = 6; c.lineCap = 'round';
  c.beginPath(); c.moveTo(mx + mw * .30, mw * .64);
  c.quadraticCurveTo(mx + mw * .18, topY + topH * .5, mx + mw * .34, topY + topH * .86); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.22)'; c.lineWidth = 2;
  c.beginPath(); c.moveTo(mx + mw * .30 - 2, mw * .64);
  c.quadraticCurveTo(mx + mw * .18 - 2, topY + topH * .5, mx + mw * .34 - 2, topY + topH * .86); c.stroke();
  // sticky notes on the monitor back, with shadows and curled feet
  for (let i = 0; i < 2; i++) {
    c.save(); c.translate(mx + 26 + i * 44, mw * .52); c.rotate(i ? 0.14 : -0.10);
    c.fillStyle = 'rgba(10,10,14,0.35)'; rr(c, -14, -12, 32, 32, 4); c.fill();
    c.fillStyle = grad(c, 0, -16, 32, 32, i ? '#ffb3c2' : '#ffda85', i ? '#ff9db0' : '#ffd166');
    rr(c, -16, -16, 32, 32, 4); c.fill();
    c.fillStyle = 'rgba(90,70,40,0.55)';
    c.fillRect(-10, -7, 20, 4.5); c.fillRect(-10, 1, 14, 4.5);
    c.fillStyle = 'rgba(255,255,255,0.45)';
    c.beginPath(); c.moveTo(5, 16); c.lineTo(16, 16); c.lineTo(16, 5); c.closePath(); c.fill();
    c.restore();
  }
  // keyboard edge peeking from behind the monitor, keys visible
  const kx = w * .34, ky = topY + topH * .10, kw = w * .32, kh = topH * .20;
  c.fillStyle = 'rgba(40,26,14,0.25)'; rr(c, kx + 2, ky + 4, kw, kh, 7); c.fill();
  c.fillStyle = grad(c, 0, ky, w, kh, '#f4efe4', '#ddd5c4'); rr(c, kx, ky, kw, kh, 7); c.fill();
  for (let r2 = 0; r2 < 2; r2++) for (let i = 0; i < 10; i++) {
    const px = kx + 6 + i * (kw - 12) / 10, py = ky + 3 + r2 * (kh - 6) / 3;
    c.fillStyle = '#fdfaf2'; rr(c, px, py, (kw - 12) / 10 - 3, (kh - 6) / 3 - 1.8, 2); c.fill();
  }
  c.fillStyle = '#fdfaf2'; rr(c, kx + kw * .28, ky + 3 + 2 * (kh - 6) / 3, kw * .44, (kh - 6) / 3 - 1.8, 3); c.fill();
  // mug with handle and coffee
  c.strokeStyle = variant ? '#2f8f83' : '#e07856'; c.lineWidth = 6;
  c.beginPath(); c.arc(w * .10 + 30, topY + topH * .42 + 15, 10, -1.2, 1.2); c.stroke();
  c.fillStyle = grad(c, w * .10, topY, 26, topH, shade(variant ? '#2f8f83' : '#e07856', 1.12), variant ? '#2f8f83' : '#e07856');
  rr(c, w * .10, topY + topH * .42, 26, 30, 6); c.fill();
  ell(c, w * .10 + 13, topY + topH * .42 + 2, 13, 5); c.fillStyle = '#5a3a22'; c.fill();
  ell(c, w * .10 + 10, topY + topH * .42 + 1.5, 6, 2.4); c.fillStyle = 'rgba(232,181,126,0.8)'; c.fill();
  c.fillStyle = 'rgba(255,255,255,0.4)'; rr(c, w * .10 + 4, topY + topH * .42 + 8, 4.5, 17, 2); c.fill();
  // plant pulled fully inside the sprite (was clipped at the east edge)
  const px2 = w * .795;
  c.fillStyle = grad(c, px2, topY, 34, topH, '#d97e57', '#b85738');
  c.beginPath(); c.moveTo(px2, topY + topH * .30); c.lineTo(px2 + 34, topY + topH * .30);
  c.lineTo(px2 + 29, topY + topH * .30 + 28); c.lineTo(px2 + 5, topY + topH * .30 + 28); c.closePath(); c.fill();
  c.fillStyle = '#c96a45'; rr(c, px2 - 2, topY + topH * .30 - 6, 38, 9, 4); c.fill();
  ell(c, px2 + 17, topY + topH * .30 - 5, 16, 4); c.fillStyle = '#4a3220'; c.fill();
  for (let i = -2; i <= 2; i++) {
    ell(c, px2 + 17 + i * 8, topY + topH * .30 - 12 - (2 - Math.abs(i)) * 6, 7.5, 15, i * .38);
    c.fillStyle = ['#2f8a58', '#3e9e6a', '#57b57e', '#3e9e6a', '#2f8a58'][i + 2]; c.fill();
    ell(c, px2 + 17 + i * 8 - 2, topY + topH * .30 - 16 - (2 - Math.abs(i)) * 6, 3, 7.5, i * .38);
    c.fillStyle = 'rgba(255,255,255,0.30)'; c.fill();
  }
  // papers with shadow and ruled lines
  c.save(); c.translate(w * .70, topY + topH * .62); c.rotate(0.14);
  c.fillStyle = 'rgba(40,26,14,0.22)'; rr(c, -w * .08 + 3, -topH * .18 + 4, w * .16, topH * .38, 4); c.fill();
  c.fillStyle = '#fdfaf2'; rr(c, -w * .08, -topH * .18, w * .16, topH * .38, 4); c.fill();
  c.fillStyle = '#2f8f83'; c.fillRect(-w * .06, -topH * .145, w * .055, 5.5);
  c.fillStyle = 'rgba(100,110,130,0.55)';
  for (let i = 0; i < 4; i++) c.fillRect(-w * .06, -topH * .10 + i * 11, w * (.11 - (i % 2) * .025), 5);
  c.restore();
}

// Wrapped fibre / mineral flecks for floor tiles. A fleck crossing the
// right or bottom edge is redrawn on the opposite edge, so the repeat
// has no cut marks. Short horizontal dashes read as pile or grain.
function floorAO(c, w, h, seed, n, light, dark, size = 3) {
  const R = rng(seed);
  for (let i = 0; i < n; i++) {
    const x = R() * w, y = R() * h, s = size * (0.7 + R() * 0.7);
    c.fillStyle = R() > 0.5 ? light : dark;
    const xs = x > w - s ? [x, x - w] : [x];
    const ys = y > h - s ? [y, y - h] : [y];
    for (const px of xs) for (const py of ys) c.fillRect(px, py, s, s * 0.45);
  }
}

function metalSheen(c, x, y, w, h, base) {
  const g = c.createLinearGradient(x, y, x + w, y);
  g.addColorStop(0, shade(base, 0.72));
  g.addColorStop(0.28, shade(base, 1.18));
  g.addColorStop(0.5, shade(base, 1.38));
  g.addColorStop(0.74, shade(base, 0.95));
  g.addColorStop(1, shade(base, 0.66));
  return g;
}

function leafCluster(c, x, y, len, ang, cols, R, wid) {
  // A natural sprig: curved stem with alternating leaf pairs that shrink
  // toward a terminal leaf. len is the stem length; the terminal leaf
  // reaches ~0.3*len beyond it. cols = leaf palette, wid = leaf width.
  const bend = (R() - .5) * len * .22;
  const dx = Math.sin(ang), dy = -Math.cos(ang), px = Math.cos(ang), py = Math.sin(ang);
  const pt = (t) => [x + dx * len * t + px * bend * Math.sin(Math.PI * t),
                     y + dy * len * t + py * bend * Math.sin(Math.PI * t)];
  c.strokeStyle = 'rgba(66,96,54,0.9)'; c.lineWidth = Math.max(2, len * .022); c.lineCap = 'round';
  const [mx, my] = pt(.5), [tx, ty] = pt(1);
  c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(mx, my, tx, ty); c.stroke();
  [.22, .42, .62, .80].forEach((t, i) => {
    const [nx, ny] = pt(t);
    const ll = len * (.34 - .045 * i) * (0.9 + R() * .25);
    for (const s of [-1, 1]) {
      if (i === 3 && s > 0 && R() < .4) continue; // asymmetry at the tip
      leafShape(c, nx, ny, ll, (wid || ll * .30) * (0.85 + R() * .4),
        ang + s * (0.72 + R() * .35) + (R() - .5) * .15,
        cols[(R() * cols.length) | 0], (R() - .5) * .35, i >= 2);
    }
  });
  leafShape(c, tx, ty, len * .30, wid || len * .09, ang + (R() - .5) * .3,
    cols[(R() * cols.length) | 0], (R() - .5) * .3, true);
}

function seatShadow(c, x, y, rx, ry, a = 0.20) {
  const g = c.createRadialGradient(x, y, Math.min(rx, ry) * .2, x, y, Math.max(rx, ry));
  g.addColorStop(0, `rgba(46,32,20,${a})`); g.addColorStop(.72, `rgba(46,32,20,${a * .55})`); g.addColorStop(1, 'rgba(46,32,20,0)');
  c.save(); c.translate(x, y); c.scale(1, ry / rx); c.translate(-x, -y);
  c.fillStyle = g; circ(c, x, y, rx); c.fill(); c.restore();
}

function glassSheen(c, x, y, w, h, a) {
  const alpha = a == null ? 0.16 : a;
  c.save(); rr(c, x, y, w, h, Math.min(14, w * 0.06, h * 0.06)); c.clip();
  c.fillStyle = 'rgba(255,255,255,' + alpha + ')';
  c.beginPath();
  c.moveTo(x + w * 0.30, y - 4); c.lineTo(x + w * 0.52, y - 4);
  c.lineTo(x + w * 0.26, y + h + 4); c.lineTo(x + w * 0.08, y + h + 4);
  c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,' + (alpha * 0.55) + ')';
  c.beginPath();
  c.moveTo(x + w * 0.60, y - 4); c.lineTo(x + w * 0.68, y - 4);
  c.lineTo(x + w * 0.42, y + h + 4); c.lineTo(x + w * 0.35, y + h + 4);
  c.closePath(); c.fill();
  c.restore();
}

export function buildAtlas() {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE; canvas.height = SIZE;
  const c = canvas.getContext('2d');
  const regions = {};
  const pending = [];
  function add(name, w, h, paint) { pending.push({ name, w: Math.round(w * PAINT_SCALE), h: Math.round(h * PAINT_SCALE), paint, pw: w, ph: h }); }
  function pack() {
    // Maximal-rectangles packing (best short side fit, largest perimeter
    // first) with backfill into leftover gaps. The old shelf packer ended
    // at 2037/2048px before the lobby set was added, so no new sprite fit
    // at any size; this packs the same regions contract (name/u0..v1/
    // w/h/aspect) into the gaps shelves wasted. Deterministic.
    pending.sort((a, b) => (b.w + b.h) - (a.w + a.h));
    let free = [{ x: PAD, y: PAD, w: SIZE - 2 * PAD, h: SIZE - 2 * PAD }];
    for (const it of pending) {
      const w = it.w, h = it.h, fw = w + PAD, fh = h + PAD;
      let best = -1, bestScore = Infinity;
      for (let i = 0; i < free.length; i++) {
        const f = free[i];
        if (fw <= f.w && fh <= f.h) {
          const score = Math.min(f.w - fw, f.h - fh);
          if (score < bestScore) { bestScore = score; best = i; }
        }
      }
      if (best < 0)
        throw new Error('atlas overflow at sprite ' + it.name);
      const x = free[best].x, y = free[best].y;
      // split every free rect the placed footprint (sprite + PAD) cuts
      const split = [];
      for (const f of free) {
        if (x >= f.x + f.w || x + fw <= f.x || y >= f.y + f.h || y + fh <= f.y) {
          split.push(f); continue;
        }
        if (x > f.x) split.push({ x: f.x, y: f.y, w: x - f.x, h: f.h });
        if (x + fw < f.x + f.w) split.push({ x: x + fw, y: f.y, w: f.x + f.w - x - fw, h: f.h });
        if (y > f.y) split.push({ x: f.x, y: f.y, w: f.w, h: y - f.y });
        if (y + fh < f.y + f.h) split.push({ x: f.x, y: y + fh, w: f.w, h: f.y + f.h - y - fh });
      }
      // prune rects contained in another (or duplicated)
      free = split.filter((r, i) => r.w > 0 && r.h > 0 && !split.some((q, j) =>
        j !== i && r.x >= q.x && r.y >= q.y && r.x + r.w <= q.x + q.w && r.y + r.h <= q.y + q.h &&
        (j < i || r.x !== q.x || r.y !== q.y || r.w !== q.w || r.h !== q.h)));
      c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, w, h); c.clip(); c.scale(PAINT_SCALE, PAINT_SCALE);
      it.paint(c, it.pw, it.ph);
      c.restore();
      // No self-drawImage edge extrusion: it forces a full-canvas raster
      // flush per sprite (25s on a slow CPU). Padding + inset UVs suffice
      // because the texture uses LINEAR without mipmaps.
      regions[it.name] = {
        name: it.name,
        u0: (x + 0.5) / SIZE, v0: (y + 0.5) / SIZE,
        u1: (x + w - 0.5) / SIZE, v1: (y + h - 0.5) / SIZE,
        w, h, aspect: h / w,
      };
    }
  }

  // floors first (big tiles)
  add('floor_wood', 192, 192, (g, w, h) => woodFloor(g, w, h, '#c99a63', 'rgba(110,66,30,0.26)', 11));
  add('floor_lobby', 192, 192, marbleFloor); // cream marble, gold inlay
  add('floor_carpet', 192, 192, (g, w, h) => carpet(g, w, h, '#5d6d84', 7));
  add('floor_meeting', 192, 192, meetingFloor);
  add('floor_cafe', 192, 192, cafeTile);
  add('floor_focus', 192, 192, (g, w, h) => carpet(g, w, h, '#7d7296', 19));
  add('floor_stone', 192, 192, stoneFloor);
  add('floor_focus2', 192, 192, (g, w, h) => carpet(g, w, h, '#6f8577', 37));
  // v2 floors for the new zones (library, game room, terrace, lounge, studio)
  add('floor_grass', 192, 192, grassFloor);
    add('floor_terrace', 192, 192, deckFloor); // terrace decking (renderer name)
  add('floor_library', 192, 192, herringboneFloor);
  add('floor_game', 192, 192, gameFloor);
  add('floor_lounge', 192, 192, loungeFloor);
  add('floor_studio', 192, 192, studioFloor);
  // Zone floors the renderer names but the atlas lacked (it fell back to
  // carpet/wood, blurring room identity): open-work slate, cafe-nook
  // walnut, focus-C dusty rose. All calm, low-texture.
  add('floor_work', 192, 192, workFloor);
  add('floor_cafe_nook', 192, 192, (g, w, h) => woodFloor(g, w, h, '#b98a5e', 'rgba(100,62,30,0.26)', 67, 64));
  add('floor_focus3', 192, 192, (g, w, h) => carpet(g, w, h, '#96707e', 71));

  // furniture
  add('desk', 320, 234, (g, w, h) => deskSprite(g, w, h, 0));
  add('desk2', 320, 234, (g, w, h) => deskSprite(g, w, h, 1));
  add('chair', 168, 222, (g, w, h) => chairSprite(g, w, h, '#3f7d8c'));
  add('chair2', 168, 222, (g, w, h) => chairSprite(g, w, h, '#c98a3c'));
  add('chair_front', 168, 222, (g, w, h) => chairFrontSprite(g, w, h, '#3f7d8c'));
  add('chair_front2', 168, 222, (g, w, h) => chairFrontSprite(g, w, h, '#c98a3c'));
  add('plant', 168, 242, (g, w, h) => plantSprite(g, w, h, 0));
  add('plant2', 168, 242, (g, w, h) => plantSprite(g, w, h, 1));
  add('sofa', 336, 204, (g, w, h) => sofaSprite(g, w, h, '#2f7d74', '#e07856'));
  add('sofa2', 336, 204, (g, w, h) => sofaSprite(g, w, h, '#b8577a', '#2f8f83'));
  add('armchair', 224, 238, (g, w, h) => armchair(g, w, h, '#2f7d74'));
  add('meeting_table', 448, 280, meetingTable);
  add('whiteboard', 384, 240, whiteboardSprite);
  add('notice', 320, 246, (g, w, h) => { noticeSprite(g, w, h); noticeExtras(g, w, h); });
  add('coffee', 224, 280, (g, w, h) => { coffeeSprite(g, w, h); coffeeExtras(g, w, h); });
  add('bookshelf', 272, 272, bookshelfSprite);
  add('lamp', 160, 320, lampSprite);
  add('counter', 448, 248, (g, w, h) => { counterSprite(g, w, h); counterExtras(g, w, h); });
  add('stool', 152, 180, (g, w, h) => stoolSprite(g, w, h, '#c96a45'));
  add('stool2', 152, 180, (g, w, h) => stoolSprite(g, w, h, '#2f8f83'));
  add('partition', 288, 240, partitionSprite);
  add('window', 336, 280, windowSprite);
  add('round_table', 288, 230, roundTable);
  add('rug', 320, 240, (g, w, h) => rugSprite(g, w, h, '#7e2a35', '#e8c987'));
  add('rug2', 320, 240, (g, w, h) => rugSprite(g, w, h, '#1e4d5c', '#e8c987'));
  // Per-room rugs (renderer picks by zone; mapping in the report).
  // Deep bases so every rug contrasts clearly with its room floor.
  add('rug_lobby', 256, 192, rugLobbySprite); // emerald, cream/gold border
  add('rug_library', 256, 192, (g, w, h) => rugSprite(g, w, h, '#24513f', '#e8c987'));
  add('rug_lounge', 256, 192, (g, w, h) => rugSprite(g, w, h, '#6e3a2a', '#f0d9a8'));
  add('rug_meeting', 256, 192, (g, w, h) => rugSprite(g, w, h, '#8c5a2b', '#f4e3c2'));
  add('rug_cafe', 256, 192, (g, w, h) => rugSprite(g, w, h, '#8c3535', '#f4e3c2'));
  add('rug_game', 256, 192, (g, w, h) => rugSprite(g, w, h, '#2c3a6b', '#e8a2c0'));
  add('rug_studio', 256, 192, (g, w, h) => rugSprite(g, w, h, '#3f5f5f', '#bfe3da'));
  add('rug_focus', 256, 192, (g, w, h) => rugSprite(g, w, h, '#5d5480', '#e6ddf5'));
  add('door_mat', 260, 100, (g, w, h) => doorMat(g, w, h, false));
  add('door_mat_v', 100, 260, (g, w, h) => doorMat(g, w, h, true));
  add('wall_front', 192, 192, wallFront);
  add('wall_top', 192, 72, wallTop);

  // v2 object types 17..34 (region name = type name; numbered variants
  // follow the v1 desk/desk2 convention so the renderer can hash-pick)
  add('tree', 288, 360, (g, w, h) => treeSprite(g, w, h, 0));        // 17
  add('tree2', 288, 360, (g, w, h) => treeSprite(g, w, h, 1));
  add('tree3', 264, 370, (g, w, h) => treeSprite(g, w, h, 2));
  add('pond', 384, 256, pondSprite);                                  // 18
  add('bench', 384, 224, (g, w, h) => benchSprite(g, w, h, 0));       // 19
  add('bench2', 384, 224, (g, w, h) => benchSprite(g, w, h, 1));
  add('arcade', 256, 384, (g, w, h) => arcadeSprite(g, w, h, 0));     // 20
  add('arcade2', 256, 384, (g, w, h) => arcadeSprite(g, w, h, 1));
  add('game_table', 384, 260, gameTableSprite);                       // 21
  add('piano', 384, 302, pianoSprite);                                // 22
  add('fountain', 336, 322, fountainSprite);                          // 23
  // 24 window: 'window' above (enriched) + arched variant
  add('window2', 280, 266, windowArchSprite);
  add('fireplace', 352, 296, fireplaceSprite);                        // 25
  add('beanbag', 272, 224, (g, w, h) => beanbagSprite(g, w, h, 0));   // 26
  add('beanbag2', 272, 224, (g, w, h) => beanbagSprite(g, w, h, 1));
  add('beanbag3', 272, 224, (g, w, h) => beanbagSprite(g, w, h, 2));
  add('pingpong', 448, 266, pingpongSprite);                          // 27
  add('umbrella', 352, 324, (g, w, h) => umbrellaSprite(g, w, h, 0)); // 28
  add('umbrella2', 352, 324, (g, w, h) => umbrellaSprite(g, w, h, 1));
  add('flowerbed', 352, 226, (g, w, h) => flowerbedSprite(g, w, h, 0));  // 29
  add('flowerbed2', 352, 226, (g, w, h) => flowerbedSprite(g, w, h, 1));
  add('taskboard', 384, 260, taskboardSprite);                        // 30
  add('calendar', 272, 313, calendarSprite);                          // 31
  add('plant_large', 288, 356, plantLargeSprite);                     // 32
  add('rug_round', 336, 255, (g, w, h) => rugRoundSprite(g, w, h, 0));   // 33
  add('rug_round2', 336, 255, (g, w, h) => rugRoundSprite(g, w, h, 1));
  add('path_stone', 256, 205, pathStoneSprite);                       // 34
  // wall decor
  add('wall_clock', 224, 248, wallClockSprite);

  // Lobby (zone 0) garden-atrium variants. Painted at 70% of the size of
  // the sprite they replace in the lobby (same aspect): the atlas was
  // already ~81% full and the full-size set (another ~11.5%) cannot pack
  // into 2048px even with maximal-rectangles packing.
  add('sofa_lobby', 269, 163, (g, w, h) => sofaSprite(g, w, h, '#b85638', '#f4e3c2'));
  add('armchair_lobby', 157, 167, (g, w, h) => armchair(g, w, h, '#efe3cc', '#b85638', '#b8863c', '#e3d3ae'));
  add('round_table_lobby', 202, 161, marbleRoundTable);
  add('counter_lobby', 358, 199, welcomeDesk);
  add('bench_lobby', 269, 157, benchLobby);
  add('lamp_lobby', 112, 224, (g, w, h) => lampSprite(g, w, h,
    { metal: '#b8863c', base: '#8a6528', shadeTop: '#ffe3ae', shadeBot: '#eaa94e', big: true }));
  add('plant_lobby', 118, 169, (g, w, h) => plantSprite(g, w, h, 0, '#b8863c'));
  add('plant_large_lobby', 235, 291, (g, w, h) => plantLargeSprite(g, w, h, '#a87c34'));
  add('fountain_lobby', 269, 258, (g, w, h) => fountainSprite(g, w, h, true));
  add('rug_round_lobby', 280, 213, (g, w, h) => rugRoundSprite(g, w, h, 0, '#14532d', '#d4af5f'));
  add('window_arch_lobby', 235, 224, (g, w, h) => windowArchSprite(g, w, h,
    { gold: true, curtain: '#14532d', curtain2: '#1a6b3c' }));

  // Seat orientation views + desk back + workspace rug (rooms wave).
  // Painted at ~70% like the lobby set so the atlas still packs.
  add('sofa_back', 269, 163, (g, w, h) => sofaBackSprite(g, w, h, '#2f7d74', '#e07856'));
  add('sofa_back2', 269, 163, (g, w, h) => sofaBackSprite(g, w, h, '#b8577a', '#2f8f83'));
  add('sofa_side', 150, 360, (g, w, h) => sofaSideSprite(g, w, h, '#2f7d74', '#e07856'));
  add('sofa_side2', 150, 360, (g, w, h) => sofaSideSprite(g, w, h, '#b8577a', '#2f8f83'));
  add('armchair_back', 157, 167, (g, w, h) => armchairBackSprite(g, w, h, '#2f7d74', '#e07856'));
  add('armchair_side', 157, 167, (g, w, h) => armchairSideSprite(g, w, h, '#2f7d74', '#e07856'));
  add('bench_back', 269, 157, (g, w, h) => benchBackSprite(g, w, h, 0));
  add('bench_side', 130, 300, (g, w, h) => benchSideSprite(g, w, h, 0));
  add('chair_side', 118, 155, (g, w, h) => chairSideSprite(g, w, h, '#3f7d8c'));
  add('chair_side2', 118, 155, (g, w, h) => chairSideSprite(g, w, h, '#c98a3c'));
  add('desk_back', 224, 164, (g, w, h) => deskBackSprite(g, w, h, 0));
  add('desk_back2', 224, 164, (g, w, h) => deskBackSprite(g, w, h, 1));
  add('sofa_back_lobby', 269, 163, (g, w, h) => sofaBackSprite(g, w, h, '#b85638', '#f4e3c2'));
  add('armchair_back_lobby', 157, 167, (g, w, h) => armchairBackSprite(g, w, h, '#efe3cc', '#b85638', '#b8863c'));
  add('armchair_side_lobby', 157, 167, (g, w, h) => armchairSideSprite(g, w, h, '#efe3cc', '#b85638', '#b8863c'));
  add('rug_work', 256, 192, (g, w, h) => rugSprite(g, w, h, '#274156', '#a8c8e0'));

  // avatars
  for (let i = 0; i < 8; i++)
    for (let d = 0; d < 4; d++)
      add(`avatar${i}_${d}`, 144, 184, (g, w, h) => avatarSprite(g, w, h, MODELS[i], d));



  for (let d = 0; d < 4; d++)
    add('grandma_' + d, 144, 184, (g, w, h) => grandmaSprite(g, w, h, d));
  add('broom', 96, 192, broomSprite);
  add('duster', 96, 144, dusterSprite);

  // animated pond koi (4 colours x 2 tail frames)
  const KOI_COLS = [['#f08a4b', '#fdfaf2'], ['#fdfaf2', '#e2543e'],
    ['#e2543e', '#fdfaf2'], ['#f5c04e', '#f08a4b']];
  KOI_COLS.forEach(([b, p2], i) => {
    add('koi' + i + 'a', 128, 72, (g, w, h) => koiSprite(g, w, h, b, p2, -1));
    add('koi' + i + 'b', 128, 72, (g, w, h) => koiSprite(g, w, h, b, p2, 1));
  });

  // utility
  add('white', 32, 32, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); });
  add('disc', 96, 96, softDisc);
  add('ring', 128, 128, ringSprite);
  add('dot', 64, 64, dotSprite);
  add('rounded', 96, 96, roundedWhite);
  add('vignette', 256, 256, vignetteSprite);

  pack();
  return { canvas, regions, size: SIZE };
}
