// Nestwork UX 21-25 (agent 5): collaboration helpers.
// 21 last-activity badges on the collab dock tools, 22 one-click meeting
// summary copy, 23 quick-add task / poll templates, 24 focus-session
// banner, 25 pointer ping on the map.
// Coordination with collab.js: quick-add writes full snapshots on the
// existing "tasks" / "poll" sync channels (same shape collab.js merges:
// {v:2, rev, at, by, ...}) and re-emits them locally on the ctx bus, since
// the server does not echo a sync back to its sender - that is how the
// local collab panel sees the new task/poll immediately. Focus sessions
// and pings use their own channels ("ux-focus", "ux-ping"); if those are
// not whitelisted yet by net.js / the room worker, net.sync returns false
// and the feature still works locally instead of erroring.

const ZONE_NAMES = ["Lobby", "Meeting room", "Cafe", "Focus room A", "Focus room B",
  "Open workspace", "Cafe nook", "Hallway", "Library", "Game room", "Terrace",
  "Collaboration studio", "Focus room C", "Lounge"];
const ACTIVITY_TOOLS = [
  { channel: "board2", dock: "collab-board", label: "Whiteboard" },
  { channel: "tasks", dock: "collab-tasks", label: "Tasks" },
  { channel: "timer", dock: "collab-timer", label: "Pomodoro" },
  { channel: "poll", dock: "collab-poll", label: "Poll" },
  { channel: "notes", dock: "collab-notes", label: "Meeting notes" },
  { channel: "calendar", dock: "collab-calendar", label: "Office calendar" },
];
const TASK_TEMPLATES = [
  "Review today's priorities",
  "Prepare the meeting agenda",
  "Follow up on open questions",
  "Share a progress update",
];
const POLL_TEMPLATES = [
  { q: "Lunch together today?", options: ["Yes, let's go", "Order in", "Skip today"] },
  { q: "When should we meet?", options: ["In 30 minutes", "This afternoon", "Tomorrow morning"] },
  { q: "Ready to ship this?", options: ["Ship it", "Needs one more pass", "Not yet"] },
];
const TASK_COLS = ["To do", "In progress", "Done"];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d);
const str = (v, max) => (typeof v === "string" ? v.slice(0, max) : "");
const arr = (v) => (Array.isArray(v) ? v : []);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-4);
const clone = (v) => { try { return JSON.parse(JSON.stringify(v ?? null)); } catch (_) { return null; } };

