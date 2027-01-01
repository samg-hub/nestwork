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
function woodFloor(c, w, h, base, dark, seed, plankH = 64) {
  const R = rng(seed);
  c.fillStyle = base; c.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += plankH) {
    const off = ((y / plankH) % 2) * w / 2;
    for (let x = -w / 2; x < w; x += w / 2) {
      const px = x + off;
      c.fillStyle = shade(base, 0.97 + R() * 0.06);
      c.fillRect(px, y, w / 2, plankH);
      // one faint grain line per plank: calm, low-texture floor
      c.strokeStyle = 'rgba(120,72,32,0.07)'; c.lineWidth = 2;
      const gy = y + plankH * (0.35 + R() * 0.3);
      c.beginPath(); c.moveTo(px + 6, gy);
      c.bezierCurveTo(px + w / 6, gy + (R() - .5) * 5, px + w / 3, gy + (R() - .5) * 5, px + w / 2 - 6, gy);
      c.stroke();
      c.fillStyle = 'rgba(90,52,24,0.22)'; c.fillRect(px, y, 2, plankH);
    }
    c.fillStyle = dark; c.fillRect(0, y, w, 3);
    c.fillStyle = 'rgba(255,235,200,0.12)'; c.fillRect(0, y + 3, w, 2);
  }
}
function carpet(c, w, h, base, seed, seam = 'rgba(0,0,0,0.12)') {
  const R = rng(seed);
  c.fillStyle = base; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 140; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
    c.fillRect(R() * w, R() * h, 3, 3);
  }
  c.strokeStyle = seam; c.lineWidth = 2; c.strokeRect(1, 1, w - 2, h - 2);
}
function cafeTile(c, w, h) {
  const s = w / 2;
  const cols = ['#f7ecd2', '#c96a45']; // wave100 deeper terracotta
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    c.fillStyle = cols[(i + j) % 2]; c.fillRect(i * s, j * s, s, s);
    c.fillStyle = 'rgba(255,250,235,0.16)';
    c.fillRect(i * s, j * s, s, s * 0.18);
    c.strokeStyle = 'rgba(120,70,40,0.28)'; c.lineWidth = 3;
    c.strokeRect(i * s + 9, j * s + 9, s - 18, s - 18);
    if ((i + j) % 2) { // cream diamond motif on terracotta tiles
      c.save(); c.translate(i * s + s / 2, j * s + s / 2); c.rotate(Math.PI / 4);
      c.strokeStyle = 'rgba(247,236,210,0.85)'; c.lineWidth = 4;
      c.strokeRect(-17, -17, 34, 34);
      c.fillStyle = 'rgba(247,236,210,0.9)'; c.fillRect(-5, -5, 10, 10);
      c.restore();
    }
  }
  c.strokeStyle = 'rgba(169,138,104,0.55)'; c.lineWidth = 4;
  c.strokeRect(0, 0, w, h); line(c, s, 0, s, h); line(c, 0, s, w, s);
}
function stoneFloor(c, w, h) {
  const R = rng(99);
  c.fillStyle = '#cdbfa6'; c.fillRect(0, 0, w, h);
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
    c.fillStyle = shade('#cdbfa6', 0.98 + R() * 0.04);
    c.fillRect(i * w / 2, j * h / 2, w / 2, h / 2);
  }
  c.strokeStyle = 'rgba(120,100,70,0.28)'; c.lineWidth = 3;
  c.strokeRect(0, 0, w, h); line(c, w / 2, 0, w / 2, h); line(c, 0, h / 2, w, h / 2);
}

