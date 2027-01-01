// Nestwork - English virtual office UI.
// Blood (Wasm) is the brain: movement, collision, zones, proximity, pathfinding.
// WebGL2 is the painter. DOM draws names, chat and panels.
import { NetClient } from "./net.js";
import { RtcManager } from "./rtc.js";
import { grandmaState } from "./modules/grandma.js";

export const AVATARS = [
  { body: "#ef6461", hair: "#3b2a20", skin: "#f2c29b", style: 0 },
  { body: "#2a9d8f", hair: "#141414", skin: "#c68642", style: 1 },
  { body: "#4361ee", hair: "#5b3a1e", skin: "#ffdbac", style: 2 },
  { body: "#8338ec", hair: "#2b1055", skin: "#e8b08a", style: 3 },
  { body: "#ff5d8f", hair: "#6d2c00", skin: "#f2c29b", style: 1 },
  { body: "#f4a259", hair: "#22223b", skin: "#8d5524", style: 0 },
  { body: "#43aa8b", hair: "#7f4f24", skin: "#ffdbac", style: 2 },
  { body: "#3d5a80", hair: "#0f0f0f", skin: "#c68642", style: 3 },
];
const ZONE_NAMES = ["Lobby", "Meeting room", "Cafe", "Focus room A", "Focus room B", "Open workspace",
  "Cafe nook", "Hallway", "Library", "Game room", "Terrace", "Collaboration studio", "Focus room C", "Lounge"];
const ZONE_COLORS = ["#f2d5a0", "#cdb4db", "#ffc8a2", "#a8dadc", "#a8dadc", "#b7e4c7", "#f4acb7", "#e9dfc9",
  "#d8c3a5", "#b8b8ff", "#a7e8bd", "#a2d2ff", "#caf0f8", "#ffd6a5"];
const STATUS_NAMES = ["Available", "Focused", "Busy"];
const INTERACT_LABELS = {
  1: "Whiteboard - E", 2: "Notice board - E", 3: "Grab a coffee - E",
  4: "Sit at the meeting table - E", 5: "Lobby TV - E", 6: "Play a game - E",
  7: "Music corner - E", 8: "Task board - E", 9: "Live poll - E",
  10: "Focus timer - E", 11: "Meeting notes - E", 12: "Make a wish - E",
  13: "Office calendar - E",
};
const EMOJIS = ["\u{1F600}", "\u{1F44D}", "\u2764\uFE0F", "\u{1F389}", "\u{1F44F}", "\u{1F914}", "\u2615", "\u{1F525}", "\u{1F64F}", "\u{1F602}"];
const BOARD_COLORS = ["#22302b", "#e63946", "#4361ee", "#2a9d8f", "#f4a259", "#8338ec"];
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const params = new URLSearchParams(location.search);

// ---------- fullscreen loading screen (real stages, no fake %) ----------
const bootLoader = (() => {
  const root = () => $("boot-loader");
  let pct = 8, hideTimer = 0, fadeTimer = 0, retryFn = null;
  const render = (label) => {
    const el = root(); if (!el) return;
    const fill = $("boot-fill"), pctEl = $("boot-pct"), stage = $("boot-stage");
    if (fill) fill.style.width = pct + "%";
    if (pctEl) pctEl.textContent = Math.round(pct) + "%";
    if (stage && label) stage.textContent = label;
    const dots = el.querySelectorAll(".boot-dots i");
    const lit = Math.max(1, Math.round(pct / 20));
    dots.forEach((d, i) => d.classList.toggle("on", i < lit));
  };
  const api = {
    show(label) {
      const el = root(); if (!el) return;
      clearTimeout(hideTimer); clearTimeout(fadeTimer);
      el.hidden = false; el.classList.remove("boot-done");
      $("boot-error").hidden = true; $("boot-actions").hidden = true;
      if (pct >= 100) pct = 8;
      render(label || "Opening the office");
    },
    set(next, label) { pct = Math.max(pct, Math.min(100, next)); render(label); },
    done(label) {
      pct = 100; render(label || "Welcome in");
      const el = root(); if (!el) return;
      hideTimer = setTimeout(() => {
        el.classList.add("boot-done");
        fadeTimer = setTimeout(() => { el.hidden = true; pct = 8; }, 600);
      }, 180);
    },
    error(message, onRetry) {
      const el = root(); if (!el) return;
      clearTimeout(hideTimer);
      el.hidden = false; el.classList.remove("boot-done");
      const err = $("boot-error"); err.textContent = message; err.hidden = false;
      $("boot-actions").hidden = false;
      retryFn = onRetry || null;
      render("Something went wrong");
    },
    state: () => ({ pct, visible: !!root() && !root().hidden }),
  };
  document.addEventListener("DOMContentLoaded", () => {
    $("boot-retry")?.addEventListener("click", () => { api.show("Trying again"); retryFn?.(); });
    $("boot-back")?.addEventListener("click", () => {
      const el = root(); if (el) el.hidden = true; pct = 8;
      $("login").hidden = false;
    });
  });
  window.__bootLoader = api;
  return api;
})();

function loadLook() {
  try {
    const raw = JSON.parse(localStorage.getItem("hamneshin-look") || "null");
    if (raw && typeof raw === "object") {
      const { title, ...look } = raw;
      return { look, title: title || "" };
    }
  } catch (_) {}
  return { look: null, title: "" };
}
const savedLook = loadLook();

const S = {
  name: "", avatar: 0, myId: null, status: 0,
  look: savedLook.look, title: savedLook.title || "",
  room: "main", // one shared room for everyone; legacy ?room= links land here too
  joined: false, inOffice: false,
  wasm: null, handle: null, renderer: null,
  objects: [], zones: [], scene: null,
  peers: new Map(), slotToId: new Array(32).fill(null),
  chat: [], chatTab: "all", dmTarget: null, unread: { all: 0, near: 0, dm: 0 },
  board: [], note: "", noteFrom: "",
  bubbles: new Map(), remoteStreams: new Map(),
  syncState: {}, locks: {}, followId: null,
  dayPhase: 0, quality: 1, settings: {}, zoom: 1,
  emote: 0, emoteUntil: 0, sitting: false, typingById: new Map(),
  spotlightId: null, qualityByPeer: new Map(), rtcStateByPeer: new Map(),
  pendingSit: null,
  feed: null, feedCooldownUntil: 0,
  fps: 0, frameMs: 0, readyFlag: false, modules: {}, modulesReady: false,
  prevZone: 7, prevPos: null,
};

const net = new NetClient();
const rtc = new RtcManager({
  sendSignal: (to, data) => net.signal(to, data),
  getTurnToken: () => net.getTurnToken(),
  requestTurnToken: () => net.requestTurnToken(),
  onStream: (id, stream) => {
    if (stream) S.remoteStreams.set(id, stream); else S.remoteStreams.delete(id);
    renderVideoBar(true);
  },
  onState: (id, state) => {
    if (state === "closed") S.rtcStateByPeer.delete(id);
    else if (id != null && state) S.rtcStateByPeer.set(id, state);
    renderVideoBar(false);
  },
  onLocal: (local) => updateMediaButtons(local),
  onQuality: (id, q) => {
    if (q) S.qualityByPeer.set(id, q); else S.qualityByPeer.delete(id);
    renderVideoBar(false);
  },
});

// ---------- module context ----------
const bus = new Map();
function busOn(ev, cb) {
  if (!bus.has(ev)) bus.set(ev, new Set());
  bus.get(ev).add(cb);
  if (ev === "join" && S.joined && S.lastWelcome) {
    const welcome = S.lastWelcome;
    queueMicrotask(() => { try { cb(welcome); } catch (_) {} });
  }
  return () => bus.get(ev)?.delete(cb);
}
function busEmit(ev, data) {
  for (const cb of [...(bus.get(ev) || [])]) { try { cb(data); } catch (_) {} }
}
const ctx = {
  S, net, rtc, $,
  toast: (m) => toast(m),
  t: (k) => k,
  lang: () => "en",
  on: busOn, emit: busEmit,
  me: () => window.__office.me(),
  peers: () => [...S.peers.values()],
  nearIds: () => nearIds(),
  teleport: (x, y) => window.__office.teleport(x, y),
  goTo: (x, y) => goTo(x, y),
  follow: (id) => setFollow(id),
  openPanel: (html) => openModulePanel(html),
  addDockButton: (btn) => addDockButton(btn),
  sendChat: (text, scope) => sendChatText(text, scope),
  react: (emoji) => doReact(emoji),
  emote: (kind) => doEmote(kind),
  look: () => S.look,
  onLookChange: (look, title) => applyLookChange(look, title),
  settings: S.settings,
};
function openModulePanel(html) {
  const root = $("panel-root");
  root.innerHTML = "";
  const panel = document.createElement("div");
  panel.className = "module-panel";
  if (typeof html === "string") panel.innerHTML = html;
  else if (html) panel.appendChild(html);
  const close = document.createElement("button");
  close.className = "panel-close";
  close.textContent = "\u2715";
  close.setAttribute("aria-label", "Close panel");
  close.style.cssText = "position:absolute;top:10px;right:10px";
  close.addEventListener("click", () => { root.innerHTML = ""; });
  panel.appendChild(close);
  root.appendChild(panel);
  return panel;
}
function addDockButton({ id, icon, label, onClick }) {
  const dock = $("dock");
  if (!dock || (id && dock.querySelector(`[data-dock="${id}"]`))) return null;
  const btn = document.createElement("button");
  btn.className = "dock-btn";
  if (id) btn.dataset.dock = id;
  btn.title = label || "";
  btn.setAttribute("aria-label", label || id || "Tool");
  btn.innerHTML = `${icon || "\u{1F9E9}"}<span class="dock-label">${escapeHtml(label || "")}</span>`;
  btn.addEventListener("click", () => { try { onClick?.(); } catch (_) {} });
  dock.appendChild(btn);
  return btn;
}
async function loadModules() {
  if (S.modulesReady) return;
  S.modulesReady = true;
  const defs = [
    ["i18n", "./modules/i18n.js", "init"],
    ["settings", "./modules/settings.js", "initSettings"],
    ["avatarCustomizer", "./modules/avatar-customizer.js", "initAvatarCustomizer"],
    ["chatPlus", "./modules/chat-plus.js", "init"],
    ["collab", "./modules/collab.js", "init"],
    ["games", "./modules/games.js", "init"],
    ["a11y", "./modules/a11y.js", "init"],
    ["perf", "./modules/perf.js", "init"],
    ["uxEntry", "./modules/ux-entry.js", "init"],
    ["uxNav", "./modules/ux-nav.js", "init"],
    ["uxChat", "./modules/ux-chat.js", "init"],
    ["uxAv", "./modules/ux-av.js", "init"],
    ["spotlightZoom", "./modules/spotlight-zoom.js", "init"],
    ["uxCollab", "./modules/ux-collab.js", "init"],
    ["uxMobile", "./modules/ux-mobile.js", "init"],
    ["uxA11y", "./modules/ux-a11y.js", "init"],
    ["uxFeedback", "./modules/ux-feedback.js", "init"],
    ["uxSettings", "./modules/ux-settings.js", "init"],
    ["uxSocial", "./modules/ux-social.js", "init"],
  ];
  for (const [name, path, fn] of defs) {
    try {
      const mod = await import(path);
      const init = mod[fn] || mod.init || mod.default;
      if (typeof init === "function") S.modules[name] = init(ctx) || true;
    } catch (err) {
      console.warn("module failed", name, err);
    }
  }
  if (S.modules.settings?.settings) {
    S.settings = S.modules.settings.settings;
    ctx.settings = S.settings;
    applySettings(S.settings, S.modules.settings.resolveDayPhase?.());
  }
}
function applySettings(settings, dayPhaseValue) {
  if (!settings) return;
  S.settings = settings; ctx.settings = settings;
  if (typeof dayPhaseValue === "number") S.dayPhase = dayPhaseValue;
  else if (typeof settings.dayPhase === "number") S.dayPhase = settings.dayPhase;
  const dayParam = params.get("day");
  if (dayParam !== null && ["0", "1", "2"].includes(dayParam)) S.dayPhase = parseInt(dayParam, 10);
  if (typeof settings.quality === "number") S.quality = settings.quality;
  try { rtc.setSpatialEnabled?.(settings.spatialAudio !== false); } catch (_) {}
  try { rtc.setAudioOnly?.(!!settings.audioOnly); } catch (_) {}
  busEmit("settings-change", settings);
}
busOn("settings-change", (settings) => {
  if (settings && settings !== S.settings) applySettings(settings, settings.dayPhaseValue);
});
function applyLookChange(look, title) {
  if (look) S.look = look;
  if (typeof title === "string") S.title = title.slice(0, 32);
  try { localStorage.setItem("hamneshin-look", JSON.stringify({ ...(S.look || {}), title: S.title })); } catch (_) {}
  if (S.joined) { try { net.look?.(S.look, S.title); } catch (_) {} }
  busEmit("look-change", { look: S.look, title: S.title });
  updatePeoplePanel();
}

