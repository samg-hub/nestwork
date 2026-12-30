// Nestwork v2 — multiplayer collaboration tools (agent 23)
// Multi-tool whiteboard, Kanban task board, shared Pomodoro, live polls,
// meeting notes + shared links, and the office day calendar.
// All state travels over the v2 contract sync channels:
//   board2 | tasks | timer | poll | notes | calendar
// The server keeps the latest data per channel and sends it in welcome.sync;
// so each data payload is a full snapshot of that channel: {v:2, rev, at, by, ...payload}.
// The server caps payloads at 16KB and sync messages at 4 per second; sends are queued here
// and flushed one at a time 280ms apart, and board2 is pruned before sending.

const CHANNELS = ["board2", "tasks", "timer", "poll", "notes", "calendar"];
const SEND_GAP_MS = 280;          // under the server cap of 4 sync messages per second
const MAX_BYTES = 12500;          // safe margin under the server 16KB cap
const BOARD_W = 1000, BOARD_H = 625; // normalized whiteboard coordinate space
const enNum = (n) => String(n); // Latin digits everywhere
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const now = () => Date.now();
const uid = () => Math.random().toString(36).slice(2, 9) + now().toString(36).slice(-4);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const byteLen = (s) => (typeof TextEncoder !== "undefined" ? new TextEncoder().encode(s).length : s.length * 2);
const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const arr = (v) => (Array.isArray(v) ? v : []);

const TASK_COLS = [
  { title: "To do", icon: "📥" },
  { title: "In progress", icon: "🔨" },
  { title: "Done", icon: "✅" },
];
const PEN_COLORS = ["#22302b", "#e63946", "#4361ee", "#2a9d8f", "#f4a259", "#8338ec", "#ff5d8f", "#8d5524"];
const STICKY_COLORS = ["#fff3a6", "#ffd6e0", "#c8f2dc", "#cfe4ff", "#ffe3c2"];
const TABS = [
  { id: "board", icon: "🖍️", label: "Whiteboard", channel: "board2" },
  { id: "tasks", icon: "🗂️", label: "Tasks", channel: "tasks" },
  { id: "timer", icon: "🍅", label: "Pomodoro", channel: "timer" },
  { id: "poll", icon: "🗳️", label: "Poll", channel: "poll" },
  { id: "notes", icon: "📝", label: "Meeting notes", channel: "notes" },
  { id: "calendar", icon: "🗓️", label: "Office calendar", channel: "calendar" },
];
const INTERACT_TAB = { 1: "board", 8: "tasks", 9: "poll", 10: "timer", 11: "notes", 13: "calendar" };

// ───────────────────────── Shared state ─────────────────────────
const fresh = () => ({
  board2:   { v: 2, rev: 0, at: 0, by: "", strokes: [], stickies: [], clearedAt: 0, deletedStrokes: [], deletedStickies: [] },
  tasks:    { v: 2, rev: 0, at: 0, by: "", items: [], deleted: [] },
  timer:    { v: 2, rev: 0, at: 0, by: "", mode: "focus", label: "", dur: 1500, remain: 1500, endsAt: 0, running: false },
  poll:     { v: 2, rev: 0, at: 0, by: "", id: "", q: "", options: [], votes: {}, closed: false },
  notes:    { v: 2, rev: 0, at: 0, by: "", text: "", links: [], deletedLinks: [] },
  calendar: { v: 2, rev: 0, at: 0, by: "", events: [], deleted: [] },
});
let S = fresh();

// ───────────────────────── Incoming data sanitization ─────────────────────────
// Any client can send sync data; the shape is locked down here.
function sanitize(channel, d) {
  if (!d || typeof d !== "object") return null;
  const base = { v: 2, rev: Math.max(0, num(d.rev) | 0), at: num(d.at), by: str(d.by, 40) };
  if (channel === "board2") {
    return { ...base,
      clearedAt: num(d.clearedAt),
      deletedStrokes: arr(d.deletedStrokes).slice(-120).map((x) => str(x, 24)),
      deletedStickies: arr(d.deletedStickies).slice(-80).map((x) => str(x, 24)),
      strokes: arr(d.strokes).slice(-160).map((s) => ({
        id: str(s?.id, 24) || uid(), c: /^#[0-9a-f]{6}$/i.test(s?.c) ? s.c : "#22302b",
        w: clamp(num(s?.w, 5), 1, 40), e: s?.e ? 1 : 0, at: num(s?.at),
        p: arr(s?.p).slice(0, 300).map((n) => clamp(Math.round(num(n)), 0, BOARD_W)),
      })).filter((s) => s.p.length >= 2),
      stickies: arr(d.stickies).slice(-24).map((s) => ({
        id: str(s?.id, 24) || uid(), x: clamp(num(s?.x, 40), 0, 92), y: clamp(num(s?.y, 40), 0, 88),
        text: str(s?.text, 160), color: clamp(num(s?.color) | 0, 0, STICKY_COLORS.length - 1),
        by: str(s?.by, 40), u: num(s?.u),
      })),
    };
  }
  if (channel === "tasks") {
    return { ...base,
      deleted: arr(d.deleted).slice(-120).map((x) => str(x, 24)),
      items: arr(d.items).slice(-50).map((t) => ({
        id: str(t?.id, 24) || uid(), title: str(t?.title, 90),
        col: clamp(num(t?.col) | 0, 0, 2), by: str(t?.by, 40), u: num(t?.u),
      })).filter((t) => t.title),
    };
  }
  if (channel === "timer") {
    return { ...base,
      mode: d.mode === "break" ? "break" : "focus", label: str(d.label, 60),
      dur: clamp(num(d.dur, 1500), 10, 4 * 3600), remain: clamp(num(d.remain, 1500), 0, 4 * 3600),
      endsAt: num(d.endsAt), running: !!d.running,
    };
  }
  if (channel === "poll") {
    const options = arr(d.options).slice(0, 8).map((o) => ({
      id: str(o?.id, 24) || uid(), text: str(o?.text, 70),
    })).filter((o) => o.text);
    const votes = {};
    if (d.votes && typeof d.votes === "object") {
      for (const [k, v] of Object.entries(d.votes).slice(0, 80)) {
        const o = typeof v === "string" ? v : str(v?.o, 24);
        if (options.some((op) => op.id === o)) votes[str(k, 60)] = { o, n: str(v?.n, 40) };
      }
    }
    return { ...base, id: str(d.id, 24), q: str(d.q, 160), options, votes, closed: !!d.closed };
  }
  if (channel === "notes") {
    return { ...base,
      text: str(d.text, 3000),
      deletedLinks: arr(d.deletedLinks).slice(-80).map((x) => str(x, 24)),
      links: arr(d.links).slice(-30).map((l) => ({
        id: str(l?.id, 24) || uid(), title: str(l?.title, 80),
        url: /^https?:\/\/\S+$/i.test(str(l?.url, 400)) ? str(l.url, 400) : "",
        by: str(l?.by, 40), u: num(l?.u),
      })).filter((l) => l.url),
    };
  }
  if (channel === "calendar") {
    return { ...base,
      deleted: arr(d.deleted).slice(-120).map((x) => str(x, 24)),
      events: arr(d.events).slice(-50).map((e) => ({
        id: str(e?.id, 24) || uid(), title: str(e?.title, 90),
        date: /^\d{4}-\d{2}-\d{2}$/.test(e?.date) ? e.date : "",
        time: /^\d{2}:\d{2}$/.test(e?.time) ? e.time : "09:00",
        by: str(e?.by, 40), u: num(e?.u),
      })).filter((e) => e.title && e.date),
    };
  }
  return null;
}

