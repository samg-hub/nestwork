#!/usr/bin/env node
// Nestwork path audit.
//
// Reads the real map source (main.blood by default): it interprets the
// objects() function (loops, arithmetic and helper calls included), the
// zone table from office_zones(), zone precedence from zone_at(), the
// spawn from the Office struct, the player radius from collide_axis()
// and the click-to-move expansion from blocked_grid(). Nothing about the
// layout is hard-coded, so re-running after a map edit audits the new map.
//
// Two movement models are audited separately, because they disagree:
//   manual  - continuous circle (r = player radius) vs solid rects,
//             sampled on a fine grid (default 0.05 tiles). This is what
//             joystick / keyboard walking can actually do.
//   click   - the game's own BFS tile grid: a tile is blocked when its
//             centre lies inside a solid rect expanded by the
//             blocked_grid() margin. This is what tap-to-move can do.
//
// Findings: zone and doorway reachability under both models, free-space
// islands, visually open but unreachable / invisible-wall cells, every
// gap between two solids that is narrower than the player diameter
// (a visible passage nobody can walk through), tight gaps that pass
// manually but not on the click grid, and a library-focused section.
//
// Usage:
//   node tools/path-audit.mjs [--source main.blood]
//                             [--out work/mobile-fix/path-audit]
//                             [--step 0.05] [--no-fail] [--quiet]
// Exit code is 1 when FAIL findings exist (unreachable zone/doorway on
// either model, a standable island, or a through-gap narrower than the
// player), 0 when clean; --no-fail forces 0. Outputs in --out:
//   audit.txt    full human-readable report with ASCII maps
//   audit.json   the same findings as structured data
//   map.svg      top-down map: solids, reachable area, problem gaps
//   library.svg  library zoom of the same

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = { source: join(ROOT, 'main.blood'), out: join(ROOT, 'work/mobile-fix/path-audit'), step: 0.05, fail: true, quiet: false };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--source') opt.source = resolve(args[++i]);
  else if (a === '--out') opt.out = resolve(args[++i]);
  else if (a === '--step') opt.step = Number(args[++i]);
  else if (a === '--no-fail') opt.fail = false;
  else if (a === '--quiet') opt.quiet = true;
  else if (a === '--help' || a === '-h') { console.log('node tools/path-audit.mjs [--source main.blood] [--out DIR] [--step 0.05] [--no-fail] [--quiet]'); process.exit(0); }
  else { console.error('unknown argument: ' + a); process.exit(2); }
}
if (!(opt.step > 0.005 && opt.step <= 0.25)) { console.error('--step must be in (0.005, 0.25]'); process.exit(2); }

const TYPE_NAMES = ['wall', 'desk', 'chair', 'plant', 'sofa', 'meeting_table', 'whiteboard', 'notice', 'coffee', 'rug', 'bookshelf', 'lamp', 'counter', 'tv', 'stool', 'partition', 'door_mat', 'tree', 'pond', 'bench', 'arcade', 'game_table', 'piano', 'fountain', 'window', 'fireplace', 'beanbag', 'pingpong', 'umbrella', 'flowerbed', 'taskboard', 'calendar', 'plant_large', 'rug_round', 'path_stone'];
const ZONE_NAMES = { 0: 'lobby', 1: 'meeting', 2: 'cafe', 3: 'focus A', 4: 'focus B', 5: 'open work', 6: 'cafe corner', 7: 'corridor', 8: 'library', 9: 'game room', 10: 'terrace', 11: 'studio', 12: 'focus C', 13: 'lounge' };
const typeName = (t) => TYPE_NAMES[t] || ('type' + t);
const zoneName = (z) => ZONE_NAMES[z] || ('zone ' + z);
const f2 = (n) => (Math.round(n * 100) / 100).toFixed(2);
const rectStr = (o) => {
  const r = o.rect || [o.x, o.y, o.w, o.h];
  return `${o.name || typeName(o.t)}(${f2(r[0])},${f2(r[1])},${f2(r[2])}x${f2(r[3])}${o.line ? ' L' + o.line : ''})`;
};

// ------------------------------------------------------------------ source
const src = readFileSync(opt.source, 'utf8');
const srcHash = createHash('sha256').update(src).digest('hex').slice(0, 16);
const lineAt = (idx) => src.slice(0, idx).split('\n').length;

