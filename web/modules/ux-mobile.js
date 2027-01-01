// Nestwork UX 26-30: mobile and touch.
// 26 Collapsible tool dock (remembered), 27 joystick dead zone + haptics,
// 28 edge swipe for chat + pull-down to close panels,
// 29 safe-area aware compact landscape layout,
// 30 double-tap to walk there, long-press to ping a spot (sync "ux-ping").
// Everything is gated to small / coarse-pointer screens; desktop is untouched.

const MQ_SMALL = "(max-width: 760px), (max-height: 500px) and (pointer: coarse)";
const MQ_LANDSCAPE = "(orientation: landscape) and (max-height: 500px) and (pointer: coarse)";
const DOCK_KEY = "nestwork-ux-mobile-dock";
const HINT_KEY = "nestwork-ux-mobile-hint";
const DEAD_ZONE = 0.32; // fraction of joystick radius pinned to centre

const CSS = `
.ux-mobile-dock-toggle{display:none}
.ux-mobile-edge-hint{display:none}
.ux-mobile-joy-ring{display:none}
.ux-mobile-marker{position:fixed;z-index:44;pointer-events:none;transform:translate(-50%,-50%)}
.ux-mobile-marker i{display:block;border-radius:50%;border:3px solid var(--gold,#e9c46a);
  width:14px;height:14px;margin:0 auto;animation:ux-mobile-ping 1.1s ease-out 3}
.ux-mobile-marker b{display:block;margin-top:3px;padding:2px 9px;border-radius:999px;
  background:rgba(23,42,36,.85);color:#fff7ea;font-size:11.5px;font-weight:800;white-space:nowrap}
.ux-mobile-marker.ux-mobile-walk i{border-color:var(--mint,#2a9d8f);animation-iteration-count:1}
@keyframes ux-mobile-ping{0%{transform:scale(.4);opacity:1}70%{transform:scale(2.6);opacity:.25}100%{transform:scale(3.1);opacity:0}}
@media ${MQ_SMALL}{
  /* 26: collapsible dock */
  .ux-mobile-dock-toggle{display:grid;place-items:center;position:relative;flex:none;
    width:40px;height:40px;border-radius:15px;background:var(--glass-dark,#173f35);
    color:#fff7ea;font-size:17px;box-shadow:var(--shadow,0 10px 34px rgba(20,40,32,.28))}
  .ux-mobile-dock-toggle .ux-mobile-dock-count{position:absolute;top:-5px;inset-inline-end:-5px;
    min-width:18px;height:18px;padding:0 4px;border-radius:999px;background:var(--coral,#ef6461);
    color:#fff;font-size:10.5px;font-weight:800;display:grid;place-items:center}
  #dock.ux-mobile-collapsed .dock-btn{display:none}
  /* Dock rail: fills the right edge between topbar and bottom controls and
     scrolls by touch, so every tool is reachable and none slides under
     #controls or off-screen. Visible thin scrollbar = scroll affordance. */
  #dock{top:calc(54px + env(safe-area-inset-top));
    bottom:calc(90px + env(safe-area-inset-bottom));
    inset-inline-end:calc(8px + env(safe-area-inset-right));inset-inline-start:auto;
    width:52px;max-width:52px;max-height:none;height:auto;z-index:24;
    align-items:center;gap:6px;padding:4px 2px;border-radius:18px;
    background:rgba(23,63,53,.32);box-shadow:inset 0 0 0 1px rgba(255,250,240,.25);
    overflow-y:auto;overflow-x:hidden;touch-action:pan-y;
    overscroll-behavior:contain;-webkit-overflow-scrolling:touch;
    scrollbar-width:thin;scrollbar-color:rgba(255,250,240,.75) transparent;
    scroll-padding-top:50px}
  #dock::-webkit-scrollbar{width:4px;display:block}
  #dock::-webkit-scrollbar-thumb{background:rgba(255,250,240,.75);border-radius:999px}
  #dock::-webkit-scrollbar-track{background:transparent}
  #dock.ux-mobile-collapsed{bottom:auto}
  #dock .dock-btn,#dock .ux-mobile-dock-toggle{width:42px;height:42px;flex:none;font-size:18px}
  #dock .ux-mobile-dock-toggle{position:sticky;top:0;z-index:2}
  #dock .dock-label{display:none}
  /* 27: joystick dead-zone ring + engaged glow */
  #joystick{left:calc(16px + env(safe-area-inset-left))}
  .ux-mobile-joy-ring{display:block;position:absolute;left:50%;top:50%;
    width:${Math.round(DEAD_ZONE * 100)}%;height:${Math.round(DEAD_ZONE * 100)}%;
    transform:translate(-50%,-50%);border-radius:50%;pointer-events:none;
    border:2px dashed rgba(255,250,240,.75);background:rgba(23,63,53,.18)}
  #joystick.ux-mobile-joy-live{border-color:var(--gold,#e9c46a);
    box-shadow:0 0 0 4px rgba(233,196,106,.35)}
  #interact-btn{right:calc(18px + env(safe-area-inset-right))}
  /* 28: edge-swipe hint + pull-down grab handles */
  .ux-mobile-edge-hint{display:grid;place-items:center;position:absolute;z-index:19;
    left:0;top:46%;transform:translateY(-50%);width:20px;height:74px;pointer-events:none;
    border-radius:0 12px 12px 0;background:rgba(23,63,53,.55);color:#fff7ea;
    font-size:13px;opacity:.75}
  .ux-mobile-edge-hint.ux-mobile-hidden{display:none}
  #chat-panel.ux-mobile-grab::before,#people-panel.ux-mobile-grab::before,
  #panel-root .module-panel::before{content:"";position:absolute;top:5px;left:50%;
    transform:translateX(-50%);width:44px;height:5px;border-radius:999px;
    background:rgba(23,63,53,.28);pointer-events:none;z-index:2}
  /* 29 (portrait part): safe areas everywhere, no horizontal overflow */
  #topbar{padding-left:calc(12px + env(safe-area-inset-left));
    padding-right:calc(12px + env(safe-area-inset-right))}
  #controls{max-width:calc(100vw - env(safe-area-inset-left) - env(safe-area-inset-right) - 12px);
    overflow-x:auto;scrollbar-width:none}
  #controls::-webkit-scrollbar{display:none}
  #chat-panel{left:calc(8px + env(safe-area-inset-left));
    right:calc(8px + env(safe-area-inset-right));width:auto}
  #people-panel{inset-inline-start:calc(8px + env(safe-area-inset-left));
    inset-inline-end:calc(8px + env(safe-area-inset-right));width:auto}
  .module-panel{max-width:calc(100vw - env(safe-area-inset-left) - env(safe-area-inset-right) - 16px);
    max-height:calc(100dvh - 150px - env(safe-area-inset-top) - env(safe-area-inset-bottom))}
  /* Compact topbar: no overlapping pills/icons on narrow screens */
  #topbar{gap:6px}
  .top-start,.top-end{gap:5px;min-width:0}
  .logo{font-size:14px;padding:4px 10px;white-space:nowrap}
  #zone-badge,#room-badge{display:none}
  .icon-btn{width:34px;height:34px;font-size:15px;flex:none}
  /* Video tiles: small column on the left edge, never centre/joystick */
  #video-bar{left:calc(8px + env(safe-area-inset-left));right:auto;transform:none;
    top:calc(54px + env(safe-area-inset-top));width:80px;max-width:80px;
    flex-direction:column;gap:6px;padding:2px;overflow-y:auto;overflow-x:hidden;
    max-height:calc(100dvh - 420px);touch-action:pan-y;overscroll-behavior:contain;
    scrollbar-width:none}
  #video-bar::-webkit-scrollbar{display:none}
  #video-bar .tile{width:76px;height:54px;border-radius:12px;flex:none}
  #video-bar .tile.spotlight{width:118px;height:84px}
  #video-bar .tile .tile-ph canvas{width:34px;height:34px}
  #video-bar .tile .tile-name{font-size:10px;padding:1px 6px;bottom:4px;inset-inline-start:4px;
    max-width:calc(100% - 8px);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #video-bar .tile .tile-mic{width:20px;height:20px;font-size:10px;top:4px;inset-inline-end:4px}
  #video-bar .tile .tile-status{font-size:9px;padding:2px 6px;top:4px;inset-inline-start:4px}
  #video-bar .tile .tile-quality{display:none}
  body .ux-feedback-skel-tile{width:76px;height:54px;border-radius:12px;flex:none}
  /* Hearing roster: compact card beside the video column */
  body .ux-av-roster{top:calc(54px + env(safe-area-inset-top));
    inset-inline-start:calc(96px + env(safe-area-inset-left));
    width:152px;max-width:calc(100vw - 168px);padding:6px 8px;border-radius:13px}
  body .ux-av-roster-empty{display:none}
  body .ux-av-roster-list{max-height:92px;overflow-y:auto}
  body .ux-nav-cam{max-width:calc(100vw - 76px)}
  body .ux-nav-cam button{padding:4px 7px;font-size:11.5px}
  body .ux-nav-zoom-pct{min-width:40px}
  #joystick{width:112px;height:112px;bottom:calc(92px + env(safe-area-inset-bottom))}
  /* Interact + AV tools sit left of the dock rail, above the controls */
  #interact-btn{right:calc(68px + env(safe-area-inset-right));
    bottom:calc(96px + env(safe-area-inset-bottom));width:56px;height:56px;font-size:24px}
  body .ux-av-toolbar{inset-inline-end:calc(68px + env(safe-area-inset-right));
    bottom:calc(164px + env(safe-area-inset-bottom));width:46px;padding:5px;gap:3px}
  body .ux-av-tool{justify-content:center;padding:9px 4px}
  body .ux-av-tool span,body .ux-av-tool kbd{display:none}
  #interact-prompt{bottom:calc(92px + env(safe-area-inset-bottom));
    max-width:calc(100vw - 150px);white-space:normal;text-align:center}
  /* Notifications (#toast/#banner/toast+error stacks) are positioned by
     ux-feedback on small screens: small, top corner, clear of this dock. */
  /* Bottom controls fit without sideways scrolling on 360px screens */
  #controls{gap:1px;padding:5px}
  .ctl-btn{min-width:44px;padding:5px 3px 3px}
  .ctl-btn .ctl-icon{font-size:17px;height:21px}
  .ctl-label{font-size:9.5px}
}
@media ${MQ_LANDSCAPE}{
  /* 29: compact landscape, notch and home bar clear of the controls */
  #topbar{padding-top:calc(5px + env(safe-area-inset-top));padding-bottom:4px}
  .logo{font-size:15px;padding:4px 12px}
  #zone-badge,#search-btn,#room-badge{display:none}
  .icon-btn{width:36px;height:36px;font-size:16px}
  #video-bar{top:calc(46px + env(safe-area-inset-top));width:76px;max-width:76px;
    max-height:calc(100dvh - 150px)}
  #video-bar .tile{width:72px;height:50px}
  #video-bar .tile.spotlight{width:104px;height:72px}
  body .ux-av-roster{top:calc(46px + env(safe-area-inset-top));width:150px}
  body .ux-av-roster-body{display:none}
  #dock{top:calc(46px + env(safe-area-inset-top));
    bottom:calc(76px + env(safe-area-inset-bottom));
    inset-inline-end:calc(8px + env(safe-area-inset-right));width:48px;max-width:48px;
    max-height:none;padding:3px 2px;gap:5px;scroll-padding-top:44px}
  #dock.ux-mobile-collapsed{bottom:auto}
  #dock .dock-btn,#dock .ux-mobile-dock-toggle{width:38px;height:38px;font-size:16px;flex:none}
  .module-panel{top:calc(46px + env(safe-area-inset-top));
    inset-inline-end:calc(56px + env(safe-area-inset-right));inset-inline-start:auto;
    width:min(360px,52vw);max-height:calc(100dvh - 60px - env(safe-area-inset-top) - env(safe-area-inset-bottom))}
  #people-panel{top:calc(46px + env(safe-area-inset-top));width:min(300px,44vw);
    max-height:calc(100dvh - 60px - env(safe-area-inset-top) - env(safe-area-inset-bottom))}
  #chat-panel{top:calc(46px + env(safe-area-inset-top));bottom:auto;height:auto;
    max-height:calc(100dvh - 60px - env(safe-area-inset-top) - env(safe-area-inset-bottom));
    left:calc(8px + env(safe-area-inset-left));right:auto;width:min(330px,46vw);
    transform:translateX(-14px);opacity:0;pointer-events:none;transition:all .22s}
  #chat-panel.open{transform:none;opacity:1;pointer-events:auto}
  #chat-panel .only-mobile{display:block}
  #chat-btn.only-mobile-flex{display:flex!important}
  #joystick{width:96px;height:96px;left:calc(14px + env(safe-area-inset-left));
    bottom:calc(76px + env(safe-area-inset-bottom))}
  #interact-btn{width:52px;height:52px;
    right:calc(64px + env(safe-area-inset-right));
    bottom:calc(80px + env(safe-area-inset-bottom))}
  body .ux-av-toolbar{inset-inline-end:calc(64px + env(safe-area-inset-right));
    bottom:calc(142px + env(safe-area-inset-bottom))}
  #interact-prompt{bottom:calc(80px + env(safe-area-inset-bottom));font-size:13px;padding:7px 14px}
  #controls{bottom:calc(8px + env(safe-area-inset-bottom));gap:1px;padding:5px}
  .ctl-btn{min-width:47px;padding:5px 4px 3px}
  .ctl-btn .ctl-icon{font-size:17px;height:20px}
  .ctl-label{font-size:9.5px}
}
`;

