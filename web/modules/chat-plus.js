// Nestwork — Chat Plus (agent 8): message/people search, message replies and
// reactions, @name mentions, short voice messages (max 15s), custom status and
// Do Not Disturb, and session history export.
// Contract: export function init(ctx) — works on the existing chat DOM
// (#chat-log / #chat-input) and injects its own styles. If net lacks the new
// methods (voice/chatReact/send), it falls back to raw {t:...} sends + net.on
// and never crashes. UI is English-only, LTR; user-typed chat stays free-form.
//
// Architecture note: app.js re-renders #chat-log from scratch on every message,
// so this module keeps its own history and re-decorates the .msg nodes after
// each render (MutationObserver): reply/react buttons, reply quote, reaction
// chips, mention highlight, and voice playback.

const MAX_VOICE_MS = 15000;
const MAX_VOICE_B64 = 290000; // server cap is 300KB; stay a little below it
const HISTORY_MAX = 1000;
const VOICE_KEEP = 24; // max voice messages kept with audio data in memory
const REACT_EMOJIS = ["❤️", "👍", "😂", "🎉", "👏", "🤔"];
const STATUS_PRESETS = ["🎯 Focusing", "☕ On a break", "📞 In a meeting", "🚶 Away", "🍽️ Lunch"];
const LS_KEY = "hamneshin-chatplus";

const STR = {
  search: "Search", voice: "Voice message", status: "Status", export: "Export history",
  searchPh: "Search messages or people…", people: "People", messages: "Messages",
  noResult: "Nothing found.", reply: "Reply", react: "React",
  replyingTo: "Replying to", cancel: "Cancel", recording: "Recording…", send: "Send",
  voiceMsg: "Voice message", voiceFrom: "Voice message from", mentioned: "mentioned you",
  replied: "replied to your message", dnd: "Do not disturb",
  dndOn: "🌙 Do not disturb on; alerts and bubbles are suppressed.",
  dndOff: "Do not disturb off.", customStatus: "Custom status…", save: "Save", clear: "Clear",
  bell: "Browser notifications", bellOn: "Browser notifications enabled 🔔", bellOff: "Notifications not enabled.",
  micDenied: "🎙️ Microphone permission denied.", noRecorder: "Your browser cannot record audio.",
  voiceTooBig: "Voice message too large; record a shorter one.", voiceWait: "Wait a moment before recording again.",
  voiceSent: "🎙️ Voice message sent.", exported: "Session history downloaded ⬇",
  emptyHistory: "No messages yet in this session.", notInView: "This message is not in the current tab.",
  dmHint: "Open that person's DM to see it.", all: "All", near: "Nearby", dm: "DM", sys: "System",
  statusSaved: "Status saved.", historyTitle: "Nestwork chat history", me: "Me",
};

// ───── helpers ─────
const byId = (id) => document.getElementById(id);
function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
function hashStr(s) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
// Deterministic id for messages the server gave no mid; identical on every
// client (from+ts+text come from the server) so reactions to them still match.
function synthMid(e) {
  return "h" + hashStr([e.scope || "all", e.from ?? "", e.ts ?? "", e.text || ""].join("|"));
}
let midCounter = 0;
function newMid() {
  return "m" + Date.now().toString(36) + (midCounter++).toString(36) + Math.random().toString(36).slice(2, 6);
}
function sniffMime(b64) {
  if (!b64) return "audio/webm";
  if (b64.startsWith("GkXf")) return "audio/webm"; // EBML
  if (b64.startsWith("T2dnUw")) return "audio/ogg"; // OggS
  if (b64.startsWith("UklGR")) return "audio/wav"; // RIFF
  if (b64.slice(8, 16).includes("ZnR5c")) return "audio/mp4"; // ....ftyp
  return "audio/webm";
}
async function blobToB64(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  let bin = "";
  const CH = 0x8000;
  for (let i = 0; i < buf.length; i += CH) bin += String.fromCharCode.apply(null, buf.subarray(i, i + CH));
  return btoa(bin);
}
const snippet = (s, n = 90) => {
  s = String(s || "").replace(/\s+/g, " ").trim();
  return s.length > n ? s.slice(0, n) + "…" : s;
};

let singleton = null;