/* ---------------- furniture ---------------- */
function monitor(c, x, y, w, hue) {
  // stand
  c.fillStyle = '#3a3f4a'; rr(c, x + w * .42, y + w * .62, w * .16, w * .18, 4); c.fill();
  ell(c, x + w / 2, y + w * .83, w * .26, w * .055); c.fill();
  // screen
  c.fillStyle = '#22262f'; rr(c, x, y, w, w * .66, 10); c.fill();
  c.fillStyle = grad(c, x, y, w, w * .66, '#3d84ad', '#24465e'); // wave100 brighter screen
  rr(c, x + 7, y + 7, w - 14, w * .66 - 14, 7); c.fill();
  c.save(); rr(c, x + 7, y + 7, w - 14, w * .66 - 14, 7); c.clip();
  c.fillStyle = hue; rr(c, x + 7, y + 7, w - 14, 16, 4); c.fill();
  const R = rng(7);
  for (let i = 0; i < 6; i++) {
    c.fillStyle = i % 3 ? 'rgba(235,250,255,0.95)' : 'rgba(255,205,110,1)';
    rr(c, x + 18 + (i % 2) * 22, y + 34 + i * (w * .075), w * (0.35 + R() * 0.4), 7, 3); c.fill();
  }
  c.fillStyle = 'rgba(255,255,255,0.10)';
  c.beginPath(); c.moveTo(x + w * .55, y); c.lineTo(x + w, y); c.lineTo(x + w * .6, y + w * .66); c.lineTo(x + w * .25, y + w * .66); c.closePath(); c.fill();
  c.restore();
}
function deskSprite(c, w, h, variant) {
  const topY = h * 0.34, topH = h * 0.40;
  // legs
  c.fillStyle = '#6e4a2c';
  rr(c, w * .06, topY + topH - 6, 16, h - topY - topH + 2, 5); c.fill();
  rr(c, w * .94 - 16, topY + topH - 6, 16, h - topY - topH + 2, 5); c.fill();
  // drawer unit
  c.fillStyle = '#8a5f38'; rr(c, w * .76, topY + topH - 4, w * .18, h * .30, 8); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.18)';
  rr(c, w * .785, topY + topH + h * .05, w * .13, 6, 3); c.fill();
  rr(c, w * .785, topY + topH + h * .17, w * .13, 6, 3); c.fill();
  // desktop (slightly trapezoidal feel via layered rounded rects)
  c.fillStyle = '#7c522e'; rr(c, 4, topY + 14, w - 8, topH, 16); c.fill(); // front edge
  c.fillStyle = grad(c, 0, topY, w, topH, '#e8b57e', '#d69c5c');
  rr(c, 4, topY, w - 8, topH, 16); c.fill();
  c.strokeStyle = 'rgba(140,90,45,0.35)'; c.lineWidth = 3;
  for (let i = 1; i < 4; i++) line(c, 14, topY + topH * i / 4, w - 14, topY + topH * i / 4);
  c.strokeStyle = 'rgba(255,240,210,0.5)'; c.lineWidth = 3;
  rr(c, 7, topY + 3, w - 14, topH - 6, 14); c.stroke();
  monitor(c, w * (variant ? .38 : .27), h * 0.0, w * .40, variant ? '#e07856' : '#2f8f83');
  // desk mat under keyboard area
  c.fillStyle = 'rgba(47,93,90,0.55)';
  rr(c, w * .30, topY + topH * .50, w * .52, topH * .42, 14); c.fill();
  c.strokeStyle = 'rgba(255,240,210,0.35)'; c.lineWidth = 3;
  rr(c, w * .315, topY + topH * .53, w * .49, topH * .36, 11); c.stroke();
  // sticky notes stuck on the monitor bezel corner
  const monX = w * (variant ? .38 : .27);
  for (let i = 0; i < 2; i++) {
    c.save(); c.translate(monX + w * .40 - 14, h * .06 + i * 40); c.rotate(i ? 0.16 : -0.10);
    c.fillStyle = i ? '#ff9db0' : '#ffd166'; rr(c, -17, -17, 34, 34, 4); c.fill();
    c.fillStyle = 'rgba(90,70,40,0.55)';
    c.fillRect(-11, -8, 22, 4.5); c.fillRect(-11, 1, 16, 4.5);
    c.restore();
  }
  // headphones resting on the desk
  c.strokeStyle = '#2c3038'; c.lineWidth = 9; c.lineCap = 'round';
  c.beginPath(); c.arc(w * .872, topY + topH * .62, 28, Math.PI * 0.95, Math.PI * 2.05); c.stroke();
  c.fillStyle = variant ? '#2f8f83' : '#e07856';
  rr(c, w * .872 - 38, topY + topH * .60, 20, 34, 9); c.fill();
  rr(c, w * .872 + 18, topY + topH * .60, 20, 34, 9); c.fill();
  // pencil cup beside the papers
  c.fillStyle = '#5b7fb8'; rr(c, w * .055, topY + topH * .52, 30, 36, 6); c.fill();
  c.strokeStyle = '#f4b942'; c.lineWidth = 6;
  line(c, w * .055 + 9, topY + topH * .52, w * .055 + 3, topY + topH * .52 - 26);
  c.strokeStyle = '#e0483e';
  line(c, w * .055 + 19, topY + topH * .52, w * .055 + 25, topY + topH * .52 - 30);
  // keyboard + mouse
  c.fillStyle = '#e9e4da'; rr(c, w * .34, topY + topH * .62, w * .32, topH * .24, 7); c.fill();
  c.fillStyle = 'rgba(90,90,100,0.5)';
  for (let r2 = 0; r2 < 3; r2++) for (let i = 0; i < 9; i++)
    c.fillRect(w * .355 + i * w * .032, topY + topH * (.66 + r2 * .065), w * .024, 5);
  ell(c, w * .72, topY + topH * .74, 13, 17); c.fillStyle = '#4a4f5a'; c.fill();
  // papers, mug, tiny plant / lamp
  c.save(); c.translate(w * .16, topY + topH * .55); c.rotate(-0.16);
  c.fillStyle = '#fdfaf2'; rr(c, -w * .09, -topH * .20, w * .18, topH * .42, 4); c.fill();
  c.fillStyle = 'rgba(100,110,130,0.55)';
  for (let i = 0; i < 4; i++) c.fillRect(-w * .07, -topH * .12 + i * 11, w * .13, 5);
  c.restore();
  c.fillStyle = variant ? '#2f8f83' : '#e07856';
  rr(c, w * .855, topY + topH * .30, 26, 30, 6); c.fill();
  c.strokeStyle = c.fillStyle; c.lineWidth = 6;
  c.beginPath(); c.arc(w * .855 + 32, topY + topH * .30 + 15, 10, -1.2, 1.2); c.stroke();
  ell(c, w * .855 + 13, topY + topH * .30 + 2, 13, 5); c.fillStyle = '#5a3a22'; c.fill();
  if (variant) { // desk lamp
    c.strokeStyle = '#3a3f4a'; c.lineWidth = 8; c.lineCap = 'round';
    line(c, w * .10, topY + topH * .30, w * .16, topY - h * .10);
    c.fillStyle = '#f4b942';
    c.beginPath(); c.moveTo(w * .16 - 22, topY - h * .10); c.lineTo(w * .16 + 26, topY - h * .10);
    c.lineTo(w * .16 + 12, topY - h * .10 - 34); c.lineTo(w * .16 - 8, topY - h * .10 - 34); c.closePath(); c.fill();
  } else { // small succulent
    c.fillStyle = '#c96a45'; rr(c, w * .075, topY + topH * .18, 34, 28, 6); c.fill();
    c.fillStyle = '#3e9e6a';
    for (let i = -2; i <= 2; i++) { ell(c, w * .075 + 17 + i * 9, topY + topH * .18 - 10 - (2 - Math.abs(i)) * 6, 8, 16, i * .4); c.fill(); }
  }
}
function chairSprite(c, w, h, color) {
  const cx = w / 2;
  // base
  c.strokeStyle = '#3a3f4a'; c.lineWidth = 9; c.lineCap = 'round';
  for (let i = -2; i <= 2; i++) line(c, cx, h * .84, cx + i * w * .17, h * .95 - Math.abs(i) * 4);
  c.fillStyle = '#2c3038';
  for (let i = -2; i <= 2; i++) { circ(c, cx + i * w * .17, h * .96 - Math.abs(i) * 4, 9); c.fill(); }
  c.fillStyle = '#565d6a'; rr(c, cx - 8, h * .68, 16, h * .18, 6); c.fill();
  // seat
  c.fillStyle = shade(color, 0.82); ell(c, cx, h * .70, w * .34, h * .085); c.fill();
  c.fillStyle = color; ell(c, cx, h * .675, w * .34, h * .085); c.fill();
  // armrests
  c.strokeStyle = '#3a3f4a'; c.lineWidth = 10;
  line(c, cx - w * .36, h * .66, cx - w * .36, h * .50);
  line(c, cx + w * .36, h * .66, cx + w * .36, h * .50);
  c.fillStyle = '#3a3f4a';
  rr(c, cx - w * .44, h * .465, w * .17, 15, 7); c.fill();
  rr(c, cx + w * .27, h * .465, w * .17, 15, 7); c.fill();
  // backrest (seen from behind)
  c.fillStyle = shade(color, 0.78); rr(c, cx - w * .33, h * .06, w * .66, h * .56, w * .20); c.fill();
  c.fillStyle = grad(c, 0, h * .04, w, h * .6, shade(color, 1.14), color);
  rr(c, cx - w * .31, h * .035, w * .62, h * .56, w * .19); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 4;
  rr(c, cx - w * .24, h * .10, w * .48, h * .43, w * .15); c.stroke();
  c.fillStyle = 'rgba(0,0,0,0.14)'; rr(c, cx - w * .20, h * .42, w * .40, h * .09, 12); c.fill(); // lumbar pad
  c.fillStyle = shade(color, 0.9); rr(c, cx - w * .17, h * .005, w * .34, h * .075, 14); c.fill(); // headrest
  // stitched seams down the backrest
  c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 3.5; c.setLineDash([8, 7]);
  line(c, cx - w * .17, h * .12, cx - w * .17, h * .50);
  line(c, cx + w * .17, h * .12, cx + w * .17, h * .50);
  c.setLineDash([]);
  c.fillStyle = 'rgba(255,255,255,0.35)';
  rr(c, cx - w * .09, h * .20, w * .18, h * .045, 8); c.fill(); // brand patch
}
function chairFrontSprite(c, w, h, color) {
  const cx = w / 2;
  c.strokeStyle = '#3a3f4a'; c.lineWidth = 9; c.lineCap = 'round';
  for (let i = -2; i <= 2; i++) line(c, cx, h * .86, cx + i * w * .17, h * .96 - Math.abs(i) * 4);
  c.fillStyle = '#2c3038';
  for (let i = -2; i <= 2; i++) { circ(c, cx + i * w * .17, h * .965 - Math.abs(i) * 4, 9); c.fill(); }
  c.fillStyle = '#565d6a'; rr(c, cx - 8, h * .70, 16, h * .17, 6); c.fill();
  // backrest behind seat
  c.fillStyle = shade(color, 0.80); rr(c, cx - w * .32, h * .05, w * .64, h * .52, w * .19); c.fill();
  c.fillStyle = grad(c, 0, h * .03, w, h * .55, shade(color, 1.10), shade(color, 0.94));
  rr(c, cx - w * .30, h * .03, w * .60, h * .52, w * .18); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.25)'; c.lineWidth = 4;
  rr(c, cx - w * .22, h * .09, w * .44, h * .38, w * .14); c.stroke();
  c.fillStyle = shade(color, 0.88); rr(c, cx - w * .16, h * .005, w * .32, h * .07, 13); c.fill();
  // armrests
  c.strokeStyle = '#3a3f4a'; c.lineWidth = 10;
  line(c, cx - w * .37, h * .68, cx - w * .37, h * .52);
  line(c, cx + w * .37, h * .68, cx + w * .37, h * .52);
  c.fillStyle = '#3a3f4a';
  rr(c, cx - w * .45, h * .485, w * .17, 15, 7); c.fill();
  rr(c, cx + w * .28, h * .485, w * .17, 15, 7); c.fill();
  // seat cushion in front
  c.fillStyle = shade(color, 0.80); ell(c, cx, h * .68, w * .36, h * .10); c.fill();
  c.fillStyle = grad(c, 0, h * .52, w, h * .22, shade(color, 1.18), color);
  ell(c, cx, h * .635, w * .36, h * .105); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.30)'; c.lineWidth = 4;
  ell(c, cx, h * .635, w * .27, h * .07); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.38)'; c.lineWidth = 3.5; c.setLineDash([8, 7]);
  line(c, cx - w * .16, h * .11, cx - w * .16, h * .46);
  line(c, cx + w * .16, h * .11, cx + w * .16, h * .46);
  c.setLineDash([]);
}
function plantSprite(c, w, h, variant, pot) {
  const cx = w / 2, potY = h * .74;
  const potCol = pot || (variant ? '#2f8f83' : '#c96a45');
  c.fillStyle = potCol;
  c.beginPath(); c.moveTo(cx - w * .27, potY); c.lineTo(cx + w * .27, potY);
  c.lineTo(cx + w * .19, h * .985); c.lineTo(cx - w * .19, h * .985); c.closePath(); c.fill();
  c.fillStyle = shade(potCol, 1.18);
  rr(c, cx - w * .30, potY - 14, w * .60, 24, 9); c.fill();
  ell(c, cx, potY - 12, w * .27, 9); c.fillStyle = '#4a3220'; c.fill();
  // painted band around the pot
  c.strokeStyle = 'rgba(255,240,210,0.6)'; c.lineWidth = 4;
  c.beginPath(); c.moveTo(cx - w * .235, potY + h * .085);
  for (let i = 0; i <= 6; i++)
    c.lineTo(cx - w * .235 + i * w * .078, potY + h * (i % 2 ? .115 : .085));
  c.stroke();
  c.fillStyle = 'rgba(255,240,210,0.5)';
  for (let i = 0; i < 5; i++) { circ(c, cx - w * .16 + i * w * .08, potY + h * .16, 4.5); c.fill(); }
  const R = rng(variant ? 31 : 17);
  c.strokeStyle = '#2e6b45'; c.lineWidth = Math.max(4, w * .04); c.lineCap = 'round';
  // Geometry is sized to the sprite box: stems and leaves must stay fully
  // inside it, otherwise the plant renders with square-cut edges.
  for (let i = 0; i < 7; i++) {
    const a = -Math.PI / 2 + (i - 3) * 0.30, len = h * (0.34 + R() * 0.16);
    const tx = cx + Math.cos(a) * len * .62, ty = potY - 14 + Math.sin(a) * len;
    line(c, cx, potY - 14, tx, ty);
    for (let k = 0; k < 3; k++) {
      const t = .55 + k * .22, lx = cx + (tx - cx) * t, ly = potY - 14 + (ty - potY + 14) * t;
      c.fillStyle = ['#3e9e6a', '#2f8a58', '#57b57e'][(i + k) % 3];
      ell(c, lx + (k % 2 ? w * .07 : -w * .07), ly, w * .078, h * .13, // wave100 fuller leaves
        a + Math.PI / 2 + (k % 2 ? .65 : -.65)); c.fill();
    }
    c.fillStyle = '#63cc8d'; ell(c, tx, ty, w * .078, h * .135, a + Math.PI / 2); c.fill();
    if (i % 2 === 0) { circ(c, tx, ty, 7); c.fillStyle = '#ffb7c9'; c.fill(); }
  }
}
function sofaSprite(c, w, h, color, pillow) {
  // legs
  c.fillStyle = '#5a3d24';
  rr(c, w * .07, h * .88, 16, h * .11, 5); c.fill();
  rr(c, w * .93 - 16, h * .88, 16, h * .11, 5); c.fill();
  // back
  c.fillStyle = shade(color, 0.8); rr(c, w * .05, h * .10, w * .90, h * .52, 42); c.fill();
  c.fillStyle = grad(c, 0, h * .05, w, h * .6, shade(color, 1.13), color);
  rr(c, w * .05, h * .055, w * .90, h * .52, 42); c.fill();
  // back cushions
  for (let i = 0; i < 3; i++) {
    c.fillStyle = shade(color, 1.05 + (i % 2) * .05);
    rr(c, w * (.115 + i * .27), h * .13, w * .245, h * .40, 30); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.14)'; c.lineWidth = 4;
    rr(c, w * (.115 + i * .27), h * .13, w * .245, h * .40, 30); c.stroke();
  }
  // arms
  c.fillStyle = shade(color, 0.92);
  rr(c, w * .015, h * .34, w * .115, h * .55, 34); c.fill();
  rr(c, w * .87, h * .34, w * .115, h * .55, 34); c.fill();
  c.fillStyle = shade(color, 1.16);
  ell(c, w * .072, h * .36, w * .055, h * .07); c.fill();
  ell(c, w * .928, h * .36, w * .055, h * .07); c.fill();
  // seat cushions
  for (let i = 0; i < 3; i++) {
    c.fillStyle = shade(color, 1.12);
    rr(c, w * (.135 + i * .255), h * .55, w * .24, h * .24, 24); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.10)';
    rr(c, w * (.135 + i * .255), h * .735, w * .24, h * .055, 12); c.fill();
  }
  // base front
  c.fillStyle = shade(color, 0.86); rr(c, w * .05, h * .78, w * .90, h * .13, 20); c.fill();
  // pillows
  const pil = (x, col, rot) => {
    c.save(); c.translate(x, h * .50); c.rotate(rot);
    c.fillStyle = col; rr(c, -w * .082, -h * .17, w * .164, h * .34, 22); c.fill(); // wave100 bigger pillows
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 4;
    rr(c, -w * .07, -h * .155, w * .14, h * .31, 18); c.stroke();
    circ(c, 0, 0, 7); c.fillStyle = 'rgba(255,240,210,0.9)'; c.fill(); c.restore();
  };
  pil(w * .20, pillow, -0.14); pil(w * .80, '#f4e3c2', 0.14);
  // tufting buttons on the back cushions
  c.fillStyle = 'rgba(0,0,0,0.20)';
  for (let i = 0; i < 3; i++) for (const bx of [.06, .16]) {
    circ(c, w * (.115 + i * .27 + bx), h * .30, 6); c.fill();
    circ(c, w * (.115 + i * .27 + bx), h * .30 - 2, 2.5);
    c.fillStyle = 'rgba(255,255,255,0.35)'; c.fill(); c.fillStyle = 'rgba(0,0,0,0.20)';
  }
  // throw blanket draped over the right arm
  c.fillStyle = pillow;
  c.beginPath(); c.moveTo(w * .845, h * .40);
  c.quadraticCurveTo(w * .93, h * .34, w * .975, h * .44);
  c.lineTo(w * .965, h * .78); c.quadraticCurveTo(w * .91, h * .84, w * .855, h * .76);
  c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 5;
  line(c, w * .862, h * .52, w * .968, h * .54);
  line(c, w * .860, h * .64, w * .966, h * .66);
  c.strokeStyle = 'rgba(255,240,210,0.8)'; c.lineWidth = 4; c.lineCap = 'round';
  for (let i = 0; i < 5; i++)
    line(c, w * (.868 + i * .024), h * .795, w * (.868 + i * .024), h * .845);
}
function meetingTable(c, w, h) {
  c.fillStyle = '#54402c';
  rr(c, w * .10, h * .78, 26, h * .20, 8); c.fill();
  rr(c, w * .90 - 26, h * .78, 26, h * .20, 8); c.fill();
  rr(c, w * .46, h * .80, w * .08, h * .18, 8); c.fill();
  // top: big rounded slab with front edge
  c.fillStyle = '#6e4a2c'; rr(c, 6, h * .20, w - 12, h * .62, 70); c.fill();
  c.fillStyle = grad(c, 0, h * .12, w, h * .7, '#c98d54', '#a9713d');
  rr(c, 6, h * .12, w - 12, h * .62, 70); c.fill();
  c.strokeStyle = 'rgba(255,235,200,0.35)'; c.lineWidth = 4;
  rr(c, 26, h * .17, w - 52, h * .52, 56); c.stroke();
  c.strokeStyle = 'rgba(110,70,35,0.30)'; c.lineWidth = 3;
  for (let i = 1; i < 4; i++) line(c, w * .08, h * (.12 + .62 * i / 4), w * .92, h * (.12 + .62 * i / 4));
  // center runner + items
  c.fillStyle = 'rgba(47,93,90,0.85)'; rr(c, w * .30, h * .34, w * .40, h * .20, 26); c.fill();
  const laptop = (x, y, rot) => {
    c.save(); c.translate(x, y); c.rotate(rot);
    c.fillStyle = '#3a3f4a'; rr(c, -38, -27, 76, 54, 9); c.fill();
    c.fillStyle = '#bfe0ea'; rr(c, -31, -20, 62, 40, 6); c.fill();
    c.fillStyle = 'rgba(47,143,131,0.8)';
    for (let i = 0; i < 3; i++) c.fillRect(-25, -13 + i * 12, 32 + (i % 2) * 15, 6);
    c.restore();
  };
  laptop(w * .24, h * .40, -0.12); laptop(w * .76, h * .48, 0.18);
  const paper = (x, y, rot) => {
    c.save(); c.translate(x, y); c.rotate(rot);
    c.fillStyle = '#fdfaf2'; rr(c, -25, -33, 50, 66, 5); c.fill();
    c.fillStyle = 'rgba(100,110,130,0.55)';
    for (let i = 0; i < 5; i++) c.fillRect(-17, -22 + i * 11, 34 - (i % 3) * 7, 5);
    c.restore();
  };
  paper(w * .42, h * .58, 0.2); paper(w * .60, h * .30, -0.3);
  // mugs + small plant center
  for (const [mx, my, col] of [[.34, .30, '#e07856'], [.66, .60, '#2f8f83'], [.52, .62, '#f4b942']]) {
    circ(c, w * mx, h * my, 13); c.fillStyle = col; c.fill();
    circ(c, w * mx, h * my, 8); c.fillStyle = '#5a3a22'; c.fill();
  }
  circ(c, w * .5, h * .44, 18); c.fillStyle = '#c96a45'; c.fill();
  c.fillStyle = '#3e9e6a';
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; ell(c, w * .5 + Math.cos(a) * 17, h * .44 + Math.sin(a) * 12, 8, 16, a + Math.PI / 2); c.fill(); }
  // water glasses, coasters, conference puck, pens
  for (const [gx, gy] of [[.18, .62], [.82, .30]]) {
    circ(c, w * gx, h * gy + 4, 16); c.fillStyle = 'rgba(90,58,32,0.35)'; c.fill();
    circ(c, w * gx, h * gy, 14); c.fillStyle = 'rgba(190,228,240,0.85)'; c.fill();
    circ(c, w * gx - 4, h * gy - 5, 5); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
  }
  ell(c, w * .5, h * .66, 34, 20); c.fillStyle = '#2c3038'; c.fill();
  ell(c, w * .5, h * .645, 30, 17); c.fillStyle = '#3a3f4a'; c.fill();
  circ(c, w * .5, h * .645, 7); c.fillStyle = '#7ee0c8'; c.fill();
  c.strokeStyle = '#e0483e'; c.lineWidth = 6; c.lineCap = 'round';
  line(c, w * .30, h * .66, w * .345, h * .60);
  c.strokeStyle = '#2f6fd0'; line(c, w * .68, h * .24, w * .715, h * .305);
}
function whiteboardSprite(c, w, h) {
  c.fillStyle = 'rgba(0,0,0,0.18)'; rr(c, 10, 14, w - 12, h - 26, 18); c.fill();
  c.fillStyle = '#9aa3ae'; rr(c, 4, 4, w - 8, h - 34, 18); c.fill();
  c.fillStyle = grad(c, 0, 0, w, h, '#ffffff', '#eef3f2');
  rr(c, 16, 16, w - 32, h - 58, 12); c.fill();
  // chart
  c.strokeStyle = '#2f8f83'; c.lineWidth = 7; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath();
  const pts = [[.10, .68], [.24, .52], [.36, .60], [.50, .38], [.63, .46], [.78, .24]];
  pts.forEach(([px, py], i) => i ? c.lineTo(w * px, h * py) : c.moveTo(w * px, h * py));
  c.stroke();
  c.fillStyle = '#e07856';
  for (const [px, py] of pts) { circ(c, w * px, h * py, 9); c.fill(); }
  c.strokeStyle = 'rgba(90,105,120,0.5)'; c.lineWidth = 4;
  line(c, w * .08, h * .76, w * .82, h * .76); line(c, w * .08, h * .76, w * .08, h * .16);
  // scribble lines + sticky notes
  c.fillStyle = 'rgba(70,85,105,0.65)';
  for (let i = 0; i < 3; i++) rr(c, w * .10, h * (.14 + i * .085), w * (.30 - i * .06), 9, 4), c.fill();
  const notes = [[.84, .16, '#ffd166'], [.90, .38, '#ff9db0'], [.83, .58, '#9fe0c0']];
  for (const [nx, ny, col] of notes) {
    c.save(); c.translate(w * nx, h * ny); c.rotate((nx - .86) * 2);
    c.fillStyle = col; rr(c, -30, -30, 60, 60, 5); c.fill();
    c.fillStyle = 'rgba(90,70,40,0.55)';
    for (let i = 0; i < 3; i++) c.fillRect(-20, -16 + i * 14, 40 - i * 7, 6);
    c.restore();
  }
  // pie chart + trend arrow, bottom right
  const pieCols = ['#2f8f83', '#f4b942', '#e07856'];
  let pa = -Math.PI / 2;
  [0.45, 0.32, 0.23].forEach((f, i) => {
    c.fillStyle = pieCols[i];
    c.beginPath(); c.moveTo(w * .70, h * .62);
    c.arc(w * .70, h * .62, h * .115, pa, pa + f * Math.PI * 2);
    c.closePath(); c.fill(); pa += f * Math.PI * 2;
  });
  circ(c, w * .70, h * .62, h * .045); c.fillStyle = '#ffffff'; c.fill();
  c.strokeStyle = '#e07856'; c.lineWidth = 7; c.lineCap = 'round'; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(w * .80, h * .30); c.lineTo(w * .865, h * .225); c.stroke();
  c.beginPath(); c.moveTo(w * .828, h * .218); c.lineTo(w * .868, h * .218);
  c.lineTo(w * .868, h * .262); c.stroke();
  // tray + markers
  c.fillStyle = '#7d8794'; rr(c, w * .30, h - 30, w * .40, 14, 6); c.fill();
  c.fillStyle = '#e0483e'; rr(c, w * .38, h - 40, 44, 12, 6); c.fill();
  c.fillStyle = '#2f6fd0'; rr(c, w * .52, h - 40, 44, 12, 6); c.fill();
  c.fillStyle = '#5a6b7a'; rr(c, w * .63, h - 42, 52, 15, 6); c.fill(); // eraser
  c.fillStyle = '#3a4a56'; rr(c, w * .63, h - 33, 52, 6, 3); c.fill();
}
function noticeSprite(c, w, h) {
  c.fillStyle = 'rgba(0,0,0,0.18)'; rr(c, 10, 14, w - 12, h - 20, 16); c.fill();
  c.fillStyle = '#8a5f38'; rr(c, 4, 4, w - 8, h - 14, 16); c.fill();
  c.fillStyle = '#d9a86c'; rr(c, 20, 20, w - 40, h - 46, 10); c.fill();
  const R = rng(55);
  for (let i = 0; i < 200; i++) { c.fillStyle = R() > .5 ? 'rgba(140,95,50,0.18)' : 'rgba(255,230,190,0.16)'; c.fillRect(22 + R() * (w - 44), 22 + R() * (h - 50), 4, 4); }
  const cols = ['#fff6e0', '#ffd9e2', '#d7f0e2', '#d9e8ff', '#ffe9b8', '#ffffff'];
  const spots = [[.16, .20], [.42, .16], [.68, .22], [.88, .18], [.24, .52], [.52, .48], [.80, .54], [.38, .80], [.68, .82]];
  spots.forEach(([px, py], i) => {
    c.save(); c.translate(w * px, h * py); c.rotate((R() - .5) * .22);
    const nw = w * .17, nh = h * .24;
    c.fillStyle = 'rgba(0,0,0,0.15)'; rr(c, -nw / 2 + 4, -nh / 2 + 5, nw, nh, 4); c.fill();
    c.fillStyle = cols[i % cols.length]; rr(c, -nw / 2, -nh / 2, nw, nh, 4); c.fill();
    c.fillStyle = 'rgba(90,90,110,0.6)';
    for (let k = 0; k < 4; k++) c.fillRect(-nw / 2 + 10, -nh / 2 + 16 + k * 13, nw - 20 - (k % 2) * 16, 6);
    circ(c, 0, -nh / 2 + 2, 8); c.fillStyle = ['#e0483e', '#2f8f83', '#f4b942'][i % 3]; c.fill();
    c.restore();
  });
}
function noticeExtras(c, w, h) {
  // photo card with a landscape snapshot, bottom left
  c.save(); c.translate(w * .13, h * .755); c.rotate(-0.08);
  c.fillStyle = '#ffffff'; rr(c, -52, -58, 104, 124, 6); c.fill();
  const g = c.createLinearGradient(0, -48, 0, 34);
  g.addColorStop(0, '#bfe3ef'); g.addColorStop(1, '#cfe8c8');
  c.fillStyle = g; rr(c, -42, -48, 84, 82, 4); c.fill();
  circ(c, 22, -26, 13); c.fillStyle = '#ffd166'; c.fill();
  c.fillStyle = '#3e9e6a';
  c.beginPath(); c.moveTo(-42, 34); c.lineTo(-8, -8); c.lineTo(20, 34); c.closePath(); c.fill();
  c.fillStyle = '#2f8a58';
  c.beginPath(); c.moveTo(2, 34); c.lineTo(30, 2); c.lineTo(42, 34); c.closePath(); c.fill();
  circ(c, 0, -56, 8); c.fillStyle = '#e0483e'; c.fill();
  c.restore();
  // award ribbon, top right
  c.fillStyle = '#b8577a';
  c.beginPath(); c.moveTo(w * .925, h * .30); c.lineTo(w * .955, h * .44);
  c.lineTo(w * .935, h * .415); c.lineTo(w * .915, h * .44); c.closePath(); c.fill();
  circ(c, w * .935, h * .27, 24); c.fillStyle = '#f4b942'; c.fill();
  circ(c, w * .935, h * .27, 17); c.strokeStyle = '#d99a2b'; c.lineWidth = 4; c.stroke();
  sparkle(c, w * .935, h * .27, 11, '#fff3d6');
}
function coffeeSprite(c, w, h) {
  // espresso machine on a small stand
  c.fillStyle = '#6e4a2c'; rr(c, w * .08, h * .82, w * .84, h * .16, 10); c.fill();
  c.fillStyle = '#8a5f38'; rr(c, w * .04, h * .78, w * .92, h * .07, 8); c.fill();
  c.fillStyle = grad(c, 0, h * .1, w, h * .7, '#c7ccd4', '#8d95a1');
  rr(c, w * .14, h * .14, w * .72, h * .64, 22); c.fill();
  c.fillStyle = '#3a3f4a'; rr(c, w * .14, h * .14, w * .72, h * .17, 22); c.fill();
  c.fillStyle = '#ffd166'; circ(c, w * .30, h * .225, 9); c.fill();
  c.fillStyle = '#7ee0c8'; circ(c, w * .46, h * .225, 9); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.85)'; rr(c, w * .58, h * .19, w * .20, h * .07, 6); c.fill();
  // bean hopper
  c.fillStyle = 'rgba(70,45,28,0.92)';
  c.beginPath(); c.moveTo(w * .34, h * .14); c.lineTo(w * .66, h * .14); c.lineTo(w * .60, h * .015); c.lineTo(w * .40, h * .015); c.closePath(); c.fill();
  c.fillStyle = '#2c3038'; rr(c, w * .38, 0, w * .24, h * .035, 6); c.fill();
  // group head + portafilter + cup
  c.fillStyle = '#565d6a'; rr(c, w * .36, h * .40, w * .28, h * .10, 8); c.fill();
  c.strokeStyle = '#2c3038'; c.lineWidth = 13; c.lineCap = 'round';
  line(c, w * .62, h * .46, w * .84, h * .54);
  c.strokeStyle = 'rgba(120,72,32,0.85)'; c.lineWidth = 6;
  line(c, w * .47, h * .51, w * .47, h * .63); line(c, w * .54, h * .51, w * .54, h * .63);
  c.fillStyle = '#fdfaf2'; rr(c, w * .40, h * .63, w * .21, h * .13, 8); c.fill();
  c.strokeStyle = '#fdfaf2'; c.lineWidth = 7;
  c.beginPath(); c.arc(w * .63, h * .695, 13, -1.2, 1.2); c.stroke();
  ell(c, w * .505, h * .635, w * .10, 7); c.fillStyle = '#6b4226'; c.fill();
  // steam wand + drip tray
  c.strokeStyle = '#aab2bd'; c.lineWidth = 8; line(c, w * .18, h * .44, w * .10, h * .68);
  c.fillStyle = '#3a3f4a'; rr(c, w * .20, h * .76, w * .60, h * .035, 6); c.fill();
  // steam curls
  c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = 6;
  for (const sx of [.46, .56]) {
    c.beginPath(); c.moveTo(w * sx, h * .60);
    c.bezierCurveTo(w * (sx - .05), h * .54, w * (sx + .05), h * .50, w * sx, h * .44); c.stroke();
  }
}
function coffeeExtras(c, w, h) {
  // milk pitcher + spare cups + scattered beans on the stand
  c.fillStyle = '#c7ccd4';
  c.beginPath(); c.moveTo(w * .155, h * .70); c.lineTo(w * .235, h * .70);
  c.lineTo(w * .225, h * .79); c.lineTo(w * .165, h * .79); c.closePath(); c.fill();
  ell(c, w * .195, h * .70, w * .04, 6); c.fillStyle = '#fdfaf2'; c.fill();
  c.strokeStyle = '#8d95a1'; c.lineWidth = 6;
  c.beginPath(); c.arc(w * .245, h * .745, 13, -1.2, 1.2); c.stroke();
  for (let i = 0; i < 2; i++) {
    c.fillStyle = '#fdfaf2'; rr(c, w * .80, h * .755 - i * 20, 38, 20, 6); c.fill();
    c.strokeStyle = 'rgba(150,130,110,0.5)'; c.lineWidth = 3;
    rr(c, w * .80, h * .755 - i * 20, 38, 20, 6); c.stroke();
  }
  const R = rng(83);
  for (let i = 0; i < 12; i++) {
    const bx = w * (.30 + R() * .42), by = h * (.795 + R() * .03);
    ell(c, bx, by, 7, 5, R() * 3); c.fillStyle = '#5a3a22'; c.fill();
    c.strokeStyle = 'rgba(30,18,10,0.7)'; c.lineWidth = 2;
    line(c, bx - 5, by, bx + 5, by);
  }
  // bean-level window on the hopper
  c.fillStyle = 'rgba(255,240,210,0.85)'; rr(c, w * .475, h * .045, w * .05, h * .075, 6); c.fill();
  c.fillStyle = '#8a5a34'; rr(c, w * .475, h * .075, w * .05, h * .045, 6); c.fill();
}
function bookshelfSprite(c, w, h) {
  c.fillStyle = '#6e4a2c'; rr(c, 4, 4, w - 8, h - 8, 14); c.fill();
  c.fillStyle = '#54381f'; rr(c, 18, 18, w - 36, h - 36, 8); c.fill();
  const cols = ['#f0784f', '#1fae9d', '#ffc233', '#4f83cc', '#d14f7e', '#3fbf72', '#f2e6c8', '#8a6fd6']; // wave100 vivid spines
  const R = rng(23);
  const shelves = 3, sh = (h - 36) / shelves;
  for (let s = 0; s < shelves; s++) {
    const yBase = 18 + sh * (s + 1) - 12;
    let x = 30;
    while (x < w - 70) {
      if (R() < 0.14) { // horizontal stack
        for (let k = 0; k < 3; k++) { c.fillStyle = cols[(R() * 8) | 0]; rr(c, x, yBase - 16 - k * 17, 58, 15, 4); c.fill(); }
        x += 70; continue;
      }
      const bw = 20 + R() * 16, bh = sh * (0.62 + R() * 0.24);
      c.save(); c.translate(x + bw / 2, yBase); if (R() < 0.12) c.rotate(0.13);
      c.fillStyle = cols[(R() * 8) | 0]; rr(c, -bw / 2, -bh, bw, bh, 4); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(-bw / 2 + 3, -bh + 10, bw - 6, 9);
      c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(-bw / 2 + 3, -22, bw - 6, 6);
      c.restore();
      x += bw + 5;
    }
    c.fillStyle = '#8a5f38'; rr(c, 14, yBase, w - 28, 14, 5); c.fill();
  }
  // string of warm bulbs along the top frame
  c.strokeStyle = 'rgba(60,40,24,0.6)'; c.lineWidth = 3.5;
  c.beginPath(); c.moveTo(18, 26);
  c.quadraticCurveTo(w / 2, 58, w - 18, 26); c.stroke();
  for (let i = 0; i < 9; i++) {
    const t = i / 8, bx = 18 + t * (w - 36);
    const by = 26 + Math.sin(t * Math.PI) * 22 + 9;
    circ(c, bx, by, 7); c.fillStyle = i % 2 ? '#ffd166' : '#ffe9b8'; c.fill();
  }
  // framed photo + vase tucked on the middle shelf edge
  c.save(); c.translate(w * .865, 18 + sh * 2 - 52); c.rotate(0.05);
  c.fillStyle = '#f7efe0'; rr(c, -30, -38, 60, 76, 6); c.fill();
  c.fillStyle = '#bfe3ef'; rr(c, -22, -30, 44, 48, 4); c.fill();
  circ(c, 10, -14, 9); c.fillStyle = '#ffd166'; c.fill();
  c.fillStyle = '#3e9e6a';
  c.beginPath(); c.moveTo(-22, 18); c.lineTo(0, -6); c.lineTo(22, 18); c.closePath(); c.fill();
  c.restore();
  // plant on top shelf corner
  c.fillStyle = '#c96a45'; rr(c, w - 74, 18 + sh - 46, 40, 34, 7); c.fill();
  c.fillStyle = '#3e9e6a';
  for (let i = -2; i <= 2; i++) { ell(c, w - 54 + i * 13, 18 + sh - 58 - (2 - Math.abs(i)) * 8, 10, 22, i * .45); c.fill(); }
}
function lampSprite(c, w, h, pal) {
  const cx = w / 2;
  const metal = (pal && pal.metal) || '#565d6a';
  const baseCol = (pal && pal.base) || '#3a3f4a';
  const shadeTop = (pal && pal.shadeTop) || '#ffe3ae';
  const shadeBot = (pal && pal.shadeBot) || '#f4b942';
  // pal.big (lobby): a wider, taller, warmer shade so the lamp reads as
  // a proper floor lamp, not a thin candle; brass stem and base
  const big = !!(pal && pal.big);
  const shHalf = w * (big ? .47 : .38), shTopHalf = w * (big ? .30 : .24);
  const shTopY = h * (big ? .015 : .03), shBotY = h * (big ? .34 : .27);
  const glow = c.createRadialGradient(cx, shBotY * .55, 8, cx, shBotY * .55, w * (big ? .62 : .52));
  glow.addColorStop(0, big ? 'rgba(255,196,110,0.65)' : 'rgba(255,214,140,0.55)');
  glow.addColorStop(1, 'rgba(255,214,140,0)');
  c.fillStyle = glow; c.fillRect(0, 0, w, h * .55);
  ell(c, cx, h * .97, w * (big ? .32 : .26), h * .028); c.fillStyle = baseCol; c.fill();
  if (big) { ell(c, cx, h * .955, w * .26, h * .020); c.fillStyle = metal; c.fill(); }
  c.fillStyle = metal; rr(c, cx - (big ? 7 : 8), shBotY - h * .03, big ? 14 : 16, h * .97 - shBotY + h * .03, 7); c.fill();
  if (big) { // brass collar under the shade
    ell(c, cx, shBotY + h * .012, w * .11, h * .016); c.fillStyle = '#c9a24d'; c.fill();
    c.fillStyle = 'rgba(255,240,200,0.55)'; rr(c, cx - 7, shBotY, 4, h * .60, 2); c.fill();
  }
  c.fillStyle = grad(c, 0, shTopY, w, shBotY - shTopY, shadeTop, shadeBot);
  c.beginPath(); c.moveTo(cx - shHalf, shBotY); c.lineTo(cx + shHalf, shBotY);
  c.lineTo(cx + shTopHalf, shTopY); c.lineTo(cx - shTopHalf, shTopY); c.closePath(); c.fill();
  ell(c, cx, shBotY, shHalf, h * .035); c.fillStyle = big ? '#ffe9bd' : '#fff3d6'; c.fill();
  circ(c, cx, shBotY - h * .02, big ? 15 : 13); c.fillStyle = '#fff8e6'; c.fill();
  // shade pleats + pull chain + floor light pool
  c.strokeStyle = 'rgba(190,130,50,0.45)'; c.lineWidth = 4; c.lineCap = 'round';
  for (let i = -2; i <= 2; i++)
    line(c, cx + i * shTopHalf * .46, shTopY + h * .015, cx + i * shHalf * .44, shBotY - h * .015);
  const chainX = cx + shHalf * (big ? .82 : .79);
  c.strokeStyle = 'rgba(90,90,100,0.8)'; c.lineWidth = 3.5; c.setLineDash([2, 7]);
  line(c, chainX, shBotY - h * .01, chainX, shBotY + h * .13);
  c.setLineDash([]);
  circ(c, chainX, shBotY + h * .145, 8); c.fillStyle = shadeBot; c.fill();
  const pool = c.createRadialGradient(cx, h * .965, 6, cx, h * .965, w * .5);
  pool.addColorStop(0, 'rgba(255,214,140,0.4)'); pool.addColorStop(1, 'rgba(255,214,140,0)');
  c.fillStyle = pool; ell(c, cx, h * .965, w * .5, h * .045); c.fill();
}
function counterSprite(c, w, h) {
  // front slats
  c.fillStyle = '#7c522e'; rr(c, w * .03, h * .34, w * .94, h * .62, 14); c.fill();
  for (let i = 0; i < 14; i++) {
    c.fillStyle = i % 2 ? '#8a5f38' : '#96693f';
    rr(c, w * (.055 + i * .064), h * .38, w * .042, h * .54, 8); c.fill();
  }
  c.fillStyle = 'rgba(0,0,0,0.20)'; rr(c, w * .03, h * .90, w * .94, h * .06, 10); c.fill();
  // top slab
  c.fillStyle = '#5a3d24'; rr(c, 0, h * .27, w, h * .11, 12); c.fill();
  c.fillStyle = grad(c, 0, h * .20, w, h * .16, '#f0e2cc', '#d9c39c');
  rr(c, 0, h * .20, w, h * .11, 12); c.fill();
  // pastry case
  c.fillStyle = 'rgba(190,225,235,0.45)'; rr(c, w * .06, h * .015, w * .40, h * .20, 14); c.fill();
  c.strokeStyle = 'rgba(120,160,175,0.8)'; c.lineWidth = 5; rr(c, w * .06, h * .015, w * .40, h * .20, 14); c.stroke();
  for (let i = 0; i < 4; i++) { // croissants / cakes
    const px = w * (.12 + i * .095), py = h * .155;
    c.fillStyle = ['#e0a35c', '#c97b4a', '#f0c987', '#b8577a'][i];
    ell(c, px, py, 36, 21); c.fill(); // wave100 bigger pastries
    c.strokeStyle = 'rgba(120,70,30,0.5)'; c.lineWidth = 4;
    c.beginPath(); c.arc(px, py - 2, 17, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
  }
  c.fillStyle = 'rgba(255,255,255,0.35)';
  c.beginPath(); c.moveTo(w * .16, h * .02); c.lineTo(w * .26, h * .02); c.lineTo(w * .18, h * .21); c.lineTo(w * .10, h * .21); c.closePath(); c.fill();
  // cups stack + menu stand + plant
  for (let i = 0; i < 3; i++) { c.fillStyle = '#fdfaf2'; rr(c, w * .55, h * .20 - i * 17, 40, 17, 5); c.fill(); }
  c.save(); c.translate(w * .72, h * .13); c.rotate(-0.06);
  c.fillStyle = '#2f3a3a'; rr(c, -44, -h * .115, 88, h * .23, 8); c.fill();
  c.fillStyle = 'rgba(255,240,210,0.9)';
  for (let i = 0; i < 4; i++) c.fillRect(-32, -h * .08 + i * h * .045, 64 - (i % 2) * 20, 7);
  c.restore();
  c.fillStyle = '#2f8f83'; rr(c, w * .875, h * .10, 44, 38, 8); c.fill();
  c.fillStyle = '#3e9e6a';
  for (let i = -2; i <= 2; i++) { ell(c, w * .875 + 22 + i * 13, h * .085 - (2 - Math.abs(i)) * 9, 10, 24, i * .45); c.fill(); }
}
function counterExtras(c, w, h) {
  // warm bulb string along the counter front
  c.strokeStyle = 'rgba(60,40,24,0.55)'; c.lineWidth = 3.5;
  c.beginPath(); c.moveTo(w * .05, h * .40);
  c.quadraticCurveTo(w * .30, h * .50, w * .55, h * .40);
  c.quadraticCurveTo(w * .78, h * .50, w * .95, h * .40); c.stroke();
  for (let i = 0; i < 13; i++) {
    const t = i / 12, bx = w * (.05 + t * .90);
    const by = h * (.40 + Math.abs(Math.sin(t * Math.PI * 2)) * .055) + 10;
    circ(c, bx, by, 10.5); c.fillStyle = i % 2 ? '#ffb84d' : '#ffe9b8'; c.fill();
    circ(c, bx - 2.5, by - 2.5, 2.8); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
  }
  // cookie jars on the top
  for (const [jx, fill] of [[.505, '#c98d54'], [.565, '#e8b57e']]) {
    c.fillStyle = 'rgba(205,232,240,0.55)'; rr(c, w * jx, h * .075, 40, h * .125, 10); c.fill();
    c.fillStyle = fill;
    for (let i = 0; i < 5; i++) { circ(c, w * jx + 11 + (i % 2) * 18, h * (.115 + ((i / 2) | 0) * .035), 9); c.fill(); }
    c.fillStyle = '#8a5f38'; rr(c, w * jx - 3, h * .058, 46, 14, 7); c.fill();
    c.strokeStyle = 'rgba(140,175,190,0.8)'; c.lineWidth = 3.5;
    rr(c, w * jx, h * .075, 40, h * .125, 10); c.stroke();
  }
}
function stoolSprite(c, w, h, color) {
  const cx = w / 2;
  c.strokeStyle = '#6e4a2c'; c.lineWidth = 11; c.lineCap = 'round';
  line(c, cx - w * .20, h * .42, cx - w * .30, h * .97);
  line(c, cx + w * .20, h * .42, cx + w * .30, h * .97);
  line(c, cx, h * .46, cx, h * .98);
  c.strokeStyle = 'rgba(110,74,44,0.7)'; c.lineWidth = 7;
  line(c, cx - w * .27, h * .78, cx + w * .27, h * .78);
  c.fillStyle = shade(color, 0.78); ell(c, cx, h * .40, w * .40, h * .15); c.fill();
  c.fillStyle = grad(c, 0, h * .16, w, h * .3, shade(color, 1.16), color);
  ell(c, cx, h * .34, w * .40, h * .16); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 4;
  ell(c, cx, h * .34, w * .30, h * .115); c.stroke();
  circ(c, cx, h * .34, 7); c.fillStyle = shade(color, 0.75); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 3.5; c.setLineDash([7, 6]);
  ell(c, cx, h * .34, w * .345, h * .135); c.stroke();
  c.setLineDash([]);
  // brass foot ring
  c.strokeStyle = '#c9a24d'; c.lineWidth = 7;
  ell(c, cx, h * .80, w * .265, h * .042); c.stroke();
  c.strokeStyle = 'rgba(255,240,200,0.7)'; c.lineWidth = 3;
  c.beginPath(); c.ellipse(cx, h * .80, w * .265, h * .042, 0, Math.PI * 1.1, Math.PI * 1.7); c.stroke();
}
function partitionSprite(c, w, h) {
  c.fillStyle = 'rgba(0,0,0,0.14)'; rr(c, 12, 16, w - 14, h - 22, 18); c.fill();
  // frosted glass panel
  const g = c.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, 'rgba(196,228,222,0.92)'); g.addColorStop(.55, 'rgba(168,208,204,0.88)'); g.addColorStop(1, 'rgba(150,196,196,0.92)');
  c.fillStyle = g; rr(c, 14, 14, w - 28, h - 60, 14); c.fill();
  // soft silhouettes behind glass
  c.fillStyle = 'rgba(90,140,135,0.35)';
  ell(c, w * .28, h * .42, w * .13, h * .20); c.fill();
  ell(c, w * .72, h * .38, w * .10, h * .16); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.30)';
  c.beginPath(); c.moveTo(w * .34, 14); c.lineTo(w * .52, 14); c.lineTo(w * .30, h - 46); c.lineTo(w * .16, h - 46); c.closePath(); c.fill();
  // wood frame + mullions
  c.strokeStyle = '#8a5f38'; c.lineWidth = 16; rr(c, 14, 14, w - 28, h - 60, 14); c.stroke();
  c.fillStyle = '#8a5f38';
  for (let i = 1; i < 4; i++) c.fillRect(14 + i * (w - 28) / 4 - 5, 18, 10, h - 68);
  c.fillRect(18, h * .40, w - 36, 9);
  // planter box at base with leaves
  c.fillStyle = '#6e4a2c'; rr(c, 8, h - 52, w - 16, 42, 10); c.fill();
  c.fillStyle = '#8a5f38'; rr(c, 8, h - 52, w - 16, 13, 7); c.fill();
  // frosted dot frit fading down the glass
  c.fillStyle = 'rgba(255,255,255,0.5)';
  for (let j = 0; j < 4; j++) for (let i = 0; i < 14; i++) {
    circ(c, 34 + i * (w - 68) / 13, h * (.16 + j * .07), 4.5 - j * 0.7); c.fill();
  }
  // hanging vines from the top rail
  c.strokeStyle = '#2f8a58'; c.lineWidth = 4.5; c.lineCap = 'round';
  const Rv = rng(67);
  for (let i = 0; i < 6; i++) {
    const vx = w * (.12 + i * .155), vlen = h * (.16 + Rv() * .16);
    c.beginPath(); c.moveTo(vx, 20);
    c.quadraticCurveTo(vx + 14, 20 + vlen * .55, vx - 6, 20 + vlen); c.stroke();
    for (let k = 0; k < 4; k++) {
      ell(c, vx + (k % 2 ? 13 : -13), 34 + k * vlen / 4, 8, 14, k % 2 ? .7 : -.7);
      c.fillStyle = ['#3e9e6a', '#57b57e'][k % 2]; c.fill();
    }
  }
  const R = rng(61);
  for (let i = 0; i < 16; i++) {
    const lx = w * (0.07 + i * 0.057), lh = 26 + R() * 30;
    c.fillStyle = ['#3e9e6a', '#2f8a58', '#57b57e'][i % 3];
    ell(c, lx, h - 52 - lh / 2, 9, lh / 2 + 8, (R() - .5) * .7); c.fill();
  }
}
function rugSprite(c, w, h, base, accent) {
  // Dark outer edge + drop shadow so the rug boundary reads clearly
  // against any floor; deep base colour for strong contrast.
  c.fillStyle = 'rgba(30,18,12,0.35)'; rr(c, 0, 10, w, h - 10, 26); c.fill();
  c.fillStyle = shade(base, 0.62); rr(c, 0, 4, w, h - 8, 26); c.fill();
  c.fillStyle = base; rr(c, 7, 0, w - 14, h - 12, 22); c.fill();
  c.strokeStyle = accent; c.lineWidth = 12; rr(c, 24, 18, w - 48, h - 48, 16); c.stroke(); // wave100 bolder border
  c.strokeStyle = 'rgba(255,240,210,0.75)'; c.lineWidth = 3; rr(c, 44, 36, w - 88, h - 84, 12); c.stroke();
  // diamond medallions
  const dia = (x, y, s, col) => {
    c.save(); c.translate(x, y); c.rotate(Math.PI / 4);
    c.strokeStyle = col; c.lineWidth = 5; c.strokeRect(-s, -s, s * 2, s * 2);
    c.fillStyle = col; c.fillRect(-s * .3, -s * .3, s * .6, s * .6); c.restore();
  };
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++)
    dia(w * (.22 + i * .28), h * (.30 + j * .38), Math.min(w, h) * .078, i % 2 ? accent : 'rgba(255,240,210,0.55)');
  // corner quarter-medallions
  for (const [qx, qy] of [[62, 56], [w - 62, 56], [62, h - 64], [w - 62, h - 64]])
    dia(qx, qy, Math.min(w, h) * .04, accent);
  // fringe along both short ends
  c.strokeStyle = 'rgba(244,227,194,0.9)'; c.lineWidth = 4; c.lineCap = 'round';
  for (let i = 0; i < 16; i++) {
    const fy = 18 + i * (h - 44) / 15;
    line(c, 2, fy, 16, fy + (i % 2 ? 3 : -3));
    line(c, w - 2, fy, w - 16, fy + (i % 2 ? -3 : 3));
  }
}
// Clean doorway threshold: a slim brass strip inset in the floor
// with a soft shadow line either side. Mostly transparent so the
// two room floors meet naturally - no carpet strip between rooms.
// `vertical` draws the strip along the other axis for E-W doorways.
function doorMat(c, w, h, vertical = false) {
  c.save();
  if (vertical) { c.translate(w / 2, h / 2); c.rotate(Math.PI / 2); c.translate(-h / 2, -w / 2); const t = w; w = h; h = t; }
  const cy = h / 2;
  // recessed shadow groove
  c.fillStyle = 'rgba(40,30,20,0.28)';
  rr(c, 2, cy - h * 0.16, w - 4, h * 0.32, h * 0.14); c.fill();
  // walnut edge rails
  c.fillStyle = '#6e4f33';
  rr(c, 2, cy - h * 0.13, w - 4, h * 0.26, h * 0.11); c.fill();
  // brass strip with a centre highlight
  const g = c.createLinearGradient(0, cy - h * 0.07, 0, cy + h * 0.07);
  g.addColorStop(0, '#e8c97a'); g.addColorStop(0.5, '#c9a24d'); g.addColorStop(1, '#9a7a34');
  c.fillStyle = g;
  rr(c, 6, cy - h * 0.07, w - 12, h * 0.14, h * 0.06); c.fill();
  c.fillStyle = 'rgba(255,244,200,0.75)';
  rr(c, 10, cy - h * 0.022, w - 20, h * 0.045, h * 0.02); c.fill();
  // end caps + screws
  c.fillStyle = '#7d6234';
  for (const ex of [w * 0.045, w * 0.955]) { circ(c, ex, cy, h * 0.055); c.fill(); }
  c.restore();
}
function roundTable(c, w, h) {
  const cx = w / 2;
  c.fillStyle = '#54402c'; rr(c, cx - 14, h * .55, 28, h * .40, 8); c.fill();
  ell(c, cx, h * .96, w * .26, h * .045); c.fillStyle = '#3f2f20'; c.fill();
  c.fillStyle = '#7c522e'; ell(c, cx, h * .42, w * .48, h * .30); c.fill();
  c.fillStyle = grad(c, 0, h * .1, w, h * .6, '#eec493', '#d69c5c');
  ell(c, cx, h * .36, w * .48, h * .30); c.fill();
  c.strokeStyle = 'rgba(140,90,45,0.4)'; c.lineWidth = 4;
  ell(c, cx, h * .36, w * .38, h * .225); c.stroke();
  circ(c, w * .36, h * .30, 20); c.fillStyle = '#fdfaf2'; c.fill();
  circ(c, w * .36, h * .30, 13); c.fillStyle = '#6b4226'; c.fill();
  c.save(); c.translate(w * .64, h * .42); c.rotate(.3);
  c.fillStyle = '#b8577a'; rr(c, -30, -40, 60, 80, 6); c.fill();
  c.fillStyle = '#fdfaf2'; rr(c, -24, -34, 48, 68, 4); c.fill();
  c.restore();
  circ(c, cx, h * .30, 17); c.fillStyle = '#2f8f83'; c.fill();
  c.fillStyle = '#e07856';
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; circ(c, cx + Math.cos(a) * 15, h * .30 + Math.sin(a) * 11 - 8, 9); c.fill(); }
  circ(c, cx, h * .30 - 8, 8); c.fillStyle = '#ffd166'; c.fill();
  // plate with a croissant + coaster
  circ(c, w * .80, h * .62, 26); c.fillStyle = '#fdfaf2'; c.fill();
  circ(c, w * .80, h * .62, 19); c.strokeStyle = 'rgba(160,110,60,0.4)'; c.lineWidth = 3; c.stroke();
  ell(c, w * .80, h * .62, 17, 10, 0.4); c.fillStyle = '#e0a35c'; c.fill();
  c.strokeStyle = 'rgba(120,70,30,0.55)'; c.lineWidth = 3.5;
  c.beginPath(); c.arc(w * .80, h * .615, 10, Math.PI * 1.1, Math.PI * 1.9); c.stroke();
}
function armchair(c, w, h, color, pillow, leg, throwCol) {
  c.fillStyle = leg || '#5a3d24';
  rr(c, w * .12, h * .88, 14, h * .11, 5); c.fill();
  rr(c, w * .88 - 14, h * .88, 14, h * .11, 5); c.fill();
  c.fillStyle = shade(color, 0.8); rr(c, w * .10, h * .12, w * .80, h * .50, 40); c.fill();
  c.fillStyle = grad(c, 0, h * .05, w, h * .6, shade(color, 1.14), color);
  rr(c, w * .10, h * .06, w * .80, h * .50, 40); c.fill();
  c.fillStyle = shade(color, 1.06); rr(c, w * .24, h * .15, w * .52, h * .38, 30); c.fill();
  c.fillStyle = shade(color, 0.92);
  rr(c, w * .02, h * .36, w * .20, h * .52, 30); c.fill();
  rr(c, w * .78, h * .36, w * .20, h * .52, 30); c.fill();
  c.fillStyle = shade(color, 1.16);
  ell(c, w * .12, h * .38, w * .095, h * .065); c.fill();
  ell(c, w * .88, h * .38, w * .095, h * .065); c.fill();
  c.fillStyle = shade(color, 1.13); rr(c, w * .22, h * .56, w * .56, h * .24, 22); c.fill();
  c.fillStyle = shade(color, 0.86); rr(c, w * .10, h * .79, w * .80, h * .12, 18); c.fill();
  // small coral pillow tucked to the left, seat centre stays clear
  c.save(); c.translate(w * .33, h * .47); c.rotate(-.16);
  c.fillStyle = pillow || '#e07856'; rr(c, -w * .115, -h * .125, w * .23, h * .25, 18); c.fill();
  c.strokeStyle = 'rgba(255,240,210,0.65)'; c.lineWidth = 4; rr(c, -w * .085, -h * .095, w * .17, h * .19, 12); c.stroke();
  c.restore();
  c.fillStyle = 'rgba(0,0,0,0.18)';
  for (const bx of [.38, .5, .62]) { circ(c, w * bx, h * .30, 6); c.fill(); }
  // folded cream throw over the left arm
  c.fillStyle = throwCol || '#f4e3c2';
  c.beginPath(); c.moveTo(w * .015, h * .44);
  c.quadraticCurveTo(w * .10, h * .36, w * .20, h * .44);
  c.lineTo(w * .19, h * .74); c.quadraticCurveTo(w * .10, h * .80, w * .03, h * .72);
  c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 5;
  line(c, w * .03, h * .56, w * .195, h * .56);
  line(c, w * .032, h * .66, w * .192, h * .66);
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

  // long hair behind body (front view)
  if (m.hairStyle === 'long' && dir === 0) {
    c.fillStyle = m.hair;
    rr(c, cx - headR * 1.12, headY - headR * .6, headR * 2.24, h * .46, headR * .8); c.fill();
  }
  if (m.hairStyle === 'hijab' && dir !== 1) {
    c.fillStyle = shade(m.hair, 0.92);
    rr(c, cx - headR * 1.18, headY - headR * 1.05, headR * 2.36, h * .44, headR * 1.0); c.fill();
  }

  // legs / trousers (cuffs; shoes animated by renderer)
  c.fillStyle = m.pants;
  if (side) {
    rr(c, cx - w * .13, bodyY + bodyH - 8, w * .26, h * .155, 12); c.fill();
  } else {
    rr(c, cx - w * .20, bodyY + bodyH - 8, w * .17, h * .155, 12); c.fill();
    rr(c, cx + w * .03, bodyY + bodyH - 8, w * .17, h * .155, 12); c.fill();
  }
  c.fillStyle = 'rgba(255,255,255,0.18)';
  if (!side) { rr(c, cx - w * .20, bodyY + bodyH + h * .105, w * .17, 9, 4); c.fill(); rr(c, cx + w * .03, bodyY + bodyH + h * .105, w * .17, 9, 4); c.fill(); }

  // arms (behind torso edges, sleeves + hands)
  const arm = (ax, ay, len, ang) => {
    c.save(); c.translate(ax, ay); c.rotate(ang);
    c.fillStyle = m.top2; rr(c, -w * .075, 0, w * .15, len, w * .07); c.fill();
    circ(c, 0, len + 6, w * .068); c.fillStyle = m.skin; c.fill();
    c.restore();
  };
  if (side) {
    arm(cx - flip * w * .05, bodyY + h * .045, h * .24, flip * 0.10);
  } else {
    arm(cx - bodyW / 2 - w * .015, bodyY + h * .04, h * .235, 0.13);
    arm(cx + bodyW / 2 + w * .015, bodyY + h * .04, h * .235, -0.13);
  }

  // torso
  c.fillStyle = grad(c, 0, bodyY, w, bodyH, shade(m.top, 1.12), m.top);
  rr(c, cx - bodyW / 2, bodyY, bodyW, bodyH, w * .16); c.fill();
  c.fillStyle = m.top2; rr(c, cx - bodyW / 2, bodyY + bodyH - h * .045, bodyW, h * .045, 10); c.fill();
  if (dir === 1) { // backpack on the back
    c.fillStyle = m.accent; rr(c, cx - bodyW * .34, bodyY + h * .05, bodyW * .68, bodyH * .68, 20); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.16)'; rr(c, cx - bodyW * .34, bodyY + h * .05, bodyW * .68, bodyH * .20, 20); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.5)'; rr(c, cx - bodyW * .16, bodyY + bodyH * .42, bodyW * .32, bodyH * .22, 12); c.fill();
  } else if (!side) { // collar / zip / pocket detail
    c.fillStyle = m.accent;
    c.beginPath(); c.moveTo(cx - w * .11, bodyY + 2); c.lineTo(cx + w * .11, bodyY + 2); c.lineTo(cx, bodyY + h * .085); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 5; line(c, cx, bodyY + h * .085, cx, bodyY + bodyH - h * .05);
    c.fillStyle = 'rgba(255,255,255,0.28)'; rr(c, cx + bodyW * .16, bodyY + bodyH * .38, bodyW * .20, bodyH * .20, 8); c.fill();
  } else {
    c.fillStyle = 'rgba(255,255,255,0.28)'; rr(c, cx + flip * bodyW * .10 - bodyW * .10, bodyY + bodyH * .40, bodyW * .20, bodyH * .20, 8); c.fill();
  }

  // neck + head
  c.fillStyle = shade(m.skin, 0.92); rr(c, cx - w * .07, headY + headR * .62, w * .14, h * .07, 8); c.fill();
  const hx = side ? cx + flip * w * .045 : cx;
  if (!side) { // ears
    circ(c, cx - headR * .98, headY + headR * .12, headR * .20); c.fillStyle = m.skin; c.fill();
    circ(c, cx + headR * .98, headY + headR * .12, headR * .20); c.fill();
  }
  circ(c, hx, headY, headR); c.fillStyle = grad(c, 0, headY - headR, w, headR * 2, shade(m.skin, 1.06), m.skin); c.fill();
  if (side) { // nose bump
    circ(c, hx + flip * headR * .96, headY + headR * .18, headR * .17); c.fillStyle = m.skin; c.fill();
    circ(c, hx - flip * headR * .25, headY + headR * .14, headR * .20); c.fill(); // ear
  }

  // hair
  c.fillStyle = m.hair;
  if (dir === 1) { // back of head: hair covers almost everything
    if (m.hairStyle === 'hijab') {
      circ(c, hx, headY, headR * 1.06); c.fill();
      c.fillStyle = shade(m.hair, 0.9); rr(c, hx - headR * 1.05, headY + headR * .2, headR * 2.1, h * .20, headR * .7); c.fill();
    } else if (m.hairStyle === 'cap') {
      circ(c, hx, headY, headR); c.fillStyle = m.hair; c.fill();
      c.fillStyle = m.accent;
      c.beginPath(); c.arc(hx, headY - headR * .08, headR * 1.02, Math.PI, 0); c.closePath(); c.fill();
      rr(c, hx - headR * 1.02, headY - headR * .16, headR * 2.04, headR * .22, 10); c.fill();
    } else {
      circ(c, hx, headY - headR * .06, headR * 1.02); c.fill();
      c.strokeStyle = 'rgba(255,235,210,0.28)'; c.lineWidth = headR * .16; c.lineCap = 'round';
      c.beginPath(); c.arc(hx, headY - headR * .10, headR * .72, Math.PI * 1.15, Math.PI * 1.62); c.stroke();
      if (m.hairStyle === 'long') { rr(c, hx - headR * 1.05, headY, headR * 2.1, h * .30, headR * .8); c.fill(); }
      if (m.hairStyle === 'bun') { circ(c, hx, headY - headR * 1.02, headR * .42); c.fill(); }
      if (m.hairStyle === 'curly') for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; circ(c, hx + Math.cos(a) * headR * .82, headY - headR * .06 + Math.sin(a) * headR * .82, headR * .34); c.fill(); }
    }
  } else if (m.hairStyle === 'hijab') {
    // frame around face
    c.beginPath(); c.arc(hx, headY, headR * 1.07, 0, Math.PI * 2);
    c.arc(hx, headY + headR * .10, headR * .80, 0, Math.PI * 2, true); c.fill();
    c.fillStyle = shade(m.hair, 1.12);
    c.beginPath(); c.arc(hx, headY - headR * .18, headR * .92, Math.PI * 1.05, Math.PI * 1.95); c.lineWidth = headR * .20; c.strokeStyle = shade(m.hair, 1.12); c.stroke();
  } else if (m.hairStyle === 'cap') {
    c.fillStyle = m.hair;
    c.beginPath(); c.arc(hx, headY - headR * .28, headR * .98, Math.PI * .95, Math.PI * 2.05); c.closePath(); c.fill();
    c.fillStyle = m.accent;
    c.beginPath(); c.arc(hx, headY - headR * .22, headR * 1.0, Math.PI, 0); c.closePath(); c.fill();
    if (side) { ell(c, hx + flip * headR * 1.05, headY - headR * .30, headR * .55, headR * .16); c.fill(); }
    else { ell(c, hx, headY - headR * .30, headR * 1.02, headR * .20); c.fill(); }
    circ(c, hx, headY - headR * 1.22, headR * .16); c.fillStyle = shade(m.accent, 0.85); c.fill();
  } else if (m.hairStyle === 'curly') {
    for (let i = 0; i < 8; i++) {
      const a = Math.PI + i / 7 * Math.PI;
      circ(c, hx + Math.cos(a) * headR * .84, headY + Math.sin(a) * headR * .78 - headR * .10, headR * .36); c.fill();
    }
    circ(c, hx, headY - headR * .78, headR * .42); c.fill();
  } else if (m.hairStyle === 'bun') {
    circ(c, hx, headY - headR * 1.04, headR * .44); c.fill();
    c.beginPath(); c.arc(hx, headY - headR * .16, headR * 1.0, Math.PI * 1.02, Math.PI * 1.98);
    c.quadraticCurveTo(hx, headY - headR * .52, hx - headR, headY - headR * .16); c.closePath(); c.fill();
    circ(c, hx + headR * .55, headY - headR * .88, headR * .15); c.fillStyle = m.accent; c.fill();
  } else if (m.hairStyle === 'long') {
    c.beginPath(); c.arc(hx, headY - headR * .14, headR * 1.02, Math.PI * .98, Math.PI * 2.02);
    c.quadraticCurveTo(hx + headR * .4, headY - headR * .62, hx, headY - headR * .40);
    c.quadraticCurveTo(hx - headR * .5, headY - headR * .66, hx - headR * 1.02, headY - headR * .14);
    c.closePath(); c.fill();
    if (side) { rr(c, hx - flip * headR * 1.05, headY - headR * .5, headR * .62, h * .34, headR * .3); c.fill(); }
  } else { // short / grey
    c.beginPath(); c.arc(hx, headY - headR * .20, headR * 1.0, Math.PI * 1.0, Math.PI * 2.0);
    c.quadraticCurveTo(hx + headR * .55, headY - headR * .58, hx + headR * .1, headY - headR * .44);
    c.quadraticCurveTo(hx - headR * .6, headR * -.62 + headY, hx - headR, headY - headR * .20);
    c.closePath(); c.fill();
    if (m.hairStyle === 'grey') { // side tufts
      circ(c, hx - headR * .95, headY - headR * .05, headR * .26); c.fill();
      circ(c, hx + headR * .95, headY - headR * .05, headR * .26); c.fill();
    }
  }

  if (dir === 1) return; // no face from behind

  // face
  const eyeY = headY + headR * .10;
  c.fillStyle = '#2c2420';
  if (side) {
    ell(c, hx + flip * headR * .48, eyeY, headR * .085, headR * .13); c.fill();
    c.fillStyle = '#fff'; circ(c, hx + flip * headR * .51, eyeY - headR * .045, headR * .035); c.fill();
    c.strokeStyle = 'rgba(60,40,30,0.75)'; c.lineWidth = 5; c.lineCap = 'round';
    c.beginPath(); c.arc(hx + flip * headR * .55, headY + headR * .42, headR * .20, flip > 0 ? 0.15 : Math.PI - 1.1, flip > 0 ? 1.1 : Math.PI - 0.15); c.stroke();
    ell(c, hx + flip * headR * .30, headY + headR * .42, headR * .20, headR * .12);
    c.fillStyle = 'rgba(240,130,120,0.45)'; c.fill();
  } else {
    for (const s of [-1, 1]) {
      ell(c, hx + s * headR * .36, eyeY, headR * .095, headR * .14); c.fillStyle = '#2c2420'; c.fill();
      circ(c, hx + s * headR * .36 + headR * .03, eyeY - headR * .05, headR * .04); c.fillStyle = '#fff'; c.fill();
      c.strokeStyle = 'rgba(60,40,30,0.7)'; c.lineWidth = 5; c.lineCap = 'round';
      c.beginPath(); c.arc(hx + s * headR * .36, eyeY - headR * .24, headR * .16, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
      ell(c, hx + s * headR * .62, headY + headR * .44, headR * .20, headR * .12);
      c.fillStyle = 'rgba(240,130,120,0.40)'; c.fill();
    }
    c.strokeStyle = '#8a4a3a'; c.lineWidth = 6; c.lineCap = 'round';
    c.beginPath(); c.arc(hx, headY + headR * .40, headR * .26, Math.PI * .18, Math.PI * .82); c.stroke();
  }
  if (m.beard && !side) {
    c.fillStyle = 'rgba(35,32,42,0.88)';
    c.beginPath(); c.arc(hx, headY + headR * .28, headR * .82, Math.PI * .12, Math.PI * .88);
    c.quadraticCurveTo(hx, headY + headR * .52, hx - headR * .80, headY + headR * .30);
    c.closePath(); c.fill();
    c.strokeStyle = '#e8b088'; c.lineWidth = 6; c.lineCap = 'round';
    c.beginPath(); c.arc(hx, headY + headR * .52, headR * .20, Math.PI * .2, Math.PI * .8); c.stroke();
  }
  if (m.glasses) {
    c.strokeStyle = '#2f3a3a'; c.lineWidth = 6;
    if (side) { circ(c, hx + flip * headR * .48, eyeY, headR * .30); c.stroke(); line(c, hx + flip * headR * .20, eyeY - headR * .08, hx - flip * headR * .4, eyeY - headR * .14); }
    else {
      circ(c, hx - headR * .36, eyeY, headR * .30); c.stroke();
      circ(c, hx + headR * .36, eyeY, headR * .30); c.stroke();
      line(c, hx - headR * .06, eyeY - headR * .04, hx + headR * .06, eyeY - headR * .04);
    }
  }
}

