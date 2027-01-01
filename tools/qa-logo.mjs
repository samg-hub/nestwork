// QA PNG logo assets (imported from Amir's approved logo-3 picture by
// tools/make-logo-png.py) + live UI shots. Does NOT regenerate assets.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const load = (n) => { try { return require(n); } catch { return require(path.join(os.homedir(), 'workspace/tools/shot/node_modules', n)); } };
const puppeteer = load('puppeteer-core');
const CHROME = process.env.CHROME_PATH || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(ROOT, 'work/logo-png'); fs.mkdirSync(out, { recursive: true });
const assets = path.join(ROOT, 'web/assets');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = []; let fails = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? ' — ' + x : '')); if (!ok) fails++; };
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--force-device-scale-factor=1'] });

// 1) PNG assets exist, are PNG, no old SVG logo remains.
for (const n of ['logo.png','logo-mark.png','logo-lockup-dark.png','logo-lockup-light.png',
                 'logo-horizontal-dark.png','logo-horizontal-light.png','og-image.png',
                 'readme-banner.png','icon-16.png','icon-32.png','icon-48.png',
                 'icon-180.png','icon-192.png','icon-512.png']) {
  const p = path.join(assets, n);
  const magic = fs.existsSync(p) && fs.readFileSync(p).subarray(1, 4).toString() === 'PNG';
  check('png asset ' + n, magic, fs.existsSync(p) ? fs.statSync(p).size + 'B' : 'missing');
}
check('no old svg logo', !fs.readdirSync(assets).some((f) => f.endsWith('.svg')));

// 2) Preview sheet: mark/lockups on dark+light, tiny icon sizes.
{
  const p = await browser.newPage(); await p.setViewport({ width: 1100, height: 980 });
  const a = (n) => 'data:image/png;base64,' + fs.readFileSync(path.join(assets, n)).toString('base64');
  await p.setContent(`<body style="margin:0;font-family:system-ui,sans-serif;background:#888">
   <div style="display:flex"><div style="flex:1;background:#0d2b23;padding:24px;text-align:center"><img src="${a('logo.png')}" style="width:300px"></div>
   <div style="flex:1;background:#fff8ec;padding:24px;text-align:center"><img src="${a('logo-lockup-light.png')}" style="width:300px"></div></div>
   <div style="background:#0d2b23;padding:16px 30px"><img src="${a('logo-horizontal-dark.png')}" style="height:110px"></div>
   <div style="background:#fff8ec;padding:16px 30px"><img src="${a('logo-horizontal-light.png')}" style="height:110px"></div>
   <div style="background:#0d2b23;padding:20px 30px;display:flex;gap:26px;align-items:flex-end">
     ${[16,32,48,64,96].map(s => `<span style="color:#fff;text-align:center;font-size:12px"><img src="${a('icon-512.png')}" style="width:${s}px;height:${s}px;display:block;margin:auto">${s}px</span>`).join('')}
   </div></body>`);
  await sleep(400); await p.screenshot({ path: path.join(out, 'logo-sheet.png') }); await p.close();
  check('logo sheet rendered', fs.existsSync(path.join(out, 'logo-sheet.png')));
}

// 3) Live UI: loading + entry + top bar, mobile + desktop.
const port = 8827, base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, [path.join(ROOT, 'tools/local-server.mjs')],
  { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
for (let i = 0; i < 50; i++) { try { const r = await fetch(base + '/health'); if (r.ok) break; } catch (_) {} await sleep(200); }
for (const [tag, vp] of [['mobile', { width: 390, height: 844, isMobile: true, hasTouch: true }],
                         ['desktop', { width: 1440, height: 900 }]]) {
  const ctx = await browser.createBrowserContext(); const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errors.push(tag + ' ' + m.text()); });
  p.on('pageerror', (e) => errors.push(tag + ' ' + e.message));
  await p.setViewport(vp);
  await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__bootLoader, { timeout: 20000 });
  await sleep(1600);
  await p.evaluate(() => { window.__bootLoader.show('Arranging the furniture'); window.__bootLoader.set(62, 'Arranging the furniture'); });
  await sleep(700);
  await p.screenshot({ path: path.join(out, `loading-${tag}.png`) });
  const boot = await p.evaluate(() => ({ logo: !!document.querySelector('.boot-logo img, img.boot-logo'),
    src: document.querySelector('.boot-logo img, img.boot-logo')?.getAttribute('src') || '' }));
  check(tag + ' loading uses new logo', boot.logo && boot.src.endsWith('logo-mark.png'), JSON.stringify(boot));
  await p.evaluate(() => window.__bootLoader.done('Welcome in'));
  await sleep(1100);
  await p.screenshot({ path: path.join(out, `entry-${tag}.png`) });
  const entry = await p.evaluate(() => document.querySelector('#login img')?.getAttribute('src') || '');
  check(tag + ' entry uses new logo', entry.endsWith('logo-mark.png'), entry);
  // join office for top bar
  await p.type('#name-input', 'Logo QA');
  await p.click('#join-btn');
  await sleep(3500);
  await p.screenshot({ path: path.join(out, `office-${tag}.png`) });
  const top = await p.evaluate(() => document.querySelector('#topbar img')?.getAttribute('src') || '');
  check(tag + ' top bar uses new logo', top.endsWith('logo-mark.png'), top);
  await ctx.close();
}
check('zero console errors', errors.length === 0, errors.join(' | '));
await browser.close(); server.kill();
console.log(fails ? `FAILURES ${fails}` : 'ALL PASS');
process.exit(fails ? 1 : 0);