export function init(ctx = {}) {
  if (singleton) return singleton;
  const net = ctx.net || null;
  const S = ctx.S || null;
  const disposers = [];
  const onDispose = (fn) => { if (typeof fn === "function") disposers.push(fn); };

  const tr = (k) => STR[k] || k;
  const fmtTime = (ts) => {
    try { return new Date(ts).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); }
    catch (_) { return ""; }
  };

  // ───── module state ─────
  const history = new Map(); // mid -> entry
  const order = []; // mids in arrival order
  const aliases = new Map(); // synthMid -> real mid
  const pendingReactions = new Map(); // mid -> [{emoji, from}]
  let replyTarget = null; // {mid, name, text}
  let dnd = false;
  let statusText = "";
  let prevNumericStatus = 0;
  let lastVoiceAt = 0;
  let lastOwnReact = { mid: null, emoji: null, at: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(LS_KEY) || "{}");
    dnd = !!saved.dnd;
    statusText = String(saved.statusText || "").slice(0, 40);
  } catch (_) { /* local storage unavailable */ }
  const persist = () => {
    try { localStorage.setItem(LS_KEY, JSON.stringify({ dnd, statusText })); } catch (_) {}
  };

  // ───── defensive ctx access ─────
  const myId = () => { try { return ctx.me?.()?.id ?? S?.myId ?? net?.myId ?? null; } catch (_) { return S?.myId ?? null; } };
  const myName = () => {
    try { return ctx.me?.()?.name || S?.name || localStorage.getItem("hamneshin-name") || ""; }
    catch (_) { return S?.name || ""; }
  };
  function peersList() {
    let raw = null;
    try { raw = typeof ctx.peers === "function" ? ctx.peers() : null; } catch (_) {}
    if (!raw) raw = S?.peers || null;
    if (!raw) return [];
    const arr = raw instanceof Map ? [...raw.values()] : Array.isArray(raw) ? raw : Object.values(raw);
    return arr.filter((p) => p && (p.name || p.id != null));
  }
  const peerName = (id) => peersList().find((p) => String(p.id) === String(id))?.name || "";
  function nearIds() {
    try { const ids = ctx.nearIds?.(); if (Array.isArray(ids)) return ids; } catch (_) {}
    return peersList().filter((p) => p.near).map((p) => p.id);
  }
  const currentScope = () => S?.chatTab || document.querySelector(".chat-tab.active")?.dataset.tab || "all";
  const notificationsAllowed = () => ctx.settings?.notifications !== false;

  // Raw protocol send; preference order: net.send (raw) -> rawSend -> sendQueued
  function rawSend(obj) {
    if (!net) return false;
    try {
      if (typeof net.send === "function") return net.send(obj) !== false;
      if (typeof net.rawSend === "function") return net.rawSend(obj) !== false;
      if (typeof net.sendQueued === "function") { net.sendQueued(obj); return true; }
    } catch (_) { return false; }
    return false;
  }
  function netOn(ev, cb) {
    try { if (net && typeof net.on === "function") onDispose(net.on(ev, cb)); } catch (_) {}
  }
  function ctxOn(ev, cb) {
    try { if (typeof ctx.on === "function") onDispose(ctx.on(ev, cb)); } catch (_) {}
  }
  const emit = (ev, data) => { try { ctx.emit?.(ev, data); } catch (_) {} };

  // ───── history ─────
  function upsertHistory(part) {
    if (!part || (part.text == null && !part.voice)) return null;
    const synth = synthMid(part);
    let mid = part.mid || aliases.get(synth) || synth;
    let entry = history.get(mid);
    if (!entry && part.mid && history.has(synth)) {
      // previously stored under the synthetic id; move it to the real mid
      entry = history.get(synth);
      history.delete(synth);
      entry.mid = part.mid;
      history.set(part.mid, entry);
      const i = order.indexOf(synth);
      if (i >= 0) order[i] = part.mid;
      mid = part.mid;
    }
    if (!entry) {
      entry = {
        mid, scope: part.scope || "all", from: part.from ?? null, to: part.to ?? null,
        name: part.name || "", text: part.text || "", ts: part.ts || Date.now(),
        mine: !!part.mine, replyTo: part.replyTo || null, voice: part.voice || null,
        reactions: new Map(), // emoji -> Set(fromId)
      };
      history.set(mid, entry);
      order.push(mid);
      const pend = pendingReactions.get(mid);
      if (pend) { pend.forEach((r) => toggleReaction(entry, r.emoji, r.from)); pendingReactions.delete(mid); }
      while (order.length > HISTORY_MAX) {
        const old = order.shift();
        history.delete(old);
      }
      evictVoiceData();
    } else {
      // merge: fill empty fields (e.g. server echo after optimistic insert)
      if (!entry.name && part.name) entry.name = part.name;
      if (!entry.replyTo && part.replyTo) entry.replyTo = part.replyTo;
      if (!entry.voice && part.voice) entry.voice = part.voice;
      if (part.from != null && entry.from == null) entry.from = part.from;
      if (part.mine) entry.mine = true;
    }
    aliases.set(synth, mid);
    return entry;
  }
  function evictVoiceData() {
    const withData = order.map((m) => history.get(m)).filter((e) => e?.voice?.data);
    for (let i = 0; i < withData.length - VOICE_KEEP; i++) withData[i].voice = { ...withData[i].voice, data: null };
  }
  function toggleReaction(entry, emoji, from) {
    if (!entry || !emoji) return;
    const key = String(from ?? "?");
    let set = entry.reactions.get(emoji);
    if (!set) { set = new Set(); entry.reactions.set(emoji, set); }
    if (set.has(key)) set.delete(key); else set.add(key);
    if (!set.size) entry.reactions.delete(emoji);
  }

  // ───── notifications ─────
  let toastEl = null, toastTimer = null;
  function ownToast(_msg) {
    // Toast notifications were removed at the owner's request (spam).
    // Mentions/replies still badge the chat; nothing pops up.
  }
  // Alerts about other people (mention/reply/voice): fully suppressed in DND
  function alertUser(msg) {
    if (dnd || !notificationsAllowed()) return;
    try { if (typeof ctx.toast === "function") ctx.toast(msg); else ownToast(msg); } catch (_) { ownToast(msg); }
    try {
      if (document.hidden && "Notification" in window && Notification.permission === "granted") {
        new Notification("Nestwork", { body: msg, tag: "nestwork-chatplus" });
      }
    } catch (_) {}
  }

  // ───── styles ─────
  function injectStyle() {
    if (byId("cp-style")) return;
    const st = el("style");
    st.id = "cp-style";
    st.textContent = `
.cp-toolbar{display:flex;gap:5px;padding:2px 12px 4px;flex-wrap:wrap;direction:ltr;flex:0 1 auto;min-height:0;overflow-y:auto}
.cp-tbtn{display:inline-flex;align-items:center;gap:5px;padding:5px 11px;border-radius:999px;font-size:12.5px;font-weight:800;
  background:rgba(23,63,53,.09);color:var(--teal,#173f35);border:1px solid transparent;transition:all .13s;max-width:100%}
.cp-tbtn:hover{background:rgba(42,157,143,.2)}
.cp-tbtn.on{background:var(--teal,#173f35);color:#fff7ea}
.cp-tbtn .cp-tlabel{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:130px}
.cp-search{margin:0 12px 8px;padding:10px;border-radius:14px;background:rgba(255,255,255,.65);direction:ltr;
  border:1.5px solid rgba(23,63,53,.14);max-height:46%;display:flex;flex-direction:column;gap:8px}
.cp-search input{width:100%;padding:9px 12px;border-radius:999px;border:2px solid #e3d5ba;background:#fffdf7;
  font-size:14px;outline:none;font-family:inherit}
.cp-search input:focus{border-color:var(--mint,#2a9d8f)}
.cp-results{overflow-y:auto;display:flex;flex-direction:column;gap:4px;min-height:0}
.cp-rhead{font-size:11.5px;font-weight:900;color:var(--ink-soft,#5a6b63);margin:6px 2px 2px}
.cp-result{display:block;width:100%;text-align:left;padding:7px 10px;border-radius:11px;font-size:13.5px;line-height:1.7;background:transparent}
.cp-result:hover{background:rgba(42,157,143,.14)}
.cp-result .cp-rmeta{font-size:11px;color:var(--ink-soft,#5a6b63);font-weight:700}
.cp-result mark{background:var(--gold,#e9c46a);border-radius:3px;padding:0 1px}
.cp-empty{font-size:13px;color:var(--ink-soft,#5a6b63);text-align:center;padding:10px}
.cp-bar{margin:0 12px 6px;padding:7px 12px;border-radius:12px;display:flex;align-items:center;gap:8px;direction:ltr;
  background:rgba(233,196,106,.3);border-left:4px solid var(--gold,#e9c46a);font-size:13px}
.cp-bar .cp-bar-text{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cp-bar button{font-weight:900;padding:3px 10px;border-radius:999px;background:rgba(23,63,53,.1)}
.cp-rec{background:rgba(239,100,97,.16);border-left-color:var(--coral,#ef6461)}
.cp-recdot{width:11px;height:11px;border-radius:50%;background:var(--coral,#ef6461);flex:none;animation:cp-pulse 1s infinite}
@keyframes cp-pulse{50%{opacity:.25}}
.msg{position:relative}
.cp-actions{position:absolute;top:-12px;right:2px;display:flex;gap:3px;opacity:0;transition:opacity .13s;z-index:3}
.msg:hover .cp-actions,.msg:focus-within .cp-actions{opacity:1}
@media(hover:none){.cp-actions{opacity:.55}}
.cp-actions button{width:26px;height:26px;border-radius:50%;background:#fff;font-size:13px;display:grid;place-items:center;
  box-shadow:0 2px 8px rgba(20,40,32,.25)}
.cp-picker{position:absolute;top:16px;right:2px;z-index:4;display:flex;gap:2px;padding:4px 6px;border-radius:999px;
  background:#fff;box-shadow:0 6px 20px rgba(20,40,32,.3)}
.cp-picker button{font-size:17px;padding:2px 4px;border-radius:50%}
.cp-picker button:hover{transform:scale(1.25)}
.cp-quote{font-size:12px;line-height:1.6;color:var(--ink-soft,#5a6b63);background:rgba(23,63,53,.08);
  border-left:3px solid var(--mint,#2a9d8f);border-radius:8px;padding:4px 9px;margin-bottom:4px;cursor:pointer;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:100%}
.cp-reactions{display:flex;gap:4px;flex-wrap:wrap;margin-top:4px}
.cp-chip{display:inline-flex;gap:3px;align-items:center;padding:1px 8px;border-radius:999px;font-size:12.5px;
  background:rgba(255,255,255,.9);box-shadow:0 1px 5px rgba(20,40,32,.18);border:1.5px solid transparent}
.cp-chip.mine{border-color:var(--mint,#2a9d8f);background:#dff2e9}
.cp-mention{font-weight:900;color:var(--teal-2,#1f5c4d);background:rgba(42,157,143,.16);border-radius:6px;padding:0 4px}
.cp-mention-me{background:rgba(233,196,106,.55);color:#7a5410}
.msg.cp-mentioned .msg-body{outline:2px solid var(--gold,#e9c46a)}
.msg.cp-flash .msg-body{animation:cp-flash 1.6s}
@keyframes cp-flash{0%,60%{outline:3px solid var(--coral,#ef6461)}100%{outline:3px solid transparent}}
.cp-voice{display:flex;align-items:center;gap:8px}
.cp-voice audio{height:34px;max-width:210px}
.cp-mentions{position:absolute;bottom:78px;left:12px;right:12px;z-index:30;background:#fff;border-radius:14px;direction:ltr;
  box-shadow:0 10px 30px rgba(20,40,32,.32);overflow:hidden;padding:4px}
.cp-mentions button{display:flex;width:100%;align-items:center;gap:8px;text-align:left;padding:8px 11px;border-radius:10px;font-size:14px;font-weight:700}
.cp-mentions button.sel,.cp-mentions button:hover{background:rgba(42,157,143,.16)}
.cp-pop{position:absolute;top:96px;right:10px;z-index:32;width:min(272px,calc(100% - 20px));direction:ltr;
  background:var(--paper,#fffaf0);border-radius:16px;box-shadow:0 14px 38px rgba(20,40,32,.35);padding:13px;
  display:flex;flex-direction:column;gap:9px}
.cp-pop input[type=text]{width:100%;padding:9px 12px;border-radius:11px;border:2px solid #e3d5ba;background:#fffdf7;
  font-size:14px;outline:none;font-family:inherit}
.cp-pop input[type=text]:focus{border-color:var(--mint,#2a9d8f)}
.cp-presets{display:flex;flex-wrap:wrap;gap:5px}
.cp-presets button{padding:4px 10px;border-radius:999px;background:rgba(23,63,53,.09);font-size:12.5px;font-weight:700}
.cp-presets button:hover{background:rgba(42,157,143,.22)}
.cp-dndrow{display:flex;align-items:center;justify-content:space-between;font-weight:800;font-size:14px;cursor:pointer}
.cp-dndrow input{width:20px;height:20px;accent-color:var(--teal,#173f35)}
.cp-poprow{display:flex;gap:6px}
.cp-poprow button{flex:1;padding:8px;border-radius:11px;font-weight:900;font-size:13.5px;background:rgba(23,63,53,.1)}
.cp-poprow button.cp-primary{background:var(--mint,#2a9d8f);color:#fff}
body.cp-dnd #labels .bubble{display:none!important}
/* ---- wave100 E9-E12 ---- */
.cp-actions.cp-act-row{position:static;opacity:1;display:flex;gap:6px;margin-top:5px}
.msg.mine .cp-actions.cp-act-row{justify-content:flex-end}
.cp-actions.cp-act-row button{width:auto;height:36px;min-height:36px;padding:6px 14px;border-radius:999px;
  font-size:12.5px;font-weight:900;color:var(--teal,#173f35);background:rgba(23,63,53,.09);
  box-shadow:none;border:1.5px solid rgba(23,63,53,.14);display:inline-flex;align-items:center;gap:5px}
.cp-actions.cp-act-row button:hover{background:rgba(42,157,143,.24)}
.cp-actions.cp-act-row .cp-act-react{background:#fdf0d5;border-color:rgba(233,161,59,.5);color:#8a5a08}
.cp-reactions{margin-top:6px;gap:6px}
.msg.mine .cp-reactions{justify-content:flex-end}
.cp-chip{padding:5px 12px;font-size:15px;font-weight:800;min-height:34px;border-width:2px;
  animation:cp-pop .25s ease}
.cp-chip:hover{transform:translateY(-1px) scale(1.05)}
@keyframes cp-pop{0%{transform:scale(.6)}60%{transform:scale(1.18)}100%{transform:scale(1)}}
.cp-picker{top:auto;bottom:44px;right:0;align-items:center;padding:7px 10px;gap:3px;
  border:2px solid rgba(233,196,106,.85)}
.cp-picker-label{font-size:11px;font-weight:900;letter-spacing:.05em;text-transform:uppercase;
  color:var(--ink-soft,#5a6b63);margin-right:3px}
.cp-picker button{font-size:23px;min-width:44px;min-height:44px;display:grid;place-items:center}
.cp-quote{display:flex;align-items:center;gap:8px;white-space:normal;padding:8px 11px;border-radius:12px;
  background:linear-gradient(90deg,rgba(42,157,143,.2),rgba(42,157,143,.07));
  border-left:5px solid var(--mint,#2a9d8f);font-size:12.5px}
.cp-quote:hover{background:linear-gradient(90deg,rgba(42,157,143,.32),rgba(42,157,143,.12))}
.cp-quote-main{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cp-quote-main b{color:var(--teal,#173f35)}
.cp-quote-jump{flex:none;font-size:10.5px;font-weight:900;color:#14634a;background:#dff2e9;
  padding:3px 9px;border-radius:999px}
.cp-mentions{bottom:164px;padding:7px;border:2px solid rgba(42,157,143,.45);border-radius:18px}
.cp-mention-head{padding:7px 10px 8px;font-size:11.5px;font-weight:900;letter-spacing:.04em;
  text-transform:uppercase;color:var(--ink-soft,#5a6b63);display:flex;justify-content:space-between;gap:8px}
.cp-mentions button{min-height:52px;border-radius:13px;gap:11px}
.cp-mention-disc{flex:none;width:36px;height:36px;border-radius:50%;display:grid;place-items:center;
  color:#fff;font-weight:900;font-size:15px;background:var(--mint,#2a9d8f)}
.cp-mention-name{flex:1;min-width:0}
.cp-mention-name b{display:block;font-size:14.5px}
.cp-mention-name span{display:block;font-size:11.5px;color:var(--ink-soft,#5a6b63);font-weight:700;
  overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.cp-mention-near{flex:none;font-size:10.5px;font-weight:900;color:#14634a;background:#dff2e9;
  padding:3px 9px;border-radius:999px}
@media (prefers-reduced-motion:reduce){.cp-chip{animation:none}}
`;
    document.head.appendChild(st);
  }

  // ───── UI nodes ─────
  let panel = null, log = null, input = null, form = null;
  let toolbar = null, searchBox = null, searchInput = null, resultsEl = null;
  let replyBar = null, recBar = null, statusPop = null, mentionBox = null;
  let btnSearch = null, btnVoice = null, btnStatus = null, btnExport = null;
  let observer = null, decorateQueued = false;

  function buildUi() {
    panel = byId("chat-panel");
    log = byId("chat-log");
    input = byId("chat-input");
    if (!panel || !log || !input) return false;
    form = byId("chat-form") || input.closest("form");

    toolbar = el("div", "cp-toolbar");
    btnSearch = el("button", "cp-tbtn"); btnSearch.type = "button";
    btnVoice = el("button", "cp-tbtn"); btnVoice.type = "button";
    btnStatus = el("button", "cp-tbtn"); btnStatus.type = "button";
    btnExport = el("button", "cp-tbtn"); btnExport.type = "button";
    toolbar.append(btnSearch, btnVoice, btnStatus, btnExport);
    log.before(toolbar);

    searchBox = el("div", "cp-search"); searchBox.hidden = true;
    searchInput = el("input"); searchInput.type = "search"; searchInput.autocomplete = "off";
    resultsEl = el("div", "cp-results");
    searchBox.append(searchInput, resultsEl);
    toolbar.after(searchBox);

    replyBar = el("div", "cp-bar"); replyBar.hidden = true;
    recBar = el("div", "cp-bar cp-rec"); recBar.hidden = true;
    if (form) { form.before(replyBar); form.before(recBar); }
    else { log.after(replyBar); log.after(recBar); }

    statusPop = el("div", "cp-pop"); statusPop.hidden = true;
    panel.appendChild(statusPop);

    mentionBox = el("div", "cp-mentions"); mentionBox.hidden = true;
    panel.appendChild(mentionBox);

    applyLabels();
    buildStatusPop();
    wireUi();
    observer = new MutationObserver(queueDecorate);
    observer.observe(log, { childList: true }); // direct children only; our decoration lives inside .msg, so no loop
    queueDecorate();
    return true;
  }

  function applyLabels() {
    if (!toolbar) return;
    const set = (btn, icon, label) => {
      btn.replaceChildren(el("span", null, icon), el("span", "cp-tlabel", label));
      btn.title = label;
      btn.setAttribute("aria-label", label);
    };
    set(btnSearch, "🔍", tr("search"));
    set(btnVoice, "🎙️", tr("voice"));
    set(btnStatus, dnd ? "🌙" : "🟢", statusText || (dnd ? tr("dnd") : tr("status")));
    btnStatus.classList.toggle("on", dnd);
    set(btnExport, "⬇", tr("export"));
    if (searchInput) searchInput.placeholder = tr("searchPh");
  }

  // ───── decorating rendered messages ─────
  function visibleEntries() {
    const tab = currentScope();
    if (Array.isArray(S?.chat)) {
      // same logic as chatVisibleInTab in app.js
      return S.chat.filter((e) => {
        if (e.scope === "sys") return tab === "all";
        if (tab === "dm") return e.scope === "dm" && (e.from === S.dmTarget || e.to === S.dmTarget);
        return e.scope === tab;
      }).map((e) => {
        const entry = upsertHistory({
          mid: e.mid, scope: e.scope, from: e.from, to: e.to, name: e.name,
          text: e.text, ts: e.ts, mine: e.mine, replyTo: e.replyTo,
        });
        if (entry && !e.mid) e.mid = entry.mid;
        return entry;
      }).filter(Boolean);
    }
    return order.map((m) => history.get(m)).filter((e) => e && (e.scope === tab || (e.scope === "sys" && tab === "all")));
  }

  function queueDecorate() {
    if (decorateQueued) return;
    decorateQueued = true;
    requestAnimationFrame(() => { decorateQueued = false; decorate(); });
  }

  function decorate() {
    if (!log) return;
    const nodes = [...log.querySelectorAll(":scope > .msg")];
    if (!nodes.length) return;
    const entries = visibleEntries();
    const used = new Set();
    nodes.forEach((node, i) => {
      let entry = entries.length === nodes.length ? entries[i] : null;
      if (!entry || used.has(entry.mid)) {
        const bodyText = node.querySelector(".msg-body")?.textContent ?? node.textContent;
        entry = entries.find((e) => !used.has(e.mid) && (e.text === bodyText || snippet(e.text, 500) === bodyText)) || null;
      }
      if (!entry) return;
      used.add(entry.mid);
      decorateNode(node, entry);
    });
  }

  function decorateNode(node, entry) {
    node.dataset.mid = entry.mid;
    if (entry.scope === "sys") return;
    const body = node.querySelector(".msg-body");
    if (!body) return;

    // quoted message this one replies to (wave100 E11: quote card + jump chip)
    if (entry.replyTo && !node.querySelector(".cp-quote")) {
      const orig = history.get(entry.replyTo);
      const q = el("div", "cp-quote");
      q.setAttribute("role", "button");
      q.tabIndex = 0;
      const main = el("span", "cp-quote-main");
      main.append(
        el("b", null, "↩ " + (orig ? (orig.name || "…") : "…") + "  "),
        document.createTextNode(orig ? snippet(orig.voice ? "🎙️ " + tr("voiceMsg") : orig.text, 70) : "…"),
      );
      q.append(main, el("span", "cp-quote-jump", "Jump ↑"));
      q.title = "Jump to the original message";
      q.setAttribute("aria-label", "Jump to the original message");
      q.addEventListener("click", () => gotoMessage(entry.replyTo));
      q.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); gotoMessage(entry.replyTo); } });
      body.before(q);
    }

    // voice player or mention highlight
    if (entry.voice?.data && !body.querySelector("audio")) {
      body.replaceChildren();
      const wrap = el("span", "cp-voice");
      const audio = document.createElement("audio");
      audio.controls = true;
      audio.preload = "metadata";
      audio.src = `data:${entry.voice.mime || sniffMime(entry.voice.data)};base64,${entry.voice.data}`;
      wrap.append(el("span", null, "🎙️"), audio);
      if (entry.voice.dur) wrap.append(el("span", null, Math.round(entry.voice.dur) + "s"));
      body.appendChild(wrap);
    } else if (!entry.voice && body.dataset.cpDone !== "1") {
      body.dataset.cpDone = "1";
      highlightMentions(body, entry);
    }

    // wave100 E9: always-visible labeled Reply / React row (was hover-only
    // icon circles, nearly invisible on touch).
    if (!node.querySelector(".cp-actions")) {
      const actions = el("div", "cp-actions cp-act-row");
      const bReply = el("button", "cp-act-reply", "↩ " + tr("reply")); bReply.type = "button"; bReply.title = tr("reply");
      bReply.setAttribute("aria-label", tr("reply") + " to " + (entry.name || "this message"));
      bReply.addEventListener("click", () => setReply(entry));
      const bReact = el("button", "cp-act-react", "😊 " + tr("react")); bReact.type = "button"; bReact.title = tr("react");
      bReact.setAttribute("aria-label", tr("react") + " to " + (entry.name || "this message"));
      bReact.addEventListener("click", (e) => { e.stopPropagation(); togglePicker(node, entry); });
      actions.append(bReply, bReact);
      node.appendChild(actions);
    }
    updateReactions(node, entry);
  }

  function highlightMentions(body, entry) {
    const names = [myName(), ...peersList().map((p) => p.name)].filter(Boolean);
    const uniq = [...new Set(names)].sort((a, b) => b.length - a.length);
    if (!uniq.length) return;
    const text = body.textContent;
    if (!text.includes("@")) return;
    const frag = document.createDocumentFragment();
    let rest = text, mentionedMe = false, changed = false;
    while (rest) {
      let bestIdx = -1, bestName = null;
      for (const name of uniq) {
        const idx = rest.indexOf("@" + name);
        if (idx >= 0 && (bestIdx < 0 || idx < bestIdx)) { bestIdx = idx; bestName = name; }
      }
      if (bestIdx < 0) { frag.append(document.createTextNode(rest)); break; }
      if (bestIdx > 0) frag.append(document.createTextNode(rest.slice(0, bestIdx)));
      const isMe = bestName === myName();
      if (isMe) mentionedMe = true;
      frag.append(el("span", "cp-mention" + (isMe ? " cp-mention-me" : ""), "@" + bestName));
      rest = rest.slice(bestIdx + bestName.length + 1);
      changed = true;
    }
    if (changed) {
      body.replaceChildren(frag);
      if (mentionedMe && !entry.mine) body.closest(".msg")?.classList.add("cp-mentioned");
    }
  }

  function updateReactions(node, entry) {
    let row = node.querySelector(".cp-reactions");
    if (!entry.reactions.size) { row?.remove(); return; }
    if (!row) { row = el("div", "cp-reactions"); node.appendChild(row); }
    row.replaceChildren();
    for (const [emoji, set] of entry.reactions) {
      const chip = el("button", "cp-chip" + (set.has(String(myId() ?? "me")) ? " mine" : ""));
      chip.type = "button";
      chip.append(el("span", null, emoji), el("span", null, String(set.size)));
      chip.title = [...set].map((id) => (String(id) === String(myId()) ? myName() : peerName(id)) || "…").join(", ");
      chip.addEventListener("click", () => sendReaction(entry, emoji));
      row.appendChild(chip);
    }
  }

  function togglePicker(node, entry) {
    const existing = node.querySelector(".cp-picker");
    document.querySelectorAll(".cp-picker").forEach((p) => p.remove());
    if (existing) return;
    const picker = el("div", "cp-picker");
    picker.appendChild(el("span", "cp-picker-label", tr("react"))); // wave100 E10
    for (const emoji of REACT_EMOJIS) {
      const b = el("button", null, emoji);
      b.type = "button";
      b.setAttribute("aria-label", tr("react") + " " + emoji);
      b.addEventListener("click", () => { picker.remove(); sendReaction(entry, emoji); });
      picker.appendChild(b);
    }
    node.appendChild(picker);
    setTimeout(() => {
      const close = (e) => { if (!picker.contains(e.target)) { picker.remove(); document.removeEventListener("pointerdown", close); } };
      document.addEventListener("pointerdown", close);
    }, 0);
  }

  // ───── message reactions ─────
  function sendReaction(entry, emoji) {
    toggleReaction(entry, emoji, myId() ?? "me");
    lastOwnReact = { mid: entry.mid, emoji, at: Date.now() };
    let sent = false;
    try {
      if (typeof net?.chatReact === "function") {
        if (net.chatReact.length <= 1) net.chatReact({ mid: entry.mid, emoji });
        else net.chatReact(entry.mid, emoji);
        sent = true;
      }
    } catch (_) {}
    if (!sent) rawSend({ t: "chat-react", mid: entry.mid, emoji });
    const node = log?.querySelector(`.msg[data-mid="${CSS.escape(entry.mid)}"]`);
    if (node) updateReactions(node, entry);
  }
  function onChatReact(msg) {
    if (!msg?.mid || !msg?.emoji) return;
    const from = msg.from ?? msg.id ?? null;
    // do not re-apply the echo of our own reaction (already applied optimistically)
    if (String(from) === String(myId()) && lastOwnReact.mid === msg.mid &&
        lastOwnReact.emoji === msg.emoji && Date.now() - lastOwnReact.at < 3000) return;
    const entry = history.get(msg.mid);
    if (!entry) {
      const pend = pendingReactions.get(msg.mid) || [];
      pend.push({ emoji: msg.emoji, from });
      pendingReactions.set(msg.mid, pend);
      return;
    }
    toggleReaction(entry, msg.emoji, from);
    const node = log?.querySelector(`.msg[data-mid="${CSS.escape(entry.mid)}"]`);
    if (node) updateReactions(node, entry);
  }

  // ───── message replies ─────
  function setReply(entry) {
    replyTarget = { mid: entry.mid, name: entry.name || peerName(entry.from) || "…", text: entry.voice ? "🎙️ " + tr("voiceMsg") : entry.text };
    replyBar.replaceChildren(
      el("span", "cp-bar-text", `↩ ${tr("replyingTo")} ${replyTarget.name}: ${snippet(replyTarget.text, 60)}`),
    );
    const cancel = el("button", null, "✕ " + tr("cancel"));
    cancel.type = "button";
    cancel.addEventListener("click", clearReply);
    replyBar.appendChild(cancel);
    replyBar.hidden = false;
    panel.classList.add("open");
    input.focus();
  }
  function clearReply() {
    replyTarget = null;
    if (replyBar) replyBar.hidden = true;
  }

  // Append a message node manually (for DM/voice, which app does not add
  // locally); the next app render rebuilds it from S.chat.
  function appendLocalNode(entry) {
    if (!log) return;
    const tab = currentScope();
    const visible = entry.scope === tab || (tab === "dm" && entry.scope === "dm");
    if (!visible) return;
    log.querySelector(".chat-empty")?.remove();
    const wrap = el("div", "msg" + (entry.mine ? " mine" : ""));
    wrap.append(el("div", "msg-who", entry.mine ? tr("me") : (entry.name || "…")));
    wrap.append(el("div", "msg-body", entry.text));
    log.appendChild(wrap);
    decorateNode(wrap, entry);
    log.scrollTop = log.scrollHeight;
  }
  function pushToAppChat(entry) {
    if (!Array.isArray(S?.chat)) return false;
    if (S.chat.some((e) => e.mid && e.mid === entry.mid)) return true;
    S.chat.push({
      scope: entry.scope, from: entry.from, to: entry.to, name: entry.name,
      text: entry.text, ts: entry.ts, mine: entry.mine, mid: entry.mid, replyTo: entry.replyTo,
    });
    if (S.chat.length > 300) S.chat.splice(0, S.chat.length - 300);
    return true;
  }

  function handleSubmitCapture(e) {
    if (!replyTarget) return; // normal sending belongs to app
    const text = input.value.trim().slice(0, 500);
    if (!text) return;
    e.preventDefault();
    e.stopPropagation();
    const scope = currentScope();
    const mid = newMid();
    const replyTo = replyTarget.mid;
    let ok = false;
    if (scope === "dm") {
      const to = S?.dmTarget;
      if (to == null) { ownToast(tr("dmHint")); return; }
      ok = rawSend({ t: "dm", to, text, replyTo, mid });
      const entry = upsertHistory({ mid, scope: "dm", from: myId(), to, name: myName(), text, ts: Date.now(), mine: true, replyTo });
      if (ok || typeof ctx.sendChat !== "function") {
        pushToAppChat(entry);
        appendLocalNode(entry);
      }
    } else {
      ok = rawSend({ t: "chat", scope, text, near: scope === "near" ? nearIds() : [], replyTo, mid });
      upsertHistory({ mid, scope, from: myId(), name: myName(), text, ts: Date.now(), mine: true, replyTo });
      // the server echo adds the message to app chat; decoration adds the quote from our history
    }
    if (!ok && typeof ctx.sendChat === "function") {
      // offline / no raw send: deliver the text via the normal path so it is
      // not lost (the reply link is dropped in that case)
      try { ctx.sendChat(text, scope); } catch (_) {}
    }
    input.value = "";
    clearReply();
    hideMentions();
  }

  // ───── incoming messages (chat / DM / voice) ─────
  function checkMentionAlert(entry) {
    if (entry.mine || entry.scope === "sys" || entry.scope === "dm" || entry._alerted) return;
    entry._alerted = true;
    const name = myName();
    if (name && entry.text.includes("@" + name)) {
      alertUser(`🔔 ${entry.name || peerName(entry.from) || "…"} ${tr("mentioned")}: ${snippet(entry.text, 60)}`);
      return;
    }
    if (entry.replyTo) {
      const orig = history.get(entry.replyTo);
      if (orig?.mine) alertUser(`↩ ${entry.name || peerName(entry.from) || "…"} ${tr("replied")}: ${snippet(entry.text, 60)}`);
    }
  }
  function onChatMsg(msg, scopeOverride) {
    if (!msg || typeof msg.text !== "string") return;
    const from = msg.from ?? null;
    const entry = upsertHistory({
      mid: msg.mid, scope: scopeOverride || (msg.scope === "near" ? "near" : msg.scope === "dm" ? "dm" : "all"),
      from, to: msg.to ?? null, name: msg.name || peerName(from), text: msg.text,
      ts: msg.ts || Date.now(), mine: msg.mine ?? (from != null && String(from) === String(myId())),
      replyTo: msg.replyTo || null,
    });
    if (entry && !msg.__cpSeen) checkMentionAlert(entry);
    queueDecorate();
    setTimeout(queueDecorate, 60);
  }
  function onVoiceMsg(msg) {
    if (!msg || typeof msg.data !== "string" || !msg.data) return;
    if (msg.data.length > MAX_VOICE_B64 + 50000) return; // reject oversized payloads
    const from = msg.from ?? msg.id ?? null;
    const mine = from != null && String(from) === String(myId());
    const scope = msg.scope === "near" ? "near" : "all";
    const entry = upsertHistory({
      mid: msg.mid, scope, from, name: msg.name || peerName(from),
      text: "🎙️ " + tr("voiceMsg"), ts: msg.ts || Date.now(), mine,
      voice: { data: msg.data, mime: msg.mime || sniffMime(msg.data), dur: msg.dur || null },
    });
    if (!entry) return;
    if (!mine) alertUser(`🎙️ ${tr("voiceFrom")} ${entry.name || "…"}`);
    // if app did not add its own chat entry for the voice message, we add the placeholder
    setTimeout(() => {
      const already = Array.isArray(S?.chat) && S.chat.some((e) =>
        (e.mid && e.mid === entry.mid) ||
        (String(e.from) === String(from) && /🎙️/.test(e.text || "") && Math.abs((e.ts || 0) - entry.ts) < 4000));
      if (!already) {
        pushToAppChat(entry);
        appendLocalNode(entry);
      }
      queueDecorate();
    }, 300);
  }

  // ───── recording and sending voice messages ─────
  let recorder = null, recStream = null, recChunks = [], recStartedAt = 0, recTimer = null, recCancelled = false;
  function pickMime() {
    if (typeof MediaRecorder === "undefined") return null;
    for (const m of ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"]) {
      try { if (MediaRecorder.isTypeSupported(m)) return m; } catch (_) {}
    }
    return "";
  }
  async function startRecording() {
    if (recorder) { stopRecording(false); return; }
    if (Date.now() - lastVoiceAt < 3000) { ownToast(tr("voiceWait")); return; }
    const mime = pickMime();
    if (mime === null || !navigator.mediaDevices?.getUserMedia) { ownToast(tr("noRecorder")); return; }
    try {
      recStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (_) { ownToast(tr("micDenied")); return; }
    recChunks = [];
    recCancelled = false;
    try {
      recorder = new MediaRecorder(recStream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 24000 });
    } catch (_) {
      try { recorder = new MediaRecorder(recStream); } catch (_) { cleanupRec(); ownToast(tr("noRecorder")); return; }
    }
    recorder.addEventListener("dataavailable", (e) => { if (e.data?.size) recChunks.push(e.data); });
    recorder.addEventListener("stop", onRecStop);
    recorder.start(250);
    recStartedAt = Date.now();
    btnVoice.classList.add("on");
    showRecBar();
    recTimer = setInterval(() => {
      const left = MAX_VOICE_MS - (Date.now() - recStartedAt);
      const t = recBar.querySelector(".cp-bar-text");
      if (t) t.textContent = `🎙️ ${tr("recording")} ${Math.max(0, Math.ceil(left / 1000))}s`;
      if (left <= 0) stopRecording(false);
    }, 200);
  }
  function showRecBar() {
    recBar.replaceChildren(el("span", "cp-recdot"), el("span", "cp-bar-text", `🎙️ ${tr("recording")} 15s`));
    const bSend = el("button", null, "➤ " + tr("send"));
    bSend.type = "button";
    bSend.addEventListener("click", () => stopRecording(false));
    const bCancel = el("button", null, "✕ " + tr("cancel"));
    bCancel.type = "button";
    bCancel.addEventListener("click", () => stopRecording(true));
    recBar.append(bSend, bCancel);
    recBar.hidden = false;
  }
  function stopRecording(cancel) {
    recCancelled = cancel;
    try { if (recorder && recorder.state !== "inactive") recorder.stop(); } catch (_) { cleanupRec(); }
  }
  function cleanupRec() {
    clearInterval(recTimer); recTimer = null;
    recStream?.getTracks().forEach((t) => t.stop());
    recStream = null; recorder = null;
    if (recBar) recBar.hidden = true;
    btnVoice?.classList.remove("on");
  }
  async function onRecStop() {
    const dur = (Date.now() - recStartedAt) / 1000;
    const mime = recorder?.mimeType || "audio/webm";
    const chunks = recChunks;
    const cancelled = recCancelled;
    cleanupRec();
    if (cancelled || !chunks.length || dur < 0.3) return;
    const blob = new Blob(chunks, { type: mime });
    let data;
    try { data = await blobToB64(blob); } catch (_) { return; }
    if (data.length > MAX_VOICE_B64) { ownToast(tr("voiceTooBig")); return; }
    sendVoice(data, mime.split(";")[0], Math.round(dur * 10) / 10);
  }
  function sendVoice(data, mime, dur) {
    const tab = currentScope();
    if (tab === "dm" && S?.dmTarget == null) { ownToast(tr("dmHint")); return; }
    const scope = tab === "near" || tab === "dm" ? "near" : "all";
    const near = tab === "dm" ? [S?.dmTarget].filter((x) => x != null) : scope === "near" ? nearIds() : [];
    const mid = newMid();
    const payload = { t: "voice", scope, near, data, mime, dur, mid, ts: Date.now(), name: myName() };
    let sent = false;
    try {
      if (typeof net?.voice === "function") {
        if (net.voice.length <= 1) net.voice(payload);
        else net.voice(scope, near, data, { mime, dur, mid });
        sent = true;
      }
    } catch (_) {}
    if (!sent) sent = rawSend(payload);
    lastVoiceAt = Date.now();
    const entry = upsertHistory({
      mid, scope: tab, from: myId(), to: tab === "dm" ? S?.dmTarget : null, name: myName(),
      text: "🎙️ " + tr("voiceMsg"), ts: Date.now(), mine: true, voice: { data, mime, dur },
    });
    pushToAppChat(entry);
    appendLocalNode(entry);
    ownToast(tr("voiceSent"));
  }

  // ───── @name mention autocomplete ─────
  let mentionItems = [], mentionSel = 0, mentionRange = null;
  function hideMentions() {
    mentionItems = []; mentionRange = null;
    if (mentionBox) mentionBox.hidden = true;
  }
  function onInputMention() {
    const caret = input.selectionStart ?? input.value.length;
    const before = input.value.slice(0, caret);
    const m = before.match(/(^|\s)@([^@\n]{0,24})$/);
    if (!m) { hideMentions(); return; }
    const query = m[2].trim().toLowerCase();
    const people = peersList().filter((p) => p.name && String(p.id) !== String(myId()));
    mentionItems = people.filter((p) => !query || p.name.toLowerCase().includes(query)).slice(0, 6);
    // if the query contains a space and no name starts with it, it is probably not a mention
    if (m[2].includes(" ") && !people.some((p) => p.name.toLowerCase().startsWith(query))) { hideMentions(); return; }
    if (!mentionItems.length) { hideMentions(); return; }
    mentionRange = { start: caret - m[2].length - 1, end: caret };
    mentionSel = 0;
    renderMentions();
  }
  function renderMentions() {
    // wave100 E12: mention card with header, initial discs and Nearby chip.
    mentionBox.replaceChildren();
    const head = el("div", "cp-mention-head");
    head.append(el("span", null, "Mention a teammate"), el("span", null, "Enter ↵"));
    mentionBox.appendChild(head);
    mentionItems.forEach((p, i) => {
      const b = el("button", i === mentionSel ? "sel" : null);
      b.type = "button";
      const disc = el("span", "cp-mention-disc", (String(p.name || "?")[0] || "?").toUpperCase());
      disc.setAttribute("aria-hidden", "true");
      const nameWrap = el("span", "cp-mention-name");
      nameWrap.append(el("b", null, "@" + p.name), el("span", null, p.title || "Tap to mention"));
      b.append(disc, nameWrap);
      if (p.near || nearIds().some((id) => String(id) === String(p.id)))
        b.append(el("span", "cp-mention-near", "🎧 Nearby"));
      b.addEventListener("pointerdown", (e) => { e.preventDefault(); pickMention(p); });
      mentionBox.appendChild(b);
    });
    mentionBox.hidden = false;
  }
  function pickMention(p) {
    if (!mentionRange) return;
    const v = input.value;
    input.value = v.slice(0, mentionRange.start) + "@" + p.name + " " + v.slice(mentionRange.end);
    const pos = mentionRange.start + p.name.length + 2;
    hideMentions();
    input.focus();
    try { input.setSelectionRange(pos, pos); } catch (_) {}
  }
  function onKeydownCapture(e) {
    if (e.target !== input) return;
    if (!mentionBox.hidden && mentionItems.length) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault(); e.stopPropagation();
        mentionSel = (mentionSel + (e.key === "ArrowDown" ? 1 : -1) + mentionItems.length) % mentionItems.length;
        renderMentions();
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault(); e.stopPropagation();
        pickMention(mentionItems[mentionSel]);
        return;
      }
      if (e.key === "Escape") { e.stopPropagation(); hideMentions(); return; }
    }
    if (e.key === "Escape" && replyTarget) { clearReply(); }
  }

  // ───── search ─────
  function markedSnippet(text, query) {
    const frag = document.createDocumentFragment();
    const idx = text.toLowerCase().indexOf(query.toLowerCase());
    if (idx < 0 || !query) { frag.append(document.createTextNode(snippet(text, 110))); return frag; }
    const start = Math.max(0, idx - 35);
    const slice = text.slice(start, idx + query.length + 55);
    const at = slice.toLowerCase().indexOf(query.toLowerCase());
    if (start > 0) frag.append(document.createTextNode("…"));
    frag.append(document.createTextNode(slice.slice(0, at)));
    frag.append(el("mark", null, slice.slice(at, at + query.length)));
    frag.append(document.createTextNode(slice.slice(at + query.length)));
    return frag;
  }
  function renderSearch() {
    const q = searchInput.value.trim();
    resultsEl.replaceChildren();
    const ql = q.toLowerCase();
    const people = peersList().filter((p) => !q || (p.name || "").toLowerCase().includes(ql) || (p.title || "").toLowerCase().includes(ql));
    const msgs = order.map((m) => history.get(m)).filter(Boolean)
      .filter((e) => !q || e.text.toLowerCase().includes(ql) || (e.name || "").toLowerCase().includes(ql))
      .slice(-50).reverse();
    if (!people.length && !msgs.length) {
      resultsEl.append(el("div", "cp-empty", tr("noResult")));
      return;
    }
    if (people.length) {
      resultsEl.append(el("div", "cp-rhead", "👥 " + tr("people")));
      for (const p of people.slice(0, 12)) {
        const b = el("button", "cp-result");
        b.type = "button";
        b.append(el("span", null, "@" + (p.name || "…")));
        const meta = [p.title, p.near ? "🎧" : ""].filter(Boolean).join(" · ");
        if (meta) b.append(el("span", "cp-rmeta", "  " + meta));
        b.addEventListener("click", () => {
          input.value = (input.value ? input.value.replace(/\s*$/, " ") : "") + "@" + p.name + " ";
          searchBox.hidden = true;
          btnSearch.classList.remove("on");
          panel.classList.add("open");
          input.focus();
        });
        resultsEl.appendChild(b);
      }
    }
    if (msgs.length) {
      resultsEl.append(el("div", "cp-rhead", "💬 " + tr("messages")));
      for (const e of msgs) {
        const b = el("button", "cp-result");
        b.type = "button";
        const scopeLabel = tr(e.scope) || e.scope;
        b.append(el("div", "cp-rmeta", `${e.mine ? myName() || "…" : e.name || peerName(e.from) || "…"} · ${scopeLabel} · ${fmtTime(e.ts)}`));
        const line = el("div");
        line.append(markedSnippet(e.voice ? "🎙️ " + tr("voiceMsg") : e.text, q));
        b.append(line);
        b.addEventListener("click", () => gotoMessage(e.mid));
        resultsEl.appendChild(b);
      }
    }
  }
  function gotoMessage(mid) {
    const entry = history.get(mid);
    if (!entry) return;
    panel?.classList.add("open");
    if (entry.scope === "dm") {
      const other = entry.mine ? entry.to : entry.from;
      if (S && String(S.dmTarget) !== String(other)) { ownToast(tr("dmHint")); return; }
    }
    const tabBtn = document.querySelector(`.chat-tab[data-tab="${entry.scope === "sys" ? "all" : entry.scope}"]`);
    if (tabBtn && currentScope() !== entry.scope) tabBtn.click();
    setTimeout(() => {
      queueDecorate();
      requestAnimationFrame(() => {
        const node = log?.querySelector(`.msg[data-mid="${CSS.escape(mid)}"]`);
        if (!node) { ownToast(tr("notInView")); return; }
        node.scrollIntoView({ block: "center", behavior: "smooth" });
        node.classList.remove("cp-flash");
        void node.offsetWidth;
        node.classList.add("cp-flash");
        setTimeout(() => node.classList.remove("cp-flash"), 1700);
      });
    }, 60);
  }

  // ───── custom status and Do Not Disturb ─────
  function broadcastStatus() {
    // numeric status: DND means "busy" (2); turning it off restores the previous one
    const numeric = dnd ? 2 : prevNumericStatus;
    try {
      if (typeof net?.status === "function") net.status(numeric);
      else rawSend({ t: "status", status: numeric });
    } catch (_) {}
    // custom status rides on title (32-char cap per contract); only when we have a look
    let look = null;
    try { look = typeof ctx.look === "function" ? ctx.look() : null; } catch (_) {}
    const title = (dnd ? "🚫 " + tr("dnd") + (statusText ? " · " + statusText : "") : statusText).slice(0, 32);
    if (look != null) rawSend({ t: "look", look, title });
    emit("chatplus-status", { statusText, dnd, title });
  }
  function applyDnd(on, announce = true) {
    if (on && !dnd) prevNumericStatus = S?.status ?? prevNumericStatus ?? 0;
    dnd = !!on;
    document.body.classList.toggle("cp-dnd", dnd);
    if (dnd) { try { S?.bubbles?.clear(); } catch (_) {} }
    persist();
    applyLabels();
    broadcastStatus();
    if (announce) ownToast(dnd ? tr("dndOn") : tr("dndOff"));
  }
  function setStatusText(text, announce = true) {
    statusText = String(text || "").trim().slice(0, 40);
    persist();
    applyLabels();
    broadcastStatus();
    if (announce) ownToast(tr("statusSaved"));
  }
  function buildStatusPop() {
    statusPop.replaceChildren();
    const title = el("div", null, "🟢 " + tr("status"));
    title.style.fontWeight = "900";
    const txt = el("input");
    txt.type = "text"; txt.maxLength = 40; txt.placeholder = tr("customStatus"); txt.value = statusText;
    const presets = el("div", "cp-presets");
    for (const p of STATUS_PRESETS) {
      const b = el("button", null, p);
      b.type = "button";
      b.addEventListener("click", () => { txt.value = p; });
      presets.appendChild(b);
    }
    const dndRow = el("label", "cp-dndrow");
    dndRow.append(el("span", null, "🌙 " + tr("dnd")));
    const dndCheck = el("input");
    dndCheck.type = "checkbox"; dndCheck.checked = dnd;
    dndCheck.addEventListener("change", () => applyDnd(dndCheck.checked));
    dndRow.appendChild(dndCheck);
    const row = el("div", "cp-poprow");
    const bSave = el("button", "cp-primary", tr("save"));
    bSave.type = "button";
    bSave.addEventListener("click", () => { setStatusText(txt.value); statusPop.hidden = true; });
    const bClear = el("button", null, tr("clear"));
    bClear.type = "button";
    bClear.addEventListener("click", () => { txt.value = ""; setStatusText(""); });
    const bBell = el("button", null, "🔔");
    bBell.type = "button"; bBell.title = tr("bell"); bBell.setAttribute("aria-label", tr("bell"));
    bBell.addEventListener("click", async () => {
      try {
        if (!("Notification" in window)) throw new Error("unsupported");
        const perm = await Notification.requestPermission();
        ownToast(perm === "granted" ? tr("bellOn") : tr("bellOff"));
      } catch (_) { ownToast(tr("bellOff")); }
    });
    row.append(bSave, bClear, bBell);
    statusPop.append(title, txt, presets, dndRow, row);
    statusPop._txt = txt;
    statusPop._dnd = dndCheck;
  }

  // ───── session history export ─────
  function exportHistory() {
    const entries = order.map((m) => history.get(m)).filter(Boolean);
    if (!entries.length) { ownToast(tr("emptyHistory")); return ""; }
    const lines = [`# ${tr("historyTitle")} — ${new Date().toLocaleString("en-GB")}`, ""];
    for (const e of entries) {
      const who = e.mine ? (myName() || tr("me")) : e.name || peerName(e.from) || "…";
      const scope = tr(e.scope) || e.scope;
      if (e.replyTo) {
        const orig = history.get(e.replyTo);
        if (orig) lines.push(`  ↩ ${orig.name || "…"}: ${snippet(orig.voice ? "🎙️ " + tr("voiceMsg") : orig.text, 80)}`);
      }
      const body = e.voice ? `🎙️ ${tr("voiceMsg")}${e.voice.dur ? ` (${Math.round(e.voice.dur)}s)` : ""}` : e.text;
      lines.push(`[${fmtTime(e.ts)}] (${scope}) ${who}: ${body}`);
      if (e.reactions.size) {
        lines.push("  " + [...e.reactions.entries()].map(([emoji, set]) => `${emoji}×${set.size}`).join("  "));
      }
    }
    const text = lines.join("\n");
    try {
      const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
      const a = document.createElement("a");
      const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
      a.href = URL.createObjectURL(blob);
      a.download = `nestwork-chat-${stamp}.txt`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      ownToast(tr("exported"));
    } catch (_) {
      ownToast(tr("exported"));
    }
    return text;
  }

  // ───── UI event wiring ─────
  function wireUi() {
    btnSearch.addEventListener("click", () => {
      searchBox.hidden = !searchBox.hidden;
      btnSearch.classList.toggle("on", !searchBox.hidden);
      statusPop.hidden = true;
      if (!searchBox.hidden) { renderSearch(); searchInput.focus(); }
    });
    let searchTimer = null;
    searchInput.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(renderSearch, 120);
    });
    btnVoice.addEventListener("click", () => { panel.classList.add("open"); startRecording(); });
    btnStatus.addEventListener("click", (e) => {
      e.stopPropagation();
      statusPop.hidden = !statusPop.hidden;
      if (!statusPop.hidden) {
        statusPop._txt.value = statusText;
        statusPop._dnd.checked = dnd;
      }
    });
    btnExport.addEventListener("click", exportHistory);
    document.addEventListener("pointerdown", (e) => {
      if (!statusPop.hidden && !statusPop.contains(e.target) && !btnStatus.contains(e.target)) statusPop.hidden = true;
      if (!mentionBox.hidden && !mentionBox.contains(e.target) && e.target !== input) hideMentions();
    });
    // capture on the panel (ancestor of the form) so we run before app's submit handler
    panel.addEventListener("submit", handleSubmitCapture, true);
    panel.addEventListener("keydown", onKeydownCapture, true);
    input.addEventListener("input", onInputMention);
    input.addEventListener("blur", () => setTimeout(hideMentions, 150));
    document.querySelectorAll(".chat-tab").forEach((b) => b.addEventListener("click", () => setTimeout(queueDecorate, 30)));
  }

  // ───── startup ─────
  injectStyle();
  if (dnd) document.body.classList.add("cp-dnd");

  netOn("chat", (msg) => onChatMsg(msg));
  netOn("dm", (msg) => onChatMsg(msg, "dm"));
  netOn("chat-react", onChatReact);
  netOn("voice", onVoiceMsg);
  netOn("welcome", () => { broadcastStatus(); queueDecorate(); });
  // ctx events may repeat the same net message; upsert by mid/hash avoids duplicates
  ctxOn("chat", (msg) => { if (msg && typeof msg.text === "string") onChatMsg(msg, msg.scope); });
  ctxOn("join", () => { broadcastStatus(); queueDecorate(); });
  ctxOn("peer-join", queueDecorate);
  ctxOn("lang-change", () => { applyLabels(); buildStatusPop(); queueDecorate(); });
  ctxOn("settings-change", () => { /* notifications are read from ctx.settings at event time */ });

  // absorb any chat history already in S.chat
  if (Array.isArray(S?.chat)) {
    for (const e of S.chat) {
      const entry = upsertHistory({ mid: e.mid, scope: e.scope, from: e.from, to: e.to, name: e.name, text: e.text, ts: e.ts, mine: e.mine, replyTo: e.replyTo });
      if (entry) entry._alerted = true; // messages from before module load need no alert
    }
  }

  if (dnd) prevNumericStatus = S?.status && S.status !== 2 ? S.status : 0;
  if (S?.joined) broadcastStatus(); // if the module loaded after joining, publish the saved status
  if (!buildUi()) {
    // chat DOM not ready yet; retry a few times, then stay quiet (history still collects)
    let tries = 0;
    const iv = setInterval(() => {
      if (buildUi() || ++tries >= 20) clearInterval(iv);
    }, 250);
    onDispose(() => clearInterval(iv));
  }

  const api = {
    history: () => order.map((m) => history.get(m)).filter(Boolean),
    exportHistory,
    search: (q) => {
      if (searchBox) { searchBox.hidden = false; searchInput.value = q || ""; renderSearch(); }
    },
    replyTo: (mid) => { const e = history.get(mid); if (e) setReply(e); },
    react: (mid, emoji) => { const e = history.get(mid); if (e) sendReaction(e, emoji); },
    setDND: (on) => applyDnd(on),
    toggleDND: () => applyDnd(!dnd),
    isDND: () => dnd,
    setStatusText: (t) => setStatusText(t),
    statusText: () => statusText,
    destroy() {
      observer?.disconnect();
      disposers.forEach((fn) => { try { fn(); } catch (_) {} });
      [toolbar, searchBox, replyBar, recBar, statusPop, mentionBox, toastEl].forEach((n) => n?.remove());
      document.body.classList.remove("cp-dnd");
      singleton = null;
    },
  };
  singleton = api;
  return api;
}

export default init;