// Merge two lists by id; the copy with the newer u wins, tombstoned items never return.
function unionById(local, remote, deleted) {
  const map = new Map();
  for (const it of [...local, ...remote]) {
    if (deleted.has(it.id)) continue;
    const prev = map.get(it.id);
    if (!prev || num(it.u, it.at) >= num(prev.u, prev.at)) map.set(it.id, it);
  }
  return [...map.values()];
}
const unionIds = (a, b, cap) => [...new Set([...a, ...b])].slice(-cap);

// Merge received state with local state — simultaneous edits do not erase each other.
function merge(channel, remote) {
  const local = S[channel];
  const head = { v: 2, rev: Math.max(local.rev, remote.rev), at: Math.max(local.at, remote.at), by: remote.at >= local.at ? remote.by : local.by };
  if (channel === "board2") {
    const clearedAt = Math.max(local.clearedAt, remote.clearedAt);
    const delS = new Set(unionIds(local.deletedStrokes, remote.deletedStrokes, 120));
    const delN = new Set(unionIds(local.deletedStickies, remote.deletedStickies, 80));
    S.board2 = { ...head, clearedAt,
      deletedStrokes: [...delS], deletedStickies: [...delN],
      strokes: unionById(local.strokes, remote.strokes, delS)
        .filter((s) => s.at > clearedAt).sort((a, b) => a.at - b.at).slice(-160),
      stickies: unionById(local.stickies, remote.stickies, delN).slice(-24),
    };
  } else if (channel === "tasks") {
    const deleted = new Set(unionIds(local.deleted, remote.deleted, 120));
    S.tasks = { ...head, deleted: [...deleted],
      items: unionById(local.items, remote.items, deleted).slice(-50) };
  } else if (channel === "calendar") {
    const deleted = new Set(unionIds(local.deleted, remote.deleted, 120));
    S.calendar = { ...head, deleted: [...deleted],
      events: unionById(local.events, remote.events, deleted).slice(-50) };
  } else if (channel === "notes") {
    const deletedLinks = new Set(unionIds(local.deletedLinks, remote.deletedLinks, 80));
    const newer = remote.at >= local.at ? remote : local;
    S.notes = { ...head, text: newer.text, deletedLinks: [...deletedLinks],
      links: unionById(local.links, remote.links, deletedLinks).slice(-30) };
  } else if (channel === "poll") {
    if (remote.id && remote.id === local.id) {
      // Same poll: votes merge so simultaneous votes are not lost.
      const newer = remote.at >= local.at ? remote : local;
      S.poll = { ...head, id: local.id, q: newer.q, options: newer.options,
        closed: newer.closed,
        votes: remote.at >= local.at ? { ...local.votes, ...remote.votes }
                                     : { ...remote.votes, ...local.votes } };
    } else if (remote.at >= local.at) {
      S.poll = { ...remote };
    }
  } else if (channel === "timer") {
    if (remote.at >= local.at) S.timer = { ...remote };
  }
}