// Extract every fn body with its parameter names (brace-matched, string
// and comment aware).
function extractFunctions(source) {
  const fns = new Map();
  const re = /(?:^|\n)\s*(?:pub\s+|priv\s+)?fn\s+(\w+)\s*\(([^)]*)\)[^{]*\{/g;
  let m;
  while ((m = re.exec(source))) {
    const name = m[1];
    const params = m[2].trim() === '' ? [] : m[2].split(',').map((p) => {
      const before = p.split(':')[0].trim().split(/\s+/);
      return before[before.length - 1];
    });
    let i = re.lastIndex, depth = 1;
    while (i < source.length && depth > 0) {
      const c = source[i], n = source[i + 1];
      if (c === '/' && n === '/') { while (i < source.length && source[i] !== '\n') i++; continue; }
      if (c === '"') { i++; while (i < source.length && source[i] !== '"') { if (source[i] === '\\') i++; i++; } i++; continue; }
      if (c === '{') depth++;
      else if (c === '}') depth--;
      i++;
    }
    fns.set(name, { params, body: source.slice(re.lastIndex, i - 1), bodyLine: lineAt(re.lastIndex) });
    re.lastIndex = i;
  }
  return fns;
}
const FUNCTIONS = extractFunctions(src);
if (!FUNCTIONS.has('objects')) { console.error('objects() not found in ' + opt.source); process.exit(2); }

// ------------------------------------------------- tiny Blood interpreter
// Covers the subset objects() and its helpers use: let / assignment,
// while, if/else, arithmetic, comparisons, boolean ops, .to_f64() style
// conversions, Vec.new / Vec.filled, array literals and indexing,
// struct literals, .push(), and calls to other functions in the file.
function tokenize(body, startLine) {
  const toks = [];
  let i = 0, line = startLine;
  while (i < body.length) {
    const c = body[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === ' ' || c === '\t' || c === '\r') { i++; continue; }
    if (c === '/' && body[i + 1] === '/') { while (i < body.length && body[i] !== '\n') i++; continue; }
    if (/[0-9]/.test(c)) {
      let j = i;
      while (j < body.length && /[0-9.]/.test(body[j])) j++;
      const num = body.slice(i, j);
      while (j < body.length && /[a-z0-9]/.test(body[j])) j++; // type suffix
      toks.push({ k: 'num', v: Number(num), line }); i = j; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      let j = i;
      while (j < body.length && /[A-Za-z0-9_]/.test(body[j])) j++;
      toks.push({ k: 'id', v: body.slice(i, j), line }); i = j; continue;
    }
    if (c === '"') {
      let j = i + 1, s = '';
      while (j < body.length && body[j] !== '"') { if (body[j] === '\\') j++; s += body[j]; j++; }
      toks.push({ k: 'str', v: s, line }); i = j + 1; continue;
    }
    const two = body.slice(i, i + 2);
    if (['==', '!=', '<=', '>=', '&&', '||', '<<', '>>'].includes(two)) { toks.push({ k: 'sym', v: two, line }); i += 2; continue; }
    toks.push({ k: 'sym', v: c, line }); i++;
  }
  toks.push({ k: 'eof', v: '', line });
  return toks;
}

class ReturnSignal { constructor(v) { this.v = v; } }
const OBJECTS = [];

class Parser {
  constructor(toks, env) { this.toks = toks; this.pos = 0; this.env = env; }
  peek(k = 0) { return this.toks[Math.min(this.pos + k, this.toks.length - 1)]; }
  next() { const t = this.peek(); if (this.pos < this.toks.length - 1) this.pos++; return t; }
  // Skip a <Type, ...> generic argument list only when it really is one
  // (ident < Type > followed by '('), never a '<' comparison.
  trySkipGeneric() {
    if (!this.at('<')) return false;
    let i = this.pos + 1, depth = 1;
    while (i < this.toks.length && depth > 0) {
      const v = this.toks[i].v;
      if (v === '<') depth++;
      else if (v === '>') depth--;
      else if (!/^[A-Za-z0-9_,\[\]]+$/.test(v)) return false;
      i++;
    }
    if (depth !== 0 || this.toks[i].v !== '(') return false;
    this.pos = i;
    return true;
  }
  at(v) { const t = this.peek(); return (t.k === 'sym' || t.k === 'id') && t.v === v; }
  eat(v) { if (this.at(v)) { this.pos++; return true; } return false; }
  expect(v) { if (!this.eat(v)) throw new Error(`line ${this.peek().line}: expected '${v}', got '${this.peek().v}'`); }

  execBlock() {
    while (!this.at('}') && this.peek().k !== 'eof') this.execStmt();
  }
  execBraced() { this.expect('{'); this.execBlock(); this.expect('}'); }

  execStmt() {
    if (this.eat(';')) return;
    if (this.at('let')) {
      this.next();
      if (this.at('mut')) this.next();
      const name = this.next().v;
      if (this.eat(':')) { while (!this.at('=')) this.next(); } // skip type
      this.expect('=');
      this.env[name] = this.expr();
      return;
    }
    if (this.at('while')) {
      this.next();
      const condStart = this.pos;
      let guard = 0;
      for (;;) {
        this.pos = condStart;
        const cond = this.expr();
        if (!cond) { this.skipBraced(); break; }
        this.execBraced();
        if (++guard > 1000000) throw new Error('while loop guard tripped');
      }
      return;
    }
    if (this.at('if')) { this.execIf(); return; }
    if (this.at('return')) {
      this.next();
      if (this.at('}') || this.peek().k === 'eof') throw new ReturnSignal(undefined);
      throw new ReturnSignal(this.expr());
    }
    if (this.peek().k === 'id' && this.peek(1).v === '=') {
      const name = this.next().v;
      this.next();
      this.env[name] = this.expr();
      return;
    }
    this.expr(); // call or bare expression statement
  }
  skipBraced() {
    this.expect('{');
    let depth = 1;
    while (depth > 0 && this.peek().k !== 'eof') {
      const t = this.next();
      if (t.v === '{') depth++;
      else if (t.v === '}') depth--;
    }
  }
  execIf() {
    this.expect('if');
    const cond = this.expr();
    if (cond) {
      this.execBraced();
      if (this.at('else')) { this.next(); if (this.at('if')) this.skipIf(); else this.skipBraced(); }
    } else {
      this.skipBraced();
      if (this.at('else')) { this.next(); if (this.at('if')) this.execIf(); else this.execBraced(); }
    }
  }
  skipIf() { // skip an if/else chain without evaluating
    this.expect('if');
    let depth = 0;
    while (!(depth === 0 && this.at('{')) && this.peek().k !== 'eof') {
      const t = this.next();
      if (t.v === '(' || t.v === '[') depth++;
      else if (t.v === ')' || t.v === ']') depth--;
    }
    this.skipBraced();
    if (this.at('else')) { this.next(); if (this.at('if')) this.skipIf(); else this.skipBraced(); }
  }

  expr() { return this.orExpr(); }
  orExpr() { let v = this.andExpr(); while (this.eat('||')) { const r = this.andExpr(); v = !!v || !!r; } return v; }
  andExpr() { let v = this.cmpExpr(); while (this.eat('&&')) { const r = this.cmpExpr(); v = !!v && !!r; } return v; }
  cmpExpr() {
    let v = this.addExpr();
    for (;;) {
      const op = this.peek().v;
      if (!['==', '!=', '<', '<=', '>', '>='].includes(op)) return v;
      this.next();
      const r = this.addExpr();
      v = op === '==' ? v === r : op === '!=' ? v !== r : op === '<' ? v < r : op === '<=' ? v <= r : op === '>' ? v > r : v >= r;
    }
  }
  addExpr() {
    let v = this.mulExpr();
    for (;;) {
      if (this.eat('+')) v = v + this.mulExpr();
      else if (this.eat('-')) v = v - this.mulExpr();
      else return v;
    }
  }
  mulExpr() {
    let v = this.unary();
    for (;;) {
      if (this.eat('*')) v = v * this.unary();
      else if (this.eat('/')) v = v / this.unary();
      else if (this.eat('%')) v = v % this.unary();
      else return v;
    }
  }
  unary() {
    if (this.eat('-')) return -this.unary();
    if (this.eat('!')) return !this.unary();
    if (this.at('mut')) { this.next(); return this.unary(); }
    return this.postfix();
  }
  postfix() {
    let v = this.primary();
    for (;;) {
      if (this.eat('.')) {
        const name = this.next().v;
        if (this.at('(')) {
          const a = this.argList();
          v = callMethod(v, name, a, this.peek().line);
        } else if (name === 'len') v = v.length;
        else v = v == null ? undefined : v[name];
        continue;
      }
      if (this.eat('[')) {
        const idx = this.expr();
        this.expect(']');
        v = v[idx];
        continue;
      }
      return v;
    }
  }
  argList() {
    this.expect('(');
    const a = [];
    if (!this.at(')')) {
      for (;;) {
        a.push(this.expr());
        if (!this.eat(',')) break;
      }
    }
    this.expect(')');
    return a;
  }
  primary() {
    const t = this.next();
    if (t.k === 'num' || t.k === 'str') return t.v;
    if (t.v === '(') { const v = this.expr(); this.expect(')'); return v; }
    if (t.v === '[') {
      const a = [];
      if (!this.at(']')) {
        for (;;) {
          a.push(this.expr());
          if (!this.eat(',')) break;
          if (this.at(']')) break;
        }
      }
      this.expect(']');
      return a;
    }
    if (t.k === 'id') {
      if (t.v === 'true') return true;
      if (t.v === 'false') return false;
      if (t.v === 'if') { // if-expression
        this.pos--;
        let val;
        // evaluate via statement machinery by capturing branch value
        this.expect('if');
        const cond = this.expr();
        const readBranch = () => { this.expect('{'); const v = this.expr(); while (!this.at('}')) this.execStmt(); this.expect('}'); return v; };
        const skipBranch = () => this.skipBraced();
        if (cond) { val = readBranch(); if (this.at('else')) { this.next(); if (this.at('if')) { this.pos--; val = val; this.skipIfFromHere(); } else skipBranch(); } }
        else { skipBranch(); if (this.at('else')) { this.next(); if (this.at('if')) val = this.expr(); else val = readBranch(); } }
        return val;
      }
      // Vec.new<T>() / Vec.filled<T>(n, v) / std.f64.clamp(...)
      if ((t.v === 'Vec' || t.v === 'std') && this.at('.')) {
        const path = [t.v];
        while (this.eat('.')) path.push(this.next().v);
        this.trySkipGeneric();
        const a = this.at('(') ? this.argList() : [];
        return callBuiltin(path.join('.'), a);
      }
      this.trySkipGeneric();
      if (this.at('(')) {
        const a = this.argList();
        return callFunction(t.v, a, t.line);
      }
      if (this.at('{')) { // struct literal Name { field: expr, ... }
        this.next();
        const o = {};
        while (!this.at('}')) {
          const field = this.next().v;
          this.expect(':');
          o[field] = this.expr();
          if (!this.eat(',')) break;
        }
        this.expect('}');
        return o;
      }
      if (!(t.v in this.env)) throw new Error(`line ${t.line}: unknown name '${t.v}' while interpreting objects()`);
      return this.env[t.v];
    }
    throw new Error(`line ${t.line}: unexpected token '${t.v}'`);
  }
  skipIfFromHere() { this.skipIf(); }
}

function callMethod(v, name, a, line) {
  if (name === 'push') { v.push(a[0]); return undefined; }
  if (name === 'len') return v.length;
  if (name.startsWith('to_')) return name.includes('f') ? Number(v) : Math.trunc(Number(v));
  throw new Error(`line ${line}: unsupported method .${name}()`);
}
function callBuiltin(path, a) {
  if (path === 'Vec.new') return [];
  if (path === 'Vec.filled') return new Array(a[0]).fill(a[1]);
  if (path.endsWith('.clamp')) return Math.min(a[2], Math.max(a[1], a[0]));
  if (path.endsWith('.sqrt')) return Math.sqrt(a[0]);
  if (path.endsWith('.abs')) return Math.abs(a[0]);
  if (path.endsWith('.floor')) return Math.floor(a[0]);
  if (path.endsWith('.ceil')) return Math.ceil(a[0]);
  if (path.endsWith('.min')) return Math.min(a[0], a[1]);
  if (path.endsWith('.max')) return Math.max(a[0], a[1]);
  throw new Error('unsupported builtin ' + path);
}
function callFunction(name, a, line) {
  if (name === 'add') {
    // add(mut v, t, x, y, w, h, solid, interact)
    const o = { t: a[1], x: a[2], y: a[3], w: a[4], h: a[5], solid: a[6], interact: a[7], line };
    if (Array.isArray(a[0])) a[0].push(o);
    OBJECTS.push(o);
    return undefined;
  }
  const fn = FUNCTIONS.get(name);
  if (!fn) throw new Error(`line ${line}: call to unknown function ${name}() while interpreting objects()`);
  const env = {};
  fn.params.forEach((p, i) => { env[p] = a[i]; });
  const parser = new Parser(tokenize(fn.body, fn.bodyLine), env);
  try {
    parser.execBlock();
  } catch (e) {
    if (e instanceof ReturnSignal) return e.v;
    throw e;
  }
  return undefined;
}

callFunction('objects', [], 0);
const objects = OBJECTS.map((o, i) => ({ ...o, idx: i }));
const solids = objects.filter((o) => o.solid > 0.5);

// ------------------------------------------------------- zones and spawn
// Zone rects come from the office_zones() table; precedence (which zone
// wins on overlap) comes from the in_rect chain in zone_at().
function parseZones() {
  const zonesFn = FUNCTIONS.get('office_zones');
  const zones = new Map();
  if (zonesFn) {
    const rowRe = /\[\s*([\d.]+)f32\s*,\s*([\d.]+)f32\s*,\s*([\d.]+)f32\s*,\s*([\d.]+)f32\s*,\s*([\d.]+)f32\s*,\s*([\d.]+)f32\s*\]/g;
    let m;
    while ((m = rowRe.exec(zonesFn.body))) {
      const [id, x, y, w, h, priv] = m.slice(1).map(Number);
      zones.set(id, { id, x, y, w, h, private: priv > 0.5 });
    }
  }
  const precedence = [];
  const atFn = FUNCTIONS.get('zone_at');
  if (atFn) {
    const re = /in_rect\(\s*x\s*,\s*y\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*\)\s*\{\s*(\d+)u32/g;
    let m;
    while ((m = re.exec(atFn.body))) {
      const id = Number(m[5]);
      precedence.push(id);
      if (!zones.has(id)) zones.set(id, { id, x: Number(m[1]), y: Number(m[2]), w: Number(m[3]), h: Number(m[4]), private: false });
    }
    const elseM = atFn.body.match(/\}\s*else\s*\{\s*(\d+)u32/);
    if (elseM) precedence.push(Number(elseM[1]));
  }
  for (const id of zones.keys()) if (!precedence.includes(id)) precedence.push(id);
  return { zones, precedence };
}
const { zones, precedence } = parseZones();
const corridorZone = zones.get(precedence[precedence.length - 1]);
const MAP_W = corridorZone ? corridorZone.w : 64;
const MAP_H = corridorZone ? corridorZone.h : 44;
function zoneAt(x, y) {
  for (const id of precedence) {
    const z = zones.get(id);
    if (z && x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h) return id;
  }
  return precedence[precedence.length - 1];
}

function parseSpawn() {
  const m = src.match(/pub struct Office \{([\s\S]*?)\n\}/);
  if (m) {
    const x = m[1].match(/pub x: f64 = ([\d.]+)/);
    const y = m[1].match(/pub y: f64 = ([\d.]+)/);
    if (x && y) return { x: Number(x[1]), y: Number(y[1]) };
  }
  return { x: 12, y: 38 };
}
const spawn = parseSpawn();

function parseRadius() {
  const fn = FUNCTIONS.get('collide_axis');
  const m = fn && fn.body.match(/let r = ([\d.]+)/);
  return m ? Number(m[1]) : 0.32;
}
function parseClickExpand() {
  const fn = FUNCTIONS.get('blocked_grid');
  if (!fn) return 0.34;
  const counts = new Map();
  for (const m of fn.body.matchAll(/ob\.[xywh](?: \+ ob\.[wh])? ([+-]) ([\d.]+)/g)) {
    counts.set(m[2], (counts.get(m[2]) || 0) + 1);
  }
  let best = 0.34, bestN = 0;
  for (const [v, n] of counts) if (n > bestN) { best = Number(v); bestN = n; }
  return best;
}
const R = parseRadius();
const DIAM = 2 * R;
const CLICK_EXPAND = parseClickExpand();

// ------------------------------------------------------------------- grids
const rectDist = (px, py, o) => {
  const dx = Math.max(o.x - px, 0, px - (o.x + o.w));
  const dy = Math.max(o.y - py, 0, py - (o.y + o.h));
  return Math.hypot(dx, dy);
};
const insideSolid = (px, py) => solids.some((o) => px >= o.x && px < o.x + o.w && py >= o.y && py < o.y + o.h);
const clearance = (px, py) => Math.min(...solids.map((o) => rectDist(px, py, o)));

// Click grid: exactly the game's blocked_grid().
const TW = Math.round(MAP_W), TH = Math.round(MAP_H);
const tileBlocked = new Uint8Array(TW * TH);
const tileVisual = new Uint8Array(TW * TH); // centre inside a solid rect
for (let ty = 0; ty < TH; ty++) {
  for (let tx = 0; tx < TW; tx++) {
    const cx = tx + 0.5, cy = ty + 0.5;
    for (const o of solids) {
      if (cx >= o.x - CLICK_EXPAND && cx <= o.x + o.w + CLICK_EXPAND && cy >= o.y - CLICK_EXPAND && cy <= o.y + o.h + CLICK_EXPAND) tileBlocked[ty * TW + tx] = 1;
      if (cx >= o.x && cx < o.x + o.w && cy >= o.y && cy < o.y + o.h) tileVisual[ty * TW + tx] = 1;
    }
  }
}

// Fine grid for the continuous (manual) model.
const STEP = opt.step;
const FW = Math.round(MAP_W / STEP), FH = Math.round(MAP_H / STEP);
const fineBlocked = new Uint8Array(FW * FH); // clearance < R: cannot stand
const fineVisual = new Uint8Array(FW * FH);  // point inside a solid rect
for (const o of solids) {
  const fx0 = Math.max(0, Math.floor((o.x - R) / STEP)), fx1 = Math.min(FW - 1, Math.floor((o.x + o.w + R) / STEP));
  const fy0 = Math.max(0, Math.floor((o.y - R) / STEP)), fy1 = Math.min(FH - 1, Math.floor((o.y + o.h + R) / STEP));
  for (let fy = fy0; fy <= fy1; fy++) {
    const cy = (fy + 0.5) * STEP;
    for (let fx = fx0; fx <= fx1; fx++) {
      const cx = (fx + 0.5) * STEP;
      const i = fy * FW + fx;
      if (rectDist(cx, cy, o) < R - 1e-9) fineBlocked[i] = 1;
      if (cx >= o.x && cx < o.x + o.w && cy >= o.y && cy < o.y + o.h) fineVisual[i] = 1;
    }
  }
}

function bfs(blocked, W, H, start) {
  const seen = new Uint8Array(W * H);
  if (start < 0 || blocked[start]) return seen;
  const queue = new Int32Array(W * H);
  let head = 0, tail = 0;
  queue[tail++] = start;
  seen[start] = 1;
  while (head < tail) {
    const c = queue[head++];
    const x = c % W, y = (c / W) | 0;
    if (x > 0 && !seen[c - 1] && !blocked[c - 1]) { seen[c - 1] = 1; queue[tail++] = c - 1; }
    if (x < W - 1 && !seen[c + 1] && !blocked[c + 1]) { seen[c + 1] = 1; queue[tail++] = c + 1; }
    if (y > 0 && !seen[c - W] && !blocked[c - W]) { seen[c - W] = 1; queue[tail++] = c - W; }
    if (y < H - 1 && !seen[c + W] && !blocked[c + W]) { seen[c + W] = 1; queue[tail++] = c + W; }
  }
  return seen;
}
function components(blocked, W, H) {
  const label = new Int32Array(W * H).fill(-1);
  const comps = [];
  const queue = new Int32Array(W * H);
  for (let s = 0; s < W * H; s++) {
    if (blocked[s] || label[s] >= 0) continue;
    const id = comps.length;
    let head = 0, tail = 0, n = 0;
    let minX = W, maxX = 0, minY = H, maxY = 0;
    queue[tail++] = s; label[s] = id;
    while (head < tail) {
      const c = queue[head++];
      n++;
      const x = c % W, y = (c / W) | 0;
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      const tryN = (nb) => { if (!blocked[nb] && label[nb] < 0) { label[nb] = id; queue[tail++] = nb; } };
      if (x > 0) tryN(c - 1);
      if (x < W - 1) tryN(c + 1);
      if (y > 0) tryN(c - W);
      if (y < H - 1) tryN(c + W);
    }
    comps.push({ id, cells: n, minX, maxX, minY, maxY });
  }
  return { label, comps };
}
// Nearest free tile, mirroring the game's nearest_free() ring search.
function nearestFreeTile(px, py) {
  const cx = Math.min(TW - 1, Math.max(0, Math.floor(px)));
  const cy = Math.min(TH - 1, Math.max(0, Math.floor(py)));
  for (let r = 0; r <= 12; r++) {
    let best = -1, bestD = Infinity;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const tx = cx + dx, ty = cy + dy;
      if (tx < 0 || tx >= TW || ty < 0 || ty >= TH || tileBlocked[ty * TW + tx]) continue;
      const d = (tx + 0.5 - px) ** 2 + (ty + 0.5 - py) ** 2;
      if (d < bestD) { bestD = d; best = ty * TW + tx; }
    }
    if (best >= 0) return best;
  }
  return -1;
}
function nearestFineCell(px, py) {
  const cx = Math.min(FW - 1, Math.max(0, Math.floor(px / STEP)));
  const cy = Math.min(FH - 1, Math.max(0, Math.floor(py / STEP)));
  for (let r = 0; r < Math.max(FW, FH); r++) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
      const x = cx + dx, y = cy + dy;
      if (x >= 0 && x < FW && y >= 0 && y < FH && !fineBlocked[y * FW + x]) return y * FW + x;
    }
  }
  return -1;
}

