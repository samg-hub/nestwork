// Nestwork map editor: edits the same object list the Blood core plays
// (type, x, y, w, h, solid, interact). Draft/publish go to the room
// Durable Object; publishing makes every player load the edited map.
// Every component is drawn with its REAL in-game picture: the same
// procedural atlas (gl/atlas.js) and the same sprite resolution
// (gl/map-art.js) the game renderer uses — no schematic boxes.
import { buildAtlas } from "./gl/atlas.js";
import { MAP_W, MAP_H, ZONE_STYLE, FLOOR_RECT, FLAT_TYPES, DECOR,
  buildZoneGrid, floorTile, componentQuads, typeThumbName,
  typesWithoutArt } from "./gl/map-art.js";
const TYPES = {0:"Wall",1:"Desk",2:"Chair (seat)",3:"Plant",4:"Sofa / armchair (seat)",5:"Table",6:"Whiteboard",7:"Notice board",8:"Coffee machine",9:"Rug",10:"Bookshelf",11:"Lamp",12:"Counter",14:"Stool (seat)",15:"Partition / planter wall",16:"Doorway / passage",17:"Tree",18:"Pond",19:"Bench (seat)",20:"Arcade",21:"Game table",22:"Piano",23:"Fountain",24:"Window",25:"Fireplace",26:"Beanbag (seat)",27:"Ping pong",28:"Umbrella",29:"Flowerbed",30:"Task board",31:"Calendar",32:"Large plant",33:"Round rug",34:"Path stone"};
const ZONES = [[7,0,0,64,50,"Hallway"],[0,1,29,24,20,"Lobby"],[10,26,29,22,20,"Terrace"],[9,1,13,14,15,"Game room"],[13,16,13,20,14,"Lounge"],[2,37,13,12,14,"Cafe"],[8,15,1,14,11,"Library"],[5,30,1,18,11,"Open workspace"],[3,1,1,6,7,"Focus A"],[4,8,1,6,7,"Focus B"],[1,49,1,14,11,"Meeting"],[11,49,13,14,14,"Studio"],[12,49,29,14,20,"Focus C"],[6,41,21,8,6,"Cafe nook"]];
const LAYERS = {Walls:[0,15,24],Doors:[16],Furniture:[1,2,4,5,8,10,11,12,14,19,20,21,22,25,26,27,28],Plants:[3,17,29,32],Boards:[6,7,30,31],Floor:[9,16,18,23,33,34]};
const $ = (id) => document.getElementById(id);
let objects = [], sel = -1, undoStack = [], redoStack = [];
let cam = {x:32, y:25, scale:14};
let hiddenLayers = new Set();
const cv = $("cv"), ctx = cv.getContext("2d");
const status = (t) => { $("status").textContent = t; };

function layerOf(o){ for (const [k,v] of Object.entries(LAYERS)) if (v.includes(o.type)) return k; return "Furniture"; }
function visible(o){ return !hiddenLayers.has(layerOf(o)); }
function snapshot(){ undoStack.push(JSON.stringify(objects)); if (undoStack.length>80) undoStack.shift(); redoStack=[]; }
function restore(json){ objects = JSON.parse(json); sel=-1; refresh(); }
$("undo").onclick=()=>{ if(!undoStack.length)return; redoStack.push(JSON.stringify(objects)); restore(undoStack.pop()); };
$("redo").onclick=()=>{ if(!redoStack.length)return; undoStack.push(JSON.stringify(objects)); restore(redoStack.pop()); };

