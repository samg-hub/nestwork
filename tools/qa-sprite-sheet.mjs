#!/usr/bin/env node
// Nestwork sprite QA: render EVERY atlas region individually (neutral bg,
// label, consistent scale) + grouped contact sheets. Used for before/after
// art waves. Usage: node tools/qa-sprite-sheet.mjs <outdir> [srcdir=web]
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import http from 'node:http';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const load = (n) => { try { return require(n); } catch { return require(path.join(os.homedir(), 'workspace/tools/shot/node_modules', n)); } };
const puppeteer = load('puppeteer-core');
const CHROME = process.env.CHROME_PATH || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const out = path.resolve(process.argv[2] || 'work/art-wave/before');
const src = path.resolve(process.argv[3] || path.join(ROOT, 'web'));
fs.mkdirSync(path.join(out, 'sprites'), { recursive: true });

const GROUPS = {
  'floors-rugs-walls': /^(floor_|rug|door_mat|wall_front|wall_top|path_stone)/,
  'seating-tables': /^(sofa|armchair|bench|chair|stool|beanbag|meeting_table|round_table|desk|counter)/,
  'workspace-boards': /^(whiteboard|notice|coffee|bookshelf|lamp|partition|taskboard|calendar|wall_clock|window)/,
  'nature-pond': /^(plant|tree|pond|flowerbed|umbrella|fountain|koi)/,
  'games-special': /^(arcade|game_table|piano|fireplace|pingpong|grandma|broom|duster|avatar|painting|white|disc|ring|dot|rounded|vignette)/,
};
const groupOf = (n) => Object.keys(GROUPS).find((g) => GROUPS[g].test(n)) || 'games-special';

const server = http.createServer((req, res) => {
  const p = path.join(src, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(src) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': p.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--mute-audio'] });
const page = await browser.newPage();
page.on('pageerror', (e) => console.error('pageerror', e.message));
await page.goto(`http://127.0.0.1:${port}/gl/atlas.js`, { waitUntil: 'domcontentloaded' });
const data = await page.evaluate(async (port) => {
  const { buildAtlas } = await import(`http://127.0.0.1:${port}/gl/atlas.js`);
  const t0 = performance.now();
  const atlas = buildAtlas();
  const buildMs = performance.now() - t0;
  const names = Object.keys(atlas.regions).sort();
  let used = 0;
  const sprites = {};
  for (const name of names) {
    const r = atlas.regions[name];
    used += r.w * r.h;
    const sx = r.u0 * atlas.size, sy = r.v0 * atlas.size;
    const sw = (r.u1 - r.u0) * atlas.size, sh = (r.v1 - r.v0) * atlas.size;
    // individual card: sprite scaled to fit 360x300 box on warm neutral bg + label
    const cv = document.createElement('canvas'); cv.width = 380; cv.height = 340;
    const c = cv.getContext('2d');
    c.fillStyle = '#e9e2d2'; c.fillRect(0, 0, 380, 340);
    c.fillStyle = '#ddd2ba'; for (let i = 0; i < 10; i++) for (let j = 0; j < 9; j++) if ((i + j) % 2) c.fillRect(i * 38, j * 38, 38, 38);
    const s = Math.min(340 / sw, 270 / sh);
    c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
    c.drawImage(atlas.canvas, sx, sy, sw, sh, (380 - sw * s) / 2, 10 + (270 - sh * s) / 2, sw * s, sh * s);
    c.fillStyle = '#22332c'; c.font = '600 19px system-ui'; c.textAlign = 'center';
    c.fillText(name, 190, 312);
    c.font = '14px system-ui'; c.fillStyle = '#5a6a60';
    c.fillText(`${Math.round(sw)}x${Math.round(sh)} atlas px`, 190, 332);
    sprites[name] = cv.toDataURL('image/png');
  }
  return { buildMs, names, sprites, occupancy: used / (atlas.size * atlas.size), size: atlas.size };
}, port);

for (const [name, url] of Object.entries(data.sprites))
  fs.writeFileSync(path.join(out, 'sprites', name + '.png'), Buffer.from(url.split(',')[1], 'base64'));

// grouped contact sheets: HTML grid of the individual cards, screenshotted
for (const g of Object.keys(GROUPS)) {
  const names = data.names.filter((n) => groupOf(n) === g);
  if (!names.length) continue;
  const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#17352c;font-family:system-ui}h1{color:#f4efe4;font-size:30px;margin:14px 18px}.grid{display:grid;grid-template-columns:repeat(5,380px)}</style><h1>${g} (${names.length} sprites)</h1><div class="grid">` +
    names.map((n) => `<img src="sprites/${n}.png" width="380" height="340">`).join('') + '</div>';
  fs.writeFileSync(path.join(out, `sheet-${g}.html`), html);
  const rows = Math.ceil(names.length / 5);
  await page.setViewport({ width: 1900, height: 76 + rows * 340, deviceScaleFactor: 1 });
  await page.goto('file://' + path.join(out, `sheet-${g}.html`), { waitUntil: 'load' });
  await new Promise((r) => setTimeout(r, 300));
  await page.screenshot({ path: path.join(out, `sheet-${g}.png`) });
  console.log(g, names.length, names.join(','));
}
fs.writeFileSync(path.join(out, 'atlas-stats.json'), JSON.stringify({
  buildMs: Math.round(data.buildMs * 10) / 10, regions: data.names.length,
  occupancy: Math.round(data.occupancy * 1000) / 10 + '%', size: data.size, names: data.names,
}, null, 2));
console.log(`atlas ${data.size}px regions=${data.names.length} buildMs=${data.buildMs.toFixed(1)} occupancy=${(data.occupancy * 100).toFixed(1)}% -> ${out}`);
await browser.close(); server.close();