/* ---------------- small utility sprites ---------------- */
function softDisc(c, w, h) { // white radial, tinted by renderer (shadow/glow)
  const g = c.createRadialGradient(w / 2, h / 2, 2, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.62, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
}
function ringSprite(c, w, h) {
  c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = w * .16;
  ell(c, w / 2, h / 2, w * .40, h * .40); c.stroke();
  c.strokeStyle = '#ffffff'; c.lineWidth = w * .085;
  ell(c, w / 2, h / 2, w * .40, h * .40); c.stroke();
}
function dotSprite(c, w, h) { // status dot: white rim, white core (tinted)
  circ(c, w / 2, h / 2, w * .46); c.fillStyle = '#ffffff'; c.fill();
  circ(c, w / 2, h / 2, w * .34); c.fillStyle = 'rgba(255,255,255,1)'; c.fill();
  circ(c, w * .40, h * .38, w * .11); c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
}
function roundedWhite(c, w, h) { c.fillStyle = '#ffffff'; rr(c, 2, 2, w - 4, h - 4, Math.min(w, h) * .22); c.fill(); }
function vignetteSprite(c, w, h) {
  const g = c.createRadialGradient(w / 2, h / 2, w * .30, w / 2, h / 2, w * .72);
  g.addColorStop(0, 'rgba(30,18,10,0)');
  g.addColorStop(0.75, 'rgba(30,18,10,0.10)');
  g.addColorStop(1, 'rgba(24,14,8,0.42)');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  const warm = c.createRadialGradient(w / 2, h * .38, 10, w / 2, h * .38, w * .6);
  warm.addColorStop(0, 'rgba(255,196,120,0.10)'); warm.addColorStop(1, 'rgba(255,196,120,0)');
  c.fillStyle = warm; c.fillRect(0, 0, w, h);
}
function wallFront(c, w, h) {
  c.fillStyle = grad(c, 0, 0, w, h, '#f3e7d3', '#e2d0b4');
  c.fillRect(0, 0, w, h);
  // wainscot panel lines
  c.strokeStyle = 'rgba(140,105,62,0.42)'; c.lineWidth = 5;
  rr(c, 18, h * .30, w - 36, h * .56, 10); c.stroke();
  c.fillStyle = 'rgba(184,140,60,0.65)'; c.fillRect(0, h * .24, w, 5); // wave100 brass chair rail
  c.fillStyle = 'rgba(150,118,80,0.16)'; c.fillRect(0, h * .20, w, 7);
  c.fillStyle = 'rgba(90,64,38,0.72)'; c.fillRect(0, h - 14, w, 14); // skirting
  c.fillStyle = 'rgba(255,250,238,0.65)'; c.fillRect(0, 0, w, 8);
  // subtle damask dots + picture rail + panel corner ticks
  c.fillStyle = 'rgba(180,145,100,0.16)';
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const dx = w * (0.14 + i * 0.24 + (j % 2) * 0.12), dy = h * (0.10 + j * 0.22);
    ell(c, dx, dy, 5, 8, 0.5); c.fill();
  }
  c.fillStyle = 'rgba(150,118,80,0.35)'; c.fillRect(0, h * .055, w, 5);
  c.fillStyle = 'rgba(255,250,238,0.5)'; c.fillRect(0, h * .055 + 5, w, 3);
  c.strokeStyle = 'rgba(150,118,80,0.28)'; c.lineWidth = 3.5;
  rr(c, 30, h * .36, w - 60, h * .44, 8); c.stroke();
}
function wallTop(c, w, h) {
  c.fillStyle = grad(c, 0, 0, w, h, '#fbf3e2', '#ecdcc0');
  c.fillRect(0, 0, w, h);
  c.fillStyle = 'rgba(184,140,60,0.70)'; c.fillRect(0, h - 9, w, 9); // wave100 brass cornice edge
  c.fillStyle = 'rgba(255,255,255,0.8)'; c.fillRect(0, 0, w, 6);
  // cornice steps
  c.fillStyle = 'rgba(180,150,108,0.30)'; c.fillRect(0, h * .30, w, 5);
  c.fillStyle = 'rgba(255,252,244,0.75)'; c.fillRect(0, h * .30 + 5, w, 4);
  c.fillStyle = 'rgba(180,150,108,0.22)'; c.fillRect(0, h * .62, w, 4);
  c.fillStyle = 'rgba(255,252,244,0.55)'; c.fillRect(0, h * .62 + 4, w, 3);
}
function windowSprite(c, w, h) {
  c.fillStyle = 'rgba(0,0,0,0.16)'; rr(c, 10, 14, w - 12, h - 20, 16); c.fill();
  c.fillStyle = '#f7efe0'; rr(c, 4, 4, w - 8, h - 14, 16); c.fill();
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#7ec8f2'); g.addColorStop(.55, '#cdeef7'); g.addColorStop(1, '#b7e3b0'); // wave100 blue sky
  c.fillStyle = g; rr(c, 18, 18, w - 36, h - 42, 10); c.fill();
  c.save(); rr(c, 18, 18, w - 36, h - 42, 10); c.clip();
  circ(c, w * .78, h * .26, 38); c.fillStyle = 'rgba(255,214,110,0.55)'; c.fill();
  circ(c, w * .78, h * .26, 27); c.fillStyle = '#ffe9a8'; c.fill();
  c.fillStyle = 'rgba(255,255,255,0.85)';
  ell(c, w * .30, h * .28, 52, 20); c.fill(); ell(c, w * .42, h * .22, 40, 17); c.fill();
  c.fillStyle = 'rgba(52,138,82,0.92)';
  ell(c, w * .16, h * .92, w * .34, h * .30); c.fill();
  ell(c, w * .84, h * .95, w * .36, h * .32); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.20)';
  c.beginPath(); c.moveTo(w * .4, 0); c.lineTo(w * .62, 0); c.lineTo(w * .34, h); c.lineTo(w * .16, h); c.closePath(); c.fill();
  c.restore();
  c.fillStyle = '#f7efe0';
  c.fillRect(w / 2 - 7, 14, 14, h - 34);
  c.fillRect(14, h * .48, w - 28, 12);
  // birds outside + warm light shaft into the room
  c.strokeStyle = 'rgba(60,80,100,0.75)'; c.lineWidth = 4; c.lineCap = 'round';
  for (const [bx, by] of [[.30, .44], [.42, .52]]) {
    c.beginPath(); c.arc(w * bx - 10, h * by, 10, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
    c.beginPath(); c.arc(w * bx + 10, h * by, 10, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
  }
  const shaft = c.createLinearGradient(0, 0, w * .4, h);
  shaft.addColorStop(0, 'rgba(255,226,160,0.34)'); shaft.addColorStop(1, 'rgba(255,226,160,0)');
  c.fillStyle = shaft;
  c.beginPath(); c.moveTo(w * .30, h * .06); c.lineTo(w * .88, h * .06);
  c.lineTo(w * .62, h * .96); c.lineTo(w * .06, h * .96); c.closePath(); c.fill();
  // curtains tied back at both sides
  for (const s of [-1, 1]) {
    c.fillStyle = s < 0 ? '#e07856' : '#e8835f';
    c.beginPath();
    c.moveTo(w / 2 + s * w * .485, h * .02);
    c.quadraticCurveTo(w / 2 + s * w * .36, h * .40, w / 2 + s * w * .43, h * .58);
    c.quadraticCurveTo(w / 2 + s * w * .49, h * .78, w / 2 + s * w * .47, h * .94);
    c.lineTo(w / 2 + s * w * .345, h * .94);
    c.quadraticCurveTo(w / 2 + s * w * .32, h * .58, w / 2 + s * w * .33, h * .28);
    c.quadraticCurveTo(w / 2 + s * w * .35, h * .10, w / 2 + s * w * .485, h * .02);
    c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.16)'; c.lineWidth = 4;
    line(c, w / 2 + s * w * .41, h * .08, w / 2 + s * w * .40, h * .92);
    c.fillStyle = '#f4b942';
    ell(c, w / 2 + s * w * .415, h * .58, 12, 8, s * .5); c.fill();
  }
  // curtain rod with finials
  c.strokeStyle = '#8a5f38'; c.lineWidth = 9; c.lineCap = 'round';
  line(c, w * .015, h * .035, w * .985, h * .035);
  circ(c, w * .015, h * .035, 11); c.fillStyle = '#b8863c'; c.fill();
  circ(c, w * .985, h * .035, 11); c.fill();
  // flower box along the sill
  c.fillStyle = '#a6533c'; rr(c, w * .34, h - 36, w * .42, 28, 8); c.fill();
  for (let i = 0; i < 7; i++)
    flowerDot(c, w * (.385 + i * .058), h - 42, 12, ['#ff9db0', '#ffd166', '#f7c3d4'][i % 3], '#fff3d6');
  // sill plant
  c.fillStyle = '#c96a45'; rr(c, w * .12, h - 34, 40, 26, 6); c.fill();
  c.fillStyle = '#3e9e6a';
  for (let i = -2; i <= 2; i++) { ell(c, w * .12 + 20 + i * 11, h - 44 - (2 - Math.abs(i)) * 7, 8, 17, i * .45); c.fill(); }
}

/* ---------------- v2 sprites: types 17..34 + decor ----------------
   Same visual language as v1 (warm wood, teal, coral, mustard, cream,
   soft gradients, rounded shapes) with richer detail. Flat ground
   items (pond, path, round rug) are painted top-down; upright items
   use the same gentle front view as the v1 furniture. */
function flowerDot(c, x, y, r, petal, center) {
  c.fillStyle = petal;
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2 - Math.PI / 2;
    ell(c, x + Math.cos(a) * r * .72, y + Math.sin(a) * r * .72, r * .55, r * .40, a); c.fill();
  }
  circ(c, x, y, r * .42); c.fillStyle = center; c.fill();
}
function leafBlob(c, x, y, r, cols, R) {
  for (let i = 0; i < 9; i++) {
    const a = R() * Math.PI * 2, d = R() * r * .55;
    circ(c, x + Math.cos(a) * d, y + Math.sin(a) * d * .82, r * (.42 + R() * .30));
    c.fillStyle = cols[(R() * cols.length) | 0]; c.fill();
  }
  circ(c, x, y, r * .62); c.fillStyle = cols[0]; c.fill();
}
function sparkle(c, x, y, s, col) {
  c.fillStyle = col;
  c.beginPath();
  c.moveTo(x, y - s); c.quadraticCurveTo(x, y, x + s, y);
  c.quadraticCurveTo(x, y, x, y + s); c.quadraticCurveTo(x, y, x - s, y);
  c.quadraticCurveTo(x, y, x, y - s); c.fill();
}