// ---------- avatar previews ----------
function drawAvatarPreview(canvas, idx) {
  const a = AVATARS[idx % 8];
  const c = canvas.getContext("2d");
  const w = canvas.width, h = canvas.height;
  c.clearRect(0, 0, w, h);
  const cx = w / 2;
  c.fillStyle = "rgba(0,0,0,.15)";
  c.beginPath(); c.ellipse(cx, h * 0.94, w * 0.3, h * 0.05, 0, 0, Math.PI * 2); c.fill();
  c.fillStyle = "#33415c";
  c.fillRect(cx - w * 0.17, h * 0.74, w * 0.13, h * 0.18);
  c.fillRect(cx + w * 0.04, h * 0.74, w * 0.13, h * 0.18);
  c.fillStyle = a.body;
  roundRect(c, cx - w * 0.27, h * 0.42, w * 0.54, h * 0.38, w * 0.16); c.fill();
  c.beginPath(); c.ellipse(cx - w * 0.3, h * 0.6, w * 0.07, h * 0.15, 0.25, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.ellipse(cx + w * 0.3, h * 0.6, w * 0.07, h * 0.15, -0.25, 0, Math.PI * 2); c.fill();
  c.fillStyle = a.skin;
  c.beginPath(); c.arc(cx, h * 0.28, w * 0.21, 0, Math.PI * 2); c.fill();
  c.fillStyle = a.hair;
  if (a.style === 0) { c.beginPath(); c.arc(cx, h * 0.22, w * 0.215, Math.PI, Math.PI * 2); c.fill(); }
  else if (a.style === 1) {
    c.beginPath(); c.arc(cx, h * 0.26, w * 0.24, Math.PI * 0.95, Math.PI * 2.05); c.fill();
    c.fillRect(cx - w * 0.24, h * 0.24, w * 0.09, h * 0.3);
    c.fillRect(cx + w * 0.15, h * 0.24, w * 0.09, h * 0.3);
  } else if (a.style === 2) {
    for (let i = -2; i <= 2; i++) { c.beginPath(); c.arc(cx + i * w * 0.09, h * 0.13, w * 0.085, 0, Math.PI * 2); c.fill(); }
  } else {
    c.beginPath(); c.arc(cx, h * 0.2, w * 0.22, Math.PI * 1.02, Math.PI * 1.98); c.fill();
    c.beginPath(); c.arc(cx, h * 0.06, w * 0.09, 0, Math.PI * 2); c.fill();
  }
  c.fillStyle = "#22302b";
  c.beginPath(); c.arc(cx - w * 0.075, h * 0.29, w * 0.022, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.arc(cx + w * 0.075, h * 0.29, w * 0.022, 0, Math.PI * 2); c.fill();
  c.strokeStyle = "#22302b"; c.lineWidth = Math.max(1.5, w * 0.02); c.lineCap = "round";
  c.beginPath(); c.arc(cx, h * 0.33, w * 0.07, Math.PI * 0.15, Math.PI * 0.85); c.stroke();
  c.fillStyle = "rgba(239,100,97,.45)";
  c.beginPath(); c.arc(cx - w * 0.13, h * 0.34, w * 0.04, 0, Math.PI * 2); c.fill();
  c.beginPath(); c.arc(cx + w * 0.13, h * 0.34, w * 0.04, 0, Math.PI * 2); c.fill();
}
function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}
function avatarCanvas(idx, size = 96) {
  const c = document.createElement("canvas");
  c.width = size; c.height = size;
  drawAvatarPreview(c, idx);
  return c;
}
function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

// ---------- login ----------
let selectedAvatar = clamp(parseInt(localStorage.getItem("hamneshin-avatar") ?? "0", 10) || 0, 0, 7);
function recentRooms() {
  try { return JSON.parse(localStorage.getItem("nestwork-rooms") || "[]"); } catch (_) { return []; }
}
function rememberRoom(code) {
  if (!code || code === "main") return;
  const list = [code, ...recentRooms().filter((r) => r !== code)].slice(0, 5);
  try { localStorage.setItem("nestwork-rooms", JSON.stringify(list)); } catch (_) {}
}
function buildLogin() {
  const picker = $("avatar-picker");
  picker.innerHTML = "";
  for (let i = 0; i < 8; i++) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "avatar-opt" + (i === selectedAvatar ? " selected" : "");
    btn.setAttribute("role", "radio");
    btn.setAttribute("aria-checked", i === selectedAvatar ? "true" : "false");
    btn.setAttribute("aria-label", `Avatar ${i + 1}`);
    btn.appendChild(avatarCanvas(i));
    btn.addEventListener("click", () => {
      selectedAvatar = i;
      picker.querySelectorAll(".avatar-opt").forEach((el, j) => {
        el.classList.toggle("selected", j === i);
        el.setAttribute("aria-checked", j === i ? "true" : "false");
      });
    });
    picker.appendChild(btn);
  }
  const savedName = localStorage.getItem("hamneshin-name") || "";
  if (savedName) $("name-input").value = savedName;
  if (S.title) $("title-input").value = S.title;
  $("login-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = $("name-input").value.trim().slice(0, 24);
    if (!name) { showLoginError("Please enter your name first."); $("name-input").focus(); return; }
    S.room = "main"; // everyone joins the one shared room
    S.title = $("title-input").value.trim().slice(0, 32);
    joinOffice(name, selectedAvatar);
  });
}
function showLoginError(text) {
  const el = $("login-error");
  el.textContent = text; el.hidden = !text;
}
async function joinOffice(name, avatar) {
  name = String(name || "").trim().slice(0, 24) || "Guest";
  avatar = clamp(avatar | 0, 0, 7);
  S.name = name; S.avatar = avatar;
  localStorage.setItem("hamneshin-name", name);
  localStorage.setItem("hamneshin-avatar", String(avatar));
  showLoginError("");
  // F1: never leave keyboard focus inside the (soon hidden) login form,
  // or WASD would type into the job-title field instead of moving.
  for (const id of ["name-input", "title-input", "join-btn"]) $(id)?.blur?.();
  if (document.activeElement && $("login")?.contains(document.activeElement)) {
    document.activeElement.blur?.();
  }
  $("join-btn").disabled = true;
  $("join-btn").textContent = "Entering...";
  bootLoader.show("Opening the office");
  bootLoader.set(18, "Warming up the renderer");
  try {
    await ensureEngine();
  } catch (err) {
    $("join-btn").disabled = false;
    $("join-btn").textContent = "Enter the office";
    const message = err?.userMessage || "The office failed to load. Check your connection and try again.";
    showLoginError(message);
    bootLoader.error(message, () => joinOffice(name, avatar));
    return;
  }
  bootLoader.set(72, "Stepping inside");
  $("login").hidden = true;
  $("office").hidden = false;
  S.inOffice = true;
  try { $("gl").focus({ preventScroll: true }); } catch (_) { $("gl")?.focus?.(); }
  S.renderer?.resize();
  startLoop();
  bootLoader.set(82, "Connecting to your team");
  net.connect(name, avatar, { look: S.look, title: S.title, room: S.room });
  loadModules().then(() => bootLoader.set(96, "Almost there")).catch(() => {});
  updatePeoplePanel();
  renderVideoBar(true);
  toast(`Hi ${name}! Welcome to Nestwork`);
  setTimeout(() => {
    if (!S.joined) {
      showBanner("Could not reach the server yet; retrying. You can still walk around.", "warn");
      bootLoader.done("You are in (still connecting)");
    }
  }, 6000);
}

