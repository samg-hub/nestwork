// Nestwork UX (agent 3, items 11-15): unread divider + jump-to-latest pill,
// typing indicator, per-tab/DM draft autosave, quick-reply + emoji row, and
// grouped messages with timestamps and copy (hover button / long-press).
// Contract: export function init(ctx). Self-contained, English-only, CSS
// classes prefixed ux-chat-, every feature fails silently on its own.
//
// Architecture notes (verified against web/app.js + modules/chat-plus.js):
// - app.js renderChat() rebuilds #chat-log from scratch on every message and
//   auto-scrolls only when already near the bottom (or the message is mine),
//   so this module re-decorates .msg nodes via a MutationObserver, exactly
//   like chat-plus (which adds reply/react UI inside .msg; we never touch
//   .msg-body text, so its matching and quotes keep working).
// - Visible entries mirror chatVisibleInTab in app.js: sys only in "all",
//   DM both directions for S.dmTarget, "near" also shown in the "all" tab.
// - Typing rides ctx.net.sync("ux-typing", ...) and ctx.on("sync", ...).
//   Sync state is last-write-wins per channel on the server, so each payload
//   is a single typer and receivers keep their own expiring map.

const DRAFT_KEY = "nestwork-ux-chat-drafts";
const DRAFT_MAX = 30;
const GROUP_GAP_MS = 5 * 60 * 1000;
const NEAR_BOTTOM_PX = 80;
const TYPING_THROTTLE_MS = 2500;
const TYPING_TTL_MS = 4500;
const QUICK_REPLIES = ["Thanks!", "On my way", "Got it", "Give me 5 minutes", "Let's meet", "Sounds good"];
const QUICK_EMOJIS = ["\u{1F44D}", "\u2764\uFE0F", "\u{1F602}", "\u{1F389}", "\u{1F44F}", "\u2615"];

let singleton = null;