async function defaultObjects(){
  const resp = await fetch("hamneshin.wasm"); const bytes = await resp.arrayBuffer();
  const mod = await WebAssembly.compile(bytes); const imports={};
  for (const imp of WebAssembly.Module.imports(mod)) { imports[imp.module] ??= {}; if (imp.kind==="function") imports[imp.module][imp.name]=()=>0; }
  const inst = await WebAssembly.instantiate(mod, imports); const ex = inst.exports;
  if (ex.__wasm_call_ctors) try{ex.__wasm_call_ctors();}catch(_){}
  const ptr = ex.blood_alloc ? ex.blood_alloc(16384*4,16)>>>0 : 1024;
  const n = ex.office_objects(ptr,16384)|0;
  const v = new Float32Array(ex.memory.buffer, ptr, n*7); const out=[];
  for(let i=0;i<n;i++){const o=i*7;out.push({type:v[o]|0,x:+v[o+1].toFixed(2),y:+v[o+2].toFixed(2),w:+v[o+3].toFixed(2),h:+v[o+4].toFixed(2),solid:v[o+5]|0,interact:v[o+6]|0});}
  return out;
}
async function load(){
  const st = await fetch("/api/edit-map/state",{cache:"no-store"});
  if (st.status===401){ $("login").style.display="flex"; return; }
  $("login").style.display="none";
  const j = await st.json();
  objects = j.draft?.objects || j.published?.objects || await defaultObjects();
  status(`${objects.length} components, all shown with real in-game art` +
    (missingTypes.length? ` (no art for type ${missingTypes.join(", ")})` : "") +
    ` · ${j.published? "published map live" : "default map (nothing published)"}${j.draft? " · draft saved":""}`);
  fit(); refresh();
}
$("loginForm").onsubmit = async (e)=>{
  e.preventDefault();
  const r = await fetch("/api/edit-map/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password:$("pw").value})});
  if(!r.ok){ $("loginErr").textContent="Wrong password."; return; }
  $("loginErr").textContent=""; load();
};
$("logout").onclick=async()=>{ await fetch("/api/edit-map/logout",{method:"POST"}); location.reload(); };

// ---- real-art rendering (same atlas + resolution as the game) ----
let atlas = null, zoneGrid = null, missingTypes = [];
const spriteCache = new Map();
function initArt() {
  if (atlas) return true;
  try {
    atlas = buildAtlas();
    zoneGrid = buildZoneGrid(ZONES.map(([id, x, y, w, h]) => ({ id, x, y, w, h })));
    missingTypes = typesWithoutArt(Object.keys(TYPES).map(Number), atlas.regions);
    return true;
  } catch (e) {
    status("Art atlas failed to build: " + e.message);
    return false;
  }
}
// Extract (and optionally tint-multiply) an atlas region to a cached
// canvas. uv optionally selects a sub-window [u0,v0,u1,v1].
function spriteCanvas(name, tint, uv) {
  const reg = atlas.regions[name];
  if (!reg) return null;
  const t = tint || [1, 1, 1];
  const key = name + "|" + t.map((v) => Math.round(v * 50)).join(",") +
    (uv ? "|" + uv.map((v) => Math.round(v * 4096)).join(",") : "");
  let c = spriteCache.get(key);
  if (c) return c;
  const S = atlas.size;
  const u0 = uv ? uv[0] : reg.u0, v0 = uv ? uv[1] : reg.v0;
  const u1 = uv ? uv[2] : reg.u1, v1 = uv ? uv[3] : reg.v1;
  const sx = u0 * S, sy = v0 * S, sw = Math.max(1, (u1 - u0) * S), sh = Math.max(1, (v1 - v0) * S);
  c = document.createElement("canvas");
  c.width = Math.ceil(sw); c.height = Math.ceil(sh);
  const g = c.getContext("2d");
  g.drawImage(atlas.canvas, sx, sy, sw, sh, 0, 0, c.width, c.height);
  if (Math.abs(t[0] - 1) > 0.01 || Math.abs(t[1] - 1) > 0.01 || Math.abs(t[2] - 1) > 0.01) {
    g.globalCompositeOperation = "multiply";
    g.fillStyle = `rgb(${Math.min(255, t[0] * 255) | 0},${Math.min(255, t[1] * 255) | 0},${Math.min(255, t[2] * 255) | 0})`;
    g.fillRect(0, 0, c.width, c.height);
    g.globalCompositeOperation = "destination-in";
    g.drawImage(atlas.canvas, sx, sy, sw, sh, 0, 0, c.width, c.height);
    g.globalCompositeOperation = "source-over";
  }
  spriteCache.set(key, c);
  return c;
}
function drawQuad(q, c = ctx) {
  const img = spriteCanvas(q.name, q.tint);
  if (!img) return;
  c.save();
  c.globalAlpha = q.alpha == null ? 1 : q.alpha;
  c.translate(q.x + q.w / 2, q.y + q.h);
  if (q.rot) c.rotate(q.rot);
  if (q.flip) c.scale(-1, 1);
  c.drawImage(img, -q.w / 2, -q.h, q.w, q.h);
  c.restore();
}
let lastDrawMs = 0, lastRealCount = 0;
const sceneCaches = new Map(); // pxPerTile -> {canvas,key}
let resolvedCache = null, resolvedKey = "";
const floorImgCache = new Map();
// Render floors + every component's real picture into context c
// (world-tile transform already set). view bounds cull off-screen work.
function renderWorld(c, viewL, viewT, viewR, viewB) {
  const inView = (x, y, w, h, m = 0) => x + w > viewL - m && x < viewR + m && y + h > viewT - m && y < viewB + m;
  // map base, like the game
  c.fillStyle = "rgba(0,0,0,.42)";
  c.beginPath(); c.roundRect(-0.85, -0.35, MAP_W + 1.7, MAP_H + 1.55, 0.5); c.fill();
  c.fillStyle = "#6b5636";
  c.beginPath(); c.roundRect(-0.20, -0.24, MAP_W + 0.40, MAP_H + 0.48, 0.35); c.fill();
  // real room floors, tile by tile (same sprites/tints as the game)
  const x0 = Math.max(0, Math.floor(viewL)), x1 = Math.min(MAP_W - 1, Math.ceil(viewR));
  const y0 = Math.max(0, Math.floor(viewT)), y1 = Math.min(MAP_H - 1, Math.ceil(viewB));
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
    let img = floorImgCache.get(tx + ty * MAP_W);
    if (!img) {
      const ft = floorTile(zoneGrid, tx, ty, atlas.regions);
      // cache by zone+span position (hash brightness variation is <2%)
      img = spriteCanvas(ft.reg.name, ZONE_STYLE[ft.zid].tint, ft.uv);
      floorImgCache.set(tx + ty * MAP_W, img);
    }
    if (img) c.drawImage(img, tx, ty, 1.012, 1.012);
  }
  // zone inlay borders (as in game)
  for (const [id, zx, zy, zw, zh] of ZONES) {
    if (id === 7) continue;
    const fr = FLOOR_RECT[id];
    const fx = fr ? fr[0] : zx, fy = fr ? fr[1] : zy;
    const fw = fr ? fr[2] : zw, fh = fr ? fr[3] : zh;
    const ic = ZONE_STYLE[id].inlay;
    c.strokeStyle = `rgba(${(ic[0] * 255) | 0},${(ic[1] * 255) | 0},${(ic[2] * 255) | 0},.42)`;
    c.lineWidth = 0.07;
    c.strokeRect(fx + 0.55, fy + 0.55, fw - 1.10, fh - 1.10);
  }
  // resolve every visible component to its real quads once
  const rKey = JSON.stringify(objects) + "|" + [...hiddenLayers].join(",");
  if (!resolvedCache || resolvedKey !== rKey) {
    resolvedCache = objects.map((o, i) => visible(o)
      ? { o, i, quads: componentQuads(o, objects, atlas.regions, zoneGrid) } : null);
    resolvedKey = rKey;
  }
  const resolved = resolvedCache.map((e) =>
    e && inView(e.o.x, e.o.y - 2, e.o.w, e.o.h + 2, 1) ? e : null);
  lastRealCount = resolved.filter((e) => e && e.quads.length).length;
  // flat components first (rugs, doorways, pond, round rug, path)
  for (const e of resolved) {
    if (!e || !FLAT_TYPES[e.o.type]) continue;
    if (e.o.type === 9) { // rug shadow, as in game
      c.fillStyle = "rgba(20,12,10,.28)";
      c.beginPath(); c.roundRect(e.o.x - 0.04, e.o.y + 0.05, e.o.w + 0.08, e.o.h, 0.12); c.fill();
    }
    e.quads.forEach((q)=>drawQuad(q,c));
    if (e.o.type === 18) { // koi swimming in the pond, as in game
      for (let k = 0; k < 4; k++) {
        const img = spriteCanvas("koi" + k + "a");
        if (!img) continue;
        c.save();
        c.translate(e.o.x + e.o.w * (0.28 + 0.16 * k), e.o.y + e.o.h * (0.35 + 0.14 * (k % 3)));
        c.rotate(0.5 * k - 0.6);
        c.globalAlpha = 0.92;
        c.drawImage(img, -0.42, -0.24, 0.84, 0.48);
        c.restore();
      }
    }
  }
  // soft shadows under upright components
  const shadowImg = spriteCanvas("disc", [0.16, 0.11, 0.07]);
  for (const e of resolved) {
    if (!e || FLAT_TYPES[e.o.type] || e.o.type === 0) continue;
    if ([6, 7, 24, 30, 31].includes(e.o.type)) continue;
    c.save(); c.globalAlpha = 0.30;
    c.drawImage(shadowImg, e.o.x - e.o.w * 0.06, e.o.y + e.o.h - Math.min(e.o.h, 1) * 0.42,
      e.o.w * 1.12, Math.min(e.o.h, 1.1) * 0.62);
    c.restore();
  }
  // Y-sorted upright pass: walls + furniture, exactly like the game
  const upright = resolved.filter((e) => e && !FLAT_TYPES[e.o.type])
    .sort((a, b) => (a.o.y + a.o.h) - (b.o.y + b.o.h));
  for (const e of upright) {
    if (!e.quads.length) { // unknown type: only fallback, clearly marked
      c.fillStyle = "rgba(255,90,90,.35)";
      c.fillRect(e.o.x, e.o.y, e.o.w, e.o.h);
      c.strokeStyle = "#ff5a5a"; c.lineWidth = 2 / cam.scale;
      c.strokeRect(e.o.x, e.o.y, e.o.w, e.o.h);
      c.fillStyle = "#fff"; c.font = `${11 / cam.scale}px system-ui`;
      c.fillText("type " + e.o.type, e.o.x + 0.05, e.o.y + 14 / cam.scale);
      continue;
    }
    if (e.o.type === 11 || e.o.type === 25) { // lamp / fire glow
      const q = e.quads[0];
      const glow = spriteCanvas("disc", e.o.type === 11 ? [1, 0.78, 0.42] : [1, 0.56, 0.26]);
      c.save(); c.globalAlpha = 0.20;
      c.drawImage(glow, q.x - q.w * 0.6, q.y - q.h * 0.25, q.w * 2.2, q.h * 1.1);
      c.restore();
    }
    e.quads.forEach((q)=>drawQuad(q,c));
  }
  // wall clocks (decor, live hands like the game)
  for (const [name, dx, dy, dw, dh] of DECOR) {
    if (!inView(dx, dy, dw, dh, 1)) continue;
    const onWall = objects.some((o) => (o.type === 0 || o.type === 15)
      && dx + dw > o.x - 0.6 && dx < o.x + o.w + 0.6
      && dy + dh > o.y - 0.6 && dy < o.y + o.h + 0.6);
    if (!onWall) continue;
    drawQuad({ name, x: dx, y: dy, w: dw, h: dh, alpha: 0.98 }, c);
    if (name === "wall_clock") {
      const now = new Date(), cx = dx + dw / 2, cy = dy + dh / 2, rad = dw * 0.40;
      const hand = (ang, len, wdt, col) => {
        c.strokeStyle = col; c.lineWidth = wdt; c.lineCap = "round";
        c.beginPath(); c.moveTo(cx, cy);
        c.lineTo(cx + Math.sin(ang) * len, cy - Math.cos(ang) * len); c.stroke();
      };
      hand(((now.getHours() % 12) + now.getMinutes() / 60) / 12 * Math.PI * 2, rad * 0.55, 0.055, "#3a3f4a");
      hand((now.getMinutes() + now.getSeconds() / 60) / 60 * Math.PI * 2, rad * 0.82, 0.04, "#3a3f4a");
      hand(now.getSeconds() / 60 * Math.PI * 2, rad * 0.9, 0.018, "#c94f43");
    }
  }
}
function draw() {
  const t0 = performance.now();
  const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio || 1);
  if (cv.width !== Math.round(r.width * dpr) || cv.height !== Math.round(r.height * dpr)) {
    cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#101318"; ctx.fillRect(0, 0, r.width, r.height);
  if (!initArt()) return;
  // world transform: 1 unit = 1 tile
  ctx.setTransform(dpr * cam.scale, 0, 0, dpr * cam.scale,
    dpr * (r.width / 2 - cam.x * cam.scale), dpr * (r.height / 2 - cam.y * cam.scale));
  ctx.imageSmoothingEnabled = true;
  const viewL = cam.x - r.width / 2 / cam.scale, viewR = cam.x + r.width / 2 / cam.scale;
  const viewT = cam.y - r.height / 2 / cam.scale, viewB = cam.y + r.height / 2 / cam.scale;
  const inView = (x, y, w, h, m = 0) => x + w > viewL - m && x < viewR + m && y + h > viewT - m && y < viewB + m;
  const x0 = Math.max(0, Math.floor(viewL)), x1 = Math.min(MAP_W - 1, Math.ceil(viewR));
  const y0 = Math.max(0, Math.floor(viewT)), y1 = Math.min(MAP_H - 1, Math.ceil(viewB));
  // Pan/zoom at overview scales blits a cached full-map render
  // (24px/tile); zoomed-in or while dragging a component, render the
  // visible region directly from the atlas for full sharpness.
  const dragging = typeof drag !== "undefined" && drag && (drag.mode === "move" || drag.mode === "resize");
  if (cam.scale <= 52 && !dragging) {
    const key = JSON.stringify(objects) + "|" + [...hiddenLayers].join(",");
    const px = cam.scale <= 30 ? 24 : 40;
    let entry = sceneCaches.get(px);
    if (!entry || entry.key !== key) {
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil((MAP_W + 1.8) * px);
      canvas.height = Math.ceil((MAP_H + 1.6) * px);
      const g = canvas.getContext("2d");
      g.setTransform(px, 0, 0, px, 0.9 * px, 0.4 * px);
      g.imageSmoothingEnabled = true;
      renderWorld(g, -1, -1, MAP_W + 1, MAP_H + 1);
      entry = { canvas, key };
      sceneCaches.set(px, entry);
    }
    ctx.drawImage(entry.canvas, -0.9, -0.4, MAP_W + 1.8, MAP_H + 1.6);
  } else {
    renderWorld(ctx, viewL, viewT, viewR, viewB);
  }
  // faint grid + room labels (editor overlay, kept subtle)
  if (cam.scale > 20) {
    ctx.strokeStyle = "rgba(255,255,255,.06)"; ctx.lineWidth = 1 / cam.scale;
    ctx.beginPath();
    for (let gx = Math.max(0, x0); gx <= x1 + 1; gx++) { ctx.moveTo(gx, Math.max(0, y0)); ctx.lineTo(gx, Math.min(MAP_H, y1 + 1)); }
    for (let gy = Math.max(0, y0); gy <= y1 + 1; gy++) { ctx.moveTo(Math.max(0, x0), gy); ctx.lineTo(Math.min(MAP_W, x1 + 1), gy); }
    ctx.stroke();
  }
  if (cam.scale < 42) {
    ctx.font = `600 ${11 / cam.scale}px system-ui`;
    for (const [id, zx, zy, zw, zh, name] of ZONES) {
      if (id === 7 || !inView(zx, zy, zw, zh)) continue;
      const tw = ctx.measureText(name).width;
      ctx.fillStyle = "rgba(16,19,24,.55)";
      ctx.beginPath(); ctx.roundRect(zx + 0.18, zy + 0.18, tw + 14 / cam.scale, 18 / cam.scale, 6 / cam.scale); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,.92)";
      ctx.fillText(name, zx + 0.18 + 7 / cam.scale, zy + 0.18 + 13 / cam.scale);
    }
  }
  // spawn marker
  ctx.fillStyle = "#7ee0c8";
  ctx.beginPath(); ctx.arc(12, 45.2, 5 / cam.scale, 0, 7); ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,.5)"; ctx.lineWidth = 1.5 / cam.scale; ctx.stroke();
  // selection overlay: outline + handle only, picture stays visible
  const so = objects[sel];
  if (so) {
    ctx.strokeStyle = "#ffd166"; ctx.lineWidth = 2.5 / cam.scale;
    ctx.setLineDash([7 / cam.scale, 5 / cam.scale]);
    ctx.strokeRect(so.x, so.y, so.w, so.h);
    ctx.setLineDash([]);
    ctx.fillStyle = "#ffd166";
    const hs = 12 / cam.scale;
    ctx.fillRect(so.x + so.w - hs / 2, so.y + so.h - hs / 2, hs, hs);
    ctx.strokeStyle = "rgba(0,0,0,.55)"; ctx.lineWidth = 1.5 / cam.scale;
    ctx.strokeRect(so.x + so.w - hs / 2, so.y + so.h - hs / 2, hs, hs);
    const label = `#${sel} ${TYPES[so.type] || so.type}`;
    ctx.font = `600 ${11 / cam.scale}px system-ui`;
    const tw = ctx.measureText(label).width;
    ctx.fillStyle = "rgba(16,19,24,.78)";
    ctx.beginPath(); ctx.roundRect(so.x, so.y - 22 / cam.scale, tw + 14 / cam.scale, 18 / cam.scale, 6 / cam.scale); ctx.fill();
    ctx.fillStyle = "#ffd166";
    ctx.fillText(label, so.x + 7 / cam.scale, so.y - 9 / cam.scale);
  }
  lastDrawMs = performance.now() - t0;
}
function fit(){ const r=cv.getBoundingClientRect(); cam={x:32,y:25,scale:Math.max(4,Math.min(r.width/66,r.height/52))}; draw(); }
$("zfit").onclick=fit;
$("zin").onclick=()=>{cam.scale*=1.25;draw();};
$("zout").onclick=()=>{cam.scale/=1.25;draw();};
addEventListener("resize",draw);

