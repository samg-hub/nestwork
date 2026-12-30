// Nestwork - accessibility & UX (agent 11, contract v2)
// init(ctx): global Ctrl+K search (people/areas/objects with go/jump/follow),
// keyboard shortcuts + help panel, interactive first-run welcome tour,
// focus/ARIA/contrast/reduced-motion, and mobile touch improvements. Styles are injected here.

const ZONE_NAMES = {
  0: "Lobby", 1: "Meeting room", 2: "Café",
  3: "Focus room A", 4: "Focus room B",
  5: "Open workspace", 6: "Café private nook",
  7: "Hallway", 8: "Library", 9: "Game room",
  10: "Terrace & yard", 11: "Collaboration studio",
  12: "Focus room C", 13: "Lounge",
};
// If ctx.S.zones is not ready yet (before the Wasm loads), use the locked v2 map.
const ZONE_FALLBACK = [
  { id: 0, x: 1, y: 29, w: 24, h: 14, private: 0 }, { id: 1, x: 49, y: 1, w: 14, h: 11, private: 1 },
  { id: 2, x: 37, y: 13, w: 12, h: 14, private: 0 }, { id: 3, x: 1, y: 1, w: 6, h: 7, private: 1 },
  { id: 4, x: 8, y: 1, w: 6, h: 7, private: 1 }, { id: 5, x: 30, y: 1, w: 18, h: 11, private: 0 },
  { id: 6, x: 41, y: 21, w: 8, h: 6, private: 1 }, { id: 7, x: 22, y: 25, w: 6, h: 4, private: 0 },
  { id: 8, x: 15, y: 1, w: 14, h: 11, private: 0 }, { id: 9, x: 1, y: 13, w: 14, h: 15, private: 0 },
  { id: 10, x: 26, y: 29, w: 22, h: 14, private: 0 }, { id: 11, x: 49, y: 13, w: 14, h: 14, private: 1 },
  { id: 12, x: 49, y: 29, w: 14, h: 14, private: 1 }, { id: 13, x: 16, y: 13, w: 20, h: 14, private: 0 },
];
const ZONE_ICONS = { 0: "🛋️", 1: "💬", 2: "☕", 3: "🎯", 4: "🎯", 5: "💻", 6: "🔒", 7: "🚶", 8: "📚", 9: "🎮", 10: "🌿", 11: "🎨", 12: "🎯", 13: "🛋️" };
// interact: 1..5 as in v1, 6..13 are new in v2
const INTERACT_INFO = {
  1: ["Shared whiteboard", "🖍️"], 2: ["Notice board", "📌"],
  3: ["Coffee", "☕"], 4: ["Meeting table", "💬"], 5: ["TV", "📺"],
  6: ["Games", "🎲"], 7: ["Piano & music", "🎹"],
  8: ["Task board", "🗂️"], 9: ["Poll", "🗳️"],
  10: ["Focus timer", "⏱️"], 11: ["Book & meeting notes", "📖"],
  12: ["Wishing fountain", "⛲"], 13: ["Day calendar", "🗓️"],
};
// Key objects without an interact id also appear in search (v2 types)
const TYPE_INFO = {
  18: ["Terrace pond", "💧"], 20: ["Arcade", "🕹️"],
  21: ["Game table", "♟️"], 22: ["Piano", "🎹"],
  23: ["Fountain", "⛲"], 25: ["Fireplace", "🔥"],
  27: ["Ping-pong table", "🏓"], 30: ["Task board", "🗂️"],
  31: ["Calendar", "🗓️"],
};
const STATUS_NAMES = ["Available", "Focusing", "Busy"];
const LS_PREFS = "nestwork-a11y";
const LS_TOUR = "nestwork-tour-done";
const LS_RECENT = "nestwork-a11y-recent";

const STR = {
  search: "Search", searchTitle: "Search people, areas or objects",
  searchPh: "Type a colleague, room or object…", noResults: "Nothing found; try another name.",
  people: "People", zones: "Areas", objects: "Key objects", recent: "Recent",
  go: "Go", jump: "Jump", follow: "Follow", near: "Near you",
  private: "Private", steps: (n) => `${n} steps away`, you: "You",
  searchHint: "↑↓ select · Enter go · Shift+Enter jump · Alt+Enter follow · Esc close",
  shortcuts: "Keyboard shortcuts", close: "Close", skip: "Skip", next: "Next", prev: "Back",
  finish: "Let's start!", stepOf: (a, b) => `Step ${a} of ${b}`,
  replayTour: "Replay the welcome tour",
  prefsTitle: "Accessibility", motion: "Reduce motion", contrast: "High contrast", largeText: "Larger text",
  auto: "Auto", on: "On", off: "Off",
  goingTo: (n) => `Walking to ${n}…`, jumpedTo: (n) => `Jumped to ${n}`,
  following: (n) => `Following ${n}`, unfollow: "Stopped following",
  zoneNow: (n) => `You are now in ${n}`, joined: (n) => `${n} joined the office`, left: (n) => `${n} left the office`,
  zoom: (n) => `Zoom ${n}%`, skipToOffice: "Skip to office",
  canvasLabel: "Virtual office map; walk with WASD or arrow keys, E to interact, Ctrl+K to search",
  minimapLabel: "Office minimap",
};

// Shortcuts: [group, [[keys, description], ...]] - only things actually implemented
const SHORTCUT_GROUPS = [
  ["Movement", [
    [["W", "A", "S", "D", "/", "↑", "↓", "←", "→"], "Walk"],
    [["Shift"], "Run"],
    [["E"], "Interact with a nearby object (whiteboard, coffee, games…)"],
    [["Q"], "Stop following"],
    [["+", "/", "−"], "Zoom map in / out"],
    [["0"], "Reset zoom"],
  ]],
  ["Find & go", [
    [["Ctrl+K", "/", "/"], "Search people, areas, objects"],
    [["Enter"], "Walk to the destination (in search)"],
    [["Shift+Enter"], "Jump straight there (in search)"],
    [["Alt+Enter"], "Follow the selected person (in search)"],
    [["P"], "People list"],
  ]],
  ["Chat & media", [
    [["Enter", "/", "T"], "Focus the chat box"],
    [["M"], "Toggle microphone"],
    [["V"], "Toggle camera"],
    [["B"], "Share screen"],
    [["1", "–", "4"], "Quick reactions ❤️ 👍 👏 🎉"],
    [["F"], "Wave 👋"],
    [["G"], "Dance 💃"],
  ]],
  ["General", [
    [["?", "/", "H"], "This shortcuts panel"],
    [["Esc"], "Close panels and dialogs"],
    [["Tab", "/", "Shift+Tab"], "Move between controls"],
  ]],
];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Generic search normalization: case, accents, zero-width marks, whitespace
function norm(s) {
  return String(s ?? "")
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[\u200c\u200d\u200e\u200f\ufeff]/g, " ")
    .replace(/\s+/g, " ").trim();
}
// Fuzzy score: exact match > word start > substring > letter subsequence
function fuzzyScore(query, text) {
  const q = norm(query), t = norm(text);
  if (!q) return 1;
  if (t === q) return 100;
  if (t.startsWith(q)) return 90;
  if (t.split(" ").some((w) => w.startsWith(q))) return 80;
  const idx = t.indexOf(q);
  if (idx >= 0) return 70 - Math.min(20, idx);
  let qi = 0, gaps = 0, last = -1;
  for (let i = 0; i < t.length && qi < q.length; i++) {
    if (t[i] === q[qi]) { if (last >= 0) gaps += i - last - 1; last = i; qi++; }
  }
  return qi === q.length ? Math.max(5, 50 - gaps * 2) : 0;
}