/* --- 17 tree (0 lush, 1 blossom, 2 pine) --- */
function treeSprite(c, w, h, variant) {
  const cx = w / 2, R = rng(100 + variant * 37);
  if (variant === 2) { // pine
    c.fillStyle = '#6e4a2c';
    c.beginPath(); c.moveTo(cx - 16, h * .99); c.lineTo(cx - 9, h * .62);
    c.lineTo(cx + 9, h * .62); c.lineTo(cx + 16, h * .99); c.closePath(); c.fill();
    ell(c, cx, h * .985, w * .17, 12); c.fillStyle = '#54381f'; c.fill();
    const tiers = 5;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1), ty = h * (.10 + t * .52), tw = w * (.15 + t * .30);
      c.fillStyle = ['#2e6b45', '#35794e', '#2f8a58'][i % 3];
      c.beginPath(); c.moveTo(cx, ty - h * .10);
      c.quadraticCurveTo(cx + tw * .55, ty + h * .03, cx + tw, ty + h * .13);
      c.quadraticCurveTo(cx + tw * .45, ty + h * .085, cx, ty + h * .13);
      c.quadraticCurveTo(cx - tw * .45, ty + h * .085, cx - tw, ty + h * .13);
      c.quadraticCurveTo(cx - tw * .55, ty + h * .03, cx, ty - h * .10);
      c.fill();
      c.fillStyle = 'rgba(255,240,200,0.20)';
      ell(c, cx - tw * .38, ty + h * .045, tw * .30, h * .022, -0.35); c.fill();
    }
    for (let i = 0; i < 14; i++) { // cones + warm lights
      circ(c, cx + (R() - .5) * w * .72, h * (.22 + R() * .5), 6);
      c.fillStyle = i % 3 ? '#8a5f38' : '#ffd166'; c.fill();
    }
    return;
  }
  // trunk with branches + root flare
  c.strokeStyle = '#6e4a2c'; c.lineCap = 'round';
  c.lineWidth = 34; line(c, cx, h * .99, cx - 4, h * .58);
  c.lineWidth = 17;
  line(c, cx - 4, h * .66, cx - w * .24, h * .44);
  line(c, cx - 2, h * .62, cx + w * .25, h * .42);
  line(c, cx - 4, h * .58, cx + w * .05, h * .34);
  c.strokeStyle = 'rgba(60,38,20,0.55)'; c.lineWidth = 5;
  line(c, cx - 9, h * .96, cx - 11, h * .66); line(c, cx + 7, h * .94, cx + 4, h * .70);
  ell(c, cx, h * .99, w * .19, 13); c.fillStyle = '#54381f'; c.fill();
  c.fillStyle = '#7c522e';
  ell(c, cx - w * .13, h * .975, w * .09, 10, 0.3); c.fill();
  ell(c, cx + w * .13, h * .975, w * .09, 10, -0.3); c.fill();
  const cols = variant === 1
    ? ['#f2a9c0', '#f7c3d4', '#e98cae', '#fbe3ec']
    : ['#3e9e6a', '#2f8a58', '#57b57e', '#2e6b45'];
  const blobs = [[0, .34, .27], [-.20, .44, .20], [.20, .44, .21], [-.11, .25, .19], [.12, .24, .18], [0, .50, .20]];
  for (const [bx, by, br] of blobs)
    leafBlob(c, cx + bx * w, h * by, br * w, cols, R);
  // sunlit rim + fruit / blossom accents + falling petals or leaves
  c.strokeStyle = variant === 1 ? 'rgba(255,245,248,0.75)' : 'rgba(255,240,190,0.55)';
  c.lineWidth = 7; c.lineCap = 'round';
  c.beginPath(); c.arc(cx - w * .05, h * .34, w * .27, Math.PI * 1.08, Math.PI * 1.55); c.stroke();
  for (let i = 0; i < 22; i++) {
    const a = R() * Math.PI * 2, d = R() * w * .34;
    circ(c, cx + Math.cos(a) * d, h * .32 + Math.sin(a) * d * .8, variant === 1 ? 6 : 7);
    c.fillStyle = variant === 1 ? '#fff5f8' : (i % 4 ? '#e07856' : '#ffd166'); c.fill();
  }
  for (let i = 0; i < 8; i++) {
    ell(c, cx + (R() - .5) * w * .8, h * (.62 + R() * .3), 8, 5, R() * 3);
    c.fillStyle = variant === 1 ? 'rgba(247,195,212,0.85)' : 'rgba(87,181,126,0.8)'; c.fill();
  }
  // tiny birdhouse on the trunk
  c.fillStyle = '#c96a45'; rr(c, cx + w * .10, h * .60, 34, 40, 6); c.fill();
  c.fillStyle = '#8a4a2a';
  c.beginPath(); c.moveTo(cx + w * .10 - 5, h * .60); c.lineTo(cx + w * .10 + 17, h * .60 - 18);
  c.lineTo(cx + w * .10 + 39, h * .60); c.closePath(); c.fill();
  circ(c, cx + w * .10 + 17, h * .60 + 16, 8); c.fillStyle = '#3a2a1c'; c.fill();
}


// Animated koi for the terrace pond: top-down, head +x, two tail
// frames (tail bent left/right) the renderer alternates while swimming.
function koiSprite(c, w, h, body, patch, tailBend) {
  const cx = w / 2, cy = h / 2;
  c.save(); c.translate(cx, cy);
  // tail fin
  c.fillStyle = body; c.globalAlpha = 0.85;
  c.beginPath(); c.moveTo(-w * .30, 0);
  c.quadraticCurveTo(-w * .46, -h * .30 + tailBend * h * .18, -w * .48, -h * .34 + tailBend * h * .22);
  c.quadraticCurveTo(-w * .40, tailBend * h * .10, -w * .48, h * .34 + tailBend * h * .22);
  c.quadraticCurveTo(-w * .46, h * .30 + tailBend * h * .18, -w * .30, 0);
  c.fill(); c.globalAlpha = 1;
  // side fins
  c.globalAlpha = 0.75;
  for (const sg of [-1, 1]) {
    c.beginPath(); c.moveTo(w * .02, sg * h * .16);
    c.quadraticCurveTo(-w * .10, sg * h * .42, -w * .20, sg * h * .40);
    c.quadraticCurveTo(-w * .12, sg * h * .14, w * .02, sg * h * .16); c.fill();
  }
  c.globalAlpha = 1;
  // body
  const g = c.createLinearGradient(0, -h * .24, 0, h * .24);
  g.addColorStop(0, body); g.addColorStop(.5, patch); g.addColorStop(1, body);
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(w * .46, 0);
  c.quadraticCurveTo(w * .30, -h * .26, -w * .05, -h * .20);
  c.quadraticCurveTo(-w * .30, -h * .12, -w * .34, 0);
  c.quadraticCurveTo(-w * .30, h * .12, -w * .05, h * .20);
  c.quadraticCurveTo(w * .30, h * .26, w * .46, 0);
  c.fill();
  // colour patches
  c.fillStyle = patch; c.globalAlpha = 0.9;
  ell(c, w * .16, -h * .05, w * .13, h * .13); c.fill();
  ell(c, -w * .14, h * .06, w * .10, h * .10); c.fill();
  c.globalAlpha = 1;
  // dorsal highlight + eyes + mouth
  c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 3; c.lineCap = 'round';
  c.beginPath(); c.moveTo(w * .38, 0); c.quadraticCurveTo(w * .05, -h * .05, -w * .28, tailBend * h * .05); c.stroke();
  c.fillStyle = '#22303a';
  circ(c, w * .34, -h * .11, 4); c.fill();
  circ(c, w * .34, h * .11, 4); c.fill();
  c.restore();
}


// Grandma Rose, the cleaning NPC: grey bun, glasses, floral dress,
// white apron. dir 0 south, 1 north (back), 2 west, 3 east.
function grandmaSprite(c, w, h, dir) {
  const cx = w / 2, side = dir === 2 || dir === 3, flip = dir === 2 ? -1 : 1;
  const headR = w * 0.29, headY = h * 0.30;
  const skin = '#f2c49b', dress = '#7a5fa8', dress2 = '#644a8f';
  // dress skirt (trapezoid) + hem
  c.fillStyle = grad(c, 0, h * .48, w, h * .42, shade(dress, 1.1), dress2);
  c.beginPath();
  const topW = side ? w * .24 : w * .30, botW = side ? w * .30 : w * .42;
  c.moveTo(cx - topW, h * .48); c.lineTo(cx + topW, h * .48);
  c.lineTo(cx + botW, h * .90); c.lineTo(cx - botW, h * .90);
  c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.35)';
  for (const [fx, fy] of [[-.18,.62],[.14,.70],[-.05,.80],[.22,.58],[-.26,.78]]) {
    if (side && fx < 0) continue;
    circ(c, cx + fx * w * (side ? .6 : 1), fy * h, 5); c.fill();
  }
  // apron (front + sides), pocket, straps
  if (dir !== 1) {
    c.fillStyle = '#fdf6ec';
    const aw = side ? w * .20 : w * .24;
    const ax = side ? cx + flip * w * .06 : cx;
    c.beginPath();
    c.moveTo(ax - aw, h * .52); c.lineTo(ax + aw, h * .52);
    c.lineTo(ax + aw * 1.25, h * .86); c.lineTo(ax - aw * 1.25, h * .86);
    c.closePath(); c.fill();
    c.strokeStyle = 'rgba(180,140,90,0.6)'; c.lineWidth = 3;
    rr(c, ax - aw * .45, h * .70, aw * .9, h * .10, 8); c.stroke();
    c.fillStyle = '#e8b4c8'; circ(c, ax, h * .60, 7); c.fill();
  } else { // apron bow on the back
    c.fillStyle = '#fdf6ec';
    ell(c, cx - w * .13, h * .55, w * .13, h * .045); c.fill();
    ell(c, cx + w * .13, h * .55, w * .13, h * .045); c.fill();
    circ(c, cx, h * .55, 8); c.fill();
  }
  // arms: cardigan sleeves + hands (slightly hunched, forward)
  const arm = (ax, ay, ang) => {
    c.save(); c.translate(ax, ay); c.rotate(ang);
    c.fillStyle = '#b8577a'; rr(c, -w * .07, 0, w * .14, h * .22, w * .06); c.fill();
    circ(c, 0, h * .235, w * .062); c.fillStyle = skin; c.fill();
    c.restore();
  };
  if (side) arm(cx + flip * w * .10, h * .52, flip * -0.35);
  else { arm(cx - w * .33, h * .52, 0.30); arm(cx + w * .33, h * .52, -0.30); }
  // head
  circ(c, cx, headY, headR); c.fillStyle = skin; c.fill();
  // grey hair: cap + bun
  c.fillStyle = '#e8e6e2';
  c.beginPath(); c.arc(cx, headY - headR * .18, headR * 1.02, Math.PI * 0.95, Math.PI * 2.05); c.fill();
  circ(c, cx + (side ? -flip * headR * .55 : 0), headY - headR * 1.02, headR * .42); c.fill();
  c.fillStyle = '#cfccc6';
  circ(c, cx + (side ? -flip * headR * .55 : 0), headY - headR * 1.02, headR * .26); c.fill();
  if (dir === 1) { // back of head mostly hair
    circ(c, cx, headY, headR * .98); c.fillStyle = '#e8e6e2'; c.fill();
    circ(c, cx, headY - headR * 1.02, headR * .42); c.fillStyle = '#d8d5d0'; c.fill();
  } else {
    // rosy cheeks, smile, glasses
    c.fillStyle = 'rgba(240,140,140,0.55)';
    const cheekX = side ? flip * headR * .45 : headR * .55;
    circ(c, cx + cheekX, headY + headR * .34, headR * .20); c.fill();
    if (!side) { circ(c, cx - cheekX, headY + headR * .34, headR * .20); c.fill(); }
    c.strokeStyle = '#8a5a44'; c.lineWidth = 4; c.lineCap = 'round';
    c.beginPath();
    if (side) c.arc(cx + flip * headR * .52, headY + headR * .30, headR * .22, 0.3, 1.9);
    else c.arc(cx, headY + headR * .22, headR * .34, 0.25, Math.PI - 0.25);
    c.stroke();
    c.strokeStyle = '#5a4a6a'; c.lineWidth = 4;
    const eyeY = headY + headR * .02;
    if (side) {
      circ(c, cx + flip * headR * .42, eyeY, headR * .30); c.stroke();
      circ(c, cx + flip * headR * .42, eyeY, 4); c.fillStyle = '#2c3038'; c.fill();
    } else {
      circ(c, cx - headR * .38, eyeY, headR * .30); c.stroke();
      circ(c, cx + headR * .38, eyeY, headR * .30); c.stroke();
      line(c, cx - headR * .08, eyeY, cx + headR * .08, eyeY);
      c.fillStyle = '#2c3038';
      circ(c, cx - headR * .38, eyeY, 4.5); c.fill();
      circ(c, cx + headR * .38, eyeY, 4.5); c.fill();
    }
  }
  // slippers
  c.fillStyle = '#8a5a7a';
  if (side) { ell(c, cx + flip * w * .08, h * .945, w * .13, h * .035); c.fill(); }
  else {
    ell(c, cx - w * .16, h * .945, w * .13, h * .035); c.fill();
    ell(c, cx + w * .16, h * .945, w * .13, h * .035); c.fill();
  }
}
// Broom (handle up, straw head down) and duster cloth for Grandma.
function broomSprite(c, w, h) {
  const cx = w / 2;
  c.strokeStyle = '#a8763e'; c.lineWidth = 9; c.lineCap = 'round';
  line(c, cx, 6, cx, h * .62);
  c.fillStyle = '#e3b959';
  c.beginPath();
  c.moveTo(cx - 7, h * .60); c.lineTo(cx + 7, h * .60);
  c.lineTo(cx + w * .42, h * .97); c.lineTo(cx - w * .42, h * .97);
  c.closePath(); c.fill();
  c.strokeStyle = 'rgba(160,110,40,0.7)'; c.lineWidth = 3;
  for (let i = -3; i <= 3; i++) line(c, cx + i * 3, h * .64, cx + i * w * .11, h * .95);
  c.fillStyle = '#b8577a'; rr(c, cx - 13, h * .56, 26, 14, 6); c.fill();
}
function dusterSprite(c, w, h) {
  // fluffy feather duster: handle + soft plumes
  const cx = w / 2;
  c.strokeStyle = '#a8763e'; c.lineWidth = 8; c.lineCap = 'round';
  line(c, cx, h * .98, cx, h * .55);
  const cols = ['#f7c3d4', '#fdf6ec', '#a8d8ea', '#f7c3d4'];
  for (let i = 0; i < 14; i++) {
    const a = -Math.PI / 2 + (i / 13 - .5) * 1.5;
    const len = h * (0.34 + (i % 3) * 0.07);
    c.strokeStyle = cols[i % 4]; c.lineWidth = 9;
    line(c, cx, h * .58, cx + Math.cos(a) * len, h * .58 + Math.sin(a) * len);
  }
}

/* --- 18 pond (top-down) --- */
function pondSprite(c, w, h) {
  const cx = w / 2, cy = h / 2, R = rng(181);
  // stone rim
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * Math.PI * 2;
    const sx = cx + Math.cos(a) * w * .455, sy = cy + Math.sin(a) * h * .44;
    c.save(); c.translate(sx, sy); c.rotate(a + Math.PI / 2);
    c.fillStyle = shade('#a89a84', 0.9 + R() * 0.22);
    rr(c, -w * .055, -h * .055, w * .11, h * .11, 16); c.fill();
    c.fillStyle = 'rgba(255,250,235,0.35)';
    rr(c, -w * .04, -h * .045, w * .07, h * .035, 8); c.fill();
    c.restore();
  }
  // water
  const g = c.createRadialGradient(cx - w * .12, cy - h * .14, 20, cx, cy, w * .5);
  g.addColorStop(0, '#7fd4d9'); g.addColorStop(.55, '#3fa8b8'); g.addColorStop(1, '#2b7f96');
  ell(c, cx, cy, w * .435, h * .415); c.fillStyle = g; c.fill();
  c.save(); ell(c, cx, cy, w * .435, h * .415); c.clip();
  // depth patches + ripple arcs
  c.fillStyle = 'rgba(20,90,110,0.30)';
  ell(c, cx + w * .18, cy + h * .16, w * .22, h * .20); c.fill();
  ell(c, cx - w * .24, cy - h * .10, w * .16, h * .15); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 4; c.lineCap = 'round';
  for (const [rx, ry, rr2] of [[-.20, .12, .10], [.24, -.16, .13], [.05, .26, .08], [-.30, -.22, .07]]) {
    ell(c, cx + rx * w, cy + ry * h, rr2 * w, rr2 * h * .8); c.stroke();
    ell(c, cx + rx * w, cy + ry * h, rr2 * w * .62, rr2 * h * .5); c.stroke();
  }
  // koi are animated by the renderer (koi0..koi3 sprites)
  // lily pads + lotus
  const pad = (x, y, r) => {
    c.fillStyle = '#3e9e6a';
    c.beginPath(); c.moveTo(x, y);
    c.arc(x, y, r, 0.5, Math.PI * 2 - 0.5); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 3;
    c.beginPath(); c.arc(x, y, r * .68, 0.7, Math.PI * 1.7); c.stroke();
  };
  pad(cx - w * .30, cy - h * .20, 34); pad(cx + w * .31, cy + h * .20, 40); pad(cx + w * .16, cy + h * .30, 26);
  flowerDot(c, cx + w * .31, cy + h * .17, 17, '#f7c3d4', '#ffd166');
  flowerDot(c, cx - w * .30, cy - h * .24, 13, '#fbe3ec', '#ffd166');
  for (let i = 0; i < 12; i++)
    sparkle(c, cx + (R() - .5) * w * .74, cy + (R() - .5) * h * .66, 7 + R() * 6, 'rgba(255,255,255,0.75)');
  c.restore();
  // reeds at the rim
  c.strokeStyle = '#2f8a58'; c.lineWidth = 6; c.lineCap = 'round';
  for (const bx of [.06, .10, .90, .94]) {
    for (let i = -1; i <= 1; i++)
      line(c, w * bx + i * 9, h * .88, w * bx + i * 16, h * (.58 + Math.abs(i) * .05));
    ell(c, w * bx, h * .56, 7, 17); c.fillStyle = '#8a5f38'; c.fill();
  }
}

/* --- 19 bench --- */
function benchSprite(c, w, h, variant) {
  const wood = variant ? '#a9713d' : '#b9834f', iron = '#3a4a4a';
  // iron side frames
  c.strokeStyle = iron; c.lineWidth = 13; c.lineCap = 'round';
  for (const sx of [.09, .91]) {
    line(c, w * sx, h * .30, w * sx, h * .96);
    line(c, w * sx, h * .62, w * (sx + (sx < .5 ? .055 : -.055)), h * .62);
    c.beginPath(); c.arc(w * sx, h * .80, w * .035, 0, Math.PI * 2); c.stroke();
  }
  ell(c, w * .09, h * .97, w * .055, 8); c.fillStyle = iron; c.fill();
  ell(c, w * .91, h * .97, w * .055, 8); c.fill();
  // back slats
  for (let i = 0; i < 3; i++) {
    const y = h * (.08 + i * .17);
    c.fillStyle = grad(c, 0, y, w, h * .13, shade(wood, 1.14), wood);
    rr(c, w * .05, y, w * .90, h * .125, 14); c.fill();
    c.strokeStyle = 'rgba(110,66,30,0.35)'; c.lineWidth = 3;
    line(c, w * .09, y + h * .062, w * .91, y + h * .062);
    c.fillStyle = '#5a3d24';
    circ(c, w * .09, y + h * .062, 5); c.fill(); circ(c, w * .91, y + h * .062, 5); c.fill();
  }
  // seat slats (front edge lower)
  for (let i = 0; i < 3; i++) {
    const y = h * (.585 + i * .10);
    c.fillStyle = grad(c, 0, y, w, h * .10, shade(wood, 1.18 - i * .06), shade(wood, 1.02 - i * .06));
    rr(c, w * .045, y, w * .91, h * .095, 12); c.fill();
  }
  c.fillStyle = shade(wood, 0.78); rr(c, w * .045, h * .875, w * .91, h * .05, 10); c.fill();
  // iron legs below the seat front
  c.strokeStyle = iron; c.lineWidth = 13; c.lineCap = 'round';
  line(c, w * .09, h * .90, w * .09, h * .965);
  line(c, w * .91, h * .90, w * .91, h * .965);
  // cushion + book + mug left on the seat
  c.fillStyle = variant ? '#2f8f83' : '#e07856';
  rr(c, w * .14, h * .60, w * .30, h * .12, 20); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 4;
  rr(c, w * .165, h * .62, w * .25, h * .08, 15); c.stroke();
  c.save(); c.translate(w * .68, h * .665); c.rotate(-0.10);
  c.fillStyle = '#b8577a'; rr(c, -42, -13, 84, 26, 6); c.fill();
  c.fillStyle = '#fdfaf2'; rr(c, -36, -9, 72, 18, 4); c.fill();
  c.strokeStyle = 'rgba(100,110,130,0.6)'; c.lineWidth = 3; line(c, 0, -9, 0, 9);
  c.restore();
  c.fillStyle = '#f4b942'; rr(c, w * .845, h * .615, 28, 34, 7); c.fill();
  ell(c, w * .845 + 14, h * .615 + 3, 14, 6); c.fillStyle = '#6b4226'; c.fill();
}

/* --- 20 arcade cabinet --- */
function arcadeSprite(c, w, h, variant) {
  const body = variant ? '#2f8f83' : '#6a4a9e', trim = variant ? '#ffd166' : '#ff9db0';
  // side body with slight perspective
  c.fillStyle = shade(body, 0.72);
  c.beginPath(); c.moveTo(w * .86, h * .06); c.lineTo(w * .98, h * .13);
  c.lineTo(w * .98, h * .97); c.lineTo(w * .86, h * .97); c.closePath(); c.fill();
  c.fillStyle = grad(c, 0, 0, w, h, shade(body, 1.12), body);
  rr(c, w * .06, h * .04, w * .82, h * .94, 26); c.fill();
  c.fillStyle = trim; rr(c, w * .06, h * .04, w * .82, h * .045, 20); c.fill();
  // marquee with lights + star
  c.fillStyle = '#2c2440'; rr(c, w * .13, h * .105, w * .68, h * .115, 16); c.fill();
  const glow = c.createRadialGradient(w * .47, h * .16, 6, w * .47, h * .16, w * .42);
  glow.addColorStop(0, 'rgba(255,209,102,0.55)'); glow.addColorStop(1, 'rgba(255,209,102,0)');
  c.fillStyle = glow; c.fillRect(w * .05, h * .02, w * .85, h * .3);
  sparkle(c, w * .47, h * .162, 26, '#ffd166');
  for (let i = 0; i < 7; i++) {
    circ(c, w * (.18 + i * .097), h * .125, 6);
    c.fillStyle = i % 2 ? '#7ee0c8' : '#ff9db0'; c.fill();
    circ(c, w * (.18 + i * .097), h * .20, 6); c.fill();
  }
  // screen bezel + pixel game
  c.fillStyle = '#22262f'; rr(c, w * .12, h * .255, w * .70, h * .34, 20); c.fill();
  const sg = c.createLinearGradient(0, h * .27, 0, h * .58);
  sg.addColorStop(0, '#1d2f5e'); sg.addColorStop(1, '#123a4a');
  c.fillStyle = sg; rr(c, w * .165, h * .285, w * .61, h * .28, 12); c.fill();
  c.save(); rr(c, w * .165, h * .285, w * .61, h * .28, 12); c.clip();
  const R = rng(variant ? 77 : 71);
  c.fillStyle = 'rgba(255,255,255,0.9)';
  for (let i = 0; i < 26; i++) c.fillRect(w * (.18 + R() * .58), h * (.29 + R() * .26), 4, 4);
  // pixel invader
  const px = w * .045, ix = w * .47 - px * 3.5, iy = h * .335;
  const inv = ['1000001', '0100010', '1111111', '1101011', '1111111', '0010100', '0100010'];
  c.fillStyle = variant ? '#7ee0c8' : '#9fe870';
  inv.forEach((row, j) => { for (let i = 0; i < 7; i++) if (row[i] === '1') c.fillRect(ix + i * px, iy + j * px * .92, px * .9, px * .82); });
  // player ship + shots
  c.fillStyle = '#ffd166';
  c.beginPath(); c.moveTo(w * .47, h * .505); c.lineTo(w * .56, h * .555); c.lineTo(w * .38, h * .555); c.closePath(); c.fill();
  c.fillStyle = '#ff9db0';
  c.fillRect(w * .462, h * .455, 6, 22); c.fillRect(w * .30, h * .40, 6, 18); c.fillRect(w * .63, h * .43, 6, 18);
  c.fillStyle = 'rgba(255,255,255,0.14)';
  c.beginPath(); c.moveTo(w * .52, h * .28); c.lineTo(w * .78, h * .28); c.lineTo(w * .50, h * .57); c.lineTo(w * .30, h * .57); c.closePath(); c.fill();
  c.restore();
  // control deck
  c.fillStyle = shade(body, 0.85);
  c.beginPath(); c.moveTo(w * .08, h * .625); c.lineTo(w * .90, h * .625);
  c.lineTo(w * .96, h * .73); c.lineTo(w * .02, h * .73); c.closePath(); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.20)'; rr(c, w * .08, h * .63, w * .82, h * .035, 10); c.fill();
  c.strokeStyle = '#2c3038'; c.lineWidth = 9; c.lineCap = 'round';
  line(c, w * .30, h * .705, w * .335, h * .645);
  circ(c, w * .34, h * .635, 17); c.fillStyle = '#e0483e'; c.fill();
  circ(c, w * .335, h * .628, 6); c.fillStyle = 'rgba(255,255,255,0.8)'; c.fill();
  const btns = ['#ffd166', '#7ee0c8', '#ff9db0', '#5b7fb8'];
  btns.forEach((col, i) => {
    ell(c, w * (.55 + (i % 2) * .15), h * (.655 + ((i / 2) | 0) * .045), 17, 12);
    c.fillStyle = col; c.fill();
    ell(c, w * (.545 + (i % 2) * .15), h * (.648 + ((i / 2) | 0) * .045), 7, 4);
    c.fillStyle = 'rgba(255,255,255,0.75)'; c.fill();
  });
  // coin door + speaker grille + kick plate
  c.fillStyle = shade(body, 0.78); rr(c, w * .16, h * .775, w * .62, h * .15, 14); c.fill();
  for (const sx of [.30, .58]) {
    c.fillStyle = '#c7ccd4'; rr(c, w * sx, h * .80, w * .13, h * .085, 8); c.fill();
    c.fillStyle = '#2c3038'; rr(c, w * (sx + .045), h * .812, w * .04, h * .045, 4); c.fill();
    circ(c, w * (sx + .065), h * .872, 6); c.fillStyle = '#e0483e'; c.fill();
  }
  c.fillStyle = 'rgba(0,0,0,0.35)';
  for (let i = 0; i < 5; i++) rr(c, w * .20, h * (.945 + i * .001), w * .54, 4, 2), c.fill();
  c.fillStyle = '#2c2440'; rr(c, w * .06, h * .955, w * .82, h * .025, 8); c.fill();
}