const spawnTile = nearestFreeTile(spawn.x, spawn.y);
const tileReach = bfs(tileBlocked, TW, TH, spawnTile);
const tileComps = components(tileBlocked, TW, TH);
const spawnFine = nearestFineCell(spawn.x, spawn.y);
const fineReach = bfs(fineBlocked, FW, FH, spawnFine);
const fineComps = components(fineBlocked, FW, FH);
const count = (arr) => { let n = 0; for (const v of arr) n += v; return n; };
const fineAt = (px, py) => {
  const fx = Math.floor(px / STEP), fy = Math.floor(py / STEP);
  if (fx < 0 || fx >= FW || fy < 0 || fy >= FH) return -1;
  return fy * FW + fx;
};
const fineReachableAt = (px, py) => { const i = fineAt(px, py); return i >= 0 && fineReach[i] === 1; };
const fineStandableAt = (px, py) => { const i = fineAt(px, py); return i >= 0 && fineBlocked[i] === 0; };

// ------------------------------------------------------------ zone stats
const zoneStats = [];
for (const id of [...zones.keys()].sort((a, b) => a - b)) {
  const z = zones.get(id);
  let tiles = 0, tileFree = 0, tileR = 0, invisible = 0;
  for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) {
    if (zoneAt(tx + 0.5, ty + 0.5) !== id) continue;
    const i = ty * TW + tx;
    tiles++;
    if (!tileBlocked[i]) tileFree++;
    if (tileReach[i]) tileR++;
    if (tileBlocked[i] && !tileVisual[i]) invisible++;
  }
  let fineStand = 0, fineR = 0, fineOpen = 0;
  const fx0 = Math.max(0, Math.floor(z.x / STEP)), fx1 = Math.min(FW - 1, Math.ceil((z.x + z.w) / STEP));
  const fy0 = Math.max(0, Math.floor(z.y / STEP)), fy1 = Math.min(FH - 1, Math.ceil((z.y + z.h) / STEP));
  for (let fy = fy0; fy <= fy1; fy++) for (let fx = fx0; fx <= fx1; fx++) {
    const cx = (fx + 0.5) * STEP, cy = (fy + 0.5) * STEP;
    if (zoneAt(cx, cy) !== id) continue;
    const i = fy * FW + fx;
    if (!fineBlocked[i]) fineStand++;
    if (fineReach[i]) fineR++;
    if (!fineVisual[i]) fineOpen++;
  }
  const cellArea = STEP * STEP;
  zoneStats.push({
    id, name: zoneName(id), rect: [z.x, z.y, z.w, z.h], private: !!z.private,
    tiles, tileFree, tileReachable: tileR, invisibleTiles: invisible,
    standableArea: +(fineStand * cellArea).toFixed(2),
    manualReachableArea: +(fineR * cellArea).toFixed(2),
    visuallyOpenArea: +(fineOpen * cellArea).toFixed(2),
    manualOk: fineStand === 0 || fineR >= 0.95 * fineStand,
    clickOk: tileFree === 0 || tileR >= 0.95 * tileFree,
  });
}