function refresh(){ draw(); renderList(); renderProps(); validate(); }
function renderList(){
  const q=$("search").value.toLowerCase(); const el=$("list"); el.innerHTML="";
  objects.forEach((o,i)=>{
    const label=`#${i} ${TYPES[o.type]||o.type} @ ${o.x.toFixed(1)},${o.y.toFixed(1)} ${o.w.toFixed(1)}×${o.h.toFixed(1)}`;
    if(q && !label.toLowerCase().includes(q)) return;
    const d=document.createElement("div"); d.textContent=label; if(i===sel)d.className="sel";
    d.onclick=()=>{sel=i;cam.x=o.x+o.w/2;cam.y=o.y+o.h/2;refresh();};
    el.appendChild(d);
  });
}
$("search").oninput=renderList;
function renderProps(){
  const o=objects[sel]; const dis=!o;
  for(const id of ["pType","pX","pY","pW","pH","pInteract","pSolid","pFlip","pColor","rotate","dup","del"]) $(id).disabled=dis;
  if(!o) return;
  $("pType").value=o.type; $("pX").value=o.x; $("pY").value=o.y; $("pW").value=o.w; $("pH").value=o.h;
  $("pInteract").value=o.interact||0; $("pSolid").checked=!!o.solid; $("pFlip").checked=!!o.flip;
  if(o.color) $("pColor").value=o.color;
}
for(const [id,key,num] of [["pType","type",1],["pX","x",1],["pY","y",1],["pW","w",1],["pH","h",1],["pInteract","interact",1]]){
  $(id).onchange=()=>{ const o=objects[sel]; if(!o)return; snapshot(); o[key]=Number($(id).value); refresh(); };
}
$("pSolid").onchange=()=>{const o=objects[sel];if(o){snapshot();o.solid=$("pSolid").checked?1:0;refresh();}};
$("pFlip").onchange=()=>{const o=objects[sel];if(o){snapshot();o.flip=$("pFlip").checked?1:0;refresh();}};
$("pColor").onchange=()=>{const o=objects[sel];if(o){snapshot();o.color=$("pColor").value;refresh();}};
$("rotate").onclick=()=>{const o=objects[sel];if(!o)return;snapshot();[o.w,o.h]=[o.h,o.w];refresh();};
$("dup").onclick=()=>{const o=objects[sel];if(!o)return;snapshot();objects.push({...o,x:o.x+1,y:o.y+1});sel=objects.length-1;refresh();};
$("del").onclick=()=>{if(sel<0)return;snapshot();objects.splice(sel,1);sel=-1;refresh();};
addEventListener("keydown",(e)=>{
  if(e.target.matches("input,select,textarea"))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="z"){e.preventDefault();e.shiftKey?$("redo").click():$("undo").click();}
  if((e.key==="Delete"||e.key==="Backspace")&&sel>=0)$("del").click();
  if(e.key.toLowerCase()==="r"&&sel>=0)$("rotate").click();
});

