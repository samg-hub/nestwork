// Nestwork UX 6-10: navigation and map helpers.
//   6. Quick-travel menu listing every area, one click walks there.
//   7. Back-to-lobby button plus a recent-area breadcrumb trail.
//   8. Interactive minimap: click to walk there, hover shows the area name.
//   9. Edge indicators pointing to off-screen teammates.
//  10. Camera recenter + zoom reset with a live zoom percentage.
// Self-contained: injects its own CSS (ux-nav- prefix), English-only strings,
// defensive throughout (null-safe, silent failures, never blocks joining or
// moving). Preferences persist in localStorage under nestwork-ux-nav-*.
//
// Facts this module relies on (verified in web/app.js + web/blood/main.blood):
// - ctx.S.zones: [{ id, x, y, w, h, private }] on a 64x44 tile map. Zone 7
//   (Hallway) is the remainder rect spanning the whole map, so its walk
//   target is a real corridor point instead of the rect center.
// - goTo(x, y) pathfinds in Blood; a target on furniture resolves to the
//   nearest free cell, so walking to an area center is always safe.
// - The camera always follows the avatar (or a followed peer), so
//   "recenter" = stop following + let the camera glide back.
// - ctx.on("zone", id) fires on area change; ctx.on("tick", scene) fires
//   about 4x/second with scene { x, y, zone, mapW, mapH }.
// - ctx.peers() returns [{ id, name, x, y, avatar, status }]; ctx.me()
//   returns { x, y, zone, mapW, mapH } or null before joining.

const ZONE_NAMES = [
  "Lobby", "Meeting room", "Cafe", "Focus room A", "Focus room B",
  "Open workspace", "Cafe nook", "Hallway", "Library", "Game room",
  "Terrace", "Collaboration studio", "Focus room C", "Lounge",
];
const ZONE_ICONS = [
  "\u{1F3E0}", "\u{1F91D}", "\u2615", "\u{1F3AF}", "\u{1F3AF}",
  "\u{1F4BC}", "\u{1FAD6}", "\u{1F6B6}", "\u{1F4DA}", "\u{1F3AE}",
  "\u{1F33F}", "\u{1F3A8}", "\u{1F3AF}", "\u{1F6CB}\uFE0F",
];
const ZONE_COLORS = [
  "#f2d5a0", "#cdb4db", "#ffc8a2", "#a8dadc", "#a8dadc", "#b7e4c7",
  "#f4acb7", "#e9dfc9", "#d8c3a5", "#b8b8ff", "#a7e8bd", "#a2d2ff",
  "#caf0f8", "#ffd6a5",
];
// Menu order: social hubs first, focus rooms together, hallway last.
const ZONE_ORDER = [0, 5, 1, 8, 2, 6, 13, 9, 10, 11, 3, 4, 12, 7];
// Fallback rects mirroring Blood office_zones, used only until S.zones loads.
const FALLBACK_ZONES = [
  { id: 0, x: 1, y: 29, w: 24, h: 14, private: 0 },
  { id: 1, x: 49, y: 1, w: 14, h: 11, private: 1 },
  { id: 2, x: 37, y: 13, w: 12, h: 14, private: 0 },
  { id: 3, x: 1, y: 1, w: 6, h: 7, private: 1 },
  { id: 4, x: 8, y: 1, w: 6, h: 7, private: 1 },
  { id: 5, x: 30, y: 1, w: 18, h: 11, private: 0 },
  { id: 6, x: 41, y: 21, w: 8, h: 6, private: 1 },
  { id: 7, x: 0, y: 0, w: 64, h: 44, private: 0 },
  { id: 8, x: 15, y: 1, w: 14, h: 11, private: 0 },
  { id: 9, x: 1, y: 13, w: 14, h: 15, private: 0 },
  { id: 10, x: 26, y: 29, w: 22, h: 14, private: 0 },
  { id: 11, x: 49, y: 13, w: 14, h: 14, private: 1 },
  { id: 12, x: 49, y: 29, w: 14, h: 14, private: 1 },
  { id: 13, x: 16, y: 13, w: 20, h: 14, private: 0 },
];
const AVATAR_COLORS = ["#ef6461", "#2a9d8f", "#4361ee", "#8338ec",
  "#ff5d8f", "#f4a259", "#43aa8b", "#3d5a80"];
const STATUS_COLORS = ["#3ecf6e", "#b388ff", "#ff5252"];
const MAP_W = 64, MAP_H = 44;
const ZOOM_MIN = 0.45, ZOOM_MAX = 2.4; // mirrors the wheel-zoom clamp in app.js
const LS = {
  trail: "nestwork-ux-nav-trail",
  edge: "nestwork-ux-nav-edge",
  zoom: "nestwork-ux-nav-zoom",
  last: "nestwork-ux-nav-last",
};

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const finite = (v) => typeof v === "number" && Number.isFinite(v);

function lsGet(key) {
  try { return window.localStorage.getItem(key); } catch (_) { return null; }
}
function lsSet(key, value) {
  try { window.localStorage.setItem(key, value); } catch (_) { /* private mode */ }
}