// ---------- Blood engine + renderer ----------
let enginePromise = null;
function ensureEngine() {
  if (!enginePromise) enginePromise = initEngine().catch((e) => { enginePromise = null; throw e; });
  return enginePromise;
}
async function initEngine() {
  let createRenderer;
  try {
    ({ createRenderer } = await import("./gl/renderer.js"));
  } catch (_) {
    throw { userMessage: "The office renderer failed to load. Refresh the page or update your browser." };
  }
  bootLoader.set(30, "Painting the garden atrium");
  try {
    S.renderer = createRenderer($("gl"));
  } catch (_) {
    throw { userMessage: "Your browser does not support WebGL2. Please use a recent Chrome, Edge, Firefox or Safari." };
  }
  bootLoader.set(42, "Loading the office core");
  let bytes;
  try {
    const resp = await fetch("hamneshin.wasm");
    if (!resp.ok) throw new Error("http " + resp.status);
    bytes = await resp.arrayBuffer();
  } catch (_) {
    throw { userMessage: "The office core failed to download. Check your connection and try again." };
  }
  let instance;
  try {
    const module = await WebAssembly.compile(bytes);
    const imports = {};
    for (const imp of WebAssembly.Module.imports(module)) {
      imports[imp.module] ??= {};
      if (imp.kind === "function") imports[imp.module][imp.name] = () => 0;
    }
    instance = await WebAssembly.instantiate(module, imports);
  } catch (_) {
    throw { userMessage: "The office core failed to start. Refresh and try again." };
  }
  const ex = instance.exports;
  if (ex.__wasm_call_ctors) { try { ex.__wasm_call_ctors(); } catch (_) {} }
  for (const fn of ["office_create", "office_step", "office_scene", "office_objects", "office_zones", "office_set_peer"]) {
    if (typeof ex[fn] !== "function") throw { userMessage: "This office build is incomplete; please refresh." };
  }
  bootLoader.set(58, "Placing furniture and seats");
  S.wasm = ex;
  S.handle = ex.office_create();
  const alloc = (floats) => (typeof ex.blood_alloc === "function" ? ex.blood_alloc(floats * 4, 16) >>> 0 : 1024);
  S.scenePtr = alloc(1024);
  S.objectsPtr = alloc(16384);
  S.zonesPtr = alloc(512);
  S.spatialPtr = alloc(8);
  S.objects = readObjects();
  S.zones = readZones();
  // Published map-editor override — ONE authoritative map. The
  // published list is pushed into the Blood core (collision, seats,
  // pathfinding, interact) and then read BACK from the core; the
  // renderer and every JS consumer use that readback, so drawn
  // positions can never diverge from playable positions.
  // NOTE the wasm ABI: a Blood slice argument is (ptr, len), so
  // office_set_objects takes (handle, ptr, count*7, count). Passing
  // only (handle, ptr, count) silently applied zero objects and left
  // Blood on the default map while the renderer drew the published
  // one — seats stayed at their old places. Verify the applied
  // count and the readback before trusting the override.
  try {
    const mr = await fetch("/api/map", { cache: "no-store" });
    const mj = mr.ok ? await mr.json() : null;
    if (Array.isArray(mj?.objects) && typeof ex.office_set_objects === "function"
        && typeof ex.office_current_objects === "function") {
      const objs = mj.objects.slice(0, 900);
      const v = f32View(S.objectsPtr, Math.max(1, objs.length * 7));
      objs.forEach((o, i) => {
        v[i * 7] = o.type; v[i * 7 + 1] = o.x; v[i * 7 + 2] = o.y;
        v[i * 7 + 3] = o.w; v[i * 7 + 4] = o.h;
        v[i * 7 + 5] = o.solid ? 1 : 0; v[i * 7 + 6] = o.interact || 0;
      });
      const applied = ex.office_set_objects(S.handle, S.objectsPtr, objs.length * 7, objs.length) | 0;
      const back = readCurrentObjects();
      if (applied === objs.length && back.length === objs.length) {
        // Blood stores the 7 core fields; merge editor-only extras
        // (flip/color) back in by index for the renderer.
        S.objects = back.map((o, i) => ({ ...objs[i], ...o }));
        S.publishedMap = true;
      } else {
        // Never split-brain: if the core did not take the whole map,
        // keep the default map for BOTH rendering and gameplay.
        console.error("published map rejected by core", applied, back.length, objs.length);
        ex.office_clear_objects?.(S.handle);
        S.objects = readObjects();
      }
    }
  } catch (_) { /* default map stays, for rendering and gameplay alike */ }
  readScene();
}
function f32View(ptr, len) { return new Float32Array(S.wasm.memory.buffer, ptr, len); }
function readObjects() {
  const n = S.wasm.office_objects(S.objectsPtr, 16384) | 0;
  const v = f32View(S.objectsPtr, Math.min(n, 2340) * 7);
  const out = [];
  for (let i = 0; i < n && i * 7 + 6 < v.length; i++) {
    const o = i * 7;
    out.push({ type: v[o] | 0, x: v[o + 1], y: v[o + 2], w: v[o + 3], h: v[o + 4], solid: v[o + 5] | 0, interact: v[o + 6] | 0 });
  }
  return out;
}
function readCurrentObjects() {
  const n = S.wasm.office_current_objects(S.handle, S.objectsPtr, 16384) | 0;
  const v = f32View(S.objectsPtr, Math.min(n, 2340) * 7);
  const out = [];
  for (let i = 0; i < n && i * 7 + 6 < v.length; i++) {
    const o = i * 7;
    out.push({ type: v[o] | 0, x: v[o + 1], y: v[o + 2], w: v[o + 3], h: v[o + 4], solid: v[o + 5] | 0, interact: v[o + 6] | 0 });
  }
  return out;
}
function readZones() {
  const n = S.wasm.office_zones(S.zonesPtr, 512) | 0;
  const v = f32View(S.zonesPtr, Math.min(n, 85) * 6);
  const out = [];
  for (let i = 0; i < n && i * 6 + 5 < v.length; i++) {
    const o = i * 6;
    out.push({ id: v[o] | 0, x: v[o + 1], y: v[o + 2], w: v[o + 3], h: v[o + 4], private: v[o + 5] | 0 });
  }
  return out;
}
function readScene() {
  const ex = S.wasm;
  if (typeof ex.office_scene2 === "function") {
    ex.office_scene2(S.handle, S.scenePtr, 1024);
    const v = f32View(S.scenePtr, 472);
    const peers = [];
    for (let i = 0; i < 32; i++) {
      const o = 24 + i * 14;
      if (!v[o]) continue;
      peers.push({
        slot: i, x: v[o + 1], y: v[o + 2], dir: v[o + 3] | 0, walk: v[o + 4],
        moving: !!v[o + 5], avatar: v[o + 6] | 0, status: v[o + 7] | 0,
        near: !!v[o + 8], dist: v[o + 9], vol: v[o + 10], pan: v[o + 11],
        sitting: !!v[o + 12], emote: v[o + 13] | 0,
      });
    }
    S.scene = {
      x: v[0], y: v[1], vx: v[2], vy: v[3], dir: v[4] | 0, walk: v[5], moving: !!v[6],
      zone: v[7] | 0, interact: v[8] | 0, interactDist: v[9], status: v[10] | 0,
      time: v[11], nearCount: v[12] | 0, speed: v[13], mapW: v[14] || 64, mapH: v[15] || 50,
      sitting: !!v[16], targetActive: !!v[17], targetX: v[18], targetY: v[19],
      zonePrivate: !!v[20], peers,
    };
  } else {
    ex.office_scene(S.handle, S.scenePtr, 336);
    const v = f32View(S.scenePtr, 336);
    const peers = [];
    for (let i = 0; i < 32; i++) {
      const o = 16 + i * 10;
      if (!v[o]) continue;
      peers.push({
        slot: i, x: v[o + 1], y: v[o + 2], dir: v[o + 3] | 0, walk: v[o + 4],
        moving: !!v[o + 5], avatar: v[o + 6] | 0, status: v[o + 7] | 0,
        near: !!v[o + 8], dist: v[o + 9], vol: v[o + 8] ? clamp(1.08 - v[o + 9] / 5.5, 0.12, 1) : 0,
        pan: 0, sitting: false, emote: 0,
      });
    }
    S.scene = {
      x: v[0], y: v[1], vx: v[2], vy: v[3], dir: v[4] | 0, walk: v[5], moving: !!v[6],
      zone: v[7] | 0, interact: v[8] | 0, interactDist: v[9], status: v[10] | 0,
      time: v[11], nearCount: v[12] | 0, speed: v[13], mapW: v[14] || 64, mapH: v[15] || 50,
      sitting: false, targetActive: false, peers,
    };
  }
  S.sitting = !!S.scene.sitting;
  return S.scene;
}

// ---------- seats / sitting ----------
const SEAT_TYPES = new Set([2, 4, 14, 19, 26]);
const isCoarsePointer = () => {
  try { return window.matchMedia("(pointer: coarse)").matches; } catch (_) { return false; }
};
function seatAtPoint(x, y, margin = 0.15) {
  let best = null, bestScore = Infinity;
  for (const o of S.objects) {
    if (!SEAT_TYPES.has(o.type)) continue;
    if (x < o.x - margin || x > o.x + o.w + margin || y < o.y - margin || y > o.y + o.h + margin) continue;
    const score = Math.hypot(x - (o.x + o.w / 2), y - (o.y + o.h / 2));
    if (score < bestScore) { bestScore = score; best = o; }
  }
  return best;
}
function rectDistance(x, y, o) {
  const dx = Math.max(o.x - x, 0, x - (o.x + o.w));
  const dy = Math.max(o.y - y, 0, y - (o.y + o.h));
  return Math.hypot(dx, dy);
}
function seatOccupied(seat, meX, meY) {
  for (const peer of S.peers.values()) {
    if (!peer.sitting) continue;
    if (peer.x < seat.x - 0.1 || peer.x > seat.x + seat.w + 0.1
      || peer.y < seat.y - 0.1 || peer.y > seat.y + seat.h + 0.1) continue;
    // A long sofa/bench is only taken where someone actually sits; a single
    // chair/stool/beanbag is taken as a whole.
    if (seat.w <= 1.2 && seat.h <= 1.2) return true;
    if (Math.hypot(peer.x - meX, peer.y - meY) < 0.85) return true;
  }
  return false;
}
function nearestFreeSeat(x, y, maxDist = 1.3) {
  let best = null, bestDist = Infinity;
  for (const o of S.objects) {
    if (!SEAT_TYPES.has(o.type)) continue;
    const d = rectDistance(x, y, o);
    if (d > maxDist || d >= bestDist) continue;
    if (seatOccupied(o, x, y)) continue;
    best = o; bestDist = d;
  }
  return best;
}
let lastSittingSynced = false;
let lastSitButtonState = null;
function updateSitButton() {
  if (!!S.sitting === lastSitButtonState) return;
  const btn = $("sit-btn");
  if (!btn) return;
  lastSitButtonState = !!S.sitting;
  btn.classList.toggle("on", !!S.sitting);
  const label = btn.querySelector(".ctl-label");
  if (label) label.textContent = S.sitting ? "Stand" : "Sit";
  btn.title = S.sitting ? "Stand up (X)" : "Sit down (X)";
  btn.setAttribute("aria-label", S.sitting ? "Stand up" : "Sit down");
  btn.setAttribute("aria-pressed", S.sitting ? "true" : "false");
}
// Any sitting change, whatever caused it (toggle, walking away, click-to-move,
// teleport), is announced to the room exactly once and reflected on the button.
function syncSittingFromScene() {
  if (!!S.sitting !== lastSittingSynced) {
    lastSittingSynced = !!S.sitting;
    try { net.sit?.(!!S.sitting); } catch (_) {}
  }
  updateSitButton();
}

// ---------- peers ----------
function allocSlot(id) {
  const existing = S.peers.get(id);
  if (existing) return existing.slot;
  return S.slotToId.indexOf(null);
}
function upsertPeer(p) {
  if (p.id == null || p.id === S.myId) return;
  let peer = S.peers.get(p.id);
  if (!peer) {
    const slot = allocSlot(p.id);
    if (slot < 0) return;
    peer = { id: p.id, slot, name: "Teammate", avatar: 0, x: 12, y: 45.2, dir: 1, status: 0, look: null, title: "", sitting: false, emote: 0 };
    S.peers.set(p.id, peer);
    S.slotToId[slot] = p.id;
  }
  Object.assign(peer, p);
  pushPeerToBlood(peer);
}
function pushPeerToBlood(peer) {
  if (!S.wasm) return;
  if (typeof S.wasm.office_set_peer2 === "function") {
    S.wasm.office_set_peer2(S.handle, peer.slot, 1, peer.x, peer.y, peer.dir | 0, peer.avatar | 0,
      peer.status | 0, peer.sitting ? 1 : 0, peer.emote | 0);
  } else {
    S.wasm.office_set_peer(S.handle, peer.slot, 1, peer.x, peer.y, peer.dir | 0, peer.avatar | 0, peer.status | 0);
  }
}
function removePeer(id) {
  const peer = S.peers.get(id);
  if (!peer) return;
  S.peers.delete(id);
  S.slotToId[peer.slot] = null;
  if (S.wasm) S.wasm.office_set_peer(S.handle, peer.slot, 0, 0, 0, 0, 0, 0);
  S.bubbles.delete(id);
  if (S.followId === id) S.followId = null;
  rtc.closePeer(id, false);
  S.remoteStreams.delete(id);
}
function scenePeersWithIds() {
  if (!S.scene) return [];
  return S.scene.peers.map((sp) => {
    const id = S.slotToId[sp.slot];
    const peer = id != null ? S.peers.get(id) : null;
    return {
      ...sp, id, name: peer?.name || "Teammate", look: peer?.look || null,
      title: peer?.title || "", statusText: peer?.statusText || "",
      sitting: sp.sitting || !!peer?.sitting, emote: sp.emote || peer?.emote || 0,
    };
  }).filter((p) => p.id != null);
}
function nearIds() { return scenePeersWithIds().filter((p) => p.near).map((p) => p.id); }
function goTo(x, y) {
  S.pendingSit = null;
  if (!S.wasm) return false;
  if (typeof S.wasm.office_set_target === "function") {
    S.wasm.office_set_target(S.handle, x, y);
    return true;
  }
  return window.__office.teleport(x, y);
}
function setFollow(id) {
  S.followId = id ?? null;
  if (id != null) {
    const peer = S.peers.get(id);
    toast(`Following ${peer?.name || "teammate"} - press Q or move to stop.`);
  }
}