// ---------------------------------------------------------------- doorways
const doors = objects.filter((o) => o.t === 16).map((o) => {
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  const tx = Math.floor(cx), ty = Math.floor(cy);
  const ti = ty * TW + tx;
  // Sample the whole mat: a doorway counts as passable when some point
  // on it is standable/reachable, not only its centre.
  let manualAny = false, manualReach = false, clickAny = false, clickReach = false;
  for (let py = o.y + 0.05; py < o.y + o.h; py += 0.05) {
    for (let px = o.x + 0.05; px < o.x + o.w; px += 0.05) {
      if (fineStandableAt(px, py)) manualAny = true;
      if (fineReachableAt(px, py)) manualReach = true;
    }
  }
  for (let ty2 = Math.floor(o.y); ty2 <= Math.floor(o.y + o.h - 0.01); ty2++) {
    for (let tx2 = Math.floor(o.x); tx2 <= Math.floor(o.x + o.w - 0.01); tx2++) {
      const i = ty2 * TW + tx2;
      if (!tileBlocked[i]) clickAny = true;
      if (tileReach[i]) clickReach = true;
    }
  }
  // Which non-wall solids block click tiles on/around the mat (the
  // furniture a map fix has to move for tap-to-move to use this door).
  const blockerMap = new Map();
  for (let ty2 = Math.floor(o.y) - 1; ty2 <= Math.floor(o.y + o.h - 0.01) + 1; ty2++) {
    for (let tx2 = Math.floor(o.x) - 1; tx2 <= Math.floor(o.x + o.w - 0.01) + 1; tx2++) {
      if (tx2 < 0 || ty2 < 0 || tx2 >= TW || ty2 >= TH) continue;
      const px = tx2 + 0.5, py = ty2 + 0.5;
      if (!tileBlocked[ty2 * TW + tx2]) continue;
      for (const sld of solids) {
        if (sld.t === 0 || sld.t === 15) continue;
        if (px >= sld.x - CLICK_EXPAND && px <= sld.x + sld.w + CLICK_EXPAND && py >= sld.y - CLICK_EXPAND && py <= sld.y + sld.h + CLICK_EXPAND) {
          const key = sld.idx;
          if (!blockerMap.has(key)) blockerMap.set(key, { name: typeName(sld.t), rect: [sld.x, sld.y, sld.w, sld.h], line: sld.line, tiles: [] });
          blockerMap.get(key).tiles.push([tx2, ty2]);
        }
      }
    }
  }
  return {
    mat: [o.x, o.y, o.w, o.h], line: o.line, centre: [cx, cy],
    clickBlockers: [...blockerMap.values()],
    centreTile: [tx, ty], centreTileBlocked: !!tileBlocked[ti],
    manualPassable: manualAny, manualReachable: manualReach,
    clickPassable: clickAny, clickReachable: clickReach,
    zonesAround: [...new Set([[cx - 1.2, cy], [cx + 1.2, cy], [cx, cy - 1.2], [cx, cy + 1.2]].map(([x, y]) => zoneName(zoneAt(x, y))))],
  };
});

