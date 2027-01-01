// Nestwork map editor: edits the same object list the Blood core plays
// (type, x, y, w, h, solid, interact). Draft/publish go to the room
// Durable Object; publishing makes every player load the edited map.
"use strict";
const TYPES = {0:"Wall",1:"Desk",2:"Chair (seat)",3:"Plant",4:"Sofa / armchair (seat)",5:"Table",6:"Whiteboard",7:"Notice board",8:"Coffee machine",9:"Rug",10:"Bookshelf",11:"Lamp",12:"Counter",14:"Stool (seat)",15:"Partition / planter wall",16:"Doorway / passage",17:"Tree",18:"Pond",19:"Bench (seat)",20:"Arcade",21:"Game table",22:"Piano",23:"Fountain",24:"Window",25:"Fireplace",26:"Beanbag (seat)",27:"Ping pong",28:"Umbrella",29:"Flowerbed",30:"Task board",31:"Calendar",32:"Large plant",33:"Round rug",34:"Path stone"};
const COLORS = {0:"#8a8f98",15:"#7fb5ad",16:"#ffd166",9:"#b8577a",33:"#b8577a",18:"#4aa3c7",24:"#a8d8ef",3:"#3e9e6a",17:"#2f8a58",29:"#57b57e",32:"#357f52",4:"#e07856",2:"#f4b942",14:"#f4b942",19:"#c98d54",26:"#e8a2c0",1:"#a9713d",5:"#c98d54",10:"#8a5f38",25:"#c94f43",6:"#eef4f2",7:"#e7dcc4",30:"#bfe3cf",31:"#f7dc8f"};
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
  status(`${objects.length} components · ${j.published? "published map live" : "default map (nothing published)"}${j.draft? " · draft saved":""}`);
  fit(); refresh();
}
$("loginForm").onsubmit = async (e)=>{
  e.preventDefault();
  const r = await fetch("/api/edit-map/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password:$("pw").value})});
  if(!r.ok){ $("loginErr").textContent="Wrong password."; return; }
  $("loginErr").textContent=""; load();
};
$("logout").onclick=async()=>{ await fetch("/api/edit-map/logout",{method:"POST"}); location.reload(); };

function draw(){
  const r = cv.getBoundingClientRect(), dpr = Math.min(2, devicePixelRatio||1);
  cv.width = r.width*dpr; cv.height = r.height*dpr;
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.fillStyle="#101318"; ctx.fillRect(0,0,r.width,r.height);
  const X=(x)=>(x-cam.x)*cam.scale+r.width/2, Y=(y)=>(y-cam.y)*cam.scale+r.height/2;
  for(const [id,x,y,w,h,name] of ZONES){
    ctx.fillStyle = id===7? "#1c2027" : `hsl(${(id*47)%360} 30% 22%)`;
    ctx.fillRect(X(x),Y(y),w*cam.scale,h*cam.scale);
    ctx.strokeStyle="rgba(255,255,255,.14)"; ctx.strokeRect(X(x),Y(y),w*cam.scale,h*cam.scale);
    if(id!==7){ ctx.fillStyle="rgba(255,255,255,.75)"; ctx.font="11px system-ui"; ctx.fillText(name,X(x)+5,Y(y)+15); }
  }
  ctx.strokeStyle="rgba(255,255,255,.05)"; ctx.beginPath();
  for(let gx=0;gx<=64;gx++){ctx.moveTo(X(gx),Y(0));ctx.lineTo(X(gx),Y(50));}
  for(let gy=0;gy<=50;gy++){ctx.moveTo(X(0),Y(gy));ctx.lineTo(X(64),Y(gy));}
  ctx.stroke();
  objects.forEach((o,i)=>{
    if(!visible(o)) return;
    ctx.fillStyle = o.color || COLORS[o.type] || "#9aa3ae";
    ctx.globalAlpha = o.solid? .92 : .55;
    ctx.fillRect(X(o.x),Y(o.y),Math.max(2,o.w*cam.scale),Math.max(2,o.h*cam.scale));
    ctx.globalAlpha=1;
    ctx.strokeStyle = i===sel? "#ffd166" : "rgba(0,0,0,.45)";
    ctx.lineWidth = i===sel? 2.5 : 1;
    ctx.strokeRect(X(o.x),Y(o.y),Math.max(2,o.w*cam.scale),Math.max(2,o.h*cam.scale));
    if(i===sel){ // resize handle
      ctx.fillStyle="#ffd166";
      ctx.fillRect(X(o.x+o.w)-6,Y(o.y+o.h)-6,12,12);
    }
  });
  // spawn marker
  ctx.fillStyle="#7ee0c8"; ctx.beginPath(); ctx.arc(X(12),Y(45.2),5,0,7); ctx.fill();
  ctx.fillStyle="#fff"; ctx.font="11px system-ui"; ctx.fillText("spawn",X(12)+8,Y(45.2)+4);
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
for(const [t,name] of Object.entries(TYPES)){
  const b=document.createElement("button"); b.textContent=name;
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
    if(p.x>=o.x&&p.x<=o.x+o.w&&p.y>=o.y&&p.y<=o.y+o.h&&o.w*o.h<bestArea){best=i;bestArea=o.w*o.h;} });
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
load().catch((e)=>status("Load failed: "+e.message));