// ---------- network events ----------
net.on("state", ({ state, reconnecting }) => {
  const badge = $("conn-badge");
  if (state === "open") {
    badge.className = "conn-on";
    badge.querySelector("span").textContent = "Connected";
    hideBanner();
    if (reconnecting && S.inOffice) toast("Reconnected");
  } else if (state === "connecting") {
    badge.className = "";
    badge.querySelector("span").textContent = reconnecting ? "Reconnecting..." : "Connecting...";
  } else if (state === "closed" && S.inOffice) {
    badge.className = "conn-off";
    badge.querySelector("span").textContent = "Offline";
    showBanner("Connection lost; reconnecting automatically. You can keep walking.", "warn");
  }
});
net.on("welcome", (msg) => {
  const first = !S.joined;
  S.myId = msg.id;
  S.joined = true;
  S.lastWelcome = msg;
  if (msg.room) S.room = msg.room;
  rtc.setRoom(S.room); // /api/turn token is scoped to this room's DO
  rtc.setMyId(msg.id);
  for (const id of [...S.peers.keys()]) removePeer(id);
  for (const p of msg.peers || []) upsertPeer(p);
  S.board = Array.isArray(msg.board) ? msg.board.filter((s) => s && !s.clear) : [];
  S.note = msg.note || "";
  S.syncState = msg.sync || {};
  S.locks = msg.locks || S.syncState.locks || {};
  redrawBoard();
  syncNoteModal();
  updatePeoplePanel();
  renderVideoBar(true);
  if (first) addSysMsg("Welcome to Nestwork! Walk with WASD or click, and step close to teammates to talk.");
  S.readyFlag = true;
  bootLoader.done("Welcome in");
  busEmit("join", msg);
  busEmit("sync", { channel: "*", data: S.syncState, welcome: true });
});
net.on("join", (msg) => {
  if (!msg.peer) return;
  upsertPeer(msg.peer);
  addSysMsg(`${msg.peer.name} joined the office`);
  updatePeoplePanel();
  busEmit("peer-join", msg.peer);
});
net.on("leave", (msg) => {
  const peer = S.peers.get(msg.id);
  if (peer) addSysMsg(`${peer.name} left the office.`);
  removePeer(msg.id);
  updatePeoplePanel();
  renderVideoBar(true);
  busEmit("peer-leave", msg);
});
net.on("move", (msg) => {
  const peer = S.peers.get(msg.id);
  if (!peer) return;
  peer.x = msg.x; peer.y = msg.y; peer.dir = msg.dir;
  if (msg.moving && peer.sitting) peer.sitting = false;
  pushPeerToBlood(peer);
});
net.on("status", (msg) => {
  const peer = S.peers.get(msg.id);
  if (!peer) return;
  peer.status = msg.status | 0;
  if (typeof msg.statusText === "string") peer.statusText = msg.statusText;
  pushPeerToBlood(peer);
  updatePeoplePanel();
});
net.on("chat", (msg) => {
  const mine = msg.from === S.myId;
  addChat({
    scope: msg.scope === "near" ? "near" : "all", from: msg.from, name: msg.name,
    text: msg.text, ts: msg.ts, mine, mid: msg.mid, replyTo: msg.replyTo,
  });
  showBubble(mine ? "me" : msg.from, msg.text, false);
  busEmit("chat", msg);
});
net.on("dm", (msg) => {
  addChat({ scope: "dm", from: msg.from, name: msg.name, text: msg.text, ts: msg.ts, mine: false, mid: msg.mid, replyTo: msg.replyTo });
  showBubble(msg.from, "\u{1F48C}", true);
  if (S.chatTab !== "dm" || S.dmTarget !== msg.from) toast(`Private message from ${msg.name}`);
  busEmit("chat", msg);
});
net.on("react", (msg) => {
  const from = msg.id ?? msg.from;
  if (from === S.myId) return;
  showBubble(from, msg.emoji, true);
});
net.on("emote", (msg) => {
  const peer = S.peers.get(msg.id ?? msg.from);
  if (!peer) return;
  peer.emote = msg.kind | 0;
  peer.emoteUntil = performance.now() + 2600;
  pushPeerToBlood(peer);
});
net.on("feed", (msg) => {
  const fx = Number(msg.x), fy = Number(msg.y);
  if (!Number.isFinite(fx) || !Number.isFinite(fy)) return;
  S.feed = { x: fx, y: fy, at: performance.now() };
});
net.on("sit", (msg) => {
  const peer = S.peers.get(msg.id ?? msg.from);
  if (!peer) return;
  peer.sitting = !!msg.on;
  pushPeerToBlood(peer);
});
net.on("look", (msg) => {
  const peer = S.peers.get(msg.id ?? msg.from);
  if (!peer) return;
  if (msg.look) peer.look = msg.look;
  if (typeof msg.title === "string") peer.title = msg.title;
  updatePeoplePanel();
});
net.on("knock", (msg) => {
  const from = msg.fromName || msg.name || S.peers.get(msg.from)?.name || "Someone";
  toast(`${from} is knocking. Step out or wave them in.`);
  showBubble(msg.from, "\u270A", true);
  busEmit("knock", msg);
});
net.on("sync", (msg) => {
  if (msg.channel) S.syncState[msg.channel] = msg.data;
  if (msg.channel === "ux-typing" && msg.data && msg.data.id != null) {
    if (msg.data.on) S.typingById.set(String(msg.data.id), Date.now() + 4500);
    else S.typingById.delete(String(msg.data.id));
  }
  if (msg.channel === "locks") S.locks = msg.data || {};
  busEmit("sync", msg);
});
net.on("voice", (msg) => {
  showBubble(msg.from, "\u{1F3A4}", true);
  busEmit("voice", msg);
});
net.on("chat-react", (msg) => busEmit("chat-react", msg));
net.on("signal", (msg) => { rtc.handleSignal(msg.from, msg.data); });
net.on("board", (msg) => {
  const stroke = msg.stroke;
  if (!stroke) return;
  if (stroke.clear) S.board = [];
  else S.board.push(stroke);
  if (S.board.length > 400) S.board.splice(0, S.board.length - 400);
  drawStrokeOnBoard(stroke);
});
net.on("note", (msg) => {
  S.note = msg.text || "";
  S.noteFrom = msg.from || "";
  syncNoteModal(true);
  toast(`Notice board updated${S.noteFrom ? ` by ${S.noteFrom}` : ""}`);
});
net.on("error", (msg) => { if (msg.msg) toast(String(msg.msg)); });

// ---------- chat ----------
function addSysMsg(text) { addChat({ scope: "sys", text, ts: Date.now() }); }
function addChat(entry) {
  entry.ts = entry.ts || Date.now();
  S.chat.push(entry);
  if (S.chat.length > 300) S.chat.splice(0, S.chat.length - 300);
  if (entry.scope !== "sys" && !entry.mine) {
    const tab = entry.scope;
    const visible = S.chatTab === tab && (tab !== "dm" || S.dmTarget === entry.from)
      && $("chat-panel").classList.contains("open");
    if (!visible && S.unread[tab] != null) { S.unread[tab]++; updateUnreadBadges(); }
  }
  renderChat();
}
function chatVisibleInTab(entry) {
  if (entry.scope === "sys") return S.chatTab === "all";
  if (S.chatTab === "dm") return entry.scope === "dm" && (entry.from === S.dmTarget || entry.to === S.dmTarget);
  return entry.scope === S.chatTab || (S.chatTab === "all" && entry.scope === "near");
}
function renderChat() {
  const log = $("chat-log");
  const wasNearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 90;
  log.innerHTML = "";
  const items = S.chat.filter(chatVisibleInTab);
  if (!items.length) {
    const empty = document.createElement("div");
    empty.className = "chat-empty";
    empty.textContent = S.chatTab === "near"
      ? "No nearby messages yet.\nStep close to a teammate and say hi."
      : S.chatTab === "dm" ? "Your private conversation lives here."
      : "No messages yet; send the first hello.";
    empty.style.whiteSpace = "pre-line";
    log.appendChild(empty);
    return;
  }
  for (const m of items) {
    if (m.scope === "sys") {
      const d = document.createElement("div");
      d.className = "msg sys"; d.textContent = m.text;
      log.appendChild(d);
      continue;
    }
    const wrap = document.createElement("div");
    wrap.className = "msg" + (m.mine ? " mine" : "");
    if (m.mid) wrap.dataset.mid = m.mid;
    const who = document.createElement("div");
    who.className = "msg-who";
    who.textContent = m.mine ? "Me" : (m.name || "Teammate");
    const body = document.createElement("div");
    body.className = "msg-body"; body.textContent = m.text;
    wrap.append(who, body);
    if (S.chatTab === "all" && m.scope === "near") {
      const sc = document.createElement("div");
      sc.className = "msg-scope"; sc.textContent = "Nearby";
      wrap.appendChild(sc);
    }
    log.appendChild(wrap);
  }
  if (wasNearBottom || items[items.length - 1]?.mine) log.scrollTop = log.scrollHeight;
}
function updateUnreadBadges() {
  document.querySelectorAll(".chat-tab").forEach((btn) => {
    const tab = btn.dataset.tab;
    btn.querySelector(".unread-dot")?.remove();
    if (S.unread[tab] > 0 && S.chatTab !== tab) {
      const dot = document.createElement("span");
      dot.className = "unread-dot";
      btn.appendChild(dot);
    }
  });
  const total = S.unread.all + S.unread.near + S.unread.dm;
  const badge = $("chat-unread");
  badge.hidden = total === 0;
  badge.textContent = String(total);
}
function setChatTab(tab) {
  S.chatTab = tab;
  S.unread[tab] = 0;
  document.querySelectorAll(".chat-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  const input = $("chat-input");
  input.placeholder = tab === "near" ? "Message nearby teammates..."
    : tab === "dm" ? `Private message to ${S.peers.get(S.dmTarget)?.name || "..."}...`
    : "Write a message... (Enter)";
  updateUnreadBadges();
  renderChat();
}
function setChatOpen(open) {
  if (open) $("people-panel").hidden = true; // never stack over the people panel
  $("chat-panel").classList.toggle("open", !!open);
  $("chat-btn")?.setAttribute("aria-expanded", String(!!open));
  if (open) { S.unread[S.chatTab] = 0; updateUnreadBadges(); }
}
function openDm(peerId) {
  const peer = S.peers.get(peerId);
  if (!peer) return;
  S.dmTarget = peerId;
  const dmTab = document.querySelector('.chat-tab[data-tab="dm"]');
  dmTab.hidden = false;
  dmTab.textContent = peer.name;
  setChatTab("dm");
  setChatOpen(true);
  $("people-panel").hidden = true;
  $("chat-input").focus();
}
function sendChatText(text, scope, opts = {}) {
  text = String(text || "").trim().slice(0, 500);
  if (!text) return false;
  scope = scope || S.chatTab;
  if (scope === "dm") {
    if (S.dmTarget == null) { toast("Pick someone from the people list first."); return false; }
    net.dm(S.dmTarget, text, opts);
    addChat({ scope: "dm", from: S.myId, to: S.dmTarget, name: S.name, text, mine: true, mid: opts.mid, replyTo: opts.replyTo });
  } else if (scope === "near") {
    const ids = nearIds();
    net.chat("near", text, ids, opts);
    if (!ids.length) toast("Nobody is nearby; only you saw that message.");
  } else {
    net.chat("all", text, [], opts);
  }
  showBubble("me", text, false);
  return true;
}
function showBubble(key, text, isEmoji) {
  if (key == null) return;
  const clean = String(text).slice(0, isEmoji ? 8 : 90);
  S.bubbles.set(key, { text: clean, emoji: !!isEmoji, until: performance.now() + (isEmoji ? 2600 : 4200) });
}

// ---------- input ----------
const keysDown = new Set();
let joyVector = { x: 0, y: 0, active: false };
function anyModalOpen() { return [...document.querySelectorAll(".modal")].some((m) => !m.hidden); }
function inputBits() {
  if (anyModalOpen()) return 0;
  let bits = 0;
  if (keysDown.has("w") || keysDown.has("arrowup")) bits |= 1;
  if (keysDown.has("s") || keysDown.has("arrowdown")) bits |= 2;
  if (keysDown.has("a") || keysDown.has("arrowleft")) bits |= 4;
  if (keysDown.has("d") || keysDown.has("arrowright")) bits |= 8;
  if (keysDown.has("shift")) bits |= 16;
  if (joyVector.active) {
    if (joyVector.y < -0.35) bits |= 1;
    if (joyVector.y > 0.35) bits |= 2;
    if (joyVector.x < -0.35) bits |= 4;
    if (joyVector.x > 0.35) bits |= 8;
    if (Math.hypot(joyVector.x, joyVector.y) > 0.88) bits |= 16;
  }
  if (bits && S.followId != null) S.followId = null;
  return bits;
}
function isTyping() {
  const el = document.activeElement;
  if (!el || el.closest?.("[hidden]")) return false; // hidden login form must not eat WASD (F1)
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.isContentEditable;
}
const CODE_TO_KEY = {
  KeyW: "w", KeyA: "a", KeyS: "s", KeyD: "d",
  ArrowUp: "arrowup", ArrowDown: "arrowdown", ArrowLeft: "arrowleft", ArrowRight: "arrowright",
  ShiftLeft: "shift", ShiftRight: "shift",
};
window.addEventListener("keydown", (e) => {
  if (!S.inOffice) return;
  if (e.key === "Escape") {
    closeAllModals(); $("status-menu").hidden = true; $("react-menu").hidden = true;
    $("panel-root").innerHTML = "";
    if ($("chat-panel").classList.contains("open")) { setChatOpen(false); $("chat-input").blur(); }
    return;
  }
  if (isTyping()) return;
  const k = CODE_TO_KEY[e.code];
  if (k && k.startsWith("arrow")) e.preventDefault();
  if (e.code === "KeyE" && !e.repeat) { if (anyModalOpen()) closeAllModals(); else doInteract(); return; }
  if (e.code === "KeyX" && !e.repeat) { toggleSit(); return; }
  if (e.code === "KeyF" && !e.repeat) { doEmote(2); return; }
  if (e.code === "KeyG" && !e.repeat) { doEmote(1); return; }
  if (e.code === "KeyQ" && !e.repeat) { setFollow(null); return; }
  if (e.key === "Enter" && !e.repeat && !anyModalOpen()) {
    e.preventDefault();
    setChatOpen(true);
    $("chat-input").focus();
    return;
  }
  if (k && k !== "shift") S.pendingSit = null;
  if (k) keysDown.add(k);
  if (e.shiftKey) keysDown.add("shift");
});
window.addEventListener("keyup", (e) => {
  const k = CODE_TO_KEY[e.code];
  if (k) keysDown.delete(k);
  if (!e.shiftKey) keysDown.delete("shift");
});
window.addEventListener("blur", () => { keysDown.clear(); joyVector.active = false; resetJoystickKnob(); });

function setupJoystick() {
  const base = $("joystick"), knob = $("joystick-knob");
  let pointerId = null;
  const setFromEvent = (e) => {
    const r = base.getBoundingClientRect();
    let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
    let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
    const len = Math.hypot(dx, dy);
    if (len > 1) { dx /= len; dy /= len; }
    joyVector = { x: dx, y: dy, active: len > 0.18 };
    if (joyVector.active) S.pendingSit = null;
    knob.style.transform = `translate(calc(-50% + ${dx * r.width * 0.32}px), calc(-50% + ${dy * r.height * 0.32}px))`;
  };
  base.addEventListener("pointerdown", (e) => {
    pointerId = e.pointerId;
    base.setPointerCapture(pointerId);
    setFromEvent(e);
    e.preventDefault();
  });
  base.addEventListener("pointermove", (e) => { if (e.pointerId === pointerId) setFromEvent(e); });
  const end = (e) => {
    if (e.pointerId !== pointerId) return;
    pointerId = null;
    joyVector = { x: 0, y: 0, active: false };
    resetJoystickKnob();
  };
  base.addEventListener("pointerup", end);
  base.addEventListener("pointercancel", end);
}
function resetJoystickKnob() {
  const knob = $("joystick-knob");
  if (knob) knob.style.transform = "translate(-50%,-50%)";
}
function setupCanvasInput() {
  const canvas = $("gl");
  canvas.addEventListener("pointerdown", (e) => {
    if (!S.inOffice || anyModalOpen()) return;
    const p = S.renderer?.unproject?.(e.clientX, e.clientY);
    if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
      S.followId = null;
      const seat = seatAtPoint(p.x, p.y, 0.15);
      if (seat) {
        const cx = clamp(seat.x + seat.w / 2, 0.5, 63.5);
        const cy = clamp(seat.y + seat.h / 2, 0.5, 49.5);
        goTo(cx, cy);
        S.pendingSit = { x: cx, y: cy, seat, at: performance.now() };
      } else {
        goTo(clamp(p.x, 0.5, 63.5), clamp(p.y, 0.5, 49.5));
      }
    }
  });
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    S.zoom = clamp(S.zoom * (e.deltaY < 0 ? 1.12 : 0.89), 0.45, 2.4);
    S.renderer?.setZoom?.(S.zoom);
  }, { passive: false });
}