// -------------------------------------------------------------------- gaps
// Every pair of solids separated by a visible channel. A channel
// narrower than the player diameter can never be walked through; one
// between the diameter and ~0.95 passes manually but usually has no
// free tile centre, so tap-to-move refuses it.
function gapKind(a, b) {
  // A gap next to a wall/partition reads as "behind the furniture";
  // a gap between two furniture pieces reads as an aisle. Both matter,
  // but they are reported separately.
  const wallish = (o) => o.t === 0 || o.t === 15;
  if (wallish(a) && wallish(b)) return 'wall-wall';
  if (wallish(a) || wallish(b)) return 'furniture-wall';
  return 'furniture-furniture';
}
const gaps = [];
for (let i = 0; i < solids.length; i++) {
  for (let j = i + 1; j < solids.length; j++) {
    const a = solids[i], b = solids[j];
    const yOv = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    const xOv = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
    const cand = [];
    if (yOv > 0.05) {
      if (a.x + a.w <= b.x) cand.push({ dir: 'V', gap: b.x - (a.x + a.w), ch: [a.x + a.w, b.x, Math.max(a.y, b.y), Math.min(a.y + a.h, b.y + b.h)] });
      else if (b.x + b.w <= a.x) cand.push({ dir: 'V', gap: a.x - (b.x + b.w), ch: [b.x + b.w, a.x, Math.max(a.y, b.y), Math.min(a.y + a.h, b.y + b.h)] });
    }
    if (xOv > 0.05) {
      if (a.y + a.h <= b.y) cand.push({ dir: 'H', gap: b.y - (a.y + a.h), ch: [Math.max(a.x, b.x), Math.min(a.x + a.w, b.x + b.w), a.y + a.h, b.y] });
      else if (b.y + b.h <= a.y) cand.push({ dir: 'H', gap: a.y - (b.y + b.h), ch: [Math.max(a.x, b.x), Math.min(a.x + a.w, b.x + b.w), b.y + b.h, a.y] });
    }
    for (const c of cand) {
      if (!(c.gap > 0.005 && c.gap < 1.15)) continue;
      const [x0, x1, y0, y1] = c.ch;
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      const len = c.dir === 'V' ? y1 - y0 : x1 - x0;
      // Through-passage test: the floor just past both ends of the
      // channel is visually open (outside every solid). If not, the
      // channel is a dead slit/pocket rather than a would-be aisle.
      const ends = c.dir === 'V'
        ? [[cx, y0 - 0.45], [cx, y1 + 0.45]]
        : [[x0 - 0.45, cy], [x1 + 0.45, cy]];
      const endOpen = ends.map(([x, y]) => x > 0 && y > 0 && x < MAP_W && y < MAP_H && !insideSolid(x, y));
      const endReach = ends.map(([x, y]) => fineReachableAt(x, y) || fineReachableAt(x, y + 0.3) || fineReachableAt(x, y - 0.3) || fineReachableAt(x + 0.3, y) || fineReachableAt(x - 0.3, y));
      // Click-grid test: is there a free tile centre inside the channel?
      let clickTile = false;
      for (let ty = Math.floor(y0); ty <= Math.floor(y1); ty++) {
        for (let tx = Math.floor(x0); tx <= Math.floor(x1); tx++) {
          if (tx < 0 || ty < 0 || tx >= TW || ty >= TH) continue;
          if (tx + 0.5 >= x0 - 0.01 && tx + 0.5 <= x1 + 0.01 && ty + 0.5 >= y0 - 0.01 && ty + 0.5 <= y1 + 0.01 && !tileBlocked[ty * TW + tx]) clickTile = true;
        }
      }
      gaps.push({
        dir: c.dir, gap: +c.gap.toFixed(3), channel: c.ch.map((n) => +n.toFixed(2)),
        centre: [+cx.toFixed(2), +cy.toFixed(2)], length: +len.toFixed(2),
        zone: zoneAt(cx, cy), zoneName: zoneName(zoneAt(cx, cy)),
        kind: gapKind(a, b),
        a: { t: a.t, name: typeName(a.t), rect: [a.x, a.y, a.w, a.h], line: a.line },
        b: { t: b.t, name: typeName(b.t), rect: [b.x, b.y, b.w, b.h], line: b.line },
        through: endOpen[0] && endOpen[1],
        endsOpen: endOpen, endsManualReachable: endReach,
        manualPassable: c.gap >= DIAM - 1e-9,
        clickPassable: clickTile,
        widenBy: +(Math.max(0, DIAM - c.gap)).toFixed(2),
      });
    }
  }
}
gaps.sort((p, q) => p.gap - q.gap || p.centre[1] - q.centre[1] || p.centre[0] - q.centre[0]);
const closedGaps = gaps.filter((g) => !g.manualPassable);
const closedThrough = closedGaps.filter((g) => g.through);
const tightGaps = gaps.filter((g) => g.manualPassable && g.gap < 0.95);
const tightNoClick = tightGaps.filter((g) => !g.clickPassable);

// ------------------------------------------------- islands and invisibles
const spawnTileComp = tileComps.label[spawnTile];
const tileIslands = tileComps.comps
  .filter((c) => c.id !== spawnTileComp)
  .map((c) => ({ cells: c.cells, bbox: [c.minX, c.minY, c.maxX, c.maxY] }))
  .sort((a, b) => b.cells - a.cells);
const spawnFineComp = fineComps.label[spawnFine];
const fineIslands = fineComps.comps
  .filter((c) => c.id !== spawnFineComp)
  .map((c) => ({
    cells: c.cells, area: +(c.cells * STEP * STEP).toFixed(2),
    bbox: [+(c.minX * STEP).toFixed(2), +(c.minY * STEP).toFixed(2), +((c.maxX + 1) * STEP).toFixed(2), +((c.maxY + 1) * STEP).toFixed(2)],
  }))
  .sort((a, b) => b.cells - a.cells);

// Enclosed visually-open pockets: connected regions of floor outside
// every solid rect that contain no manually reachable cell. The normal
// clearance margin around furniture in an open room is connected to
// reachable floor and is NOT counted; only sealed pockets are.
const visualComps = components(fineVisual, FW, FH);
const compHasReach = new Uint8Array(visualComps.comps.length);
for (let i = 0; i < FW * FH; i++) if (fineReach[i] && visualComps.label[i] >= 0) compHasReach[visualComps.label[i]] = 1;
const visualPockets = visualComps.comps
  .filter((c) => !compHasReach[c.id] && c.cells * STEP * STEP >= 0.04)
  .map((c) => ({
    area: +(c.cells * STEP * STEP).toFixed(2),
    bbox: [+(c.minX * STEP).toFixed(2), +(c.minY * STEP).toFixed(2), +((c.maxX + 1) * STEP).toFixed(2), +((c.maxY + 1) * STEP).toFixed(2)],
    zoneName: zoneName(zoneAt(((c.minX + c.maxX) / 2) * STEP, ((c.minY + c.maxY) / 2) * STEP)),
  }))
  .sort((a, b) => b.area - a.area);
const visualPocketArea = visualPockets.reduce((sum, c) => sum + c.area, 0);

// Tiles whose centre looks open but the click grid blocks, yet manual
// walking reaches that floor: tap-to-move invisible walls.
const invisibleButWalkable = [];
for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) {
  const i = ty * TW + tx;
  if (tileBlocked[i] && !tileVisual[i] && fineReachableAt(tx + 0.5, ty + 0.5)) invisibleButWalkable.push([tx, ty]);
}
// Free click tiles whose centre is not standable manually (waypoint
// inside the furniture margin; the avatar slides/sticks there).
const clickFreeNotStandable = [];
for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) {
  const i = ty * TW + tx;
  if (!tileBlocked[i] && clearance(tx + 0.5, ty + 0.5) < R - 1e-9) clickFreeNotStandable.push([tx, ty]);
}