const CSS = `
.ux-nav-crumbs{position:fixed;left:12px;top:calc(58px + env(safe-area-inset-top));z-index:19;
  display:flex;align-items:center;gap:4px;max-width:min(48vw,520px);overflow-x:auto;scrollbar-width:none;
  padding:4px 6px;border-radius:999px;background:var(--glass,rgba(255,250,240,.92));
  box-shadow:var(--shadow,0 8px 24px rgba(0,0,0,.18));font:inherit}
.ux-nav-crumbs::-webkit-scrollbar{display:none}
.ux-nav-crumbs[hidden],.ux-nav-menu[hidden],.ux-nav-cam[hidden],.ux-nav-tip[hidden]{display:none!important}
.ux-nav-crumb{flex:none;display:inline-flex;align-items:center;gap:5px;padding:4px 11px;border-radius:999px;
  font-size:12.5px;font-weight:700;color:var(--ink,#22302b);background:transparent;border:0;cursor:pointer;
  white-space:nowrap;transition:background .13s,transform .13s}
.ux-nav-crumb:hover{background:rgba(42,157,143,.16);transform:translateY(-1px)}
.ux-nav-crumb.ux-nav-here{background:var(--gold,#e9c46a);color:var(--teal,#173f35)}
.ux-nav-home{font-weight:900}
.ux-nav-sep{flex:none;color:var(--ink-soft,#5c6b64);font-size:11px;font-weight:800}
.ux-nav-menu{position:fixed;right:66px;top:calc(58px + env(safe-area-inset-top));z-index:36;
  width:min(300px,calc(100vw - 84px));max-height:min(78dvh,620px);display:flex;flex-direction:column;
  background:var(--glass,rgba(255,250,240,.95));border-radius:18px;
  box-shadow:var(--shadow,0 14px 36px rgba(0,0,0,.25));padding:14px;font:inherit;
  animation:ux-nav-rise .2s ease}
@keyframes ux-nav-rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}
.ux-nav-menu-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}
.ux-nav-menu-head h2{margin:0;font-size:16px;font-weight:900;color:var(--teal,#173f35)}
.ux-nav-menu-sub{margin:2px 0 10px;font-size:12.5px;color:var(--ink-soft,#5c6b64)}
.ux-nav-close{width:30px;height:30px;flex:none;border-radius:50%;border:0;cursor:pointer;
  background:rgba(23,63,53,.1);font-weight:800;color:var(--ink,#22302b)}
.ux-nav-search{width:100%;box-sizing:border-box;padding:9px 13px;margin-bottom:8px;font:inherit;font-size:14px;
  border:2px solid #e3d5ba;border-radius:999px;background:#fffdf7;color:#22302b;outline:none}
.ux-nav-search:focus{border-color:var(--mint,#2a9d8f);box-shadow:0 0 0 4px rgba(42,157,143,.18)}
.ux-nav-list{overflow-y:auto;display:flex;flex-direction:column;gap:2px;padding-right:2px}
.ux-nav-row{display:flex;align-items:center;gap:9px;width:100%;box-sizing:border-box;text-align:left;
  padding:8px 10px;border:0;border-radius:12px;background:transparent;cursor:pointer;font:inherit;
  color:var(--ink,#22302b);transition:background .12s}
.ux-nav-row:hover{background:rgba(42,157,143,.15)}
.ux-nav-row.ux-nav-here{background:rgba(233,196,106,.4)}
.ux-nav-dot{flex:none;width:12px;height:12px;border-radius:4px;border:1.5px solid rgba(23,63,53,.35)}
.ux-nav-row-icon{flex:none;font-size:16px;line-height:1}
.ux-nav-row-name{flex:1;min-width:0;font-size:14px;font-weight:700;overflow:hidden;
  text-overflow:ellipsis;white-space:nowrap}
.ux-nav-row-meta{flex:none;font-size:11.5px;font-weight:700;color:var(--ink-soft,#5c6b64);white-space:nowrap}
.ux-nav-badge{flex:none;font-size:10.5px;font-weight:800;padding:2px 8px;border-radius:999px;
  background:var(--teal,#173f35);color:#fff7ea;white-space:nowrap}
.ux-nav-badge.ux-nav-priv{background:rgba(131,56,236,.85)}
.ux-nav-empty{padding:16px 8px;text-align:center;font-size:13px;color:var(--ink-soft,#5c6b64)}
.ux-nav-menu-foot{margin-top:10px;padding-top:10px;border-top:1px solid rgba(23,63,53,.12);
  display:flex;flex-direction:column;gap:7px;font-size:12.5px;color:var(--ink-soft,#5c6b64)}
.ux-nav-toggle{display:flex;align-items:center;gap:8px;cursor:pointer;font-weight:700;color:var(--ink,#22302b)}
.ux-nav-toggle input{width:16px;height:16px;accent-color:var(--mint,#2a9d8f);cursor:pointer}
.ux-nav-cam{position:fixed;z-index:16;display:flex;align-items:center;gap:2px;padding:4px;
  border-radius:999px;background:var(--glass,rgba(255,250,240,.92));
  box-shadow:var(--shadow,0 8px 24px rgba(0,0,0,.18));font:inherit}
.ux-nav-cam button{border:0;background:transparent;cursor:pointer;font:inherit;color:var(--ink,#22302b);
  border-radius:999px;padding:5px 9px;font-size:12.5px;font-weight:800;white-space:nowrap;
  transition:background .13s}
.ux-nav-cam button:hover{background:rgba(42,157,143,.16)}
.ux-nav-zoom-pct{min-width:52px;text-align:center;font-variant-numeric:tabular-nums}
.ux-nav-edge-layer{position:fixed;inset:0;z-index:13;pointer-events:none;overflow:hidden}
.ux-nav-edge{position:absolute;left:0;top:0;pointer-events:auto;display:inline-flex;align-items:center;gap:6px;
  max-width:180px;padding:5px 11px 5px 8px;border:0;border-radius:999px;cursor:pointer;font:inherit;
  font-size:12px;font-weight:800;color:#fff7ea;background:rgba(23,42,36,.85);
  box-shadow:0 4px 14px rgba(0,0,0,.3);transition:transform .28s ease;will-change:transform}
.ux-nav-edge:hover{background:rgba(31,92,77,.95)}
.ux-nav-arrow{display:inline-block;font-size:11px;color:var(--gold,#e9c46a);transition:transform .28s ease}
.ux-nav-edge-dot{flex:none;width:9px;height:9px;border-radius:50%;border:1.5px solid rgba(255,255,255,.75)}
.ux-nav-edge-name{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ux-nav-edge-dist{flex:none;opacity:.75;font-weight:700;font-variant-numeric:tabular-nums}
.ux-nav-tip{position:fixed;z-index:46;pointer-events:none;padding:5px 11px;border-radius:999px;
  background:rgba(23,42,36,.9);color:#fff7ea;font-size:12px;font-weight:700;white-space:nowrap;
  box-shadow:0 4px 14px rgba(0,0,0,.3)}
.ux-nav-pulse{position:fixed;z-index:12;width:16px;height:16px;margin:-8px 0 0 -8px;border-radius:50%;
  border:3px solid var(--mint,#2a9d8f);pointer-events:none;animation:ux-nav-pulse .7s ease-out forwards}
@keyframes ux-nav-pulse{from{transform:scale(.4);opacity:1}to{transform:scale(2.6);opacity:0}}
.ux-nav-fallback-btn{position:fixed;right:12px;top:calc(58px + env(safe-area-inset-top));z-index:21;
  width:46px;height:46px;border:0;border-radius:15px;cursor:pointer;font-size:20px;
  background:var(--glass,rgba(255,250,240,.92));box-shadow:var(--shadow,0 8px 24px rgba(0,0,0,.18))}
.ux-nav-top-toggle{display:none}
@media(max-width:760px){
  /* Mobile top declutter: by default only the essentials stay on screen -
     a small logo, the current area, a compact connection dot, smaller
     top buttons, and one clear "Map & more" toggle. The full breadcrumb,
     the "You can hear" roster, the minimap and the Recenter/zoom pill
     start collapsed and expand together from that toggle. The minimap
     keeps the spot ux-mobile gave it; this only shows/hides it. */
  #topbar{padding:calc(6px + env(safe-area-inset-top)) calc(8px + env(safe-area-inset-right))
    6px calc(8px + env(safe-area-inset-left));gap:4px}
  .top-start{flex:1 1 auto;min-width:0;gap:4px}
  .top-end{flex:none;gap:4px}
  #topbar .logo{flex:none;font-size:13px;padding:4px 9px;white-space:nowrap}
  #topbar #zone-badge{display:inline-block;flex:0 1 auto;min-width:0;max-width:96px;
    overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11.5px;padding:4px 8px}
  #topbar #conn-badge{position:relative;flex:none;gap:0;padding:7px 8px}
  /* Dot-only visually; the label stays available to assistive tech. */
  #topbar #conn-badge span{position:absolute!important;width:1px;height:1px;overflow:hidden;
    clip:rect(0 0 0 0);white-space:nowrap}
  #topbar .icon-btn{width:32px;height:32px;font-size:14px;flex:none}
  .ux-nav-top-toggle{position:fixed;z-index:22;display:inline-flex;align-items:center;gap:6px;
    left:calc(96px + env(safe-area-inset-left));top:calc(48px + env(safe-area-inset-top));
    height:32px;padding:0 12px;border:0;border-radius:999px;cursor:pointer;white-space:nowrap;
    background:var(--glass-dark,#173f35);color:#fff7ea;font:inherit;font-size:12.5px;font-weight:800;
    box-shadow:var(--shadow,0 8px 24px rgba(0,0,0,.18))}
  .ux-nav-top-toggle[hidden]{display:none!important}
  body.ux-nav-top-open .ux-nav-top-toggle{background:var(--gold,#e9c46a);color:var(--teal,#173f35)}
  body:not(.ux-nav-top-open) .ux-nav-crumbs,
  body:not(.ux-nav-top-open) .ux-nav-cam,
  body:not(.ux-nav-top-open) .ux-av-roster,
  body:not(.ux-nav-top-open) #minimap{display:none!important}
  /* Expanded: a tidy column right of the video tiles, clear of the dock
     rail on the right; nothing overlaps and the centre stays visible. */
  body.ux-nav-top-open .ux-nav-crumbs{display:flex;
    left:calc(96px + env(safe-area-inset-left));top:calc(86px + env(safe-area-inset-top));
    max-width:calc(100vw - 164px - env(safe-area-inset-left) - env(safe-area-inset-right))}
  body.ux-nav-top-open .ux-av-roster{top:calc(124px + env(safe-area-inset-top));
    inset-inline-start:calc(96px + env(safe-area-inset-left))}
  .ux-nav-menu{right:8px;left:8px;width:auto;top:calc(52px + env(safe-area-inset-top))}
  .ux-nav-crumb{padding:4px 9px;font-size:12px}
}
@media(max-width:760px) and (orientation:landscape) and (max-height:500px){
  /* Landscape: ux-mobile parks the minimap top-left, so the expanded
     breadcrumb/roster column moves right of it instead of over it. */
  body.ux-nav-top-open .ux-nav-crumbs{left:calc(196px + env(safe-area-inset-left));
    max-width:calc(100vw - 264px - env(safe-area-inset-left) - env(safe-area-inset-right))}
  body.ux-nav-top-open .ux-av-roster{inset-inline-start:calc(196px + env(safe-area-inset-left))}
}
`;