// ---------- main loop ----------
let rafId = null, lastTs = 0, accMs = 0, stepCount = 0;
let lastRtcSyncAt = 0, lastPeopleAt = 0, lastNearKey = "", lastTickAt = 0, lastFollowAt = 0;
let fpsFrames = 0, fpsWindowStart = 0;
let prevTargetActive = false, lastFrameAt = 0;
function startLoop() {
  if (rafId) return;
  lastTs = 0; accMs = 0;
  rafId = requestAnimationFrame(frame);
}
function frame(ts) {
  rafId = requestAnimationFrame(frame);
  lastFrameAt = performance.now();
  if (!S.wasm || !S.renderer) return;
  const frameStart = performance.now();
  if (!lastTs) { lastTs = ts; fpsWindowStart = ts; }
  let dtMs = ts - lastTs;
  lastTs = ts;
  if (dtMs > 250) dtMs = 250;
  accMs += dtMs;
  const stepMs = 1000 / 60;
  let steps = 0;
  const bits = inputBits();
  if (bits & 0x0f) S.pendingSit = null;
  while (accMs >= stepMs && steps < 5) {
    const dtInt = Math.round(((stepCount + 1) * 1000) / 60) - Math.round((stepCount * 1000) / 60);
    S.wasm.office_step(S.handle, bits, dtInt);
    stepCount++;
    accMs -= stepMs;
    steps++;
  }
  if (steps === 5) accMs = 0;
  let scene = readScene();
  syncSittingFromScene();
  if (S.pendingSit) {
    const pending = S.pendingSit;
    // Solid sofas stop the avatar short of their centre, so arrival also
    // counts when within sitting range of the seat rectangle itself.
    const inSitRange = Math.hypot(scene.x - pending.x, scene.y - pending.y) < 0.6
      || (pending.seat && rectDistance(scene.x, scene.y, pending.seat) <= 1.3);
    const arrived = (prevTargetActive && !scene.targetActive)
      || (!scene.targetActive && inSitRange
        && Math.hypot(scene.x - pending.x, scene.y - pending.y) < 0.6);
    if (arrived || (!scene.targetActive && !prevTargetActive)
      || performance.now() - pending.at > 20000) {
      S.pendingSit = null;
      if (arrived && !S.sitting && inSitRange) {
        toggleSit();
        scene = S.scene;
      }
    }
  }
  prevTargetActive = !!scene.targetActive;

  // locked private rooms: bounce back out if locked by someone else
  const lock = S.locks?.[scene.zone] || S.locks?.[String(scene.zone)];
  if (lock?.locked && lock.by !== S.myId && S.prevZone !== scene.zone && S.prevPos) {
    window.__office.teleport(S.prevPos.x, S.prevPos.y);
    toast("That room is locked. Knock from the people list.");
  } else {
    S.prevZone = scene.zone;
    S.prevPos = { x: scene.x, y: scene.y };
  }

  if (S.followId != null && ts - lastFollowAt > 600) {
    lastFollowAt = ts;
    const peer = S.peers.get(S.followId);
    if (peer) goTo(peer.x, peer.y);
    else S.followId = null;
  }
  if (S.emote && performance.now() > S.emoteUntil) S.emote = 0;
  for (const peer of S.peers.values()) {
    if (peer.emote && peer.emoteUntil && performance.now() > peer.emoteUntil) {
      peer.emote = 0;
      pushPeerToBlood(peer);
    }
  }

  const peersView = scenePeersWithIds().map((p) => ({
    slot: p.slot, x: p.x, y: p.y, dir: p.dir, walk: p.walk, moving: p.moving,
    avatar: p.avatar, status: p.status, near: p.near, name: p.name,
    look: p.look, title: p.title, sitting: p.sitting, emote: p.emote,
    speaking: !!S.qualityByPeer.get(p.id)?.speaking,
    typing: (S.typingById.get(String(p.id)) || 0) > Date.now(),
  }));
  // Grandma Rose, ambient cleaning NPC (deterministic, same for all)
  const grandma = grandmaState(Date.now() / 1000, S.objects);
  peersView.push({ ...grandma, avatar: 0, near: false, emote: 0,
    speaking: false, typing: false, look: null });
  const followPeer = S.followId != null ? S.peers.get(S.followId) : null;
  try {
    S.renderer.draw({
      objects: S.objects, zones: S.zones,
      me: {
        x: scene.x, y: scene.y, dir: scene.dir, walk: scene.walk, moving: scene.moving,
        avatar: S.avatar, status: S.status, name: S.name, look: S.look, title: S.title,
        sitting: scene.sitting, emote: S.emote, speaking: rtc.micOn,
        typing: document.activeElement === $("chat-input") && !!$("chat-input").value.trim(),
      },
      peers: peersView, time: scene.time, interactId: scene.interact,
      dayPhase: S.dayPhase, zoom: S.zoom, quality: S.quality,
      follow: followPeer ? { x: followPeer.x, y: followPeer.y } : null,
      target: scene.targetActive ? { x: scene.targetX, y: scene.targetY } : null,
      feed: S.feed ? { x: S.feed.x, y: S.feed.y,
        age: (performance.now() - S.feed.at) / 1000 } : null,
    });
  } catch (_) {
    showBanner("Rendering hit a problem; please refresh.", "warn");
    cancelAnimationFrame(rafId); rafId = null;
    return;
  }

  fpsFrames++;
  if (ts - fpsWindowStart >= 500) {
    S.fps = Math.round((fpsFrames * 1000) / (ts - fpsWindowStart));
    fpsFrames = 0; fpsWindowStart = ts;
  }
  S.frameMs = S.frameMs * 0.9 + (performance.now() - frameStart) * 0.1;

  updateLabels(scene);
  updateZoneAndInteract(scene);
  if (S.joined) net.move(scene.x, scene.y, scene.dir, scene.moving);

  syncNearPeers();
  if (ts - lastPeopleAt > 4000) { lastPeopleAt = ts; updatePeoplePanel(); }
  if (ts - lastTickAt > 250) { lastTickAt = ts; busEmit("tick", scene); }
}
// Proximity -> RTC peer set. Runs from frame() while visible and from a
// 500ms interval when rAF is paused (background/occluded tab), so peers are
// still created/closed there. The near-key + 250ms throttle keep the two
// drivers from duplicating work.
function syncNearPeers(force = false) {
  if (!S.scene || !S.inOffice) return;
  const near = scenePeersWithIds().filter((p) => p.near);
  const nearKey = near.map((p) => p.id).sort().join(",");
  const nearChanged = nearKey !== lastNearKey;
  const now = performance.now();
  if (!force && !nearChanged && now - lastRtcSyncAt <= 250) return;
  lastNearKey = nearKey;
  lastRtcSyncAt = now;
  rtc.setNearPeers(near.map((p) => ({ id: p.id, volume: p.vol ?? 1, pan: p.pan ?? 0 })));
  for (const p of near) { try { rtc.setSpatial?.(p.id, p.vol ?? 1, p.pan ?? 0); } catch (_) {} }
  renderVideoBar(false);
  if (nearChanged) updatePeoplePanel();
}
setInterval(() => {
  if (!S.inOffice || !S.wasm) return;
  if (!document.hidden && performance.now() - lastFrameAt <= 700) return;
  readScene();
  syncSittingFromScene();
  syncNearPeers();
}, 500);