// palette + type select + layers
initArt();
for(const [t,name] of Object.entries(TYPES)){
  const b=document.createElement("button"); b.className="palBtn"; b.title=name;
  const thumb=document.createElement("canvas"); thumb.width=96; thumb.height=64; thumb.className="palThumb";
  const tg=thumb.getContext("2d");
  if(atlas){
    if(+t===16){ // doorway: opening in a wall over real floor
      const fl=spriteCanvas("floor_wood"), wl=spriteCanvas("wall_front"), mat=spriteCanvas("door_mat");
      if(fl)tg.drawImage(fl,0,26,96,38);
      if(wl){tg.drawImage(wl,0,6,30,34);tg.drawImage(wl,66,6,30,34);}
      if(mat)tg.drawImage(mat,26,30,44,30);
    } else if(+t===0){ // wall: top cap + front face composite, as in game
      const top=spriteCanvas("wall_top"), front=spriteCanvas("wall_front");
      if(top)tg.drawImage(top,4,8,88,16);
      if(front)tg.drawImage(front,4,24,88,36);
    } else {
      const sname=typeThumbName(+t,atlas.regions);
      const img=sname&&spriteCanvas(sname);
      if(img){ const sc=Math.min(88/img.width,56/img.height);
        tg.drawImage(img,(96-img.width*sc)/2,(64-img.height*sc)/2,img.width*sc,img.height*sc); }
      else { tg.fillStyle="#ff5a5a"; tg.font="11px system-ui"; tg.fillText("no art",30,36); }
    }
  }
  const lab=document.createElement("span"); lab.textContent=name;
  b.append(thumb,lab);
  b.onclick=()=>{ snapshot();
    const size={0:[4,.4],15:[4,.4],16:[4.2,1],9:[4,3],33:[3,3],18:[7,4],4:[3,1.1],1:[2.2,1],5:[2.4,1.6],10:[2.4,.7],24:[2.6,.5],25:[2.6,.6],6:[3.8,.35],29:[4,.8]}[t]||[1,1];
    objects.push({type:+t,x:Math.round(cam.x-size[0]/2),y:Math.round(cam.y-size[1]/2),w:size[0],h:size[1],solid:[9,16,18,24,33,34].includes(+t)?0:1,interact:0});
    sel=objects.length-1; refresh(); };
  $("palette").appendChild(b);
  const opt=document.createElement("option"); opt.value=t; opt.textContent=name; $("pType").appendChild(opt);
}
for(const name of Object.keys(LAYERS)){
  const l=document.createElement("label"); l.className="chk";
  l.innerHTML=`<input type="checkbox" checked> ${name}`;
  l.querySelector("input").onchange=(e)=>{ e.target.checked?hiddenLayers.delete(name):hiddenLayers.add(name); draw(); };
  $("layers").appendChild(l);
}