function h(tag, cls, text) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
}
function isTypingEl(el) {
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);
}
function isVisible(el) {
  if (!el || el.hidden) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  const cs = getComputedStyle(el);
  return cs.display !== "none" && cs.visibility !== "hidden" && Number(cs.opacity) > 0.05;
}

let initialized = false;

export function init(ctx = {}) {
  if (initialized) return window.__nestworkA11y;
  initialized = true;

  const S = ctx.S || {};
  const $id = (id) => {
    try { const el = typeof ctx.$ === "function" ? ctx.$(id) : null; if (el) return el; } catch (_) {}
    return document.getElementById(id);
  };
  const toast = (m) => { try { ctx.toast?.(m); } catch (_) {} };
  const t = () => STR;
  const num = (n) => String(n);

  // ───── Accessibility settings (ours + ctx.settings + system preference) ─────
  const prefs = { motion: "auto", contrast: "auto", largeText: false };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(LS_PREFS) || "{}")); } catch (_) {}
  const savePrefs = () => { try { localStorage.setItem(LS_PREFS, JSON.stringify(prefs)); } catch (_) {} };
  const mqMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const mqContrast = matchMedia("(prefers-contrast: more)");
  const mqCoarse = matchMedia("(pointer: coarse)");
  let settingsCache = {};
  const readSettings = () => {
    let s = {};
    try { s = JSON.parse(localStorage.getItem("nestwork-settings") || localStorage.getItem("hamneshin-settings") || "{}") || {}; } catch (_) {}
    try {
      const cs = typeof ctx.settings === "function" ? ctx.settings() : ctx.settings;
      if (cs && typeof cs === "object") s = { ...s, ...cs };
    } catch (_) {}
    settingsCache = s;
    return s;
  };
  const settingFlag = (keys) => keys.some((k) => settingsCache[k] === true || settingsCache[k] === "on" || settingsCache[k] === "reduce");

  injectStyle();
  const announcer = h("div", "a11y-sr-only");
  announcer.setAttribute("aria-live", "polite");
  announcer.setAttribute("aria-atomic", "true");
  document.body.appendChild(announcer);
  let announceTimer = null;
  const announce = (msg) => {
    if (!msg) return;
    clearTimeout(announceTimer);
    announcer.textContent = "";
    announceTimer = setTimeout(() => { announcer.textContent = msg; }, 40);
  };

  function applyPrefs() {
    readSettings();
    const reduced = prefs.motion === "on" ||
      (prefs.motion === "auto" && (mqMotion.matches || settingFlag(["reducedMotion", "reduceMotion", "motionReduce"])));
    const contrast = prefs.contrast === "on" ||
      (prefs.contrast === "auto" && (mqContrast.matches || settingFlag(["highContrast", "contrast"])));
    const root = document.documentElement;
    root.classList.toggle("a11y-reduced-motion", reduced);
    root.classList.toggle("a11y-high-contrast", contrast);
    root.classList.toggle("a11y-large-text", !!prefs.largeText);
    root.classList.toggle("a11y-touch", mqCoarse.matches);
    root.dataset.reducedMotion = reduced ? "1" : "0";
    try { ctx.emit?.("a11y-motion", { reduced }); } catch (_) {}
    return { reduced, contrast };
  }
  mqMotion.addEventListener?.("change", applyPrefs);
  mqContrast.addEventListener?.("change", applyPrefs);
  mqCoarse.addEventListener?.("change", applyPrefs);
  ctx.on?.("settings-change", applyPrefs);
  ctx.on?.("lang-change", () => { refreshDockLabels(); enhanceAria(); if (searchEl) renderSearch(); if (helpEl) renderHelp(); });

  // ───── Skip link + ARIA improvements on existing and future DOM ─────
  const skip = h("a", "a11y-skip", t().skipToOffice);
  skip.href = "#gl";
  skip.addEventListener("click", (e) => { e.preventDefault(); $id("gl")?.focus(); });
  document.body.prepend(skip);

  function enhanceAria() {
    const gl = $id("gl");
    if (gl) {
      gl.setAttribute("role", "application");
      gl.setAttribute("aria-label", t().canvasLabel);
      if (!gl.hasAttribute("tabindex")) gl.tabIndex = 0;
    }
    const mm = $id("minimap");
    if (mm && !mm.getAttribute("aria-label")) { mm.setAttribute("role", "img"); mm.setAttribute("aria-label", t().minimapLabel); }
    const log = $id("chat-log");
    if (log) { log.setAttribute("role", "log"); log.setAttribute("aria-live", "polite"); log.setAttribute("aria-label", "Chat messages"); }
    const toastEl = $id("toast");
    if (toastEl && !toastEl.getAttribute("role")) toastEl.setAttribute("role", "status");
    document.querySelectorAll(".modal").forEach((m) => {
      if (!m.getAttribute("role")) m.setAttribute("role", "dialog");
      m.setAttribute("aria-modal", "true");
    });
    document.querySelectorAll("button").forEach((b) => {
      if (!b.getAttribute("aria-label")) {
        const label = b.getAttribute("title") || b.textContent.trim().replace(/\s+/g, " ");
        if (label && label.length <= 40) b.setAttribute("aria-label", label);
      }
      if (b.classList.contains("ctl-btn") && /^(mic|cam|screen)-btn$/.test(b.id)) {
        b.setAttribute("aria-pressed", b.classList.contains("on") ? "true" : "false");
      }
      if (b.classList.contains("chat-tab")) {
        b.setAttribute("aria-selected", b.classList.contains("active") ? "true" : "false");
      }
    });
    document.querySelectorAll("input, textarea").forEach((inp) => {
      if (!inp.getAttribute("aria-label") && !inp.id) return;
      if (!inp.getAttribute("aria-label") && inp.placeholder && !document.querySelector(`label[for="${inp.id}"]`)) {
        inp.setAttribute("aria-label", inp.placeholder.replace(/…|\(Enter\)/g, "").trim());
      }
    });
    // People rows are keyboard-selectable too
    document.querySelectorAll("#people-list li:not(.me)").forEach((li) => {
      if (li.dataset.a11yKb) return;
      li.dataset.a11yKb = "1";
      li.tabIndex = 0;
      li.setAttribute("role", "button");
      const name = li.querySelector(".p-name")?.textContent || "";
      if (name) li.setAttribute("aria-label", `Private message to ${name}`);
      li.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); li.click(); }
      });
    });
  }
  let enhanceTimer = null;
  const scheduleEnhance = () => { clearTimeout(enhanceTimer); enhanceTimer = setTimeout(enhanceAria, 160); };
  const observer = new MutationObserver(scheduleEnhance);
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden"] });
  enhanceAria();

  // Prevent iOS auto-zoom without disabling manual zoom (accessibility)
  const viewport = document.querySelector('meta[name="viewport"]');
  if (viewport) viewport.setAttribute("content", "width=device-width, initial-scale=1, viewport-fit=cover");
  document.addEventListener("touchstart", () => document.documentElement.classList.add("a11y-touch"), { once: true, passive: true });

  const inOffice = () => !!(S.inOffice || S.joined || ($id("office") && !$id("office").hidden));
  const mePos = () => {
    try { const m = typeof ctx.me === "function" ? ctx.me() : null; if (m && isFinite(m.x)) return m; } catch (_) {}
    if (S.scene && isFinite(S.scene.x)) return S.scene;
    return null;
  };
  const distTo = (x, y) => {
    const m = mePos();
    return m ? Math.hypot(x - m.x, y - m.y) : null;
  };

  // ───── Search data: people + areas + key objects ─────
  function collectItems() {
    const items = [];
    const near = new Set();
    try { (ctx.nearIds?.() || []).forEach((id) => near.add(id)); } catch (_) {}
    let peers = [];
    try { peers = typeof ctx.peers === "function" ? ctx.peers() : []; } catch (_) {}
    if (!Array.isArray(peers)) peers = peers instanceof Map ? [...peers.values()] : [];
    if (!peers.length && S.peers instanceof Map) peers = [...S.peers.values()];
    const myId = S.myId ?? mePos()?.id;
    for (const p of peers) {
      if (!p || p.id == null || p.id === myId || !isFinite(p.x) || !isFinite(p.y)) continue;
      const status = STATUS_NAMES[clamp(p.status | 0, 0, 2)];
      const sub = [p.title, status, near.has(p.id) || p.near ? t().near : null].filter(Boolean).join(" · ");
      items.push({
        kind: "person", key: `person:${p.id}`, id: p.id, icon: "🧑",
        title: String(p.name || "Colleague"),
        sub, x: p.x, y: p.y + 1.3, rawX: p.x, rawY: p.y,
        dist: isFinite(p.dist) ? p.dist : distTo(p.x, p.y),
        searchText: `${p.name || ""} ${p.title || ""} ${status}`,
      });
    }
    const zones = Array.isArray(S.zones) && S.zones.length ? S.zones : ZONE_FALLBACK;
    for (const z of zones) {
      const name = z.name || ZONE_NAMES[z.id] || `Area ${num(z.id)}`;
      const cx = z.x + z.w / 2, cy = z.y + z.h / 2;
      items.push({
        kind: "zone", key: `zone:${z.id}`, id: z.id, icon: ZONE_ICONS[z.id] || "📍",
        title: name, sub: z.private ? `🔒 ${t().private}` : "",
        x: cx, y: cy, rawX: cx, rawY: cy, dist: distTo(cx, cy),
        searchText: name,
      });
    }
    const objects = Array.isArray(S.objects) ? S.objects : [];
    const bestByLabel = new Map();
    for (const o of objects) {
      const info = INTERACT_INFO[o.interact] || TYPE_INFO[o.type];
      if (!info || !isFinite(o.x) || !isFinite(o.y)) continue;
      const cx = o.x + (o.w || 1) / 2, cy = o.y + (o.h || 1) / 2;
      const item = {
        kind: "object", key: `object:${o.interact || "t" + o.type}`, id: o.interact || o.type,
        icon: info[1], title: info[0], sub: "",
        // Stand beside the object, not on it, so interact (E) triggers
        x: cx, y: o.y + (o.h || 1) + 0.7, rawX: cx, rawY: cy, dist: distTo(cx, cy),
        searchText: info[0],
      };
      const prev = bestByLabel.get(item.key);
      if (!prev || (item.dist ?? 1e9) < (prev.dist ?? 1e9)) bestByLabel.set(item.key, item);
    }
    items.push(...bestByLabel.values());
    return items;
  }

  // ───── Acting on a destination: go / jump / follow ─────
  let followingId = null;
  function rememberRecent(item) {
    try {
      const list = JSON.parse(localStorage.getItem(LS_RECENT) || "[]").filter((k) => k !== item.key);
      list.unshift(item.key);
      localStorage.setItem(LS_RECENT, JSON.stringify(list.slice(0, 6)));
    } catch (_) {}
  }
  function actOnItem(item, mode) {
    if (!item) return;
    rememberRecent(item);
    closeSearch();
    if (mode === "follow" && item.kind === "person") {
      followingId = item.id;
      try { ctx.follow?.(item.id); } catch (_) {}
      try { ctx.goTo?.(item.x, item.y); } catch (_) {}
      toast(`👁️ ${t().following(item.title)}`);
      announce(t().following(item.title));
      return;
    }
    if (mode === "jump") {
      let ok = false;
      try { if (typeof ctx.teleport === "function") { ctx.teleport(item.x, item.y); ok = true; } } catch (_) {}
      if (!ok) try { ctx.goTo?.(item.x, item.y); } catch (_) {}
      if (item.kind === "person") { followingId = item.id; try { ctx.follow?.(item.id); } catch (_) {} }
      toast(`⚡ ${t().jumpedTo(item.title)}`);
      announce(t().jumpedTo(item.title));
      return;
    }
    // Walk there (BFS pathfinding in Blood); jump if goTo is unavailable
    let ok = false;
    try { if (typeof ctx.goTo === "function") { ctx.goTo(item.x, item.y); ok = true; } } catch (_) {}
    if (!ok) try { ctx.teleport?.(item.x, item.y); } catch (_) {}
    if (item.kind === "person") { followingId = item.id; try { ctx.follow?.(item.id); } catch (_) {} }
    toast(`🚶 ${t().goingTo(item.title)}`);
    announce(t().goingTo(item.title));
  }
  function stopFollow() {
    if (followingId == null) return;
    followingId = null;
    try { ctx.follow?.(null); } catch (_) {}
    toast(`👁️ ${t().unfollow}`);
    announce(t().unfollow);
  }

  // ───── Global Ctrl+K search ─────
  let searchEl = null, searchInput = null, searchList = null;
  let searchResults = [], activeIdx = 0, lastFocus = null;

  function openSearch() {
    if (!inOffice()) { toast("Join the office first 🙂"); return; }
    closeHelp();
    if (!searchEl) buildSearch();
    lastFocus = document.activeElement;
    searchEl.hidden = false;
    searchInput.value = "";
    renderSearch();
    requestAnimationFrame(() => searchInput.focus());
  }
  function closeSearch() {
    if (!searchEl || searchEl.hidden) return;
    searchEl.hidden = true;
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus?.();
    else $id("gl")?.focus();
  }
  function buildSearch() {
    searchEl = h("div", "a11y-overlay");
    searchEl.hidden = true;
    const card = h("div", "a11y-card a11y-search-card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", t().searchTitle);
    const head = h("div", "a11y-search-head");
    head.append(h("span", "a11y-search-icon", "🔍"));
    searchInput = h("input", "a11y-search-input");
    searchInput.type = "text";
    searchInput.autocomplete = "off";
    searchInput.setAttribute("role", "combobox");
    searchInput.setAttribute("aria-expanded", "true");
    searchInput.setAttribute("aria-controls", "a11y-search-list");
    searchInput.setAttribute("aria-autocomplete", "list");
    searchInput.addEventListener("input", renderSearch);
    searchInput.addEventListener("keydown", onSearchKey);
    const closeBtn = h("button", "a11y-icon-btn", "✕");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", t().close);
    closeBtn.addEventListener("click", closeSearch);
    head.append(searchInput, closeBtn);
    searchList = h("div", "a11y-search-list");
    searchList.id = "a11y-search-list";
    searchList.setAttribute("role", "listbox");
    searchList.setAttribute("aria-label", t().searchTitle);
    const foot = h("div", "a11y-search-foot");
    card.append(head, searchList, foot);
    searchEl.appendChild(card);
    searchEl.addEventListener("pointerdown", (e) => { if (e.target === searchEl) closeSearch(); });
    document.body.appendChild(searchEl);
  }
  function renderSearch() {
    if (!searchEl) return;
    searchInput.placeholder = t().searchPh;
    searchInput.setAttribute("aria-label", t().searchTitle);
    searchEl.querySelector(".a11y-search-foot").textContent = t().searchHint;
    const q = searchInput.value.trim();
    let recent = [];
    try { recent = JSON.parse(localStorage.getItem(LS_RECENT) || "[]"); } catch (_) {}
    const scored = collectItems()
      .map((item) => ({
        item,
        score: fuzzyScore(q, item.searchText) + (recent.includes(item.key) ? (q ? 4 : 30 - recent.indexOf(item.key) * 3) : 0),
      }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score || (a.item.dist ?? 1e9) - (b.item.dist ?? 1e9));
    searchResults = scored.map((r) => r.item);
    activeIdx = clamp(activeIdx, 0, Math.max(0, searchResults.length - 1));
    if (q) activeIdx = 0;
    searchList.innerHTML = "";
    if (!searchResults.length) {
      searchList.appendChild(h("div", "a11y-empty", t().noResults));
      searchInput.removeAttribute("aria-activedescendant");
      return;
    }
    const groupLabel = { person: t().people, zone: t().zones, object: t().objects };
    let lastKind = null;
    // Without a query show grouped; with a query, sort by score
    const ordered = q ? searchResults : [...searchResults].sort((a, b) =>
      ({ person: 0, zone: 1, object: 2 }[a.kind] - { person: 0, zone: 1, object: 2 }[b.kind]) ||
      (a.dist ?? 1e9) - (b.dist ?? 1e9));
    searchResults = ordered;
    ordered.forEach((item, i) => {
      if (!q && item.kind !== lastKind) {
        lastKind = item.kind;
        const g = h("div", "a11y-group", groupLabel[item.kind]);
        g.setAttribute("aria-hidden", "true");
        searchList.appendChild(g);
      }
      const row = h("div", "a11y-result" + (i === activeIdx ? " active" : ""));
      row.id = `a11y-opt-${i}`;
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", i === activeIdx ? "true" : "false");
      row.append(h("span", "a11y-result-icon", item.icon));
      const main = h("span", "a11y-result-main");
      main.append(h("span", "a11y-result-title", item.title));
      const subParts = [item.sub, item.dist != null && item.dist > 1.5 ? t().steps(num(Math.round(item.dist))) : null].filter(Boolean);
      if (subParts.length) main.append(h("span", "a11y-result-sub", subParts.join(" · ")));
      row.appendChild(main);
      const actions = h("span", "a11y-result-actions");
      const mkBtn = (label, icon, mode) => {
        const b = h("button", "a11y-action-btn", `${icon} ${label}`);
        b.type = "button";
        b.tabIndex = -1;
        b.setAttribute("aria-label", `${label}: ${item.title}`);
        b.addEventListener("click", (e) => { e.stopPropagation(); actOnItem(item, mode); });
        return b;
      };
      actions.append(mkBtn(t().go, "🚶", "go"), mkBtn(t().jump, "⚡", "jump"));
      if (item.kind === "person") actions.append(mkBtn(t().follow, "👁️", "follow"));
      row.appendChild(actions);
      row.addEventListener("pointerenter", () => setActive(i, false));
      row.addEventListener("click", () => actOnItem(item, "go"));
      searchList.appendChild(row);
    });
    searchInput.setAttribute("aria-activedescendant", `a11y-opt-${activeIdx}`);
  }
  function setActive(i, scroll = true) {
    if (!searchResults.length) return;
    activeIdx = clamp(i, 0, searchResults.length - 1);
    searchList.querySelectorAll(".a11y-result").forEach((row, j) => {
      row.classList.toggle("active", j === activeIdx);
      row.setAttribute("aria-selected", j === activeIdx ? "true" : "false");
      if (j === activeIdx && scroll) row.scrollIntoView({ block: "nearest" });
    });
    searchInput.setAttribute("aria-activedescendant", `a11y-opt-${activeIdx}`);
  }
  function onSearchKey(e) {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive(activeIdx + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive(activeIdx - 1); }
    else if (e.key === "Home") { e.preventDefault(); setActive(0); }
    else if (e.key === "End") { e.preventDefault(); setActive(searchResults.length - 1); }
    else if (e.key === "Enter") {
      e.preventDefault();
      const item = searchResults[activeIdx];
      actOnItem(item, e.altKey ? "follow" : e.shiftKey ? "jump" : "go");
    } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeSearch(); }
    else if (e.key === "Tab") { e.preventDefault(); } // keep focus inside search
  }

  // ───── Shortcuts panel + accessibility settings ─────
  let helpEl = null;
  function openHelp() {
    closeSearch();
    if (!helpEl) buildHelp();
    lastFocus = document.activeElement;
    helpEl.hidden = false;
    renderHelp();
    requestAnimationFrame(() => helpEl.querySelector(".a11y-icon-btn")?.focus());
  }
  function closeHelp() {
    if (!helpEl || helpEl.hidden) return;
    helpEl.hidden = true;
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus?.();
  }
  function buildHelp() {
    helpEl = h("div", "a11y-overlay");
    helpEl.hidden = true;
    helpEl.addEventListener("pointerdown", (e) => { if (e.target === helpEl) closeHelp(); });
    document.body.appendChild(helpEl);
  }
  function prefToggle(label, get, cycle) {
    const row = h("div", "a11y-pref-row");
    row.append(h("span", "a11y-pref-label", label));
    const btn = h("button", "a11y-pref-btn");
    btn.type = "button";
    const paint = () => {
      const v = get();
      btn.textContent = v === "auto" ? t().auto : v === "on" || v === true ? t().on : t().off;
      btn.setAttribute("aria-pressed", v === "on" || v === true ? "true" : "false");
      btn.setAttribute("aria-label", `${label}: ${btn.textContent}`);
    };
    btn.addEventListener("click", () => { cycle(); savePrefs(); applyPrefs(); paint(); });
    paint();
    row.appendChild(btn);
    return row;
  }
  const cycle3 = (key) => () => { prefs[key] = prefs[key] === "auto" ? "on" : prefs[key] === "on" ? "off" : "auto"; };
  function renderHelp() {
    if (!helpEl) return;
    helpEl.innerHTML = "";
    const card = h("div", "a11y-card a11y-help-card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", t().shortcuts);
    const head = h("div", "a11y-card-head");
    head.append(h("h2", "a11y-card-title", `⌨️ ${t().shortcuts}`));
    const closeBtn = h("button", "a11y-icon-btn", "✕");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", t().close);
    closeBtn.addEventListener("click", closeHelp);
    head.appendChild(closeBtn);
    card.appendChild(head);
    const body = h("div", "a11y-help-body");
    for (const [groupName, rows] of SHORTCUT_GROUPS) {
      body.appendChild(h("h3", "a11y-group", groupName));
      const table = h("div", "a11y-keys");
      for (const [keys, desc] of rows) {
        const row = h("div", "a11y-key-row");
        const kbdWrap = h("span", "a11y-kbds");
        keys.forEach((k) => { if (k === "/" || k === "–") kbdWrap.append(h("span", "a11y-kbd-sep", k)); else kbdWrap.append(h("kbd", "a11y-kbd", k)); });
        row.append(kbdWrap, h("span", "a11y-key-desc", desc));
        table.appendChild(row);
      }
      body.appendChild(table);
    }
    body.appendChild(h("h3", "a11y-group", `♿ ${t().prefsTitle}`));
    body.append(
      prefToggle(t().motion, () => prefs.motion, cycle3("motion")),
      prefToggle(t().contrast, () => prefs.contrast, cycle3("contrast")),
      prefToggle(t().largeText, () => prefs.largeText, () => { prefs.largeText = !prefs.largeText; }),
    );
    const replay = h("button", "a11y-replay-btn", `👋 ${t().replayTour}`);
    replay.type = "button";
    replay.addEventListener("click", () => { closeHelp(); startTour(true); });
    body.appendChild(replay);
    card.appendChild(body);
    helpEl.appendChild(card);
  }

  // ───── Interactive welcome tour (first run only, skippable) ─────
  const TOUR_STEPS = [
    { icon: "👋", sel: null, title: "Welcome to Nestwork!",
      text: "This is our virtual office — we walk around, talk and work side by side. A few quick steps to show you around." },
    { icon: "🚶", sel: ["#joystick", "#gl"], title: "Walking",
      text: "Walk with WASD or the arrow keys, hold Shift to run. On mobile, use the joystick." },
    { icon: "🎙️", sel: ["#mic-btn", "#controls"], title: "Proximity voice & video",
      text: "Turn your mic and camera on here. Only nearby colleagues (within 5 steps) can hear you — closer means louder." },
    { icon: "💬", sel: ["#chat-panel", "#chat-btn"], title: "Chat",
      text: "\u201cAll\u201d reaches the whole office, \u201cNear\u201d only people beside you. Press Enter to jump into the chat box." },
    { icon: "✋", sel: ["#interact-btn", "#interact-prompt", "#gl"], title: "Interact with objects",
      text: "Next to the whiteboard, coffee, piano or game table, press E (or the ✋ button on mobile)." },
    { icon: "🔍", sel: ["#a11y-search", "[data-dock-id='a11y-search']", "[data-id='a11y-search']", ".a11y-fab-search"], title: "Find anyone, anywhere",
      text: "Press Ctrl+K and type a colleague, room or object — walk there, jump, or follow. Press ? for all shortcuts." },
    { icon: "🔒", sel: ["#people-btn"], title: "People & privacy",
      text: "See who is in the office here. The meeting and focus rooms are private: outside voices stay out." },
    { icon: "🎉", sel: null, title: "You're ready!",
      text: "Say hello to your nearest colleague. Press ? anytime for shortcuts and accessibility settings." },
  ];
  let tourEl = null, tourStep = 0, tourActive = false;
  const tourDone = () => { try { return localStorage.getItem(LS_TOUR) === "1"; } catch (_) { return false; } };
  const markTourDone = () => { try { localStorage.setItem(LS_TOUR, "1"); } catch (_) {} };

  function startTour(force = false) {
    if (tourActive) return;
    if (!force && tourDone()) return;
    if (!inOffice()) return;
    tourActive = true;
    tourStep = 0;
    if (!tourEl) {
      tourEl = h("div", "a11y-tour");
      document.body.appendChild(tourEl);
      window.addEventListener("resize", () => { if (tourActive) renderTourStep(); });
    }
    tourEl.hidden = false;
    renderTourStep();
  }
  function endTour() {
    tourActive = false;
    markTourDone();
    if (tourEl) tourEl.hidden = true;
    $id("gl")?.focus();
  }
  function renderTourStep() {
    const step = TOUR_STEPS[tourStep];
    const { title, text } = step;
    tourEl.innerHTML = "";
    let target = null;
    if (step.sel) for (const sel of step.sel) { const el = document.querySelector(sel); if (isVisible(el)) { target = el; break; } }
    if (target) {
      const r = target.getBoundingClientRect();
      const ring = h("div", "a11y-tour-ring");
      ring.style.left = `${r.left - 8}px`;
      ring.style.top = `${r.top - 8}px`;
      ring.style.width = `${r.width + 16}px`;
      ring.style.height = `${r.height + 16}px`;
      tourEl.appendChild(ring);
    } else {
      tourEl.appendChild(h("div", "a11y-tour-dim"));
    }
    const card = h("div", "a11y-tour-card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", title);
    const head = h("div", "a11y-tour-head");
    head.append(h("span", "a11y-tour-icon", step.icon), h("h2", "a11y-tour-title", title));
    const skipBtn = h("button", "a11y-tour-skip", t().skip);
    skipBtn.type = "button";
    skipBtn.addEventListener("click", endTour);
    head.appendChild(skipBtn);
    card.append(head, h("p", "a11y-tour-text", text));
    const foot = h("div", "a11y-tour-foot");
    const dots = h("div", "a11y-tour-dots");
    dots.setAttribute("aria-label", t().stepOf(num(tourStep + 1), num(TOUR_STEPS.length)));
    TOUR_STEPS.forEach((_, i) => dots.append(h("span", "a11y-dot" + (i === tourStep ? " active" : ""))));
    const nav = h("div", "a11y-tour-nav");
    if (tourStep > 0) {
      const prev = h("button", "a11y-tour-btn ghost", t().prev);
      prev.type = "button";
      prev.addEventListener("click", () => { tourStep--; renderTourStep(); });
      nav.appendChild(prev);
    }
    const last = tourStep === TOUR_STEPS.length - 1;
    const next = h("button", "a11y-tour-btn primary", last ? t().finish : t().next);
    next.type = "button";
    next.addEventListener("click", () => { if (last) endTour(); else { tourStep++; renderTourStep(); } });
    nav.appendChild(next);
    foot.append(dots, nav);
    card.appendChild(foot);
    tourEl.appendChild(card);
    // Card placement: below the target if it fits, otherwise above; centered with no target
    if (target) {
      const r = target.getBoundingClientRect();
      const cw = Math.min(360, innerWidth - 24);
      card.style.width = `${cw}px`;
      card.style.left = `${clamp(r.left + r.width / 2 - cw / 2, 12, innerWidth - cw - 12)}px`;
      const below = r.bottom + 18, cardH = card.offsetHeight || 190;
      card.style.top = below + cardH < innerHeight - 12 ? `${below}px` : `${Math.max(12, r.top - cardH - 18)}px`;
    } else {
      card.classList.add("centered");
    }
    next.focus();
    announce(`${t().stepOf(num(tourStep + 1), num(TOUR_STEPS.length))}: ${title}. ${text}`);
  }
  let tourTimer = null;
  function maybeStartTour() {
    const params = new URLSearchParams(location.search);
    if (params.has("notour")) return;
    const force = params.get("tour") === "1";
    if (!force && tourDone()) return;
    clearTimeout(tourTimer);
    let tries = 0;
    const attempt = () => {
      if (tourActive || (!force && tourDone())) return;
      const modalOpen = [...document.querySelectorAll(".modal")].some((m) => !m.hidden);
      if (inOffice() && !document.hidden && !modalOpen) startTour(force);
      else if (++tries < 20) tourTimer = setTimeout(attempt, 700);
    };
    tourTimer = setTimeout(attempt, 900);
  }
  ctx.on?.("join", maybeStartTour);
  if (inOffice()) maybeStartTour();

  // ───── Screen-reader announcements: area, join/leave ─────
  let lastZone = null;
  ctx.on?.("zone", (data) => {
    const id = typeof data === "number" ? data : data?.zone ?? data?.id;
    if (id == null || id === lastZone) return;
    const first = lastZone == null;
    lastZone = id;
    if (!first) announce(t().zoneNow(ZONE_NAMES[id] || data?.name || ""));
  });
  ctx.on?.("peer-join", (data) => {
    const name = data?.peer?.name || data?.name;
    if (name) announce(t().joined(name));
  });
  ctx.on?.("peer-leave", (data) => {
    const name = data?.peer?.name || data?.name;
    if (name) announce(t().left(name));
  });

  // ───── Dock buttons (or floating, if there is no dock) ─────
  const dockBtns = {};
  function refreshDockLabels() {
    for (const [key, el] of Object.entries(dockBtns)) {
      if (!el) continue;
      const label = key === "search" ? `${t().search} (Ctrl+K)` : t().shortcuts;
      el.title = label;
      el.setAttribute("aria-label", label);
      const labelEl = el.querySelector?.(".dock-label, .ctl-label");
      if (labelEl) labelEl.textContent = key === "search" ? t().search : t().shortcuts;
    }
    skip.textContent = t().skipToOffice;
  }
  function addButtons() {
    const defs = [
      ["search", "a11y-search", "🔍", () => `${t().search} (Ctrl+K)`, openSearch],
      ["help", "a11y-help", "⌨️", () => t().shortcuts, openHelp],
    ];
    let dockOk = typeof ctx.addDockButton === "function";
    for (const [key, id, icon, labelFn, onClick] of defs) {
      if (dockOk) {
        try {
          const el = ctx.addDockButton({ id, icon, label: labelFn(), onClick });
          if (el instanceof HTMLElement) dockBtns[key] = el;
          continue;
        } catch (_) { dockOk = false; }
      }
      const b = h("button", `a11y-fab a11y-fab-${key}`, icon);
      b.type = "button";
      b.id = id;
      b.title = labelFn();
      b.setAttribute("aria-label", labelFn());
      b.addEventListener("click", onClick);
      document.body.appendChild(b);
      dockBtns[key] = b;
    }
    refreshDockLabels();
  }
  addButtons();

  // ───── Keyboard shortcuts ─────
  let zoom = 1;
  function setZoom(z) {
    zoom = clamp(z, 0.5, 2.5);
    let applied = false;
    try { if (typeof S.renderer?.setZoom === "function") { S.renderer.setZoom(zoom); applied = true; } } catch (_) {}
    try { ctx.emit?.("zoom", { zoom }); } catch (_) {}
    if (applied) announce(t().zoom(num(Math.round(zoom * 100))));
  }
  const clickBtn = (id) => { const b = $id(id); if (b && inOffice()) { b.click(); return true; } return false; };
  const anyOverlayOpen = () => tourActive || (searchEl && !searchEl.hidden) || (helpEl && !helpEl.hidden);
  const MOVE_CODES = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyE"]);

  // While our overlay is open, movement keys must not move the avatar and Tab stays inside
  window.addEventListener("keydown", (e) => {
    if (!anyOverlayOpen()) return;
    if (e.key === "Escape") {
      e.preventDefault(); e.stopPropagation();
      if (tourActive) endTour(); else if (searchEl && !searchEl.hidden) closeSearch(); else closeHelp();
      return;
    }
    if (e.key === "Tab" && !isTypingEl(e.target)) {
      const root = tourActive ? tourEl : helpEl && !helpEl.hidden ? helpEl : searchEl;
      const focusables = [...root.querySelectorAll("button, input, [tabindex]")].filter(isVisible);
      if (!focusables.length) return;
      const idx = focusables.indexOf(document.activeElement);
      e.preventDefault();
      const nextEl = focusables[(idx + (e.shiftKey ? -1 : 1) + focusables.length) % focusables.length];
      nextEl.focus();
      return;
    }
    if (!isTypingEl(e.target) && MOVE_CODES.has(e.code)) { e.preventDefault(); e.stopPropagation(); }
  }, true);

  window.addEventListener("keydown", (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (mod && !e.altKey && e.code === "KeyK") { e.preventDefault(); (searchEl && !searchEl.hidden) ? closeSearch() : openSearch(); return; }
    if (mod && e.code === "Slash") { e.preventDefault(); openHelp(); return; }
    if (mod || e.altKey || anyOverlayOpen() || isTypingEl(e.target)) return;
    if (!inOffice()) {
      if (e.key === "?" || e.code === "KeyH") { /* help opens before joining too */ }
      else return;
    }
    switch (e.code) {
      case "Slash": // "/" searches, "?" (Shift+/) opens help
        e.preventDefault();
        if (e.shiftKey) openHelp(); else openSearch();
        break;
      case "KeyH": if (!e.repeat) openHelp(); break;
      case "KeyM": if (!e.repeat) clickBtn("mic-btn"); break;
      case "KeyV": if (!e.repeat) clickBtn("cam-btn"); break;
      case "KeyB": if (!e.repeat) clickBtn("screen-btn"); break;
      case "KeyP": if (!e.repeat) clickBtn("people-btn"); break;
      case "KeyT":
        if (!e.repeat) { e.preventDefault(); $id("chat-panel")?.classList.add("open"); $id("chat-input")?.focus(); }
        break;
      case "KeyQ": if (!e.repeat) stopFollow(); break;
      case "KeyF": if (!e.repeat) { try { ctx.emote?.(2); } catch (_) {} try { ctx.react?.("👋"); } catch (_) {} } break;
      case "KeyG": if (!e.repeat) { try { ctx.emote?.(1); } catch (_) {} try { ctx.react?.("💃"); } catch (_) {} } break;
      case "Digit1": case "Digit2": case "Digit3": case "Digit4":
        if (!e.repeat) { const emoji = ["❤️", "👍", "👏", "🎉"][Number(e.code.slice(-1)) - 1]; try { ctx.react?.(emoji); } catch (_) {} }
        break;
      case "Equal": case "NumpadAdd": setZoom(zoom * 1.15); break;
      case "Minus": case "NumpadSubtract": setZoom(zoom / 1.15); break;
      case "Digit0": setZoom(1); break;
      default: break;
    }
  });

  applyPrefs();
  const api = {
    openSearch, closeSearch, openHelp, closeHelp,
    startTour: () => startTour(true), stopFollow,
    prefs, applyPrefs,
    destroy() {
      observer.disconnect();
      searchEl?.remove(); helpEl?.remove(); tourEl?.remove(); announcer.remove(); skip.remove();
      initialized = false;
    },
  };
  window.__nestworkA11y = api;
  return api;
}