export function init(ctx = {}) {
  if (typeof document === "undefined") return null;
  const S = ctx.S || {};
  const $ = typeof ctx.$ === "function" ? ctx.$ : (id) => document.getElementById(id);
  const safe = (fn) => { try { return fn(); } catch (_) { return undefined; } };
  const toast = (msg) => safe(() => ctx.toast?.(msg));

  // ---- shared state -------------------------------------------------------
  let inOffice = false;
  let currentZone = null;
  let trail = loadTrail();
  let edgeEnabled = lsGet(LS.edge) !== "0";
  let lastTravel = Number(lsGet(LS.last));
  if (!Number.isInteger(lastTravel) || lastTravel < 0 || lastTravel > 13) lastTravel = null;
  let zoomRestored = false;
  let lastZoomSeen = null;
  let menuOpen = false;
  const edgeChips = new Map(); // peer id -> chip element
  const disposers = [];

  function loadTrail() {
    try {
      const raw = JSON.parse(lsGet(LS.trail) || "[]");
      if (!Array.isArray(raw)) return [];
      return raw.filter((z) => Number.isInteger(z) && z >= 0 && z <= 13).slice(-6);
    } catch (_) { return []; }
  }

  // ---- DOM scaffolding ----------------------------------------------------
  if (!document.getElementById("ux-nav-style")) {
    const style = document.createElement("style");
    style.id = "ux-nav-style";
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }
  const host = () => $("office") || document.body;
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  };

  const crumbs = el("nav", "ux-nav-crumbs");
  crumbs.setAttribute("aria-label", "Recent areas");
  crumbs.hidden = true;

  const menu = el("section", "ux-nav-menu");
  menu.setAttribute("aria-label", "Quick travel");
  menu.hidden = true;

  const cam = el("div", "ux-nav-cam");
  cam.setAttribute("aria-label", "Camera controls");
  cam.hidden = true;

  const edgeLayer = el("div", "ux-nav-edge-layer");

  const tip = el("div", "ux-nav-tip");
  tip.hidden = true;

  // Mobile top declutter toggle (CSS shows it only on small screens):
  // breadcrumb + hearing roster + minimap + Recenter start collapsed and
  // expand together from this one button. Always starts collapsed.
  const topToggle = el("button", "ux-nav-top-toggle");
  topToggle.type = "button";
  topToggle.hidden = true;
  topToggle.setAttribute("aria-expanded", "false");
  let topOpen = false;
  function setTopOpen(open) {
    topOpen = !!open;
    safe(() => document.body.classList.toggle("ux-nav-top-open", topOpen));
    topToggle.setAttribute("aria-expanded", String(topOpen));
    topToggle.textContent = topOpen ? "\u{1F5FA} Hide \u25B4" : "\u{1F5FA} Map & more \u25BE";
    topToggle.title = topOpen
      ? "Hide the map, areas and who you can hear"
      : "Show the map, areas and who you can hear";
    topToggle.setAttribute("aria-label", topToggle.title);
    if (!topOpen) tip.hidden = true;
    // The minimap just appeared/disappeared: re-glue the Recenter pill.
    safe(() => requestAnimationFrame(() => placeCam()));
  }
  topToggle.addEventListener("click", () => setTopOpen(!topOpen));
  setTopOpen(false);

  for (const node of [edgeLayer, crumbs, cam, menu, tip, topToggle]) {
    safe(() => host()?.appendChild(node));
  }

  // ---- zone helpers -------------------------------------------------------
  function zones() {
    const live = Array.isArray(S.zones) ? S.zones.filter((z) => z && finite(z.x) && finite(z.y)) : [];
    const byId = new Map();
    for (const z of live.length ? live : FALLBACK_ZONES) {
      if (Number.isInteger(z.id) && !byId.has(z.id)) byId.set(z.id, z);
    }
    return byId;
  }
  const zoneName = (id) => ZONE_NAMES[id] || `Area ${id}`;
  function zoneTarget(zone) {
    // Hallway rect spans the whole map; walk to a real corridor point.
    if (zone.id === 7) return { x: 7.5, y: 10 };
    return {
      x: clamp(zone.x + (finite(zone.w) ? zone.w : 0) / 2, 0.5, MAP_W - 0.5),
      y: clamp(zone.y + (finite(zone.h) ? zone.h : 0) / 2, 0.5, MAP_H - 0.5),
    };
  }
  function zoneAt(x, y) {
    // Smallest containing rect wins (cafe nook inside cafe, hallway last).
    let best = null, bestArea = Infinity;
    for (const z of zones().values()) {
      if (x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h) {
        const area = z.w * z.h;
        if (area < bestArea) { best = z; bestArea = area; }
      }
    }
    return best;
  }
  function me() {
    const m = safe(() => ctx.me?.());
    if (m && finite(m.x) && finite(m.y)) return m;
    const sc = S.scene;
    if (sc && finite(sc.x) && finite(sc.y)) {
      return { x: sc.x, y: sc.y, zone: sc.zone, mapW: sc.mapW, mapH: sc.mapH };
    }
    return null;
  }
  function walkTo(x, y, label) {
    if (typeof ctx.goTo !== "function") { toast("Navigation is not ready yet."); return false; }
    const ok = safe(() => ctx.goTo(clamp(x, 0.5, MAP_W - 0.5), clamp(y, 0.5, MAP_H - 0.5)));
    // goTo returns false only when the core is not ready yet.
    if (ok === false && !S.wasm) { toast("Still connecting - try again in a moment."); return false; }
    if (label) toast(label);
    return true;
  }
  function goToZone(id) {
    const zone = zones().get(id);
    if (!zone) return false;
    const t = zoneTarget(zone);
    if (!walkTo(t.x, t.y, `Walking to ${zoneName(id)}`)) return false;
    lastTravel = id;
    lsSet(LS.last, String(id));
    return true;
  }
  function pulse(clientX, clientY) {
    safe(() => {
      const dot = el("div", "ux-nav-pulse");
      dot.style.left = `${clientX}px`;
      dot.style.top = `${clientY}px`;
      host()?.appendChild(dot);
      setTimeout(() => safe(() => dot.remove()), 750);
    });
  }

  // ---- 7. back-to-lobby + breadcrumb --------------------------------------
  function noteZone(id) {
    if (!Number.isInteger(id) || id < 0 || id > 13) return;
    if (id === currentZone) return;
    currentZone = id;
    if (trail[trail.length - 1] !== id) {
      trail.push(id);
      trail = trail.slice(-6);
      lsSet(LS.trail, JSON.stringify(trail));
    }
    renderCrumbs();
    if (menuOpen) updateMenuMeta();
  }
  function renderCrumbs() {
    safe(() => {
      crumbs.textContent = "";
      const home = el("button", "ux-nav-crumb ux-nav-home", "\u{1F3E0} Lobby");
      home.type = "button";
      home.title = currentZone === 0
        ? "You are in the Lobby - walk to its center"
        : "Back to the Lobby";
      if (currentZone === 0) home.classList.add("ux-nav-here");
      home.addEventListener("click", () => goToZone(0));
      crumbs.appendChild(home);
      // The home button already represents a leading Lobby in the trail.
      const chips = trail[0] === 0 ? trail.slice(1) : trail.slice();
      for (const id of chips) {
        crumbs.appendChild(el("span", "ux-nav-sep", "\u203A"));
        const chip = el("button", "ux-nav-crumb", `${ZONE_ICONS[id] || ""} ${zoneName(id)}`);
        chip.type = "button";
        chip.title = id === currentZone ? `You are in ${zoneName(id)}` : `Walk back to ${zoneName(id)}`;
        if (id === currentZone) {
          chip.classList.add("ux-nav-here");
          chip.setAttribute("aria-current", "true");
        }
        chip.addEventListener("click", () => goToZone(id));
        crumbs.appendChild(chip);
      }
      crumbs.scrollLeft = crumbs.scrollWidth;
    });
  }

  // ---- 6. quick-travel menu ------------------------------------------------
  const menuHead = el("div", "ux-nav-menu-head");
  const headText = el("div");
  headText.appendChild(el("h2", null, "Quick travel"));
  headText.appendChild(el("p", "ux-nav-menu-sub", "Pick an area and walk straight there."));
  const closeBtn = el("button", "ux-nav-close", "\u2715");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close quick travel");
  closeBtn.addEventListener("click", () => setMenu(false));
  menuHead.append(headText, closeBtn);

  const search = el("input", "ux-nav-search");
  search.type = "search";
  search.placeholder = "Search areas...";
  search.setAttribute("aria-label", "Search areas");
  search.addEventListener("input", () => renderMenuList());

  const list = el("div", "ux-nav-list");
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", "Areas");

  const foot = el("div", "ux-nav-menu-foot");
  const toggleLabel = el("label", "ux-nav-toggle");
  const edgeToggle = el("input");
  edgeToggle.type = "checkbox";
  edgeToggle.checked = edgeEnabled;
  edgeToggle.addEventListener("change", () => {
    edgeEnabled = !!edgeToggle.checked;
    lsSet(LS.edge, edgeEnabled ? "1" : "0");
    if (!edgeEnabled) clearEdgeChips();
    else refreshEdges();
  });
  toggleLabel.append(edgeToggle, el("span", null, "Show off-screen teammates at the screen edge"));
  foot.append(toggleLabel,
    el("span", null, "Tip: click the minimap to walk anywhere, or press T for this menu."));
  menu.append(menuHead, search, list, foot);

  function renderMenuList() {
    safe(() => {
      const query = (search.value || "").trim().toLowerCase();
      const byId = zones();
      const m = me();
      list.textContent = "";
      let shown = 0;
      for (const id of ZONE_ORDER) {
        const zone = byId.get(id);
        if (!zone) continue;
        if (query && !zoneName(id).toLowerCase().includes(query)) continue;
        shown++;
        const row = el("button", "ux-nav-row");
        row.type = "button";
        row.dataset.zone = String(id);
        row.setAttribute("role", "option");
        const dot = el("span", "ux-nav-dot");
        dot.style.background = ZONE_COLORS[id] || "#e9dfc9";
        const meta = el("span", "ux-nav-row-meta");
        meta.dataset.dist = String(id);
        row.append(dot, el("span", "ux-nav-row-icon", ZONE_ICONS[id] || ""),
          el("span", "ux-nav-row-name", zoneName(id)));
        if (zone.private) row.appendChild(el("span", "ux-nav-badge ux-nav-priv", "\u{1F512} Private"));
        const here = el("span", "ux-nav-badge", "You are here");
        here.dataset.here = String(id);
        here.hidden = id !== currentZone;
        row.append(here, meta);
        if (id === currentZone) row.classList.add("ux-nav-here");
        row.title = `Walk to ${zoneName(id)}`;
        row.addEventListener("click", () => {
          if (goToZone(id)) setMenu(false);
        });
        list.appendChild(row);
        updateRowMeta(row, zone, m);
      }
      if (!shown) list.appendChild(el("div", "ux-nav-empty", "No area matches that search."));
    });
  }
  function updateRowMeta(row, zone, m) {
    const meta = row.querySelector("[data-dist]");
    if (!meta) return;
    if (!m) { meta.textContent = ""; return; }
    const t = zoneTarget(zone);
    const d = Math.round(Math.hypot(t.x - m.x, t.y - m.y));
    meta.textContent = d <= 1 ? "here" : `${d} tiles`;
  }
  // Refresh distances / "you are here" in place so search focus survives.
  function updateMenuMeta() {
    safe(() => {
      const byId = zones();
      const m = me();
      for (const row of list.querySelectorAll(".ux-nav-row")) {
        const id = Number(row.dataset.zone);
        const zone = byId.get(id);
        if (zone) updateRowMeta(row, zone, m);
        row.classList.toggle("ux-nav-here", id === currentZone);
        const here = row.querySelector("[data-here]");
        if (here) here.hidden = id !== currentZone;
      }
    });
  }
  function setMenu(open) {
    menuOpen = !!open;
    menu.hidden = !menuOpen;
    if (menuOpen) {
      renderMenuList();
      // Autofocus only with a real keyboard; avoid popping the mobile one.
      safe(() => {
        if (window.matchMedia?.("(pointer:fine)").matches) search.focus({ preventScroll: true });
      });
    }
  }
  // Dock entry (with a floating fallback if the dock is unavailable).
  let dockBtn = safe(() => ctx.addDockButton?.({
    id: "ux-nav-travel", icon: "\u{1F9ED}", label: "Quick travel",
    onClick: () => setMenu(!menuOpen),
  }));
  if (!dockBtn) {
    dockBtn = el("button", "ux-nav-fallback-btn", "\u{1F9ED}");
    dockBtn.type = "button";
    dockBtn.title = "Quick travel";
    dockBtn.setAttribute("aria-label", "Quick travel");
    dockBtn.hidden = true;
    dockBtn.addEventListener("click", () => setMenu(!menuOpen));
    safe(() => host()?.appendChild(dockBtn));
  }
  const onDocPointer = (e) => {
    if (!menuOpen) return;
    if (menu.contains(e.target) || dockBtn?.contains?.(e.target)) return;
    setMenu(false);
  };
  document.addEventListener("pointerdown", onDocPointer, true);
  disposers.push(() => document.removeEventListener("pointerdown", onDocPointer, true));

  const isEditable = (node) => !!node && (
    node.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(node.tagName || ""));
  const onKey = (e) => {
    if (e.key === "Escape" && menuOpen) { setMenu(false); return; }
    if (e.key === "Escape" && topOpen) { setTopOpen(false); return; }
    if (!inOffice || e.metaKey || e.ctrlKey || e.altKey) return;
    if ((e.key === "t" || e.key === "T") && !isEditable(document.activeElement)) {
      setMenu(!menuOpen);
    }
  };
  document.addEventListener("keydown", onKey);
  disposers.push(() => document.removeEventListener("keydown", onKey));

  // ---- 10. camera recenter + zoom ------------------------------------------
  const recenterBtn = el("button", null, "\u25CE Recenter");
  recenterBtn.type = "button";
  recenterBtn.title = "Center the camera on your avatar";
  const zoomOutBtn = el("button", null, "\u2212");
  zoomOutBtn.type = "button";
  zoomOutBtn.title = "Zoom out";
  zoomOutBtn.setAttribute("aria-label", "Zoom out");
  const zoomPctBtn = el("button", "ux-nav-zoom-pct", "100%");
  zoomPctBtn.type = "button";
  zoomPctBtn.title = "Reset zoom to 100%";
  const zoomInBtn = el("button", null, "+");
  zoomInBtn.type = "button";
  zoomInBtn.title = "Zoom in";
  zoomInBtn.setAttribute("aria-label", "Zoom in");
  cam.append(recenterBtn, zoomOutBtn, zoomPctBtn, zoomInBtn);

  function currentZoom() {
    if (finite(S.zoom)) return S.zoom;
    const z = safe(() => S.renderer?.getZoom?.());
    return finite(z) ? z : 1;
  }
  function setZoom(z, announce) {
    const next = clamp(z, ZOOM_MIN, ZOOM_MAX);
    safe(() => { S.zoom = next; });
    safe(() => S.renderer?.setZoom?.(next));
    lsSet(LS.zoom, String(next));
    lastZoomSeen = next;
    renderZoom();
    if (announce) toast(announce);
    return next;
  }
  function renderZoom() {
    const pct = `${Math.round(currentZoom() * 100)}%`;
    if (zoomPctBtn.textContent !== pct) zoomPctBtn.textContent = pct;
  }
  recenterBtn.addEventListener("click", () => {
    const wasFollowing = S.followId != null;
    // Camera follows the avatar unless following a peer; clearing the
    // follow target is what recenters it (it glides back smoothly).
    if (typeof ctx.follow === "function") safe(() => ctx.follow(null));
    else safe(() => { S.followId = null; });
    pulse(window.innerWidth / 2, window.innerHeight / 2);
    toast(wasFollowing
      ? "Stopped following - camera centered on you"
      : "Camera centered on you");
  });
  zoomOutBtn.addEventListener("click", () => setZoom(currentZoom() / 1.2));
  zoomInBtn.addEventListener("click", () => setZoom(currentZoom() * 1.2));
  zoomPctBtn.addEventListener("click", () => setZoom(1, "Zoom reset to 100%"));
  // Keep S.zoom in sync if another module drives the renderer zoom directly.
  safe(() => ctx.on?.("zoom", (data) => {
    if (data && finite(data.zoom)) { safe(() => { S.zoom = clamp(data.zoom, ZOOM_MIN, ZOOM_MAX); }); renderZoom(); }
  }));

  // Keep the camera pill glued to the minimap (above it on desktop,
  // below it on small screens where the minimap sits near the top).
  let camPosKey = "";
  function placeCam() {
    safe(() => {
      const mm = $("minimap");
      const rect = mm?.getBoundingClientRect?.();
      let left, top;
      if (rect && rect.width > 0) {
        left = clamp(rect.right - cam.offsetWidth, 8, window.innerWidth - cam.offsetWidth - 8);
        top = rect.top > window.innerHeight / 2
          ? rect.top - cam.offsetHeight - 8
          : rect.bottom + 8;
      } else {
        left = window.innerWidth - cam.offsetWidth - 12;
        top = window.innerHeight - 232;
      }
      top = clamp(top, 56, window.innerHeight - cam.offsetHeight - 8);
      const key = `${Math.round(left)}:${Math.round(top)}`;
      if (key !== camPosKey) {
        camPosKey = key;
        cam.style.left = `${left}px`;
        cam.style.top = `${top}px`;
      }
    });
  }

  // ---- 8. interactive minimap ----------------------------------------------
  let minimapBound = null;
  function bindMinimap() {
    const mm = safe(() => $("minimap"));
    if (!mm || mm === minimapBound) return;
    minimapBound = mm;
    safe(() => {
      mm.style.cursor = "pointer";
      mm.title = "Click to walk there";
    });
    const toWorld = (e) => {
      const rect = mm.getBoundingClientRect();
      if (!rect.width || !rect.height) return null;
      const m = me();
      const mapW = finite(m?.mapW) && m.mapW > 0 ? m.mapW : MAP_W;
      const mapH = finite(m?.mapH) && m.mapH > 0 ? m.mapH : MAP_H;
      return {
        x: clamp(((e.clientX - rect.left) / rect.width) * mapW, 0.5, mapW - 0.5),
        y: clamp(((e.clientY - rect.top) / rect.height) * mapH, 0.5, mapH - 0.5),
      };
    };
    mm.addEventListener("pointermove", (e) => {
      safe(() => {
        const p = toWorld(e);
        const zone = p ? zoneAt(p.x, p.y) : null;
        if (!zone) { tip.hidden = true; return; }
        tip.textContent = `${ZONE_ICONS[zone.id] || ""} ${zoneName(zone.id)}${zone.private ? " \u00B7 private" : ""} - click to walk`;
        tip.hidden = false;
        const w = tip.offsetWidth, h = tip.offsetHeight;
        tip.style.left = `${clamp(e.clientX - w / 2, 8, window.innerWidth - w - 8)}px`;
        tip.style.top = `${clamp(e.clientY - h - 14, 8, window.innerHeight - h - 8)}px`;
      });
    });
    mm.addEventListener("pointerleave", () => { tip.hidden = true; });
    mm.addEventListener("click", (e) => {
      safe(() => {
        const p = toWorld(e);
        if (!p) return;
        const zone = zoneAt(p.x, p.y);
        if (walkTo(p.x, p.y, zone ? `Walking to ${zoneName(zone.id)}` : "Walking there")) {
          pulse(e.clientX, e.clientY);
        }
      });
    });
  }

  // ---- 9. edge indicators ----------------------------------------------------
  function clearEdgeChips() {
    for (const chip of edgeChips.values()) safe(() => chip.remove());
    edgeChips.clear();
  }
  function projectPeer(peer, m) {
    const p = safe(() => S.renderer?.project?.(peer.x, peer.y));
    if (p && finite(p.sx) && finite(p.sy)) return { sx: p.sx, sy: p.sy };
    // Fallback estimate if the renderer is not ready yet.
    const scale = 44 * currentZoom();
    return {
      sx: window.innerWidth / 2 + (peer.x - m.x) * scale,
      sy: window.innerHeight / 2 + (peer.y - m.y) * scale,
    };
  }
  function refreshEdges() {
    safe(() => {
      if (!inOffice || !edgeEnabled) { if (!edgeEnabled) clearEdgeChips(); return; }
      const m = me();
      const peers = safe(() => ctx.peers?.());
      if (!m || !Array.isArray(peers)) return;
      const vw = window.innerWidth, vh = window.innerHeight;
      const offscreen = [];
      for (const peer of peers) {
        if (!peer || peer.id == null || !finite(peer.x) || !finite(peer.y)) continue;
        const { sx, sy } = projectPeer(peer, m);
        if (sx >= -6 && sx <= vw + 6 && sy >= -6 && sy <= vh + 6) continue;
        offscreen.push({
          peer, sx, sy,
          dist: Math.hypot(peer.x - m.x, peer.y - m.y),
        });
      }
      offscreen.sort((a, b) => a.dist - b.dist);
      const shown = offscreen.slice(0, 10);
      const keep = new Set(shown.map((o) => o.peer.id));
      for (const [id, chip] of [...edgeChips]) {
        if (!keep.has(id)) { safe(() => chip.remove()); edgeChips.delete(id); }
      }
      // Clamp each indicator onto an inset rect along the ray from center,
      // staying clear of the top bar and the bottom controls.
      const inset = { l: 88, r: vw - 88, t: 92, b: vh - 116 };
      if (inset.r <= inset.l || inset.b <= inset.t) return;
      const placed = [];
      for (const o of shown) {
        const dx = o.sx - vw / 2, dy = o.sy - vh / 2;
        let t = Infinity;
        if (dx > 0) t = Math.min(t, (inset.r - vw / 2) / dx);
        if (dx < 0) t = Math.min(t, (inset.l - vw / 2) / dx);
        if (dy > 0) t = Math.min(t, (inset.b - vh / 2) / dy);
        if (dy < 0) t = Math.min(t, (inset.t - vh / 2) / dy);
        if (!Number.isFinite(t) || t < 0) t = 0;
        placed.push({
          ...o,
          x: clamp(vw / 2 + dx * t, inset.l, inset.r),
          y: clamp(vh / 2 + dy * t, inset.t, inset.b),
          angle: Math.atan2(dy, dx) * 180 / Math.PI,
        });
      }
      // Gentle de-overlap so stacked chips stay readable.
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 0; i < placed.length; i++) {
          for (let j = i + 1; j < placed.length; j++) {
            const a = placed[i], b = placed[j];
            if (Math.abs(a.x - b.x) < 96 && Math.abs(a.y - b.y) < 36) {
              b.y = clamp(b.y + 36, inset.t, inset.b);
              if (Math.abs(a.y - b.y) < 36) a.y = clamp(a.y - 36, inset.t, inset.b);
            }
          }
        }
      }
      for (const o of placed) {
        let chip = edgeChips.get(o.peer.id);
        if (!chip) {
          chip = el("button", "ux-nav-edge");
          chip.type = "button";
          chip.tabIndex = -1; // supplementary; keyboard users use the people list
          const arrow = el("span", "ux-nav-arrow", "\u27A4");
          const dot = el("span", "ux-nav-edge-dot");
          const name = el("span", "ux-nav-edge-name");
          const dist = el("span", "ux-nav-edge-dist");
          chip.append(arrow, dot, name, dist);
          chip._parts = { arrow, dot, name, dist };
          chip.addEventListener("click", () => {
            const peer = safe(() => ctx.peers?.())?.find?.((p) => p && p.id === o.peer.id) || o.peer;
            if (finite(peer.x) && finite(peer.y)) {
              walkTo(peer.x, peer.y, `Walking to ${peer.name || "teammate"}`);
            }
          });
          edgeChips.set(o.peer.id, chip);
          edgeLayer.appendChild(chip);
        }
        const { arrow, dot, name, dist } = chip._parts;
        const peerName = String(o.peer.name || "Teammate").slice(0, 24);
        if (name.textContent !== peerName) name.textContent = peerName;
        dot.style.background = AVATAR_COLORS[((o.peer.avatar | 0) % 8 + 8) % 8];
        dot.style.boxShadow = `0 0 0 2px ${STATUS_COLORS[clamp(o.peer.status | 0, 0, 2)]}`;
        dist.textContent = `${Math.round(o.dist)}`;
        chip.title = `${peerName} is ${Math.round(o.dist)} tiles away - click to walk there`;
        chip.setAttribute("aria-label", chip.title);
        arrow.style.transform = `rotate(${o.angle.toFixed(0)}deg)`;
        chip.style.transform =
          `translate(${o.x.toFixed(0)}px, ${o.y.toFixed(0)}px) translate(-50%, -50%)`;
      }
    });
  }

  // ---- lifecycle -------------------------------------------------------------
  function setInOffice(on) {
    inOffice = !!on;
    crumbs.hidden = !inOffice;
    cam.hidden = !inOffice;
    topToggle.hidden = !inOffice;
    if (dockBtn?.classList?.contains("ux-nav-fallback-btn")) dockBtn.hidden = !inOffice;
    if (!inOffice) { setMenu(false); setTopOpen(false); clearEdgeChips(); tip.hidden = true; }
    if (inOffice) {
      bindMinimap();
      renderCrumbs();
      renderZoom();
      placeCam();
      if (!zoomRestored) {
        zoomRestored = true;
        const saved = Number(lsGet(LS.zoom));
        if (finite(saved) && saved > 0 && Math.abs(saved - 1) > 0.01) setZoom(saved);
        else lastZoomSeen = currentZoom();
      }
    }
  }
  safe(() => ctx.on?.("join", () => {
    setInOffice(true);
    const m = me();
    if (m && Number.isInteger(m.zone)) noteZone(m.zone);
  }));
  safe(() => ctx.on?.("zone", (data) => {
    const id = Number.isInteger(data) ? data : data?.zone;
    if (Number.isInteger(id)) noteZone(id);
  }));
  safe(() => ctx.on?.("tick", (scene) => {
    if (!inOffice && (S.inOffice || S.joined)) setInOffice(true);
    if (!inOffice) return;
    if (scene && Number.isInteger(scene.zone)) noteZone(scene.zone);
    bindMinimap();
    placeCam();
    renderZoom();
    // Persist wheel zoom too, so the preferred zoom survives a reload.
    const z = currentZoom();
    if (lastZoomSeen != null && Math.abs(z - lastZoomSeen) > 0.01) {
      lastZoomSeen = z;
      lsSet(LS.zoom, String(z));
    }
    if (menuOpen) updateMenuMeta();
    refreshEdges();
  }));
  const onResize = () => { placeCam(); refreshEdges(); };
  window.addEventListener("resize", onResize);
  disposers.push(() => window.removeEventListener("resize", onResize));

  // If the module loads after joining (or rejoining), start visible.
  if (S.inOffice || S.joined) setInOffice(true);
  const m0 = me();
  if (m0 && Number.isInteger(m0.zone)) noteZone(m0.zone);
  renderCrumbs();
  renderZoom();

  return {
    openTravel: () => setMenu(true),
    closeTravel: () => setMenu(false),
    toggleTop: () => setTopOpen(!topOpen),
    setTopOpen,
    goToZone,
    refreshEdges,
    destroy() {
      for (const dispose of disposers) safe(dispose);
      clearEdgeChips();
      setTopOpen(false);
      for (const node of [crumbs, menu, cam, edgeLayer, tip, topToggle]) safe(() => node.remove());
      if (dockBtn?.classList?.contains("ux-nav-fallback-btn")) safe(() => dockBtn.remove());
    },
  };
}

export default init;