// pointer: select / drag / resize / pan / pinch-zoom
let drag=null; const pointers=new Map();
function toMap(e){ const r=cv.getBoundingClientRect();
  return {x:(e.clientX-r.left-r.width/2)/cam.scale+cam.x, y:(e.clientY-r.top-r.height/2)/cam.scale+cam.y}; }
function hit(p){
  let best=-1,bestArea=1e9;
  objects.forEach((o,i)=>{ if(!visible(o))return;
    let bx=o.x,by=o.y,bw=o.w,bh=o.h;
    if(atlas){ // clicking the visible picture selects it, not just its rect
      const quads=componentQuads(o,objects,atlas.regions,zoneGrid);
      for(const q of quads){ bx=Math.min(bx,q.x); by=Math.min(by,q.y);
        bw=Math.max(bx+bw,q.x+q.w)-bx; bh=Math.max(by+bh,q.y+q.h)-by; }
    }
    if(p.x>=bx&&p.x<=bx+bw&&p.y>=by&&p.y<=by+bh&&bw*bh<bestArea){best=i;bestArea=bw*bh;} });
  return best;
}
cv.addEventListener("pointerdown",(e)=>{
  cv.setPointerCapture(e.pointerId); pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  const p=toMap(e); const o=objects[sel];
  if(o && Math.abs(p.x-(o.x+o.w))<10/cam.scale && Math.abs(p.y-(o.y+o.h))<10/cam.scale){
    snapshot(); drag={mode:"resize",start:p,orig:{...o}}; return;
  }
  const i=hit(p);
  if(i>=0){ sel=i; snapshot(); drag={mode:"move",start:p,orig:{...objects[i]}}; }
  else { sel=-1; drag={mode:"pan",start:{x:e.clientX,y:e.clientY},cam:{...cam}}; }
  refresh();
});
cv.addEventListener("pointermove",(e)=>{
  if(pointers.has(e.pointerId)) pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===2){ const [a,b]=[...pointers.values()];
    const d=Math.hypot(a.x-b.x,a.y-b.y);
    if(drag?.pinch) cam.scale=Math.max(3,Math.min(80,drag.scale0*d/drag.pinch));
    else drag={mode:"pinch",pinch:d,scale0:cam.scale};
    draw(); return; }
  if(!drag) return;
  const p=toMap(e), snapOn=$("snap").checked, q=(v)=>snapOn?Math.round(v*2)/2:Math.round(v*20)/20;
  if(drag.mode==="move"){ const o=objects[sel];
    o.x=q(drag.orig.x+p.x-drag.start.x); o.y=q(drag.orig.y+p.y-drag.start.y); }
  else if(drag.mode==="resize"){ const o=objects[sel];
    o.w=Math.max(.2,q(drag.orig.w+p.x-drag.start.x)); o.h=Math.max(.2,q(drag.orig.h+p.y-drag.start.y)); }
  else if(drag.mode==="pan"){ cam.x=drag.cam.x-(e.clientX-drag.start.x)/cam.scale;
    cam.y=drag.cam.y-(e.clientY-drag.start.y)/cam.scale; }
  draw(); renderProps();
});
const endPointer=(e)=>{ pointers.delete(e.pointerId); if(drag&&drag.mode!=="pan")refresh(); drag=null; };
cv.addEventListener("pointerup",endPointer); cv.addEventListener("pointercancel",endPointer);
cv.addEventListener("wheel",(e)=>{ e.preventDefault();
  cam.scale=Math.max(3,Math.min(80,cam.scale*(e.deltaY<0?1.12:0.89))); draw(); },{passive:false});