/* --- 21 game table (board games) --- */
function gameTableSprite(c, w, h) {
  c.fillStyle = '#54402c';
  rr(c, w * .09, h * .74, 26, h * .24, 8); c.fill();
  rr(c, w * .91 - 26, h * .74, 26, h * .24, 8); c.fill();
  c.fillStyle = '#6e4a2c'; rr(c, 6, h * .22, w - 12, h * .56, 44); c.fill();
  c.fillStyle = grad(c, 0, h * .13, w, h * .66, '#c98d54', '#a9713d');
  rr(c, 6, h * .13, w - 12, h * .56, 44); c.fill();
  c.strokeStyle = 'rgba(255,235,200,0.35)'; c.lineWidth = 4;
  rr(c, 24, h * .175, w - 48, h * .47, 34); c.stroke();
  // inset checker board
  const bx = w * .30, by = h * .20, bs = w * .40, cell = bs / 8;
  c.fillStyle = '#5a3d24'; rr(c, bx - 12, by - 12, bs + 24, bs * .78 + 24, 16); c.fill();
  for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) {
    c.fillStyle = (i + j) % 2 ? '#8a5f38' : '#f0dcba';
    c.fillRect(bx + i * cell, by + j * cell * .78, cell, cell * .78);
  }
  const piece = (i, j, col) => {
    const x = bx + (i + .5) * cell, y = by + (j + .5) * cell * .78;
    ell(c, x, y + 3, cell * .38, cell * .30); c.fillStyle = 'rgba(0,0,0,0.25)'; c.fill();
    ell(c, x, y, cell * .38, cell * .30); c.fillStyle = col; c.fill();
    ell(c, x, y, cell * .24, cell * .18);
    c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 3; c.stroke();
  };
  [[0, 1], [2, 1], [4, 0], [6, 1], [1, 2], [5, 2]].forEach(([i, j]) => piece(i, j, '#3a3f4a'));
  [[1, 6], [3, 5], [5, 6], [7, 5], [2, 7], [6, 7]].forEach(([i, j]) => piece(i, j, '#e0483e'));
  piece(4, 3, '#e0483e'); piece(3, 4, '#3a3f4a');
  // dice, cards, score pad, mugs at the sides
  const die = (x, y, rot, n) => {
    c.save(); c.translate(x, y); c.rotate(rot);
    c.fillStyle = '#fdfaf2'; rr(c, -24, -24, 48, 48, 11); c.fill();
    c.strokeStyle = 'rgba(120,90,60,0.4)'; c.lineWidth = 3; rr(c, -24, -24, 48, 48, 11); c.stroke();
    c.fillStyle = '#2c3038';
    const spots = [[-12, -12], [12, -12], [0, 0], [-12, 12], [12, 12], [12, 0], [-12, 0]];
    const use = { 2: [0, 4], 5: [0, 1, 2, 3, 4] }[n] || [2];
    for (const s of use) { circ(c, spots[s][0], spots[s][1], 6); c.fill(); }
    c.restore();
  };
  die(w * .16, h * .34, 0.3, 5); die(w * .20, h * .52, -0.2, 2);
  for (let i = 0; i < 3; i++) {
    c.save(); c.translate(w * (.845 + i * .012), h * (.36 + i * .02)); c.rotate(-0.35 + i * 0.3);
    c.fillStyle = i === 1 ? '#2f8f83' : '#fdfaf2'; rr(c, -30, -44, 60, 88, 8); c.fill();
    c.strokeStyle = 'rgba(120,90,60,0.35)'; c.lineWidth = 3; rr(c, -30, -44, 60, 88, 8); c.stroke();
    if (i !== 1) { c.fillStyle = i ? '#e0483e' : '#2c3038'; sparkle(c, 0, 0, 15, c.fillStyle); }
    c.restore();
  }
  c.save(); c.translate(w * .16, h * .70); c.rotate(0.14);
  c.fillStyle = '#fff6e0'; rr(c, -46, -30, 92, 60, 7); c.fill();
  c.fillStyle = 'rgba(100,110,130,0.6)';
  for (let i = 0; i < 3; i++) c.fillRect(-36, -18 + i * 16, 72 - i * 14, 6);
  c.restore();
  for (const [mx, my, col] of [[.86, .66, '#f4b942'], [.50, .845, '#2f8f83']]) {
    circ(c, w * mx, h * my, 17); c.fillStyle = col; c.fill();
    circ(c, w * mx, h * my, 11); c.fillStyle = '#6b4226'; c.fill();
  }
  // connect-four discs waiting in a tray
  c.fillStyle = '#5a3d24'; rr(c, w * .74, h * .78, w * .20, h * .09, 12); c.fill();
  for (let i = 0; i < 4; i++) {
    circ(c, w * (.775 + i * .045), h * .825, 13);
    c.fillStyle = i % 2 ? '#f4b942' : '#e0483e'; c.fill();
  }
}

/* --- 22 piano (upright + bench) --- */
function pianoSprite(c, w, h) {
  const body = '#4a3226', dark = '#38251b';
  // bench in front
  c.fillStyle = dark;
  rr(c, w * .30, h * .90, 14, h * .09, 5); c.fill();
  rr(c, w * .70 - 14, h * .90, 14, h * .09, 5); c.fill();
  c.fillStyle = '#7a3b4f'; rr(c, w * .26, h * .845, w * .48, h * .075, 16); c.fill();
  c.fillStyle = '#8f4a60'; rr(c, w * .26, h * .845, w * .48, h * .035, 16); c.fill();
  c.strokeStyle = 'rgba(255,220,230,0.4)'; c.lineWidth = 3;
  rr(c, w * .29, h * .855, w * .42, h * .05, 12); c.stroke();
  // cabinet
  c.fillStyle = grad(c, 0, 0, w, h, '#5d4030', body);
  rr(c, w * .07, h * .10, w * .86, h * .72, 20); c.fill();
  c.fillStyle = dark; rr(c, w * .05, h * .065, w * .90, h * .055, 14); c.fill(); // top lid
  c.fillStyle = 'rgba(255,235,200,0.25)'; rr(c, w * .05, h * .065, w * .90, h * .018, 9); c.fill();
  // upper panel inlay
  c.strokeStyle = 'rgba(232,181,126,0.55)'; c.lineWidth = 4;
  rr(c, w * .13, h * .155, w * .74, h * .20, 14); c.stroke();
  c.strokeStyle = 'rgba(232,181,126,0.30)';
  rr(c, w * .16, h * .175, w * .68, h * .16, 10); c.stroke();
  // sheet music on the stand
  for (const sx of [.375, .505]) {
    c.save(); c.translate(w * sx, h * .255); c.rotate(sx < .5 ? -0.045 : 0.045);
    c.fillStyle = '#fdfaf2'; rr(c, -w * .062, -h * .105, w * .124, h * .21, 5); c.fill();
    c.strokeStyle = 'rgba(90,90,110,0.55)'; c.lineWidth = 2.5;
    for (let s = 0; s < 3; s++) for (let l = 0; l < 5; l++)
      line(c, -w * .05, -h * .075 + s * h * .065 + l * 6, w * .05, -h * .075 + s * h * .065 + l * 6);
    c.fillStyle = 'rgba(44,48,56,0.85)';
    const R = rng(sx < .5 ? 5 : 9);
    for (let n = 0; n < 9; n++) {
      const nx = -w * .042 + R() * w * .084, ny = -h * .070 + ((R() * 3) | 0) * h * .065 + R() * 20;
      ell(c, nx, ny, 4.2, 3.4, -0.4); c.fill();
      c.fillRect(nx + 3.5, ny - 13, 2, 13);
    }
    c.restore();
  }
  // fallboard + key slip
  c.fillStyle = dark; rr(c, w * .10, h * .40, w * .80, h * .085, 12); c.fill();
  c.fillStyle = '#e8b57e'; rr(c, w * .42, h * .425, w * .16, h * .032, 8); c.fill(); // name plate
  // keys
  const kx = w * .115, kw = w * .77, ky = h * .495, kh = h * .105;
  c.fillStyle = '#2c2018'; rr(c, kx - 8, ky - 6, kw + 16, kh + 16, 10); c.fill();
  const whites = 28, ww = kw / whites;
  for (let i = 0; i < whites; i++) {
    c.fillStyle = i % 2 ? '#f7f1e2' : '#fdfaf2';
    c.fillRect(kx + i * ww + 1, ky, ww - 2, kh);
  }
  c.fillStyle = '#241a14';
  for (let i = 0; i < whites - 1; i++) {
    if ([0, 1, 3, 4, 5].includes(i % 7))
      rr(c, kx + (i + 1) * ww - ww * .30, ky, ww * .60, kh * .62, 3), c.fill();
  }
  c.fillStyle = '#a63d40'; c.fillRect(kx, ky + kh - 7, kw, 5); // felt strip
  // lower panel + pedals + casters
  c.strokeStyle = 'rgba(232,181,126,0.4)'; c.lineWidth = 4;
  rr(c, w * .16, h * .645, w * .68, h * .13, 12); c.stroke();
  c.fillStyle = dark; rr(c, w * .40, h * .795, w * .20, h * .035, 8); c.fill();
  c.fillStyle = '#e8b57e';
  for (let i = -1; i <= 1; i++) rr(c, w * .5 + i * w * .045 - 9, h * .80, 18, h * .045, 7), c.fill();
  circ(c, w * .13, h * .835, 13); c.fillStyle = '#2c2018'; c.fill();
  circ(c, w * .87, h * .835, 13); c.fill();
  // metronome + plant + candle on top
  c.fillStyle = '#7c522e';
  c.beginPath(); c.moveTo(w * .175, h * .065); c.lineTo(w * .205, h * .018);
  c.lineTo(w * .245, h * .018); c.lineTo(w * .275, h * .065); c.closePath(); c.fill();
  c.strokeStyle = '#e8b57e'; c.lineWidth = 4; c.lineCap = 'round';
  line(c, w * .225, h * .058, w * .252, h * .024);
  circ(c, w * .246, h * .034, 6); c.fillStyle = '#e8b57e'; c.fill();
  c.fillStyle = '#2f8f83'; rr(c, w * .78, h * .030, 42, 30, 8); c.fill();
  c.fillStyle = '#3e9e6a';
  for (let i = -2; i <= 2; i++) { ell(c, w * .78 + 21 + i * 12, h * .026 - (2 - Math.abs(i)) * 5, 8, 15, i * .45); c.fill(); }
  const glow = c.createRadialGradient(w * .66, h * .03, 4, w * .66, h * .03, 60);
  glow.addColorStop(0, 'rgba(255,214,140,0.65)'); glow.addColorStop(1, 'rgba(255,214,140,0)');
  c.fillStyle = glow; c.fillRect(w * .52, -h * .06, w * .28, h * .18);
  c.fillStyle = '#fdfaf2'; rr(c, w * .645, h * .025, 16, h * .04, 5); c.fill();
  ell(c, w * .66, h * .018, 7, 12); c.fillStyle = '#ffb84d'; c.fill();
  ell(c, w * .66, h * .024, 3.5, 6); c.fillStyle = '#fff3d6'; c.fill();
  // floating notes
  c.fillStyle = 'rgba(122,95,168,0.85)';
  for (const [nx, ny, s] of [[.16, .30, 1], [.86, .24, 1.25], [.80, .38, .8]]) {
    ell(c, w * nx, h * ny, 9 * s, 7 * s, -0.4); c.fill();
    c.fillRect(w * nx + 7 * s, h * ny - 34 * s, 4 * s, 34 * s);
    c.beginPath(); c.moveTo(w * nx + 7 * s, h * ny - 34 * s);
    c.quadraticCurveTo(w * nx + 24 * s, h * ny - 28 * s, w * nx + 18 * s, h * ny - 12 * s);
    c.quadraticCurveTo(w * nx + 14 * s, h * ny - 22 * s, w * nx + 7 * s, h * ny - 20 * s);
    c.closePath(); c.fill();
  }
}

/* --- 23 fountain --- */
function fountainSprite(c, w, h, brass) {
  const cx = w / 2, R = rng(231);
  const centre = brass ? '#c9a24d' : '#aab2bd';
  const centreDark = brass ? '#a87c34' : '#9aa3ae';
  // basin
  c.fillStyle = '#8d95a1'; ell(c, cx, h * .82, w * .47, h * .155); c.fill();
  c.fillStyle = grad(c, 0, h * .66, w, h * .3, '#c7ccd4', '#9aa3ae');
  ell(c, cx, h * .775, w * .47, h * .155); c.fill();
  const wg = c.createRadialGradient(cx - w * .1, h * .72, 16, cx, h * .775, w * .45);
  wg.addColorStop(0, '#8fdbe0'); wg.addColorStop(1, '#2b7f96');
  ell(c, cx, h * .765, w * .405, h * .125); c.fillStyle = wg; c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.6)'; c.lineWidth = 4;
  ell(c, cx, h * .765, w * .30, h * .09); c.stroke();
  ell(c, cx, h * .765, w * .17, h * .052); c.stroke();
  for (let i = 0; i < 10; i++) { // wish coins
    circ(c, cx + (R() - .5) * w * .66, h * .765 + (R() - .5) * h * .15, 6);
    c.fillStyle = i % 3 ? '#ffd166' : '#e8b57e'; c.fill();
  }
  // stone segments on the rim + moss
  c.strokeStyle = 'rgba(90,100,112,0.5)'; c.lineWidth = 4;
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2 + .4;
    line(c, cx + Math.cos(a) * w * .41, h * .775 + Math.sin(a) * h * .135,
      cx + Math.cos(a) * w * .47, h * .775 + Math.sin(a) * h * .155);
  }
  c.fillStyle = 'rgba(87,167,115,0.7)';
  for (let i = 0; i < 7; i++) ell(c, cx + (R() - .5) * w * .84, h * (.86 + R() * .07), 16, 8, R()), c.fill();
  // pedestal + upper tier
  c.fillStyle = grad(c, cx - w * .09, 0, w * .18, h, '#c7ccd4', '#8d95a1');
  c.beginPath(); c.moveTo(cx - w * .075, h * .78); c.lineTo(cx - w * .045, h * .44);
  c.lineTo(cx + w * .045, h * .44); c.lineTo(cx + w * .075, h * .78); c.closePath(); c.fill();
  ell(c, cx, h * .79, w * .13, h * .035); c.fillStyle = '#7d8794'; c.fill();
  ell(c, cx, h * .60, w * .085, h * .028); c.fillStyle = centre; c.fill();
  c.fillStyle = centreDark; ell(c, cx, h * .435, w * .27, h * .075); c.fill();
  c.fillStyle = grad(c, 0, h * .34, w, h * .14, brass ? '#e8c987' : '#d5dae1', centre);
  ell(c, cx, h * .405, w * .27, h * .075); c.fill();
  ell(c, cx, h * .395, w * .225, h * .058); c.fillStyle = '#5fc4cf'; c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.65)'; c.lineWidth = 3.5;
  ell(c, cx, h * .395, w * .15, h * .038); c.stroke();
  // finial
  c.fillStyle = centre; rr(c, cx - 9, h * .26, 18, h * .13, 8); c.fill();
  circ(c, cx, h * .225, 24); c.fillStyle = grad(c, 0, h * .16, w, h * .13, brass ? '#f0d9a0' : '#e2e7ee', centreDark); c.fill();
  circ(c, cx - 8, h * .205, 8); c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
  // falling water: crown jets + tier curtains + droplets
  c.strokeStyle = 'rgba(160,225,235,0.85)'; c.lineCap = 'round';
  for (let i = -3; i <= 3; i++) {
    c.lineWidth = i === 0 ? 7 : 5;
    c.beginPath(); c.moveTo(cx, h * .20);
    c.quadraticCurveTo(cx + i * w * .055, h * .10, cx + i * w * .085, h * .38);
    c.stroke();
  }
  c.lineWidth = 5;
  for (let i = -4; i <= 4; i++) {
    if (!i) continue;
    const sx = cx + i * w * .058;
    c.beginPath(); c.moveTo(sx, h * .445);
    c.quadraticCurveTo(sx + i * 7, h * .62, sx + i * w * .022, h * .75);
    c.stroke();
  }
  c.fillStyle = 'rgba(190,238,245,0.9)';
  for (let i = 0; i < 26; i++) {
    const a = R() * Math.PI * 2;
    ell(c, cx + Math.cos(a) * w * (.16 + R() * .2), h * (.48 + R() * .26), 4, 7); c.fill();
  }
  for (let i = 0; i < 8; i++)
    sparkle(c, cx + (R() - .5) * w * .7, h * (.16 + R() * .55), 7 + R() * 5, 'rgba(255,255,255,0.85)');
  // flowers around the base (lobby: clipped green tufts instead)
  for (let i = 0; i < 9; i++) {
    const fx = w * (.08 + i * .105), fy = h * (.955 + (i % 2) * .02);
    if (brass) { ell(c, fx, fy, 17, 10); c.fillStyle = i % 2 ? '#2f8a58' : '#3e9e6a'; c.fill(); }
    else flowerDot(c, fx, fy, 11, ['#f7c3d4', '#ffd166', '#ff9db0'][i % 3], '#fff3d6');
  }
}

/* --- 24 window v2 (arched variant; plain window enriched below) --- */
function windowArchSprite(c, w, h, opts) {
  if (opts && opts.gold) {
    // Lobby arch: a true semicircular top that fits inside the sprite
    // (the generic geometry below clips flat at this aspect). Cream +
    // brass frame, pale glass, soft blurred greenery outside, no
    // curtains and no flower box.
    const cx = w / 2, bot = h * .94;
    const rOut = w * .36, springY = h * .05 + rOut; // arch centre height
    const archPath = (r, b) => {
      c.beginPath();
      c.moveTo(cx - r, b); c.lineTo(cx - r, springY);
      c.arc(cx, springY, r, Math.PI, 0);
      c.lineTo(cx + r, b); c.closePath();
    };
    const glow = c.createRadialGradient(cx, h * .40, 16, cx, h * .40, w * .58);
    glow.addColorStop(0, 'rgba(255,238,196,0.45)'); glow.addColorStop(1, 'rgba(255,238,196,0)');
    c.fillStyle = glow; c.fillRect(0, 0, w, h);
    // soft shadow, then the cream frame body
    c.fillStyle = 'rgba(0,0,0,0.15)'; archPath(rOut, bot + 5); c.fill();
    c.fillStyle = grad(c, 0, 0, w, h, '#fbf4e2', '#efe0c2');
    archPath(rOut, bot); c.fill();
    // brass trim following the arch, outer and inner
    c.strokeStyle = '#b8863c'; c.lineWidth = 5; archPath(rOut - 4, bot - 2); c.stroke();
    c.strokeStyle = 'rgba(201,162,77,0.75)'; c.lineWidth = 3;
    archPath(rOut - 13, bot - 2); c.stroke();
    // pale glass with hazy greenery beyond
    const rIn = rOut - 19;
    const g = c.createLinearGradient(0, springY - rIn, 0, bot);
    g.addColorStop(0, '#f2f7e9'); g.addColorStop(.55, '#e2efdb'); g.addColorStop(1, '#c9dfc0');
    c.fillStyle = g; archPath(rIn, bot - 8); c.fill();
    c.save(); archPath(rIn, bot - 8); c.clip();
    c.fillStyle = 'rgba(120,175,120,0.32)';
    ell(c, cx - rIn * .55, bot - h * .06, rIn * .62, h * .20); c.fill();
    ell(c, cx + rIn * .58, bot - h * .04, rIn * .60, h * .22); c.fill();
    c.fillStyle = 'rgba(84,145,92,0.30)';
    for (let i = 0; i < 5; i++) { circ(c, cx - rIn * .72 + i * rIn * .36, bot - h * (.10 + (i % 2) * .035), rIn * .20); c.fill(); }
    c.fillStyle = 'rgba(255,255,255,0.28)';
    c.beginPath(); c.moveTo(cx - rIn * .30, springY - rIn); c.lineTo(cx + rIn * .08, springY - rIn);
    c.lineTo(cx - rIn * .34, bot); c.lineTo(cx - rIn * .66, bot); c.closePath(); c.fill();
    c.restore();
    // mullions: centre post, spring-line rail, two arch spokes
    c.strokeStyle = '#e9dcbc'; c.lineCap = 'round';
    c.lineWidth = 9; line(c, cx, springY - rIn + 2, cx, bot - 8);
    line(c, cx - rIn, springY, cx + rIn, springY);
    c.lineWidth = 7;
    line(c, cx, springY, cx - rIn * .71, springY - rIn * .71);
    line(c, cx, springY, cx + rIn * .71, springY - rIn * .71);
    c.strokeStyle = 'rgba(184,134,60,0.65)'; c.lineWidth = 2.5;
    line(c, cx, springY - rIn + 2, cx, bot - 8);
    circ(c, cx, springY, 7); c.fillStyle = '#c9a24d'; c.fill();
    // sill with brass edge
    c.fillStyle = '#efe2c8'; rr(c, cx - rOut - w * .045, bot - 4, (rOut + w * .045) * 2, h * .04, 8); c.fill();
    c.fillStyle = '#b8863c'; rr(c, cx - rOut - w * .045, bot + h * .022, (rOut + w * .045) * 2, 4, 2); c.fill();
    return;
  }
  const glow = c.createRadialGradient(w / 2, h * .42, 20, w / 2, h * .42, w * .62);
  glow.addColorStop(0, 'rgba(255,226,160,0.5)'); glow.addColorStop(1, 'rgba(255,226,160,0)');
  c.fillStyle = glow; c.fillRect(0, 0, w, h);
  c.fillStyle = 'rgba(0,0,0,0.16)';
  c.beginPath(); c.moveTo(w * .14, h * .96); c.lineTo(w * .14, h * .34);
  c.arc(w / 2, h * .34, w * .36, Math.PI, 0); c.lineTo(w * .86, h * .96); c.closePath(); c.fill();
  c.fillStyle = '#f7efe0';
  c.beginPath(); c.moveTo(w * .10, h * .94); c.lineTo(w * .10, h * .32);
  c.arc(w / 2, h * .32, w * .40, Math.PI, 0); c.lineTo(w * .90, h * .94); c.closePath(); c.fill();
  if (opts && opts.gold) { // brass arch trim (lobby)
    c.strokeStyle = '#c9a24d'; c.lineWidth = 7;
    c.beginPath(); c.moveTo(w * .135, h * .94); c.lineTo(w * .135, h * .325);
    c.arc(w / 2, h * .325, w * .365, Math.PI, 0); c.lineTo(w * .865, h * .94); c.stroke();
  }
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#a8d8ef'); g.addColorStop(.55, '#e6f2dc'); g.addColorStop(1, '#bfe0b8');
  c.fillStyle = g;
  c.beginPath(); c.moveTo(w * .17, h * .90); c.lineTo(w * .17, h * .33);
  c.arc(w / 2, h * .33, w * .33, Math.PI, 0); c.lineTo(w * .83, h * .90); c.closePath(); c.fill();
  c.save();
  c.beginPath(); c.moveTo(w * .17, h * .90); c.lineTo(w * .17, h * .33);
  c.arc(w / 2, h * .33, w * .33, Math.PI, 0); c.lineTo(w * .83, h * .90); c.closePath(); c.clip();
  circ(c, w * .70, h * .26, 34); c.fillStyle = 'rgba(255,240,190,0.95)'; c.fill();
  c.fillStyle = 'rgba(255,255,255,0.9)';
  ell(c, w * .36, h * .30, 52, 19); c.fill(); ell(c, w * .47, h * .24, 38, 16); c.fill();
  // distant hills + tree line + birds
  c.fillStyle = 'rgba(96,160,110,0.75)';
  ell(c, w * .20, h * .94, w * .36, h * .30); c.fill();
  ell(c, w * .82, h * .96, w * .38, h * .32); c.fill();
  c.fillStyle = 'rgba(62,130,88,0.9)';
  for (let i = 0; i < 6; i++) { circ(c, w * (.20 + i * .12), h * (.80 - (i % 2) * .03), 22); c.fill(); }
  c.strokeStyle = 'rgba(60,80,100,0.8)'; c.lineWidth = 4; c.lineCap = 'round';
  for (const [bx, by] of [[.34, .44], [.46, .50], [.58, .42]]) {
    c.beginPath(); c.arc(w * bx - 11, h * by, 11, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
    c.beginPath(); c.arc(w * bx + 11, h * by, 11, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
  }
  c.fillStyle = 'rgba(255,255,255,0.22)';
  c.beginPath(); c.moveTo(w * .42, 0); c.lineTo(w * .64, 0); c.lineTo(w * .36, h); c.lineTo(w * .18, h); c.closePath(); c.fill();
  c.restore();
  // mullions: centre + arch spokes + sill
  c.strokeStyle = '#f7efe0'; c.lineWidth = 13;
  line(c, w / 2, h * .02, w / 2, h * .90);
  line(c, w * .17, h * .58, w * .83, h * .58);
  c.lineWidth = 10;
  line(c, w / 2, h * .33, w * .26, h * .12); line(c, w / 2, h * .33, w * .74, h * .12);
  c.fillStyle = '#efe2c8'; rr(c, w * .05, h * .925, w * .90, h * .045, 10); c.fill();
  // curtains tied back
  for (const s of [-1, 1]) {
    c.fillStyle = s < 0 ? ((opts && opts.curtain) || '#2f8f83') : ((opts && opts.curtain2) || '#35998c');
    c.beginPath();
    c.moveTo(w / 2 + s * w * .40, h * .10);
    c.quadraticCurveTo(w / 2 + s * w * .30, h * .45, w / 2 + s * w * .37, h * .62);
    c.quadraticCurveTo(w / 2 + s * w * .44, h * .80, w / 2 + s * w * .42, h * .93);
    c.lineTo(w / 2 + s * w * .30, h * .93);
    c.quadraticCurveTo(w / 2 + s * w * .26, h * .60, w / 2 + s * w * .28, h * .30);
    c.quadraticCurveTo(w / 2 + s * w * .30, h * .16, w / 2 + s * w * .40, h * .10);
    c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.18)'; c.lineWidth = 4;
    line(c, w / 2 + s * w * .34, h * .16, w / 2 + s * w * .32, h * .90);
    c.fillStyle = '#f4b942';
    ell(c, w / 2 + s * w * .355, h * .62, 13, 9, s * .5); c.fill();
  }
  // flower box on the sill
  c.fillStyle = '#c96a45'; rr(c, w * .30, h * .895, w * .40, h * .055, 9); c.fill();
  for (let i = 0; i < 6; i++)
    flowerDot(c, w * (.35 + i * .062), h * .885, 12, ['#ff9db0', '#ffd166', '#f7c3d4'][i % 3], '#fff3d6');
}

/* --- 25 fireplace --- */
function fireplaceSprite(c, w, h) {
  const R = rng(251);
  // hearth stone
  c.fillStyle = '#9aa3ae'; rr(c, w * .06, h * .92, w * .88, h * .07, 14); c.fill();
  c.fillStyle = '#b8c0ca'; rr(c, w * .06, h * .92, w * .88, h * .028, 12); c.fill();
  // brick surround
  c.fillStyle = '#a6533c'; rr(c, w * .10, h * .16, w * .80, h * .78, 18); c.fill();
  const bh = h * .085, bw = w * .155;
  for (let j = 0; j < 9; j++) {
    const off = (j % 2) * bw / 2;
    for (let i = -1; i < 6; i++) {
      const bx = w * .10 + i * bw + off, by = h * .16 + j * bh;
      if (bx > w * .90 - bw * .4) continue;
      c.fillStyle = shade('#b85c40', 0.9 + R() * 0.22);
      rr(c, Math.max(bx + 3, w * .115), by + 3, Math.min(bw - 6, w * .885 - bx), bh - 6, 7); c.fill();
    }
  }
  // firebox arch
  c.fillStyle = '#2a1a12';
  c.beginPath(); c.moveTo(w * .28, h * .92); c.lineTo(w * .28, h * .52);
  c.arc(w / 2, h * .52, w * .22, Math.PI, 0); c.lineTo(w * .72, h * .92); c.closePath(); c.fill();
  const fg = c.createRadialGradient(w / 2, h * .80, 10, w / 2, h * .74, w * .34);
  fg.addColorStop(0, 'rgba(255,190,90,0.85)'); fg.addColorStop(.6, 'rgba(240,110,50,0.45)');
  fg.addColorStop(1, 'rgba(240,110,50,0)');
  c.fillStyle = fg;
  c.beginPath(); c.moveTo(w * .28, h * .92); c.lineTo(w * .28, h * .52);
  c.arc(w / 2, h * .52, w * .22, Math.PI, 0); c.lineTo(w * .72, h * .92); c.closePath(); c.fill();
  // logs + embers
  c.strokeStyle = '#4a2e1a'; c.lineCap = 'round';
  c.lineWidth = 26; line(c, w * .36, h * .885, w * .62, h * .835);
  c.lineWidth = 22; line(c, w * .64, h * .89, w * .40, h * .825);
  c.fillStyle = '#c98d54';
  circ(c, w * .355, h * .887, 13); c.fill(); circ(c, w * .645, h * .892, 11); c.fill();
  for (let i = 0; i < 16; i++) {
    circ(c, w * (.36 + R() * .28), h * (.86 + R() * .05), 4 + R() * 4);
    c.fillStyle = i % 3 ? '#ffb84d' : '#ff7a3c'; c.fill();
  }
  // layered flames
  const flame = (x, base, fh, fw, col) => {
    c.fillStyle = col;
    c.beginPath(); c.moveTo(x - fw, base);
    c.quadraticCurveTo(x - fw * .9, base - fh * .55, x, base - fh);
    c.quadraticCurveTo(x + fw * .9, base - fh * .55, x + fw, base);
    c.quadraticCurveTo(x, base + fh * .10, x - fw, base); c.fill();
  };
  flame(w * .50, h * .875, h * .42, w * .115, 'rgba(240,110,50,0.92)');
  flame(w * .415, h * .88, h * .30, w * .075, 'rgba(255,150,60,0.95)');
  flame(w * .585, h * .88, h * .33, w * .08, 'rgba(255,150,60,0.95)');
  flame(w * .50, h * .875, h * .28, w * .07, '#ffc65c');
  flame(w * .50, h * .87, h * .16, w * .038, '#fff3d6');
  for (let i = 0; i < 10; i++) { // sparks
    circ(c, w * (.40 + R() * .2), h * (.42 + R() * .3), 3.5);
    c.fillStyle = 'rgba(255,209,102,0.9)'; c.fill();
  }
  // mantel shelf + garland + objects
  c.fillStyle = '#6e4a2c'; rr(c, w * .05, h * .115, w * .90, h * .055, 12); c.fill();
  c.fillStyle = '#8a5f38'; rr(c, w * .05, h * .115, w * .90, h * .024, 10); c.fill();
  c.strokeStyle = '#2f8a58'; c.lineWidth = 9; c.lineCap = 'round';
  c.beginPath(); c.moveTo(w * .10, h * .185);
  c.quadraticCurveTo(w * .30, h * .27, w * .50, h * .20);
  c.quadraticCurveTo(w * .70, h * .27, w * .90, h * .185); c.stroke();
  for (let i = 0; i < 12; i++) {
    const t = i / 11, gx = w * (.10 + t * .80);
    const gy = h * (.185 + Math.sin(t * Math.PI * 2) * .028 + .035);
    circ(c, gx, gy, 7); c.fillStyle = i % 3 ? '#e0483e' : '#ffd166'; c.fill();
  }
  // clock, vase, candles, framed mini art on the mantel
  circ(c, w * .50, h * .062, 23); c.fillStyle = '#f7efe0'; c.fill();
  c.strokeStyle = '#8a5f38'; c.lineWidth = 7; circ(c, w * .50, h * .062, 23); c.stroke();
  c.strokeStyle = '#2c3038'; c.lineWidth = 5;
  line(c, w * .50, h * .062, w * .50, h * .062 - 14);
  line(c, w * .50, h * .062, w * .50 + 11, h * .062 + 6);
  c.fillStyle = '#2f8f83';
  c.beginPath(); c.moveTo(w * .185, h * .115); c.quadraticCurveTo(w * .155, h * .05, w * .185, h * .03);
  c.lineTo(w * .225, h * .03); c.quadraticCurveTo(w * .255, h * .05, w * .225, h * .115); c.closePath(); c.fill();
  for (let i = -1; i <= 1; i++)
    flowerDot(c, w * .205 + i * 19, h * .030 - (1 - Math.abs(i)) * 6, 11, '#ff9db0', '#ffd166');
  for (const sx of [.78, .845]) {
    c.fillStyle = '#fdfaf2'; rr(c, w * sx, h * .052, 17, h * .063, 6); c.fill();
    ell(c, w * sx + 8.5, h * .044, 6.5, 10); c.fillStyle = '#ffb84d'; c.fill();
  }
  // log basket beside the hearth
  c.fillStyle = '#8a5f38';
  c.beginPath(); c.moveTo(w * .015, h * .80); c.lineTo(w * .135, h * .80);
  c.lineTo(w * .12, h * .95); c.lineTo(w * .03, h * .95); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(90,58,32,0.6)'; c.lineWidth = 4;
  line(c, w * .022, h * .86, w * .128, h * .86); line(c, w * .026, h * .91, w * .124, h * .91);
  c.strokeStyle = '#5a3d24'; c.lineWidth = 17; c.lineCap = 'round';
  line(c, w * .05, h * .81, w * .035, h * .71); line(c, w * .095, h * .81, w * .11, h * .70);
  circ(c, w * .033, h * .705, 10); c.fillStyle = '#c98d54'; c.fill();
  circ(c, w * .112, h * .695, 10); c.fill();
}

/* --- 26 beanbag --- */
function beanbagSprite(c, w, h, variant) {
  const col = ['#e07856', '#2f8f83', '#f4b942'][variant % 3];
  const cx = w / 2;
  // squashy blob body
  c.fillStyle = shade(col, 0.80);
  c.beginPath();
  c.moveTo(cx - w * .44, h * .86);
  c.bezierCurveTo(cx - w * .50, h * .45, cx - w * .34, h * .14, cx - w * .10, h * .10);
  c.bezierCurveTo(cx + w * .16, h * .06, cx + w * .42, h * .22, cx + w * .46, h * .52);
  c.bezierCurveTo(cx + w * .49, h * .78, cx + w * .38, h * .93, cx + w * .16, h * .95);
  c.lineTo(cx - w * .20, h * .95);
  c.bezierCurveTo(cx - w * .36, h * .94, cx - w * .42, h * .92, cx - w * .44, h * .86);
  c.fill();
  c.fillStyle = grad(c, 0, h * .05, w, h * .9, shade(col, 1.16), col);
  c.beginPath();
  c.moveTo(cx - w * .44, h * .82);
  c.bezierCurveTo(cx - w * .50, h * .42, cx - w * .34, h * .11, cx - w * .10, h * .07);
  c.bezierCurveTo(cx + w * .16, h * .03, cx + w * .42, h * .19, cx + w * .46, h * .49);
  c.bezierCurveTo(cx + w * .49, h * .74, cx + w * .36, h * .89, cx + w * .14, h * .91);
  c.lineTo(cx - w * .20, h * .91);
  c.bezierCurveTo(cx - w * .36, h * .90, cx - w * .42, h * .88, cx - w * .44, h * .82);
  c.fill();
  // seat dimple + seams radiating from it
  ell(c, cx + w * .02, h * .34, w * .24, h * .15); c.fillStyle = shade(col, 0.88); c.fill();
  ell(c, cx + w * .02, h * .315, w * .20, h * .12); c.fillStyle = shade(col, 0.97); c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.16)'; c.lineWidth = 4; c.lineCap = 'round';
  for (const a of [-2.6, -1.9, -0.6, 0.15, 0.9, 2.2]) {
    c.beginPath(); c.moveTo(cx + w * .02 + Math.cos(a) * w * .10, h * .33 + Math.sin(a) * h * .07);
    c.quadraticCurveTo(cx + Math.cos(a) * w * .30, h * .45 + Math.sin(a) * h * .24,
      cx + Math.cos(a) * w * .42, h * .58 + Math.sin(a) * h * .30);
    c.stroke();
  }
  circ(c, cx + w * .02, h * .33, 10); c.fillStyle = shade(col, 0.78); c.fill();
  circ(c, cx + w * .02, h * .33, 5); c.fillStyle = 'rgba(255,255,255,0.5)'; c.fill();
  // fabric speckle + highlight + carry handle
  const R = rng(260 + variant);
  for (let i = 0; i < 240; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
    c.fillRect(cx + (R() - .5) * w * .78, h * (.14 + R() * .72), 3.5, 3.5);
  }
  c.strokeStyle = 'rgba(255,255,255,0.45)'; c.lineWidth = 8;
  c.beginPath(); c.arc(cx - w * .13, h * .42, w * .30, Math.PI * 1.05, Math.PI * 1.45); c.stroke();
  c.strokeStyle = shade(col, 0.72); c.lineWidth = 9;
  c.beginPath(); c.arc(cx + w * .30, h * .16, w * .085, Math.PI * 1.1, Math.PI * 1.95); c.stroke();
  // small cushion + open book resting on it
  c.save(); c.translate(cx - w * .24, h * .52); c.rotate(-0.18);
  c.fillStyle = '#f4e3c2'; rr(c, -w * .13, -h * .15, w * .26, h * .30, 22); c.fill();
  c.strokeStyle = 'rgba(160,110,60,0.5)'; c.lineWidth = 4;
  rr(c, -w * .095, -h * .115, w * .19, h * .23, 16); c.stroke(); c.restore();
  c.save(); c.translate(cx + w * .19, h * .62); c.rotate(0.28);
  c.fillStyle = '#5b7fb8'; rr(c, -40, -15, 80, 30, 7); c.fill();
  c.fillStyle = '#fdfaf2'; rr(c, -34, -11, 68, 22, 5); c.fill();
  c.strokeStyle = 'rgba(100,110,130,0.6)'; c.lineWidth = 3; line(c, 0, -12, 0, 12);
  c.restore();
}