// Click frontier: blocked tiles that separate the spawn component from
// a free island component. These are the exact chokepoints a map fix
// must open for tap-to-move to leave the spawn area.
const clickFrontier = [];
{
  // Depth through blocked tiles from the reachable component (1 = tile
  // touching reachable floor). A frontier tile is within depth 2 and
  // touches island floor, or is the depth-1 tile feeding such a tile;
  // this catches two-tile-thick seals (partition + furniture).
  const depth = new Int16Array(TW * TH).fill(-1);
  const queue = [];
  const neighbours = (tx, ty) => [[tx - 1, ty], [tx + 1, ty], [tx, ty - 1], [tx, ty + 1]]
    .filter(([x, y]) => x >= 0 && y >= 0 && x < TW && y < TH);
  for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) {
    const i = ty * TW + tx;
    if (tileBlocked[i] && neighbours(tx, ty).some(([x, y]) => tileReach[y * TW + x])) { depth[i] = 1; queue.push(i); }
  }
  for (let head = 0; head < queue.length; head++) {
    const c = queue[head], tx = c % TW, ty = (c / TW) | 0;
    if (depth[c] >= 2) continue;
    for (const [x, y] of neighbours(tx, ty)) {
      const n = y * TW + x;
      if (tileBlocked[n] && depth[n] < 0) { depth[n] = depth[c] + 1; queue.push(n); }
    }
  }
  const isFrontier = new Uint8Array(TW * TH);
  for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) {
    const i = ty * TW + tx;
    if (depth[i] < 1 || depth[i] > 2) continue;
    if (neighbours(tx, ty).some(([x, y]) => !tileBlocked[y * TW + x] && !tileReach[y * TW + x])) isFrontier[i] = 1;
  }
  for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) {
    const i = ty * TW + tx;
    if (depth[i] === 1 && neighbours(tx, ty).some(([x, y]) => isFrontier[y * TW + x] && depth[y * TW + x] === 2)) isFrontier[i] = 1;
  }
  for (let ty = 0; ty < TH; ty++) for (let tx = 0; tx < TW; tx++) {
    const i = ty * TW + tx;
    if (!isFrontier[i]) continue;
    const px = tx + 0.5, py = ty + 0.5;
    const islandTiles = neighbours(tx, ty).filter(([x, y]) => !tileBlocked[y * TW + x] && !tileReach[y * TW + x]);
    const blockers = solids
      .filter((o) => px >= o.x - CLICK_EXPAND && px <= o.x + o.w + CLICK_EXPAND && py >= o.y - CLICK_EXPAND && py <= o.y + o.h + CLICK_EXPAND)
      .map((o) => ({ name: typeName(o.t), rect: [o.x, o.y, o.w, o.h], line: o.line, wallish: o.t === 0 || o.t === 15 }));
    clickFrontier.push({
      tile: [tx, ty], depth: depth[i], zoneName: zoneName(zoneAt(px, py)), islandNeighbours: islandTiles, blockers,
      furnitureBlocked: blockers.some((b) => !b.wallish),
    });
  }
}

// Interactables and seats: can the player actually get there?
const interactables = objects.filter((o) => o.interact > 0.5).map((o) => {
  let manual = false, click = false;
  for (let py = o.y - 1.7; py <= o.y + o.h + 1.7; py += 0.1) {
    for (let px = o.x - 1.7; px <= o.x + o.w + 1.7; px += 0.1) {
      if (rectDist(px, py, o) <= 1.7 && fineReachableAt(px, py)) manual = true;
    }
  }
  for (let ty = Math.floor(o.y - 1.7); ty <= Math.floor(o.y + o.h + 1.7); ty++) {
    for (let tx = Math.floor(o.x - 1.7); tx <= Math.floor(o.x + o.w + 1.7); tx++) {
      if (tx < 0 || ty < 0 || tx >= TW || ty >= TH) continue;
      if (rectDist(tx + 0.5, ty + 0.5, o) <= 1.7 && tileReach[ty * TW + tx]) click = true;
    }
  }
  return { name: typeName(o.t), rect: [o.x, o.y, o.w, o.h], line: o.line, interact: o.interact, zoneName: zoneName(zoneAt(o.x + o.w / 2, o.y + o.h / 2)), manualReachable: manual, clickReachable: click };
});
const seats = objects.filter((o) => [2, 4, 14, 19, 26].includes(o.t)).map((o) => {
  const cx = o.x + o.w / 2, cy = o.y + o.h / 2;
  let nearManual = false;
  for (let a = 0; a < Math.PI * 2; a += Math.PI / 16) {
    if (fineReachableAt(cx + Math.cos(a) * (Math.max(o.w, o.h) / 2 + 0.45), cy + Math.sin(a) * (Math.max(o.w, o.h) / 2 + 0.45))) nearManual = true;
  }
  return { name: typeName(o.t), rect: [o.x, o.y, o.w, o.h], line: o.line, solid: o.solid > 0.5, zoneName: zoneName(zoneAt(cx, cy)), approachable: nearManual || fineReachableAt(cx, cy) };
});

// ------------------------------------------------------------------- ASCII
function asciiMap(x0, y0, x1, y1) {
  const lines = [];
  lines.push('     ' + Array.from({ length: x1 - x0 }, (_, i) => String((x0 + i) % 10)).join(''));
  for (let ty = y0; ty < y1; ty++) {
    let row = String(ty).padStart(3) + '  ';
    for (let tx = x0; tx < x1; tx++) {
      const i = ty * TW + tx;
      if (tx === Math.floor(spawn.x) && ty === Math.floor(spawn.y)) row += 'S';
      else if (tileVisual[i]) row += '#';
      else if (tileBlocked[i]) row += 'X';
      else if (tileReach[i]) row += '.';
      else row += 'o';
    }
    lines.push(row);
  }
  return lines.join('\n');
}
// Fine-resolution ASCII for a region (manual model), 0.25-tile cells.
function asciiFine(x0, y0, x1, y1) {
  const cell = 0.25, lines = [];
  let ruler = '      ';
  for (let px = x0; px < x1; px += cell) ruler += Math.abs(px - Math.round(px)) < 0.01 ? String(Math.round(px) % 10) : ' ';
  lines.push(ruler + '   (x tile, one char = 0.25)');
  for (let py = y0; py < y1; py += cell) {
    let row = f2(py).padStart(5) + ' ';
    for (let px = x0; px < x1; px += cell) {
      const cx = px + cell / 2, cy = py + cell / 2;
      if (insideSolid(cx, cy)) row += '#';
      else if (fineReachableAt(cx, cy)) row += '.';
      else if (fineStandableAt(cx, cy)) row += 'o';
      else row += 'x';
    }
    lines.push(row);
  }
  return lines.join('\n');
}