let seatPromptActive = false;
function updateZoneAndInteract(scene) {
  const badge = $("zone-badge");
  const zoneName = ZONE_NAMES[scene.zone] || "Office";
  if (badge.textContent !== zoneName) {
    badge.textContent = zoneName;
    busEmit("zone", scene.zone);
  }
  const prompt = $("interact-prompt");
  // Seat prompt: near a free seat (or already seated). A real interactable
  // keeps priority, except the meeting table (id 4), whose action is sitting
  // itself, so the Sit/Stand prompt simply names that same action clearly.
  const seatNear = scene.sitting || !!nearestFreeSeat(scene.x, scene.y, 1.3);
  seatPromptActive = seatNear && (!scene.interact || scene.interact === 4);
  let label = null;
  if (seatPromptActive) {
    label = scene.sitting
      ? (isCoarsePointer() ? "Stand" : "Stand \u2014 X")
      : (isCoarsePointer() ? "Sit" : "Sit \u2014 X");
  } else if (scene.interact && INTERACT_LABELS[scene.interact]) {
    label = INTERACT_LABELS[scene.interact];
  }
  if (label) {
    if (prompt.textContent !== label) prompt.textContent = label;
    prompt.hidden = false;
  } else {
    prompt.hidden = true;
  }
  updateFeedButton(scene);
}

// ---------- feed the fish ----------
// The pond is wherever the authoritative map puts the nearest
// type-18 component — never a hardcoded rect, so moving/deleting
// the pond in the editor moves/removes feeding with it.
function nearestPond(x, y) {
  let best = null, bestD = Infinity;
  for (const o of S.objects) {
    if (o.type !== 18) continue;
    const d = rectDistance(x, y, o);
    if (d < bestD) { bestD = d; best = o; }
  }
  return best;
}
function pondDistance(x, y) {
  const pond = nearestPond(x, y);
  return pond ? rectDistance(x, y, pond) : Infinity;
}
function updateFeedButton(scene) {
  const btn = $("feed-btn");
  if (!btn) return;
  const near = pondDistance(scene.x, scene.y) < 2.4;
  btn.hidden = !near;
  if (near) btn.disabled = performance.now() < S.feedCooldownUntil;
}
function feedFish() {
  if (!S.scene || performance.now() < S.feedCooldownUntil) return;
  if (pondDistance(S.scene.x, S.scene.y) >= 2.4) return;
  // Pellets land on the water nearest the player, inset from the
  // pond edge so the koi gather on the player's side.
  const pond = nearestPond(S.scene.x, S.scene.y);
  if (!pond) return;
  const cx = pond.x + pond.w / 2, cy = pond.y + pond.h / 2;
  let dx = S.scene.x - cx, dy = S.scene.y - cy;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len; dy /= len;
  const fx = cx + dx * Math.max(0, pond.w / 2 - 1.1);
  const fy = cy + dy * Math.max(0, pond.h / 2 - 0.8);
  S.feed = { x: fx, y: fy, at: performance.now() };
  S.feedCooldownUntil = performance.now() + 6000;
  try { net.feed(fx, fy); } catch (_) {}
  updateFeedButton(S.scene);
}

// ---------- labels ----------
const labelPool = new Map();
function getLabel(key, isMe) {
  let el = labelPool.get(key);
  if (!el) {
    el = document.createElement("div");
    el.className = "label" + (isMe ? " me" : "");
    el.innerHTML = `<div class="bubble" hidden></div><span class="nametag"></span>`;
    $("labels").appendChild(el);
    labelPool.set(key, el);
  }
  return el;
}
function updateLabels(scene) {
  if (!S.renderer?.project) return;
  const now = performance.now();
  const seen = new Set();
  const place = (key, x, y, name, title, status, micOff, isMe, speaking) => {
    seen.add(key);
    const el = getLabel(key, isMe);
    el.classList.toggle("speaking", !!speaking);
    const p = S.renderer.project(x, y);
    if (!p || p.sx < -120 || p.sy < -80 || p.sx > innerWidth + 120 || p.sy > innerHeight + 80) {
      el.style.display = "none";
      return;
    }
    el.style.display = "";
    const lift = clamp((p.scale || 40) * 1.05, 34, 86);
    el.style.transform = `translate(${p.sx.toFixed(1)}px, ${(p.sy - lift).toFixed(1)}px) translate(-50%,-100%)`;
    const tag = el.querySelector(".nametag");
    const tagHtml = `<i class="st-dot st-${status | 0}"></i>${escapeHtml(name)}${title ? ` <span class="p-title">${escapeHtml(title)}</span>` : ""}${micOff ? ' <span class="mic-off">&#128263;</span>' : ""}`;
    if (tag._html !== tagHtml) { tag.innerHTML = tagHtml; tag._html = tagHtml; }
    const bubbleEl = el.querySelector(".bubble");
    const bubble = S.bubbles.get(key);
    if (bubble && bubble.until > now) {
      if (bubbleEl._text !== bubble.text) {
        bubbleEl.textContent = bubble.text;
        bubbleEl._text = bubble.text;
        bubbleEl.className = "bubble" + (bubble.emoji ? " emoji" : "");
      }
      bubbleEl.hidden = false;
    } else {
      bubbleEl.hidden = true;
      bubbleEl._text = null;
      if (bubble) S.bubbles.delete(key);
    }
  };
  place("me", scene.x, scene.y, S.name, S.title, S.status, !rtc.micOn, true, rtc.micOn);
  const grandma = grandmaState(Date.now() / 1000, S.objects);
  place("grandma-rose", grandma.x, grandma.y, grandma.name, grandma.title, 0, false, false, false);
  for (const p of scenePeersWithIds()) {
    const stream = S.remoteStreams.get(p.id);
    const audio = stream?.getAudioTracks()[0];
    const micOff = !audio || audio.muted || !audio.enabled;
    place(p.id, p.x, p.y, p.name, p.title, p.status, micOff, false, !!S.qualityByPeer.get(p.id)?.speaking);
  }
  for (const [key, el] of labelPool) {
    if (!seen.has(key)) { el.remove(); labelPool.delete(key); }
  }
}

// ---------- video bar ----------
// Honest per-peer AV state for the tile label: connecting / connected /
// camera-off (audio connected, no live video) / failed. Sources, in order of
// freshness: rtc.states(), the onState map, and the quality sample.
function peerAvStatus(id, stream) {
  let live = null;
  try { live = rtc.states?.()?.[id] || null; } catch (_) {}
  const q = S.qualityByPeer.get(id);
  // Live pc state wins; the onState map / last quality sample only fill in
  // when there is no peer entry (e.g. between close and recreation).
  const states = (live
    ? [live.ice, live.connection]
    : [S.rtcStateByPeer.get(id), q?.ice, q?.connection]).filter(Boolean);
  if (states.includes("failed")) return "failed";
  const connected = states.some((v) => v === "connected" || v === "completed");
  if (!connected) return "connecting";
  const hasVideo = !!stream?.getVideoTracks().some(
    (t) => t.readyState === "live" && t.enabled && !t.muted);
  const hasAudio = !!stream?.getAudioTracks().some((t) => t.readyState === "live");
  return !hasVideo && hasAudio ? "camera-off" : "connected";
}
let videoBarKey = "";
function renderVideoBar(force) {
  const bar = $("video-bar");
  if (!S.inOffice) return;
  const near = scenePeersWithIds().filter((p) => p.near);
  const local = rtc.localState();
  const key = [
    near.map((p) => p.id).join(","), local.camOn, local.screenOn, local.micOn, S.spotlightId,
    near.map((p) => {
      const s = S.remoteStreams.get(p.id);
      const q = S.qualityByPeer.get(p.id);
      const av = peerAvStatus(p.id, s);
      const score = (av === "connected" || av === "camera-off") && q
        ? Math.round(q.score ?? 0) : "-";
      return (s ? s.getTracks().map((t) => t.kind + (t.muted ? "m" : "")).join("+") : "-")
        + ":" + av + ":" + score;
    }).join(","),
  ].join("|");
  if (!force && key === videoBarKey) return;
  videoBarKey = key;
  const oldVideos = new Map();
  bar.querySelectorAll(".tile").forEach((t) => {
    const v = t.querySelector("video");
    if (v) oldVideos.set(t.dataset.key, v);
  });
  bar.innerHTML = "";
  if (!near.length && !local.camOn && !local.screenOn) { bar.style.display = "none"; return; }
  bar.style.display = "";
  const makeTile = (tileKey, name, avatar, stream, isMe, micOn, peerId) => {
    const tile = document.createElement("div");
    tile.className = "tile" + (isMe ? " me" : "") + (peerId != null && peerId === S.spotlightId ? " spotlight" : "");
    tile.dataset.key = tileKey;
    tile.title = isMe ? name : `${name} - click to spotlight`;
    const videoTrack = stream?.getVideoTracks().find((t) => t.readyState === "live" && t.enabled && !t.muted);
    if (videoTrack) {
      let v = oldVideos.get(tileKey);
      if (!v) { v = document.createElement("video"); v.autoplay = true; v.playsInline = true; }
      v.muted = true;
      if (v.srcObject !== stream) v.srcObject = stream;
      v.className = isMe && !local.screenOn ? "mirror" : "";
      v.play?.().catch(() => {});
      tile.appendChild(v);
    } else {
      const ph = document.createElement("div");
      ph.className = "tile-ph";
      ph.appendChild(avatarCanvas(avatar, 96));
      tile.appendChild(ph);
    }
    const nameEl = document.createElement("span");
    nameEl.className = "tile-name";
    nameEl.textContent = name;
    const micEl = document.createElement("span");
    micEl.className = "tile-mic";
    micEl.textContent = micOn ? "\u{1F399}" : "\u{1F507}";
    tile.append(nameEl, micEl);
    if (!isMe && peerId != null) {
      const av = peerAvStatus(peerId, stream);
      const statusEl = document.createElement("span");
      statusEl.className = `tile-status is-${av}`;
      if (av === "failed") {
        statusEl.append(document.createTextNode("Connection failed \u2014 "));
        const retry = document.createElement("button");
        retry.type = "button";
        retry.className = "tile-retry";
        retry.textContent = "Retry";
        retry.setAttribute("aria-label", `Retry connection with ${name}`);
        retry.addEventListener("click", (e) => {
          e.stopPropagation();
          let result = null;
          try { result = rtc.reconnectPeer?.(peerId); } catch (_) {}
          if (result == null) syncNearPeers(true);
          if (result !== "cooldown") S.rtcStateByPeer.set(peerId, "checking");
          renderVideoBar(true);
        });
        statusEl.appendChild(retry);
      } else {
        statusEl.textContent = av === "connected" ? "Connected"
          : av === "camera-off" ? "Camera off" : "Connecting\u2026";
      }
      tile.appendChild(statusEl);
      const q = S.qualityByPeer.get(peerId);
      if ((av === "connected" || av === "camera-off") && q && typeof q.score === "number") {
        const qEl = document.createElement("span");
        qEl.className = `tile-quality q-${q.level || "fair"}`;
        qEl.textContent = `${Math.round(q.score)}%`;
        qEl.title = `Connection quality ${Math.round(q.score)}%`;
        tile.appendChild(qEl);
      }
    }
    if (!isMe && peerId != null) {
      tile.addEventListener("click", () => {
        S.spotlightId = S.spotlightId === peerId ? null : peerId;
        try { rtc.setSpotlight?.(S.spotlightId); } catch (_) {}
        renderVideoBar(true);
      });
    }
    return tile;
  };
  bar.appendChild(makeTile("me", `${S.name} (me)`, S.avatar, local.stream, true, local.micOn, null));
  for (const p of near.slice(0, 8)) {
    const stream = S.remoteStreams.get(p.id) || null;
    const audio = stream?.getAudioTracks()[0];
    const micOn = !!audio && audio.enabled && !audio.muted;
    bar.appendChild(makeTile(String(p.id), p.name, p.avatar, stream, false, micOn, p.id));
  }
}