export function init(ctx) {
  if (!ctx || ctx.__uxCollabInit) return null;
  ctx.__uxCollabInit = true;
  const S = ctx.S || {};
  const toast = (m) => { try { ctx.toast?.(m); } catch (_) {} };
  const me = () => { try { return ctx.me?.() || null; } catch (_) { return null; } };
  const myName = () => str(me()?.name || S.name, 40) || "Teammate";
  const myId = () => String(me()?.id ?? S.myId ?? myName());
  const syncState = () => (S.syncState && typeof S.syncState === "object" ? S.syncState : {});

  injectStyle();

  // Throttled sync sending: the server allows 4 sync messages per second
  // across all channels, and collab.js sends too, so keep a polite gap.
  const sendQueue = [];
  let sendTimer = null, lastSendAt = 0;
  function sendSync(channel, data) {
    const i = sendQueue.findIndex((m) => m.channel === channel && channel !== "ux-ping");
    if (i >= 0) sendQueue[i].data = data;
    else sendQueue.push({ channel, data });
    pumpSend();
  }
  function pumpSend() {
    if (sendTimer || !sendQueue.length) return;
    const wait = Math.max(0, 320 - (Date.now() - lastSendAt));
    sendTimer = setTimeout(() => {
      sendTimer = null;
      const msg = sendQueue.shift();
      if (!msg) return;
      lastSendAt = Date.now();
      try { ctx.net?.sync?.(msg.channel, msg.data); } catch (_) {}
      pumpSend();
    }, wait);
  }
  // Publish on an existing collab channel: update shared state, tell the
  // local collab module (no server echo to the sender), then send.
  function publishCollab(channel, data) {
    try { if (S.syncState) S.syncState[channel] = data; } catch (_) {}
    try { ctx.emit?.("sync", { channel, data, local: true }); } catch (_) {}
    noteActivity(channel, data?.at, data?.by);
    sendSync(channel, data);
  }

  // ---- 21. Last-activity badges -------------------------------------------
  const activity = new Map(); // channel -> {at, by}
  function noteActivity(channel, at, by) {
    const t = num(at);
    if (!channel || !t) return;
    const prev = activity.get(channel);
    if (!prev || t >= prev.at) activity.set(channel, { at: t, by: str(by, 40) });
    paintBadges();
  }
  function relTime(at) {
    const s = Math.max(0, Math.round((Date.now() - at) / 1000));
    if (s < 50) return "now";
    if (s < 3600) return `${Math.round(s / 60)}m`;
    if (s < 86400) return `${Math.round(s / 3600)}h`;
    return `${Math.round(s / 86400)}d`;
  }
  function badgeFor(btn) {
    let b = btn.querySelector(":scope > .ux-collab-badge");
    if (!b) {
      b = document.createElement("span");
      b.className = "ux-collab-badge";
      b.hidden = true;
      btn.appendChild(b);
    }
    return b;
  }
  function paintBadges() {
    try {
      for (const tool of ACTIVITY_TOOLS) {
        const btn = document.querySelector(`[data-dock="${tool.dock}"]`);
        if (!btn) continue;
        const a = activity.get(tool.channel);
        const badge = badgeFor(btn);
        if (!a?.at) { badge.hidden = true; continue; }
        const fresh = Date.now() - a.at < 2 * 60 * 1000;
        badge.hidden = false;
        badge.className = `ux-collab-badge${fresh ? " ux-collab-badge-fresh" : ""}`;
        badge.textContent = relTime(a.at);
        const when = new Date(a.at).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
        btn.title = `${tool.label} - last activity ${when}${a.by ? ` by ${a.by}` : ""}`;
      }
      // Quick-add button mirrors the newest task/poll activity.
      const quick = document.querySelector('[data-dock="ux-collab-quick"]');
      if (quick) {
        const latest = [activity.get("tasks"), activity.get("poll")]
          .filter(Boolean).sort((x, y) => y.at - x.at)[0];
        const badge = badgeFor(quick);
        badge.hidden = !latest?.at;
        if (latest?.at) {
          badge.className = `ux-collab-badge${Date.now() - latest.at < 120000 ? " ux-collab-badge-fresh" : ""}`;
          badge.textContent = relTime(latest.at);
        }
      }
    } catch (_) {}
  }
  function seedActivity() {
    const state = syncState();
    for (const tool of ACTIVITY_TOOLS) {
      const d = state[tool.channel];
      if (d && typeof d === "object") noteActivity(tool.channel, d.at, d.by);
    }
    paintBadges();
  }

  // ---- 22. Meeting summary copy -------------------------------------------
  function buildSummary() {
    const state = syncState();
    const lines = [];
    const date = new Date().toLocaleDateString("en-US",
      { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    lines.push(`Nestwork meeting summary - ${date}`);
    let people = [];
    try { people = [myName(), ...arr(ctx.peers?.()).map((p) => str(p?.name, 40)).filter(Boolean)]; }
    catch (_) { people = [myName()]; }
    lines.push(`People here: ${[...new Set(people)].join(", ")}`);
    const notes = str(state.notes?.text, 3000).trim();
    lines.push("", "Notes:", notes || "(no notes yet)");
    const links = arr(state.notes?.links).filter((l) => l?.url);
    if (links.length) {
      lines.push("", "Shared links:");
      for (const l of links.slice(0, 30)) lines.push(`- ${str(l.title, 80) || l.url} ${l.url}`);
    }
    const poll = state.poll;
    lines.push("", "Poll:");
    if (poll?.q && arr(poll.options).length) {
      const votes = poll.votes && typeof poll.votes === "object" ? Object.values(poll.votes) : [];
      lines.push(`${str(poll.q, 160)}${poll.closed ? " (closed)" : ""} - ${votes.length} votes`);
      const ranked = arr(poll.options).map((o) => ({
        text: str(o?.text, 70),
        count: votes.filter((v) => (typeof v === "string" ? v : v?.o) === o?.id).length,
      })).sort((a, b) => b.count - a.count);
      ranked.forEach((o, i) => lines.push(`- ${o.text}: ${o.count}${i === 0 && o.count ? " (leading)" : ""}`));
    } else lines.push("(no poll yet)");
    const items = arr(state.tasks?.items).filter((t) => t?.title);
    lines.push("", `Tasks (${items.length}):`);
    if (!items.length) lines.push("(no tasks yet)");
    TASK_COLS.forEach((col, ci) => {
      const inCol = items.filter((t) => clamp(num(t.col) | 0, 0, 2) === ci);
      if (!inCol.length) return;
      lines.push(`${col}:`);
      for (const t of inCol) lines.push(`- ${str(t.title, 90)}${t.by ? ` (${str(t.by, 40)})` : ""}`);
    });
    return lines.join("\n");
  }
  async function copyText(text) {
    try {
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
      throw new Error("no clipboard");
    } catch (_) {
      try {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.className = "ux-collab-copybox";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand?.("copy");
        ta.remove();
        return !!ok;
      } catch (_) { return false; }
    }
  }
  let copyResetTimer = null;
  async function copySummary() {
    const ok = await copyText(buildSummary());
    const btn = document.querySelector('[data-dock="ux-collab-summary"]');
    const label = btn?.querySelector(".dock-label");
    if (label) {
      label.textContent = ok ? "Copied" : "Copy failed";
      btn.classList.toggle("ux-collab-copied", ok);
      clearTimeout(copyResetTimer);
      copyResetTimer = setTimeout(() => {
        label.textContent = "Copy summary";
        btn.classList.remove("ux-collab-copied");
      }, 2200);
    }
    toast(ok ? "Meeting summary copied - paste it anywhere."
             : "Copy was blocked by the browser; open Meeting notes instead.");
    return ok;
  }

  // ---- 23. Quick-add templates --------------------------------------------
  function quickAddTask(title) {
    title = str(title, 90).trim();
    if (!title) return false;
    const prev = clone(syncState().tasks) || {};
    const items = arr(prev.items).filter((t) => t?.id && t?.title).slice(-49);
    if (arr(prev.items).length >= 50) { toast("The task board is full; delete a few tasks first."); return false; }
    items.push({ id: uid(), title, col: 0, by: myName(), u: Date.now() });
    publishCollab("tasks", {
      v: 2, rev: num(prev.rev) + 1, at: Date.now(), by: myName(),
      items, deleted: arr(prev.deleted).slice(-120),
    });
    toast(`Task added: ${title}`);
    return true;
  }
  let pollConfirmIdx = -1;
  function quickAddPoll(template, idx) {
    const prev = clone(syncState().poll) || {};
    const openPoll = prev.q && !prev.closed && arr(prev.options).length;
    if (openPoll && pollConfirmIdx !== idx) {
      pollConfirmIdx = idx;
      toast(`A poll is already open ("${str(prev.q, 60)}"). Tap the template again to replace it.`);
      paintQuickPanel();
      return false;
    }
    pollConfirmIdx = -1;
    publishCollab("poll", {
      v: 2, rev: num(prev.rev) + 1, at: Date.now(), by: myName(),
      id: uid(), q: str(template.q, 160),
      options: template.options.slice(0, 8).map((text) => ({ id: uid(), text: str(text, 70) })),
      votes: {}, closed: false,
    });
    toast(`Poll started: ${template.q}`);
    return true;
  }

  let quickPanel = null;
  function paintQuickPanel() {
    if (!quickPanel || quickPanel.hidden) return;
    const body = quickPanel.querySelector(".ux-collab-quick-body");
    if (!body) return;
    const focusActive = focus && focus.endsAt > Date.now() && !focus.ended;
    body.innerHTML = `
      <h3 class="ux-collab-h">Quick task</h3>
      <div class="ux-collab-chips">
        ${TASK_TEMPLATES.map((t, i) =>
          `<button class="ux-collab-chip" data-ux-task="${i}">+ ${esc(t)}</button>`).join("")}
      </div>
      <form class="ux-collab-form" data-ux-form="task">
        <input name="title" maxlength="90" placeholder="Or type a task..." aria-label="Task title">
        <button class="ux-collab-btn ux-collab-btn-primary" type="submit">Add</button>
      </form>
      <h3 class="ux-collab-h">Quick poll</h3>
      <div class="ux-collab-chips">
        ${POLL_TEMPLATES.map((p, i) =>
          `<button class="ux-collab-chip${pollConfirmIdx === i ? " ux-collab-chip-warn" : ""}" data-ux-poll="${i}">
            ${pollConfirmIdx === i ? "Tap again to replace: " : ""}${esc(p.q)}</button>`).join("")}
      </div>
      <h3 class="ux-collab-h">Focus session</h3>
      ${focusActive
        ? `<p class="ux-collab-note">A focus session is running - use the banner at the top to join or leave.</p>`
        : `<div class="ux-collab-chips">
            ${[15, 25, 50].map((m) =>
              `<button class="ux-collab-chip" data-ux-focus="${m}">Start ${m} min focus</button>`).join("")}
          </div>`}
      <p class="ux-collab-note">Tasks and polls sync to everyone right away, no full panel needed.</p>`;
  }
  function ensureQuickPanel() {
    if (quickPanel) return quickPanel;
    quickPanel = document.createElement("section");
    quickPanel.className = "ux-collab-quick";
    quickPanel.hidden = true;
    quickPanel.setAttribute("dir", "ltr");
    quickPanel.setAttribute("aria-label", "Quick add");
    quickPanel.innerHTML = `
      <div class="ux-collab-quick-head">
        <strong>Quick add</strong>
        <button class="ux-collab-x" data-ux-close aria-label="Close quick add">✕</button>
      </div>
      <div class="ux-collab-quick-body"></div>`;
    document.body.appendChild(quickPanel);
    quickPanel.addEventListener("click", (e) => {
      try {
        if (e.target.closest("[data-ux-close]")) { quickPanel.hidden = true; return; }
        const taskBtn = e.target.closest("[data-ux-task]");
        if (taskBtn) { quickAddTask(TASK_TEMPLATES[num(taskBtn.dataset.uxTask)]); return; }
        const pollBtn = e.target.closest("[data-ux-poll]");
        if (pollBtn) {
          const i = num(pollBtn.dataset.uxPoll);
          if (quickAddPoll(POLL_TEMPLATES[i], i)) quickPanel.hidden = true;
          return;
        }
        const focusBtn = e.target.closest("[data-ux-focus]");
        if (focusBtn) { startFocus(num(focusBtn.dataset.uxFocus, 25)); quickPanel.hidden = true; }
      } catch (_) {}
    });
    quickPanel.addEventListener("submit", (e) => {
      e.preventDefault();
      try {
        const input = e.target.querySelector('input[name="title"]');
        if (quickAddTask(input?.value) && input) input.value = "";
      } catch (_) {}
    });
    quickPanel.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") quickPanel.hidden = true;
    });
    return quickPanel;
  }
  function toggleQuickPanel() {
    const panel = ensureQuickPanel();
    panel.hidden = !panel.hidden;
    if (!panel.hidden) {
      pollConfirmIdx = -1;
      paintQuickPanel();
      panel.querySelector('input[name="title"]')?.focus?.();
    }
  }

  // ---- 24. Focus-session banner -------------------------------------------
  // State: {v:1,id,host,hostName,label,endsAt,durMin,ended,at,
  //         members:{id:{n,at,on}}} - per-member timestamps merge cleanly
  // when two people join at the same moment.
  let focus = null;
  let dismissedTimerEndsAt = 0;
  const banner = document.createElement("div");
  banner.className = "ux-collab-banner";
  banner.hidden = true;
  banner.setAttribute("dir", "ltr");
  banner.setAttribute("role", "status");
  document.body.appendChild(banner);
  banner.addEventListener("click", (e) => {
    try {
      const act = e.target.closest("[data-ux-focus-act]")?.dataset.uxFocusAct;
      if (act === "join") joinFocus();
      else if (act === "leave") leaveFocus();
      else if (act === "end") endFocus();
      else if (act === "dismiss") {
        dismissedTimerEndsAt = num(syncState().timer?.endsAt);
        if (focus && focus.endsAt <= Date.now()) focus = null;
        paintBanner();
      } else if (act === "join-timer") {
        const t = syncState().timer || {};
        startFocus(Math.max(1, Math.round((num(t.endsAt) - Date.now()) / 60000)),
          str(t.label, 60), num(t.endsAt));
      }
    } catch (_) {}
  });

  function cleanFocus(d) {
    if (!d || typeof d !== "object" || !d.id) return null;
    const members = {};
    if (d.members && typeof d.members === "object") {
      for (const [id, m] of Object.entries(d.members).slice(0, 40)) {
        if (m && typeof m === "object")
          members[str(id, 60)] = { n: str(m.n, 40), at: num(m.at), on: !!m.on };
      }
    }
    return {
      v: 1, id: str(d.id, 24), host: str(d.host, 60), hostName: str(d.hostName, 40),
      label: str(d.label, 60), endsAt: num(d.endsAt),
      durMin: clamp(num(d.durMin, 25), 1, 240), ended: !!d.ended,
      at: num(d.at), members,
    };
  }
  function mergeFocus(remote) {
    if (!remote) return;
    if (!focus || focus.id !== remote.id) {
      if (focus && remote.at < focus.at && !remote.ended) return;
      focus = remote;
    } else {
      const merged = { ...focus.members };
      let learned = false;
      for (const [id, m] of Object.entries(remote.members)) {
        if (!merged[id] || m.at > merged[id].at) { merged[id] = m; learned = true; }
      }
      const newer = remote.at >= focus.at ? remote : focus;
      const iKnewMore = Object.entries(focus.members)
        .some(([id, m]) => !remote.members[id] || m.at > remote.members[id].at);
      focus = { ...newer, members: merged, ended: focus.ended || remote.ended };
      // Heal a simultaneous-join race once: rebroadcast the union.
      if (iKnewMore && !focus.ended && focus.endsAt > Date.now()) {
        focus.at = Date.now();
        sendSync("ux-focus", clone(focus));
      }
      void learned;
    }
    paintBanner();
    paintQuickPanel();
  }
  function publishFocus() {
    if (!focus) return;
    focus.at = Date.now();
    try { if (S.syncState) S.syncState["ux-focus"] = clone(focus); } catch (_) {}
    sendSync("ux-focus", clone(focus));
    paintBanner();
    paintQuickPanel();
  }
  function startFocus(minutes, label = "", endsAt = 0) {
    if (focus && !focus.ended && focus.endsAt > Date.now()) { joinFocus(); return; }
    const durMin = clamp(Math.round(num(minutes, 25)) || 25, 1, 240);
    focus = {
      v: 1, id: uid(), host: myId(), hostName: myName(), label: str(label, 60),
      endsAt: endsAt > Date.now() ? endsAt : Date.now() + durMin * 60000,
      durMin, ended: false, at: Date.now(),
      members: { [myId()]: { n: myName(), at: Date.now(), on: true } },
    };
    publishFocus();
    toast(`Focus session started (${durMin} min) - teammates can join from the banner.`);
  }
  function joinFocus() {
    if (!focus || focus.ended || focus.endsAt <= Date.now()) return;
    focus.members[myId()] = { n: myName(), at: Date.now(), on: true };
    publishFocus();
    toast("You joined the focus session. Heads down!");
  }
  function leaveFocus() {
    if (!focus) return;
    focus.members[myId()] = { n: myName(), at: Date.now(), on: false };
    publishFocus();
    toast("You left the focus session.");
  }
  function endFocus() {
    if (!focus) return;
    focus.ended = true;
    publishFocus();
    toast("Focus session ended.");
  }
  const fmtRemain = (ms) => {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  };
  let bannerSig = "";
  function setBanner(className, html) {
    // Repaint only when structure changes; the clock ticks in place so a
    // Join/Leave click is never eaten by a re-render.
    const sig = html.replace(/>\d{2}:\d{2}</, ">#<");
    banner.hidden = false;
    if (sig === bannerSig) {
      const clock = banner.querySelector(".ux-collab-banner-clock");
      const m = html.match(/>(\d{2}:\d{2})</);
      if (clock && m && clock.textContent !== m[1]) clock.textContent = m[1];
      return;
    }
    bannerSig = sig;
    banner.className = className;
    banner.innerHTML = html;
  }
  function paintBanner() {
    try {
      const nowMs = Date.now();
      if (focus && !focus.ended && focus.endsAt > nowMs) {
        const inList = Object.values(focus.members).filter((m) => m.on);
        const iAmIn = !!focus.members[myId()]?.on;
        const iAmHost = focus.host === myId();
        setBanner(`ux-collab-banner${iAmIn ? " ux-collab-banner-in" : ""}`, `
          <span class="ux-collab-banner-dot" aria-hidden="true"></span>
          <span class="ux-collab-banner-text">
            <strong>Focus session</strong>${focus.label ? ` · ${esc(focus.label)}` : ""}
            · <span class="ux-collab-banner-clock">${fmtRemain(focus.endsAt - nowMs)}</span> left
            · ${inList.length} in${inList.length ? ` (${esc(inList.map((m) => m.n).filter(Boolean).slice(0, 4).join(", "))}${inList.length > 4 ? ", ..." : ""})` : ""}
            ${focus.hostName ? `· by ${esc(focus.hostName)}` : ""}
          </span>
          ${iAmIn
            ? `<button class="ux-collab-btn" data-ux-focus-act="leave">Leave</button>`
            : `<button class="ux-collab-btn ux-collab-btn-primary" data-ux-focus-act="join">Join</button>`}
          ${iAmHost ? `<button class="ux-collab-btn" data-ux-focus-act="end">End</button>` : ""}`);
        return;
      }
      if (focus && (focus.ended || focus.endsAt <= nowMs) && nowMs - focus.endsAt < 60000 && !focus.ended) {
        setBanner("ux-collab-banner ux-collab-banner-done", `
          <span class="ux-collab-banner-text"><strong>Focus session complete</strong> - nice work, take a breather.</span>
          <button class="ux-collab-btn" data-ux-focus-act="dismiss">Dismiss</button>`);
        return;
      }
      if (focus && focus.ended) focus = null;
      // No ux-focus session: mirror a running shared Pomodoro as an invite.
      const t = syncState().timer;
      if (t?.running && t.mode === "focus" && num(t.endsAt) > nowMs
          && num(t.endsAt) !== dismissedTimerEndsAt) {
        setBanner("ux-collab-banner", `
          <span class="ux-collab-banner-dot" aria-hidden="true"></span>
          <span class="ux-collab-banner-text">
            <strong>Focus time</strong>${t.label ? ` · ${esc(str(t.label, 60))}` : ""}
            · <span class="ux-collab-banner-clock">${fmtRemain(num(t.endsAt) - nowMs)}</span> left
            ${t.by ? `· started by ${esc(str(t.by, 40))}` : ""}
          </span>
          <button class="ux-collab-btn ux-collab-btn-primary" data-ux-focus-act="join-timer">Join focus</button>
          <button class="ux-collab-x" data-ux-focus-act="dismiss" aria-label="Dismiss focus banner">✕</button>`);
        return;
      }
      banner.hidden = true; bannerSig = "";
    } catch (_) { banner.hidden = true; bannerSig = ""; }
  }

  // ---- 25. Pointer ping ----------------------------------------------------
  const pingLayer = document.createElement("div");
  pingLayer.className = "ux-collab-pings";
  pingLayer.setAttribute("aria-hidden", "true");
  document.body.appendChild(pingLayer);
  const hint = document.createElement("div");
  hint.className = "ux-collab-hint";
  hint.hidden = true;
  hint.textContent = "Click a spot on the map to ping it - Esc to cancel";
  document.body.appendChild(hint);
  let pingArmed = false;
  const activePings = new Map(); // id -> {x,y,by,zone,until,el}
  let pingRaf = null, lastPingToastAt = 0;

  function zoneAt(x, y) {
    try {
      const zones = arr(S.zones);
      const hit = zones.find((z) => x >= z.x && x <= z.x + z.w && y >= z.y && y <= z.y + z.h);
      if (hit) return ZONE_NAMES[hit.id] || "the office";
    } catch (_) {}
    return "the office";
  }
  function project(x, y) {
    try {
      const p = S.renderer?.project?.(x, y);
      if (p && Number.isFinite(p.sx) && Number.isFinite(p.sy)) return p;
    } catch (_) {}
    // Fallback approximation around my own position if the renderer is gone.
    const m = me();
    const zoom = clamp(num(S.zoom, 1) || 1, 0.45, 2.4);
    const scale = 48 * zoom;
    return {
      sx: innerWidth / 2 + (x - num(m?.x, 32)) * scale,
      sy: innerHeight / 2 + (y - num(m?.y, 22)) * scale,
      scale,
    };
  }
  function showPing(ping, mine) {
    const id = str(ping.id, 24) || uid();
    if (activePings.has(id)) return;
    const el = document.createElement("div");
    el.className = "ux-collab-ping";
    el.innerHTML = `
      <span class="ux-collab-ping-ring"></span>
      <span class="ux-collab-ping-ring ux-collab-ping-ring2"></span>
      <span class="ux-collab-ping-dot"></span>
      <span class="ux-collab-ping-label">${esc(str(ping.by, 40) || "Teammate")} · ${esc(str(ping.zone, 40) || zoneAt(ping.x, ping.y))}</span>`;
    pingLayer.appendChild(el);
    activePings.set(id, {
      x: clamp(num(ping.x, 32), 0, 64), y: clamp(num(ping.y, 22), 0, 44),
      until: Date.now() + 6000, el,
    });
    if (!mine && Date.now() - lastPingToastAt > 4000) {
      lastPingToastAt = Date.now();
      toast(`📍 ${str(ping.by, 40) || "A teammate"} pinged ${str(ping.zone, 40) || zoneAt(ping.x, ping.y)} - follow the ring.`);
    }
    runPingLoop();
  }
  function runPingLoop() {
    if (pingRaf) return;
    const step = () => {
      pingRaf = null;
      const nowMs = Date.now();
      for (const [id, p] of [...activePings]) {
        if (nowMs > p.until) { p.el.remove(); activePings.delete(id); continue; }
        const s = project(p.x, p.y);
        const off = s.sx < 24 || s.sx > innerWidth - 24 || s.sy < 24 || s.sy > innerHeight - 24;
        const cx = clamp(s.sx, 28, Math.max(28, innerWidth - 28));
        const cy = clamp(s.sy, 28, Math.max(28, innerHeight - 28));
        p.el.style.transform = `translate(${cx.toFixed(1)}px, ${cy.toFixed(1)}px)`;
        p.el.classList.toggle("ux-collab-ping-off", off);
        if (off) {
          const ang = Math.atan2(s.sy - cy, s.sx - cx);
          p.el.style.setProperty("--ux-collab-ping-ang", `${ang.toFixed(3)}rad`);
        }
        p.el.style.opacity = String(clamp((p.until - nowMs) / 1200, 0, 1));
      }
      if (activePings.size) pingRaf = requestAnimationFrame(step);
    };
    pingRaf = requestAnimationFrame(step);
  }
  function pingAt(x, y) {
    const px = clamp(num(x, NaN), 0.5, 63.5);
    const py = clamp(num(y, NaN), 0.5, 43.5);
    if (!Number.isFinite(px) || !Number.isFinite(py)) return false;
    const ping = {
      v: 1, id: uid(), x: Math.round(px * 100) / 100, y: Math.round(py * 100) / 100,
      by: myName(), byId: myId(), zone: zoneAt(px, py), at: Date.now(),
    };
    showPing(ping, true);
    try { if (S.syncState) S.syncState["ux-ping"] = ping; } catch (_) {}
    sendSync("ux-ping", ping);
    return true;
  }
  function setPingArmed(on) {
    pingArmed = !!on;
    hint.hidden = !pingArmed;
    document.body.classList.toggle("ux-collab-ping-arming", pingArmed);
    document.querySelector('[data-dock="ux-collab-ping"]')
      ?.classList.toggle("ux-collab-armed", pingArmed);
  }
  // Capture phase so an armed/Alt click pings instead of walking there.
  document.addEventListener("pointerdown", (e) => {
    try {
      if (!pingArmed && !e.altKey) return;
      if (e.target?.id !== "gl") return;
      let point = null;
      try { point = S.renderer?.unproject?.(e.clientX, e.clientY); } catch (_) {}
      if (!point || !Number.isFinite(point.x)) {
        const m = me();
        const zoom = clamp(num(S.zoom, 1) || 1, 0.45, 2.4);
        point = {
          x: num(m?.x, 32) + (e.clientX - innerWidth / 2) / (48 * zoom),
          y: num(m?.y, 22) + (e.clientY - innerHeight / 2) / (48 * zoom),
        };
      }
      e.preventDefault();
      e.stopPropagation();
      pingAt(point.x, point.y);
      setPingArmed(false);
    } catch (_) {}
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && pingArmed) setPingArmed(false);
  });

  // ---- Dock buttons ---------------------------------------------------------
  const dockDefs = [
    { id: "ux-collab-summary", icon: "📋", label: "Copy summary", onClick: () => { void copySummary(); } },
    { id: "ux-collab-quick", icon: "⚡", label: "Quick add", onClick: toggleQuickPanel },
    { id: "ux-collab-ping", icon: "📍", label: "Ping a spot (or Alt+click)", onClick: () => setPingArmed(!pingArmed) },
  ];
  for (const def of dockDefs) {
    try { ctx.addDockButton?.(def); } catch (_) {}
  }

  // ---- Sync wiring ------------------------------------------------------------
  function onSync(msg) {
    try {
      if (!msg) return;
      if (msg.channel === "*") { // welcome snapshot
        const state = msg.data && typeof msg.data === "object" ? msg.data : syncState();
        for (const tool of ACTIVITY_TOOLS) {
          const d = state[tool.channel];
          if (d && typeof d === "object") noteActivity(tool.channel, d.at, d.by);
        }
        if (state["ux-focus"]) mergeFocus(cleanFocus(state["ux-focus"]));
        paintBanner();
        return;
      }
      const tool = ACTIVITY_TOOLS.find((t) => t.channel === msg.channel);
      if (tool && msg.data && typeof msg.data === "object")
        noteActivity(tool.channel, msg.data.at || Date.now(), msg.data.by || msg.name);
      if (msg.channel === "ux-focus") mergeFocus(cleanFocus(msg.data));
      else if (msg.channel === "ux-ping" && msg.data && typeof msg.data === "object") {
        if (Date.now() - num(msg.data.at) < 15000 && String(msg.data.byId ?? "") !== myId())
          showPing(msg.data, false);
      } else if (msg.channel === "timer") paintBanner();
    } catch (_) {}
  }
  try { ctx.on?.("sync", onSync); } catch (_) {}
  try {
    ctx.on?.("join", (d) => {
      seedActivity();
      const state = d?.sync || syncState();
      if (state?.["ux-focus"]) mergeFocus(cleanFocus(state["ux-focus"]));
      paintBanner();
    });
  } catch (_) {}
  try { ctx.on?.("tick", () => { paintBadges(); paintBanner(); }); } catch (_) {}

  seedActivity();
  if (syncState()["ux-focus"]) mergeFocus(cleanFocus(syncState()["ux-focus"]));
  paintBanner();
  // Relative badge times and the banner clock need a gentle heartbeat even
  // if the host never emits tick.
  setInterval(() => { paintBadges(); paintBanner(); }, 1000);

  return {
    copySummary, buildSummary, quickAddTask,
    quickAddPoll: (i) => quickAddPoll(POLL_TEMPLATES[clamp(num(i) | 0, 0, POLL_TEMPLATES.length - 1)],
      clamp(num(i) | 0, 0, POLL_TEMPLATES.length - 1)),
    startFocus, joinFocus, leaveFocus, pingAt,
    openQuickAdd: () => { ensureQuickPanel().hidden = false; paintQuickPanel(); },
    state: () => ({ activity: Object.fromEntries(activity), focus: clone(focus), pingArmed }),
  };
}