// --------------------------------------------------------------------- SVG
function svgMap(region, title) {
  const [rx0, ry0, rx1, ry1] = region;
  const scale = 14;
  const W = (rx1 - rx0) * scale, H = (ry1 - ry0) * scale + 46;
  const X = (x) => ((x - rx0) * scale).toFixed(1);
  const Y = (y) => ((y - ry0) * scale + 40).toFixed(1);
  const parts = [`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`,
    `<rect width="${W}" height="${H}" fill="#101418"/>`,
    `<text x="8" y="24" fill="#e8e8e8" font-family="monospace" font-size="15">${title}</text>`];
  // manual reachable floor (0.25 sampling, run-length merged per row)
  for (let py = ry0; py < ry1; py += 0.25) {
    let runStart = null, runKind = null;
    const flush = (pxEnd) => {
      if (runStart === null) return;
      parts.push(`<rect x="${X(runStart)}" y="${Y(py)}" width="${(pxEnd - runStart) * scale}" height="${0.25 * scale}" fill="${runKind === 'reach' ? '#1d3a2a' : '#4a2c14'}"/>`);
      runStart = null; runKind = null;
    };
    for (let px = rx0; px < rx1; px += 0.25) {
      const kind = fineReachableAt(px + 0.125, py + 0.125) ? 'reach'
        : (!insideSolid(px + 0.125, py + 0.125) && !fineStandableAt(px + 0.125, py + 0.125)) ? 'margin' : null;
      if (kind !== runKind) { flush(px); if (kind) { runStart = px; runKind = kind; } }
    }
    flush(rx1);
  }
  for (const z of zones.values()) {
    if (z.w >= MAP_W && z.h >= MAP_H) continue; // corridor remainder
    if (z.x + z.w < rx0 || z.x > rx1 || z.y + z.h < ry0 || z.y > ry1) continue;
    parts.push(`<rect x="${X(z.x)}" y="${Y(z.y)}" width="${z.w * scale}" height="${z.h * scale}" fill="none" stroke="#3a4656" stroke-width="1"/>`);
    parts.push(`<text x="${X(z.x + 0.15)}" y="${Y(z.y + 0.55)}" fill="#8fa3bf" font-family="monospace" font-size="10">${zoneName(z.id)}</text>`);
  }
  for (const o of objects) {
    if (o.x + o.w < rx0 || o.x > rx1 || o.y + o.h < ry0 || o.y > ry1) continue;
    const fill = o.solid > 0.5 ? (o.t === 0 || o.t === 15 ? '#5a6577' : '#7a5c3e') : 'none';
    const stroke = o.t === 16 ? '#37c8d9' : 'none';
    parts.push(`<rect x="${X(o.x)}" y="${Y(o.y)}" width="${Math.max(1, o.w * scale)}" height="${Math.max(1, o.h * scale)}" fill="${fill}" stroke="${stroke}"><title>${rectStr(o)}</title></rect>`);
  }
  for (const g of closedThrough) {
    const [x0, x1, y0, y1] = g.channel;
    if (x1 < rx0 || x0 > rx1 || y1 < ry0 || y0 > ry1) continue;
    parts.push(`<rect x="${X(x0)}" y="${Y(y0)}" width="${Math.max(2, (x1 - x0) * scale)}" height="${Math.max(2, (y1 - y0) * scale)}" fill="#e5484d" fill-opacity="0.85"><title>closed gap ${g.gap} at ${g.centre}</title></rect>`);
  }
  for (const g of tightNoClick) {
    const [x0, x1, y0, y1] = g.channel;
    if (x1 < rx0 || x0 > rx1 || y1 < ry0 || y0 > ry1) continue;
    parts.push(`<rect x="${X(x0)}" y="${Y(y0)}" width="${Math.max(2, (x1 - x0) * scale)}" height="${Math.max(2, (y1 - y0) * scale)}" fill="#f5a524" fill-opacity="0.8"><title>tight, no click tile: gap ${g.gap} at ${g.centre}</title></rect>`);
  }
  parts.push(`<circle cx="${X(spawn.x)}" cy="${Y(spawn.y)}" r="5" fill="#37d67a"><title>spawn</title></circle>`);
  parts.push(`<text x="8" y="${H - 8}" fill="#9aa7b8" font-family="monospace" font-size="11">green floor = manual reachable, brown = open-looking but unstandable, red = closed through-gap, amber = tight gap with no click tile, cyan outline = door mat</text>`);
  parts.push('</svg>');
  return parts.join('\n');
}

// ------------------------------------------------------------------ report
const lib = zoneStats.find((z) => z.id === 8);
const libZoneRect = zones.get(8);
const libGaps = libZoneRect ? gaps.filter((g) => {
  const [x0, x1, y0, y1] = g.channel;
  return x1 >= libZoneRect.x - 0.85 && x0 <= libZoneRect.x + libZoneRect.w + 0.85
    && y1 >= libZoneRect.y - 0.85 && y0 <= libZoneRect.y + libZoneRect.h + 0.85;
}) : [];
const fails = [];
for (const z of zoneStats) {
  if (!z.manualOk) fails.push(`zone ${z.id} ${z.name}: manual reachable ${z.manualReachableArea}/${z.standableArea} sq tiles`);
  if (!z.clickOk) fails.push(`zone ${z.id} ${z.name}: click reachable ${z.tileReachable}/${z.tileFree} free tiles`);
}
for (const d of doors) {
  if (!d.manualReachable) fails.push(`doorway at (${d.centre.map(f2).join(',')}) not manually reachable`);
  if (!d.clickReachable) fails.push(`doorway at (${d.centre.map(f2).join(',')}) not click-reachable`);
}
const bigIslands = fineIslands.filter((c) => c.area >= 0.05);
if (bigIslands.length) fails.push(`${bigIslands.length} standable manual island(s) >= 0.05 sq tiles, largest ${bigIslands[0].area} sq tiles at ${JSON.stringify(bigIslands[0].bbox)}`);
// An aisle-like gap is wide enough to look walkable (>= 0.35) yet
// narrower than the player. Thinner channels are slits to close flush.
const closedAisle = closedThrough.filter((g) => g.kind === 'furniture-furniture' && g.gap >= 0.35);
const closedAisleWall = closedThrough.filter((g) => g.kind === 'furniture-wall' && g.gap >= 0.35);
if (closedAisle.length) fails.push(`${closedAisle.length} aisle-like furniture-furniture through-gap(s) narrower than the player diameter ${f2(DIAM)}`);

const gapLine = (g) => `  gap ${f2(g.gap)} ${g.dir} ch x${f2(g.channel[0])}..${f2(g.channel[1])} y${f2(g.channel[2])}..${f2(g.channel[3])} len ${f2(g.length)} [${g.zoneName}] ${g.kind}${g.through ? ' THROUGH' : ' dead-slit'} manual=${g.manualPassable ? 'pass' : 'CLOSED'} click=${g.clickPassable ? 'pass' : 'no-tile'} widen>=${f2(g.widenBy)} | ${rectStr(g.a)} vs ${rectStr(g.b)}`;

