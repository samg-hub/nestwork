#!/usr/bin/env node
// Regression QA for the editor-publish split-brain bug: moving
// components in /edit-map and publishing changed only the rendered
// layer, while Blood seats/collision/pathfinding stayed on the
// default map (office_set_objects was called without the slice
// length, so zero objects were applied).
//
// Local mode (default): spawns tools/local-server.mjs, edits the map
// in the real editor UI (move/resize/delete/add), publishes, then in
// the game asserts the authoritative core object list, the rendered
// object list, sitting on the moved seat, and absence of the old
// seat/sofa coordinates. Finally reverts and asserts the default.
//
// Live mode (BASE_URL=https://hamneshin-office.pages.dev): backs up
// the currently published map, publishes a one-seat move through the
// same endpoint, verifies the game core, then restores the backup
// exactly (or reverts if nothing was published).
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const load = (n) => { try { return require(n); } catch { return require(path.join(os.homedir(), 'workspace/tools/shot/node_modules', n)); } };
const puppeteer = load('puppeteer-core');
const CHROME = process.env.CHROME_PATH || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] || path.join(ROOT, 'work/publish-fix'));
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = []; let fails = 0;
const check = (name, ok, extra = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); if (!ok) fails++; };
const near = (a, b, e = 0.06) => Math.abs(a - b) <= e;
const has = (objs, type, x, y) => objs.some((o) => o.type === type && near(o.x, x) && near(o.y, y));