/* --- 27 ping-pong table --- */
function pingpongSprite(c, w, h) {
  // legs + frame
  c.strokeStyle = '#3a3f4a'; c.lineWidth = 15; c.lineCap = 'round';
  line(c, w * .12, h * .62, w * .09, h * .97); line(c, w * .88, h * .62, w * .91, h * .97);
  line(c, w * .30, h * .66, w * .30, h * .95); line(c, w * .70, h * .66, w * .70, h * .95);
  c.lineWidth = 9;
  line(c, w * .10, h * .86, w * .30, h * .86); line(c, w * .70, h * .86, w * .90, h * .86);
  c.fillStyle = '#2c3038';
  for (const lx of [.09, .30, .70, .91]) { circ(c, w * lx, h * .975, 11); c.fill(); }
  // table top (gentle trapezoid)
  c.fillStyle = '#1e4a5e';
  c.beginPath(); c.moveTo(w * .015, h * .70); c.lineTo(w * .085, h * .24);
  c.lineTo(w * .915, h * .24); c.lineTo(w * .985, h * .70); c.closePath(); c.fill();
  const tg = c.createLinearGradient(0, h * .2, 0, h * .7);
  tg.addColorStop(0, '#2b7f96'); tg.addColorStop(1, '#256a80');
  c.fillStyle = tg;
  c.beginPath(); c.moveTo(w * .015, h * .665); c.lineTo(w * .085, h * .225);
  c.lineTo(w * .915, h * .225); c.lineTo(w * .985, h * .665); c.closePath(); c.fill();
  // white lines
  c.strokeStyle = 'rgba(255,255,255,0.92)'; c.lineWidth = 7;
  c.beginPath(); c.moveTo(w * .045, h * .635); c.lineTo(w * .105, h * .265);
  c.lineTo(w * .895, h * .265); c.lineTo(w * .955, h * .635); c.closePath(); c.stroke();
  c.lineWidth = 5; line(c, w * .5, h * .24, w * .5, h * .655);
  c.fillStyle = 'rgba(255,255,255,0.10)';
  c.beginPath(); c.moveTo(w * .30, h * .225); c.lineTo(w * .48, h * .225);
  c.lineTo(w * .34, h * .665); c.lineTo(w * .14, h * .665); c.closePath(); c.fill();
  // net across the middle
  c.fillStyle = 'rgba(30,50,70,0.55)';
  c.beginPath(); c.moveTo(w * .055, h * .445); c.lineTo(w * .945, h * .445);
  c.lineTo(w * .945, h * .30); c.lineTo(w * .055, h * .30); c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 2.5;
  for (let i = 0; i <= 24; i++) line(c, w * (.055 + i * .0371), h * .30, w * (.055 + i * .0371), h * .445);
  for (let j = 0; j <= 4; j++) line(c, w * .055, h * (.30 + j * .036), w * .945, h * (.30 + j * .036));
  c.fillStyle = '#fdfaf2'; rr(c, w * .045, h * .285, w * .91, h * .032, 7); c.fill();
  c.fillStyle = '#2c3038';
  rr(c, w * .035, h * .26, 15, h * .24, 7); c.fill();
  rr(c, w * .965 - 15, h * .26, 15, h * .24, 7); c.fill();
  circ(c, w * .042, h * .255, 11); c.fill(); circ(c, w * .958, h * .255, 11); c.fill();
  // paddles + balls on the table
  const paddle = (x, y, ang, col) => {
    c.save(); c.translate(x, y); c.rotate(ang);
    c.fillStyle = '#c98d54'; rr(c, -10, 26, 20, 52, 9); c.fill();
    ell(c, 0, 4, 40, 46); c.fillStyle = '#8a5f38'; c.fill();
    ell(c, 0, 0, 38, 44); c.fillStyle = col; c.fill();
    ell(c, -10, -14, 14, 18, -0.4); c.fillStyle = 'rgba(255,255,255,0.28)'; c.fill();
    c.restore();
  };
  paddle(w * .24, h * .55, 0.7, '#e0483e');
  paddle(w * .78, h * .52, -2.4, '#2c3038');
  for (const [bx, by] of [[.38, .38], [.63, .58], [.55, .34]]) {
    circ(c, w * bx, h * by + 4, 13); c.fillStyle = 'rgba(0,0,0,0.22)'; c.fill();
    circ(c, w * bx, h * by, 13); c.fillStyle = '#fdfaf2'; c.fill();
    circ(c, w * bx - 4, h * by - 5, 4.5); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
    c.strokeStyle = 'rgba(224,120,86,0.8)'; c.lineWidth = 3;
    c.beginPath(); c.arc(w * bx, h * by, 9, 0.4, 2.2); c.stroke();
  }
  // score flip cards at the side
  c.fillStyle = '#2c3038'; rr(c, w * .845, h * .72, w * .115, h * .17, 10); c.fill();
  c.fillStyle = '#fdfaf2';
  rr(c, w * .858, h * .745, w * .04, h * .12, 6); c.fill();
  rr(c, w * .906, h * .745, w * .04, h * .12, 6); c.fill();
  c.fillStyle = '#2c3038';
  for (const dx of [.878, .926]) { circ(c, w * dx, h * .79, 6); c.fill(); circ(c, w * dx, h * .835, 6); c.fill(); }
}

/* --- 28 umbrella (parasol) --- */
function umbrellaSprite(c, w, h, variant) {
  const cx = w / 2;
  const cols = variant ? ['#2f8f83', '#f4e3c2'] : ['#e07856', '#fbe3d6'];
  // pole + base planter
  c.strokeStyle = '#8a5f38'; c.lineWidth = 13; c.lineCap = 'round';
  line(c, cx, h * .30, cx, h * .94);
  c.fillStyle = '#c96a45';
  c.beginPath(); c.moveTo(cx - w * .13, h * .90); c.lineTo(cx + w * .13, h * .90);
  c.lineTo(cx + w * .095, h * .99); c.lineTo(cx - w * .095, h * .99); c.closePath(); c.fill();
  c.fillStyle = shade('#c96a45', 1.18); rr(c, cx - w * .145, h * .875, w * .29, h * .04, 10); c.fill();
  for (let i = 0; i < 6; i++)
    flowerDot(c, cx - w * .10 + i * w * .04, h * .868, 11, ['#ff9db0', '#ffd166'][i % 2], '#fff3d6');
  // canopy segments with scalloped rim
  const topY = h * .045, rimY = h * .40, segs = 8;
  for (let i = 0; i < segs; i++) {
    const x0 = w * (0.03 + i * 0.94 / segs), x1 = w * (0.03 + (i + 1) * 0.94 / segs);
    const xm = (x0 + x1) / 2;
    const lift = Math.pow(Math.abs(i - (segs - 1) / 2) / (segs / 2), 2) * h * .10;
    c.fillStyle = cols[i % 2];
    c.beginPath(); c.moveTo(cx, topY);
    c.quadraticCurveTo(x0 + (cx - x0) * .18, rimY - h * .20 + lift * .4, x0, rimY + lift);
    c.quadraticCurveTo(xm, rimY + lift + h * .055, x1, rimY + lift);
    c.quadraticCurveTo(x1 + (cx - x1) * .18, rimY - h * .20 + lift * .4, cx, topY);
    c.fill();
  }
  // ribs + shading + finial
  c.strokeStyle = 'rgba(90,58,32,0.35)'; c.lineWidth = 4;
  for (let i = 0; i <= segs; i++) {
    const x = w * (0.03 + i * 0.94 / segs);
    const lift = Math.pow(Math.abs(i - segs / 2) / (segs / 2), 2) * h * .10;
    line(c, cx, topY + 6, x, rimY + lift + 4);
  }
  c.fillStyle = 'rgba(255,255,255,0.20)';
  ell(c, cx - w * .17, h * .20, w * .20, h * .075, -0.42); c.fill();
  c.strokeStyle = '#8a5f38'; c.lineWidth = 8;
  line(c, cx, topY + 4, cx, h * .008);
  circ(c, cx, h * .012, 11); c.fillStyle = '#f4b942'; c.fill();
  // string lights under the rim
  c.strokeStyle = 'rgba(90,58,32,0.55)'; c.lineWidth = 3.5;
  c.beginPath(); c.moveTo(w * .08, rimY + h * .085);
  c.quadraticCurveTo(cx, rimY + h * .20, w * .92, rimY + h * .085); c.stroke();
  for (let i = 0; i < 9; i++) {
    const t = i / 8, lx = w * (.08 + t * .84);
    const ly = rimY + h * (.085 + Math.sin(t * Math.PI) * .075) + 12;
    circ(c, lx, ly, 9); c.fillStyle = i % 2 ? '#ffd166' : '#ffe9b8'; c.fill();
    circ(c, lx - 3, ly - 3, 3); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
  }
  // crank handle
  c.strokeStyle = '#565d6a'; c.lineWidth = 8;
  line(c, cx, h * .66, cx + w * .07, h * .66); line(c, cx + w * .07, h * .66, cx + w * .07, h * .715);
  circ(c, cx + w * .07, h * .725, 9); c.fillStyle = '#2c3038'; c.fill();
}

/* --- 29 flowerbed --- */
function flowerbedSprite(c, w, h, variant) {
  const R = rng(290 + variant * 13);
  // bed border: stone edging
  c.fillStyle = '#8d95a1'; rr(c, w * .02, h * .30, w * .96, h * .66, 30); c.fill();
  c.fillStyle = '#aab2bd'; rr(c, w * .02, h * .30, w * .96, h * .10, 26); c.fill();
  for (let i = 0; i < 10; i++) {
    c.fillStyle = shade('#a89a84', 0.92 + R() * 0.18);
    ell(c, w * (.07 + i * .096), h * .345, w * .048, h * .055); c.fill();
  }
  // soil
  c.fillStyle = grad(c, 0, h * .36, w, h * .56, '#5a4030', '#453022');
  rr(c, w * .055, h * .375, w * .89, h * .545, 24); c.fill();
  for (let i = 0; i < 420; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,230,200,0.10)' : 'rgba(0,0,0,0.18)';
    c.fillRect(w * (.07 + R() * .86), h * (.40 + R() * .49), 4, 4);
  }
  // foliage mounds: dense and dominant, mostly deep greens so the bed
  // reads as planting first and flowers second
  const greens = ['#2f9e5f', '#237a47', '#4cb877', '#1f6b3e']; // wave100 vivid planting
  for (let i = 0; i < 21; i++) {
    const fx = w * (.09 + (i % 7) * .137 + R() * .025);
    const fy = h * (.47 + ((i / 7) | 0) * .20 + R() * .04);
    leafBlob(c, fx, fy, w * .082, greens, R);
  }
  // a few small, muted flowers scattered through the leaves
  const petals = variant
    ? ['#c39bff', '#ff9db0', '#fff3d6']
    : ['#ff7d9c', '#ffd166', '#ff9d5c'];
  for (let i = 0; i < 20; i++) {
    const fx = w * (.10 + R() * .80), fy = h * (.46 + R() * .40);
    c.strokeStyle = '#2e6b45'; c.lineWidth = 3.5; c.lineCap = 'round';
    line(c, fx, fy + 12, fx, fy + 3);
    flowerDot(c, fx, fy, 10 + R() * 4, petals[i % 3], '#fff3d6');
  }
  // tall leafy sprigs at the back (green, one tiny bud at most)
  for (let i = 0; i < 7; i++) {
    const fx = w * (.12 + i * .13), fy = h * .40, lean = i % 2 ? 8 : -8;
    c.strokeStyle = '#2f8a58'; c.lineWidth = 6; c.lineCap = 'round';
    line(c, fx, h * .52, fx + lean, fy);
    for (let k = 0; k < 4; k++) {
      ell(c, fx + lean + (k % 2 ? 11 : -11), fy + 8 + k * 14, 7, 15, k % 2 ? .7 : -.7);
      c.fillStyle = greens[(i + k) % greens.length]; c.fill();
    }
    if (i % 3 === 1) flowerDot(c, fx + lean, fy - 2, 6, petals[i % 3], '#e8c987');
  }
  // little sign + watering can
  c.fillStyle = '#8a5f38'; rr(c, w * .455, h * .60, 9, h * .24, 4); c.fill();
  c.fillStyle = '#f4e3c2'; rr(c, w * .405, h * .50, w * .115, h * .13, 9); c.fill();
  flowerDot(c, w * .462, h * .565, 10, '#e8b7c8', '#e8c987');
  c.fillStyle = '#2f8f83';
  rr(c, w * .845, h * .74, w * .095, h * .17, 12); c.fill();
  c.strokeStyle = '#2f8f83'; c.lineWidth = 10; c.lineCap = 'round';
  line(c, w * .85, h * .80, w * .795, h * .70);
  c.beginPath(); c.arc(w * .892, h * .735, w * .038, Math.PI, 0); c.stroke();
  ell(c, w * .79, h * .69, 13, 9, 0.7); c.fillStyle = '#25766c'; c.fill();
  c.fillStyle = 'rgba(160,225,235,0.85)';
  for (let i = 0; i < 6; i++) ell(c, w * (.775 - R() * .02), h * (.74 + i * .035), 3.5, 6), c.fill();
  // one small, pale butterfly
  c.fillStyle = 'rgba(247,227,236,0.9)';
  ell(c, w * .72 - 9, h * .18, 10, 7, -0.6); c.fill();
  ell(c, w * .72 + 9, h * .18, 10, 7, 0.6); c.fill();
  ell(c, w * .72, h * .18 + 3, 3.5, 9); c.fillStyle = '#2c3038'; c.fill();
}

/* --- 30 taskboard (kanban) --- */
function taskboardSprite(c, w, h) {
  c.fillStyle = 'rgba(0,0,0,0.18)'; rr(c, 12, 16, w - 14, h - 24, 18); c.fill();
  c.fillStyle = '#5a6b7a'; rr(c, 4, 4, w - 8, h - 18, 18); c.fill();
  c.fillStyle = grad(c, 0, 0, w, h, '#f4f7f5', '#e6edea');
  rr(c, 16, 16, w - 32, h - 42, 12); c.fill();
  // title bar
  c.fillStyle = '#2f3a3a'; rr(c, 16, 16, w - 32, h * .13, 12); c.fill();
  c.fillStyle = '#ffd166'; circ(c, w * .075, 16 + h * .065, 11); c.fill();
  c.fillStyle = 'rgba(255,255,255,0.92)';
  rr(c, w * .115, 16 + h * .042, w * .30, 13, 6); c.fill();
  rr(c, w * .115, 16 + h * .042 + 22, w * .19, 9, 5); c.fillStyle = 'rgba(255,255,255,0.55)'; c.fill();
  // progress pill
  c.fillStyle = 'rgba(255,255,255,0.22)'; rr(c, w * .68, 16 + h * .038, w * .26, 20, 10); c.fill();
  c.fillStyle = '#7ee0c8'; rr(c, w * .68, 16 + h * .038, w * .17, 20, 10); c.fill();
  const cols = [
    { col: '#e07856', cards: 3 }, { col: '#f4b942', cards: 2 }, { col: '#2f8f83', cards: 3 },
  ];
  const R = rng(301);
  cols.forEach(({ col, cards }, ci) => {
    const x = w * (.055 + ci * .315), cw = w * .285;
    c.fillStyle = 'rgba(90,110,120,0.12)'; rr(c, x, h * .20, cw, h * .68, 14); c.fill();
    circ(c, x + 20, h * .245, 10); c.fillStyle = col; c.fill();
    c.fillStyle = 'rgba(60,75,90,0.8)'; rr(c, x + 40, h * .245 - 7, cw * .52, 13, 6); c.fill();
    c.fillStyle = col; rr(c, x + cw - 40, h * .245 - 13, 30, 26, 9); c.fill();
    c.fillStyle = '#fff'; circ(c, x + cw - 25, h * .245, 5); c.fill();
    for (let k = 0; k < cards; k++) {
      const y = h * (.315 + k * .185), ch = h * .155;
      c.fillStyle = 'rgba(0,0,0,0.10)'; rr(c, x + 13, y + 5, cw - 22, ch, 11); c.fill();
      c.fillStyle = '#ffffff'; rr(c, x + 10, y, cw - 22, ch, 11); c.fill();
      c.fillStyle = col; rr(c, x + 10, y, 9, ch, 5); c.fill();
      c.fillStyle = 'rgba(70,85,105,0.75)';
      rr(c, x + 32, y + 13, (cw - 60) * (0.65 + R() * 0.3), 10, 5); c.fill();
      c.fillStyle = 'rgba(70,85,105,0.45)';
      rr(c, x + 32, y + 32, (cw - 70) * (0.5 + R() * 0.35), 8, 4); c.fill();
      // tag + avatar dot + check
      c.fillStyle = ['#ffd9e2', '#d7f0e2', '#ffe9b8'][(ci + k) % 3];
      rr(c, x + 32, y + ch - 26, 46, 16, 8); c.fill();
      circ(c, x + cw - 38, y + ch - 19, 12);
      c.fillStyle = ['#e8b088', '#c98a5e', '#f2c49b'][(ci + k) % 3]; c.fill();
      circ(c, x + cw - 38, y + ch - 23, 6); c.fillStyle = '#3a2a20'; c.fill();
      if (ci === 2) {
        c.strokeStyle = '#2f8f83'; c.lineWidth = 5; c.lineCap = 'round'; c.lineJoin = 'round';
        c.beginPath(); c.moveTo(x + cw - 62, y + 20); c.lineTo(x + cw - 54, y + 29);
        c.lineTo(x + cw - 40, y + 12); c.stroke();
      }
    }
  });
  // marker tray
  c.fillStyle = '#7d8794'; rr(c, w * .34, h - 26, w * .32, 12, 6); c.fill();
  c.fillStyle = '#e0483e'; rr(c, w * .40, h - 36, 42, 11, 6); c.fill();
  c.fillStyle = '#2f8f83'; rr(c, w * .52, h - 36, 42, 11, 6); c.fill();
}

/* --- 31 calendar --- */
function calendarSprite(c, w, h) {
  c.fillStyle = 'rgba(0,0,0,0.16)'; rr(c, 14, 20, w - 16, h - 26, 16); c.fill();
  // back pages peeking out
  c.save(); c.translate(w / 2, h / 2); c.rotate(0.035);
  c.fillStyle = '#e8e0cc'; rr(c, -w * .42, -h * .44, w * .84, h * .88, 14); c.fill(); c.restore();
  c.fillStyle = '#fdfaf2'; rr(c, w * .07, h * .055, w * .86, h * .90, 16); c.fill();
  // header band
  const hg = c.createLinearGradient(0, 0, w, 0);
  hg.addColorStop(0, '#2f8f83'); hg.addColorStop(1, '#35998c');
  c.fillStyle = hg; rr(c, w * .07, h * .055, w * .86, h * .20, 16); c.fill();
  c.fillRect(w * .07, h * .20, w * .86, h * .055);
  c.fillStyle = 'rgba(255,255,255,0.95)';
  rr(c, w * .16, h * .105, w * .42, 17, 8); c.fill();
  rr(c, w * .16, h * .105 + 28, w * .26, 11, 6); c.fillStyle = 'rgba(255,255,255,0.6)'; c.fill();
  circ(c, w * .80, h * .145, 30); c.fillStyle = 'rgba(255,255,255,0.22)'; c.fill();
  sparkle(c, w * .80, h * .145, 19, '#ffd166');
  // binder rings
  for (let i = 0; i < 6; i++) {
    const x = w * (.16 + i * .136);
    c.strokeStyle = '#9aa3ae'; c.lineWidth = 7;
    c.beginPath(); c.arc(x, h * .055, 13, Math.PI, 0); c.stroke();
    circ(c, x, h * .075, 6); c.fillStyle = '#c7ccd4'; c.fill();
  }
  // weekday header dots
  for (let i = 0; i < 7; i++) {
    circ(c, w * (.155 + i * .115), h * .315, 7);
    c.fillStyle = i >= 5 ? '#e07856' : 'rgba(90,110,120,0.55)'; c.fill();
  }
  // day grid
  const R = rng(311);
  for (let j = 0; j < 5; j++) for (let i = 0; i < 7; i++) {
    const x = w * (.155 + i * .115), y = h * (.395 + j * .105);
    const faded = (j === 0 && i < 2) || (j === 4 && i > 4);
    if (j === 2 && i === 3) { // circled today
      circ(c, x, y, 27); c.fillStyle = '#e07856'; c.fill();
      circ(c, x, y, 27); c.strokeStyle = '#c45f3f'; c.lineWidth = 4; c.stroke();
      c.fillStyle = '#fff';
      rr(c, x - 13, y - 8, 10, 16, 4); c.fill();
      rr(c, x + 3, y - 8, 10, 16, 4); c.fill();
      sparkle(c, x + 24, y - 24, 11, '#f4b942');
      continue;
    }
    c.fillStyle = faded ? 'rgba(140,150,160,0.35)' : 'rgba(70,85,105,0.78)';
    const dw = 13 + ((i + j * 7) % 3) * 3;
    rr(c, x - dw / 2, y - 5, dw, 10, 5); c.fill();
    if (!faded && R() < 0.30) { // event dot
      circ(c, x, y + 19, 5.5);
      c.fillStyle = ['#2f8f83', '#f4b942', '#b8577a'][(i + j) % 3]; c.fill();
    }
    if (j === 1 && i === 5) { // highlighted span
      c.fillStyle = 'rgba(244,185,66,0.35)'; rr(c, x - 24, y - 17, 48, 34, 10); c.fill();
    }
  }
  // sticky note + pencil on a string
  c.save(); c.translate(w * .80, h * .86); c.rotate(0.10);
  c.fillStyle = '#ffd166'; rr(c, -44, -38, 88, 76, 7); c.fill();
  c.fillStyle = 'rgba(90,70,40,0.6)';
  for (let i = 0; i < 3; i++) c.fillRect(-32, -22 + i * 18, 64 - i * 13, 7);
  c.restore();
  c.strokeStyle = 'rgba(120,90,60,0.6)'; c.lineWidth = 3.5;
  c.beginPath(); c.moveTo(w * .13, h * .80);
  c.quadraticCurveTo(w * .10, h * .92, w * .17, h * .955); c.stroke();
  c.save(); c.translate(w * .185, h * .94); c.rotate(0.7);
  c.fillStyle = '#f4b942'; rr(c, -8, -34, 16, 52, 5); c.fill();
  c.fillStyle = '#f0dcba';
  c.beginPath(); c.moveTo(-8, 18); c.lineTo(8, 18); c.lineTo(0, 36); c.closePath(); c.fill();
  circ(c, 0, 33, 3.5); c.fillStyle = '#2c3038'; c.fill();
  c.fillStyle = '#ff9db0'; rr(c, -8, -42, 16, 10, 4); c.fill();
  c.restore();
}