const L = [];
L.push('Nestwork path audit');
L.push(`source: ${opt.source} sha256:${srcHash}`);
L.push(`map ${MAP_W}x${MAP_H} spawn (${spawn.x},${spawn.y}) player r=${R} diameter=${f2(DIAM)} click-expand=${CLICK_EXPAND} fine-step=${STEP}`);
L.push(`objects ${objects.length} solids ${solids.length} zones ${zones.size} door mats ${doors.length}`);
L.push('');
L.push('== headline ==');
L.push(`manual (continuous): standable ${f2(count(fineBlocked) === 0 ? 0 : (FW * FH - count(fineBlocked)) * STEP * STEP)} sq tiles, reachable ${f2(count(fineReach) * STEP * STEP)}, standable islands ${fineIslands.length}, components ${fineComps.comps.length}`);
L.push(`click (tile BFS):    free tiles ${TW * TH - count(tileBlocked)}, reachable ${count(tileReach)}, island tiles ${TW * TH - count(tileBlocked) - count(tileReach)}, components ${tileComps.comps.length}`);
L.push(`enclosed visually-open pockets (sealed floor outside every solid): ${visualPockets.length}, total ${f2(visualPocketArea)} sq tiles`);
let marginCells = 0;
for (let i = 0; i < FW * FH; i++) if (!fineVisual[i] && fineBlocked[i]) marginCells++;
L.push(`open-looking but unstandable margin (clearance < r, normal around furniture; the problem subset is the closed gaps below): ${f2(marginCells * STEP * STEP)} sq tiles`);
L.push(`invisible-wall tiles (centre open, click-blocked, manually walkable): ${invisibleButWalkable.length}`);
L.push(`click-free tiles whose centre is not standable: ${clickFreeNotStandable.length}`);
L.push(`closed through-gaps (< diameter): ${closedThrough.length} (aisle-like furniture-furniture ${closedAisle.length}, aisle-like furniture-wall ${closedAisleWall.length}, slits ${closedThrough.length - closedAisle.length - closedAisleWall.length})`);
L.push(`tight gaps (diameter..0.95): ${tightGaps.length}, of which no click tile: ${tightNoClick.length}`);
L.push('');
L.push('== zones (manual area / click tiles) ==');
for (const z of zoneStats) {
  L.push(`  ${String(z.id).padStart(2)} ${z.name.padEnd(12)} rect(${z.rect.join(',')}) manual ${z.manualReachableArea}/${z.standableArea} sq ${z.manualOk ? 'OK' : 'FAIL'} | click ${z.tileReachable}/${z.tileFree} tiles ${z.clickOk ? 'OK' : 'FAIL'} | invisible tiles ${z.invisibleTiles}`);
}
L.push('');
L.push('== doorways ==');
for (const d of doors) {
  L.push(`  mat(${d.mat.map(f2).join(',')}) L${d.line} centre(${d.centre.map(f2).join(',')}) [${d.zonesAround.join('/')}] manual=${d.manualReachable ? 'reachable' : d.manualPassable ? 'passable-not-reached' : 'CLOSED'} click=${d.clickReachable ? 'reachable' : d.clickPassable ? 'passable-not-reached' : 'CLOSED'}${d.centreTileBlocked ? ' centre-tile-blocked' : ''}`);
  if (d.clickBlockers.length) {
    L.push(`      click blockers near mat: ${d.clickBlockers.map((b) => `${rectStr(b)} blocks tiles ${b.tiles.map((t) => '(' + t.join(',') + ')').join(' ')}`).join('; ')}`);
  }
}
L.push('');
L.push('== library (zone 8) ==');
if (lib) L.push(`  manual ${lib.manualReachableArea}/${lib.standableArea} sq tiles, click ${lib.tileReachable}/${lib.tileFree} free tiles, invisible tiles ${lib.invisibleTiles}`);
L.push(`  gaps touching the library (channel within 0.85 tiles of the zone): ${libGaps.length} (closed ${libGaps.filter((g) => !g.manualPassable).length}, tight ${libGaps.filter((g) => g.manualPassable && g.gap < 0.95).length})`);
for (const g of libGaps) L.push(gapLine(g));
L.push('  library fine map (0.25 cells, # solid, . manual reachable, x open-looking unstandable, o standable island):');
L.push(asciiFine(13.5, 0, 30.5, 13));
L.push('');
L.push('== closed through-gaps, furniture-furniture (visible aisles nobody can walk) ==');
for (const g of closedAisle) L.push(gapLine(g));
L.push('');
L.push('== closed through-gaps, furniture-wall (behind-furniture slits; flush or widen) ==');
for (const g of closedThrough.filter((g) => g.kind === 'furniture-wall')) L.push(gapLine(g));
L.push('');
L.push('== closed through-gaps, wall-wall ==');
for (const g of closedThrough.filter((g) => g.kind === 'wall-wall')) L.push(gapLine(g));
L.push('');
L.push('== tight gaps: manual pass, click grid has no tile (tap-to-move refuses) ==');
for (const g of tightNoClick) L.push(gapLine(g));
L.push('');
L.push('== tight gaps with a click tile ==');
for (const g of tightGaps.filter((g) => g.clickPassable)) L.push(gapLine(g));
L.push('');
L.push('== closed dead slits (not through-passages; listed for completeness) ==');
for (const g of closedGaps.filter((g) => !g.through)) L.push(gapLine(g));
L.push('');
L.push('== click frontier (blocked tiles separating spawn from island floor) ==');
L.push('  furniture-blocked frontier tiles (move these objects to open tap-to-move):');
const furnFrontier = clickFrontier.filter((fr) => fr.furnitureBlocked);
if (!furnFrontier.length) L.push('    none');
for (const fr of furnFrontier) {
  L.push(`    tile (${fr.tile.join(',')}) depth ${fr.depth} [${fr.zoneName}] island neighbours ${fr.islandNeighbours.map((t) => '(' + t.join(',') + ')').join(' ') || '-'} blocked by ${fr.blockers.map((b) => rectStr(b)).join(' + ')}`);
}
const wallFrontier = clickFrontier.filter((fr) => !fr.furnitureBlocked);
L.push(`  wall/partition-only frontier tiles: ${wallFrontier.length} (expected along room walls; full list in audit.json)`);
L.push('');
L.push('== islands ==');
L.push(`  manual standable islands: ${fineIslands.length}`);
for (const c of fineIslands) L.push(`    area ${c.area} sq tiles (${c.cells} fine cells) bbox x${c.bbox[0]}..${c.bbox[2]} y${c.bbox[1]}..${c.bbox[3]}`);
L.push(`  click free-tile islands: ${tileIslands.length} components, ${tileIslands.reduce((s, c) => s + c.cells, 0)} tiles`);
for (const c of tileIslands.slice(0, 12)) L.push(`    ${c.cells} tiles bbox x${c.bbox[0]}..${c.bbox[2]} y${c.bbox[1]}..${c.bbox[3]}`);
L.push('');
L.push('== enclosed visually-open pockets (sealed floor, area >= 0.04 sq tiles) ==');
if (!visualPockets.length) L.push('  none');
for (const c of visualPockets) L.push(`  area ${c.area} sq tiles bbox x${c.bbox[0]}..${c.bbox[2]} y${c.bbox[1]}..${c.bbox[3]} [${c.zoneName}]`);
L.push('');
L.push('== interactables not reachable ==');
const badInteract = interactables.filter((o) => !o.manualReachable || !o.clickReachable);
if (!badInteract.length) L.push('  none');
for (const o of badInteract) L.push(`  ${o.name}(${o.rect.map(f2).join(',')}) L${o.line} [${o.zoneName}] interact=${o.interact} manual=${o.manualReachable} click=${o.clickReachable}`);
L.push('== seats not approachable (manual) ==');
const badSeats = seats.filter((s) => !s.approachable);
if (!badSeats.length) L.push('  none');
for (const s of badSeats) L.push(`  ${s.name}(${s.rect.map(f2).join(',')}) L${s.line} [${s.zoneName}] solid=${s.solid}`);
L.push('');
L.push('== click ASCII map (# solid centre, X invisible click-block, . click reachable, o click island, S spawn) ==');
L.push(asciiMap(0, 0, TW, TH));
L.push('');
L.push('== verdict ==');
if (fails.length) { L.push(`FAIL (${fails.length})`); for (const f of fails) L.push('  - ' + f); }
else L.push('PASS: every zone and doorway reachable on both models, no standable island, no closed furniture aisle.');
L.push('');
L.push('Fix guidance: a through-gap needs >= ' + f2(DIAM) + ' to walk at all and >= ~0.95 (ideally a free tile centre) for tap-to-move;');
L.push('behind-furniture slits should be closed flush (gap 0) or widened past those widths. Doorways need a free');
L.push('tile centre on both sides with no furniture inside the click expansion of the door tiles.');

const report = {
  source: opt.source, sourceSha256: srcHash, map: [MAP_W, MAP_H], spawn,
  playerRadius: R, playerDiameter: DIAM, clickExpand: CLICK_EXPAND, fineStep: STEP,
  objects: objects.length, solids: solids.length,
  headline: {
    manualStandableArea: +((FW * FH - count(fineBlocked)) * STEP * STEP).toFixed(2),
    manualReachableArea: +(count(fineReach) * STEP * STEP).toFixed(2),
    manualComponents: fineComps.comps.length,
    clickFreeTiles: TW * TH - count(tileBlocked),
    clickReachableTiles: count(tileReach),
    clickComponents: tileComps.comps.length,
    enclosedVisualPockets: visualPockets.length,
    enclosedVisualPocketArea: +visualPocketArea.toFixed(2),
    invisibleButWalkableTiles: invisibleButWalkable.length,
    clickFreeNotStandableTiles: clickFreeNotStandable.length,
    closedThroughGaps: closedThrough.length,
    closedFurnitureAisles: closedAisle.length,
    tightGaps: tightGaps.length,
    tightGapsNoClickTile: tightNoClick.length,
  },
  zones: zoneStats, doors, gaps, libraryGaps: libGaps,
  fineIslands, tileIslands, visualPockets, clickFrontier,
  invisibleButWalkable, clickFreeNotStandable,
  interactables, seats, fails, pass: fails.length === 0,
};

mkdirSync(opt.out, { recursive: true });
writeFileSync(join(opt.out, 'audit.txt'), L.join('\n') + '\n');
writeFileSync(join(opt.out, 'audit.json'), JSON.stringify(report, null, 1) + '\n');
writeFileSync(join(opt.out, 'map.svg'), svgMap([0, 0, MAP_W, MAP_H], 'Nestwork path audit - full map') + '\n');
const libZone = zones.get(8);
if (libZone) writeFileSync(join(opt.out, 'library.svg'), svgMap([libZone.x - 1.5, 0, libZone.x + libZone.w + 1.5, libZone.y + libZone.h + 1], 'Nestwork path audit - library') + '\n');

if (!opt.quiet) {
  console.log(L.slice(0, L.indexOf('== zones (manual area / click tiles) ==')).join('\n'));
  console.log('== verdict ==');
  if (fails.length) { console.log(`FAIL (${fails.length})`); for (const f of fails) console.log('  - ' + f); }
  else console.log('PASS');
  console.log(`full report: ${join(opt.out, 'audit.txt')}`);
  console.log(`json:        ${join(opt.out, 'audit.json')}`);
  console.log(`maps:        ${join(opt.out, 'map.svg')} ${join(opt.out, 'library.svg')}`);
}
process.exit(opt.fail && fails.length ? 1 : 0);