// ---------- people ----------
function updatePeoplePanel() {
  const list = $("people-list");
  if (!list) return;
  const nearSet = new Set(nearIds());
  const peers = [...S.peers.values()].sort((a, b) => a.name.localeCompare(b.name));
  $("people-count").textContent = String(peers.length + 1);
  $("people-total").textContent = `(${peers.length + 1})`;
  list.innerHTML = "";
  const row = (name, avatar, status, isMe, id, title, statusText) => {
    const li = document.createElement("li");
    if (isMe) li.className = "me";
    li.appendChild(avatarCanvas(avatar, 68));
    const nameEl = document.createElement("span");
    nameEl.className = "p-name";
    nameEl.textContent = isMe ? `${name} (me)` : name;
    if (title || statusText) {
      const sub = document.createElement("span");
      sub.className = "p-title";
      sub.textContent = statusText || title;
      nameEl.appendChild(document.createElement("br"));
      nameEl.appendChild(sub);
    }
    const meta = document.createElement("span");
    meta.className = "p-meta";
    meta.innerHTML = `<i class="st-dot st-${status | 0}"></i>${STATUS_NAMES[status | 0] || ""}`;
    li.append(nameEl);
    if (!isMe && nearSet.has(id)) {
      const chip = document.createElement("span");
      chip.className = "near-chip"; chip.textContent = "Near";
      li.appendChild(chip);
    }
    li.appendChild(meta);
    if (!isMe) {
      const actions = document.createElement("span");
      actions.className = "p-actions";
      const mkBtn = (icon, label, fn) => {
        const b = document.createElement("button");
        b.type = "button"; b.textContent = icon; b.title = label; b.setAttribute("aria-label", label);
        b.addEventListener("click", (e) => { e.stopPropagation(); fn(); });
        return b;
      };
      const peer = S.peers.get(id);
      actions.append(
        mkBtn("\u{1F4CD}", `Find ${name}`, () => { if (peer) goTo(peer.x, peer.y); $("people-panel").hidden = true; }),
        mkBtn("\u{1F463}", `Follow ${name}`, () => { setFollow(id); $("people-panel").hidden = true; }),
        mkBtn("\u270A", `Knock for ${name}`, () => { try { net.knock?.(id); } catch (_) {} toast(`Knocked for ${name}`); }),
      );
      li.appendChild(actions);
      li.title = "Private message";
      li.addEventListener("click", () => openDm(id));
    }
    return li;
  };
  list.appendChild(row(S.name || "Me", S.avatar, S.status, true, null, S.title, ""));
  for (const p of peers) list.appendChild(row(p.name, p.avatar, p.status, false, p.id, p.title, p.statusText));
}

// ---------- controls ----------
function updateMediaButtons(local) {
  local = local || rtc.localState();
  const mic = $("mic-btn"), cam = $("cam-btn"), screen = $("screen-btn");
  mic.className = "ctl-btn " + (local.micOn ? "on" : local.micDenied ? "denied" : "off");
  mic.querySelector(".ctl-label").textContent = local.micDenied && !local.micOn ? "Mic blocked" : "Mic";
  cam.className = "ctl-btn " + (local.camOn ? "on" : local.camDenied ? "denied" : "off");
  cam.querySelector(".ctl-label").textContent = local.camDenied && !local.camOn ? "Cam blocked" : "Camera";
  screen.className = "ctl-btn " + (local.screenOn ? "on" : "off");
  mic.setAttribute("aria-pressed", String(!!local.micOn));
  cam.setAttribute("aria-pressed", String(!!local.camOn));
  screen.setAttribute("aria-pressed", String(!!local.screenOn));
  mic.title = local.micDenied && !local.micOn ? "Microphone blocked - allow it in browser settings" : "Microphone (hold V to talk)";
  cam.title = local.camDenied && !local.camOn ? "Camera blocked - allow it in browser settings" : "Camera (C)";
  renderVideoBar(true);
}
function setStatus(status) {
  S.status = clamp(status | 0, 0, 2);
  if (S.wasm && typeof S.wasm.office_set_status === "function") S.wasm.office_set_status(S.handle, S.status);
  net.status(S.status);
  $("status-dot").className = "st-" + S.status;
  $("status-label").textContent = STATUS_NAMES[S.status];
  $("status-menu").hidden = true;
  $("status-btn")?.setAttribute("aria-expanded", "false");
  document.querySelectorAll("#status-menu button").forEach((b) =>
    b.setAttribute("aria-checked", String(parseInt(b.dataset.status, 10) === S.status)));
  updatePeoplePanel();
  if (S.status === 1) toast("Focused: only people in your private room can connect.");
  else if (S.status === 2) toast("Status set to Busy.");
  else toast("Status set to Available.");
}
function doReact(emoji) {
  net.react(emoji);
  showBubble("me", emoji, true);
  $("react-menu").hidden = true;
  $("react-btn")?.setAttribute("aria-expanded", "false");
}
function doEmote(kind) {
  S.emote = kind | 0;
  S.emoteUntil = performance.now() + 2600;
  try { net.emote?.(S.emote); } catch (_) {}
  showBubble("me", kind === 1 ? "\u{1F483}" : "\u{1F44B}", true);
}
function toggleSit() {
  if (!S.wasm || typeof S.wasm.office_sit !== "function") {
    toast("No seat nearby \u2014 stand next to a chair.");
    return false;
  }
  const wasSitting = !!S.sitting;
  const sitCode = S.wasm.office_sit(S.handle, wasSitting ? 0 : 1);
  readScene();
  syncSittingFromScene();
  if (!wasSitting && !S.sitting) {
    toast(sitCode === 2
      ? "That seat is taken \u2014 try another chair."
      : "No seat nearby \u2014 stand next to a chair.");
    return false;
  }
  if (S.sitting) {
    toast(isCoarsePointer() ? "Seated. Move or tap Stand to stand." : "Seated. Move or press X to stand.");
  } else {
    toast("Standing.");
  }
  return !!S.sitting;
}
function toggleRoomLock() {
  const zone = S.scene?.zone;
  const zoneInfo = S.zones.find((z) => z.id === zone);
  if (!zoneInfo?.private) { toast("Stand inside a private room to lock it."); return; }
  const locks = { ...(S.locks || {}) };
  const current = locks[zone] || locks[String(zone)];
  if (current?.locked && current.by !== S.myId) { toast("This room is locked by someone else."); return; }
  locks[zone] = current?.locked ? { locked: false } : { locked: true, by: S.myId, byName: S.name };
  S.locks = locks;
  try { net.sync?.("locks", locks); } catch (_) {}
  toast(locks[zone].locked ? `${ZONE_NAMES[zone]} locked.` : `${ZONE_NAMES[zone]} unlocked.`);
}

// ---------- interact ----------
function doInteract() {
  const id = S.scene?.interact | 0;
  if (!id || id === 4) {
    // Sitting: meeting table (id 4) or the seat prompt (E / prompt tap).
    if (id === 4 || seatPromptActive || S.sitting
      || (S.scene && nearestFreeSeat(S.scene.x, S.scene.y, 1.3))) {
      if (id) busEmit("interact", id);
      const seated = toggleSit();
      if (id === 4 && seated) toast("At the meeting table; nearby teammates can hear you.");
    }
    return;
  }
  busEmit("interact", id);
  if (id === 1) {
    if (!S.modules.collab) { openModal("board-modal"); redrawBoard(); }
  } else if (id === 2) {
    openModal("note-modal"); syncNoteModal(); $("note-text").focus();
  } else if (id === 3) {
    doReact("\u2615");
    toast("Coffee is ready. Enjoy!");
    sendChatText("Grabbed a coffee - anyone want one?", "near");
  } else if (id === 5) {
    toast("The lobby TV is showing office news.");
  }
}

// ---------- legacy whiteboard + notice ----------
let boardColor = BOARD_COLORS[0];
let drawing = null;
function boardCtx() { return $("board-canvas").getContext("2d"); }
function drawStrokeOnBoard(stroke) {
  const c = $("board-canvas");
  const g = boardCtx();
  if (stroke.clear) { g.clearRect(0, 0, c.width, c.height); return; }
  const pts = stroke.points || [];
  if (pts.length < 1) return;
  g.strokeStyle = stroke.color || "#22302b";
  g.lineWidth = (stroke.width || 0.004) * c.width;
  g.lineCap = "round"; g.lineJoin = "round";
  g.beginPath();
  g.moveTo(pts[0][0] * c.width, pts[0][1] * c.height);
  if (pts.length === 1) g.lineTo(pts[0][0] * c.width + 0.1, pts[0][1] * c.height + 0.1);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0] * c.width, pts[i][1] * c.height);
  g.stroke();
}
function redrawBoard() {
  const c = $("board-canvas");
  boardCtx().clearRect(0, 0, c.width, c.height);
  for (const s of S.board) drawStrokeOnBoard(s);
  if (drawing) drawStrokeOnBoard(drawing);
}
function setupBoard() {
  const colorsEl = $("board-colors");
  for (const color of BOARD_COLORS) {
    const b = document.createElement("button");
    b.className = "board-color" + (color === boardColor ? " selected" : "");
    b.style.background = color;
    b.setAttribute("aria-label", "Pen color");
    b.addEventListener("click", () => {
      boardColor = color;
      colorsEl.querySelectorAll(".board-color").forEach((el) => el.classList.toggle("selected", el === b));
    });
    colorsEl.appendChild(b);
  }
  $("board-clear").addEventListener("click", () => {
    S.board = [];
    redrawBoard();
    net.board({ clear: 1 });
    toast("Whiteboard cleared.");
  });
  const canvas = $("board-canvas");
  const pos = (e) => {
    const r = canvas.getBoundingClientRect();
    return [clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)];
  };
  canvas.addEventListener("pointerdown", (e) => {
    canvas.setPointerCapture(e.pointerId);
    drawing = { points: [pos(e)], color: boardColor, width: 0.0045 };
    drawStrokeOnBoard(drawing);
    e.preventDefault();
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!drawing) return;
    const p = pos(e);
    const last = drawing.points[drawing.points.length - 1];
    if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.003) return;
    drawing.points.push(p);
    drawStrokeOnBoard({ points: [last, p], color: drawing.color, width: drawing.width });
  });
  const finish = () => {
    if (!drawing) return;
    const stroke = drawing;
    drawing = null;
    S.board.push(stroke);
    net.board(stroke);
  };
  canvas.addEventListener("pointerup", finish);
  canvas.addEventListener("pointercancel", finish);
}
function syncNoteModal(fromRemote = false) {
  const ta = $("note-text");
  if (document.activeElement !== ta || fromRemote) ta.value = S.note || "";
  $("note-author").textContent = S.noteFrom ? `Last updated by ${S.noteFrom}` : "No note on the board yet.";
  $("note-count").textContent = `${ta.value.length}/300`;
}
function setupNote() {
  const ta = $("note-text");
  ta.addEventListener("input", () => { $("note-count").textContent = `${ta.value.length}/300`; });
  $("note-save").addEventListener("click", () => {
    const text = ta.value.trim().slice(0, 300);
    S.note = text; S.noteFrom = S.name;
    net.note(text);
    closeModal("note-modal");
    toast("Your note is on the board.");
  });
}
function openModal(id) { $(id).hidden = false; }
function closeModal(id) { $(id).hidden = true; }
function closeAllModals() { document.querySelectorAll(".modal").forEach((m) => { m.hidden = true; }); }
// Toast notifications were removed at the owner's request (they spammed
// the office). Every former toast call site stays silent; essential state
// is shown inline instead (button states, connection badge, error cards).
function toast(_text) {}
function showBanner(text, kind) {
  const el = $("banner");
  el.textContent = text;
  el.className = kind === "warn" ? "warn" : "";
  const close = document.createElement("button");
  close.className = "banner-close"; close.textContent = "\u2715";
  close.setAttribute("aria-label", "Dismiss");
  close.addEventListener("click", hideBanner);
  el.appendChild(close);
  el.hidden = false;
}
function hideBanner() { $("banner").hidden = true; }