// ───────────────────────── Module ─────────────────────────
export function init(ctx) {
  if (ctx?.__collabInit) return;
  if (ctx) ctx.__collabInit = true;
  const net = ctx?.net || {};
  const toast = (m) => { try { ctx?.toast?.(m); } catch (_) {} };
  const myName = () => {
    try { return ctx?.me?.()?.name || ctx?.S?.name || "Teammate"; } catch (_) { return ctx?.S?.name || "Teammate"; }
  };
  const myKey = () => {
    try { return String(ctx?.me?.()?.id ?? ctx?.S?.myId ?? net.myId ?? myName()); }
    catch (_) { return String(ctx?.S?.myId ?? net.myId ?? myName()); }
  };

  injectStyle();

  // ── Queued, rate-limited sync sending ──
  const pending = new Set();
  let sendTimer = null;
  function snapshot(channel) {
    const data = JSON.parse(JSON.stringify(S[channel]));
    if (channel === "board2") {
      // Prune the oldest strokes to stay under the server size cap.
      while (data.strokes.length && byteLen(JSON.stringify(data)) > MAX_BYTES) data.strokes.shift();
    }
    return data;
  }
  function flushSend() {
    sendTimer = null;
    const channel = pending.values().next().value;
    if (!channel) return;
    pending.delete(channel);
    const data = snapshot(channel); // snapshot at send time, so fresh merges are included
    try {
      if (typeof net.sync === "function") net.sync(channel, data);
      else if (typeof net.sendQueued === "function") net.sendQueued({ t: "sync", channel, data });
      else if (typeof net.rawSend === "function") net.rawSend({ t: "sync", channel, data });
    } catch (_) { /* disconnected; the next state update will be sent again */ }
    if (pending.size) sendTimer = setTimeout(flushSend, SEND_GAP_MS);
  }
  function markDirty(channel) {
    const st = S[channel];
    st.rev += 1; st.at = now(); st.by = myName();
    pending.add(channel);
    if (!sendTimer) sendTimer = setTimeout(flushSend, SEND_GAP_MS);
  }

  // ── Receiving sync and welcome.sync ──
  let announcedPoll = "", announcedTimerAt = 0;
  function applyRemote(channel, data) {
    if (!CHANNELS.includes(channel)) return;
    const clean = sanitize(channel, data);
    if (!clean) return;
    const prevPoll = S.poll.id, prevTimer = S.timer;
    merge(channel, clean);
    if (channel === "poll" && S.poll.id && S.poll.id !== prevPoll && S.poll.id !== announcedPoll) {
      announcedPoll = S.poll.id;
      if (!isOpen("poll")) toast(`🗳️ New poll: ${S.poll.q}`);
    }
    if (channel === "timer" && S.timer.running && !prevTimer.running
        && S.timer.at !== announcedTimerAt && S.timer.by !== myName()) {
      announcedTimerAt = S.timer.at;
      toast(`🍅 ${S.timer.by || "A teammate"} started the Pomodoro`);
    }
    refresh(channel);
  }
  function applyWelcome(sync) {
    if (!sync || typeof sync !== "object") return;
    for (const ch of CHANNELS) if (sync[ch]) applyRemote(ch, sync[ch]);
  }
  const onSync = (msg) => { if (msg) applyRemote(msg.channel, msg.data); };
  try { ctx?.on?.("sync", onSync); } catch (_) {}
  try { net.on?.("sync", onSync); } catch (_) {} // if the coordinator delivers both, merging is idempotent
  try { ctx?.on?.("join", (d) => applyWelcome(d?.sync || d?.welcome?.sync || ctx?.S?.sync)); } catch (_) {}
  try { net.on?.("welcome", (msg) => applyWelcome(msg?.sync)); } catch (_) {}
  // If join happened before this init, welcome.sync is applied at the end of init
  // (after the shell and timer pill exist, otherwise refresh cannot reach them).

  // ── Modal shell ──
  let shell = null, bodyEl = null, titleEl = null, tabsEl = null, activeTab = "board";
  function ensureShell() {
    if (shell) return shell;
    shell = document.createElement("div");
    shell.className = "col-overlay";
    shell.hidden = true;
    shell.setAttribute("role", "dialog");
    shell.setAttribute("aria-modal", "true");
    shell.setAttribute("dir", "ltr");
    shell.setAttribute("lang", "en");
    shell.innerHTML = `
      <div class="col-card">
        <div class="col-head">
          <h2 class="col-title"></h2>
          <span class="col-live" title="Shared live with everyone here">● Live & shared</span>
          <button class="col-close" data-act="close" aria-label="Close">✕</button>
        </div>
        <nav class="col-tabs" role="tablist"></nav>
        <div class="col-body"></div>
      </div>`;
    document.body.appendChild(shell);
    bodyEl = shell.querySelector(".col-body");
    titleEl = shell.querySelector(".col-title");
    tabsEl = shell.querySelector(".col-tabs");
    tabsEl.innerHTML = TABS.map((t) =>
      `<button class="col-tab" role="tab" data-act="tab" data-tab="${t.id}">${t.icon} ${t.label}</button>`).join("");
    shell.addEventListener("click", onClick);
    shell.addEventListener("change", onChange);
    shell.addEventListener("input", onInput);
    shell.addEventListener("keydown", onKeydown);
    shell.addEventListener("mousedown", (e) => { if (e.target === shell) closePanel(); });
    return shell;
  }
  const isOpen = (tab) => !!shell && !shell.hidden && (!tab || activeTab === tab);
  function openPanel(tab = "board") {
    ensureShell();
    activeTab = TABS.some((t) => t.id === tab) ? tab : "board";
    shell.hidden = false;
    render();
    shell.querySelector(".col-close")?.focus();
  }
  function closePanel() { if (shell) shell.hidden = true; }
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && isOpen()) closePanel(); });

  // Re-render without losing in-progress typing or focus
  function render() {
    if (!isOpen()) return;
    const tab = TABS.find((t) => t.id === activeTab);
    titleEl.textContent = `${tab.icon} ${tab.label}`;
    tabsEl.querySelectorAll(".col-tab").forEach((b) =>
      b.classList.toggle("active", b.dataset.tab === activeTab));
    const keep = {};
    bodyEl.querySelectorAll("[data-keep]").forEach((el) => { keep[el.id] = el.value; });
    const focusId = document.activeElement?.dataset?.keep !== undefined
      ? document.activeElement.id : null;
    bodyEl.innerHTML = RENDER[activeTab]();
    for (const [id, v] of Object.entries(keep)) {
      const el = bodyEl.querySelector(`#${CSS.escape(id)}`);
      if (el && el.value !== v && document.activeElement !== el) el.value = v;
    }
    if (focusId) bodyEl.querySelector(`#${CSS.escape(focusId)}`)?.focus();
    if (activeTab === "board") bindBoard();
    if (activeTab === "timer") paintTimer();
  }
  function refresh(channel) {
    updateTimerPill();
    if (!isOpen()) return;
    const tab = TABS.find((t) => t.id === activeTab);
    if (tab?.channel !== channel) return;
    if (channel === "notes" && document.activeElement?.id === "col-notes-text") {
      const meta = bodyEl.querySelector(".col-notes-meta");
      if (meta) meta.textContent = notesMeta() + " — a newer version arrived from a teammate; saving yours will replace it.";
      renderLinksOnly();
      return;
    }
    if (channel === "board2" && drawing) return; // do not pull the canvas out from under an active stroke
    render();
  }

  // ── Dock buttons ──
  let dockOk = false;
  if (typeof ctx?.addDockButton === "function") {
    for (const t of TABS) {
      try {
        ctx.addDockButton({ id: `collab-${t.id}`, icon: t.icon, label: t.label, onClick: () => openPanel(t.id) });
        dockOk = true;
      } catch (_) {}
    }
  }
  if (!dockOk) { // fallback dock if the coordinator has no addDockButton
    const dock = document.createElement("nav");
    dock.className = "col-dock";
    dock.setAttribute("aria-label", "Nestwork collaboration tools");
    dock.setAttribute("dir", "ltr");
    dock.innerHTML = TABS.map((t) =>
      `<button data-tab="${t.id}" title="${t.label}" aria-label="${t.label}">${t.icon}</button>`).join("");
    dock.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-tab]");
      if (b) openPanel(b.dataset.tab);
    });
    document.body.appendChild(dock);
  }

  // Office object interactions: 1 whiteboard, 8 task board, 9 poll, 10 timer, 11 notes, 13 calendar
  try {
    ctx?.on?.("interact", (d) => {
      const id = typeof d === "number" ? d : num(d?.id ?? d?.interact ?? d?.interactId, NaN);
      if (INTERACT_TAB[id]) openPanel(INTERACT_TAB[id]);
    });
  } catch (_) {}

  // ═══════════════ Whiteboard ═══════════════
  const tool = { mode: "pen", color: PEN_COLORS[0], width: 5 };
  let drawing = null;
  function renderBoard() {
    const colors = PEN_COLORS.map((c) =>
      `<button class="col-swatch${tool.color === c && tool.mode === "pen" ? " sel" : ""}"
        style="background:${c}" data-act="pen-color" data-color="${c}" aria-label="Color ${c}"></button>`).join("");
    return `
    <div class="col-tools" role="toolbar" aria-label="Whiteboard tools">
      <button class="col-btn${tool.mode === "pen" ? " sel" : ""}" data-act="tool" data-mode="pen">✏️ Pen</button>
      <button class="col-btn${tool.mode === "eraser" ? " sel" : ""}" data-act="tool" data-mode="eraser">🧽 Eraser</button>
      <button class="col-btn${tool.mode === "sticky" ? " sel" : ""}" data-act="tool" data-mode="sticky">🗒️ Sticky note</button>
      <span class="col-swatches">${colors}
        <input type="color" id="col-pen-custom" value="${tool.color}" title="Custom color" aria-label="Custom color">
      </span>
      <label class="col-width">Thickness
        <input type="range" id="col-pen-width" min="2" max="24" value="${tool.width}" aria-label="Pen thickness">
      </label>
      <button class="col-btn" data-act="board-undo">↩️ Undo last stroke</button>
      <button class="col-btn danger" data-act="board-clear">🧹 Clear drawings</button>
    </div>
    ${tool.mode === "sticky" ? `<p class="col-hint">Click the board to stick a note there; then write in it and drag its header to move it.</p>` : ""}
    <div class="col-board-wrap" id="col-board-wrap">
      <canvas id="col-board" width="${BOARD_W}" height="${BOARD_H}" aria-label="Shared whiteboard canvas"></canvas>
      ${S.board2.stickies.map(stickyHtml).join("")}
    </div>
    <p class="col-hint">Draw with your mouse or finger; strokes and sticky notes sync to everyone here.</p>`;
  }
  const stickyHtml = (s) => `
    <div class="col-sticky" data-sticky="${s.id}"
      style="left:${s.x}%;top:${s.y}%;background:${STICKY_COLORS[s.color]}">
      <div class="col-sticky-head" data-drag="${s.id}" title="Drag to move">
        <span class="col-sticky-by">${esc(s.by || "Teammate")}</span>
        <button data-act="sticky-color" data-id="${s.id}" aria-label="Change sticky note color">🎨</button>
        <button data-act="sticky-del" data-id="${s.id}" aria-label="Delete sticky note">✕</button>
      </div>
      <textarea data-sticky-text="${s.id}" maxlength="160" rows="3"
        placeholder="Write…">${esc(s.text)}</textarea>
    </div>`;
  function drawStroke(g, s) {
    if (s.p.length < 2) return;
    g.save();
    g.globalCompositeOperation = s.e ? "destination-out" : "source-over";
    g.strokeStyle = s.c; g.fillStyle = s.c;
    g.lineWidth = s.e ? s.w * 2.4 : s.w;
    g.lineCap = "round"; g.lineJoin = "round";
    g.beginPath();
    g.moveTo(s.p[0], s.p[1] * BOARD_H / BOARD_W);
    if (s.p.length === 2) g.lineTo(s.p[0] + 0.1, s.p[1] * BOARD_H / BOARD_W);
    for (let i = 2; i < s.p.length; i += 2) g.lineTo(s.p[i], s.p[i + 1] * BOARD_H / BOARD_W);
    g.stroke();
    g.restore();
  }
  function paintBoard() {
    const cv = bodyEl?.querySelector("#col-board");
    if (!cv) return;
    const g = cv.getContext("2d");
    g.clearRect(0, 0, BOARD_W, BOARD_H);
    for (const s of S.board2.strokes) drawStroke(g, s);
    if (drawing) drawStroke(g, drawing);
  }
  function bindBoard() {
    paintBoard();
    const cv = bodyEl.querySelector("#col-board");
    const wrap = bodyEl.querySelector("#col-board-wrap");
    if (!cv || !wrap) return;
    const pos = (e) => {
      const r = cv.getBoundingClientRect();
      return [clamp(Math.round((e.clientX - r.left) / r.width * BOARD_W), 0, BOARD_W),
              clamp(Math.round((e.clientY - r.top) / r.height * BOARD_W), 0, BOARD_W)];
    };
    cv.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      const [x, y] = pos(e);
      if (tool.mode === "sticky") {
        if (S.board2.stickies.length >= 24) { toast("The board is full of sticky notes; delete one first."); return; }
        S.board2.stickies.push({ id: uid(), x: clamp(x / 10 - 6, 0, 86), y: clamp(y / 10 - 4, 0, 84),
          text: "", color: S.board2.stickies.length % STICKY_COLORS.length, by: myName(), u: now() });
        markDirty("board2"); render();
        bodyEl.querySelector(`[data-sticky-text="${S.board2.stickies.at(-1).id}"]`)?.focus();
        return;
      }
      cv.setPointerCapture?.(e.pointerId);
      drawing = { id: uid(), c: tool.color, w: tool.width, e: tool.mode === "eraser" ? 1 : 0,
                  at: now(), p: [x, y] };
      paintBoard();
    });
    cv.addEventListener("pointermove", (e) => {
      if (!drawing) return;
      const [x, y] = pos(e);
      const p = drawing.p, lx = p[p.length - 2], ly = p[p.length - 1];
      if (Math.hypot(x - lx, y - ly) < 4) return; // simplify the stroke to keep sync payloads small
      p.push(x, y);
      if (p.length > 280) { // very long stroke: drop half the middle points
        drawing.p = p.filter((_, i) => i % 4 < 2 || i >= p.length - 2);
      }
      paintBoard();
    });
    const finish = () => {
      if (!drawing) return;
      S.board2.strokes.push(drawing);
      if (S.board2.strokes.length > 160) S.board2.strokes.splice(0, S.board2.strokes.length - 160);
      drawing = null;
      markDirty("board2");
      paintBoard();
    };
    cv.addEventListener("pointerup", finish);
    cv.addEventListener("pointercancel", finish);
    // drag a sticky by its header
    wrap.querySelectorAll("[data-drag]").forEach((head) => {
      head.addEventListener("pointerdown", (e) => {
        if (e.target.closest("button")) return;
        const el = head.closest(".col-sticky");
        const id = head.dataset.drag;
        const r = wrap.getBoundingClientRect();
        const move = (ev) => {
          const x = clamp((ev.clientX - r.left) / r.width * 100 - 7, 0, 86);
          const y = clamp((ev.clientY - r.top) / r.height * 100 - 3, 0, 86);
          el.style.left = `${x}%`; el.style.top = `${y}%`;
          el.dataset.x = x; el.dataset.y = y;
        };
        const up = () => {
          document.removeEventListener("pointermove", move);
          document.removeEventListener("pointerup", up);
          const s = S.board2.stickies.find((n) => n.id === id);
          if (s && el.dataset.x !== undefined) {
            s.x = +el.dataset.x; s.y = +el.dataset.y; s.u = now();
            markDirty("board2");
          }
        };
        document.addEventListener("pointermove", move);
        document.addEventListener("pointerup", up);
      });
    });
  }

  // ═══════════════ Kanban task board ═══════════════
  function renderTasks() {
    const cols = TASK_COLS.map((c, ci) => {
      const items = S.tasks.items.filter((t) => t.col === ci);
      return `<section class="col-col" data-col="${ci}" aria-label="${c.title}">
        <h3>${c.icon} ${c.title} <span class="col-count">${enNum(items.length)}</span></h3>
        <div class="col-cards">
        ${items.map((t) => `
          <article class="col-card-task" draggable="true" data-task="${t.id}">
            <p>${esc(t.title)}</p>
            <div class="col-card-meta"><span>${esc(t.by || "")}</span>
              <span class="col-card-btns">
                ${ci > 0 ? `<button data-act="task-move" data-id="${t.id}" data-dir="-1" aria-label="Move to previous column">Back</button>` : ""}
                ${ci < 2 ? `<button data-act="task-move" data-id="${t.id}" data-dir="1" aria-label="Move to next column">Next</button>` : ""}
                <button data-act="task-del" data-id="${t.id}" aria-label="Delete task">✕</button>
              </span>
            </div>
          </article>`).join("") || `<p class="col-empty">Empty</p>`}
        </div>
      </section>`;
    }).join("");
    return `
    <form class="col-form" data-form="task-add">
      <input id="col-task-title" data-keep maxlength="90" placeholder="New task… e.g. Prepare the presentation" aria-label="Task title">
      <select id="col-task-col" data-keep aria-label="Column">
        ${TASK_COLS.map((c, i) => `<option value="${i}">${c.title}</option>`).join("")}
      </select>
      <button class="col-btn primary" type="submit">+ Add</button>
    </form>
    <div class="col-kanban">${cols}</div>
    <p class="col-hint">Move cards between columns with the Back/Next buttons (or drag with the mouse); it syncs for everyone.</p>`;
  }

  // ═══════════════ Shared Pomodoro ═══════════════
  const timerRemain = () => {
    const t = S.timer;
    return t.running ? Math.max(0, Math.round((t.endsAt - now()) / 1000)) : t.remain;
  };
  const fmtClock = (sec) => enNum(`${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`);
  function renderTimer() {
    const t = S.timer;
    const presets = t.mode === "focus" ? [15, 25, 50] : [5, 10, 15];
    return `
    <div class="col-timer ${t.mode}">
      <div class="col-seg" role="group" aria-label="Timer mode">
        <button class="${t.mode === "focus" ? "sel" : ""}" data-act="timer-mode" data-mode="focus">🎯 Focus</button>
        <button class="${t.mode === "break" ? "sel" : ""}" data-act="timer-mode" data-mode="break">☕ Break</button>
      </div>
      <div class="col-clock" id="col-clock">${fmtClock(timerRemain())}</div>
      <div class="col-progress"><i id="col-progress-bar"></i></div>
      <p class="col-timer-label" id="col-timer-state"></p>
      <input id="col-timer-label" data-keep maxlength="60" placeholder="What are we focusing on? (optional)"
        value="${esc(t.label)}" aria-label="Focus label">
      <div class="col-presets">
        ${presets.map((m) => `<button class="col-btn" data-act="timer-preset" data-min="${m}">${enNum(m)} min</button>`).join("")}
        <label class="col-custom-min"><input id="col-timer-custom" data-keep type="number" min="1" max="240"
          placeholder="Minutes" aria-label="Custom duration in minutes">
          <button class="col-btn" data-act="timer-custom">Set</button></label>
      </div>
      <div class="col-timer-actions">
        ${t.running
          ? `<button class="col-btn primary big" data-act="timer-pause">⏸️ Pause</button>`
          : `<button class="col-btn primary big" data-act="timer-start">▶️ ${timerRemain() < t.dur && timerRemain() > 0 ? "Resume" : "Start"}</button>`}
        <button class="col-btn big" data-act="timer-reset">↺ Restart</button>
      </div>
      <p class="col-hint">The timer is shared by everyone; whoever starts or pauses it, every countdown stays in sync.</p>
    </div>`;
  }
  function paintTimer() {
    const clock = bodyEl?.querySelector("#col-clock");
    if (!clock) return;
    const t = S.timer, remain = timerRemain();
    clock.textContent = fmtClock(remain);
    const bar = bodyEl.querySelector("#col-progress-bar");
    if (bar) bar.style.width = `${t.dur ? clamp((1 - remain / t.dur) * 100, 0, 100) : 0}%`;
    const state = bodyEl.querySelector("#col-timer-state");
    if (state) {
      state.textContent = t.running
        ? `${t.mode === "focus" ? "🎯 Focus" : "☕ Break"}${t.label ? ` on “${t.label}”` : ""} — started by ${t.by || "a teammate"}`
        : remain === 0 ? "⏰ Time is up! Take a break or start the next round."
        : remain < t.dur ? "⏸️ Paused" : "Ready to start";
    }
  }
  // Floating countdown pill while the panel is closed + finish announcement
  const pill = document.createElement("button");
  pill.className = "col-timer-pill";
  pill.hidden = true;
  pill.addEventListener("click", () => openPanel("timer"));
  document.body.appendChild(pill);
  let finishedFor = 0;
  function updateTimerPill() {
    const t = S.timer;
    const show = t.running && !isOpen("timer");
    pill.hidden = !show;
    if (show) pill.textContent = `${t.mode === "focus" ? "🍅" : "☕"} ${fmtClock(timerRemain())}`;
  }
  function beep() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      const ac = beep._ac || (beep._ac = new AC());
      ac.resume?.();
      [880, 1174].forEach((f, i) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.frequency.value = f; o.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(0.12, ac.currentTime + i * 0.22);
        g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + i * 0.22 + 0.2);
        o.start(ac.currentTime + i * 0.22); o.stop(ac.currentTime + i * 0.22 + 0.22);
      });
    } catch (_) {}
  }
  setInterval(() => {
    updateTimerPill();
    if (isOpen("timer")) paintTimer();
    const t = S.timer;
    if (t.running && t.endsAt && now() >= t.endsAt && finishedFor !== t.endsAt) {
      finishedFor = t.endsAt;
      toast(t.mode === "focus" ? "🍅 Pomodoro finished; take a break!" : "☕ Break finished; back to work?");
      beep();
      if (isOpen("timer")) render();
    }
  }, 500);

  // ═══════════════ Live poll ═══════════════
  function renderPoll() {
    const p = S.poll;
    const total = Object.keys(p.votes).length;
    const myVote = p.votes[myKey()]?.o;
    const results = p.id ? `
      <div class="col-poll-q">${esc(p.q)} ${p.closed ? `<span class="col-badge">Closed</span>` : ""}</div>
      <p class="col-hint">Created by ${esc(p.by || "a teammate")} — ${enNum(total)} votes so far</p>
      ${p.options.map((o) => {
        const voters = Object.values(p.votes).filter((v) => v.o === o.id);
        const pct = total ? Math.round(voters.length / total * 100) : 0;
        return `<button class="col-poll-opt${myVote === o.id ? " mine" : ""}" data-act="poll-vote"
            data-id="${o.id}" ${p.closed ? "disabled" : ""} aria-pressed="${myVote === o.id}">
          <span class="col-poll-bar" style="width:${pct}%"></span>
          <span class="col-poll-text">${myVote === o.id ? "✔ " : ""}${esc(o.text)}</span>
          <span class="col-poll-num">${enNum(voters.length)} votes — ${enNum(pct)}%</span>
          ${voters.length ? `<span class="col-poll-who">${voters.map((v) => esc(v.n)).filter(Boolean).join(", ")}</span>` : ""}
        </button>`;
      }).join("")}
      <div class="col-row-btns">
        ${p.closed
          ? `<button class="col-btn" data-act="poll-reopen">Reopen</button>`
          : `<button class="col-btn" data-act="poll-close">Close poll</button>`}
      </div>` : `<p class="col-empty">No poll yet; create the first one 👇</p>`;
    return `${results}
    <details class="col-create" ${p.id ? "" : "open"}>
      <summary>🗳️ New poll</summary>
      <form class="col-form col" data-form="poll-create">
        <input id="col-poll-q" data-keep maxlength="160" placeholder="Question… e.g. When should the next meeting be?" aria-label="Poll question">
        <textarea id="col-poll-opts" data-keep rows="4" maxlength="600"
          placeholder="One option per line:&#10;This evening&#10;Tomorrow morning&#10;Next week" aria-label="Options, one per line"></textarea>
        <button class="col-btn primary" type="submit">Create poll</button>
      </form>
    </details>
    <p class="col-hint">Results are live; with every vote, the bars update for everyone. You can change your vote.</p>`;
  }

  // ═══════════════ Meeting notes + shared links ═══════════════
  const notesMeta = () => S.notes.by
    ? `Last edited by ${S.notes.by}${S.notes.at ? " — " + new Date(S.notes.at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }) : ""}`
    : "Nobody has written yet";
  function linksHtml() {
    return S.notes.links.length ? S.notes.links.map((l) => `
      <li><a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">🔗 ${esc(l.title || l.url)}</a>
        <span class="col-link-by">${esc(l.by || "")}</span>
        <button data-act="link-del" data-id="${l.id}" aria-label="Delete link">✕</button></li>`).join("")
      : `<li class="col-empty">No links yet; drop a document, presentation, or any shared link here.</li>`;
  }
  function renderLinksOnly() {
    const ul = bodyEl?.querySelector("#col-links");
    if (ul) ul.innerHTML = linksHtml();
  }
  function renderNotes() {
    return `
    <p class="col-hint col-notes-meta">${esc(notesMeta())}</p>
    <textarea id="col-notes-text" maxlength="3000" rows="9"
      placeholder="Write the meeting notes here; they save automatically for everyone…">${esc(S.notes.text)}</textarea>
    <div class="col-row-btns">
      <button class="col-btn primary" data-act="notes-save">💾 Save notes</button>
      <button class="col-btn" data-act="copy-invite">🔗 Copy Nestwork invite link</button>
    </div>
    <h3 class="col-sub">Shared links</h3>
    <ul class="col-links" id="col-links">${linksHtml()}</ul>
    <form class="col-form" data-form="link-add">
      <input id="col-link-title" data-keep maxlength="80" placeholder="Link title" aria-label="Link title">
      <input id="col-link-url" data-keep maxlength="400" inputmode="url" dir="ltr"
        placeholder="https://…" aria-label="Link address">
      <button class="col-btn primary" type="submit">+ Add link</button>
    </form>`;
  }

  // ═══════════════ Office day calendar ═══════════════
  const todayIso = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const formatDate = (iso) => { // Gregorian date, English month names
    try {
      return new Intl.DateTimeFormat("en-US-u-ca-gregory", { weekday: "long", day: "numeric", month: "long", year: "numeric" })
        .format(new Date(`${iso}T12:00:00`));
    } catch (_) { return iso; }
  };
  function renderCalendar() {
    const today = todayIso();
    const events = [...S.calendar.events].sort((a, b) =>
      `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
    const list = events.length ? events.map((e) => `
      <li class="col-event${e.date === today ? " today" : e.date < today ? " past" : ""}">
        <span class="col-event-when">${e.date === today ? "Today" : esc(formatDate(e.date))}
          — ${enNum(e.time)}</span>
        <span class="col-event-title">${esc(e.title)}</span>
        <span class="col-link-by">${esc(e.by || "")}</span>
        <button data-act="event-del" data-id="${e.id}" aria-label="Delete event">✕</button>
      </li>`).join("")
      : `<li class="col-empty">Nothing scheduled yet; plan office meetings and appointments here.</li>`;
    return `
    <form class="col-form wrap" data-form="event-add">
      <input id="col-event-title" data-keep maxlength="90" placeholder="Title… e.g. Sync meeting" aria-label="Event title">
      <input id="col-event-date" data-keep type="date" value="${today}" aria-label="Date">
      <input id="col-event-time" data-keep type="time" value="10:00" aria-label="Time">
      <button class="col-btn primary" type="submit">+ Add to schedule</button>
    </form>
    <ul class="col-events">${list}</ul>
    <p class="col-hint">The schedule is shared by everyone here; today's events are highlighted.</p>`;
  }

  const RENDER = { board: renderBoard, tasks: renderTasks, timer: renderTimer,
                   poll: renderPoll, notes: renderNotes, calendar: renderCalendar };

  // ── Actions (event delegation) ──
  const val = (id) => bodyEl.querySelector(`#${id}`)?.value?.trim() || "";
  function onClick(e) {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const act = b.dataset.act, id = b.dataset.id;
    if (act === "close") closePanel();
    else if (act === "tab") { activeTab = b.dataset.tab; render(); }
    else if (act === "tool") { tool.mode = b.dataset.mode; render(); }
    else if (act === "pen-color") { tool.color = b.dataset.color; tool.mode = "pen"; render(); }
    else if (act === "board-clear") {
      if (!S.board2.strokes.length) return;
      if (confirm("Clear all whiteboard drawings for everyone? (Sticky notes stay.)")) {
        S.board2.clearedAt = now(); S.board2.strokes = [];
        markDirty("board2"); render();
      }
    }
    else if (act === "board-undo") {
      const last = S.board2.strokes.pop();
      if (last) {
        S.board2.deletedStrokes = unionIds(S.board2.deletedStrokes, [last.id], 120);
        markDirty("board2"); paintBoard();
      }
    }
    else if (act === "sticky-del") {
      S.board2.stickies = S.board2.stickies.filter((s) => s.id !== id);
      S.board2.deletedStickies = unionIds(S.board2.deletedStickies, [id], 80);
      markDirty("board2"); render();
    }
    else if (act === "sticky-color") {
      const s = S.board2.stickies.find((n) => n.id === id);
      if (s) { s.color = (s.color + 1) % STICKY_COLORS.length; s.u = now(); markDirty("board2"); render(); }
    }
    else if (act === "task-move") {
      const t = S.tasks.items.find((x) => x.id === id);
      if (t) { t.col = clamp(t.col + num(b.dataset.dir), 0, 2); t.u = now(); markDirty("tasks"); render(); }
    }
    else if (act === "task-del") {
      S.tasks.items = S.tasks.items.filter((x) => x.id !== id);
      S.tasks.deleted = unionIds(S.tasks.deleted, [id], 120);
      markDirty("tasks"); render();
    }
    else if (act === "timer-mode") {
      const t = S.timer;
      t.mode = b.dataset.mode; t.running = false; t.endsAt = 0;
      t.dur = t.remain = t.mode === "focus" ? 1500 : 300;
      markDirty("timer"); render();
    }
    else if (act === "timer-preset" || act === "timer-custom") {
      const min = act === "timer-preset" ? num(b.dataset.min) : clamp(num(val("col-timer-custom")), 1, 240);
      if (!min) { toast("Enter a duration in minutes."); return; }
      const t = S.timer;
      t.dur = t.remain = Math.round(min * 60); t.running = false; t.endsAt = 0;
      markDirty("timer"); render();
    }
    else if (act === "timer-start") {
      const t = S.timer;
      if (timerRemain() <= 0) t.remain = t.dur;
      t.label = val("col-timer-label") || t.label;
      t.endsAt = now() + timerRemain() * 1000; t.running = true;
      finishedFor = 0;
      markDirty("timer"); render(); updateTimerPill();
    }
    else if (act === "timer-pause") {
      const t = S.timer;
      t.remain = timerRemain(); t.running = false; t.endsAt = 0;
      markDirty("timer"); render(); updateTimerPill();
    }
    else if (act === "timer-reset") {
      const t = S.timer;
      t.remain = t.dur; t.running = false; t.endsAt = 0;
      markDirty("timer"); render(); updateTimerPill();
    }
    else if (act === "poll-vote") {
      if (S.poll.closed) return;
      S.poll.votes[myKey()] = { o: id, n: myName() };
      markDirty("poll"); render();
    }
    else if (act === "poll-close" || act === "poll-reopen") {
      S.poll.closed = act === "poll-close";
      markDirty("poll"); render();
    }
    else if (act === "notes-save") {
      S.notes.text = bodyEl.querySelector("#col-notes-text")?.value.slice(0, 3000) || "";
      markDirty("notes"); toast("📝 Meeting notes saved and synced."); render();
    }
    else if (act === "copy-invite") {
      const url = location.href;
      (navigator.clipboard?.writeText(url) || Promise.reject())
        .then(() => toast("🔗 Nestwork invite link copied; send it to your teammate."))
        .catch(() => toast(`Nestwork link: ${url}`));
    }
    else if (act === "link-del") {
      S.notes.links = S.notes.links.filter((l) => l.id !== id);
      S.notes.deletedLinks = unionIds(S.notes.deletedLinks, [id], 80);
      markDirty("notes"); render();
    }
    else if (act === "event-del") {
      S.calendar.events = S.calendar.events.filter((x) => x.id !== id);
      S.calendar.deleted = unionIds(S.calendar.deleted, [id], 120);
      markDirty("calendar"); render();
    }
  }
  function onChange(e) {
    if (e.target.id === "col-pen-custom") { tool.color = e.target.value; tool.mode = "pen"; render(); }
    if (e.target.id === "col-pen-width") tool.width = clamp(num(e.target.value, 5), 2, 24);
  }
  let notesDebounce = null, stickyDebounce = null;
  function onInput(e) {
    if (e.target.id === "col-pen-width") tool.width = clamp(num(e.target.value, 5), 2, 24);
    if (e.target.id === "col-notes-text") {
      S.notes.text = e.target.value.slice(0, 3000);
      clearTimeout(notesDebounce);
      notesDebounce = setTimeout(() => { // typing syncs after a pause; the current textarea value wins
        const ta = bodyEl.querySelector("#col-notes-text");
        if (ta) S.notes.text = ta.value.slice(0, 3000);
        markDirty("notes");
      }, 700);
    }
    const sid = e.target.dataset?.stickyText;
    if (sid) {
      const s = S.board2.stickies.find((n) => n.id === sid);
      if (s) {
        s.text = e.target.value.slice(0, 160); s.u = now();
        clearTimeout(stickyDebounce);
        stickyDebounce = setTimeout(() => markDirty("board2"), 700);
      }
    }
  }
  function onKeydown(e) {
    if (e.ctrlKey || e.metaKey) return; // let global shortcuts (e.g. search) pass through
    e.stopPropagation(); // keys inside the panel must not move the avatar
    if (e.key === "Escape") closePanel();
  }
  // Forms: delegated submit on body (after the shell is built)
  ensureShell();
  bodyEl.addEventListener("submit", (e) => {
    e.preventDefault();
    const form = e.target.dataset.form;
    if (form === "task-add") {
      const title = val("col-task-title");
      if (!title) return;
      if (S.tasks.items.length >= 50) { toast("The board is full; delete a few tasks first."); return; }
      S.tasks.items.push({ id: uid(), title, col: clamp(num(val("col-task-col")) | 0, 0, 2), by: myName(), u: now() });
      markDirty("tasks"); render();
      bodyEl.querySelector("#col-task-title")?.focus();
    } else if (form === "poll-create") {
      const q = val("col-poll-q");
      const options = val("col-poll-opts").split("\n").map((s) => s.trim()).filter(Boolean)
        .slice(0, 8).map((text) => ({ id: uid(), text: text.slice(0, 70) }));
      if (!q || options.length < 2) { toast("A question and at least two options are required."); return; }
      S.poll = { ...S.poll, id: uid(), q, options, votes: {}, closed: false };
      announcedPoll = S.poll.id;
      markDirty("poll"); render();
      toast("🗳️ Poll created; votes arrive live.");
    } else if (form === "link-add") {
      let url = val("col-link-url");
      if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
      if (!/^https?:\/\/\S+\.\S+$/i.test(url)) { toast("That link address is not valid."); return; }
      if (S.notes.links.length >= 30) { toast("The link list is full."); return; }
      S.notes.links.push({ id: uid(), title: val("col-link-title") || url, url, by: myName(), u: now() });
      markDirty("notes"); render();
    } else if (form === "event-add") {
      const title = val("col-event-title");
      const date = val("col-event-date") || todayIso();
      const time = val("col-event-time") || "09:00";
      if (!title) return;
      if (S.calendar.events.length >= 50) { toast("The calendar is full; delete some old events first."); return; }
      S.calendar.events.push({ id: uid(), title, date, time, by: myName(), u: now() });
      markDirty("calendar"); render();
    }
  });
  // Drag task cards between columns (desktop; buttons on mobile)
  bodyEl.addEventListener("dragstart", (e) => {
    const card = e.target.closest?.("[data-task]");
    if (card) e.dataTransfer?.setData("text/plain", card.dataset.task);
  });
  bodyEl.addEventListener("dragover", (e) => {
    if (e.target.closest?.(".col-col")) e.preventDefault();
  });
  bodyEl.addEventListener("drop", (e) => {
    const col = e.target.closest?.(".col-col");
    const taskId = e.dataTransfer?.getData("text/plain");
    if (!col || !taskId) return;
    e.preventDefault();
    const t = S.tasks.items.find((x) => x.id === taskId);
    if (t && t.col !== +col.dataset.col) {
      t.col = +col.dataset.col; t.u = now();
      markDirty("tasks"); render();
    }
  });

  applyWelcome(ctx?.S?.sync || ctx?.S?.welcome?.sync);
  updateTimerPill();
  return { openPanel, closePanel, state: () => S };
}