export default init;

function injectStyle() {
  if (document.getElementById("ux-collab-style")) return;
  const st = document.createElement("style");
  st.id = "ux-collab-style";
  st.textContent = `
  .ux-collab-badge{position:absolute;inset-inline-start:-5px;bottom:-5px;z-index:2;
    min-width:17px;height:17px;padding:0 4px;border-radius:999px;box-sizing:border-box;
    display:grid;place-items:center;background:#5a6b63;color:#fff7ea;
    font-size:9.5px;font-weight:900;line-height:1;pointer-events:none;
    box-shadow:0 2px 6px rgba(0,0,0,.3);border:2px solid rgba(255,250,240,.9)}
  .ux-collab-badge[hidden]{display:none}
  .ux-collab-badge-fresh{background:#2a9d8f;animation:ux-collab-pulse 1.6s ease-in-out infinite}
  @keyframes ux-collab-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.18)}}
  .ux-collab-copied{background:rgba(42,157,143,.35)!important}
  .ux-collab-armed{outline:3px solid #e9c46a;outline-offset:1px}
  body.ux-collab-ping-arming #gl{cursor:crosshair!important}
  .ux-collab-copybox{position:fixed;inset-inline-start:-9999px;top:0;opacity:0}
  .ux-collab-btn{padding:6px 13px;border-radius:999px;font-weight:800;font-size:12.5px;
    background:rgba(23,63,53,.1);color:var(--teal,#173f35);white-space:nowrap;cursor:pointer;border:none}
  .ux-collab-btn-primary{background:linear-gradient(135deg,var(--mint,#2a9d8f),var(--teal-2,#1f5c4d));color:#fff}
  .ux-collab-x{width:28px;height:28px;border-radius:50%;background:rgba(23,63,53,.08);
    font-size:13px;flex:none;cursor:pointer;border:none;color:inherit}
  .ux-collab-banner{position:fixed;top:calc(58px + env(safe-area-inset-top));left:50%;
    transform:translateX(-50%);z-index:34;display:flex;align-items:center;gap:9px;
    max-width:min(680px,calc(100vw - 130px));padding:8px 12px;border-radius:999px;
    background:var(--glass,rgba(255,250,240,.94));color:var(--ink,#22302b);
    box-shadow:0 10px 30px rgba(0,0,0,.28);font-size:13px;direction:ltr;text-align:left;
    font-family:var(--font,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif)}
  .ux-collab-banner[hidden]{display:none}
  .ux-collab-banner-in{outline:2px solid rgba(42,157,143,.65)}
  .ux-collab-banner-done{outline:2px solid rgba(233,196,106,.9)}
  .ux-collab-banner-dot{width:10px;height:10px;border-radius:50%;background:#2a9d8f;flex:none;
    animation:ux-collab-pulse 1.6s ease-in-out infinite}
  .ux-collab-banner-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .ux-collab-banner-clock{font-variant-numeric:tabular-nums;font-weight:900}
  .ux-collab-hint{position:fixed;bottom:calc(24px + env(safe-area-inset-bottom));left:50%;
    transform:translateX(-50%);z-index:36;padding:9px 16px;border-radius:999px;
    background:rgba(23,63,53,.92);color:#fff7ea;font-size:13px;font-weight:800;
    box-shadow:0 10px 30px rgba(0,0,0,.35);pointer-events:none;white-space:nowrap;
    max-width:calc(100vw - 24px);overflow:hidden;text-overflow:ellipsis}
  .ux-collab-hint[hidden]{display:none}
  .ux-collab-quick{position:fixed;top:calc(58px + env(safe-area-inset-top));
    inset-inline-end:66px;z-index:36;width:min(340px,calc(100vw - 84px));
    max-height:min(78dvh,620px);overflow-y:auto;border-radius:18px;padding:14px;
    background:var(--glass,rgba(255,250,240,.97));color:var(--ink,#22302b);
    box-shadow:0 18px 50px rgba(0,0,0,.35);direction:ltr;text-align:left;
    font-family:var(--font,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif)}
  .ux-collab-quick[hidden]{display:none}
  .ux-collab-quick-head{display:flex;align-items:center;justify-content:space-between;
    font-size:15px;color:var(--teal,#173f35);margin-bottom:4px}
  .ux-collab-h{margin:14px 0 7px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;
    color:var(--ink-soft,#5a6b63)}
  .ux-collab-chips{display:flex;flex-wrap:wrap;gap:6px}
  .ux-collab-chip{padding:7px 11px;border-radius:999px;font-weight:700;font-size:12.5px;
    background:rgba(23,63,53,.08);color:var(--teal,#173f35);cursor:pointer;border:none;text-align:left}
  .ux-collab-chip:hover{background:rgba(42,157,143,.22)}
  .ux-collab-chip-warn{background:rgba(239,100,97,.2);color:#b3372f}
  .ux-collab-form{display:flex;gap:7px;margin-top:8px}
  .ux-collab-form input{flex:1;min-width:0;padding:9px 11px;border-radius:12px;font:inherit;
    border:2px solid rgba(23,63,53,.16);background:#fff;color:inherit}
  .ux-collab-note{font-size:12px;color:var(--ink-soft,#5a6b63);line-height:1.5;margin:12px 0 0}
  .ux-collab-pings{position:fixed;inset:0;z-index:30;pointer-events:none;overflow:hidden}
  .ux-collab-ping{position:absolute;left:0;top:0;width:0;height:0;will-change:transform,opacity}
  .ux-collab-ping-ring{position:absolute;left:-13px;top:-13px;width:26px;height:26px;
    border-radius:50%;border:3px solid #e63946;box-sizing:border-box;
    animation:ux-collab-ring 1.4s ease-out infinite}
  .ux-collab-ping-ring2{animation-delay:.7s}
  @keyframes ux-collab-ring{0%{transform:scale(.45);opacity:.95}100%{transform:scale(2.6);opacity:0}}
  .ux-collab-ping-dot{position:absolute;left:-4px;top:-4px;width:8px;height:8px;
    border-radius:50%;background:#e63946;box-shadow:0 0 0 2px #fff}
  .ux-collab-ping-label{position:absolute;left:0;top:-34px;transform:translateX(-50%);
    padding:3px 9px;border-radius:999px;background:rgba(23,63,53,.92);color:#fff7ea;
    font-size:11.5px;font-weight:800;white-space:nowrap}
  .ux-collab-ping-off .ux-collab-ping-ring{display:none}
  .ux-collab-ping-off .ux-collab-ping-dot{width:0;height:0;background:none;box-shadow:none;
    border-top:8px solid transparent;border-bottom:8px solid transparent;
    border-left:14px solid #e63946;border-radius:0;left:-7px;top:-8px;
    transform:rotate(var(--ux-collab-ping-ang,0rad))}
  @media (max-width:640px){
    .ux-collab-banner{max-width:calc(100vw - 16px);top:calc(52px + env(safe-area-inset-top));
      font-size:12px;padding:7px 9px}
    .ux-collab-quick{inset-inline-end:60px;width:min(320px,calc(100vw - 72px))}
  }`;
  document.head.appendChild(st);
}
