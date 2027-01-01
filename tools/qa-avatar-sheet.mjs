// Nestwork avatar QA sheet: renders buildAvatarCanvas (web/gl/avatar.js)
// in headless Chrome over a static server for web/, as a labelled grid:
// looks x 4 dirs, walk frames, sitting/typing, wave/dance emotes,
// accessories/extras, hair styles, outfits, expressions, face options.
// Usage: node tools/qa-avatar-sheet.mjs [before|after]
//   -> work/art-wave/avatar-<tag>.png + work/art-wave/avatar-<tag>/*.png cards
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');           // gather-blood/
const webRoot = path.join(root, 'web');
const tag = (process.argv[2] || 'before').replace(/[^a-z0-9-]/gi, '');
const outSheet = path.join(root, 'work/art-wave', `avatar-${tag}.png`);
const outCards = path.join(root, 'work/art-wave', `avatar-${tag}`);
fs.mkdirSync(outCards, { recursive: true });

// puppeteer-core + chrome-headless-shell live in ~/workspace/tools/shot
const shotDir = path.resolve(root, '../../tools/shot');
const puppeteer = (await import(pathToFileURL(
  path.join(shotDir, 'node_modules/puppeteer-core/lib/puppeteer/puppeteer-core.js')))).default;
const exeDir = fs.readdirSync(path.join(shotDir, 'chrome-headless-shell'))
  .find((d) => d.startsWith('linux-'));
const exePath = path.join(shotDir, 'chrome-headless-shell', exeDir,
  'chrome-headless-shell-linux64/chrome-headless-shell');

