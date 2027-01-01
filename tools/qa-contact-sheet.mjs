#!/usr/bin/env node
// Nestwork QA: build an HTML contact sheet from a screenshot directory so
// before/after sets can be eyeballed side by side in one page.
// Usage: node tools/qa-contact-sheet.mjs [dir=work/night300/qa/before] [title]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dir = path.resolve(process.argv[2] || path.join(ROOT, 'work/night300/qa/before'));
const title = process.argv[3] || path.basename(dir);
const pngs = fs.readdirSync(dir).filter((f) => f.endsWith('.png')).sort();
if (!pngs.length) { console.error('no PNGs in ' + dir); process.exit(1); }
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cards = pngs.map((f) => {
  const kb = Math.round(fs.statSync(path.join(dir, f)).size / 1024);
  return `<figure><a href="${esc(f)}"><img loading="lazy" src="${esc(f)}" alt="${esc(f)}"></a><figcaption>${esc(f)} (${kb}KB)</figcaption></figure>`;
}).join('\n');
const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Nestwork QA contact sheet - ${esc(title)}</title>
<style>body{font-family:system-ui,sans-serif;background:#12312b;color:#f4efe4;margin:16px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:14px}
figure{margin:0;background:#1b4238;border-radius:10px;padding:8px}img{width:100%;border-radius:6px;display:block}
figcaption{font-size:12px;padding-top:6px;word-break:break-all}</style></head>
<body><h1>Nestwork QA contact sheet - ${esc(title)} (${pngs.length} shots)</h1>
<div class="grid">${cards}</div></body></html>
`;
const out = path.join(dir, 'index.html');
fs.writeFileSync(out, html);
console.log(`contact sheet: ${pngs.length} shots -> ${path.relative(ROOT, out)}`);