export function init(ctx = {}) {
  if (singleton) return singleton;
  const S = ctx.S || null;
  const net = ctx.net || null;
  const disposers = [];
  const onDispose = (fn) => { if (typeof fn === "function") disposers.push(fn); };
  const safe = (fn) => { try { return fn(); } catch (_) { return undefined; } };
  const byId = (id) => safe(() => (typeof ctx.$ === "function" ? ctx.$(id) : document.getElementById(id))) || null;
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  const toast = (msg) => safe(() => { if (typeof ctx.toast === "function") ctx.toast(msg); });
  const myId = () => safe(() => ctx.me?.()?.id ?? S?.myId ?? null) ?? null;
  const myName = () => safe(() => ctx.me?.()?.name || S?.name || "") || "";
  const ctxOn = (ev, cb) => safe(() => { if (typeof ctx.on === "function") onDispose(ctx.on(ev, cb)); });

  // ----- DOM refs (filled by buildUi, retried until the chat exists) -----
  let panel = null, log = null, input = null, form = null;
  let typingRow = null, quickRow = null, pill = null, observer = null;

  const currentTab = () =>
    S?.chatTab || safe(() => document.querySelector(".chat-tab.active")?.dataset.tab) || "all";
  // A "view" is a tab, or one private conversation: all | near | dm:<id>
  const viewKey = () => (currentTab() === "dm" ? `dm:${S?.dmTarget ?? "none"}` : currentTab());
  const panelVisible = () => !!panel && panel.classList.contains("open");
  const isNearBottom = () =>
    !!log && log.scrollHeight - log.scrollTop - log.clientHeight < NEAR_BOTTOM_PX;

  function visibleEntries() {
    if (!Array.isArray(S?.chat)) return [];
    const tab = currentTab();
    return S.chat.filter((e) => {
      if (!e) return false;
      if (e.scope === "sys") return tab === "all";
      if (tab === "dm") return e.scope === "dm" && (e.from === S.dmTarget || e.to === S.dmTarget);
      return e.scope === tab || (tab === "all" && e.scope === "near");
    });
  }
  const entryKey = (e) =>
    e?.mid ? `mid:${e.mid}` : `${e?.scope || ""}|${e?.from ?? ""}|${e?.ts ?? ""}|${e?.text || ""}`;

  // ================= 11. Unread divider + jump-to-latest pill =================
  const unread = new Map(); // viewKey -> { fromKey, count }

  function markRead(view) {
    if (unread.delete(view) && view === viewKey()) {
      safe(() => log?.querySelector(":scope > .ux-chat-divider")?.remove());
      updatePill();
    }
  }
  function noteUnread(view, entry) {
    const cur = unread.get(view);
    if (cur) cur.count += 1;
    else unread.set(view, { fromKey: entryKey(entry), count: 1 });
  }
  function updatePill() {
    if (!pill) return;
    const u = unread.get(viewKey());
    const show = !!u && u.count > 0 && !isNearBottom();
    pill.hidden = !show;
    if (!show) return;
    pill.textContent = u.count === 1
      ? "\u2193 1 new message"
      : `\u2193 ${u.count} new messages`;
    // Sit just above the quick-reply row / form, whatever their heights are.
    safe(() => {
      const anchor = quickRow || form;
      if (anchor && panel) {
        pill.style.bottom = `${Math.max(8, panel.clientHeight - anchor.offsetTop + 8)}px`;
      }
    });
  }
  function jumpToLatest() {
    safe(() => log?.scrollTo({ top: log.scrollHeight, behavior: "smooth" }));
    // Mark read once the smooth scroll lands (scroll handler also covers it).
    setTimeout(() => { if (isNearBottom()) markRead(viewKey()); updatePill(); }, 450);
  }

  // Incoming chat: S.chat (already updated by app.js before the bus event)
  // is the source of truth for scope; the raw event has no scope for DMs.
  function onChatEvent(msg) {
    safe(() => {
      if (!Array.isArray(S?.chat) || !S.chat.length) return;
      let entry = null;
      for (let i = S.chat.length - 1; i >= 0 && i >= S.chat.length - 5; i--) {
        const e = S.chat[i];
        if (msg?.mid && e.mid === msg.mid) { entry = e; break; }
        if (!entry && msg?.text != null && e.text === msg.text &&
            String(e.from ?? "") === String(msg.from ?? "")) entry = e;
      }
      if (!entry) entry = S.chat[S.chat.length - 1];
      if (!entry || entry.scope === "sys") return;
      clearTyper(entry.from); // they sent it; they stopped typing
      if (entry.mine) { markRead(viewKey()); updatePill(); return; }
      const views = entry.scope === "dm" ? [`dm:${entry.from}`]
        : entry.scope === "near" ? ["near", "all"] : ["all"];
      for (const view of views) {
        if (view === viewKey() && panelVisible() && isNearBottom()) markRead(view);
        else noteUnread(view, entry);
      }
      updatePill();
      queueDecorate();
    });
  }

  // ================= 12. Typing indicator =================
  const syncOk = () => !!net && typeof net.sync === "function";
  const typers = new Map(); // id -> { name, scope, to, expires }
  let lastTypingSentAt = 0;
  let lastTypingKey = "";
  let typingActive = false;

  function sendTyping(on) {
    if (!syncOk()) return; // silently disabled without sync
    const tab = currentTab();
    const key = `${tab}|${tab === "dm" ? S?.dmTarget ?? "" : ""}|${on ? 1 : 0}`;
    const now = Date.now();
    if (on && key === lastTypingKey && now - lastTypingSentAt < TYPING_THROTTLE_MS) return;
    if (!on && !typingActive) return;
    lastTypingKey = key;
    lastTypingSentAt = now;
    typingActive = on;
    safe(() => net.sync("ux-typing", {
      v: 1, id: myId(), name: myName(), scope: tab,
      to: tab === "dm" ? (S?.dmTarget ?? null) : null,
      on: !!on, ts: now,
    }));
  }
  function clearTyper(id) {
    if (id != null && typers.delete(String(id))) renderTyping();
  }
  function onSyncEvent(msg) {
    safe(() => {
      if (!syncOk() || !msg || msg.channel !== "ux-typing" || msg.welcome) return;
      const d = msg.data;
      if (!d || typeof d !== "object" || d.id == null) return;
      if (String(d.id) === String(myId())) return;
      if (!d.on) { clearTyper(d.id); return; }
      typers.set(String(d.id), {
        name: String(d.name || "Someone").slice(0, 40),
        scope: d.scope === "near" || d.scope === "dm" ? d.scope : "all",
        to: d.to ?? null,
        expires: Date.now() + TYPING_TTL_MS, // receive time; clock-skew proof
      });
      renderTyping();
    });
  }
  function renderTyping() {
    if (!typingRow) return;
    const tab = currentTab();
    const names = [];
    for (const [id, t] of typers) {
      const inView = t.scope === "dm"
        ? tab === "dm" && String(S?.dmTarget ?? "") === id &&
          (t.to == null || String(t.to) === String(myId()))
        : t.scope === "near" ? (tab === "near" || tab === "all") : tab === "all";
      if (inView) names.push(t.name);
    }
    if (!names.length) { typingRow.hidden = true; typingRow.textContent = ""; return; }
    const label = names.length === 1 ? `${names[0]} is typing`
      : names.length === 2 ? `${names[0]} and ${names[1]} are typing`
      : `${names[0]}, ${names[1]} and ${names.length - 2} others are typing`;
    typingRow.replaceChildren(
      el("span", "ux-chat-typing-label", label),
      el("span", "ux-chat-typing-dots"),
    );
    typingRow.hidden = false;
  }

  // ================= 13. Draft autosave =================
  const draftId = (view) => `${S?.room || "main"}|${view}`;
  function loadDrafts() {
    try {
      const raw = JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}");
      return raw && typeof raw === "object" ? raw : {};
    } catch (_) { return {}; }
  }
  function saveDraft(view, text) {
    safe(() => {
      const drafts = loadDrafts();
      const id = draftId(view);
      const clean = String(text || "").slice(0, 500);
      if (clean) drafts[id] = { text: clean, at: Date.now() };
      else delete drafts[id];
      const ids = Object.keys(drafts);
      if (ids.length > DRAFT_MAX) {
        ids.sort((a, b) => (drafts[a]?.at || 0) - (drafts[b]?.at || 0))
          .slice(0, ids.length - DRAFT_MAX)
          .forEach((old) => delete drafts[old]);
      }
      localStorage.setItem(DRAFT_KEY, JSON.stringify(drafts));
    });
  }
  const draftFor = (view) => safe(() => loadDrafts()[draftId(view)]?.text || "") || "";
  let draftTimer = null;
  let activeView = null; // view the input currently belongs to
  function queueSaveDraft() {
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => { if (input && activeView) saveDraft(activeView, input.value); }, 250);
  }
  function restoreDraft(view) {
    if (!input) return;
    activeView = view;
    const text = draftFor(view);
    if (input.value !== text) { input.value = text; input.dispatchEvent(new Event("input", { bubbles: true })); }
  }
  // Tab/DM switches happen in app.js without clearing the input; detect the
  // view change and swap drafts. Input events keep the old view saved.
  function checkViewChange() {
    const view = viewKey();
    if (activeView === null) { restoreDraft(view); return; }
    if (view === activeView) return;
    sendTyping(false);
    restoreDraft(view);
    renderTyping();
    updatePill();
    queueDecorate();
  }

  // ================= 14. Quick-reply chips + emoji row =================
  function insertIntoInput(text) {
    if (!input) return;
    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    input.value = (input.value.slice(0, start) + text + input.value.slice(end)).slice(0, 500);
    const pos = Math.min(start + text.length, input.value.length);
    safe(() => { input.focus(); input.setSelectionRange(pos, pos); });
    queueSaveDraft();
    if (input.value.trim()) sendTyping(true);
  }
  function sendQuickReply(text) {
    safe(() => {
      // A chat-plus reply is in progress: fill the input instead of sending,
      // so the reply link is kept and the user confirms with Enter.
      const replyBar = panel?.querySelector(".cp-bar:not(.cp-rec)");
      if (replyBar && !replyBar.hidden) { insertIntoInput(text); return; }
      if (typeof ctx.sendChat !== "function") { insertIntoInput(text); return; }
      const ok = ctx.sendChat(text, currentTab());
      if (ok === false) return; // app.js already explained (e.g. no DM target)
      sendTyping(false);
      saveDraft(viewKey(), "");
      markRead(viewKey());
      setTimeout(() => { safe(() => { if (log) log.scrollTop = log.scrollHeight; }); updatePill(); }, 60);
    });
  }
  function buildQuickRow() {
    quickRow = el("div", "ux-chat-quick");
    quickRow.setAttribute("aria-label", "Quick replies");
    for (const text of QUICK_REPLIES) {
      const chip = el("button", "ux-chat-chip", text);
      chip.type = "button";
      chip.title = `Send "${text}"`;
      chip.addEventListener("click", () => sendQuickReply(text));
      quickRow.appendChild(chip);
    }
    quickRow.appendChild(el("span", "ux-chat-quick-sep"));
    for (const emoji of QUICK_EMOJIS) {
      const chip = el("button", "ux-chat-chip ux-chat-emoji", emoji);
      chip.type = "button";
      chip.title = "Add to your message";
      chip.setAttribute("aria-label", `Add ${emoji} to your message`);
      chip.addEventListener("click", () => insertIntoInput(emoji));
      quickRow.appendChild(chip);
    }
    return quickRow;
  }

  // ================= 15. Grouped messages, timestamps, copy =================
  const fmtTime = (ts) => safe(() =>
    new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })) || "";
  const fmtFull = (ts) => safe(() =>
    new Date(ts).toLocaleString("en-GB", {
      day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
    })) || "";

  async function copyText(text, btn) {
    let ok = false;
    try {
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); ok = true; }
    } catch (_) { /* fall through to the legacy path */ }
    if (!ok) {
      ok = !!safe(() => {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.cssText = "position:fixed;opacity:0";
        document.body.appendChild(ta);
        ta.select();
        const done = document.execCommand("copy");
        ta.remove();
        return done;
      });
    }
    if (btn) {
      const prev = btn.textContent;
      btn.textContent = ok ? "Copied" : "Copy failed";
      btn.classList.add("ux-chat-copied");
      setTimeout(() => { btn.textContent = prev; btn.classList.remove("ux-chat-copied"); }, 1400);
    }
    toast(ok ? "Message copied" : "Could not copy the message");
  }

  const INITIAL_COLORS = ["#ef6461", "#2a9d8f", "#4361ee", "#8338ec", "#ff5d8f", "#e07a2f", "#43aa8b", "#3d5a80"];
  function decorateNode(node, entry, grouped) {
    if (grouped) node.classList.add("ux-chat-grouped");
    // wave100 E8: colored sender-initial disc in the name line.
    safe(() => {
      const who = node.querySelector(":scope > .msg-who");
      if (who && !who.querySelector(".ux-chat-initial")) {
        const name = String(entry?.name || who.textContent || "?").trim();
        const disc = el("span", "ux-chat-initial", (name[0] || "?").toUpperCase());
        disc.setAttribute("aria-hidden", "true");
        let h = 0;
        for (const ch of name) h = ((h * 31) + ch.charCodeAt(0)) >>> 0;
        disc.style.background = INITIAL_COLORS[h % INITIAL_COLORS.length];
        who.prepend(disc);
      }
    });
    if (node.querySelector(":scope > .ux-chat-meta")) return;
    const meta = el("div", "ux-chat-meta");
    if (entry?.ts) {
      const time = el("time", "ux-chat-time", fmtTime(entry.ts));
      time.dateTime = safe(() => new Date(entry.ts).toISOString()) || "";
      time.title = fmtFull(entry.ts);
      meta.appendChild(time);
    }
    const copyBtn = el("button", "ux-chat-copy", "Copy");
    copyBtn.type = "button";
    copyBtn.title = "Copy message";
    copyBtn.setAttribute("aria-label", "Copy message");
    copyBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const text = entry?.text ?? node.querySelector(".msg-body")?.textContent ?? "";
      if (text) copyText(String(text), copyBtn);
    });
    meta.appendChild(copyBtn);
    node.appendChild(meta);

    // Long-press to copy (touch only; mouse keeps text selection + button).
    let pressTimer = null, pressX = 0, pressY = 0, justCopied = false;
    const cancelPress = () => { clearTimeout(pressTimer); pressTimer = null; };
    node.addEventListener("pointerdown", (e) => {
      if (e.pointerType !== "touch" || e.target.closest("button,a,audio")) return;
      pressX = e.clientX; pressY = e.clientY;
      cancelPress();
      pressTimer = setTimeout(() => {
        const text = entry?.text ?? node.querySelector(".msg-body")?.textContent ?? "";
        if (text) { justCopied = true; copyText(String(text), copyBtn); }
      }, 550);
    });
    node.addEventListener("pointermove", (e) => {
      if (pressTimer && Math.hypot(e.clientX - pressX, e.clientY - pressY) > 12) cancelPress();
    });
    node.addEventListener("pointerup", cancelPress);
    node.addEventListener("pointercancel", cancelPress);
    node.addEventListener("contextmenu", (e) => {
      if (justCopied) { e.preventDefault(); justCopied = false; }
    });
  }

  let decorateQueued = false;
  function queueDecorate() {
    if (decorateQueued || !log) return;
    decorateQueued = true;
    requestAnimationFrame(() => { decorateQueued = false; safe(decorate); });
  }
  function decorate() {
    if (!log) return;
    const nodes = [...log.querySelectorAll(":scope > .msg")];
    const entries = visibleEntries();
    // Pair nodes with entries: exact when counts match (normal render),
    // otherwise sequential text match (chat-plus local nodes, voice, ...).
    const used = new Set();
    const pairs = nodes.map((node, i) => {
      let entry = entries.length === nodes.length ? entries[i] : null;
      if (!entry || used.has(entry)) {
        const bodyText = node.querySelector(".msg-body")?.textContent ?? node.textContent;
        entry = entries.find((e) => !used.has(e) && e.text === bodyText) || null;
      }
      if (entry) used.add(entry);
      return { node, entry };
    });

    let prev = null;
    for (const { node, entry } of pairs) {
      if (!entry || entry.scope === "sys" || node.classList.contains("sys")) { prev = null; continue; }
      const sameSender = prev && prev.scope !== "sys" &&
        ((prev.from != null && entry.from != null && String(prev.from) === String(entry.from)) ||
          (prev.mine && entry.mine)) &&
        prev.scope === entry.scope;
      const grouped = !!sameSender &&
        Math.abs((entry.ts || 0) - (prev.ts || 0)) <= GROUP_GAP_MS;
      decorateNode(node, entry, grouped);
      prev = entry;
    }

    // Unread divider before the first unread message of this view.
    const u = unread.get(viewKey());
    const existing = log.querySelector(":scope > .ux-chat-divider");
    if (u && u.count > 0) {
      const target = pairs.find(({ entry }) => entry && entryKey(entry) === u.fromKey);
      if (target && existing?.nextElementSibling !== target.node) {
        existing?.remove();
        const divider = el("div", "ux-chat-divider");
        divider.setAttribute("role", "separator");
        divider.setAttribute("aria-label", "New messages below");
        divider.appendChild(el("span", "ux-chat-divider-label", "New messages"));
        // Our own insertion must not retrigger the observer loop.
        observer?.disconnect();
        target.node.before(divider);
        if (log) observer?.observe(log, { childList: true });
      }
    } else if (existing) {
      existing.remove();
    }
    updatePill();
  }

  // ================= styles =================
  function injectStyle() {
    if (byId("ux-chat-style")) return;
    const st = el("style");
    st.id = "ux-chat-style";
    st.textContent = `
.ux-chat-divider{display:flex;align-items:center;gap:10px;margin:2px 0;align-self:stretch}
.ux-chat-divider::before,.ux-chat-divider::after{content:"";flex:1;height:1.5px;border-radius:2px;
  background:var(--coral,#ef6461);opacity:.65}
.ux-chat-divider-label{font-size:11px;font-weight:900;letter-spacing:.04em;text-transform:uppercase;
  color:var(--coral,#ef6461);white-space:nowrap}
.ux-chat-pill{position:absolute;right:14px;bottom:120px;z-index:6;padding:7px 14px;border-radius:999px;
  background:var(--teal,#173f35);color:#fff7ea;font-size:12.5px;font-weight:900;cursor:pointer;
  box-shadow:0 6px 18px rgba(20,40,32,.35);border:none;font-family:inherit}
.ux-chat-pill:hover{background:var(--teal-2,#1f5c4d)}
.ux-chat-pill[hidden]{display:none}
.ux-chat-typing{display:flex;align-items:center;gap:6px;padding:2px 16px 4px;min-height:20px;
  font-size:12px;font-weight:700;color:var(--ink-soft,#5a6b63)}
.ux-chat-typing[hidden]{display:none}
.ux-chat-typing-label{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ux-chat-typing-dots{display:inline-flex;gap:3px;flex:none}
.ux-chat-typing-dots::before,.ux-chat-typing-dots::after{content:"";width:5px;height:5px;border-radius:50%;
  background:var(--mint,#2a9d8f);animation:ux-chat-blink 1.1s infinite}
.ux-chat-typing-dots::after{animation-delay:.35s;box-shadow:8px 0 0 var(--mint,#2a9d8f)}
@keyframes ux-chat-blink{0%,100%{opacity:.25}50%{opacity:1}}
.ux-chat-quick{display:flex;flex-wrap:wrap;gap:6px;padding:6px 12px 2px;flex:0 1 auto;min-height:0;overflow-y:auto}
.ux-chat-chip{flex:none;padding:5px 12px;border-radius:999px;font-size:12.5px;font-weight:800;cursor:pointer;
  background:rgba(23,63,53,.08);color:var(--teal,#173f35);border:1px solid rgba(23,63,53,.14);
  font-family:inherit;transition:background .13s}
.ux-chat-chip:hover{background:rgba(42,157,143,.22)}
.ux-chat-emoji{padding:4px 9px;font-size:15px;line-height:1.3}
.ux-chat-quick-sep{flex:none;width:1px;background:rgba(23,63,53,.18);margin:3px 2px}
html[data-theme="dark"] .ux-chat-chip{background:rgba(255,255,255,.08);color:#f2ead8;border-color:rgba(255,255,255,.16)}
.msg.ux-chat-grouped{margin-top:-5px}
.msg.ux-chat-grouped .msg-who{display:none}
.ux-chat-meta{display:flex;align-items:center;gap:8px;margin-top:2px;min-height:15px}
.msg.mine .ux-chat-meta{justify-content:flex-end}
.ux-chat-time{font-size:10.5px;font-weight:700;color:var(--ink-soft,#5a6b63);opacity:.85}
.ux-chat-copy{padding:1px 8px;border-radius:999px;font-size:10.5px;font-weight:900;cursor:pointer;
  background:rgba(23,63,53,.1);color:var(--teal,#173f35);border:none;font-family:inherit;
  opacity:0;transition:opacity .13s}
.msg:hover .ux-chat-copy,.msg:focus-within .ux-chat-copy,.ux-chat-copy:focus-visible,
.ux-chat-copy.ux-chat-copied{opacity:1}
@media(hover:none){.ux-chat-copy{opacity:.45}}
html[data-theme="dark"] .ux-chat-copy{background:rgba(255,255,255,.12);color:#f2ead8}
/* Mobile: chat is a bottom sheet that slides up ABOVE the bottom
   navigation bar, never under it. #controls (ux-av.js) is fixed at
   bottom: var(--ux-av-vv-gap) + safe-area + 10px and is ~62px tall, so
   the sheet's bottom edge sits at gap + safe-area + 84px; when the
   on-screen keyboard opens, --ux-av-vv-gap grows and sheet + nav rise
   together, keeping the typing input fully visible above both.
   Closed it sits fully below the viewport (0% coverage, no pointer
   events). #office in the selector outranks style.css and later sheets. */
@media (max-width:760px){
  #office #chat-panel{
    left:calc(8px + env(safe-area-inset-left));
    right:calc(8px + env(safe-area-inset-right));
    width:auto;top:auto;z-index:48;
    bottom:calc(var(--ux-av-vv-gap,0px) + env(safe-area-inset-bottom,0px) + 84px);
    height:min(54vh,520px);height:min(54dvh,520px);
    max-height:calc(100dvh - var(--ux-av-vv-gap,0px) - 168px);
    border-radius:22px;
    box-shadow:0 -12px 40px rgba(20,40,32,.35);
    transform:translateY(calc(100% + 120px));opacity:0;visibility:hidden;pointer-events:none;
    transition:transform .24s ease,opacity .18s ease,visibility 0s linear .24s;
  }
  #office #chat-panel.open{
    transform:none;opacity:1;visibility:visible;pointer-events:auto;
    transition:transform .24s ease,opacity .18s ease,visibility 0s;
  }
  #office #chat-panel .panel-head{padding:10px 10px 4px 12px;gap:6px}
  #office #chat-tabs{flex:1;min-width:0;overflow-x:auto;scrollbar-width:none}
  #office #chat-tabs::-webkit-scrollbar{display:none}
  #office .chat-tab{min-height:44px;padding:8px 14px;flex:none}
  #office #chat-panel .panel-close{
    display:grid;place-items:center;width:44px;height:44px;min-width:44px;
    font-size:17px;background:rgba(23,63,53,.16);color:var(--teal,#173f35);
  }
  /* chat-plus toolbar: compact wrapped rows, every button fully visible
     on a 360px screen (no sideways clipping) */
  #office #chat-panel .cp-toolbar{flex-wrap:wrap;overflow:visible;padding:2px 10px 4px;gap:5px}
  #office #chat-panel .cp-tbtn{min-height:36px;flex:none;padding:6px 10px;font-size:12px}
  #office #chat-log{padding:4px 12px;gap:7px;overscroll-behavior:contain}
  #office #chat-panel .msg{max-width:92%}
  .ux-chat-quick{padding:5px 10px 2px}
  .ux-chat-chip{min-height:36px;padding:7px 12px}
  .ux-chat-emoji{min-width:44px;padding:7px 9px}
  .ux-chat-typing{padding:1px 14px 3px;min-height:18px}
  .ux-chat-pill{min-height:44px;padding:10px 16px;right:12px}
  #office #chat-form{padding:7px 10px 10px;gap:8px}
  /* 16px stops iOS Safari zooming the whole office when the input focuses */
  #office #chat-input{min-height:48px;font-size:16px;padding:11px 15px}
  #office #chat-send{width:48px;height:48px}
}
/* Short landscape phones: same above-nav bottom sheet, narrower */
@media (max-height:500px) and (pointer:coarse){
  #office #chat-panel{
    left:calc(8px + env(safe-area-inset-left));right:auto;
    width:min(430px,calc(100vw - 16px));top:auto;z-index:48;
    bottom:calc(var(--ux-av-vv-gap,0px) + env(safe-area-inset-bottom,0px) + 84px);
    height:min(72dvh,430px);
    max-height:calc(100dvh - var(--ux-av-vv-gap,0px) - 120px);
    border-radius:22px;
    transform:translateY(calc(100% + 120px));opacity:0;visibility:hidden;pointer-events:none;
    transition:transform .24s ease,opacity .18s ease,visibility 0s linear .24s;
  }
  #office #chat-panel.open{
    transform:none;opacity:1;visibility:visible;pointer-events:auto;
    transition:transform .24s ease,opacity .18s ease,visibility 0s;
  }
}
@media (max-height:500px) and (pointer:coarse){
  #office #chat-panel .panel-close{width:44px;height:44px;min-width:44px}
  #office #chat-input{font-size:16px}
}
/* ---- wave100 E5-E8 ---- */
.msg .msg-who{display:flex;align-items:center;gap:6px}
.msg.mine .msg-who{flex-direction:row-reverse}
.ux-chat-initial{flex:none;width:22px;height:22px;border-radius:50%;display:inline-grid;place-items:center;
  color:#fff;font-size:11.5px;font-weight:900;box-shadow:0 2px 6px rgba(20,40,32,.3)}
.ux-chat-scope{display:flex;align-items:center;gap:8px;margin:0 12px 6px;padding:8px 12px;border-radius:13px;
  font-size:12.5px;font-weight:800;line-height:1.35;background:#dff2e9;color:#14634a;flex:none}
.ux-chat-scope i{flex:none;width:10px;height:10px;border-radius:50%;background:#2a9d8f;
  box-shadow:0 0 0 3px rgba(42,157,143,.28)}
.ux-chat-scope[data-scope="near"]{background:#fdf0d5;color:#8a5a08}
.ux-chat-scope[data-scope="near"] i{background:#e9a13b;box-shadow:0 0 0 3px rgba(233,161,59,.3)}
.ux-chat-scope[data-scope="dm"]{background:#e7e2fb;color:#4b348f}
.ux-chat-scope[data-scope="dm"] i{background:#8338ec;box-shadow:0 0 0 3px rgba(131,56,236,.25)}
.ux-chat-expand{display:grid;place-items:center;width:40px;height:40px;min-width:40px;border-radius:50%;
  background:rgba(23,63,53,.12);color:var(--teal,#173f35);font-size:17px;font-weight:900;cursor:pointer;
  border:none;font-family:inherit}
.ux-chat-expand:hover{background:rgba(42,157,143,.3)}
#office #chat-panel{transition:transform .26s ease,opacity .18s ease,height .25s ease,visibility 0s}
#office #chat-panel.ux-chat-tall{height:min(86dvh,780px);max-height:calc(100dvh - 76px)}
.ux-chat-count{flex:none;align-self:center;min-width:52px;text-align:center;padding:5px 7px;border-radius:999px;
  background:rgba(23,63,53,.09);color:var(--ink-soft,#5a6b63);font-size:11px;font-weight:900;
  font-variant-numeric:tabular-nums}
.ux-chat-count[data-warn="1"]{background:#fde8e7;color:#a52a26}
#chat-send{opacity:.45;filter:grayscale(.6)}
#chat-send.ux-chat-send-ready{opacity:1;filter:none;transform:scale(1.08);
  box-shadow:0 8px 20px rgba(42,157,143,.6)}
@media (max-width:760px){
  #office #chat-panel.ux-chat-tall{height:min(76dvh,720px);
    max-height:calc(100dvh - var(--ux-av-vv-gap,0px) - 120px)}
  .ux-chat-expand{width:44px;height:44px;min-width:44px}
  .ux-chat-scope{margin:0 10px 5px;padding:7px 11px}
  .ux-chat-count{min-width:46px}
}
@media (prefers-reduced-motion:reduce){#office #chat-panel{transition:none}}
`;
    document.head.appendChild(st);
  }

  // ================= wave100 E5-E7 helpers =================
  let scopeBar = null, countEl = null, expandBtn = null;
  function updateScope() {
    safe(() => {
      if (!scopeBar) return;
      const tab = currentTab();
      let text;
      if (tab === "near") text = "Nearby only — just teammates standing close to you see this.";
      else if (tab === "dm") {
        const peer = safe(() => ctx.peers?.().find((p) => String(p.id) === String(S?.dmTarget)));
        text = peer ? `Private — only you and ${peer.name} see this.` : "Private — pick someone from People to message them.";
      } else text = "Everyone in the office sees this message.";
      if (scopeBar.dataset.scope !== tab || scopeBar.lastChild?.textContent !== text) {
        scopeBar.dataset.scope = tab;
        scopeBar.replaceChildren(el("i"), el("span", null, text));
      }
      if (input) input.placeholder = tab === "near" ? "Message people near you…"
        : tab === "dm" ? "Write a private message…" : "Message everyone…";
    });
  }
  function updateCount() {
    safe(() => {
      if (!countEl || !input) return;
      const n = input.value.length;
      countEl.textContent = `${n}/500`;
      countEl.dataset.warn = n >= 450 ? "1" : "0";
      byId("chat-send")?.classList.toggle("ux-chat-send-ready", input.value.trim().length > 0);
    });
  }
  function setTall(on) {
    safe(() => {
      panel?.classList.toggle("ux-chat-tall", !!on);
      if (expandBtn) {
        expandBtn.textContent = on ? "⤡" : "⤢";
        expandBtn.title = on ? "Compact chat" : "Expand chat";
        expandBtn.setAttribute("aria-label", on ? "Make chat compact" : "Expand chat");
        expandBtn.setAttribute("aria-expanded", String(!!on));
      }
      try { localStorage.setItem("nestwork-ux-chat-tall", on ? "1" : "0"); } catch (_) {}
      setTimeout(() => safe(() => { if (log) log.scrollTop = log.scrollHeight; }), 280);
    });
  }

  // ================= wiring =================
  function buildUi() {
    panel = byId("chat-panel");
    log = byId("chat-log");
    input = byId("chat-input");
    if (!panel || !log || !input) return false;
    form = byId("chat-form") || safe(() => input.closest("form"));
    if (panel.querySelector(".ux-chat-quick")) return true; // already built

    typingRow = el("div", "ux-chat-typing");
    typingRow.hidden = true;
    typingRow.setAttribute("aria-live", "polite");
    quickRow = buildQuickRow();
    if (form) { form.before(typingRow); form.before(quickRow); }
    else { log.after(quickRow); log.after(typingRow); }

    pill = el("button", "ux-chat-pill", "\u2193 New messages");
    pill.type = "button";
    pill.hidden = true;
    pill.setAttribute("aria-label", "Jump to latest messages");
    pill.addEventListener("click", jumpToLatest);
    panel.appendChild(pill);

    // wave100 E6: audience scope banner under the tabs.
    scopeBar = el("div", "ux-chat-scope");
    scopeBar.setAttribute("role", "status");
    const head = panel.querySelector(".panel-head");
    if (head) head.after(scopeBar); else panel.prepend(scopeBar);
    // wave100 E5: expand / compact sheet toggle in the header.
    expandBtn = el("button", "ux-chat-expand", "⤢");
    expandBtn.type = "button";
    expandBtn.addEventListener("click", () => setTall(!panel.classList.contains("ux-chat-tall")));
    const closeBtn = panel.querySelector(".panel-close");
    if (closeBtn) closeBtn.before(expandBtn); else head?.appendChild(expandBtn);
    let tall = false;
    try { tall = localStorage.getItem("nestwork-ux-chat-tall") === "1"; } catch (_) {}
    setTall(tall);
    // wave100 E7: character counter beside Send.
    countEl = el("span", "ux-chat-count", "0/500");
    countEl.setAttribute("aria-label", "Characters used");
    const sendBtn = byId("chat-send");
    if (form && sendBtn) form.insertBefore(countEl, sendBtn);
    updateScope();
    updateCount();

    // Scrolling to the bottom reads everything in this view.
    let scrollQueued = false;
    log.addEventListener("scroll", () => {
      if (scrollQueued) return;
      scrollQueued = true;
      requestAnimationFrame(() => {
        scrollQueued = false;
        safe(() => {
          if (isNearBottom() && panelVisible()) markRead(viewKey());
          updatePill();
        });
      });
    }, { passive: true });

    input.addEventListener("input", () => {
      queueSaveDraft();
      updateCount();
      if (input.value.trim()) sendTyping(true);
      else sendTyping(false);
    });
    input.addEventListener("blur", () => {
      if (activeView) saveDraft(activeView, input.value);
      setTimeout(() => { if (document.activeElement !== input) sendTyping(false); }, 600);
    });

    // Capture on the panel: runs before app.js / chat-plus submit handling,
    // so we can tell afterwards whether the message actually went out.
    panel.addEventListener("submit", () => {
      const view = viewKey();
      sendTyping(false);
      setTimeout(() => safe(() => {
        if (input && input.value === "") { saveDraft(view, ""); markRead(view); }
        updatePill();
      }), 0);
    }, true);

    // Save the outgoing view's draft before app.js switches tabs (capture),
    // then swap in the incoming view's draft once the switch has happened.
    panel.addEventListener("click", (e) => {
      const tabBtn = e.target.closest?.(".chat-tab");
      if (!tabBtn) return;
      if (activeView && input) saveDraft(activeView, input.value);
      sendTyping(false);
      setTimeout(checkViewChange, 0);
    }, true);

    observer = new MutationObserver(queueDecorate);
    observer.observe(log, { childList: true }); // direct children; our meta lives inside .msg
    // Never wipe text typed before this module loaded; adopt it as the draft.
    if (input.value.trim() && !draftFor(viewKey())) saveDraft(viewKey(), input.value);
    restoreDraft(viewKey());
    queueDecorate();
    return true;
  }

  safe(injectStyle);
  ctxOn("chat", onChatEvent);
  ctxOn("sync", onSyncEvent);
  ctxOn("join", () => { checkViewChange(); queueDecorate(); });
  ctxOn("peer-leave", (msg) => clearTyper(msg?.id ?? msg?.from));

  // Housekeeping: expire typers, notice DM/view switches made outside the
  // tab bar (people list), and read-on-open for the mobile chat panel.
  const tick = setInterval(() => safe(() => {
    const now = Date.now();
    let changed = false;
    for (const [id, t] of typers) if (t.expires <= now) { typers.delete(id); changed = true; }
    if (changed) renderTyping();
    if (panel && log) {
      checkViewChange();
      updateScope();
      updateCount();
      if (panelVisible() && isNearBottom() && unread.has(viewKey())) markRead(viewKey());
    }
  }), 600);
  onDispose(() => clearInterval(tick));

  const onUnload = () => safe(() => {
    if (activeView && input) saveDraft(activeView, input.value);
    sendTyping(false);
  });
  safe(() => {
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("visibilitychange", () => { if (document.hidden) onUnload(); });
    onDispose(() => window.removeEventListener("beforeunload", onUnload));
  });

  if (!safe(buildUi)) {
    let tries = 0;
    const iv = setInterval(() => {
      if (safe(buildUi) || ++tries >= 20) clearInterval(iv);
    }, 250);
    onDispose(() => clearInterval(iv));
  }

  const api = {
    unreadCount: (view) => unread.get(view || viewKey())?.count || 0,
    jumpToLatest,
    typers: () => [...typers.values()].map((t) => t.name),
    draft: (view) => draftFor(view || viewKey()),
    destroy() {
      safe(() => observer?.disconnect());
      disposers.forEach((fn) => safe(fn));
      [typingRow, quickRow, pill].forEach((n) => safe(() => n?.remove()));
      safe(() => byId("ux-chat-style")?.remove());
      singleton = null;
    },
  };
  singleton = api;
  return api;
}

export default init;