export function init(ctx = {}) {
  if (typeof document === "undefined") return null;
  const S = ctx.S || {};
  const $ = typeof ctx.$ === "function" ? ctx.$ : (id) => document.getElementById(id);
  const mq = typeof window !== "undefined" && window.matchMedia ? window.matchMedia(MQ_SMALL) : null;
  const isSmall = () => { try { return !mq || mq.matches; } catch (_) { return false; } };
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) { /* ignore */ } },
  };
  const toast = (m) => { try { ctx.toast?.(m); } catch (_) { /* ignore */ } };
  let lastBuzz = 0;
  const buzz = (ms = 12) => {
    try {
      if (!isSmall() || !navigator.vibrate) return;
      const now = Date.now();
      if (now - lastBuzz < 70) return;
      lastBuzz = now;
      navigator.vibrate(ms);
    } catch (_) { /* ignore */ }
  };
  const stopWalking = () => {
    try {
      const me = typeof ctx.me === "function" ? ctx.me() : null;
      if (me && Number.isFinite(me.x) && Number.isFinite(me.y)) ctx.goTo?.(me.x, me.y);
    } catch (_) { /* ignore */ }
  };

  try {
    if (!document.getElementById("ux-mobile-style")) {
      const style = document.createElement("style");
      style.id = "ux-mobile-style";
      style.textContent = CSS;
      document.head.appendChild(style);
    }
  } catch (_) { /* ignore */ }

  // ---------- 26: collapsible dock ----------
  let dockToggle = null;
  const dockCollapsed = () => { const v = store.get(DOCK_KEY); return v ? v === "collapsed" : true; };
  const applyDock = () => {
    try {
      const dock = $("dock");
      if (!dock || !dockToggle) return;
      const collapsed = dockCollapsed();
      dock.classList.toggle("ux-mobile-collapsed", collapsed);
      dockToggle.setAttribute("aria-expanded", String(!collapsed));
      dockToggle.title = collapsed ? "Show tools" : "Hide tools";
      dockToggle.setAttribute("aria-label", dockToggle.title);
      const count = dock.querySelectorAll(".dock-btn").length;
      const badge = dockToggle.querySelector(".ux-mobile-dock-count");
      if (badge) {
        badge.textContent = String(count);
        badge.style.display = collapsed && count > 0 ? "grid" : "none";
      }
      if (dock.firstElementChild !== dockToggle) dock.prepend(dockToggle);
    } catch (_) { /* ignore */ }
  };
  try {
    const dock = $("dock");
    if (dock && !dock.querySelector(".ux-mobile-dock-toggle")) {
      dockToggle = document.createElement("button");
      dockToggle.type = "button";
      dockToggle.className = "ux-mobile-dock-toggle";
      dockToggle.innerHTML = "\u{1F9F0}<span class=\"ux-mobile-dock-label\">Tools</span><span class=\"ux-mobile-dock-count\" style=\"display:none\"></span>";
      dockToggle.addEventListener("click", () => {
        store.set(DOCK_KEY, dockCollapsed() ? "expanded" : "collapsed");
        applyDock();
        buzz(10);
      });
      dock.prepend(dockToggle);
      // Other modules keep adding dock buttons: refresh the hidden count.
      new MutationObserver(() => applyDock()).observe(dock, { childList: true });
      applyDock();
    }
  } catch (_) { /* ignore */ }

  // ---------- 27: joystick dead zone + haptics ----------
  try {
    const base = $("joystick");
    if (base && !base.querySelector(".ux-mobile-joy-ring")) {
      const ring = document.createElement("div");
      ring.className = "ux-mobile-joy-ring";
      ring.setAttribute("aria-hidden", "true");
      base.appendChild(ring);
    }
    let engaged = false;
    const setEngaged = (on) => {
      if (on === engaged) return;
      engaged = on;
      try { base?.classList.toggle("ux-mobile-joy-live", on); } catch (_) { /* ignore */ }
      if (on) buzz(10); // tick the moment the stick leaves the dead zone
    };
    document.addEventListener("pointerdown", (e) => joyEvent(e), true);
    document.addEventListener("pointermove", (e) => joyEvent(e), true);
    const joyEnd = () => setEngaged(false);
    document.addEventListener("pointerup", joyEnd, true);
    document.addEventListener("pointercancel", joyEnd, true);
    function joyEvent(e) {
      try {
        if (!e.isTrusted || !isSmall() || !base) return;
        if (!(e.target instanceof Element) || !base.contains(e.target)) return;
        const r = base.getBoundingClientRect();
        if (!r.width) return;
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const len = Math.hypot((e.clientX - cx) / (r.width / 2), (e.clientY - cy) / (r.height / 2));
        setEngaged(len >= DEAD_ZONE);
        if (len >= DEAD_ZONE || typeof PointerEvent === "undefined") return;
        // Inside the dead zone: pin the stick to centre so a resting thumb
        // never drifts the avatar, and the knob visibly stays put.
        e.stopPropagation();
        e.preventDefault();
        base.dispatchEvent(new PointerEvent(e.type, {
          bubbles: true, cancelable: true, pointerId: e.pointerId,
          pointerType: e.pointerType, isPrimary: e.isPrimary,
          clientX: cx, clientY: cy, button: 0, buttons: e.buttons,
        }));
      } catch (_) { /* ignore */ }
    }
    // Haptic tick on interact (button, prompt or E key all emit this).
    ctx.on?.("interact", () => buzz(18));
    $("dock")?.addEventListener("click", (e) => {
      if (e.target instanceof Element && e.target.closest(".dock-btn")) buzz(8);
    });
  } catch (_) { /* ignore */ }

  // ---------- 28: swipe gestures ----------
  let edgeHint = null;
  const syncEdgeHint = () => {
    try {
      const chat = $("chat-panel");
      edgeHint?.classList.toggle("ux-mobile-hidden", !!chat?.classList.contains("open"));
    } catch (_) { /* ignore */ }
  };
  try {
    const office = $("office");
    const chat = $("chat-panel");
    const people = $("people-panel");
    chat?.classList.add("ux-mobile-grab");
    people?.classList.add("ux-mobile-grab");
    if (false && office && !office.querySelector(".ux-mobile-edge-hint")) {
      edgeHint = document.createElement("div");
      edgeHint.className = "ux-mobile-edge-hint";
      edgeHint.textContent = "\u{1F4AC}";
      edgeHint.setAttribute("aria-hidden", "true");
      office.appendChild(edgeHint);
    }
    if (chat) new MutationObserver(syncEdgeHint).observe(chat, { attributes: true, attributeFilter: ["class"] });
    syncEdgeHint();

    let swipe = null; // {kind:"edge"|"pull", id, x, y, panel}
    document.addEventListener("pointerdown", (e) => {
      try {
        swipe = null;
        if (!isSmall() || (e.pointerType !== "touch" && e.pointerType !== "pen")) return;
        const t = e.target instanceof Element ? e.target : null;
        if (!t) return;
        const panel = t.closest("#chat-panel, #people-panel, .module-panel");
        if (panel) {
          // Pull-down starts on the panel's top grab zone, not on controls.
          const r = panel.getBoundingClientRect();
          if (e.clientY - r.top <= 64 && !t.closest("button, input, textarea, select, a")) {
            swipe = { kind: "pull", id: e.pointerId, x: e.clientX, y: e.clientY, panel };
          }
          return;
        }
        if (e.clientX <= 28 && !t.closest("#joystick, #controls, #dock, #topbar, .modal, button")) {
          swipe = { kind: "edge", id: e.pointerId, x: e.clientX, y: e.clientY };
        }
      } catch (_) { swipe = null; }
    }, { passive: true });
    document.addEventListener("pointermove", (e) => {
      try {
        if (!swipe || e.pointerId !== swipe.id) return;
        const dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
        if (swipe.kind === "edge") {
          if (dx > 64 && Math.abs(dy) < dx * 0.7) {
            swipe = null;
            $("chat-panel")?.classList.add("open");
            stopWalking(); // the edge touch also aimed a walk; cancel it
            buzz(14);
            syncEdgeHint();
          } else if (Math.abs(dy) > 70) swipe = null;
        } else if (dy > 0 && Math.abs(dx) < 60) {
          swipe.panel.style.transition = "none";
          swipe.panel.style.transform = `translateY(${Math.min(dy * 0.65, 130)}px)`;
          swipe.dy = dy;
        }
      } catch (_) { /* ignore */ }
    }, { passive: true });
    const swipeEnd = (e) => {
      try {
        if (!swipe || e.pointerId !== swipe.id) return;
        const done = swipe;
        swipe = null;
        if (done.kind !== "pull") return;
        done.panel.style.transition = "";
        done.panel.style.transform = "";
        if ((done.dy || 0) > 72) {
          if (done.panel.id === "chat-panel") done.panel.classList.remove("open");
          else if (done.panel.id === "people-panel") done.panel.hidden = true;
          else { const root = $("panel-root"); if (root) root.innerHTML = ""; }
          buzz(12);
          syncEdgeHint();
        }
      } catch (_) { /* ignore */ }
    };
    document.addEventListener("pointerup", swipeEnd, { passive: true });
    document.addEventListener("pointercancel", swipeEnd, { passive: true });
  } catch (_) { /* ignore */ }

  // ---------- 30: double-tap walk + long-press ping ----------
  const seenPings = new Set();
  const showMarker = (sx, sy, label, walk) => {
    try {
      const el = document.createElement("div");
      el.className = "ux-mobile-marker" + (walk ? " ux-mobile-walk" : "");
      el.style.left = `${Math.max(24, Math.min(window.innerWidth - 24, sx))}px`;
      el.style.top = `${Math.max(24, Math.min(window.innerHeight - 24, sy))}px`;
      const ring = document.createElement("i");
      el.appendChild(ring);
      if (label) {
        const chip = document.createElement("b");
        chip.textContent = label;
        el.appendChild(chip);
      }
      document.body.appendChild(el);
      setTimeout(() => { try { el.remove(); } catch (_) { /* ignore */ } }, walk ? 1300 : 3600);
    } catch (_) { /* ignore */ }
  };
  const worldAt = (sx, sy) => {
    try {
      const p = S.renderer?.unproject?.(sx, sy);
      if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) {
        return { x: Math.max(0.5, Math.min(63.5, p.x)), y: Math.max(0.5, Math.min(43.5, p.y)) };
      }
    } catch (_) { /* ignore */ }
    return null;
  };
  const sendPing = (sx, sy) => {
    const p = worldAt(sx, sy);
    if (!p) return false;
    let me = null;
    try { me = typeof ctx.me === "function" ? ctx.me() : null; } catch (_) { /* ignore */ }
    const payload = {
      x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100,
      by: me?.id ?? S.myId ?? null, name: me?.name || S.name || "Teammate",
      at: Date.now(), kind: "ping",
    };
    seenPings.add(`${payload.by}:${payload.at}`);
    try { ctx.net?.sync?.("ux-ping", payload); } catch (_) { /* ignore */ }
    try { ctx.emit?.("ux-ping", payload); } catch (_) { /* ignore */ }
    stopWalking(); // pinging a spot should not also walk you onto it
    showMarker(sx, sy, "\u{1F4CD} Ping sent", false);
    buzz(22);
    toast("Ping sent to your teammates.");
    return true;
  };
  const showRemotePing = (data) => {
    try {
      if (!data || !Number.isFinite(data.x) || !Number.isFinite(data.y)) return;
      const key = `${data.by ?? data.from ?? "?"}:${data.at ?? ""}`;
      if (seenPings.has(key)) return;
      seenPings.add(key);
      if (data.at && Date.now() - data.at > 20000) return; // stale, e.g. welcome state
      const myId = S.myId ?? null;
      if (myId != null && (data.by === myId || data.from === myId)) return;
      const s = S.renderer?.project?.(data.x, data.y);
      const sx = s && Number.isFinite(s.sx) ? s.sx : window.innerWidth / 2;
      const sy = s && Number.isFinite(s.sy) ? s.sy : window.innerHeight / 2;
      const name = String(data.name || "A teammate").slice(0, 24);
      showMarker(sx, sy, `\u{1F4CD} ${name}`, false);
      buzz(16);
      toast(`${name} pinged a spot on the map.`);
    } catch (_) { /* ignore */ }
  };
  try {
    ctx.on?.("sync", (msg) => {
      if (!msg) return;
      if (msg.channel === "ux-ping") showRemotePing(msg.data);
      else if (msg.channel === "*" && msg.data) showRemotePing(msg.data["ux-ping"]);
    });
    ctx.on?.("ux-ping", (data) => showRemotePing(data));

    const canvas = $("gl");
    let press = null; // {id,x,y,timer,longFired}
    let lastTap = null; // {x,y,at}
    canvas?.addEventListener("pointerdown", (e) => {
      try {
        if (!isSmall() || (e.pointerType !== "touch" && e.pointerType !== "pen")) return;
        if (press) { clearTimeout(press.timer); press = null; return; } // second finger: cancel
        const mine = { id: e.pointerId, x: e.clientX, y: e.clientY, longFired: false, timer: 0 };
        press = mine;
        mine.timer = setTimeout(() => {
          if (press !== mine) return;
          mine.longFired = true;
          lastTap = null;
          sendPing(mine.x, mine.y);
        }, 550);
      } catch (_) { /* ignore */ }
    }, { passive: true });
    canvas?.addEventListener("pointermove", (e) => {
      try {
        if (press && e.pointerId === press.id &&
            Math.hypot(e.clientX - press.x, e.clientY - press.y) > 14) {
          clearTimeout(press.timer);
          press = null;
          lastTap = null;
        }
      } catch (_) { /* ignore */ }
    }, { passive: true });
    const pressEnd = (e, cancelled) => {
      try {
        if (!press || e.pointerId !== press.id) return;
        const done = press;
        press = null;
        clearTimeout(done.timer);
        if (cancelled || done.longFired) return;
        const now = Date.now();
        if (lastTap && now - lastTap.at < 340 &&
            Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 48) {
          lastTap = null;
          const p = worldAt(e.clientX, e.clientY);
          if (p) {
            try { ctx.goTo?.(p.x, p.y); } catch (_) { /* ignore */ }
            showMarker(e.clientX, e.clientY, "Walking there", true);
            buzz(12);
          }
        } else {
          lastTap = { x: e.clientX, y: e.clientY, at: now };
        }
      } catch (_) { /* ignore */ }
    };
    canvas?.addEventListener("pointerup", (e) => pressEnd(e, false), { passive: true });
    canvas?.addEventListener("pointercancel", (e) => pressEnd(e, true), { passive: true });
  } catch (_) { /* ignore */ }

  // One-time gesture hint on small screens.
  try {
    const hint = () => {
      if (!isSmall() || store.get(HINT_KEY)) return;
      store.set(HINT_KEY, "1");
      setTimeout(() => toast("Tip: swipe from the left edge for chat, double-tap to walk, long-press to ping."), 1400);
    };
    if (S.joined) hint();
    else ctx.on?.("join", hint);
  } catch (_) { /* ignore */ }

  return { toggleDock: () => dockToggle?.click(), ping: sendPing, buzz };
}

// Wave100 C7: on touch screens the interact prompt must not say "- E"
// (there is no E key). Rewrite "Notice board - E" -> "✋ Notice board".
try {
  const promptEl = document.getElementById("interact-prompt");
  const coarse = window.matchMedia && window.matchMedia("(pointer: coarse), (max-width: 760px)");
  const fixPrompt = () => {
    try {
      if (!promptEl || !(coarse && coarse.matches)) return;
      const t = (promptEl.textContent || "").trim();
      const next = t.replace(/\s*[-\u00b7]\s*E$/i, "");
      const labelled = next && !next.startsWith("\u270b") ? "\u270b " + next : next;
      if (labelled && labelled !== t) promptEl.textContent = labelled;
    } catch (_) { /* ignore */ }
  };
  if (promptEl && typeof MutationObserver !== "undefined") {
    new MutationObserver(fixPrompt).observe(promptEl, { childList: true, characterData: true, subtree: true });
    fixPrompt();
  }
} catch (_) { /* ignore */ }