const PAGE = `<!doctype html><meta charset=utf-8><title>Avatar QA</title>
<style>body{margin:0;background:#dfe8e2;font-family:system-ui,sans-serif;color:#223}
h1{font-size:26px;margin:14px 18px 2px}h2{font-size:18px;margin:16px 18px 6px}
.grid{display:flex;flex-wrap:wrap;gap:8px;padding:0 14px}
canvas.card{width:216px;height:292px;background:#fff;border-radius:10px}</style>
<h1>Nestwork avatar sheet — ${tag}</h1><div id=app></div>
<script type=module>
import { buildAvatarCanvas, DEFAULT_LOOK } from '/gl/avatar.js';
const L = (o) => ({ ...DEFAULT_LOOK, ...o });
const looks = [
  ['default', L({})],
  ['long-pink-dress', L({skin:0,hairStyle:1,hairColor:7,body:10,accessory:7,expression:1,blush:1,eyeColor:3})],
  ['beard-suit', L({skin:3,hairStyle:0,hairColor:0,body:2,facialHair:2,expression:2,blush:2,accessory:1})],
  ['hijab-teal', L({skin:2,hairStyle:4,hairColor:6,body:0,expression:0,extra:6})],
  ['curly-deep-varsity', L({skin:7,hairStyle:2,hairColor:0,body:15,expression:5,blush:4,accessory:3})],
  ['twinbuns-lav', L({skin:6,hairStyle:10,hairColor:12,body:8,expression:7,blush:3,accessory:9,eyeColor:4})],
];
const sections = [];
const dirs = ['front','back','left','right'];
sections.push(['Looks x 4 directions', looks.flatMap(([n,look]) =>
  dirs.map((dn,d)=>({label:n+' '+dn, look, dir:d})) )]);
const walkLook = looks[0][1], walkLook2 = looks[1][1];
sections.push(['Walk frames (front + right, 2 looks)',
  [0,1,2,3].map(f=>({label:'walk front f'+f, look:walkLook, dir:0, frame:f}))
  .concat([0,1,2,3].map(f=>({label:'walk right f'+f, look:walkLook, dir:3, frame:f})))
  .concat([0.5,1.5,2.5,3.5].map(f=>({label:'walk right f'+f, look:walkLook2, dir:3, frame:f})) )]);
sections.push(['Sitting + typing',
  dirs.map((dn,d)=>({label:'sit '+dn, look:walkLook, dir:d, sitting:true}))
  .concat(dirs.map((dn,d)=>({label:'sit dress '+dn, look:walkLook2, dir:d, sitting:true})))
  .concat([0,1,2,3].map(d=>({label:'typing '+dirs[d], look:walkLook, dir:d, sitting:true, emote:4, opts:{time:1.3,typing:true}})))
  .concat([{label:'speaking', look:walkLook, dir:0, opts:{time:0.42,speaking:true}},
           {label:'blink', look:walkLook, dir:0, opts:{time:3.62}},
           {label:'idle gaze', look:walkLook, dir:0, opts:{time:0.87}}]) ]);
sections.push(['Emotes: wave + dance',
  [0,1,2,3].map(f=>({label:'wave f'+f, look:walkLook, dir:0, frame:f, emote:2}))
  .concat([0,1,2,3].map(f=>({label:'dance f'+f, look:looks[4][1], dir:0, frame:f, emote:1})))
  .concat([{label:'wave right', look:walkLook, dir:3, frame:1, emote:2},
           {label:'dance right', look:looks[4][1], dir:3, frame:1, emote:1},
           {label:'wave back', look:walkLook, dir:1, frame:1, emote:2},
           {label:'dance back', look:looks[4][1], dir:1, frame:1, emote:1}]) ]);
const accNames=['none','glasses','cap','headphones','bowtie','scarf','beanie','flower','earrings','catears','crown'];
sections.push(['Accessories (front + right for hats)',
  accNames.map((n,i)=>({label:'acc '+n, look:L({accessory:i}), dir:0}))
  .concat([2,3,6,9,10].map(i=>({label:'acc '+accNames[i]+' right', look:L({accessory:i}), dir:3})))
  .concat(['none','sunglasses','starpin','scarf','earrings','flower','necklace']
    .map((n,i)=>({label:'extra '+n, look:L({extra:i}), dir:0}))) ]);
const hairNames=['short','long','curly','bun','hijab','mohawk','bob','ponytail','spiky','bald','twinbuns','braid','buzz'];
sections.push(['Hair styles (front + back + right)',
  hairNames.map((n,i)=>({label:'hair '+n, look:L({hairStyle:i,hairColor:2}), dir:0}))
  .concat(hairNames.map((n,i)=>({label:'hair '+n+' back', look:L({hairStyle:i,hairColor:2}), dir:1})))
  .concat(hairNames.map((n,i)=>({label:'hair '+n+' right', look:L({hairStyle:i,hairColor:2}), dir:3}))) ]);
sections.push(['Outfits 0-16 + outfit colors',
  Array.from({length:17},(_,i)=>({label:'outfit '+i, look:L({body:i}), dir:0}))
  .concat(Array.from({length:17},(_,i)=>({label:'outfit '+i+' back', look:L({body:i}), dir:1})))
  .concat([1,3,5,7,9].map(i=>({label:'outfitColor '+i, look:L({body:0,outfitColor:i}), dir:0}))) ]);
sections.push(['Expressions / facial hair / blush / skin / eyes',
  ['smile','grin','calm','wink','wow','laugh','sleepy','hearts'].map((n,i)=>({label:'expr '+n, look:L({expression:i}), dir:0}))
  .concat(['none','mustache','beard','goatee','stubble'].map((n,i)=>({label:'facial '+n, look:L({facialHair:i,hairColor:0}), dir:0})))
  .concat(['soft','bright','none','freckles','sparkle','mark'].map((n,i)=>({label:'blush '+n, look:L({blush:i}), dir:0})))
  .concat([6,0,1,2,3,4,5,7].map(i=>({label:'skin '+i, look:L({skin:i}), dir:0})))
  .concat([0,1,2,3,4,5].map(i=>({label:'eyeColor '+i, look:L({eyeColor:i}), dir:0}))) ]);

const app = document.getElementById('app');
window.__cards = [];
for (const [title, cells] of sections) {
  const h = document.createElement('h2'); h.textContent = title; app.appendChild(h);
  const grid = document.createElement('div'); grid.className = 'grid'; app.appendChild(grid);
  for (const cell of cells) {
    const card = document.createElement('canvas');
    card.width = 432; card.height = 584; card.className = 'card';
    const g = card.getContext('2d'); g.scale(2,2);
    const grad = g.createLinearGradient(0,0,0,292);
    grad.addColorStop(0,'#f4f8f5'); grad.addColorStop(1,'#dde9e0');
    g.fillStyle = grad; g.fillRect(0,0,216,292);
    g.fillStyle = 'rgba(60,90,70,0.18)';
    g.beginPath(); g.ellipse(108,258,52,10,0,0,Math.PI*2); g.fill();
    g.strokeStyle = 'rgba(60,90,70,0.25)'; g.setLineDash([4,4]);
    g.beginPath(); g.moveTo(8,258); g.lineTo(208,258); g.stroke(); g.setLineDash([]);
    const av = buildAvatarCanvas(cell.look, cell.dir||0, cell.frame||0,
      !!cell.sitting, cell.emote||0, cell.opts||null);
    g.drawImage(av, 18, 8, 180, 240);
    g.fillStyle = '#223'; g.font = '600 13px system-ui,sans-serif';
    g.textAlign = 'center'; g.fillText(cell.label, 108, 280);
    grid.appendChild(card);
    window.__cards.push({ name: cell.label.replace(/[^a-z0-9]+/gi,'-').toLowerCase(),
      url: card.toDataURL('image/png') });
  }
}
window.__done = window.__cards.length;
</script>`;

const MIME = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/' || url === '/sheet.html') {
    res.writeHead(200, { 'content-type': 'text/html' }); return res.end(PAGE);
  }
  const file = path.join(webRoot, url);
  if (!file.startsWith(webRoot) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); return res.end('not found');
  }
  res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const browser = await puppeteer.launch({ executablePath: exePath, args: ['--no-sandbox'] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1600, height: 1100, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => console.log('PAGEERROR', e.message));
  page.on('console', (m) => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
  await page.goto(`http://127.0.0.1:${port}/sheet.html`, { waitUntil: 'networkidle0', timeout: 60000 });
  await page.waitForFunction(() => window.__done > 0, { timeout: 30000 });
  const cards = await page.evaluate(() => window.__cards);
  for (const card of cards) {
    fs.writeFileSync(path.join(outCards, card.name + '.png'),
      Buffer.from(card.url.split(',')[1], 'base64'));
  }
  await page.screenshot({ path: outSheet, fullPage: true });
  console.log(`avatar sheet (${tag}): ${cards.length} cards -> ${outSheet} + ${outCards}/`);
} finally {
  await browser.close();
  server.close();
}
