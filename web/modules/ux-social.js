// Nestwork UX 46-50: invite share sheet, wave at a teammate,
// "looking for" beacon, recent teammates, and a session recap on leave.
// Self-contained: injects its own CSS (ux-social- prefix), English only,
// every lookup defensive so a missing node never breaks the office.
export function init(ctx) {
  "use strict";
  const S = (ctx && ctx.S) || {};
  const net = (ctx && ctx.net) || {};
  const $ = (id) => { try { return (ctx && ctx.$ ? ctx.$(id) : document.getElementById(id)); } catch (_) { return null; } };
  const toast = (m) => { try { ctx && ctx.toast && ctx.toast(m); } catch (_) {} };
  const on = (ev, cb) => { try { ctx && ctx.on && ctx.on(ev, cb); } catch (_) {} };
  const safe = (fn) => { try { fn(); } catch (_) {} };
  const now = () => Date.now();
  const str = (v, max) => String(v == null ? "" : v).slice(0, max || 64);
  const myId = () => { const id = S.myId != null ? S.myId : safeMe()?.id; return id == null ? null : String(id); };
  const myName = () => str(S.name || safeMe()?.name || "Me", 24);
  const myRoom = () => str(S.room || safeMe()?.room || "main", 24).toLowerCase() || "main";
  function safeMe() { try { return ctx && ctx.me ? ctx.me() : null; } catch (_) { return null; } }
  function peers() {
    try { const p = ctx && ctx.peers ? ctx.peers() : []; return Array.isArray(p) ? p.filter(Boolean) : []; }
    catch (_) { return []; }
  }
  function store(key, value) {
    try {
      if (value === undefined) { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : null; }
      localStorage.setItem(key, JSON.stringify(value));
    } catch (_) { return null; }
    return value;
  }
  function el(tag, cls, text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }
  function relTime(ts) {
    const mins = Math.max(0, Math.round((now() - ts) / 60000));
    if (mins < 1) return "just now";
    if (mins < 60) return mins + " min ago";
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return hrs + (hrs === 1 ? " hour ago" : " hours ago");
    const days = Math.round(hrs / 24);
    return days + (days === 1 ? " day ago" : " days ago");
  }
  function fmtDuration(ms) {
    const mins = Math.floor(ms / 60000);
    if (mins < 1) return "under a minute";
    if (mins < 60) return mins + (mins === 1 ? " minute" : " minutes");
    const hrs = Math.floor(mins / 60), rest = mins % 60;
    return hrs + (hrs === 1 ? " hour" : " hours") + (rest ? " " + rest + " min" : "");
  }

  // ---------- CSS ----------
  safe(() => {
    if (document.getElementById("ux-social-css")) return;
    const style = el("style");
    style.id = "ux-social-css";
    style.textContent = `
.ux-social-overlay{position:fixed;inset:0;z-index:70;display:flex;align-items:center;justify-content:center;
  padding:16px;background:rgba(18,40,33,.55);backdrop-filter:blur(3px)}
.ux-social-card{width:min(400px,100%);max-height:92dvh;overflow-y:auto;background:var(--paper,#fffaf0);
  color:var(--ink,#22302b);border-radius:22px;box-shadow:0 24px 60px rgba(0,0,0,.35);padding:22px;
  font-family:var(--font,system-ui,sans-serif);animation:ux-social-pop .22s ease}
@keyframes ux-social-pop{from{opacity:0;transform:translateY(10px) scale(.98)}to{opacity:1;transform:none}}
.ux-social-card h2{margin:0 0 4px;font-size:21px;font-weight:900;color:var(--teal,#173f35)}
.ux-social-sub{margin:0 0 14px;font-size:13.5px;line-height:1.55;color:var(--ink-soft,#5a6b63)}
.ux-social-preview{border-radius:16px;padding:16px;color:#fff7ea;margin-bottom:14px;
  background:linear-gradient(140deg,#123129,#1f5c4d 70%,#2a9d8f)}
.ux-social-preview-brand{display:flex;align-items:center;gap:8px;font-weight:900;font-size:17px}
.ux-social-dot{width:13px;height:13px;border-radius:50%;flex:none}
.ux-social-dot-a{background:var(--amber,#f4a259)}.ux-social-dot-b{background:var(--mint,#2a9d8f);margin-left:-13px}
.ux-social-preview-office{margin-top:10px;font-size:20px;font-weight:900;overflow-wrap:anywhere}
.ux-social-preview-meta{margin-top:3px;font-size:13px;opacity:.88;line-height:1.5}
.ux-social-preview-link{margin-top:10px;font-size:12px;opacity:.75;overflow-wrap:anywhere;direction:ltr;text-align:left}
.ux-social-actions{display:flex;flex-direction:column;gap:9px}
.ux-social-btn{border:none;cursor:pointer;border-radius:13px;padding:12px 16px;font-size:15px;font-weight:800;
  font-family:inherit;background:#e2f2ec;color:var(--teal,#173f35);transition:transform .12s,background .12s}
.ux-social-btn:hover{transform:translateY(-1px)}
.ux-social-btn:focus-visible,.ux-social-chip:focus-visible,.ux-social-wave-btn:focus-visible,
.ux-social-recent-row:focus-visible{outline:3px solid rgba(42,157,143,.55);outline-offset:2px}
.ux-social-btn-primary{background:linear-gradient(135deg,var(--mint,#2a9d8f),var(--teal-2,#1f5c4d));color:#fff}
.ux-social-btn-copied{background:var(--gold,#e9c46a)!important;color:var(--teal,#173f35)!important}
.ux-social-btn-quiet{background:transparent;color:var(--ink-soft,#5a6b63)}
.ux-social-btn-leave{background:var(--coral,#ef6461);color:#fff}
.ux-social-status{min-height:20px;margin:10px 2px 0;font-size:13px;font-weight:700;color:var(--teal-2,#1f5c4d)}
.ux-social-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:9px;margin:14px 0}
.ux-social-stat{background:#f3ead6;border-radius:14px;padding:12px 6px;text-align:center}
.ux-social-stat-num{display:block;font-size:22px;font-weight:900;color:var(--teal,#173f35)}
.ux-social-stat-label{display:block;margin-top:2px;font-size:11.5px;font-weight:700;color:var(--ink-soft,#5a6b63)}
.ux-social-met{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 16px}
.ux-social-met-chip{background:#e2f2ec;color:var(--teal,#173f35);font-size:12.5px;font-weight:700;
  padding:4px 11px;border-radius:999px;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ux-social-section{border-top:1px solid rgba(23,63,53,.14);padding:10px 12px 12px;overflow-y:auto;
  flex:none;max-height:46%;font-family:var(--font,system-ui,sans-serif)}
.ux-social-section-title{margin:6px 2px 7px;font-size:12px;font-weight:900;letter-spacing:.06em;
  text-transform:uppercase;color:var(--teal,#173f35)}
.ux-social-chips{display:flex;flex-wrap:wrap;gap:6px}
.ux-social-chip{border:2px solid rgba(23,63,53,.18);cursor:pointer;background:rgba(255,255,255,.65);
  color:var(--ink,#22302b);border-radius:999px;padding:6px 11px;font-size:12.5px;font-weight:800;font-family:inherit;
  transition:all .12s}
.ux-social-chip:hover{border-color:var(--mint,#2a9d8f)}
.ux-social-chip-on{background:var(--gold,#e9c46a);border-color:var(--gold,#e9c46a);color:var(--teal,#173f35)}
.ux-social-beacon-note{margin:7px 2px 0;font-size:12px;line-height:1.5;color:var(--ink-soft,#5a6b63)}
.ux-social-invite-btn{width:100%;margin-top:10px;border:none;cursor:pointer;border-radius:12px;padding:10px;
  font-size:13.5px;font-weight:800;font-family:inherit;color:#fff;
  background:linear-gradient(135deg,var(--mint,#2a9d8f),var(--teal-2,#1f5c4d))}
.ux-social-recent-row{display:flex;align-items:center;gap:8px;width:100%;text-align:left;border:none;cursor:pointer;
  background:transparent;border-radius:10px;padding:6px 8px;font-family:inherit;color:var(--ink,#22302b)}
.ux-social-recent-row:hover{background:rgba(42,157,143,.13)}
.ux-social-recent-name{flex:1;min-width:0;font-size:13.5px;font-weight:700;overflow:hidden;
  text-overflow:ellipsis;white-space:nowrap}
.ux-social-recent-meta{font-size:11.5px;color:var(--ink-soft,#5a6b63);white-space:nowrap}
.ux-social-here{font-size:10.5px;font-weight:800;color:#fff;background:var(--mint,#2a9d8f);
  padding:1px 8px;border-radius:999px;white-space:nowrap}
.ux-social-return-btn{width:100%;margin-top:8px;border:2px dashed rgba(23,63,53,.3);cursor:pointer;
  background:transparent;border-radius:12px;padding:9px;font-size:13px;font-weight:800;font-family:inherit;
  color:var(--teal,#173f35)}
.ux-social-return-btn:hover{border-color:var(--mint,#2a9d8f);background:rgba(42,157,143,.1)}
.ux-social-empty{margin:2px;font-size:12.5px;line-height:1.55;color:var(--ink-soft,#5a6b63)}
.ux-social-wave-btn{cursor:pointer}
.ux-social-wave-btn:disabled{opacity:.4;cursor:default}
.ux-social-beacon-chip{flex:none;font-size:10.5px;font-weight:800;color:var(--teal,#173f35);
  background:var(--gold,#e9c46a);padding:2px 8px;border-radius:999px;white-space:nowrap}
.ux-social-nameplate-beacon{display:block;width:fit-content;max-width:190px;margin:0 auto 3px;
  background:var(--gold,#e9c46a);color:var(--teal,#173f35);font-size:11px;font-weight:800;
  padding:2px 10px;border-radius:999px;box-shadow:0 3px 10px rgba(0,0,0,.25);white-space:nowrap;
  overflow:hidden;text-overflow:ellipsis}
.ux-social-wave-prompt{position:fixed;left:50%;transform:translateX(-50%);
  top:calc(128px + env(safe-area-inset-top));z-index:65;display:flex;align-items:center;gap:10px;
  max-width:min(440px,94vw);background:var(--glass-dark,rgba(23,63,53,.94));color:#fff7ea;border-radius:999px;
  padding:9px 10px 9px 18px;box-shadow:0 14px 36px rgba(0,0,0,.35);
  font-family:var(--font,system-ui,sans-serif);animation:ux-social-pop .22s ease}
.ux-social-wave-text{font-size:14px;font-weight:700;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ux-social-wave-back{border:none;cursor:pointer;flex:none;border-radius:999px;padding:8px 15px;
  font-size:13.5px;font-weight:900;font-family:inherit;background:var(--gold,#e9c46a);color:var(--teal,#173f35)}
.ux-social-wave-dismiss{border:none;cursor:pointer;flex:none;background:transparent;color:#fff7ea;
  font-size:15px;padding:6px 8px;border-radius:999px}
@media (prefers-reduced-motion:reduce){.ux-social-card,.ux-social-wave-prompt{animation:none}
  .ux-social-btn,.ux-social-chip{transition:none}}
/* ---- wave100 E17-E20 ---- */
body #people-panel{width:min(348px,calc(100vw - 24px));max-height:min(88dvh,760px)}
body #people-panel .panel-hint{display:none}
body #people-list{flex:1 1 auto;min-height:196px}
body .ux-social-section{max-height:40%;flex:0 1 auto}
.ux-social-presence{padding:2px 12px 10px;font-family:var(--font,system-ui,sans-serif);flex:none}
.ux-social-me{display:flex;align-items:center;gap:11px;padding:11px 13px;border-radius:17px;color:#fff7ea;
  background:linear-gradient(135deg,#123129,#1f5c4d 75%,#2a9d8f);box-shadow:0 10px 24px rgba(20,40,32,.28)}
.ux-social-me-disc{flex:none;width:44px;height:44px;border-radius:50%;display:grid;place-items:center;
  background:var(--gold,#e9c46a);color:#4a3510;font-size:19px;font-weight:900;border:2.5px solid rgba(255,247,234,.8)}
.ux-social-me-text{flex:1;min-width:0;line-height:1.3}
.ux-social-me-text b{display:block;font-size:15.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ux-social-me-text span{display:block;font-size:12px;opacity:.85;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ux-social-status-chips{display:flex;gap:6px;margin-top:9px}
.ux-social-status-chips button{flex:1;min-height:40px;padding:7px 4px;border-radius:999px;border:2px solid rgba(23,63,53,.16);
  background:rgba(255,255,255,.7);color:var(--teal,#173f35);font:inherit;font-size:12.5px;font-weight:900;cursor:pointer}
.ux-social-status-chips button[aria-pressed="true"]{background:var(--teal,#173f35);color:#fff7ea;border-color:var(--teal,#173f35)}
.ux-social-summary{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px;font-size:12px;font-weight:900;color:var(--teal,#173f35)}
.ux-social-summary span{padding:5px 11px;border-radius:999px;background:#e2f2ec;border:1.5px solid rgba(42,157,143,.4)}
.ux-social-filter{margin-top:9px}
.ux-social-filter input{width:100%;box-sizing:border-box;min-height:46px;padding:10px 15px;border-radius:999px;
  border:2px solid #e3d5ba;background:#fffdf7;font:inherit;font-size:14.5px;outline:none}
.ux-social-filter input:focus{border-color:var(--mint,#2a9d8f);box-shadow:0 0 0 4px rgba(42,157,143,.18)}
.ux-social-no-match{margin:8px 2px 0;font-size:13px;font-weight:700;color:var(--ink-soft,#5a6b63)}
#people-list li{flex-wrap:wrap;row-gap:7px}
#people-list .p-name{min-width:96px}
#people-list .p-actions{flex-basis:100%;display:flex;gap:6px}
body #people-list .p-actions button{flex:1;width:auto;height:40px;min-height:40px;border-radius:999px;
  display:inline-flex;align-items:center;justify-content:center;gap:5px;font-size:13px;font-weight:900;
  color:var(--teal,#173f35);background:rgba(23,63,53,.09);border:1.5px solid rgba(23,63,53,.13)}
body #people-list .p-actions button:hover{background:rgba(42,157,143,.24)}
.ux-social-settings-row{display:flex;align-items:center;gap:11px;width:100%;margin-top:12px;padding:12px 14px;
  border-radius:16px;border:2px solid rgba(23,63,53,.16);background:rgba(255,255,255,.72);cursor:pointer;
  font:inherit;text-align:start;color:var(--teal,#173f35)}
.ux-social-settings-row:hover{border-color:var(--mint,#2a9d8f);background:#e2f2ec}
.ux-social-settings-row .ux-social-gear{flex:none;width:40px;height:40px;border-radius:13px;display:grid;
  place-items:center;background:var(--teal,#173f35);color:#fff7ea;font-size:19px}
.ux-social-settings-row b{display:block;font-size:14.5px}
.ux-social-settings-row span span{display:block;font-size:12px;color:var(--ink-soft,#5a6b63);font-weight:700}
.ux-social-settings-btn{position:relative}
@media(max-width:760px){
  body #people-panel{width:auto;max-height:calc(100dvh - 76px)}
  .ux-social-filter input{font-size:16px}
}`;
    document.head.appendChild(style);
  });

  // ---------- session state (50) ----------
  const session = { startedAt: now(), joined: false, met: new Map(), messages: 0, wavesSent: 0, wavesGot: 0 };
  function noteMet(peer) {
    if (!peer || peer.name == null) return;
    const name = str(peer.name, 24).trim();
    if (name && name !== myName()) session.met.set(name, true);
  }

  // ---------- 49: recent teammates + last office ----------
  const RECENT_KEY = "nestwork-ux-social-recent";
  const OFFICES_KEY = "nestwork-ux-social-offices";
  let recent = Array.isArray(store(RECENT_KEY)) ? store(RECENT_KEY) : [];
  let offices = Array.isArray(store(OFFICES_KEY)) ? store(OFFICES_KEY) : [];
  function rememberTeammate(peer) {
    if (!peer || peer.name == null) return;
    const name = str(peer.name, 24).trim();
    if (!name || name === myName()) return;
    recent = recent.filter((r) => r && r.name !== name);
    recent.unshift({ name, title: str(peer.title, 32), room: myRoom(), at: now() });
    recent = recent.slice(0, 12);
    store(RECENT_KEY, recent);
  }
  function rememberOffice() {
    const room = myRoom();
    offices = offices.filter((o) => o && o.room !== room);
    offices.unshift({ room, at: now() });
    offices = offices.slice(0, 5);
    store(OFFICES_KEY, offices);
  }
  const previousOffice = () => offices.find((o) => o && o.room && o.room !== myRoom()) || null;
  const officeLabel = (room) => (room === "main" ? "the public office" : "office " + room);
  function goToOffice(room) {
    safe(() => {
      const url = new URL(location.href);
      url.searchParams.delete("name"); url.searchParams.delete("avatar");
      url.searchParams.delete("room"); // one shared room for everyone
      url.searchParams.set("auto", "1"); // rejoin at once under the saved name
      location.href = url.toString();
    });
  }

  // ---------- sync channels: ux-wave (47) + ux-beacon (48) ----------
  // Server keeps last state per channel, so each send carries the merged map
  // and receivers union-merge; entries expire by timestamp.
  function sendSync(channel, data) { safe(() => { if (typeof net.sync === "function") net.sync(channel, data); }); }

  const waves = new Map();      // waveId -> {from, fromName, to, at, back}
  const seenWaves = new Set();
  const waveCooldown = new Map();
  function pruneWaves() {
    const cutoff = now() - 45000;
    for (const [id, w] of waves) if (!w || w.at < cutoff) waves.delete(id);
    while (waves.size > 20) waves.delete(waves.keys().next().value);
  }
  function sendWave(toPeer, isBack) {
    const me = myId();
    if (!toPeer || toPeer.id == null) return;
    const to = String(toPeer.id);
    if (now() - (waveCooldown.get(to) || 0) < 4000) { toast("Give them a second to wave back."); return; }
    waveCooldown.set(to, now());
    const id = (me || "me") + "-" + now().toString(36) + "-" + Math.random().toString(36).slice(2, 7);
    waves.set(id, { from: me, fromName: myName(), to, at: now(), back: !!isBack });
    seenWaves.add(id);
    pruneWaves();
    sendSync("ux-wave", { v: 1, waves: Object.fromEntries(waves) });
    safe(() => ctx.emote && ctx.emote(2)); // wave animation
    session.wavesSent += 1;
    if (!isBack) toast("You waved at " + str(toPeer.name || "your teammate", 24) + ".");
    decoratePeople();
  }
  let wavePromptEl = null, wavePromptTimer = null;
  function showWavePrompt(wave) {
    safe(() => {
      if (wavePromptEl) wavePromptEl.remove();
      clearTimeout(wavePromptTimer);
      const fromName = str(wave.fromName || "A teammate", 24);
      const box = el("div", "ux-social-wave-prompt");
      box.setAttribute("role", "status");
      box.appendChild(el("span", "ux-social-wave-text", "\u{1F44B} " + fromName + " waved at you"));
      const back = el("button", "ux-social-wave-back", "Wave back");
      back.type = "button";
      back.addEventListener("click", () => {
        const peer = peers().find((p) => String(p.id) === String(wave.from)) || { id: wave.from, name: fromName };
        sendWave(peer, true);
        toast("You waved back at " + fromName + ".");
        box.remove(); if (wavePromptEl === box) wavePromptEl = null;
      });
      const dismiss = el("button", "ux-social-wave-dismiss", "\u2715");
      dismiss.type = "button";
      dismiss.setAttribute("aria-label", "Dismiss");
      dismiss.addEventListener("click", () => { box.remove(); if (wavePromptEl === box) wavePromptEl = null; });
      box.append(back, dismiss);
      document.body.appendChild(box);
      wavePromptEl = box;
      wavePromptTimer = setTimeout(() => { box.remove(); if (wavePromptEl === box) wavePromptEl = null; }, 14000);
    });
  }
  function applyWaves(data) {
    if (!data || typeof data !== "object" || !data.waves || typeof data.waves !== "object") return;
    const me = myId();
    for (const [id, raw] of Object.entries(data.waves).slice(0, 40)) {
      if (!raw || typeof raw !== "object") continue;
      const at = Number(raw.at);
      if (!Number.isFinite(at) || at < now() - 45000 || at > now() + 60000) continue;
      const wave = { from: raw.from == null ? null : str(raw.from, 64), fromName: str(raw.fromName, 24),
        to: raw.to == null ? null : str(raw.to, 64), at, back: !!raw.back };
      if (!waves.has(id)) waves.set(id, wave);
      if (seenWaves.has(id)) continue;
      seenWaves.add(id);
      if (me == null || wave.to !== me || wave.from === me) continue;
      if (now() - at > 20000) continue; // stale wave from before we joined
      session.wavesGot += 1;
      if (wave.back) toast("\u{1F44B} " + (wave.fromName || "Your teammate") + " waved back!");
      else showWavePrompt(wave);
    }
    pruneWaves();
  }

  const BEACONS = {
    help: { icon: "\u{1F64B}", chip: "Needs help", plate: "Looking for help" },
    coffee: { icon: "\u2615", chip: "Coffee chat", plate: "Up for coffee" },
    focus: { icon: "\u{1F3AF}", chip: "Focus buddy", plate: "Focus buddy?" },
  };
  const BEACON_MS = 15 * 60000;
  const beacons = new Map(); // peerId -> {kind|null (tombstone), name, at, until}
  function activeBeacon(id) {
    const b = id == null ? null : beacons.get(String(id));
    return b && b.kind && BEACONS[b.kind] && b.until > now() ? b : null;
  }
  function pruneBeacons() {
    for (const [id, b] of beacons) {
      if (!b || (b.until <= now() && b.at < now() - BEACON_MS)) beacons.delete(id);
    }
    while (beacons.size > 64) beacons.delete(beacons.keys().next().value);
  }
  function publishBeacon(kind) {
    const me = myId();
    if (me == null) { toast("Still connecting - try again in a moment."); return; }
    beacons.set(me, { kind: kind || null, name: myName(), at: now(), until: kind ? now() + BEACON_MS : now() });
    pruneBeacons();
    sendSync("ux-beacon", { v: 1, beacons: Object.fromEntries(beacons) });
    renderSection(); decoratePeople(); syncNameplates();
  }
  function applyBeacons(data) {
    if (!data || typeof data !== "object" || !data.beacons || typeof data.beacons !== "object") return;
    let changed = false;
    for (const [id, raw] of Object.entries(data.beacons).slice(0, 80)) {
      if (!raw || typeof raw !== "object") continue;
      const at = Number(raw.at), until = Number(raw.until);
      if (!Number.isFinite(at) || at > now() + 60000) continue;
      const kind = raw.kind && BEACONS[raw.kind] ? raw.kind : null;
      if (kind && (!Number.isFinite(until) || until > now() + 2 * 3600000)) continue;
      const prev = beacons.get(id);
      if (prev && prev.at >= at) continue;
      beacons.set(id, { kind, name: str(raw.name, 24), at, until: kind ? until : at });
      changed = true;
    }
    pruneBeacons();
    if (changed) { renderSection(); decoratePeople(); syncNameplates(); }
  }
  on("sync", (msg) => safe(() => {
    if (!msg) return;
    if (msg.channel === "ux-wave") applyWaves(msg.data);
    else if (msg.channel === "ux-beacon") applyBeacons(msg.data);
    else if (msg.channel === "*" && msg.data) { applyWaves(msg.data["ux-wave"]); applyBeacons(msg.data["ux-beacon"]); }
  }));

  // ---------- wave100 E17-E20: presence header, filter, settings, me card ----------
  let presenceEl = null, summaryEl = null, meNameEl = null, meSubEl = null, meDiscEl = null;
  let statusChipEls = [], filterInput = null, noMatchEl = null;
  const STATUS_LABELS = ["🟢 Available", "🎯 Focused", "🔴 Busy"];
  function openSettings() {
    safe(() => {
      const dockBtn = document.querySelector('[data-dock="settings"]') || document.querySelector(".hs-fab");
      if (dockBtn) { dockBtn.click(); return; }
      // Fallback: surface the dock so the gear is one tap away.
      const dock = $("dock");
      if (dock) { dock.scrollIntoView({ block: "nearest" }); dock.classList.add("ux-social-dock-flash"); }
    });
  }
  function applyFilter() {
    safe(() => {
      const q = (filterInput?.value || "").trim().toLowerCase();
      const list = $("people-list");
      if (!list) return;
      let shown = 0;
      for (const row of list.children) {
        const match = !q || row.textContent.toLowerCase().includes(q);
        row.style.display = match ? "" : "none";
        if (match) shown++;
      }
      if (noMatchEl) {
        noMatchEl.hidden = shown > 0;
        noMatchEl.textContent = q ? `No one matches “${filterInput.value.trim()}”.` : "";
      }
    });
  }
  function renderPresence() {
    safe(() => {
      if (!presenceEl) return;
      const all = peers();
      let near = [];
      try { near = ctx.nearIds ? ctx.nearIds() : []; } catch (_) { near = []; }
      const available = all.filter((p) => (p.status | 0) === 0).length;
      const summary = `👥 ${all.length + 1} here · 🎧 ${near.length} nearby · 🟢 ${available + ((S.status | 0) === 0 ? 1 : 0)} available`;
      if (summaryEl && summaryEl.firstChild?.textContent !== summary)
        summaryEl.replaceChildren(el("span", null, summary));
      const name = myName();
      if (meNameEl) meNameEl.textContent = name + " (you)";
      if (meDiscEl) meDiscEl.textContent = (name[0] || "?").toUpperCase();
      if (meSubEl) meSubEl.textContent = (S.title || safeMe()?.title || "In the office") +
        " · " + STATUS_LABELS[S.status | 0].replace(/^\S+\s/, "");
      statusChipEls.forEach((chip, i) =>
        chip.setAttribute("aria-pressed", String((S.status | 0) === i)));
    });
  }
  function buildPresence() {
    const panel = $("people-panel");
    if (!panel || presenceEl) return;
    presenceEl = el("div", "ux-social-presence");
    const me = el("div", "ux-social-me");
    meDiscEl = el("span", "ux-social-me-disc", "?");
    meDiscEl.setAttribute("aria-hidden", "true");
    const meText = el("span", "ux-social-me-text");
    meNameEl = el("b", null, "You");
    meSubEl = el("span", null, "In the office");
    meText.append(meNameEl, meSubEl);
    me.append(meDiscEl, meText);
    const chips = el("div", "ux-social-status-chips");
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", "Your status");
    statusChipEls = STATUS_LABELS.map((label, i) => {
      const chip = el("button", null, label);
      chip.type = "button";
      chip.setAttribute("aria-pressed", "false");
      chip.addEventListener("click", () => safe(() => {
        document.querySelector(`#status-menu button[data-status="${i}"]`)?.click();
        setTimeout(renderPresence, 60);
      }));
      chips.appendChild(chip);
      return chip;
    });
    summaryEl = el("div", "ux-social-summary");
    summaryEl.setAttribute("role", "status");
    const filter = el("div", "ux-social-filter");
    filterInput = el("input");
    filterInput.type = "search";
    filterInput.placeholder = "🔍 Find a teammate…";
    filterInput.setAttribute("aria-label", "Find a teammate");
    filterInput.autocomplete = "off";
    filterInput.addEventListener("input", applyFilter);
    filter.appendChild(filterInput);
    noMatchEl = el("p", "ux-social-no-match");
    noMatchEl.hidden = true;
    presenceEl.append(me, chips, summaryEl, filter, noMatchEl);
    const hint = panel.querySelector(".panel-hint");
    if (hint) hint.after(presenceEl);
    else panel.querySelector(".panel-head")?.after(presenceEl);
    // E19: gear entry in the top bar too (settings was dock-only, easy to miss).
    const topEnd = document.querySelector("#topbar .top-end");
    if (false && topEnd && !topEnd.querySelector(".ux-social-settings-btn")) { // duplicate gear removed; dock Settings remains
      const gear = el("button", "icon-btn ux-social-settings-btn", "⚙️");
      gear.type = "button";
      gear.title = "Settings";
      gear.setAttribute("aria-label", "Settings");
      gear.addEventListener("click", openSettings);
      const exit = $("exit-btn");
      if (exit) exit.before(gear); else topEnd.appendChild(gear);
    }
    renderPresence();
  }

  // ---------- people panel: section (48/49/46) + row decoration (47/48) ----------
  let sectionEl = null, beaconNoteEl = null, chipEls = {}, recentEl = null, returnEl = null;
  function buildSection() {
    const panel = $("people-panel");
    if (!panel) return;
    buildPresence();
    if (sectionEl) return;
    sectionEl = el("div", "ux-social-section");
    sectionEl.appendChild(el("p", "ux-social-section-title", "Looking for"));
    const chips = el("div", "ux-social-chips");
    for (const [kind, def] of Object.entries(BEACONS)) {
      const chip = el("button", "ux-social-chip", def.icon + " " + def.chip);
      chip.type = "button";
      chip.setAttribute("aria-pressed", "false");
      chip.addEventListener("click", () => {
        const mine = activeBeacon(myId());
        if (mine && mine.kind === kind) { publishBeacon(null); toast("Beacon off."); }
        else { publishBeacon(kind); toast("Beacon on: " + def.plate.toLowerCase() + " (15 min)."); }
      });
      chipEls[kind] = chip;
      chips.appendChild(chip);
    }
    sectionEl.appendChild(chips);
    beaconNoteEl = el("p", "ux-social-beacon-note", "Show a badge on your nameplate so teammates can find you. It turns itself off after 15 minutes.");
    sectionEl.appendChild(beaconNoteEl);
    const invite = el("button", "ux-social-invite-btn", "\u{1F517} Invite teammates");
    invite.type = "button";
    invite.addEventListener("click", openInviteSheet);
    sectionEl.appendChild(invite);
    sectionEl.appendChild(el("p", "ux-social-section-title", "Recent teammates"));
    recentEl = el("div");
    sectionEl.appendChild(recentEl);
    returnEl = el("div");
    sectionEl.appendChild(returnEl);
    // wave100 E19: clear Settings entry at the foot of the people panel.
    const settingsRow = el("button", "ux-social-settings-row");
    settingsRow.type = "button";
    const settingsText = el("span");
    settingsText.append(el("b", null, "Settings"),
      el("span", null, "Theme, sound, camera and accessibility"));
    settingsRow.append(el("span", "ux-social-gear", "⚙️"), settingsText);
    settingsRow.addEventListener("click", openSettings);
    sectionEl.appendChild(settingsRow);
    panel.appendChild(sectionEl);
    renderSection();
  }
  function renderSection() {
    safe(() => {
      buildPresence();
      renderPresence();
      if (!sectionEl) { buildSection(); if (!sectionEl) return; }
      const mine = activeBeacon(myId());
      for (const [kind, chip] of Object.entries(chipEls)) {
        const onState = !!mine && mine.kind === kind;
        chip.classList.toggle("ux-social-chip-on", onState);
        chip.setAttribute("aria-pressed", onState ? "true" : "false");
      }
      if (beaconNoteEl) {
        beaconNoteEl.textContent = mine
          ? BEACONS[mine.kind].icon + " " + BEACONS[mine.kind].plate + " - on for " +
            Math.max(1, Math.ceil((mine.until - now()) / 60000)) + " more min. Tap again to turn off."
          : "Show a badge on your nameplate so teammates can find you. It turns itself off after 15 minutes.";
      }
      if (recentEl) {
        recentEl.innerHTML = "";
        const hereNames = new Set(peers().map((p) => str(p.name, 24)));
        const shown = recent.slice(0, 5);
        if (!shown.length) {
          recentEl.appendChild(el("p", "ux-social-empty", "Teammates you meet will show up here for a quick hello next time."));
        }
        for (const r of shown) {
          const row = el("button", "ux-social-recent-row");
          row.type = "button";
          row.appendChild(el("span", "ux-social-recent-name", r.name));
          if (hereNames.has(r.name)) row.appendChild(el("span", "ux-social-here", "Here now"));
          else row.appendChild(el("span", "ux-social-recent-meta",
            relTime(r.at) + (r.room && r.room !== myRoom() ? " \u00B7 " + officeLabel(r.room) : "")));
          row.title = hereNames.has(r.name) ? r.name + " is here now"
            : r.room && r.room !== myRoom() ? "Go to " + officeLabel(r.room) : "Last seen " + relTime(r.at);
          row.addEventListener("click", () => {
            if (hereNames.has(r.name)) toast(r.name + " is in this office right now.");
            else if (r.room && r.room !== myRoom()) goToOffice(r.room);
            else toast("You last saw " + r.name + " " + relTime(r.at) + ".");
          });
          recentEl.appendChild(row);
        }
      }
      if (returnEl) {
        returnEl.innerHTML = "";
        const prev = previousOffice();
        if (prev) {
          const btn = el("button", "ux-social-return-btn",
            "\u21A9 Back to " + officeLabel(prev.room) + " (" + relTime(prev.at) + ")");
          btn.type = "button";
          btn.addEventListener("click", () => goToOffice(prev.room));
          returnEl.appendChild(btn);
        }
      }
    });
  }
  // Rows are rebuilt by the app; re-decorate after each rebuild. Row order is
  // me first, then peers sorted by name (same sort as the app).
  function decoratePeople() {
    safe(() => {
      const list = $("people-list");
      if (!list) return;
      const sorted = peers().slice().sort((a, b) => str(a.name, 24).localeCompare(str(b.name, 24)));
      const rows = [...list.children];
      rows.forEach((row, i) => {
        const isMe = row.classList.contains("me") || i === 0;
        const peer = isMe ? null : sorted[i - 1];
        const id = isMe ? myId() : peer && peer.id != null ? String(peer.id) : null;
        const beacon = activeBeacon(id);
        let chip = row.querySelector(":scope > .ux-social-beacon-chip");
        if (beacon) {
          if (!chip) { chip = el("span", "ux-social-beacon-chip"); row.appendChild(chip); }
          const label = BEACONS[beacon.kind].icon + " " + BEACONS[beacon.kind].chip;
          if (chip.textContent !== label) chip.textContent = label;
          chip.title = BEACONS[beacon.kind].plate;
        } else if (chip) chip.remove();
        if (isMe || !peer) return;
        const actions = row.querySelector(".p-actions");
        if (!actions) return;
        // wave100 E18: label the icon-only row actions (Find/Follow/Knock).
        for (const b of actions.querySelectorAll("button:not(.ux-social-wave-btn)")) {
          if (b.querySelector(".ux-social-act-label")) continue;
          const word = (b.title || "").split(" ")[0];
          if (["Find", "Follow", "Knock"].includes(word))
            b.appendChild(el("span", "ux-social-act-label", word));
        }
        if (actions.querySelector(".ux-social-wave-btn")) return;
        const btn = el("button", "ux-social-wave-btn", "\u{1F44B}");
        btn.type = "button";
        btn.appendChild(el("span", "ux-social-act-label", "Wave"));
        btn.title = "Wave at " + str(peer.name, 24);
        btn.setAttribute("aria-label", "Wave at " + str(peer.name, 24));
        btn.addEventListener("click", (e) => { e.stopPropagation(); sendWave(peer, false); });
        actions.appendChild(btn);
      });
      applyFilter();
      renderPresence();
    });
  }
  safe(() => {
    const list = $("people-list");
    if (list && typeof MutationObserver === "function") {
      new MutationObserver(() => decoratePeople()).observe(list, { childList: true });
    }
  });

  // Beacon badge on nameplates: labels carry no peer id, so match by the
  // name text node inside .nametag (the "me" label is classed).
  function syncNameplates() {
    safe(() => {
      const labels = $("labels");
      if (!labels) return;
      const byName = new Map();
      for (const p of peers()) {
        const b = activeBeacon(p.id);
        if (b) byName.set(str(p.name, 24), b);
      }
      const mine = activeBeacon(myId());
      for (const label of labels.children) {
        let beacon = null;
        if (label.classList.contains("me")) beacon = mine;
        else {
          const tag = label.querySelector(".nametag");
          let name = "";
          if (tag) for (const node of tag.childNodes) {
            if (node.nodeType === 3 && node.textContent.trim()) { name = node.textContent.trim(); break; }
          }
          beacon = byName.get(name) || null;
        }
        let badge = label.querySelector(":scope > .ux-social-nameplate-beacon");
        if (beacon) {
          if (!badge) {
            badge = el("span", "ux-social-nameplate-beacon");
            const tag = label.querySelector(".nametag");
            if (tag) label.insertBefore(badge, tag); else label.appendChild(badge);
          }
          const text = BEACONS[beacon.kind].icon + " " + BEACONS[beacon.kind].plate;
          if (badge.textContent !== text) badge.textContent = text;
        } else if (badge) badge.remove();
      }
    });
  }

  // ---------- modal helper (46/50) ----------
  let openOverlay = null;
  function showModal(card, onClose) {
    closeModal();
    const overlay = el("div", "ux-social-overlay");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.appendChild(card);
    overlay.addEventListener("pointerdown", (e) => { if (e.target === overlay) closeModal(); });
    const onKey = (e) => { if (e.key === "Escape") closeModal(); };
    document.addEventListener("keydown", onKey, true);
    overlay._uxCleanup = () => { document.removeEventListener("keydown", onKey, true); if (onClose) safe(onClose); };
    document.body.appendChild(overlay);
    openOverlay = overlay;
    safe(() => card.querySelector("button")?.focus());
    return overlay;
  }
  function closeModal() {
    if (!openOverlay) return;
    const overlay = openOverlay;
    openOverlay = null;
    safe(() => overlay._uxCleanup && overlay._uxCleanup());
    overlay.remove();
  }

  // ---------- 46: invite share sheet ----------
  function inviteUrl() {
    const url = new URL(location.href);
    url.searchParams.delete("auto"); url.searchParams.delete("name"); url.searchParams.delete("avatar");
    url.searchParams.delete("room"); // invite always points at the one shared room
    return url.toString();
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) {}
    try {
      const ta = el("textarea");
      ta.value = text;
      ta.style.cssText = "position:fixed;opacity:0;pointer-events:none";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return !!ok;
    } catch (_) { return false; }
  }
  function openInviteSheet() {
    safe(() => {
      const room = myRoom();
      const url = inviteUrl();
      const count = peers().length + 1;
      const card = el("div", "ux-social-card");
      card.appendChild(el("h2", null, "Invite teammates"));
      card.appendChild(el("p", "ux-social-sub", "Anyone with the link can join with just a name - no account needed."));
      const preview = el("div", "ux-social-preview");
      const brand = el("div", "ux-social-preview-brand");
      brand.append(el("span", "ux-social-dot ux-social-dot-a"), el("span", "ux-social-dot ux-social-dot-b"),
        el("span", null, "Nestwork"));
      preview.appendChild(brand);
      preview.appendChild(el("div", "ux-social-preview-office",
        room === "main" ? "Public office" : "Office " + room));
      preview.appendChild(el("div", "ux-social-preview-meta",
        myName() + " invited you \u00B7 " + count + (count === 1 ? " person" : " people") + " inside now" +
        (room === "main" ? "" : " \u00B7 code: " + room)));
      preview.appendChild(el("div", "ux-social-preview-link", url));
      card.appendChild(preview);
      const status = el("p", "ux-social-status");
      status.setAttribute("aria-live", "polite");
      const actions = el("div", "ux-social-actions");
      const flashCopied = (btn, label) => {
        const original = btn.textContent;
        btn.textContent = "\u2713 Copied!";
        btn.classList.add("ux-social-btn-copied");
        status.textContent = label;
        setTimeout(() => { btn.textContent = original; btn.classList.remove("ux-social-btn-copied"); }, 2200);
      };
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        const shareBtn = el("button", "ux-social-btn ux-social-btn-primary", "\u{1F4E4} Share invite");
        shareBtn.type = "button";
        shareBtn.addEventListener("click", async () => {
          try {
            await navigator.share({
              title: "Join me in Nestwork",
              text: myName() + " invited you to " + officeLabel(room) + " in Nestwork. Pick a name and come in!",
              url,
            });
            status.textContent = "Invite shared. See you inside!";
          } catch (err) {
            if (!err || err.name !== "AbortError") status.textContent = "Sharing did not work here - copy the link instead.";
          }
        });
        actions.appendChild(shareBtn);
      }
      const copyBtn = el("button", "ux-social-btn" + (navigator.share ? "" : " ux-social-btn-primary"),
        "\u{1F517} Copy invite link");
      copyBtn.type = "button";
      copyBtn.addEventListener("click", async () => {
        if (await copyText(url)) { flashCopied(copyBtn, "Link copied - paste it anywhere to invite."); toast("Invite link copied."); }
        else status.textContent = "Copy failed - long-press the link above to copy it manually.";
      });
      actions.appendChild(copyBtn);
      const closeBtn = el("button", "ux-social-btn ux-social-btn-quiet", "Close");
      closeBtn.type = "button";
      closeBtn.addEventListener("click", closeModal);
      actions.appendChild(closeBtn);
      card.append(actions, status);
      showModal(card);
    });
  }
  // Replace the topbar button's plain copy with the share sheet.
  safe(() => document.addEventListener("click", (e) => {
    if (e.target && e.target.closest && e.target.closest("#invite-btn")) {
      e.preventDefault(); e.stopPropagation();
      openInviteSheet();
    }
  }, true));

  // ---------- 50: session recap on leave ----------
  function actuallyLeave() {
    safe(() => { if (activeBeacon(myId())) publishBeacon(null); });
    safe(() => ctx.rtc && ctx.rtc.stopAll && ctx.rtc.stopAll());
    safe(() => net.close && net.close());
    safe(() => {
      const url = new URL(location.href);
      url.searchParams.delete("auto"); url.searchParams.delete("name"); url.searchParams.delete("avatar");
      location.href = url.toString();
    });
  }
  function openRecap() {
    safe(() => {
      for (const p of peers()) { noteMet(p); rememberTeammate(p); }
      const card = el("div", "ux-social-card");
      card.appendChild(el("h2", null, "See you soon, " + myName() + "! \u{1F44B}"));
      card.appendChild(el("p", "ux-social-sub", "Here is your little Nestwork session in " + officeLabel(myRoom()) + ":"));
      const stats = el("div", "ux-social-stats");
      const stat = (num, label) => {
        const box = el("div", "ux-social-stat");
        box.append(el("span", "ux-social-stat-num", num), el("span", "ux-social-stat-label", label));
        return box;
      };
      stats.append(
        stat(now() - session.startedAt < 60000 ? "<1 min"
          : fmtDuration(now() - session.startedAt).replace(" minutes", " min").replace(" minute", " min"), "in the office"),
        stat(String(session.met.size), session.met.size === 1 ? "teammate met" : "teammates met"),
        stat(String(session.messages), session.messages === 1 ? "message sent" : "messages sent"),
      );
      card.appendChild(stats);
      if (session.met.size) {
        const met = el("div", "ux-social-met");
        for (const name of [...session.met.keys()].slice(0, 12)) met.appendChild(el("span", "ux-social-met-chip", name));
        if (session.met.size > 12) met.appendChild(el("span", "ux-social-met-chip", "+" + (session.met.size - 12) + " more"));
        card.appendChild(met);
      }
      if (session.wavesSent || session.wavesGot) {
        card.appendChild(el("p", "ux-social-sub",
          "\u{1F44B} Waves: " + session.wavesSent + " sent, " + session.wavesGot + " received."));
      }
      const actions = el("div", "ux-social-actions");
      const stay = el("button", "ux-social-btn ux-social-btn-primary", "Stay a bit longer");
      stay.type = "button";
      stay.addEventListener("click", closeModal);
      const leave = el("button", "ux-social-btn ux-social-btn-leave", "Leave the office");
      leave.type = "button";
      leave.addEventListener("click", actuallyLeave);
      actions.append(stay, leave);
      card.appendChild(actions);
      showModal(card);
    });
  }
  safe(() => document.addEventListener("click", (e) => {
    if (e.target && e.target.closest && e.target.closest("#exit-btn")) {
      e.preventDefault(); e.stopPropagation();
      openRecap();
    }
  }, true));

  // ---------- session tracking ----------
  let pendingEcho = { text: "", at: 0 };
  safe(() => document.addEventListener("submit", (e) => {
    if (!e.target || e.target.id !== "chat-form") return;
    const input = $("chat-input");
    const text = input ? str(input.value, 500).trim() : "";
    if (!text) return;
    if (S.chatTab === "dm" && S.dmTarget == null) return; // app will refuse it
    session.messages += 1;
    pendingEcho = { text, at: now() };
  }, true));
  on("chat", (msg) => safe(() => {
    if (!msg) return;
    const mine = msg.from != null && myId() != null && String(msg.from) === myId();
    if (!mine) return;
    // Messages typed in the form were already counted on submit; only count
    // echoes of messages sent some other way (quick replies, modules).
    if (str(msg.text, 500).trim() === pendingEcho.text && now() - pendingEcho.at < 4000) return;
    session.messages += 1;
  }));
  on("join", (msg) => safe(() => {
    if (!session.joined) { session.joined = true; session.startedAt = now(); }
    rememberOffice();
    for (const p of peers()) { noteMet(p); rememberTeammate(p); }
    if (msg && msg.sync) { applyWaves(msg.sync["ux-wave"]); applyBeacons(msg.sync["ux-beacon"]); }
    buildSection(); renderSection(); decoratePeople(); syncNameplates();
  }));
  on("peer-join", (peer) => safe(() => {
    noteMet(peer); rememberTeammate(peer);
    renderSection(); decoratePeople();
  }));
  on("peer-leave", (msg) => safe(() => {
    const peer = peers().find((p) => String(p.id) === String(msg && msg.id));
    if (peer) rememberTeammate(peer);
    if (msg && msg.id != null) beacons.delete(String(msg.id));
    renderSection(); decoratePeople(); syncNameplates();
  }));

  // Beacon expiry + countdown + nameplate badges, once a second.
  safe(() => setInterval(() => {
    safe(() => {
      const mine = activeBeacon(myId());
      const rawMine = myId() == null ? null : beacons.get(myId());
      if (!mine && rawMine && rawMine.kind && rawMine.until <= now()) {
        publishBeacon(null);
        toast("Your beacon turned itself off.");
        return;
      }
      pruneBeacons();
      if (mine && beaconNoteEl && sectionEl && !$("people-panel")?.hidden) renderSection();
      syncNameplates();
    });
  }, 1000));

  // Init may run after joining (module loader) or before welcome arrives.
  safe(() => {
    buildSection();
    decoratePeople();
    if (S.joined) {
      session.joined = true;
      rememberOffice();
      for (const p of peers()) { noteMet(p); rememberTeammate(p); }
      const sync = S.syncState || {};
      applyWaves(sync["ux-wave"]); applyBeacons(sync["ux-beacon"]);
      renderSection();
    }
  });

  return { openInviteSheet, openRecap, sendWave, publishBeacon };
}