let server = null;
let base = (process.env.BASE_URL || '').replace(/\/+$/, '');
const live = !!base;
if (!base) {
  const port = 8813;
  base = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [path.join(ROOT, 'tools/local-server.mjs')],
    { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(base + '/api/map'); if (r.ok) break; } catch (_) {}
    await sleep(200);
  }
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
try {
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', async (d) => { await d.accept(); });
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(base + '/edit-map', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#pw');
  await page.type('#pw', 'admin12345');
  await page.click('#loginForm button');
  await page.waitForFunction(() => document.getElementById('status').textContent.includes('components'), { timeout: 30000 });

  let backup = null, seatOld = null, seatNew = null;
  if (live) {
    backup = await (await fetch(base + '/api/map')).json();
    fs.writeFileSync(path.join(out, 'live-backup-before-test.json'), JSON.stringify(backup));
    const objs = JSON.parse(JSON.stringify(backup.objects || []));
    check('live backup captured', Array.isArray(backup.objects), `${objs.length} objects`);
    // Move one single seat 1 tile east (restore afterwards, exactly).
    const idx = objs.findIndex((o) => o.type === 2 && o.x > 30 && o.x < 48 && o.y > 1 && o.y < 12);
    const seat = objs[idx >= 0 ? idx : objs.findIndex((o) => o.type === 2)];
    seatOld = { x: seat.x, y: seat.y };
    seat.x = Math.round((seat.x + 1) * 100) / 100;
    seatNew = { x: seat.x, y: seat.y };
    const pub = await page.evaluate(async (objects) => {
      const r = await fetch('/api/edit-map/publish', { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ objects }) });
      return r.status;
    }, objs);
    check('live test publish accepted', pub === 200, 'seat ' + JSON.stringify(seatOld) + ' -> ' + JSON.stringify(seatNew));
  } else {
    // Edit in the real editor: move+resize sofa, move armchair seat,
    // move desk + plant, delete a plant, add wall + beanbag, resize rug.
    const plan = await page.evaluate(() => {
      const objs = window.__editor.objects();
      const find = (type, x, y) => objs.findIndex((o) => o.type === type && Math.abs(o.x - x) < 0.1 && Math.abs(o.y - y) < 0.1);
      const sofa = find(4, 10.2, 34.9), chair = find(2, 52.75, 35.4);
      const arm = find(4, 9.4, 36.9);
      const desk = objs.findIndex((o) => o.type === 1);
      const plant = objs.findIndex((o) => o.type === 3);
      const plant2 = objs.findIndex((o, i) => o.type === 3 && i !== plant);
      const rug = find(9, 7.5, 34);
      const before = { count: objs.length, sofa: { ...objs[sofa] }, arm: { ...objs[arm] } };
      Object.assign(objs[sofa], { x: 10.2, y: 32.6, w: 3.0 });
      Object.assign(objs[arm], { x: 8.6, y: 36.9 });
      Object.assign(objs[desk], { x: 15.2, y: 36.9, w: 1.8, h: 0.9, solid: 1 });
      Object.assign(objs[plant], { x: 15.2, y: 39.5 });
      Object.assign(objs[rug], { w: 8.0, h: 6.0 });
      objs.splice(plant2, 1);
      objs.push({ type: 0, x: 18.5, y: 36.5, w: 0.4, h: 3, solid: 1, interact: 0 });
      objs.push({ type: 26, x: 8.6, y: 39.2, w: 1.1, h: 1.1, solid: 0, interact: 0 });
      window.__editor.select(objs.findIndex((o) => o.type === 4 && o.x === 10.2 && o.y === 32.6));
      window.__editor.setCam(12, 37, 42);
      return { before, after: objs.length };
    });
    check('editor edits applied in memory', plan.after === plan.before.count + 1,
      `${plan.before.count} -> ${plan.after}`);
    await sleep(400);
    await page.screenshot({ path: path.join(out, 'editor-moved.png') });
    await page.click('#publish');
    await page.waitForFunction(() => document.getElementById('status').textContent.includes('Published'), { timeout: 15000 });
    check('editor publish succeeds', true);
    seatOld = { x: 9.4, y: 36.9 }; seatNew = { x: 8.6, y: 36.9 };
  }

  // Game: authoritative core list == rendered list == published map.
  const game = await browser.newPage();
  game.on('pageerror', (e) => errors.push('game ' + e.message));
  game.on('console', (m) => { if (m.type() === 'error') errors.push('game ' + m.text()); });
  await game.setViewport({ width: 1280, height: 800 });
  await game.goto(base + '/?name=PublishQA&auto=1&notour=1&day=0', { waitUntil: 'domcontentloaded' });
  await game.waitForFunction(() => window.__office?.ready(), { timeout: 40000 });
  await sleep(900);
  const state = await game.evaluate(() => ({
    published: window.__office.publishedMap(),
    rendered: window.__office.objects(),
    core: window.__office.coreObjects(),
  }));
  check('game reports published map', state.published);
  check('core object count == rendered count', state.core.length === state.rendered.length,
    `${state.core.length} core / ${state.rendered.length} rendered`);
  const sameList = state.core.every((o, i) => { const r = state.rendered[i];
    return r && o.type === r.type && near(o.x, r.x) && near(o.y, r.y) && near(o.w, r.w) && near(o.h, r.h); });
  check('core positions == rendered positions (one map)', sameList);
  if (!live) {
    check('moved sofa at new coords in core', has(state.core, 4, 10.2, 32.6));
    check('old sofa coords gone from core (no ghost)', !has(state.core, 4, 10.2, 34.9));
    check('moved seat at new coords in core', has(state.core, 4, 8.6, 36.9));
    check('old seat coords gone from core', !has(state.core, 4, 9.4, 36.9));
    check('moved desk/plant/wall/beanbag in core',
      has(state.core, 1, 15.2, 36.9) && has(state.core, 3, 15.2, 39.5) &&
      has(state.core, 0, 18.5, 36.5) && has(state.core, 26, 8.6, 39.2));
    // Sit on the moved armchair: avatar must snap to its NEW centre.
    await game.evaluate(() => window.__office.teleport(9.17, 38.3));
    await sleep(350);
    await game.evaluate(() => window.__office.sit());
    await sleep(500);
    const me = await game.evaluate(() => window.__office.me());
    check('avatar sits on moved seat at new centre', me.sitting && near(me.x, 9.17, 0.2) && near(me.y, 37.47, 0.2),
      `sitting=${me.sitting} at ${me.x.toFixed(2)},${me.y.toFixed(2)}`);
    await game.screenshot({ path: path.join(out, 'game-sitting-moved-seat.png') });
    // Collision: click-to-move across the moved desk must not end inside it.
    await game.evaluate(() => { window.__office.teleport(14.4, 37.35); window.__office.goTo(17.6, 37.35); });
    await sleep(3500);
    const me2 = await game.evaluate(() => window.__office.me());
    const insideDesk = me2.x > 15.2 && me2.x < 17.0 && me2.y > 36.9 && me2.y < 37.8;
    check('pathfinding respects moved desk (never inside it)', !insideDesk,
      `ended ${me2.x.toFixed(2)},${me2.y.toFixed(2)}`);
    // Revert -> default map everywhere.
    await page.evaluate(async () => { await fetch('/api/edit-map/revert', { method: 'POST' }); });
    const after = await (await fetch(base + '/api/map')).json();
    check('revert clears published map', after.objects === null);
    await game.reload({ waitUntil: 'domcontentloaded' });
    await game.waitForFunction(() => window.__office?.ready(), { timeout: 40000 });
    await sleep(700);
    const def = await game.evaluate(() => ({ published: window.__office.publishedMap(),
      core: window.__office.coreObjects(), rendered: window.__office.objects() }));
    check('after revert: default map in core and renderer',
      !def.published && def.core.length === def.rendered.length && has(def.core, 4, 10.2, 34.9),
      `${def.core.length} objects`);
  } else {
    check('moved seat at new coords in live core',
      state.core.some((o) => o.type === 2 && near(o.x, seatNew.x) && near(o.y, seatNew.y)));
    await game.evaluate((s) => window.__office.teleport(s.x + 0.35, s.y + 1.3), seatNew);
    await sleep(350);
    await game.evaluate(() => window.__office.sit());
    await sleep(500);
    const me = await game.evaluate(() => window.__office.me());
    check('avatar sits on moved seat on live', me.sitting && near(me.x, seatNew.x + 0.35, 0.25) && near(me.y, seatNew.y + 0.35, 0.25),
      `sitting=${me.sitting} at ${me.x.toFixed(2)},${me.y.toFixed(2)}`);
    await game.screenshot({ path: path.join(out, 'live-game-sitting-moved-seat.png') });
    // Restore Amir's published map exactly.
    if (backup.objects) {
      const st = await page.evaluate(async (objects) => {
        const r = await fetch('/api/edit-map/publish', { method: 'POST',
          headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ objects }) });
        return r.status;
      }, backup.objects);
      check('live backup re-published', st === 200);
    } else {
      await page.evaluate(async () => { await fetch('/api/edit-map/revert', { method: 'POST' }); });
    }
    const restored = await (await fetch(base + '/api/map')).json();
    check('live published map restored exactly',
      JSON.stringify(restored.objects) === JSON.stringify(backup.objects),
      `${restored.objects?.length} objects`);
  }
} finally {
  await browser.close();
  if (server) server.kill();
}
console.log('console errors:', errors.length, errors.slice(0, 3).join(' | '));
process.exit(fails || errors.length ? 1 : 0);