/* --- 32 large plant --- */
function plantLargeSprite(c, w, h, pot) {
  const potCol = pot || '#c96a45';
  const cx = w / 2, potY = h * .78, R = rng(321);
  // stems first (behind leaves)
  c.strokeStyle = '#2e6b45'; c.lineCap = 'round';
  const leaves = [];
  for (let i = 0; i < 11; i++) {
    const a = -Math.PI / 2 + (i - 5) * 0.22;
    const len = h * (0.36 + R() * 0.18);
    const tx = cx + Math.cos(a) * len * .62, ty = potY - 16 + Math.sin(a) * len;
    c.lineWidth = Math.max(4, w * .024);
    c.beginPath(); c.moveTo(cx, potY - 14);
    c.quadraticCurveTo(cx + Math.cos(a) * len * .3, potY - 14 + Math.sin(a) * len * .55, tx, ty);
    c.stroke();
    leaves.push([tx, ty, a, 0.55 + R() * 0.35]);
  }
  // monstera-style leaves with slits and veins
  for (const [lx, ly, a, s] of leaves) {
    c.save(); c.translate(lx, ly); c.rotate(a + Math.PI / 2);
    const lw = w * .13 * s, lh = h * .187 * s;
    c.fillStyle = ['#2f8a58', '#3e9e6a', '#35794e'][(R() * 3) | 0];
    c.beginPath();
    c.moveTo(0, -lh);
    c.bezierCurveTo(lw, -lh * .72, lw * 1.05, lh * .25, 0, lh * .55);
    c.bezierCurveTo(-lw * 1.05, lh * .25, -lw, -lh * .72, 0, -lh);
    c.fill();
    c.strokeStyle = 'rgba(20,70,40,0.55)'; c.lineWidth = 4; c.lineCap = 'round';
    line(c, 0, -lh * .92, 0, lh * .48);
    for (let k = 0; k < 4; k++) {
      const vy = -lh * .62 + k * lh * .30;
      line(c, 0, vy, lw * .72, vy - lh * .16);
      line(c, 0, vy, -lw * .72, vy - lh * .16);
    }
    c.fillStyle = 'rgba(255,255,255,0.20)';
    ell(c, -lw * .38, -lh * .42, lw * .26, lh * .30, 0.35); c.fill();
    c.restore();
  }
  // big patterned pot
  c.fillStyle = grad(c, 0, potY, w, h * .22, shade(potCol, 1.16), potCol);
  c.beginPath(); c.moveTo(cx - w * .30, potY); c.lineTo(cx + w * .30, potY);
  c.lineTo(cx + w * .225, h * .985); c.lineTo(cx - w * .225, h * .985); c.closePath(); c.fill();
  c.save();
  c.beginPath(); c.moveTo(cx - w * .30, potY); c.lineTo(cx + w * .30, potY);
  c.lineTo(cx + w * .225, h * .985); c.lineTo(cx - w * .225, h * .985); c.closePath(); c.clip();
  c.strokeStyle = 'rgba(255,240,210,0.55)'; c.lineWidth = 5;
  for (let i = 0; i < 7; i++) {
    const x = cx - w * .27 + i * w * .09;
    c.beginPath(); c.moveTo(x, potY + h * .075);
    c.lineTo(x + w * .045, potY + h * .125); c.lineTo(x, potY + h * .175);
    c.lineTo(x - w * .045, potY + h * .125); c.closePath(); c.stroke();
  }
  c.fillStyle = 'rgba(0,0,0,0.14)'; c.fillRect(cx + w * .12, potY, w * .18, h * .22);
  c.restore();
  c.fillStyle = shade(potCol, 1.2); rr(c, cx - w * .335, potY - 20, w * .67, 34, 12); c.fill();
  ell(c, cx, potY - 16, w * .30, 13); c.fillStyle = '#4a3220'; c.fill();
  c.fillStyle = 'rgba(87,167,115,0.8)';
  for (let i = 0; i < 9; i++) ell(c, cx + (R() - .5) * w * .5, potY - 18 + (R() - .5) * 12, 13, 6, R()), c.fill();
  // saucer
  ell(c, cx, h * .99, w * .27, 11); c.fillStyle = shade(potCol, 0.8); c.fill();
}

/* --- 33 round rug --- */
function rugRoundSprite(c, w, h, variant, baseCol, accentCol) {
  const cx = w / 2, cy = h / 2;
  const base = baseCol || (variant ? '#1e4d5c' : '#7e2a35');
  const accent = accentCol || (variant ? '#e8c987' : '#e8b57e');
  ell(c, cx, cy + 7, w * .485, h * .47); c.fillStyle = shade(base, 0.78); c.fill();
  ell(c, cx, cy, w * .485, h * .47); c.fillStyle = base; c.fill();
  ell(c, cx, cy, w * .445, h * .425);
  c.strokeStyle = accent; c.lineWidth = 8; c.stroke();
  ell(c, cx, cy, w * .40, h * .375);
  c.strokeStyle = 'rgba(255,240,210,0.55)'; c.lineWidth = 3.5; c.stroke();
  // dot ring
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2;
    circ(c, cx + Math.cos(a) * w * .422, cy + Math.sin(a) * h * .40, 5.5);
    c.fillStyle = i % 2 ? accent : 'rgba(255,240,210,0.8)'; c.fill();
  }
  // petal ring
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2;
    c.save(); c.translate(cx + Math.cos(a) * w * .315, cy + Math.sin(a) * h * .30);
    c.rotate(a + Math.PI / 2);
    c.strokeStyle = accent; c.lineWidth = 4.5;
    ell(c, 0, 0, w * .035, h * .062); c.stroke();
    circ(c, 0, 0, 5); c.fillStyle = accent; c.fill();
    c.restore();
  }
  // centre medallion
  const dia = (s, col, fill) => {
    c.save(); c.translate(cx, cy); c.scale(1, h / w); c.rotate(Math.PI / 4);
    if (fill) { c.fillStyle = col; c.fillRect(-s, -s, s * 2, s * 2); }
    else { c.strokeStyle = col; c.lineWidth = 6; c.strokeRect(-s, -s, s * 2, s * 2); }
    c.restore();
  };
  dia(w * .17, accent, false);
  dia(w * .125, 'rgba(255,240,210,0.65)', false);
  dia(w * .07, accent, true);
  circ(c, cx, cy, 13); c.fillStyle = '#fff3d6'; c.fill();
  flowerDot(c, cx, cy, 17, variant ? '#7fc8bc' : '#e07856', '#ffd166');
  // dark rim so the round rug edge reads against the floor
  ell(c, cx, cy, w * .485, h * .47);
  c.strokeStyle = shade(base, 0.55); c.lineWidth = 10; c.stroke();
  // tassels around the rim
  c.strokeStyle = accent; c.lineWidth = 4; c.lineCap = 'round';
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * Math.PI * 2;
    const x0 = cx + Math.cos(a) * w * .485, y0 = cy + Math.sin(a) * h * .47;
    line(c, x0, y0, cx + Math.cos(a) * w * .505, cy + Math.sin(a) * h * .495);
  }
}

/* --- 34 stepping-stone path (transparent gaps show the floor) --- */
function pathStoneSprite(c, w, h) {
  const R = rng(341);
  const stones = [
    [.22, .26, .165, .24], [.56, .20, .19, .27], [.87, .34, .14, .22],
    [.13, .62, .15, .24], [.45, .54, .20, .29], [.81, .70, .165, .24],
    [.28, .88, .16, .19], [.63, .92, .14, .16],
  ];
  for (const [sx, sy, srw, srh] of stones) {
    const x = w * sx, y = h * sy, rw = w * srw, rh = h * srh;
    // irregular rounded stone
    c.fillStyle = shade('#b3a58c', 0.92 + R() * 0.16);
    c.beginPath();
    const pts = 9;
    for (let i = 0; i <= pts; i++) {
      const a = i / pts * Math.PI * 2;
      const jitter = 0.88 + R() * 0.20;
      const px = x + Math.cos(a) * rw * jitter, py = y + Math.sin(a) * rh * jitter;
      if (i === 0) c.moveTo(px, py);
      else {
        const pa = (i - .5) / pts * Math.PI * 2;
        c.quadraticCurveTo(x + Math.cos(pa) * rw * 1.04, y + Math.sin(pa) * rh * 1.04, px, py);
      }
    }
    c.fill();
    c.save(); c.clip();
    c.fillStyle = 'rgba(255,250,235,0.28)';
    ell(c, x - rw * .3, y - rh * .38, rw * .55, rh * .42, -0.3); c.fill();
    for (let i = 0; i < 90; i++) {
      c.fillStyle = R() > .5 ? 'rgba(255,250,235,0.16)' : 'rgba(110,90,60,0.16)';
      c.fillRect(x + (R() - .5) * rw * 1.7, y + (R() - .5) * rh * 1.7, 3.5, 3.5);
    }
    c.strokeStyle = 'rgba(110,90,60,0.35)'; c.lineWidth = 3; c.lineCap = 'round';
    c.beginPath(); c.moveTo(x - rw * .5, y + rh * .2);
    c.quadraticCurveTo(x - rw * .1, y - rh * .1, x + rw * .45, y + rh * .28); c.stroke();
    c.restore();
    c.strokeStyle = 'rgba(100,82,54,0.45)'; c.lineWidth = 5;
    ell(c, x, y, rw * .97, rh * .97); c.stroke();
  }
  // grass tufts + tiny flowers in the gaps
  c.strokeStyle = '#3e9e6a'; c.lineWidth = 4.5; c.lineCap = 'round';
  for (let i = 0; i < 22; i++) {
    const gx = R() * w, gy = R() * h;
    for (let k = -1; k <= 1; k++) line(c, gx, gy, gx + k * 8, gy - 15 - R() * 10);
  }
  for (let i = 0; i < 8; i++)
    flowerDot(c, R() * w, R() * h, 9, ['#fdfaf2', '#ffd166', '#f7c3d4'][i % 3], '#f4b942');
}

/* --- wall decor: paintings + clock (enrichment for lounge/library) --- */
function paintingSprite(c, w, h, variant) {
  c.fillStyle = 'rgba(0,0,0,0.18)'; rr(c, 12, 16, w - 14, h - 22, 14); c.fill();
  c.fillStyle = variant ? '#5a3d24' : '#b8863c'; rr(c, 4, 4, w - 8, h - 14, 14); c.fill();
  c.fillStyle = '#f7efe0'; rr(c, 16, 16, w - 32, h - 38, 8); c.fill();
  const ix = 30, iy = 30, iw = w - 60, ih = h - 66;
  c.save(); rr(c, ix, iy, iw, ih, 5); c.clip();
  if (!variant) { // sunset hills landscape
    const g = c.createLinearGradient(0, iy, 0, iy + ih);
    g.addColorStop(0, '#f7c98b'); g.addColorStop(.55, '#f2a56b'); g.addColorStop(1, '#e07856');
    c.fillStyle = g; c.fillRect(ix, iy, iw, ih);
    circ(c, ix + iw * .68, iy + ih * .42, ih * .20); c.fillStyle = '#fff3d6'; c.fill();
    c.fillStyle = '#7a5a72';
    c.beginPath(); c.moveTo(ix, iy + ih); c.lineTo(ix + iw * .30, iy + ih * .48);
    c.lineTo(ix + iw * .55, iy + ih); c.closePath(); c.fill();
    c.fillStyle = '#4a4460';
    c.beginPath(); c.moveTo(ix + iw * .38, iy + ih); c.lineTo(ix + iw * .72, iy + ih * .40);
    c.lineTo(ix + iw, iy + ih); c.closePath(); c.fill();
    c.fillStyle = '#2f3a3a';
    for (let i = 0; i < 7; i++) { // pine silhouettes
      const tx = ix + iw * (.08 + i * .14), th = ih * (.16 + (i % 3) * .05);
      c.beginPath(); c.moveTo(tx, iy + ih - th);
      c.lineTo(tx + 13, iy + ih); c.lineTo(tx - 13, iy + ih); c.closePath(); c.fill();
    }
    c.strokeStyle = 'rgba(60,50,70,0.85)'; c.lineWidth = 4; c.lineCap = 'round';
    for (const [bx, by] of [[.24, .26], [.36, .18]]) {
      c.beginPath(); c.arc(ix + iw * bx - 10, iy + ih * by, 10, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
      c.beginPath(); c.arc(ix + iw * bx + 10, iy + ih * by, 10, Math.PI * 1.15, Math.PI * 1.85); c.stroke();
    }
  } else { // geometric arches, turquoise and gold
    c.fillStyle = '#f4e3c2'; c.fillRect(ix, iy, iw, ih);
    const arch = (x, aw, ah, col) => {
      c.fillStyle = col;
      c.beginPath(); c.moveTo(x, iy + ih); c.lineTo(x, iy + ih - ah + aw / 2);
      c.arc(x + aw / 2, iy + ih - ah + aw / 2, aw / 2, Math.PI, 0);
      c.lineTo(x + aw, iy + ih); c.closePath(); c.fill();
    };
    arch(ix + iw * .06, iw * .52, ih * .88, '#2f8f83');
    arch(ix + iw * .34, iw * .44, ih * .70, '#e8b57e');
    arch(ix + iw * .56, iw * .36, ih * .52, '#b8577a');
    circ(c, ix + iw * .78, iy + ih * .24, ih * .13); c.fillStyle = '#f4b942'; c.fill();
    c.fillStyle = 'rgba(47,143,131,0.85)';
    for (let i = 0; i < 5; i++) { // boteh-like teardrop dots
      const bx = ix + iw * (.14 + i * .07), by = iy + ih * (.30 + (i % 2) * .12);
      ell(c, bx, by, 7, 11, 0.5); c.fillStyle = 'rgba(244,227,194,0.9)'; c.fill();
    }
    c.fillStyle = 'rgba(90,61,36,0.8)'; c.fillRect(ix, iy + ih - 8, iw, 8);
  }
  c.restore();
  c.fillStyle = 'rgba(255,255,255,0.14)';
  c.beginPath(); c.moveTo(w * .42, 16); c.lineTo(w * .62, 16);
  c.lineTo(w * .36, h - 22); c.lineTo(w * .20, h - 22); c.closePath(); c.fill();
}
function wallClockSprite(c, w, h) {
  const cx = w / 2, cy = h / 2;
  circ(c, cx + 6, cy + 10, w * .44); c.fillStyle = 'rgba(0,0,0,0.16)'; c.fill();
  circ(c, cx, cy, w * .46); c.fillStyle = '#8a5f38'; c.fill();
  circ(c, cx, cy, w * .415); c.fillStyle = '#fdfaf2'; c.fill();
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const big = i % 3 === 0;
    circ(c, cx + Math.cos(a) * w * .345, cy + Math.sin(a) * w * .345, big ? 9 : 5);
    c.fillStyle = big ? '#2f8f83' : 'rgba(90,110,120,0.6)'; c.fill();
  }
  c.strokeStyle = '#2c3038'; c.lineCap = 'round';
  c.lineWidth = 13; line(c, cx, cy, cx + w * .16, cy - w * .20); // hour
  c.lineWidth = 9; line(c, cx, cy, cx - w * .05, cy - w * .30); // minute
  c.strokeStyle = '#e07856'; c.lineWidth = 5;
  line(c, cx - w * .06, cy + w * .12, cx + w * .20, cy + w * .24); // second
  circ(c, cx, cy, 13); c.fillStyle = '#e07856'; c.fill();
  circ(c, cx - 4, cy - 4, 4.5); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fill();
  c.fillStyle = 'rgba(255,255,255,0.20)';
  ell(c, cx - w * .17, cy - w * .22, w * .17, w * .10, -0.7); c.fill();
  // pendulum hint below
  c.strokeStyle = '#8a5f38'; c.lineWidth = 7;
  line(c, cx, cy + w * .44, cx + w * .06, h * .925);
  circ(c, cx + w * .065, h * .932, 14); c.fillStyle = '#f4b942'; c.fill();
}

/* --- v2 floors for the new zones --- */
function grassFloor(c, w, h) {
  const R = rng(501);
  c.fillStyle = '#5da862'; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 16; i++) {
    c.fillStyle = shade('#5da862', 0.96 + R() * 0.08);
    ell(c, R() * w, R() * h, 22 + R() * 30, 14 + R() * 18, R() * 3); c.fill();
  }
  c.lineCap = 'round';
  for (let i = 0; i < 900; i++) {
    const x = R() * w, y = R() * h;
    c.strokeStyle = ['rgba(46,107,69,0.55)', 'rgba(140,210,140,0.5)', 'rgba(87,181,126,0.55)'][(R() * 3) | 0];
    c.lineWidth = 3;
    line(c, x, y, x + (R() - .5) * 8, y - 9 - R() * 9);
  }
  for (let i = 0; i < 5; i++) // clover + tiny blooms
    flowerDot(c, R() * w, R() * h, 4.5 + R() * 3, ['#fdfaf2', '#ffd166', '#f7c3d4'][(R() * 3) | 0], '#f4b942');
}
function deckFloor(c, w, h) {
  const R = rng(511);
  c.fillStyle = '#7d5c38'; c.fillRect(0, 0, w, h); // wave100 richer deck
  const plankH = h / 4;
  for (let j = 0; j < 4; j++) {
    c.fillStyle = shade('#a87f52', 0.90 + R() * 0.20);
    c.fillRect(0, j * plankH, w, plankH);
    c.strokeStyle = 'rgba(90,58,30,0.34)'; c.lineWidth = 3;
    for (let i = 0; i < 1; i++) {
      const gy = j * plankH + 8 + R() * (plankH - 16);
      c.beginPath(); c.moveTo(4, gy);
      c.bezierCurveTo(w / 3, gy + (R() - .5) * 6, w * 2 / 3, gy + (R() - .5) * 6, w - 4, gy);
      c.stroke();
    }
    c.fillStyle = 'rgba(50,32,16,0.55)'; c.fillRect(0, j * plankH, w, 4);
    c.fillStyle = 'rgba(255,240,210,0.20)'; c.fillRect(0, j * plankH + 4, w, 2.5);
    c.fillStyle = '#6e5638';
    for (const sx of [.06, .5, .94]) { circ(c, w * sx, j * plankH + plankH / 2, 4); c.fill(); }
    c.fillRect(((j % 2) * .5 + .25) * w, j * plankH, 4, plankH);
  }
}
function herringboneFloor(c, w, h) {
  const R = rng(521);
  c.fillStyle = '#77512e'; c.fillRect(0, 0, w, h); // wave100 calmer walnut
  const pw = w / 3, ph = pw / 2.6;
  for (let j = -1; j < 7; j++) for (let i = -1; i < 5; i++) {
    for (const s of [0, 1]) {
      c.save();
      c.translate(i * pw + (j % 2) * pw / 2, j * ph * 1.42);
      c.rotate(s ? -Math.PI / 4 : Math.PI / 4);
      c.fillStyle = shade('#8f653c', 0.92 + R() * 0.16);
      rr(c, -pw * .52, -ph / 2, pw * 1.04, ph, 4); c.fill();
      c.strokeStyle = 'rgba(80,50,26,0.20)'; c.lineWidth = 2.5;
      rr(c, -pw * .52, -ph / 2, pw * 1.04, ph, 4); c.stroke();
      c.restore();
    }
  }
}
function gameFloor(c, w, h) {
  const R = rng(531);
  c.fillStyle = '#2c3550'; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 140; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.14)';
    c.fillRect(R() * w, R() * h, 3, 3);
  }
  const cols = ['#e07856', '#f4b942', '#2f8f83', '#b8577a', '#5b7fb8'];
  for (let i = 0; i < 13; i++) {
    const x = R() * w, y = R() * h, col = cols[(R() * 5) | 0];
    c.fillStyle = col; c.strokeStyle = col;
    const kind = (R() * 4) | 0;
    if (kind === 0) { circ(c, x, y, 5 + R() * 5); c.fill(); }
    else if (kind === 1) {
      c.beginPath(); c.moveTo(x, y - 11); c.lineTo(x + 11, y + 9); c.lineTo(x - 11, y + 9);
      c.closePath(); c.fill();
    } else if (kind === 2) { c.lineWidth = 5; c.lineCap = 'round'; line(c, x - 12, y, x + 12, y - 8); }
    else { c.lineWidth = 4.5; ell(c, x, y, 12, 8, R()); c.stroke(); }
  }
}
function workFloor(c, w, h) { // wave100: slate carpet with chevron pinstripes
  const R = rng(561);
  c.fillStyle = '#54657e'; c.fillRect(0, 0, w, h);
  c.strokeStyle = 'rgba(190,215,240,0.20)'; c.lineWidth = 5; c.lineCap = 'round';
  for (let j = 0; j < 4; j++) for (let i = 0; i < 2; i++) {
    const x = i * w / 2, y = j * h / 4;
    c.beginPath(); c.moveTo(x + 14, y + h / 8); c.lineTo(x + w / 4, y + 12);
    c.lineTo(x + w / 2 - 14, y + h / 8); c.stroke();
  }
  for (let i = 0; i < 220; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.09)';
    c.fillRect(R() * w, R() * h, 3, 3);
  }
  c.strokeStyle = 'rgba(0,0,0,0.16)'; c.lineWidth = 2; c.strokeRect(1, 1, w - 2, h - 2);
}
function meetingFloor(c, w, h) { // wave100: deep teal with diamond lattice
  const R = rng(571);
  c.fillStyle = '#27524d'; c.fillRect(0, 0, w, h);
  c.strokeStyle = 'rgba(150,220,205,0.16)'; c.lineWidth = 4;
  for (const [cx, cy] of [[0,0],[w,0],[0,h],[w,h],[w/2,h/2]]) {
    c.save(); c.translate(cx, cy); c.rotate(Math.PI / 4);
    c.strokeRect(-w * .21, -w * .21, w * .42, w * .42); c.restore();
  }
  for (let i = 0; i < 220; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.10)';
    c.fillRect(R() * w, R() * h, 3, 3);
  }
}
function loungeFloor(c, w, h) {
  carpet(c, w, h, '#a85f4a', 541, 'rgba(0,0,0,0.08)');
}
function studioFloor(c, w, h) {
  const R = rng(551);
  c.fillStyle = '#ddd6c8'; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 130; i++) {
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.16)' : 'rgba(120,110,90,0.12)';
    c.fillRect(R() * w, R() * h, 3, 3);
  }
  c.strokeStyle = 'rgba(140,128,104,0.25)'; c.lineWidth = 3;
  c.strokeRect(0, 0, w, h); line(c, w / 2, 0, w / 2, h); line(c, 0, h / 2, w, h / 2);
}

/* --- lobby (zone 0) garden-atrium set: cream marble, emerald,
   terracotta velvet, dark wood and brass --- */