export const initCollab = init;
export default init;

// ───────────────────────── Injected styles ─────────────────────────
function injectStyle() {
  if (document.getElementById("col-style")) return;
  const st = document.createElement("style");
  st.id = "col-style";
  st.textContent = `
  .col-overlay{position:fixed;inset:0;z-index:90;background:rgba(16,36,30,.55);
    display:flex;align-items:center;justify-content:center;padding:14px;direction:ltr;text-align:left;
    font-family:var(--font,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif)}
  .col-overlay[hidden]{display:none}
  .col-card{background:var(--paper,#fffaf0);color:var(--ink,#22302b);width:min(980px,100%);
    max-height:min(92dvh,900px);display:flex;flex-direction:column;border-radius:20px;
    box-shadow:0 18px 50px rgba(0,0,0,.35);overflow:hidden}
  .col-head{display:flex;align-items:center;gap:10px;padding:12px 16px 6px}
  .col-title{margin:0;font-size:18px;font-weight:900;color:var(--teal,#173f35);flex:1}
  .col-live{font-size:11.5px;font-weight:800;color:var(--mint,#2a9d8f);white-space:nowrap}
  .col-close{width:36px;height:36px;border-radius:50%;background:rgba(23,63,53,.08);
    font-size:15px;flex:none}
  .col-tabs{display:flex;gap:6px;padding:6px 14px 10px;overflow-x:auto;scrollbar-width:none}
  .col-tabs::-webkit-scrollbar{display:none}
  .col-tab{padding:7px 13px;border-radius:999px;font-weight:800;font-size:13px;white-space:nowrap;
    background:rgba(23,63,53,.07);color:var(--ink-soft,#5a6b63)}
  .col-tab.active{background:var(--teal,#173f35);color:#fff7ea}
  .col-body{padding:4px 16px 18px;overflow-y:auto;-webkit-overflow-scrolling:touch}
  .col-hint{font-size:12.5px;color:var(--ink-soft,#5a6b63);line-height:1.55;margin:8px 2px}
  .col-empty{color:var(--ink-soft,#5a6b63);font-size:13.5px;text-align:center;padding:14px 6px;list-style:none}
  .col-btn{padding:8px 14px;border-radius:12px;font-weight:800;font-size:13.5px;
    background:rgba(23,63,53,.08);color:var(--teal,#173f35);white-space:nowrap}
  .col-btn.sel{background:var(--teal,#173f35);color:#fff7ea}
  .col-btn.primary{background:linear-gradient(135deg,var(--mint,#2a9d8f),var(--teal-2,#1f5c4d));color:#fff}
  .col-btn.danger{background:rgba(239,100,97,.14);color:#b3372f}
  .col-btn.big{padding:12px 26px;font-size:16px;border-radius:16px}
  .col-row-btns{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
  .col-form{display:flex;gap:8px;margin:8px 0 12px}
  .col-form.wrap{flex-wrap:wrap}
  .col-form.col{flex-direction:column}
  .col-form input,.col-form select,.col-form textarea,.col-body>textarea,
  .col-timer input{flex:1;min-width:0;padding:10px 12px;border-radius:12px;font:inherit;
    border:2px solid rgba(23,63,53,.16);background:#fff;color:inherit}
  .col-form input[type=date],.col-form input[type=time]{flex:0 1 auto}
  .col-body>textarea{width:100%;box-sizing:border-box;line-height:1.6;resize:vertical}
  .col-sub{margin:18px 2px 6px;font-size:15px;color:var(--teal,#173f35)}
  /* Whiteboard */
  .col-tools{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:10px}
  .col-swatches{display:inline-flex;gap:5px;align-items:center}
  .col-swatch{width:26px;height:26px;border-radius:50%;border:2px solid rgba(0,0,0,.15);padding:0}
  .col-swatch.sel{outline:3px solid var(--gold,#e9c46a);outline-offset:1px}
  .col-swatches input[type=color]{width:30px;height:30px;border:none;background:none;padding:0;cursor:pointer}
  .col-width{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:700}
  .col-width input{width:90px}
  .col-board-wrap{position:relative;background:#fff;border:2px solid rgba(23,63,53,.18);
    border-radius:16px;overflow:hidden}
  #col-board{display:block;width:100%;height:auto;touch-action:none;cursor:crosshair}
  .col-sticky{position:absolute;width:150px;max-width:42%;border-radius:4px 4px 14px 4px;
    box-shadow:0 6px 16px rgba(0,0,0,.22);padding:4px 8px 8px;z-index:2}
  .col-sticky-head{display:flex;align-items:center;gap:2px;cursor:grab;touch-action:none;
    font-size:11px;color:rgba(34,48,43,.65);padding:2px 0}
  .col-sticky-by{flex:1;font-weight:800;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .col-sticky-head button{padding:2px 4px;font-size:12px}
  .col-sticky textarea{width:100%;box-sizing:border-box;border:none;background:transparent;
    font:inherit;font-size:13.5px;line-height:1.45;resize:none;outline:none;color:#33402f}
  /* Kanban */
  .col-kanban{display:grid;grid-template-columns:repeat(3,1fr);gap:12px}
  .col-col{background:rgba(23,63,53,.05);border-radius:16px;padding:10px;min-height:180px}
  .col-col h3{margin:2px 4px 10px;font-size:14.5px;color:var(--teal,#173f35)}
  .col-count{background:var(--gold,#e9c46a);border-radius:999px;padding:0 8px;font-size:12px}
  .col-card-task{background:#fff;border-radius:12px;padding:10px 12px;margin-bottom:8px;
    box-shadow:0 3px 10px rgba(23,63,53,.12)}
  .col-card-task p{margin:0 0 8px;font-size:14px;line-height:1.45;word-break:break-word}
  .col-card-meta{display:flex;justify-content:space-between;align-items:center;gap:6px;
    font-size:11.5px;color:var(--ink-soft,#5a6b63)}
  .col-card-btns{display:inline-flex;gap:4px}
  .col-card-btns button{background:rgba(23,63,53,.08);border-radius:8px;padding:4px 9px;
    font-size:12px;font-weight:800;color:var(--teal,#173f35)}
  /* Pomodoro */
  .col-timer{text-align:center;max-width:520px;margin:0 auto}
  .col-seg{display:inline-flex;background:rgba(23,63,53,.08);border-radius:999px;padding:4px;gap:4px}
  .col-seg button{padding:8px 20px;border-radius:999px;font-weight:900;font-size:14px;color:var(--ink-soft,#5a6b63)}
  .col-seg button.sel{background:var(--teal,#173f35);color:#fff7ea}
  .col-clock{font-size:clamp(64px,16vw,104px);font-weight:900;line-height:1.25;
    color:var(--teal,#173f35);font-variant-numeric:tabular-nums}
  .col-timer.break .col-clock{color:var(--mint,#2a9d8f)}
  .col-progress{height:10px;border-radius:999px;background:rgba(23,63,53,.1);overflow:hidden;margin:4px 0 8px}
  .col-progress i{display:block;height:100%;width:0;border-radius:999px;
    background:linear-gradient(90deg,var(--amber,#f4a259),var(--coral,#ef6461));transition:width .5s linear}
  .col-timer-label{font-weight:800;color:var(--ink-soft,#5a6b63);min-height:24px;margin:4px 0 10px}
  .col-timer>input{width:100%;box-sizing:border-box;text-align:center;margin-bottom:12px}
  .col-presets{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-bottom:16px}
  .col-custom-min{display:inline-flex;gap:6px}
  .col-custom-min input{width:84px;flex:none;text-align:center}
  .col-timer-actions{display:flex;gap:10px;justify-content:center;flex-wrap:wrap}
  .col-timer-pill{position:fixed;bottom:118px;inset-inline-start:14px;z-index:60;
    background:var(--glass-dark,rgba(23,63,53,.9));color:#fff7ea;font-weight:900;font-size:15px;
    padding:9px 16px;border-radius:999px;box-shadow:0 8px 24px rgba(0,0,0,.3)}
  /* Poll */
  .col-poll-q{font-size:18px;font-weight:900;color:var(--teal,#173f35);line-height:1.45}
  .col-badge{background:var(--coral,#ef6461);color:#fff;border-radius:999px;
    padding:1px 10px;font-size:11.5px;vertical-align:middle}
  .col-poll-opt{position:relative;display:flex;flex-wrap:wrap;align-items:center;gap:6px 10px;
    width:100%;text-align:start;background:#fff;border:2px solid rgba(23,63,53,.14);
    border-radius:14px;padding:12px 14px;margin-bottom:9px;overflow:hidden;font:inherit}
  .col-poll-opt.mine{border-color:var(--mint,#2a9d8f)}
  .col-poll-opt:disabled{opacity:.75;cursor:default}
  .col-poll-bar{position:absolute;inset-block:0;inset-inline-start:0;
    background:rgba(42,157,143,.18);transition:width .45s ease}
  .col-poll-text{position:relative;font-weight:800;font-size:15px;flex:1}
  .col-poll-num{position:relative;font-size:12.5px;font-weight:800;color:var(--teal-2,#1f5c4d)}
  .col-poll-who{position:relative;flex-basis:100%;font-size:11.5px;color:var(--ink-soft,#5a6b63)}
  .col-create{margin-top:16px;background:rgba(23,63,53,.05);border-radius:16px;padding:10px 14px}
  .col-create summary{cursor:pointer;font-weight:900;color:var(--teal,#173f35);padding:4px 0}
  /* Notes, links, and calendar */
  .col-links,.col-events{list-style:none;margin:0;padding:0}
  .col-links li,.col-events li{display:flex;align-items:center;gap:8px;background:#fff;
    border-radius:12px;padding:10px 13px;margin-bottom:8px;box-shadow:0 2px 8px rgba(23,63,53,.08)}
  .col-links a{flex:1;color:var(--teal-2,#1f5c4d);font-weight:800;text-decoration:none;
    overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .col-link-by{font-size:11.5px;color:var(--ink-soft,#5a6b63);white-space:nowrap}
  .col-links li button,.col-events li button{color:#b3372f;font-weight:900;padding:2px 6px}
  .col-event-when{font-size:12.5px;font-weight:800;color:var(--teal-2,#1f5c4d);white-space:nowrap}
  .col-event-title{flex:1;font-weight:700}
  .col-event.today{outline:2px solid var(--gold,#e9c46a)}
  .col-event.past{opacity:.55}
  /* Fallback dock */
  .col-dock{position:fixed;bottom:118px;inset-inline-end:12px;z-index:60;display:flex;
    flex-direction:column;gap:7px}
  .col-dock button{width:46px;height:46px;border-radius:50%;font-size:20px;
    background:var(--glass,rgba(255,250,240,.94));box-shadow:0 6px 18px rgba(0,0,0,.25)}
  @media (max-width:720px){
    .col-overlay{padding:0;align-items:flex-end}
    .col-card{width:100%;max-height:94dvh;border-radius:22px 22px 0 0}
    .col-kanban{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:6px}
    .col-col{flex:0 0 82%;scroll-snap-align:start}
    .col-form{flex-wrap:wrap}
    .col-form input{flex:1 1 160px}
    .col-event{flex-wrap:wrap}
    .col-sticky{width:118px}
    .col-timer-pill{bottom:150px}
  }`;
  document.head.appendChild(st);
}