// walkability validation (player radius 0.32, same rule as the game)
function validate(){
  const R=.32, blocked=new Uint8Array(64*50);
  for(let gy=0;gy<50;gy++)for(let gx=0;gx<64;gx++){
    const px=gx+.5,py=gy+.5;
    blocked[gy*64+gx]=objects.some(o=>o.solid&&px>o.x-R&&px<o.x+o.w+R&&py>o.y-R&&py<o.y+o.h+R)?1:0;
  }
  const seen=new Uint8Array(64*50), queue=[45*64+12]; seen[45*64+12]=1;
  while(queue.length){ const c=queue.pop(),cx=c%64,cy=(c/64)|0;
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){ const nx=cx+dx,ny=cy+dy;
      if(nx<0||ny<0||nx>63||ny>49)continue; const n=ny*64+nx;
      if(!seen[n]&&!blocked[n]){seen[n]=1;queue.push(n);} } }
  const warnings=[];
  for(const [id,x,y,w,h,name] of ZONES){ if(id===7)continue;
    const cx=Math.floor(x+w/2),cy=Math.floor(y+h/2);
    let ok=false;
    for(let gy=y;gy<y+h&&!ok;gy++)for(let gx=x;gx<x+w;gx++)if(seen[gy*64+gx]){ok=true;break;}
    if(!ok)warnings.push(`⚠ ${name} is sealed off — no walkable path from spawn.`);
    else if(blocked[cy*64+cx])warnings.push(`⚠ ${name} centre is inside a solid object.`);
  }
  const doors=objects.filter(o=>o.type===16);
  if(!doors.length)warnings.push("⚠ No doorway/passage components on the map.");
  $("warn").textContent=warnings.length?warnings.join("\n"):"✓ Every room is reachable from spawn on foot.";
  return warnings;
}
async function post(path){
  const r=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({objects})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(j.error||r.status);
  return j;
}
$("saveDraft").onclick=async()=>{ try{await post("/api/edit-map/draft");status(`Draft saved (${objects.length} components).`);}catch(e){status("Save failed: "+e.message);} };
$("publish").onclick=async()=>{
  const w=validate();
  if(w.length&&!confirm("Walkability warnings:\n"+w.join("\n")+"\n\nPublish anyway?"))return;
  try{await post("/api/edit-map/publish");status("Published! Every player now loads this map. Reload the office to see it.");}
  catch(e){status("Publish failed: "+e.message);} };