function marbleFloor(c, w, h) {
  // Seamless, near-plain cream marble: no tile grid, no per-tile frame
  // or diamond inlay. Only very faint veins and one hairline gold seam
  // on the repeat boundary, so the floor stays calm under furniture.
  const R = rng(601);
  c.fillStyle = '#f0dfc0'; c.fillRect(0, 0, w, h); // wave100: warmer cream, reads as marble not blank
  // faint marble veins (wrapped so the repeat has no cut lines)
  const veins = [
    [[-10, 52], [62, 66], [124, 50], [202, 80]],
    [[36, -8], [56, 68], [44, 142], [74, 200]],
    [[-6, 158], [58, 144], [110, 168], [170, 152]],
  ];
  c.lineCap = 'round';
  for (const [vi, pts] of veins.entries()) {
    c.strokeStyle = vi % 2 ? 'rgba(184,140,60,0.20)' : 'rgba(150,138,118,0.24)';
    c.lineWidth = 2.5;
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
      c.beginPath();
      c.moveTo(pts[0][0] + dx, pts[0][1] + dy);
      c.bezierCurveTo(pts[1][0] + dx, pts[1][1] + dy, pts[2][0] + dx, pts[2][1] + dy,
        pts[3][0] + dx, pts[3][1] + dy);
      c.stroke();
    }
  }
  for (let i = 0; i < 28; i++) {
    const x = R() * w, y = R() * h;
    c.fillStyle = R() > .5 ? 'rgba(255,255,255,0.10)' : 'rgba(190,170,135,0.07)';
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h])
      c.fillRect(x + dx, y + dy, 2.5, 2.5);
  }
  // hairline seam on the repeat boundary only (drawn on both edges):
  // a whisper of grout with a fine gold thread through it
  for (const p of [0, w]) {
    c.fillStyle = 'rgba(198,182,150,0.20)'; c.fillRect(p - 1.5, 0, 3, h);
    c.fillStyle = 'rgba(184,140,60,0.26)'; c.fillRect(p - 0.5, 0, 1, h);
  }
  for (const p of [0, h]) {
    c.fillStyle = 'rgba(198,182,150,0.20)'; c.fillRect(0, p - 1.5, w, 3);
    c.fillStyle = 'rgba(184,140,60,0.26)'; c.fillRect(0, p - 0.5, w, 1);
  }
  // wave100: brass diamond inlay at each repeat corner (wrapped)
  for (const dx of [0, w]) for (const dy of [0, h]) {
    c.save(); c.translate(dx, dy); c.rotate(Math.PI / 4);
    c.strokeStyle = 'rgba(184,140,60,0.75)'; c.lineWidth = 3;
    c.strokeRect(-13, -13, 26, 26);
    c.fillStyle = 'rgba(20,83,45,0.85)'; c.fillRect(-5, -5, 10, 10);
    c.restore();
  }
}
function rugLobbySprite(c, w, h) {
  // Emerald rug with a simple double-line cream/gold frame and stepped
  // geometric corners (reference style): no zigzag/fringe edging, no
  // large centre diamonds — just a few small, sparse motifs.
  c.fillStyle = 'rgba(30,18,12,0.32)'; rr(c, 0, 9, w, h - 9, 20); c.fill();
  c.fillStyle = shade('#14532d', 0.62); rr(c, 0, 3, w, h - 6, 20); c.fill();
  c.fillStyle = '#14532d'; rr(c, 6, 0, w - 12, h - 9, 17); c.fill();
  // double-line frame: cream outer, gold inner, hairline cream inside
  c.strokeStyle = '#f4e3c2'; c.lineWidth = 5;
  rr(c, 17, 14, w - 34, h - 37, 10); c.stroke();
  c.strokeStyle = '#d4af5f'; c.lineWidth = 3;
  rr(c, 27, 24, w - 54, h - 57, 8); c.stroke();
  c.strokeStyle = 'rgba(244,227,194,0.45)'; c.lineWidth = 1.8;
  rr(c, 35, 32, w - 70, h - 73, 6); c.stroke();
  // stepped geometric corner ornaments between the frame lines
  const corner = (x, y, sx, sy) => {
    c.strokeStyle = '#f4e3c2'; c.lineWidth = 3.5; c.lineCap = 'square';
    c.beginPath();
    c.moveTo(x + sx * 26, y); c.lineTo(x + sx * 10, y); c.lineTo(x + sx * 10, y + sy * 10);
    c.lineTo(x, y + sy * 10); c.lineTo(x, y + sy * 26);
    c.stroke();
    c.fillStyle = '#d4af5f'; c.fillRect(x + sx * 13 - 3, y + sy * 13 - 3, 6, 6);
  };
  corner(22, 19, 1, 1); corner(w - 22, 19, -1, 1);
  corner(22, h - 28, 1, -1); corner(w - 22, h - 28, -1, -1);
  // small sparse centre motifs: three tiny diamonds with dot accents
  const motif = (x, y) => {
    c.save(); c.translate(x, y); c.rotate(Math.PI / 4);
    c.strokeStyle = 'rgba(212,175,95,0.85)'; c.lineWidth = 2.5;
    c.strokeRect(-8, -8, 16, 16);
    c.fillStyle = 'rgba(244,227,194,0.9)'; c.fillRect(-2.5, -2.5, 5, 5);
    c.restore();
  };
  const cy = (h - 9) / 2;
  motif(w * .30, cy); motif(w * .50, cy); motif(w * .70, cy);
  c.fillStyle = 'rgba(244,227,194,0.55)';
  for (const dx of [.40, .60]) { circ(c, w * dx, cy, 3); c.fill(); }
}
function marbleRoundTable(c, w, h) {
  const cx = w / 2;
  // brass pedestal + disc base
  ell(c, cx, h * .955, w * .25, h * .042); c.fillStyle = '#8a6528'; c.fill();
  ell(c, cx, h * .935, w * .25, h * .042); c.fillStyle = grad(c, 0, h * .88, w, h * .1, '#e0bc72', '#b8863c'); c.fill();
  c.fillStyle = '#b8863c'; rr(c, cx - w * .035, h * .52, w * .07, h * .42, 6); c.fill();
  c.fillStyle = 'rgba(255,240,200,0.55)'; rr(c, cx - w * .035, h * .52, w * .022, h * .42, 5); c.fill();
  ell(c, cx, h * .60, w * .085, h * .030); c.fillStyle = '#c9a24d'; c.fill();
  ell(c, cx, h * .86, w * .075, h * .026); c.fillStyle = '#c9a24d'; c.fill();
  // marble top with brass rim
  c.fillStyle = '#d8c9a8'; ell(c, cx, h * .405, w * .48, h * .29); c.fill();
  c.fillStyle = grad(c, 0, h * .05, w, h * .6, '#fbf6ea', '#eee2c8');
  ell(c, cx, h * .355, w * .48, h * .29); c.fill();
  c.save(); ell(c, cx, h * .355, w * .48, h * .29); c.clip();
  c.strokeStyle = 'rgba(176,162,138,0.35)'; c.lineWidth = 2.5; c.lineCap = 'round';
  for (const [x1, y1, x2, y2, x3, y3] of [[.08, .30, .34, .22, .58, .34], [.30, .52, .55, .40, .88, .46], [.16, .44, .40, .52, .66, .44]]) {
    c.beginPath(); c.moveTo(w * x1, h * y1);
    c.quadraticCurveTo(w * x2, h * y2, w * x3, h * y3); c.stroke();
  }
  c.restore();
  ell(c, cx, h * .355, w * .48, h * .29);
  c.strokeStyle = '#c9a24d'; c.lineWidth = 5; c.stroke();
  ell(c, cx, h * .355, w * .415, h * .24);
  c.strokeStyle = 'rgba(184,140,60,0.45)'; c.lineWidth = 2.5; c.stroke();
  // emerald book + brass vase with greenery
  c.save(); c.translate(w * .30, h * .44); c.rotate(-0.22);
  c.fillStyle = '#14532d'; rr(c, -30, -22, 60, 44, 6); c.fill();
  c.fillStyle = '#f7efe0'; rr(c, -25, -17, 50, 34, 4); c.fill();
  c.strokeStyle = '#c9a24d'; c.lineWidth = 3; rr(c, -25, -17, 50, 34, 4); c.stroke();
  c.restore();
  c.fillStyle = grad(c, 0, h * .16, w, h * .2, '#e0bc72', '#a87c34');
  c.beginPath(); c.moveTo(cx + w * .14, h * .34); c.lineTo(cx + w * .20, h * .34);
  c.lineTo(cx + w * .185, h * .20); c.lineTo(cx + w * .155, h * .20); c.closePath(); c.fill();
  c.fillStyle = '#2f8a58';
  for (let i = -2; i <= 2; i++) { ell(c, cx + w * .17 + i * 11, h * .155 - (2 - Math.abs(i)) * 7, 8, 19, i * .45); c.fill(); }
}
function welcomeDesk(c, w, h) {
  // dark-wood front with brass panel mouldings (no pastry case / menu)
  c.fillStyle = grad(c, 0, h * .34, w, h * .62, '#54381f', '#3a2817');
  rr(c, w * .03, h * .34, w * .94, h * .62, 12); c.fill();
  for (let i = 0; i < 3; i++) {
    const px = w * (.075 + i * .305);
    c.fillStyle = 'rgba(255,225,180,0.06)'; rr(c, px, h * .44, w * .26, h * .40, 8); c.fill();
    c.strokeStyle = 'rgba(201,162,77,0.80)'; c.lineWidth = 3.5;
    rr(c, px, h * .44, w * .26, h * .40, 8); c.stroke();
    c.strokeStyle = 'rgba(201,162,77,0.35)'; c.lineWidth = 2;
    rr(c, px + 9, h * .44 + 9, w * .26 - 18, h * .40 - 18, 6); c.stroke();
  }
  c.fillStyle = '#b8863c'; rr(c, w * .03, h * .905, w * .94, h * .045, 8); c.fill(); // brass kick
  c.fillStyle = 'rgba(255,240,200,0.5)'; rr(c, w * .03, h * .905, w * .94, 3, 2); c.fill();
  // marble top slab with brass edge
  c.fillStyle = '#a87c34'; rr(c, 0, h * .285, w, h * .075, 9); c.fill();
  c.fillStyle = grad(c, 0, h * .20, w, h * .12, '#fbf6ea', '#ecdfc4');
  rr(c, 0, h * .205, w, h * .095, 9); c.fill();
  c.save(); rr(c, 0, h * .205, w, h * .095, 9); c.clip();
  c.strokeStyle = 'rgba(176,162,138,0.40)'; c.lineWidth = 2.5; c.lineCap = 'round';
  for (const [x1, x2, x3] of [[.06, .30, .52], [.44, .66, .90], [.18, .40, .62]]) {
    c.beginPath(); c.moveTo(w * x1, h * .27);
    c.quadraticCurveTo(w * x2, h * .225, w * x3, h * .265); c.stroke();
  }
  c.restore();
  // small potted plant, left: a neat brass pot with a compact tuft
  // that stays well inside the sprite (no wide green smear)
  c.strokeStyle = '#2e6b45'; c.lineWidth = 3.5; c.lineCap = 'round';
  for (let i = -2; i <= 2; i++)
    line(c, w * .125, h * .15, w * .125 + i * 7, h * (.105 - (2 - Math.abs(i)) * .012));
  for (let i = -2; i <= 2; i++) {
    ell(c, w * .125 + i * 7, h * (.095 - (2 - Math.abs(i)) * .014), 5.5, 12, i * .38);
    c.fillStyle = ['#2f8a58', '#3e9e6a', '#22663e', '#3e9e6a', '#2f8a58'][i + 2]; c.fill();
  }
  c.fillStyle = grad(c, 0, h * .14, w, h * .08, '#e0bc72', '#a87c34');
  c.beginPath(); c.moveTo(w * .098, h * .148); c.lineTo(w * .152, h * .148);
  c.lineTo(w * .144, h * .215); c.lineTo(w * .106, h * .215); c.closePath(); c.fill();
  c.fillStyle = '#c9a24d'; rr(c, w * .094, h * .138, w * .062, h * .022, 4); c.fill();
  ell(c, w * .125, h * .140, w * .027, 3.5); c.fillStyle = '#4a3220'; c.fill();
  // open guest book, centre
  c.save(); c.translate(w * .50, h * .175); c.rotate(-0.04);
  c.fillStyle = '#14532d'; rr(c, -w * .115, -h * .045, w * .23, h * .095, 7); c.fill();
  c.fillStyle = '#fdfaf2';
  rr(c, -w * .105, -h * .055, w * .102, h * .09, 5); c.fill();
  rr(c, w * .003, -h * .055, w * .102, h * .09, 5); c.fill();
  c.strokeStyle = 'rgba(120,105,80,0.55)'; c.lineWidth = 2.5;
  line(c, 0, -h * .055, 0, h * .035);
  c.fillStyle = 'rgba(100,110,130,0.55)';
  for (let i = 0; i < 3; i++) {
    c.fillRect(-w * .09, -h * .035 + i * h * .026, w * .07, 4);
    c.fillRect(w * .02, -h * .035 + i * h * .026, w * .07 - (i % 2) * w * .02, 4);
  }
  c.restore();
  // brass service bell, right
  ell(c, w * .855, h * .215, w * .045, h * .020); c.fillStyle = '#8a6528'; c.fill();
  c.fillStyle = grad(c, 0, h * .10, w, h * .12, '#f0d9a0', '#b8863c');
  c.beginPath(); c.arc(w * .855, h * .21, w * .038, Math.PI, 0); c.closePath(); c.fill();
  circ(c, w * .855, h * .105, 7); c.fillStyle = '#c9a24d'; c.fill();
  circ(c, w * .84, h * .155, 6); c.fillStyle = 'rgba(255,255,255,0.75)'; c.fill();
}
function benchLobby(c, w, h) {
  const wood = '#4a3226', brass = '#b8863c';
  // brass side frames + feet
  c.strokeStyle = brass; c.lineWidth = 11; c.lineCap = 'round';
  for (const sx of [.09, .91]) {
    line(c, w * sx, h * .30, w * sx, h * .95);
    line(c, w * sx, h * .62, w * (sx + (sx < .5 ? .055 : -.055)), h * .62);
    ell(c, w * sx, h * .965, w * .055, 8); c.fillStyle = brass; c.fill();
  }
  // dark-wood back + seat slats
  for (let i = 0; i < 3; i++) {
    const y = h * (.08 + i * .17);
    c.fillStyle = grad(c, 0, y, w, h * .13, shade(wood, 1.25), wood);
    rr(c, w * .05, y, w * .90, h * .125, 14); c.fill();
    c.fillStyle = '#e0bc72';
    circ(c, w * .09, y + h * .062, 5); c.fill(); circ(c, w * .91, y + h * .062, 5); c.fill();
  }
  for (let i = 0; i < 3; i++) {
    const y = h * (.585 + i * .10);
    c.fillStyle = grad(c, 0, y, w, h * .10, shade(wood, 1.35 - i * .08), shade(wood, 1.12 - i * .08));
    rr(c, w * .045, y, w * .91, h * .095, 12); c.fill();
  }
  c.fillStyle = shade(wood, 0.8); rr(c, w * .045, h * .875, w * .91, h * .05, 10); c.fill();
  // emerald cushion, left
  c.fillStyle = '#14532d'; rr(c, w * .13, h * .595, w * .28, h * .125, 20); c.fill();
  c.strokeStyle = 'rgba(212,175,95,0.8)'; c.lineWidth = 3.5;
  rr(c, w * .155, h * .615, w * .23, h * .085, 15); c.stroke();
  // cream throw draped over the right seat, hanging at the front
  c.fillStyle = '#f4e3c2';
  c.beginPath(); c.moveTo(w * .56, h * .575);
  c.quadraticCurveTo(w * .72, h * .53, w * .88, h * .585);
  c.lineTo(w * .875, h * .86); c.quadraticCurveTo(w * .72, h * .905, w * .575, h * .85);
  c.closePath(); c.fill();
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
  c.fillStyle = '#5a3d24';
  rr(c, w * .07, h * .88, 14, h * .11, 5); c.fill();
  rr(c, w * .93 - 14, h * .88, 14, h * .11, 5); c.fill();
  // the tall back panel is what the viewer sees from behind
  c.fillStyle = shade(color, 0.78); rr(c, w * .04, h * .10, w * .92, h * .72, 40); c.fill();
  c.fillStyle = grad(c, 0, h * .04, w, h * .8, shade(color, 1.10), shade(color, 0.92));
  rr(c, w * .04, h * .05, w * .92, h * .72, 40); c.fill();
  // cushion tops peeking over the back rail
  for (let i = 0; i < 3; i++) {
    c.fillStyle = shade(color, 1.16 + (i % 2) * .04);
    rr(c, w * (.12 + i * .27), h * .015, w * .24, h * .13, 26); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.13)'; c.lineWidth = 3.5;
    rr(c, w * (.12 + i * .27), h * .015, w * .24, h * .13, 26); c.stroke();
  }
  // stitched panel seams + piping on the back
  c.strokeStyle = 'rgba(255,255,255,0.30)'; c.lineWidth = 3.5; c.setLineDash([9, 7]);
  for (const sx of [.365, .635]) line(c, w * sx, h * .16, w * sx, h * .68);
  line(c, w * .10, h * .66, w * .90, h * .66);
  c.setLineDash([]);
  c.strokeStyle = 'rgba(0,0,0,0.15)'; c.lineWidth = 4;
  rr(c, w * .075, h * .13, w * .85, h * .58, 32); c.stroke();
  // arms wrap around the sides
  c.fillStyle = shade(color, 0.88);
  rr(c, w * .005, h * .30, w * .10, h * .58, 30); c.fill();
  rr(c, w * .895, h * .30, w * .10, h * .58, 30); c.fill();
  c.fillStyle = shade(color, 1.10);
  ell(c, w * .055, h * .32, w * .048, h * .06); c.fill();
  ell(c, w * .945, h * .32, w * .048, h * .06); c.fill();
  // throw draped over the back, hanging toward the viewer
  c.fillStyle = pillow;
  c.beginPath(); c.moveTo(w * .70, h * .06);
  c.quadraticCurveTo(w * .80, h * .0, w * .88, h * .08);
  c.lineTo(w * .865, h * .52); c.quadraticCurveTo(w * .79, h * .58, w * .715, h * .50);
  c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 4.5;
  line(c, w * .718, h * .20, w * .872, h * .22);
  line(c, w * .716, h * .34, w * .868, h * .36);
  c.strokeStyle = 'rgba(255,240,210,0.85)'; c.lineWidth = 3.5; c.lineCap = 'round';
  for (let i = 0; i < 5; i++)
    line(c, w * (.725 + i * .032), h * .535, w * (.725 + i * .032), h * .585);
  // base shadow line
  c.fillStyle = 'rgba(0,0,0,0.16)'; rr(c, w * .06, h * .78, w * .88, h * .09, 16); c.fill();
}
function sofaSideSprite(c, w, h, color, pillow) {
  // vertical rect: length runs north-south, back on the west edge
  c.fillStyle = '#5a3d24';
  rr(c, w * .10, h * .035, 13, h * .045, 5); c.fill();
  rr(c, w * .10, h * .925, 13, h * .045, 5); c.fill();
  rr(c, w * .80, h * .925, 13, h * .045, 5); c.fill();
  // backrest strip along the west side
  c.fillStyle = shade(color, 0.80); rr(c, w * .03, h * .045, w * .34, h * .91, 34); c.fill();
  c.fillStyle = grad(c, 0, 0, w, h, shade(color, 1.12), color);
  rr(c, w * .03, h * .035, w * .34, h * .91, 34); c.fill();
  for (let i = 0; i < 3; i++) {
    c.fillStyle = shade(color, 1.06 + (i % 2) * .05);
    rr(c, w * .09, h * (.075 + i * .305), w * .24, h * .27, 24); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.13)'; c.lineWidth = 3.5;
    rr(c, w * .09, h * (.075 + i * .305), w * .24, h * .27, 24); c.stroke();
  }
  // seat cushions east of the backrest
  for (let i = 0; i < 3; i++) {
    c.fillStyle = shade(color, 1.14);
    rr(c, w * .38, h * (.085 + i * .305), w * .50, h * .26, 22); c.fill();
    c.fillStyle = 'rgba(0,0,0,0.10)';
    rr(c, w * .80, h * (.085 + i * .305), w * .08, h * .26, 10); c.fill();
  }
  // arms at the north and south ends
  c.fillStyle = shade(color, 0.92);
  rr(c, w * .05, h * .005, w * .90, h * .075, 26); c.fill();
  rr(c, w * .05, h * .92, w * .90, h * .075, 26); c.fill();
  c.fillStyle = shade(color, 1.16);
  ell(c, w * .82, h * .042, w * .11, h * .030); c.fill();
  ell(c, w * .82, h * .958, w * .11, h * .030); c.fill();
  // two pillows against the backrest
  const pil = (y, col, rot) => {
    c.save(); c.translate(w * .44, y); c.rotate(rot);
    c.fillStyle = col; rr(c, -w * .13, -h * .055, w * .26, h * .11, 18); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 3.5;
    rr(c, -w * .10, -h * .042, w * .20, h * .084, 13); c.stroke(); c.restore();
  };
  pil(h * .22, pillow, -0.12); pil(h * .78, '#f4e3c2', 0.12);
}
function armchairBackSprite(c, w, h, color, pillow, leg) {
  c.fillStyle = leg || '#5a3d24';
  rr(c, w * .12, h * .88, 13, h * .11, 5); c.fill();
  rr(c, w * .88 - 13, h * .88, 13, h * .11, 5); c.fill();
  c.fillStyle = shade(color, 0.78); rr(c, w * .09, h * .11, w * .82, h * .70, 38); c.fill();
  c.fillStyle = grad(c, 0, h * .05, w, h * .78, shade(color, 1.10), shade(color, 0.92));
  rr(c, w * .09, h * .055, w * .82, h * .70, 38); c.fill();
  c.fillStyle = shade(color, 1.16); rr(c, w * .24, h * .01, w * .52, h * .13, 26); c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.13)'; c.lineWidth = 3.5;
  rr(c, w * .24, h * .01, w * .52, h * .13, 26); c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.30)'; c.lineWidth = 3.5; c.setLineDash([8, 7]);
  line(c, w * .20, h * .18, w * .20, h * .66);
  line(c, w * .80, h * .18, w * .80, h * .66);
  c.setLineDash([]);
  c.fillStyle = shade(color, 0.88);
  rr(c, w * .01, h * .32, w * .16, h * .56, 28); c.fill();
  rr(c, w * .83, h * .32, w * .16, h * .56, 28); c.fill();
  c.fillStyle = shade(color, 1.10);
  ell(c, w * .09, h * .34, w * .075, h * .055); c.fill();
  ell(c, w * .91, h * .34, w * .075, h * .055); c.fill();
  // throw over one corner of the back
  c.fillStyle = pillow || '#e07856';
  c.beginPath(); c.moveTo(w * .60, h * .07);
  c.quadraticCurveTo(w * .74, h * .01, w * .84, h * .10);
  c.lineTo(w * .825, h * .46); c.quadraticCurveTo(w * .72, h * .52, w * .615, h * .44);
  c.closePath(); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.55)'; c.lineWidth = 4;
  line(c, w * .615, h * .22, w * .832, h * .24);
  line(c, w * .615, h * .34, w * .828, h * .36);
  c.fillStyle = 'rgba(0,0,0,0.16)'; rr(c, w * .12, h * .76, w * .76, h * .09, 15); c.fill();
}
function armchairSideSprite(c, w, h, color, pillow, leg) {
  // profile facing east: backrest west, seat and arm toward viewer-east
  c.fillStyle = leg || '#5a3d24';
  rr(c, w * .14, h * .88, 13, h * .11, 5); c.fill();
  rr(c, w * .80, h * .88, 13, h * .11, 5); c.fill();
  // backrest
  c.fillStyle = shade(color, 0.80); rr(c, w * .06, h * .08, w * .34, h * .72, 34); c.fill();
  c.fillStyle = grad(c, 0, h * .04, w, h * .8, shade(color, 1.13), color);
  rr(c, w * .06, h * .04, w * .34, h * .72, 34); c.fill();
  c.fillStyle = shade(color, 1.06); rr(c, w * .13, h * .12, w * .22, h * .52, 26); c.fill();
  // seat cushion reaching east
  c.fillStyle = shade(color, 1.13); rr(c, w * .36, h * .56, w * .56, h * .24, 22); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.10)'; rr(c, w * .36, h * .74, w * .56, h * .06, 10); c.fill();
  // near arm in front of the seat
  c.fillStyle = shade(color, 0.94); rr(c, w * .30, h * .40, w * .62, h * .20, 30); c.fill();
  c.fillStyle = shade(color, 1.16); ell(c, w * .86, h * .44, w * .10, h * .06); c.fill();
  // base front
  c.fillStyle = shade(color, 0.86); rr(c, w * .10, h * .79, w * .82, h * .12, 18); c.fill();
  // pillow leaning on the backrest
  c.save(); c.translate(w * .42, h * .44); c.rotate(-0.18);
  c.fillStyle = pillow || '#e07856'; rr(c, -w * .10, -h * .13, w * .20, h * .26, 18); c.fill();
  c.strokeStyle = 'rgba(255,240,210,0.65)'; c.lineWidth = 3.5;
  rr(c, -w * .075, -h * .10, w * .15, h * .20, 13); c.stroke(); c.restore();
}
function benchBackSprite(c, w, h, variant) {
  const wood = variant ? '#a9713d' : '#b9834f', iron = '#3a4a4a';
  c.strokeStyle = iron; c.lineWidth = 12; c.lineCap = 'round';
  for (const sx of [.09, .91]) {
    line(c, w * sx, h * .30, w * sx, h * .96);
    c.beginPath(); c.arc(w * sx, h * .80, w * .035, 0, Math.PI * 2); c.stroke();
  }
  ell(c, w * .09, h * .97, w * .055, 8); c.fillStyle = iron; c.fill();
  ell(c, w * .91, h * .97, w * .055, 8); c.fill();
  // back slats fill the view; seat hidden behind them
  for (let i = 0; i < 4; i++) {
    const y = h * (.06 + i * .185);
    c.fillStyle = grad(c, 0, y, w, h * .14, shade(wood, 1.10), shade(wood, 0.94));
    rr(c, w * .05, y, w * .90, h * .14, 14); c.fill();
    c.strokeStyle = 'rgba(110,66,30,0.35)'; c.lineWidth = 3;
    line(c, w * .09, y + h * .07, w * .91, y + h * .07);
    c.fillStyle = '#5a3d24';
    circ(c, w * .09, y + h * .07, 5); c.fill(); circ(c, w * .91, y + h * .07, 5); c.fill();
  }
  // cushion top peeking over the top slat
  c.fillStyle = variant ? '#2f8f83' : '#e07856';
  rr(c, w * .16, h * .005, w * .28, h * .075, 16); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.14)'; rr(c, w * .05, h * .83, w * .90, h * .06, 10); c.fill();
}
function benchSideSprite(c, w, h, variant) {
  // vertical rect: slats run north-south, back on the west edge
  const wood = variant ? '#a9713d' : '#b9834f', iron = '#3a4a4a';
  c.strokeStyle = iron; c.lineWidth = 11; c.lineCap = 'round';
  for (const sy of [.07, .93]) {
    line(c, w * .16, h * sy, w * .16, h * (sy + (sy < .5 ? .05 : -.05)));
    line(c, w * .84, h * sy, w * .84, h * (sy + (sy < .5 ? .05 : -.05)));
    line(c, w * .16, h * sy, w * .84, h * sy);
  }
  // back slats along the west edge
  for (let i = 0; i < 3; i++) {
    const x = w * (.04 + i * .13);
    c.fillStyle = grad(c, x, 0, w * .11, h, shade(wood, 1.12), wood);
    rr(c, x, h * .04, w * .11, h * .92, 12); c.fill();
  }
  // seat slats east of the back
  for (let i = 0; i < 3; i++) {
    const x = w * (.46 + i * .17);
    c.fillStyle = grad(c, x, 0, w * .15, h, shade(wood, 1.16 - i * .05), shade(wood, 1.0 - i * .05));
    rr(c, x, h * .05, w * .15, h * .90, 12); c.fill();
  }
  c.fillStyle = variant ? '#2f8f83' : '#e07856';
  rr(c, w * .48, h * .14, w * .42, h * .26, 18); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.4)'; c.lineWidth = 3.5;
  rr(c, w * .52, h * .165, w * .34, h * .21, 14); c.stroke();
}
function chairSideSprite(c, w, h, color) {
  // profile facing east
  c.strokeStyle = '#3a3f4a'; c.lineWidth = 9; c.lineCap = 'round';
  for (let i = -2; i <= 2; i++) line(c, w * .46, h * .85, w * .46 + i * w * .15, h * .96 - Math.abs(i) * 4);
  c.fillStyle = '#2c3038';
  for (let i = -2; i <= 2; i++) { circ(c, w * .46 + i * w * .15, h * .965 - Math.abs(i) * 4, 9); c.fill(); }
  c.fillStyle = '#565d6a'; rr(c, w * .42, h * .68, 15, h * .18, 6); c.fill();
  // backrest on the west side, slightly reclined
  c.save(); c.translate(w * .24, h * .38); c.rotate(-0.07);
  c.fillStyle = shade(color, 0.78); rr(c, -w * .17, -h * .34, w * .34, h * .62, w * .16); c.fill();
  c.fillStyle = grad(c, 0, -h * .36, w, h * .66, shade(color, 1.13), color);
  rr(c, -w * .15, -h * .36, w * .32, h * .62, w * .15); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.28)'; c.lineWidth = 4;
  rr(c, -w * .08, -h * .28, w * .18, h * .44, w * .09); c.stroke();
  c.fillStyle = shade(color, 0.9); rr(c, -w * .13, -h * .40, w * .26, h * .075, 13); c.fill();
  c.restore();
  // seat reaching east + near armrest
  c.fillStyle = shade(color, 0.82); ell(c, w * .58, h * .70, w * .34, h * .085); c.fill();
  c.fillStyle = grad(c, 0, h * .52, w, h * .22, shade(color, 1.16), color);
  ell(c, w * .58, h * .665, w * .34, h * .09); c.fill();
  c.strokeStyle = '#3a3f4a'; c.lineWidth = 10;
  line(c, w * .78, h * .66, w * .78, h * .50);
  c.fillStyle = '#3a3f4a'; rr(c, w * .52, h * .465, w * .40, 15, 7); c.fill();
}
function deskBackSprite(c, w, h, variant) {
  // desk seen from behind: monitor back to the viewer, user sits north
  const topY = h * 0.34, topH = h * 0.40;
  c.fillStyle = '#6e4a2c';
  rr(c, w * .06, topY + topH - 6, 16, h - topY - topH + 2, 5); c.fill();
  rr(c, w * .94 - 16, topY + topH - 6, 16, h - topY - topH + 2, 5); c.fill();
  c.fillStyle = '#8a5f38'; rr(c, w * .06, topY + topH - 4, w * .18, h * .30, 8); c.fill();
  c.fillStyle = 'rgba(0,0,0,0.18)';
  rr(c, w * .085, topY + topH + h * .05, w * .13, 6, 3); c.fill();
  rr(c, w * .085, topY + topH + h * .17, w * .13, 6, 3); c.fill();
  c.fillStyle = '#7c522e'; rr(c, 4, topY + 14, w - 8, topH, 16); c.fill();
  c.fillStyle = grad(c, 0, topY, w, topH, '#e8b57e', '#d69c5c');
  rr(c, 4, topY, w - 8, topH, 16); c.fill();
  c.strokeStyle = 'rgba(140,90,45,0.35)'; c.lineWidth = 3;
  for (let i = 1; i < 4; i++) line(c, 14, topY + topH * i / 4, w - 14, topY + topH * i / 4);
  // monitor back panel + stand + cable
  const mx = w * (variant ? .34 : .44), mw = w * .40;
  c.fillStyle = '#3a3f4a'; rr(c, mx + mw * .42, mw * .60, mw * .16, mw * .20, 4); c.fill();
  ell(c, mx + mw / 2, mw * .84, mw * .26, mw * .055); c.fill();
  c.fillStyle = grad(c, mx, 0, mw, mw * .66, '#454c5a', '#2c3038');
  rr(c, mx, 0, mw, mw * .66, 10); c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.16)'; c.lineWidth = 3.5;
  rr(c, mx + 10, 10, mw - 20, mw * .66 - 20, 8); c.stroke();
  circ(c, mx + mw / 2, mw * .30, 15); c.fillStyle = variant ? '#e07856' : '#2f8f83'; c.fill();
  circ(c, mx + mw / 2 - 4, mw * .30 - 4, 5); c.fillStyle = 'rgba(255,255,255,0.85)'; c.fill();
  c.strokeStyle = '#22262f'; c.lineWidth = 6; c.lineCap = 'round';
  c.beginPath(); c.moveTo(mx + mw * .30, mw * .64);
  c.quadraticCurveTo(mx + mw * .18, topY + topH * .5, mx + mw * .34, topY + topH * .86); c.stroke();
  // sticky notes on the monitor back, keyboard edge, mug, plant
  for (let i = 0; i < 2; i++) {
    c.save(); c.translate(mx + 26 + i * 44, mw * .52); c.rotate(i ? 0.14 : -0.10);
    c.fillStyle = i ? '#ff9db0' : '#ffd166'; rr(c, -16, -16, 32, 32, 4); c.fill();
    c.fillStyle = 'rgba(90,70,40,0.55)';
    c.fillRect(-10, -7, 20, 4.5); c.fillRect(-10, 1, 14, 4.5);
    c.restore();
  }
  c.fillStyle = '#e9e4da'; rr(c, w * .34, topY + topH * .10, w * .32, topH * .20, 7); c.fill();
  c.fillStyle = variant ? '#2f8f83' : '#e07856';
  rr(c, w * .10, topY + topH * .42, 26, 30, 6); c.fill();
  ell(c, w * .10 + 13, topY + topH * .42 + 2, 13, 5); c.fillStyle = '#5a3a22'; c.fill();
  c.fillStyle = '#c96a45'; rr(c, w * .86, topY + topH * .30, 34, 28, 6); c.fill();
  c.fillStyle = '#3e9e6a';
  for (let i = -2; i <= 2; i++) { ell(c, w * .86 + 17 + i * 9, topY + topH * .30 - 10 - (2 - Math.abs(i)) * 6, 8, 16, i * .4); c.fill(); }
  c.save(); c.translate(w * .70, topY + topH * .62); c.rotate(0.14);
  c.fillStyle = '#fdfaf2'; rr(c, -w * .08, -topH * .18, w * .16, topH * .38, 4); c.fill();
  c.fillStyle = 'rgba(100,110,130,0.55)';
  for (let i = 0; i < 4; i++) c.fillRect(-w * .06, -topH * .10 + i * 11, w * .11, 5);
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
  add('painting', 272, 218, (g, w, h) => paintingSprite(g, w, h, 0));
  add('painting2', 256, 320, (g, w, h) => paintingSprite(g, w, h, 1));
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
