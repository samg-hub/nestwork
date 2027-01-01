#!/usr/bin/env node
// Nestwork before/after pairs: for every sprite, side-by-side card
// (before | after) + grouped pair contact sheets.
// Usage: node tools/qa-before-after.mjs [beforeDir] [afterDir] [outDir]
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const load = (n) => { try { return require(n); } catch { return require(path.join(os.homedir(), 'workspace/tools/shot/node_modules', n)); } };
const puppeteer = load('puppeteer-core');
const CHROME = process.env.CHROME_PATH || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const before = path.resolve(process.argv[2] || path.join(ROOT, 'work/art-wave/before'));
const after = path.resolve(process.argv[3] || path.join(ROOT, 'work/art-wave/after'));
const out = path.resolve(process.argv[4] || path.join(ROOT, 'work/art-wave/pairs'));
fs.mkdirSync(path.join(out, 'sprites'), { recursive: true });
const names = fs.readdirSync(path.join(before, 'sprites')).filter((f) => f.endsWith('.png')).map((f) => f.slice(0, -4)).filter((n) => fs.existsSync(path.join(after, 'sprites', n + '.png'))).sort();
const GROUPS = {
  'floors-rugs-walls': /^(floor_|rug|door_mat|wall_front|wall_top|path_stone)/,
  'seating-tables': /^(sofa|armchair|bench|chair|stool|beanbag|meeting_table|round_table|desk|counter)/,
  'workspace-boards': /^(whiteboard|notice|coffee|bookshelf|lamp|partition|taskboard|calendar|wall_clock|window)/,
  'nature-pond': /^(plant|tree|pond|flowerbed|umbrella|fountain|koi)/,
  'games-special': /./,
};
const groupOf = (n) => Object.keys(GROUPS).find((g) => GROUPS[g].test(n));
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
// individual pair cards
for (const n of names) {
  const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#17352c;font-family:system-ui}.row{display:flex}figure{margin:0;text-align:center}figcaption{color:#f4efe4;font-weight:700;font-size:22px;padding:6px}img{display:block}</style>` +
    `<div class="row"><figure><figcaption>BEFORE</figcaption><img src="file://${before}/sprites/${n}.png" width="380" height="340"></figure>` +
    `<figure><figcaption>AFTER</figcaption><img src="file://${after}/sprites/${n}.png" width="380" height="340"></figure></div>`;
  const f = path.join(out, 'sprites', n + '.html');
  fs.writeFileSync(f, html);
  await page.setViewport({ width: 760, height: 382 });
  await page.goto('file://' + f, { waitUntil: 'load' });
  await page.screenshot({ path: path.join(out, 'sprites', n + '.png') });
  fs.rmSync(f);
}
// grouped pair sheets (3 pairs per row)
for (const g of Object.keys(GROUPS)) {
  const ns = names.filter((n) => groupOf(n) === g);
  if (!ns.length) continue;
  const html = `<!doctype html><meta charset="utf-8"><style>body{margin:0;background:#17352c;font-family:system-ui}h1{color:#f4efe4;font-size:30px;margin:14px 18px}.grid{display:grid;grid-template-columns:repeat(3,760px)}img{display:block}</style><h1>${g} before/after (${ns.length})</h1><div class="grid">` +
    ns.map((n) => `<img src="sprites/${n}.png" width="760" height="382">`).join('') + '</div>';
  const f = path.join(out, `pairs-${g}.html`);
  fs.writeFileSync(f, html);
  await page.setViewport({ width: 2280, height: 76 + Math.ceil(ns.length / 3) * 382 });
  await page.goto('file://' + f, { waitUntil: 'load' });
  await new Promise((r) => setTimeout(r, 300));
  await page.screenshot({ path: path.join(out, `pairs-${g}.png`) });
  console.log(g, ns.length);
}
await browser.close();
console.log(`pairs: ${names.length} sprites -> ${out}`);