$("revert").onclick=async()=>{
  if(!confirm("Remove the published map and draft, back to the built-in default?"))return;
  await fetch("/api/edit-map/revert",{method:"POST"});
  objects=await defaultObjects(); sel=-1; undoStack=[]; redoStack=[];
  status("Reverted to the default map."); refresh(); };
$("export").onclick=()=>{
  const a=document.createElement("a");
  a.href=URL.createObjectURL(new Blob([JSON.stringify({objects},null,2)],{type:"application/json"}));
  a.download="nestwork-map.json"; a.click(); URL.revokeObjectURL(a.href); };
$("import").onchange=async(e)=>{
  const f=e.target.files[0]; if(!f)return;
  try{ const j=JSON.parse(await f.text()); const arr=Array.isArray(j)?j:j.objects;
    if(!Array.isArray(arr))throw new Error("no objects array");
    snapshot(); objects=arr; sel=-1; status(`Imported ${arr.length} components (not saved yet).`); refresh();
  }catch(err){ status("Import failed: "+err.message); } };
window.__editor={objects:()=>objects,cam:()=>cam,draw,select:(i)=>{sel=i;refresh();},
  setCam:(x,y,scale)=>{cam={x,y,scale};draw();},
  audit:()=>({total:objects.length,missingTypes,
    types:[...new Set(objects.map(o=>o.type))].sort((a,b)=>a-b),
    realInView:lastRealCount,drawMs:+lastDrawMs.toFixed(1),
    spriteNames:objects.map(o=>{const q=componentQuads(o,objects,atlas.regions,zoneGrid);
      return q.length?q.map(x=>x.name).join("+"):null;})})};
load().catch((e)=>status("Load failed: "+e.message));