// ───── Module-injected styles ─────
function injectStyle() {
  if (document.getElementById("a11y-style")) return;
  const style = document.createElement("style");
  style.id = "a11y-style";
  style.textContent = `
.a11y-sr-only{position:absolute!important;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}
.a11y-skip{position:fixed;top:-60px;left:14px;z-index:300;padding:11px 18px;border-radius:999px;
  background:var(--teal,#173f35);color:#fff7ea;font-weight:800;text-decoration:none;box-shadow:0 10px 28px rgba(0,0,0,.35);transition:top .15s}
.a11y-skip:focus{top:calc(10px + env(safe-area-inset-top))}

/* Clear focus for all controls */
:focus-visible{outline:3px solid var(--gold,#e9c46a)!important;outline-offset:2px;box-shadow:0 0 0 5px rgba(23,63,53,.55)}
#gl:focus-visible{outline-offset:-3px}

/* Reduced motion: respect prefers-reduced-motion and the user setting */
html.a11y-reduced-motion{scroll-behavior:auto!important}
html.a11y-reduced-motion *,html.a11y-reduced-motion *::before,html.a11y-reduced-motion *::after{
  animation-duration:.001ms!important;animation-iteration-count:1!important;
  transition-duration:.001ms!important;scroll-behavior:auto!important}
html.a11y-reduced-motion .decor-chip,html.a11y-reduced-motion #interact-prompt,
html.a11y-reduced-motion #interact-btn.ready,html.a11y-reduced-motion .label .bubble{animation:none!important}

/* High contrast */
html.a11y-high-contrast{--ink:#0a1512;--ink-soft:#22352d;--glass:rgba(255,250,240,.985);
  --glass-dark:rgba(10,38,30,.97);--paper:#fffdf6}
html.a11y-high-contrast .panel,html.a11y-high-contrast .modal-card,
html.a11y-high-contrast .a11y-card,html.a11y-high-contrast .a11y-tour-card{border:2px solid var(--teal,#173f35)}
html.a11y-high-contrast .icon-btn,html.a11y-high-contrast #conn-badge{border:2px solid var(--teal,#173f35)}
html.a11y-high-contrast .label .nametag{background:rgba(5,20,16,.95);color:#fff;border:1px solid #fff}
html.a11y-high-contrast .msg .msg-body{border:1.5px solid rgba(23,63,53,.45)}
html.a11y-high-contrast .chat-tab{color:var(--ink)}
html.a11y-high-contrast .ctl-btn{opacity:1}
html.a11y-high-contrast .ctl-btn.off{opacity:.85}
@media (forced-colors:active){
  .a11y-card,.a11y-tour-card,.a11y-result.active{border:2px solid ButtonText}
  :focus-visible{outline:3px solid Highlight!important;box-shadow:none}
}

/* Larger text */
html.a11y-large-text .msg .msg-body{font-size:16.5px}
html.a11y-large-text .panel-hint,html.a11y-large-text .chat-empty{font-size:15px}
html.a11y-large-text .ctl-label{font-size:13px}
html.a11y-large-text .label .nametag{font-size:14.5px}
html.a11y-large-text .help-list,html.a11y-large-text .a11y-key-desc{font-size:16px}
html.a11y-large-text #people-list .p-name{font-size:16.5px}

/* Mobile touch: large targets, no unwanted zoom */
button,.chat-tab,#people-list li{touch-action:manipulation}
.panel,#chat-log,#people-list{overscroll-behavior:contain}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
@media (pointer:coarse){
  .icon-btn{width:48px;height:48px}
  .panel-close{width:44px;height:44px}
  .ctl-btn{min-width:56px;min-height:52px}
  .chat-tab{padding:10px 16px;min-height:44px}
  .pop-menu button{min-height:48px;padding:12px 16px}
  .emoji-menu button{min-width:48px;min-height:48px}
  #people-list li{min-height:54px}
  .board-color{width:44px;height:44px}
  #chat-send{width:48px;height:48px}
  #joystick{width:134px;height:134px}
  #interact-btn{width:74px;height:74px}
  #interact-prompt{min-height:48px;padding:12px 22px}
  .avatar-opt{min-height:64px}
  input,textarea,select{font-size:16px!important} /* stops iOS auto-zoom */
}
@media (max-width:760px){
  input,textarea,select{font-size:16px!important}
  .ctl-btn{min-width:52px;min-height:50px}
}

/* Floating dock-fallback buttons */
.a11y-fab{position:fixed;right:12px;z-index:35;width:52px;height:52px;border-radius:50%;
  background:var(--glass,rgba(255,250,240,.94));box-shadow:0 10px 28px rgba(20,40,32,.3);font-size:22px;display:grid;place-items:center}
.a11y-fab-search{top:42%}.a11y-fab-help{top:calc(42% + 62px)}

/* Search and help overlays */
.a11y-overlay{position:fixed;inset:0;z-index:120;display:grid;justify-items:center;align-items:start;
  padding:calc(9dvh + env(safe-area-inset-top)) 14px 14px;background:rgba(14,34,28,.55)}
.a11y-card{width:min(560px,100%);max-height:82dvh;display:flex;flex-direction:column;overflow:hidden;
  background:var(--paper,#fffaf0);color:var(--ink,#22302b);border-radius:22px;
  box-shadow:0 30px 80px rgba(0,0,0,.45);animation:a11y-rise .22s cubic-bezier(.2,.9,.3,1.15)}
@keyframes a11y-rise{from{opacity:0;transform:translateY(16px) scale(.98)}to{opacity:1;transform:none}}
.a11y-card-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px 8px}
.a11y-card-title{margin:0;font-size:19px;font-weight:900;color:var(--teal,#173f35)}
.a11y-icon-btn{width:40px;height:40px;flex:none;border-radius:50%;background:rgba(23,63,53,.1);font-weight:800;font-size:15px}
.a11y-icon-btn:hover{background:rgba(23,63,53,.2)}

/* Search */
.a11y-search-head{display:flex;align-items:center;gap:10px;padding:14px 16px 10px;border-bottom:2px solid rgba(23,63,53,.1)}
.a11y-search-icon{font-size:21px}
.a11y-search-input{flex:1;min-width:0;padding:12px 14px;font-size:17px;border:2px solid #e3d5ba;border-radius:14px;
  background:#fffdf7;color:var(--ink,#22302b);outline:none;font-family:inherit}
.a11y-search-input:focus{border-color:var(--mint,#2a9d8f);box-shadow:0 0 0 4px rgba(42,157,143,.18)}
.a11y-search-list{overflow-y:auto;padding:8px;overscroll-behavior:contain}
.a11y-group{padding:10px 10px 4px;font-size:12px;font-weight:900;color:var(--ink-soft,#5a6b63);letter-spacing:.02em}
.a11y-result{display:flex;align-items:center;gap:11px;padding:10px;border-radius:14px;cursor:pointer;min-height:54px}
.a11y-result.active{background:rgba(42,157,143,.16);outline:2px solid rgba(42,157,143,.5)}
.a11y-result-icon{font-size:22px;width:34px;text-align:center;flex:none}
.a11y-result-main{flex:1;min-width:0;display:flex;flex-direction:column}
.a11y-result-title{font-weight:800;font-size:15.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.a11y-result-sub{font-size:12.5px;color:var(--ink-soft,#5a6b63)}
.a11y-result-actions{display:none;gap:6px;flex:none}
.a11y-result.active .a11y-result-actions{display:flex}
.a11y-action-btn{padding:8px 11px;min-height:40px;border-radius:999px;background:var(--teal,#173f35);color:#fff7ea;
  font-weight:800;font-size:12.5px;font-family:inherit;white-space:nowrap}
.a11y-action-btn:hover{background:var(--teal-2,#1f5c4d)}
.a11y-empty{padding:28px 16px;text-align:center;color:var(--ink-soft,#5a6b63);font-size:14.5px}
.a11y-search-foot{padding:9px 16px calc(9px + env(safe-area-inset-bottom));border-top:2px solid rgba(23,63,53,.08);
  font-size:12px;color:var(--ink-soft,#5a6b63);text-align:center}

/* Shortcuts help */
.a11y-help-body{overflow-y:auto;padding:2px 18px calc(18px + env(safe-area-inset-bottom));overscroll-behavior:contain}
.a11y-keys{display:flex;flex-direction:column}
.a11y-key-row{display:flex;align-items:center;gap:14px;padding:7px 4px;border-bottom:1px solid rgba(23,63,53,.07)}
.a11y-kbds{display:flex;gap:4px;align-items:center;flex:none;min-width:150px;flex-wrap:wrap;direction:ltr;justify-content:flex-start}
.a11y-kbd{display:inline-block;min-width:27px;text-align:center;padding:2px 8px;border-radius:7px;background:#efe4cb;
  border:1px solid #d8c69c;border-bottom-width:3px;font-family:inherit;font-weight:800;font-size:12.5px;color:var(--ink,#22302b)}
.a11y-kbd-sep{color:var(--ink-soft,#5a6b63);font-weight:800}
.a11y-key-desc{font-size:14.5px;line-height:1.7}
.a11y-pref-row{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:9px 4px;
  border-bottom:1px solid rgba(23,63,53,.07)}
.a11y-pref-label{font-weight:800;font-size:14.5px}
.a11y-pref-btn{min-width:92px;min-height:44px;padding:9px 16px;border-radius:999px;background:rgba(23,63,53,.1);
  font-weight:800;font-size:13.5px;font-family:inherit}
.a11y-pref-btn[aria-pressed="true"]{background:var(--mint,#2a9d8f);color:#fff}
.a11y-replay-btn{margin-top:16px;width:100%;min-height:50px;padding:12px;border-radius:14px;
  background:linear-gradient(135deg,var(--mint,#2a9d8f),var(--teal-2,#1f5c4d));color:#fff;font-weight:800;font-size:15px;font-family:inherit}

/* Welcome tour */
.a11y-tour{position:fixed;inset:0;z-index:130}
.a11y-tour-dim{position:absolute;inset:0;background:rgba(10,28,22,.62)}
.a11y-tour-ring{position:absolute;border-radius:18px;border:3px solid var(--gold,#e9c46a);
  box-shadow:0 0 0 9999px rgba(10,28,22,.62),0 0 26px rgba(233,196,106,.75);pointer-events:none;
  transition:left .3s,top .3s,width .3s,height .3s}
.a11y-tour-card{position:absolute;width:min(360px,calc(100vw - 24px));background:var(--paper,#fffaf0);
  color:var(--ink,#22302b);border-radius:22px;padding:18px;box-shadow:0 30px 80px rgba(0,0,0,.5);
  animation:a11y-rise .25s cubic-bezier(.2,.9,.3,1.15)}
.a11y-tour-card.centered{left:50%;top:50%;transform:translate(-50%,-50%)}
.a11y-tour-head{display:flex;align-items:center;gap:10px}
.a11y-tour-icon{font-size:27px}
.a11y-tour-title{margin:0;flex:1;font-size:18px;font-weight:900;color:var(--teal,#173f35)}
.a11y-tour-skip{padding:9px 13px;min-height:42px;border-radius:999px;background:rgba(23,63,53,.09);
  font-weight:800;font-size:13px;font-family:inherit}
.a11y-tour-text{margin:10px 0 4px;font-size:15px;line-height:1.95}
.a11y-tour-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:14px}
.a11y-tour-dots{display:flex;gap:6px}
.a11y-dot{width:8px;height:8px;border-radius:50%;background:rgba(23,63,53,.22)}
.a11y-dot.active{background:var(--mint,#2a9d8f);transform:scale(1.35)}
.a11y-tour-nav{display:flex;gap:8px}
.a11y-tour-btn{min-height:48px;padding:11px 20px;border-radius:999px;font-weight:800;font-size:14.5px;font-family:inherit}
.a11y-tour-btn.primary{background:linear-gradient(135deg,var(--mint,#2a9d8f),var(--teal-2,#1f5c4d));color:#fff;
  box-shadow:0 8px 20px rgba(31,92,77,.4)}
.a11y-tour-btn.ghost{background:rgba(23,63,53,.09)}
@media (max-width:560px){
  .a11y-overlay{padding-top:calc(4dvh + env(safe-area-inset-top))}
  .a11y-result-actions{display:none!important}
  .a11y-result.active .a11y-result-actions{display:flex!important}
  .a11y-action-btn{padding:8px 8px;font-size:11.5px}
  .a11y-kbds{min-width:112px}
}
`;
  document.head.appendChild(style);
}