// ---------- UI wiring ----------
function setupUi() {
  setupJoystick();
  setupBoard();
  setupNote();
  setupCanvasInput();
  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = $(btn.dataset.close);
      if (target.classList.contains("modal")) target.hidden = true;
      else if (btn.dataset.close === "chat-panel") setChatOpen(false);
      else target.hidden = true;
    });
  });
  document.querySelectorAll(".modal").forEach((m) => {
    m.addEventListener("pointerdown", (e) => { if (e.target === m) m.hidden = true; });
  });
  $("people-btn").addEventListener("click", () => {
    const p = $("people-panel");
    p.hidden = !p.hidden;
    $("people-btn").setAttribute("aria-expanded", String(!p.hidden));
    if (!p.hidden) setChatOpen(false);
    if (!p.hidden) updatePeoplePanel();
  });
  $("help-btn").addEventListener("click", () => openModal("help-modal"));
  $("invite-btn").addEventListener("click", async () => {
    const url = new URL(location.href);
    url.searchParams.delete("auto"); url.searchParams.delete("name"); url.searchParams.delete("avatar");
    url.searchParams.delete("room"); // invite always points at the one shared room
    const btn = $("invite-btn"), original = btn.innerHTML;
    try {
      await navigator.clipboard.writeText(url.toString());
      btn.innerHTML = "\u2713"; btn.title = "Invite link copied";
    } catch (_) {
      btn.innerHTML = "!"; btn.title = url.toString();
    }
    setTimeout(() => { btn.innerHTML = original; btn.title = "Copy invite link"; }, 1800);
  });
  $("search-btn").addEventListener("click", () => {
    if (S.modules.a11y?.openSearch) S.modules.a11y.openSearch();
    else window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", code: "KeyK", ctrlKey: true, bubbles: true }));
  });
  $("exit-btn").addEventListener("click", () => {
    rtc.stopAll();
    net.close();
    const url = new URL(location.href);
    url.searchParams.delete("auto");
    url.searchParams.delete("name");
    url.searchParams.delete("avatar");
    location.href = url.toString();
  });
  document.querySelectorAll(".chat-tab").forEach((btn) => {
    btn.addEventListener("click", () => setChatTab(btn.dataset.tab));
  });
  const syncSend = () => { $("chat-send").disabled = !$("chat-input").value.trim(); };
  $("chat-input").addEventListener("input", syncSend);
  syncSend();
  $("chat-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const input = $("chat-input");
    if (sendChatText(input.value)) { input.value = ""; syncSend(); }
  });
  $("chat-btn").addEventListener("click", () => {
    setChatOpen(!$("chat-panel").classList.contains("open"));
  });
  $("mic-btn").addEventListener("click", async () => {
    const on = await rtc.toggleMic();
    if (!on && rtc.micDenied) toast("Microphone permission was denied; enable it in browser settings. Everything else still works.");
    else toast(on ? "Microphone on; nearby teammates can hear you." : "Microphone off.");
    renderVideoBar(true);
  });
  $("cam-btn").addEventListener("click", async () => {
    const on = await rtc.toggleCam();
    if (!on && rtc.camDenied) toast("Camera permission was denied; enable it in browser settings. Everything else still works.");
    else toast(on ? "Camera on." : "Camera off.");
    renderVideoBar(true);
  });
  $("screen-btn").addEventListener("click", async () => {
    const was = rtc.screenOn;
    const on = await rtc.toggleScreen();
    if (on) toast("Sharing your screen with nearby teammates.");
    else if (was) toast("Screen sharing ended.");
    renderVideoBar(true);
  });
  $("status-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    $("react-menu").hidden = true;
    $("react-btn").setAttribute("aria-expanded", "false");
    $("status-menu").hidden = !$("status-menu").hidden;
    $("status-btn").setAttribute("aria-expanded", String(!$("status-menu").hidden));
  });
  document.querySelectorAll("#status-menu button").forEach((b) => {
    b.addEventListener("click", () => setStatus(parseInt(b.dataset.status, 10)));
  });
  const reactMenu = $("react-menu");
  for (const emoji of EMOJIS) {
    const b = document.createElement("button");
    b.textContent = emoji;
    b.setAttribute("aria-label", `React ${emoji}`);
    b.addEventListener("click", () => doReact(emoji));
    reactMenu.appendChild(b);
  }
  const danceBtn = document.createElement("button");
  danceBtn.textContent = "\u{1F483}";
  danceBtn.setAttribute("aria-label", "Dance");
  danceBtn.addEventListener("click", () => { doEmote(1); reactMenu.hidden = true; });
  const waveBtn = document.createElement("button");
  waveBtn.textContent = "\u{1F44B}";
  waveBtn.setAttribute("aria-label", "Wave");
  waveBtn.addEventListener("click", () => { doEmote(2); reactMenu.hidden = true; });
  const lockBtn = document.createElement("button");
  lockBtn.textContent = "\u{1F512}";
  lockBtn.setAttribute("aria-label", "Lock or unlock this private room");
  lockBtn.addEventListener("click", () => { toggleRoomLock(); reactMenu.hidden = true; });
  reactMenu.append(danceBtn, waveBtn, lockBtn);
  $("react-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    $("status-menu").hidden = true;
    $("status-btn").setAttribute("aria-expanded", "false");
    reactMenu.hidden = !reactMenu.hidden;
    $("react-btn").setAttribute("aria-expanded", String(!reactMenu.hidden));
  });
  document.addEventListener("pointerdown", (e) => {
    if (!e.target.closest(".ctl-wrap")) {
      $("status-menu").hidden = true; $("react-menu").hidden = true;
      $("status-btn").setAttribute("aria-expanded", "false");
      $("react-btn").setAttribute("aria-expanded", "false");
    }
  });
  let lastResumeAudioAt = 0;
  const resumeAudioOnGesture = () => {
    if (!S.inOffice) return;
    const now = performance.now();
    if (now - lastResumeAudioAt < 750) return;
    lastResumeAudioAt = now;
    try { rtc.resumeAudio?.(); } catch (_) {}
  };
  window.addEventListener("pointerdown", resumeAudioOnGesture, { passive: true });
  window.addEventListener("keydown", resumeAudioOnGesture);
  $("interact-prompt").addEventListener("click", doInteract);
  $("sit-btn").addEventListener("click", toggleSit);
  $("feed-btn")?.addEventListener("click", feedFish);
  window.addEventListener("resize", () => { S.renderer?.resize(); });
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) { lastTs = 0; accMs = 0; }
  });
}

// ---------- test hook ----------
window.__office = {
  ready: () => !!(S.readyFlag && S.wasm && S.renderer && S.joined),
  me: () => S.scene ? {
    id: S.myId, name: S.name, avatar: S.avatar, look: S.look, title: S.title, room: S.room,
    x: S.scene.x, y: S.scene.y, dir: S.scene.dir, zone: S.scene.zone,
    status: S.status, moving: S.scene.moving, interact: S.scene.interact,
    sitting: S.sitting, mapW: S.scene.mapW, mapH: S.scene.mapH,
  } : null,
  peers: () => scenePeersWithIds().map((p) => ({
    id: p.id, name: p.name, avatar: p.avatar, look: p.look, title: p.title,
    x: p.x, y: p.y, dir: p.dir, status: p.status, near: p.near, dist: p.dist,
    vol: p.vol, pan: p.pan, sitting: p.sitting, emote: p.emote,
  })),
  nearIds: () => nearIds(),
  rtcStates: () => rtc.states(),
  chatLog: () => S.chat.map((m) => ({ ...m })),
  sendChat: (text, scope = "all") => sendChatText(text, scope),
  teleport: (x, y) => {
    S.pendingSit = null;
    if (S.wasm && typeof S.wasm.office_teleport === "function") {
      S.wasm.office_teleport(S.handle, x, y);
      readScene();
      S.prevZone = S.scene.zone;
      S.prevPos = { x: S.scene.x, y: S.scene.y };
      if (S.joined) net.move(S.scene.x, S.scene.y, S.scene.dir, false);
      return true;
    }
    return false;
  },
  goTo: (x, y) => goTo(x, y),
  follow: (id) => setFollow(id),
  knock: (id) => { try { return net.knock?.(id); } catch (_) { return false; } },
  emote: (kind) => doEmote(kind),
  sit: () => toggleSit(),
  sync: (channel, data) => { try { return net.sync?.(channel, data); } catch (_) { return false; } },
  syncState: () => ({ ...S.syncState }),
  locks: () => ({ ...S.locks }),
  lockRoom: () => toggleRoomLock(),
  room: () => S.room,
  look: () => S.look,
  modules: () => Object.keys(S.modules),
  openAvatarCustomizer: () => S.modules.avatarCustomizer?.open?.(),
  openCollab: (tab) => S.modules.collab?.openPanel?.(tab),
  openGames: () => S.modules.games?.openPanel?.() || S.modules.games?.open?.(),
  fps: () => S.fps,
  frameMs: () => S.frameMs,
  ping: () => net.latencyMs ?? net.pingMs ?? null,
  join: (name, avatar) => joinOffice(name, avatar ?? 0),
  grandma: () => grandmaState(Date.now() / 1000, S.objects),
  objects: () => S.objects.map((o) => ({ ...o })),
  coreObjects: () => readCurrentObjects(),
  publishedMap: () => !!S.publishedMap,
  feedFish: () => feedFish(),
  feedState: () => S.feed ? { ...S.feed, age: (performance.now() - S.feed.at) / 1000 } : null,
};

// ---------- boot ----------
buildLogin();
// Entry UX must run on the login screen, before joining.
import("./modules/ux-entry.js").then((m) => { try { S.modules.uxEntry = m.init(ctx) || true; } catch (_) {} }).catch(() => {});
setupUi();
updateMediaButtons();
renderChat();
if (params.get("auto") === "1" || params.has("name")) {
  const name = (params.get("name") || localStorage.getItem("hamneshin-name") || "Guest").slice(0, 24);
  const avatar = clamp(parseInt(params.get("avatar") ?? "0", 10) || 0, 0, 7);
  selectedAvatar = avatar;
  if (params.get("auto") === "1") joinOffice(name, avatar);
  else $("name-input").value = name;
} else {
  bootLoader.set(60, "Ready when you are");
  setTimeout(() => { bootLoader.done("Ready when you are"); $("name-input").focus(); }, 250);
}
