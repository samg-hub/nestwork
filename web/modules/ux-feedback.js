// Nestwork UX feedback (items 36-40): toast queue with actions, helpful empty
// states, human error cards with retry, confirm-before-leaving with an
// unsaved-note guard, and loading skeletons while connecting / entering.
// Self-contained: export function init(ctx). It edits no other file; it bridges
// the app's single #toast / #banner elements into a queue / error cards via
// MutationObservers, so existing app and module messages stop overwriting
// each other. Public API: window.__nestworkToastQueue.
// Defensive throughout: every lookup may be null, nothing throws, nothing
// blocks joining, moving or (after one confirmation) leaving.

const CSS = `
.ux-feedback-toasts{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(104px + env(safe-area-inset-bottom));z-index:65;display:flex;flex-direction:column;align-items:center;gap:8px;width:min(94vw,520px);pointer-events:none}
.ux-feedback-toast{pointer-events:auto;display:flex;align-items:center;gap:10px;max-width:100%;padding:10px 12px 10px 16px;border-radius:16px;background:rgba(23,63,53,.94);color:#fff7ea;font-weight:700;font-size:14px;line-height:1.45;box-shadow:0 12px 32px rgba(20,40,32,.35);border-inline-start:4px solid #2a9d8f;animation:ux-feedback-rise .22s ease-out;position:relative;overflow:hidden}
.ux-feedback-toast-success{border-inline-start-color:#43aa8b}
.ux-feedback-toast-warn{border-inline-start-color:#f4a259}
.ux-feedback-toast-error{border-inline-start-color:#ef6461}
.ux-feedback-toast-icon{flex:none;width:22px;height:22px;border-radius:50%;display:grid;place-items:center;background:rgba(255,247,234,.16);font-size:12px;font-weight:900}
.ux-feedback-toast-msg{flex:1;min-width:0;overflow-wrap:anywhere}
.ux-feedback-toast-count{flex:none;padding:1px 8px;border-radius:999px;background:rgba(255,247,234,.2);font-size:11.5px;font-weight:900}
.ux-feedback-toast-actions{display:flex;gap:6px;flex:none}
.ux-feedback-toast-action{padding:6px 12px;border-radius:999px;background:#e9c46a;color:#173f35;font-weight:900;font-size:13px;white-space:nowrap}
.ux-feedback-toast-action:hover{background:#f4d58a}
.ux-feedback-toast-close{flex:none;width:26px;height:26px;border-radius:50%;background:rgba(255,247,234,.14);color:#fff7ea;font-weight:900;line-height:1}
.ux-feedback-toast-close:hover{background:rgba(255,247,234,.28)}
.ux-feedback-toast-bar{position:absolute;left:0;bottom:0;height:3px;width:100%;background:rgba(233,196,106,.85);transform-origin:left;animation-name:ux-feedback-shrink;animation-timing-function:linear;animation-fill-mode:forwards}
.ux-feedback-toast:hover .ux-feedback-toast-bar,.ux-feedback-toast:focus-within .ux-feedback-toast-bar{animation-play-state:paused}
@keyframes ux-feedback-shrink{from{transform:scaleX(1)}to{transform:scaleX(0)}}
@keyframes ux-feedback-rise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
.ux-feedback-errors{position:fixed;top:calc(128px + env(safe-area-inset-top));inset-inline-end:84px;z-index:70;display:flex;flex-direction:column;gap:10px;width:min(92vw,372px)}
.ux-feedback-error{display:flex;gap:13px;padding:16px;border-radius:20px;background:rgba(255,250,240,.97);color:#22302b;box-shadow:0 16px 40px rgba(20,40,32,.32);border:1px solid rgba(185,106,18,.35);border-top:4px solid #f4a259;animation:ux-feedback-rise .25s ease-out}
.ux-feedback-error-icon{flex:none;width:44px;height:44px;border-radius:14px;display:grid;place-items:center;background:#fdeeda;font-size:19px}
.ux-feedback-error-main{flex:1;min-width:0}
.ux-feedback-error-title{margin:0 0 3px;font-size:15.5px;font-weight:900;color:#173f35}
.ux-feedback-error-body{margin:0;font-size:13.5px;line-height:1.55;color:#5a6b63}
.ux-feedback-error-status{margin:7px 0 0;font-size:12.5px;font-weight:800;color:#b96a12}
.ux-feedback-error-actions{display:flex;flex-wrap:wrap;gap:7px;margin-top:10px}
.ux-feedback-btn{min-height:44px;padding:10px 17px;border-radius:999px;font-weight:900;font-size:14px;background:rgba(23,63,53,.09);color:#173f35}
.ux-feedback-btn:hover{background:rgba(23,63,53,.16)}
.ux-feedback-btn-primary{background:#173f35;color:#fff7ea}
.ux-feedback-btn-primary:hover{background:#1f5c4d}
.ux-feedback-btn-danger{background:#a52a26;color:#fff}
.ux-feedback-btn-danger:hover{background:#c0392f}
.ux-feedback-btn[disabled]{opacity:.55;cursor:wait}
.ux-feedback-error-close{flex:none;align-self:flex-start;width:44px;height:44px;margin:-8px -8px 0 0;border-radius:50%;background:rgba(23,63,53,.08);font-weight:900}
.ux-feedback-empty{display:flex;flex-direction:column;align-items:center;gap:7px;text-align:center;padding:24px 18px;margin:8px;border-radius:18px;background:rgba(42,157,143,.09);border:1.5px dashed rgba(42,157,143,.45);cursor:default!important;list-style:none}
.ux-feedback-empty-icon{font-size:32px;line-height:1}
.ux-feedback-empty-title{font-weight:900;font-size:16px;color:#173f35}
.ux-feedback-empty-body{font-size:13px;line-height:1.55;color:#5a6b63;max-width:300px}
.ux-feedback-empty-actions{display:flex;flex-wrap:wrap;justify-content:center;gap:7px;margin-top:6px}
.ux-feedback-chat-empty{margin:auto;width:100%}
.ux-feedback-search-empty{margin:10px}
.ux-feedback-skel{position:relative;overflow:hidden;background:rgba(23,63,53,.1);border-radius:10px}
.ux-feedback-skel::after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,transparent 20%,rgba(255,250,240,.75) 50%,transparent 80%);animation:ux-feedback-shimmer 1.25s infinite}
@keyframes ux-feedback-shimmer{from{transform:translateX(-100%)}to{transform:translateX(100%)}}
.ux-feedback-skel-row{display:flex;align-items:center;gap:10px;padding:9px;cursor:default!important}
.ux-feedback-skel-avatar{flex:none;width:34px;height:34px;border-radius:50%}
.ux-feedback-skel-lines{flex:1;display:flex;flex-direction:column;gap:7px}
.ux-feedback-skel-line{height:11px}
.ux-feedback-skel-line-short{width:55%}
.ux-feedback-skel-chat{display:flex;flex-direction:column;gap:14px;padding:8px 2px;width:100%}
.ux-feedback-skel-msg{display:flex;flex-direction:column;gap:6px;max-width:82%}
.ux-feedback-skel-msg-mine{align-self:flex-end;align-items:flex-end;width:70%}
.ux-feedback-skel-bubble{height:38px;border-radius:15px 15px 15px 4px;width:100%}
.ux-feedback-skel-msg-mine .ux-feedback-skel-bubble{border-radius:15px 15px 4px 15px}
.ux-feedback-skel-name{height:9px;width:64px}
.ux-feedback-skel-tile{position:relative;flex:none;width:148px;height:104px;border-radius:16px;overflow:hidden;background:linear-gradient(150deg,#26584a,#173f35);border:2px solid rgba(255,250,240,.5);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;color:#fff7ea}
.ux-feedback-skel-tile .ux-feedback-skel{border-radius:50%}
.ux-feedback-skel-tile-face{width:44px;height:44px}
.ux-feedback-skel-tile-label{font-size:12px;font-weight:800;opacity:.92;max-width:92%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ux-feedback-loading .chat-empty{display:none!important}
.ux-feedback-note-dirty{display:inline-flex;align-items:center;gap:5px;margin-inline-end:auto;font-size:12.5px;font-weight:900;color:#b96a12}
.ux-feedback-overlay{position:fixed;inset:0;z-index:95;display:flex;align-items:center;justify-content:center;padding:18px;background:rgba(16,36,30,.55);animation:ux-feedback-rise .18s ease-out}
.ux-feedback-dialog{width:min(452px,100%);background:#fffaf0;border-radius:24px;padding:26px;box-shadow:0 30px 80px rgba(0,0,0,.4);color:#22302b}
.ux-feedback-dialog-title{margin:0 0 8px;font-size:19px;font-weight:900;color:#173f35}
.ux-feedback-dialog-body{margin:0;font-size:14.5px;line-height:1.6;color:#5a6b63}
.ux-feedback-dialog-warning{margin:12px 0 0;padding:10px 12px;border-radius:12px;background:#fdeeda;color:#8a4d08;font-size:13.5px;font-weight:700;line-height:1.55}
.ux-feedback-dialog-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:18px}
.ux-feedback-dialog-actions .ux-feedback-btn{min-height:50px;padding:12px 20px;font-size:14.5px}
.ux-feedback-btn:focus-visible,.ux-feedback-toast-action:focus-visible,.ux-feedback-toast-close:focus-visible,.ux-feedback-error-close:focus-visible{outline:3px solid rgba(42,157,143,.65);outline-offset:2px}
@media (max-width:760px){
  .ux-feedback-overlay{align-items:flex-end;padding:0}
  .ux-feedback-dialog{width:100%;border-radius:26px 26px 0 0;padding:24px 20px calc(20px + env(safe-area-inset-bottom))}
  .ux-feedback-dialog-actions{flex-direction:column-reverse}
  .ux-feedback-dialog-actions .ux-feedback-btn{width:100%;min-height:52px}
  /* Toasts: small, top corner, temporary. Never centred over the avatar,
     never over the joystick (bottom-left) or the bottom control bar. */
  /* body prefix: outranks generic small-screen repositioning in other
     module sheets; right offset keeps the dock rail reachable */
  body .ux-feedback-toasts{
    left:auto;right:calc(68px + env(safe-area-inset-right));transform:none;
    top:calc(56px + env(safe-area-inset-top));bottom:auto;
    width:min(64vw,268px);align-items:stretch;gap:6px;
    max-height:none;overflow:visible;justify-content:flex-start;
  }
  body .ux-feedback-toast{
    flex-wrap:wrap;padding:8px 8px 8px 12px;border-radius:14px;
    font-size:13px;line-height:1.4;gap:7px;
  }
  .ux-feedback-toast-icon{width:20px;height:20px;font-size:11px}
  .ux-feedback-toast-msg{
    display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;
  }
  .ux-feedback-toast-action{min-height:44px;padding:9px 14px}
  .ux-feedback-toast-close{
    width:44px;height:44px;margin:-8px -8px -8px 0;font-size:14px;
  }
  /* Error cards: compact, top corner, readable, big dismiss targets */
  body .ux-feedback-errors{
    top:calc(116px + env(safe-area-inset-top));
    left:auto;right:calc(68px + env(safe-area-inset-right));
    inset-inline:auto 8px;width:min(92vw,344px);gap:8px;
  }
  .ux-feedback-error{gap:9px;padding:11px 11px 10px;border-radius:16px}
  .ux-feedback-error-icon{width:32px;height:32px;border-radius:10px;font-size:16px}
  .ux-feedback-error-title{font-size:14.5px}
  .ux-feedback-error-body{font-size:13px;line-height:1.45}
  .ux-feedback-error-actions{margin-top:8px}
  .ux-feedback-btn{min-height:44px;padding:9px 15px}
  .ux-feedback-error-close{width:44px;height:44px;margin:-7px -7px 0 0;font-size:14px}
  /* App #toast/#banner fallbacks (normally bridged into the queue above) */
  #office #banner{
    left:8px;right:8px;transform:none;max-width:none;
    top:calc(56px + env(safe-area-inset-top));
    padding:9px 13px;font-size:13px;line-height:1.5;text-align:left;
  }
  /* Panels: bottom sheets anchored to the bottom edge, capped so the
     centre of the screen stays visible; closed panels stay hidden. */
  #office #people-panel{
    top:auto;bottom:calc(86px + env(safe-area-inset-bottom));left:8px;right:8px;width:auto;z-index:48;
    max-height:min(52vh,480px);max-height:min(52dvh,480px);
    border-radius:22px;box-shadow:0 -12px 40px rgba(20,40,32,.35);
  }
  #office #people-panel .panel-head{padding:14px 10px 4px 16px}
  #office #people-list{padding:2px 8px calc(12px + env(safe-area-inset-bottom));overscroll-behavior:contain}
  #office #people-list li{min-height:52px}
  #office #people-list .p-actions button{width:44px;height:44px}
  #office .module-panel{
    top:auto;bottom:calc(86px + env(safe-area-inset-bottom));left:8px;right:8px;width:auto;max-width:none;z-index:48;
    max-height:min(54vh,500px);max-height:min(54dvh,500px);
    border-radius:22px;box-shadow:0 -12px 40px rgba(20,40,32,.35);
    padding:18px 16px calc(16px + env(safe-area-inset-bottom));
    overscroll-behavior:contain;
  }
  #office .module-panel h2{padding-inline-end:54px}
  #office .modal{align-items:end;padding:0}
  #office .modal-card{
    width:100%;max-height:min(76vh,640px);max-height:min(76dvh,640px);
    border-radius:22px 22px 0 0;
    padding-bottom:calc(18px + env(safe-area-inset-bottom));
  }
  #office .board-card{max-height:88dvh}
  /* Every panel/modal close button: clear and at least 44px to tap */
  #office .panel-close{
    display:grid;place-items:center;width:48px;height:48px;min-width:48px;
    font-size:17px;background:rgba(23,63,53,.16);color:var(--teal,#173f35);
  }
  /* Empty states + skeletons stay compact inside the sheets */
  .ux-feedback-empty{padding:12px 12px;margin:6px;gap:4px}
  .ux-feedback-empty-icon{font-size:20px}
  .ux-feedback-empty-title{font-size:14px}
  .ux-feedback-empty-body{font-size:12.5px;line-height:1.45}
  .ux-feedback-skel-tile{width:76px;height:54px;border-radius:12px}
  #video-bar .ux-feedback-skel-tile:nth-child(n+2){display:none}
  /* Confirm dialog: bottom sheet with full-width tap targets */
  .ux-feedback-overlay{align-items:flex-end;padding:0}
  .ux-feedback-dialog{
    width:100%;border-radius:22px 22px 0 0;
    padding:20px 18px calc(18px + env(safe-area-inset-bottom));
  }
  .ux-feedback-dialog-actions{flex-wrap:nowrap}
  .ux-feedback-dialog-actions .ux-feedback-btn{flex:1;min-height:48px;padding:11px 10px}
}
@media (max-width:760px) and (orientation:landscape){
  #office #people-panel,#office .module-panel{
    top:0;bottom:0;left:auto;right:0;width:min(340px,54vw);
    max-height:none;border-radius:20px 0 0 20px;
  }
  #office .modal{align-items:center;padding:10px}
  #office .modal-card{max-height:94dvh;border-radius:20px}
}
@media (prefers-reduced-motion:reduce){
  .ux-feedback-toast,.ux-feedback-error,.ux-feedback-overlay{animation:none}
  .ux-feedback-skel::after{animation:none}
  .ux-feedback-toast-bar{display:none}
}
`;

export function init(ctx = {}) {
  if (typeof document === "undefined" || typeof window === "undefined") return null;
  if (window.__nestworkUxFeedback) return window.__nestworkUxFeedback;

  const S = ctx.S || {};
  const net = ctx.net || null;
  const rtc = ctx.rtc || null;
  const byId = (id) => {
    try { return (typeof ctx.$ === "function" ? ctx.$(id) : null) || document.getElementById(id); }
    catch (_) { return document.getElementById(id); }
  };
  const safe = (fn, fallback) => { try { return fn(); } catch (_) { return fallback; } };
  const h = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };
  const btn = (cls, label, onClick) => {
    const b = h("button", cls, label);
    b.type = "button";
    if (onClick) b.addEventListener("click", (e) => safe(() => onClick(e)));
    return b;
  };

  const disposers = [];
  const timers = new Set();
  const later = (fn, ms) => {
    const id = setTimeout(() => { timers.delete(id); safe(fn); }, ms);
    timers.add(id);
    return id;
  };
  const onDoc = (type, fn, opts) => {
    document.addEventListener(type, fn, opts);
    disposers.push(() => document.removeEventListener(type, fn, opts));
  };
  const onWin = (type, fn, opts) => {
    window.addEventListener(type, fn, opts);
    disposers.push(() => window.removeEventListener(type, fn, opts));
  };

  // ---------- styles + containers ----------
  if (!document.getElementById("ux-feedback-style")) {
    const style = h("style");
    style.id = "ux-feedback-style";
    style.textContent = CSS;
    document.head.appendChild(style);
    disposers.push(() => style.remove());
  }
  const toastStack = h("div", "ux-feedback-toasts");
  toastStack.setAttribute("aria-live", "polite");
  toastStack.setAttribute("aria-label", "Notifications");
  const errorStack = h("div", "ux-feedback-errors");
  errorStack.setAttribute("aria-label", "Problems that need attention");
  document.body.append(errorStack); // toast stack intentionally not mounted
  disposers.push(() => { toastStack.remove(); errorStack.remove(); });

  const inOffice = () => !!S.inOffice || !(byId("office")?.hidden ?? true);
  const peerCount = () => safe(() => {
    if (S.peers && typeof S.peers.size === "number") return S.peers.size;
    const p = typeof ctx.peers === "function" ? ctx.peers() : null;
    return Array.isArray(p) ? p.length : 0;
  }, 0);
  const nearIds = () => safe(() => (typeof ctx.nearIds === "function" ? ctx.nearIds() || [] : []), []);

  // ============================================================
  // 36. Toast queue with action buttons
  // ============================================================
  const MAX_VISIBLE = 3;
  const MAX_QUEUED = 12;
  // On a phone two stacked toasts already cover too much of the office;
  // the rest wait in the queue instead of piling over the avatar.
  const maxVisible = () => safe(
    () => (window.matchMedia("(max-width: 760px)").matches ? 2 : MAX_VISIBLE),
    MAX_VISIBLE,
  );
  let toastSeq = 0;
  const visibleToasts = new Map(); // id -> record
  const queuedToasts = [];

  function normalizeToast(input, opts) {
    const o = (input && typeof input === "object") ? { ...input } : { ...(opts || {}), message: input };
    o.message = String(o.message ?? o.text ?? "").trim();
    if (!o.message) return null;
    o.kind = ["info", "success", "warn", "error"].includes(o.kind) ? o.kind : "info";
    const actions = [];
    if (Array.isArray(o.actions)) actions.push(...o.actions);
    if (o.action) actions.push(o.action);
    o.actions = actions
      .filter((a) => a && typeof a === "object" && a.label)
      .slice(0, 2)
      .map((a) => ({ label: String(a.label), onClick: a.onClick, keepOpen: !!a.keepOpen }));
    o.duration = Number(o.duration) > 0 ? Number(o.duration) : (o.actions.length ? 9000 : 4400);
    // Phone toasts are temporary guests: plain ones leave sooner.
    if (!o.actions.length && safe(() => window.matchMedia("(max-width: 760px)").matches, false)) {
      o.duration = Math.min(o.duration, 3600);
    }
    o.key = o.key ? String(o.key) : o.message;
    return o;
  }

  function pushToast(_input, _opts) {
    // Toast notifications were removed at the owner's request: they spammed
    // the office. Every toast path (ctx.toast, queue API, captured app
    // toasts) ends here and stays silent. Essential problems still surface
    // as error cards below; everything else is shown inline.
    return null;
  }
  function pushToastDisabled(input, opts) {
    const o = normalizeToast(input, opts);
    if (!o) return null;
    // Dedupe: a repeat of the same message bumps a counter instead of stacking.
    for (const rec of [...visibleToasts.values(), ...queuedToasts]) {
      if (rec.opts.key === o.key) {
        rec.count += 1;
        rec.opts.actions = o.actions.length ? o.actions : rec.opts.actions;
        if (rec.el) renderToast(rec, true);
        return rec.id;
      }
    }
    const rec = { id: ++toastSeq, opts: o, count: 1, el: null, timer: null, remaining: o.duration, startedAt: 0 };
    if (visibleToasts.size < maxVisible()) showToast(rec);
    else {
      queuedToasts.push(rec);
      while (queuedToasts.length > MAX_QUEUED) queuedToasts.shift();
    }
    return rec.id;
  }

  function showToast(rec) {
    visibleToasts.set(rec.id, rec);
    rec.el = h("div", `ux-feedback-toast ux-feedback-toast-${rec.opts.kind}`);
    rec.el.setAttribute("role", "status");
    toastStack.appendChild(rec.el);
    renderToast(rec, false);
    startToastTimer(rec);
    rec.el.addEventListener("mouseenter", () => pauseToastTimer(rec));
    rec.el.addEventListener("mouseleave", () => startToastTimer(rec));
    rec.el.addEventListener("focusin", () => pauseToastTimer(rec));
    rec.el.addEventListener("focusout", () => startToastTimer(rec));
  }

  function renderToast(rec, keepTimer) {
    const el = rec.el;
    if (!el) return;
    el.textContent = "";
    const icons = { info: "i", success: "\u2713", warn: "!", error: "\u2715" };
    el.appendChild(h("span", "ux-feedback-toast-icon", icons[rec.opts.kind] || "i"));
    el.appendChild(h("span", "ux-feedback-toast-msg", rec.opts.message));
    if (rec.count > 1) el.appendChild(h("span", "ux-feedback-toast-count", `x${rec.count}`));
    if (rec.opts.actions.length) {
      const row = h("span", "ux-feedback-toast-actions");
      for (const action of rec.opts.actions) {
        row.appendChild(btn("ux-feedback-toast-action", action.label, () => {
          safe(() => action.onClick?.());
          if (!action.keepOpen) dismissToast(rec.id);
        }));
      }
      el.appendChild(row);
    }
    const close = btn("ux-feedback-toast-close", "\u2715", () => dismissToast(rec.id));
    close.setAttribute("aria-label", "Dismiss notification");
    el.appendChild(close);
    const bar = h("span", "ux-feedback-toast-bar");
    bar.style.animationDuration = `${rec.opts.duration}ms`;
    el.appendChild(bar);
    rec.remaining = rec.opts.duration;
    if (keepTimer && rec.timer) { clearTimeout(rec.timer); timers.delete(rec.timer); rec.timer = null; startToastTimer(rec); }
  }

  function startToastTimer(rec) {
    if (!rec.el || rec.timer) return;
    rec.startedAt = Date.now();
    rec.timer = setTimeout(() => { rec.timer = null; dismissToast(rec.id); }, Math.max(600, rec.remaining));
    timers.add(rec.timer);
  }
  function pauseToastTimer(rec) {
    if (!rec.timer) return;
    clearTimeout(rec.timer);
    timers.delete(rec.timer);
    rec.timer = null;
    rec.remaining = Math.max(600, rec.remaining - (Date.now() - rec.startedAt));
  }
  function dismissToast(id) {
    const rec = visibleToasts.get(id);
    if (rec) {
      if (rec.timer) { clearTimeout(rec.timer); timers.delete(rec.timer); }
      visibleToasts.delete(id);
      rec.el?.remove();
      const next = queuedToasts.shift();
      if (next) showToast(next);
      return true;
    }
    const qi = queuedToasts.findIndex((r) => r.id === id);
    if (qi >= 0) { queuedToasts.splice(qi, 1); return true; }
    return false;
  }
  function clearToasts() {
    for (const id of [...visibleToasts.keys()]) dismissToast(id);
    queuedToasts.length = 0;
  }

  const toastQueueApi = {
    push: pushToast,
    show: pushToast,
    toast: pushToast,
    dismiss: dismissToast,
    clear: clearToasts,
    size: () => visibleToasts.size + queuedToasts.length,
    list: () => [...visibleToasts.values(), ...queuedToasts].map((r) => r.opts.message),
    MAX_VISIBLE,
  };
  window.__nestworkToastQueue = toastQueueApi;
  disposers.push(() => { if (window.__nestworkToastQueue === toastQueueApi) delete window.__nestworkToastQueue; });

  // Other modules calling ctx.toast(...) join the queue too. Modules that
  // captured the old function, and the app itself, are bridged by the
  // #toast observer below, so every path ends up queued exactly once.
  const prevCtxToast = ctx.toast;
  ctx.toast = (message, opts) => pushToast(message, opts);
  disposers.push(() => { if (ctx.toast !== prevCtxToast) ctx.toast = prevCtxToast; });

  // ============================================================
  // 38. Human error cards with retry (connection + media)
  // ============================================================
  const errorCards = new Map(); // kind -> { el, statusEl, retryBtn, attempts }
  const dismissedMedia = { mic: false, cam: false };
  let connectionCardTimer = null;
  let connectionDismissed = false;

  function dismissErrorCard(kind) {
    const card = errorCards.get(kind);
    if (!card) return false;
    errorCards.delete(kind);
    card.el.remove();
    if (kind === "mic" || kind === "cam") dismissedMedia[kind] = true;
    if (kind === "connection") { connectionDismissed = true; later(() => { connectionDismissed = false; }, 60000); }
    return true;
  }

  function showErrorCard(kind, opts = {}) {
    kind = String(kind || "generic");
    const existing = errorCards.get(kind);
    if (existing) {
      if (opts.status && existing.statusEl) existing.statusEl.textContent = opts.status;
      existing.el.animate?.([{ transform: "translateX(0)" }, { transform: "translateX(-4px)" }, { transform: "translateX(0)" }], { duration: 220 });
      return existing;
    }
    const el = h("section", "ux-feedback-error");
    el.setAttribute("role", "alert");
    el.dataset.kind = kind;
    el.appendChild(h("div", "ux-feedback-error-icon", opts.icon || "\u26A0\uFE0F"));
    const main = h("div", "ux-feedback-error-main");
    main.appendChild(h("h3", "ux-feedback-error-title", opts.title || "Something needs attention"));
    main.appendChild(h("p", "ux-feedback-error-body", opts.body || "Something did not work as expected. You can keep using the office."));
    const statusEl = h("p", "ux-feedback-error-status", opts.status || "");
    statusEl.hidden = !opts.status;
    main.appendChild(statusEl);
    const actions = h("div", "ux-feedback-error-actions");
    let retryBtn = null;
    if (opts.retryLabel !== null) {
      retryBtn = btn("ux-feedback-btn ux-feedback-btn-primary", opts.retryLabel || "Try again", () => {
        const card = errorCards.get(kind);
        if (card) card.attempts += 1;
        safe(() => (opts.onRetry || defaultRetry(kind))());
      });
      actions.appendChild(retryBtn);
    }
    actions.appendChild(btn("ux-feedback-btn", opts.dismissLabel || "Dismiss", () => dismissErrorCard(kind)));
    main.appendChild(actions);
    el.appendChild(main);
    const close = btn("ux-feedback-error-close", "\u2715", () => dismissErrorCard(kind));
    close.setAttribute("aria-label", "Dismiss this message");
    el.appendChild(close);
    errorStack.appendChild(el);
    const card = { el, statusEl, retryBtn, attempts: 0 };
    errorCards.set(kind, card);
    return card;
  }

  function setCardStatus(kind, text, retryBusy) {
    const card = errorCards.get(kind);
    if (!card) return;
    if (card.statusEl) { card.statusEl.textContent = text || ""; card.statusEl.hidden = !text; }
    if (card.retryBtn) {
      card.retryBtn.disabled = !!retryBusy;
      if (retryBusy) card.retryBtn.textContent = "Reconnecting...";
      else if (kind === "connection") card.retryBtn.textContent = "Reconnect now";
      else card.retryBtn.textContent = "Try again";
    }
  }

  function forceReconnect() {
    setCardStatus("connection", "Trying to reconnect now...", true);
    safe(() => {
      if (!net) return;
      if (net.reconnectTimer) { clearTimeout(net.reconnectTimer); net.reconnectTimer = null; }
      if (typeof net.backoffMs === "number") net.backoffMs = 600;
      if (net.connected) { dismissErrorCard("connection"); return; }
      if (typeof net.connect === "function" && S.name) {
        net.connect(S.name, S.avatar || 0, { look: S.look, title: S.title, room: S.room });
      } else if (typeof net.openSocket === "function") net.openSocket();
    });
    later(() => {
      if (!errorCards.has("connection")) return;
      if (net?.connected) { connectionDismissed = false; dismissErrorCard("connection"); return; }
      const card = errorCards.get("connection");
      setCardStatus("connection",
        `Still reconnecting automatically${card?.attempts ? ` (manual try ${card.attempts})` : ""}. You can keep walking meanwhile.`,
        false);
    }, 2600);
  }

  function retryMedia(kind) {
    dismissedMedia[kind] = false;
    setCardStatus(kind, "Asking your browser again...", true);
    const button = byId(kind === "mic" ? "mic-btn" : "cam-btn");
    if (button) button.click();
    else safe(() => (kind === "mic" ? rtc?.toggleMic?.() : rtc?.toggleCam?.()));
    later(() => {
      const denied = kind === "mic" ? rtc?.micDenied : rtc?.camDenied;
      if (!denied) { dismissErrorCard(kind); return; }
      setCardStatus(kind, "Still blocked. Allow it in your browser site settings, then try again.", false);
    }, 900);
  }

  function defaultRetry(kind) {
    if (kind === "connection") return forceReconnect;
    if (kind === "mic" || kind === "cam") return () => retryMedia(kind);
    return () => dismissErrorCard(kind);
  }

  function showConnectionCard(status) {
    if (!inOffice() || net?.connected) return;
    showErrorCard("connection", {
      icon: "\u{1F50C}",
      title: "You are offline for a moment",
      body: "We lost the connection to the office. Nothing is lost: you can keep walking, and we will reconnect automatically as soon as the network is back.",
      status: status || "Reconnecting automatically...",
      retryLabel: "Reconnect now",
      dismissLabel: "Keep walking",
      onRetry: forceReconnect,
    });
    if (status) setCardStatus("connection", status, net?.state === "connecting");
  }

  function scheduleConnectionCard() {
    if (connectionCardTimer || connectionDismissed || errorCards.has("connection")) return;
    connectionCardTimer = later(() => {
      connectionCardTimer = null;
      if (!net?.connected) showConnectionCard();
    }, 1800);
  }
  function cancelConnectionCard() {
    if (connectionCardTimer) { clearTimeout(connectionCardTimer); timers.delete(connectionCardTimer); connectionCardTimer = null; }
  }

  function showMediaCard(kind) {
    const isMic = kind === "mic";
    dismissedMedia[kind] = false;
    showErrorCard(kind, {
      icon: isMic ? "\u{1F399}\uFE0F" : "\u{1F4F7}",
      title: isMic ? "Your microphone is blocked" : "Your camera is blocked",
      body: `Your browser did not allow ${isMic ? "microphone" : "camera"} access, so teammates cannot ${isMic ? "hear" : "see"} you yet. Click the lock or site-settings icon in the address bar, allow the ${isMic ? "microphone" : "camera"}, then try again. Everything else in the office still works.`,
      retryLabel: "Try again",
      dismissLabel: isMic ? "Continue without mic" : "Continue without camera",
      onRetry: () => retryMedia(kind),
    });
  }

  // Connection state from the net client (ctx.net is the live NetClient).
  safe(() => net?.on?.("state", ({ state, reconnecting } = {}) => {
    if (state === "open") {
      cancelConnectionCard();
      connectionDismissed = false;
      if (errorCards.has("connection")) {
        setCardStatus("connection", "Back online. Welcome back!", false);
        later(() => dismissErrorCard("connection"), 1400);
      }
    } else if (state === "closed" && inOffice()) {
      if (errorCards.has("connection")) setCardStatus("connection", "Still offline. Reconnecting automatically...", false);
      else scheduleConnectionCard();
    } else if (state === "connecting" && errorCards.has("connection")) {
      setCardStatus("connection", reconnecting ? "Reconnecting..." : "Connecting...", true);
    }
  }));
  onWin("offline", () => { if (inOffice()) showConnectionCard("Your device reports no network connection."); });
  onWin("online", () => { if (errorCards.has("connection")) forceReconnect(); });

  // A fresh click on mic/cam means a fresh attempt: allow the card again.
  onDoc("click", (e) => {
    if (e.target?.closest?.("#mic-btn")) dismissedMedia.mic = false;
    if (e.target?.closest?.("#cam-btn")) dismissedMedia.cam = false;
  }, true);

  // ---------- bridge: app #toast and #banner ----------
  let prevNoteForUndo = null;
  let noteUndoArmed = false;

  function inviteUrl() {
    return safe(() => {
      const url = new URL(location.href);
      url.searchParams.delete("auto"); url.searchParams.delete("name"); url.searchParams.delete("avatar");
      if (S.room && S.room !== "main") url.searchParams.set("room", S.room); else url.searchParams.delete("room");
      return url.toString();
    }, location.href);
  }
  function copyText(text, doneMessage) {
    const done = () => pushToast(doneMessage || "Copied to your clipboard.", { kind: "success" });
    safe(() => {
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(done, () => pushToast(text, { kind: "info", duration: 9000 }));
      else pushToast(text, { kind: "info", duration: 9000 });
    });
  }

  function handleCapturedToast(text) {
    if (/microphone permission was denied/i.test(text)) { showMediaCard("mic"); return; }
    if (/camera permission was denied/i.test(text)) { showMediaCard("cam"); return; }
    if (/^https?:\/\/\S+$/.test(text)) {
      pushToast("Here is your invite link. Anyone with it can join with just a name.", {
        kind: "info", key: "invite-link",
        action: { label: "Copy link", onClick: () => copyText(text, "Invite link copied.") },
      });
      return;
    }
    if (/invite link copied/i.test(text)) {
      pushToast(text, { kind: "success", action: { label: "Copy again", onClick: () => copyText(inviteUrl(), "Invite link copied.") } });
      return;
    }
    if (/^your note is on the board/i.test(text) && noteUndoArmed) {
      const prev = prevNoteForUndo ?? "";
      noteUndoArmed = false;
      pushToast(text, {
        kind: "success",
        action: {
          label: "Undo",
          onClick: () => {
            S.note = prev;
            safe(() => net?.note?.(prev));
            const ta = byId("note-text");
            if (ta) ta.value = prev;
            pushToast(prev ? "Previous note restored." : "Note removed from the board.", { kind: "success" });
          },
        },
      });
      return;
    }
    const following = text.match(/^Following (.+?) - press Q/i);
    if (following) {
      pushToast(text, {
        kind: "info",
        action: { label: "Stop following", onClick: () => safe(() => ctx.follow?.(null)) },
      });
      return;
    }
    const dm = text.match(/^Private message from (.+)$/i);
    if (dm) {
      pushToast(text, {
        kind: "info",
        action: {
          label: "Reply",
          onClick: () => {
            const rows = [...document.querySelectorAll("#people-list li")];
            const row = rows.find((li) => (li.querySelector(".p-name")?.textContent || "").startsWith(dm[1]));
            if (row) row.click();
            else { byId("chat-panel")?.classList.add("open"); byId("chat-input")?.focus(); }
          },
        },
      });
      return;
    }
    const kind = /reconnected|welcome|copied|ready|on the board/i.test(text) ? "success"
      : /denied|lost|failed|nobody is nearby|pick someone|locked by someone|no seat/i.test(text) ? "warn" : "info";
    pushToast(text, { kind });
  }

  let toastObserver = null;
  let bannerObserver = null;
  function bridgeAppToast() {
    const el = byId("toast");
    if (!el || toastObserver) return;
    const capture = () => {
      if (el.hidden) return;
      const text = (el.textContent || "").trim();
      if (!text) return;
      el.hidden = true; // the queue renders it; the app timer harmlessly re-hides
      handleCapturedToast(text);
    };
    toastObserver = new MutationObserver(capture);
    toastObserver.observe(el, { attributes: true, attributeFilter: ["hidden"], childList: true, characterData: true, subtree: true });
    disposers.push(() => toastObserver?.disconnect());
    capture();
  }
  function bridgeAppBanner() {
    const el = byId("banner");
    if (!el || bannerObserver) return;
    const capture = () => {
      if (el.hidden) return;
      const text = (el.textContent || "").trim();
      if (!text) return;
      if (/connection|server|reconnect/i.test(text)) {
        el.hidden = true; // replaced by the human error card below
        scheduleConnectionCard();
      }
      // Other banners (e.g. rendering problem) stay visible as-is.
    };
    bannerObserver = new MutationObserver(capture);
    bannerObserver.observe(el, { attributes: true, attributeFilter: ["hidden"], childList: true, characterData: true, subtree: true });
    disposers.push(() => bannerObserver?.disconnect());
    capture();
  }

  // ============================================================
  // 40. Loading skeletons (people, chat panel, video tiles)
  // ============================================================
  let loading = true;
  let loadingStartedAt = Date.now();
  let wasInOffice = false;
  const LOADING_MIN_MS = 750;
  const LOADING_MAX_MS = 12000;
  const peerSkeletons = new Map(); // id -> { name, until, checkAfter }

  function skeletonRow() {
    const li = h("li", "ux-feedback-skel-row");
    li.setAttribute("aria-hidden", "true");
    li.appendChild(h("span", "ux-feedback-skel ux-feedback-skel-avatar"));
    const lines = h("span", "ux-feedback-skel-lines");
    lines.append(h("span", "ux-feedback-skel ux-feedback-skel-line"), h("span", "ux-feedback-skel ux-feedback-skel-line ux-feedback-skel-line-short"));
    li.appendChild(lines);
    return li;
  }
  function skeletonChat() {
    const wrap = h("div", "ux-feedback-skel-chat");
    wrap.setAttribute("aria-hidden", "true");
    wrap.setAttribute("aria-label", "Loading messages");
    for (const mine of [false, true, false]) {
      const msg = h("div", `ux-feedback-skel-msg${mine ? " ux-feedback-skel-msg-mine" : ""}`);
      msg.append(h("span", "ux-feedback-skel ux-feedback-skel-name"), h("span", "ux-feedback-skel ux-feedback-skel-bubble"));
      wrap.appendChild(msg);
    }
    return wrap;
  }
  function skeletonTile(label, peerId) {
    const tile = h("div", "ux-feedback-skel-tile");
    tile.setAttribute("aria-hidden", "true");
    if (peerId != null) tile.dataset.peerSkeleton = String(peerId);
    tile.append(h("span", "ux-feedback-skel ux-feedback-skel-tile-face"),
      h("span", "ux-feedback-skel-tile-label", label || "Connecting..."));
    return tile;
  }

  function renderSkeletons() {
    const peopleList = byId("people-list");
    const chatLog = byId("chat-log");
    const videoBar = byId("video-bar");
    for (const [panel, busy] of [[byId("people-panel"), loading], [byId("chat-panel"), loading], [videoBar, loading]]) {
      if (panel) { if (busy) panel.setAttribute("aria-busy", "true"); else panel.removeAttribute("aria-busy"); }
    }
    if (!loading) {
      document.querySelectorAll(".ux-feedback-skel-row,.ux-feedback-skel-chat").forEach((n) => n.remove());
      document.querySelectorAll(".ux-feedback-skel-tile:not([data-peer-skeleton])").forEach((n) => n.remove());
      chatLog?.classList.remove("ux-feedback-loading");
      if (videoBar && !videoBar.querySelector(".tile,.ux-feedback-skel-tile")) videoBar.style.display = "none";
      return;
    }
    // People panel: skeleton rows only while the list is still just "me".
    if (peopleList) {
      const realRows = peopleList.querySelectorAll("li:not(.ux-feedback-skel-row):not(.ux-feedback-empty)").length;
      if (realRows <= 1 && !peopleList.querySelector(".ux-feedback-skel-row")) {
        peopleList.append(skeletonRow(), skeletonRow(), skeletonRow());
      }
    }
    // Chat panel: skeleton bubbles only while there are no real messages.
    if (chatLog && !chatLog.querySelector(".msg")) {
      chatLog.classList.add("ux-feedback-loading");
      if (!chatLog.querySelector(".ux-feedback-skel-chat")) chatLog.appendChild(skeletonChat());
    } else if (chatLog) {
      chatLog.classList.remove("ux-feedback-loading");
      chatLog.querySelector(".ux-feedback-skel-chat")?.remove();
    }
    // Video tiles: skeleton tiles only while no real tile exists.
    if (videoBar && !videoBar.querySelector(".tile")) {
      if (!videoBar.querySelector(".ux-feedback-skel-tile")) {
        videoBar.style.display = "";
        videoBar.append(skeletonTile("Connecting..."), skeletonTile("Loading video..."));
      }
    }
  }

  function renderPeerSkeletons() {
    const videoBar = byId("video-bar");
    if (!videoBar) return;
    const now = Date.now();
    const near = new Set(nearIds().map(String));
    for (const [id, info] of [...peerSkeletons.entries()]) {
      const key = String(id);
      const esc = (typeof CSS !== "undefined" && CSS.escape) ? CSS.escape(key) : key;
      const node = videoBar.querySelector(`[data-peer-skeleton="${esc}"]`);
      const realTile = videoBar.querySelector(`.tile[data-key="${esc}"]`);
      const expired = now > info.until;
      const notNear = now > info.checkAfter && near.size > 0 && !near.has(key);
      if (realTile || expired || notNear) {
        node?.remove();
        peerSkeletons.delete(id);
        continue;
      }
      if (!node && (near.has(key) || now <= info.checkAfter)) {
        videoBar.style.display = "";
        videoBar.appendChild(skeletonTile(`${info.name} is connecting...`, id));
      }
    }
    if (!videoBar.querySelector(".tile,.ux-feedback-skel-tile")) videoBar.style.display = "none";
  }

  function endLoading() {
    if (!loading) return;
    const wait = LOADING_MIN_MS - (Date.now() - loadingStartedAt);
    if (wait > 0) { later(endLoading, wait); return; }
    loading = false;
    renderSkeletons();
    scheduleScan();
  }
  later(() => { if (loading) endLoading(); }, LOADING_MAX_MS);
  // If we never joined, the connection card explains why (skeletons stop).
  later(() => { if (inOffice() && !S.joined && !net?.connected) scheduleConnectionCard(); }, 7000);

  safe(() => ctx.on?.("join", () => { cancelConnectionCard(); endLoading(); }));
  safe(() => ctx.on?.("peer-join", (peer) => {
    if (peer && peer.id != null) {
      peerSkeletons.set(peer.id, {
        name: String(peer.name || "Teammate").slice(0, 24),
        until: Date.now() + 6000,
        checkAfter: Date.now() + 1400,
      });
      later(scheduleScan, 750);
    }
    scheduleScan();
  }));
  safe(() => ctx.on?.("peer-leave", (msg) => {
    if (msg?.id != null) peerSkeletons.delete(msg.id);
    scheduleScan();
  }));

  // ============================================================
  // 37. Helpful empty states with a call to action
  // ============================================================
  function emptyState(icon, title, body, actions) {
    const wrap = h("div", "ux-feedback-empty");
    wrap.append(h("div", "ux-feedback-empty-icon", icon),
      h("div", "ux-feedback-empty-title", title),
      h("div", "ux-feedback-empty-body", body));
    if (actions?.length) {
      const row = h("div", "ux-feedback-empty-actions");
      for (const a of actions) row.appendChild(btn(`ux-feedback-btn${a.primary ? " ux-feedback-btn-primary" : ""}`, a.label, a.onClick));
      wrap.appendChild(row);
    }
    return wrap;
  }

  function scanPeopleEmpty() {
    const list = byId("people-list");
    if (!list) return;
    const existing = list.querySelector(".ux-feedback-empty");
    if (loading || peerCount() > 0 || !inOffice()) { existing?.remove(); return; }
    if (existing) return;
    if (list.querySelector("li button.ux-feedback-btn")) return; // another module got here first
    const li = h("li");
    li.style.padding = "0";
    const card = emptyState("\u{1F44B}", "It is quiet in here",
      "You are the only one in the office right now. Invite a teammate - anyone with the link can join with just a name, no account needed.",
      [{
        label: "Invite a teammate", primary: true,
        onClick: () => {
          const invite = byId("invite-btn");
          if (invite) invite.click();
          else copyText(inviteUrl(), "Invite link copied.");
        },
      }]);
    li.appendChild(card);
    list.appendChild(li);
  }

  function scanChatEmpty() {
    const log = byId("chat-log");
    if (!log || loading) return;
    const empty = log.querySelector(".chat-empty");
    if (!empty || empty.querySelector("button")) return;
    const tab = S.chatTab || "all";
    const original = (empty.textContent || "").trim();
    const copy = {
      all: ["\u{1F4AC}", "No messages yet", "Break the ice - the first hello makes the office feel alive.", "Say hello to everyone", "Hi everyone! Glad to be here."],
      near: ["\u{1F442}", "No nearby messages yet", "Step close to a teammate, then say hi. Nearby chat only reaches people standing near you.", "Say hello nearby", "Hi there!"],
      dm: ["\u{1F48C}", "Your private conversation lives here", "Nothing here yet. A short hello is a friendly way to start.", "Say hello", "Hi! How is it going?"],
    }[tab] || ["\u{1F4AC}", "No messages yet", original, "Say hello", "Hi!"];
    empty.textContent = "";
    empty.classList.add("ux-feedback-chat-empty");
    const card = emptyState(copy[0], copy[1], copy[2], [
      {
        label: copy[3], primary: true,
        onClick: (e) => {
          const sendBtn = e.currentTarget;
          let sent = false;
          if (typeof ctx.sendChat === "function") sent = safe(() => ctx.sendChat(copy[4], tab), false) === true;
          if (!sent) {
            const input = byId("chat-input");
            if (input) { input.value = copy[4]; input.focus(); }
            pushToast("Your hello is ready in the message box - press Enter to send it.", { kind: "info" });
            return;
          }
          sendBtn.disabled = true;
          sendBtn.textContent = "Hello sent";
          pushToast("Hello sent.", { kind: "success" });
        },
      },
      {
        label: "Write your own",
        onClick: () => { byId("chat-panel")?.classList.add("open"); byId("chat-input")?.focus(); },
      },
    ]);
    empty.appendChild(card);
  }

  function scanSearchEmpty() {
    const empty = document.querySelector(".a11y-empty");
    if (!empty || empty.querySelector("button")) return;
    const overlay = empty.closest(".a11y-overlay") || document;
    const input = overlay.querySelector(".a11y-search-input");
    const query = (input?.value || "").trim();
    empty.textContent = "";
    empty.classList.add("ux-feedback-search-empty");
    const card = emptyState("\u{1F50D}",
      query ? `No matches for "${query.slice(0, 40)}"` : "Nothing to show here",
      "Try a shorter name, a room like Lobby or Library, or clear the search to see everyone and everywhere again.",
      [{
        label: "Clear search", primary: true,
        onClick: () => {
          if (!input) return;
          input.value = "";
          input.dispatchEvent(new Event("input", { bubbles: true }));
          input.focus();
        },
      }]);
    empty.appendChild(card);
  }

  // ============================================================
  // 39. Confirm before leaving + unsaved-note guard
  // ============================================================
  const noteText = () => byId("note-text");
  const isNoteDirty = () => {
    const ta = noteText();
    if (!ta) return false;
    return ta.value.trim() !== String(S.note || "").trim();
  };

  let dialogEl = null;
  let dialogCancel = null;
  function closeDialog() {
    dialogEl?.remove();
    dialogEl = null;
    dialogCancel = null;
  }
  function showConfirm({ title, body, warning, buttons, cancelLabel }) {
    closeDialog();
    const overlay = h("div", "ux-feedback-overlay");
    const card = h("div", "ux-feedback-dialog");
    card.setAttribute("role", "alertdialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", title);
    card.appendChild(h("h2", "ux-feedback-dialog-title", title));
    if (body) card.appendChild(h("p", "ux-feedback-dialog-body", body));
    if (warning) card.appendChild(h("p", "ux-feedback-dialog-warning", warning));
    const row = h("div", "ux-feedback-dialog-actions");
    let firstFocus = null;
    for (const b of buttons) {
      const button = btn(`ux-feedback-btn${b.kind === "primary" ? " ux-feedback-btn-primary" : b.kind === "danger" ? " ux-feedback-btn-danger" : ""}`,
        b.label, () => { closeDialog(); safe(() => b.onClick?.()); });
      if (b.focus || !firstFocus) firstFocus = button;
      row.appendChild(button);
    }
    card.appendChild(row);
    overlay.appendChild(card);
    overlay.addEventListener("pointerdown", (e) => { if (e.target === overlay) { closeDialog(); safe(() => dialogCancel?.()); } });
    card.addEventListener("keydown", (e) => {
      if (e.key !== "Tab") return;
      const focusables = [...card.querySelectorAll("button")];
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    });
    document.body.appendChild(overlay);
    dialogEl = overlay;
    dialogCancel = null;
    later(() => firstFocus?.focus(), 30);
    return overlay;
  }

  let leaveConfirmed = false;
  function proceedLeave() {
    leaveConfirmed = true;
    const exit = byId("exit-btn");
    if (exit) exit.click();
    // One-time confirmation only: if we are somehow still here, re-arm so a
    // later leave asks again instead of being silently allowed or blocked.
    later(() => { leaveConfirmed = false; }, 8000);
  }
  function showLeaveConfirm() {
    if (dialogEl) return;
    const dirty = isNoteDirty();
    const buttons = [{ label: "Stay in the office", kind: "primary", focus: true, onClick: () => {} }];
    if (dirty) {
      buttons.push({
        label: "Save note and leave",
        onClick: () => {
          byId("note-save")?.click();
          later(proceedLeave, 400);
        },
      });
    }
    buttons.push({
      label: dirty ? "Leave without saving" : "Leave the office",
      kind: "danger",
      onClick: proceedLeave,
    });
    showConfirm({
      title: "Leave the office?",
      body: "You will disconnect from this office. You can rejoin any time with the same link and just your name.",
      warning: dirty ? "Your notice-board note has unsaved changes. Leaving now will lose that draft." : "",
      buttons,
    });
  }
  function showDiscardNoteConfirm() {
    if (dialogEl) return;
    showConfirm({
      title: "Discard your unsaved note?",
      body: "You changed the notice-board note but have not posted it yet.",
      warning: "Discarding will restore the note currently on the board.",
      buttons: [
        { label: "Keep editing", kind: "primary", focus: true, onClick: () => { const m = byId("note-modal"); if (m) m.hidden = false; noteText()?.focus(); } },
        { label: "Post to board", onClick: () => byId("note-save")?.click() },
        {
          label: "Discard changes", kind: "danger",
          onClick: () => {
            const ta = noteText();
            if (ta) ta.value = S.note || "";
            const count = byId("note-count");
            if (count) count.textContent = `${(S.note || "").length}/300`;
            const modal = byId("note-modal");
            if (modal) modal.hidden = true;
            scheduleScan();
          },
        },
      ],
    });
  }

  // Capture phase on document: runs before the app's own click handlers.
  onDoc("click", (e) => {
    const target = e.target;
    if (target?.closest?.("#note-save")) {
      prevNoteForUndo = String(S.note || "");
      noteUndoArmed = (noteText()?.value.trim() || "") !== prevNoteForUndo.trim();
      return;
    }
    // Only intercept leaving when a note is unsaved; otherwise the session
    // recap (ux-social) is the single leave confirmation, not a second one.
    if (target?.closest?.("#exit-btn") && inOffice() && !leaveConfirmed && isNoteDirty()) {
      e.preventDefault();
      e.stopPropagation();
      showLeaveConfirm();
      return;
    }
    if (target?.closest?.('[data-close="note-modal"]') && isNoteDirty()) {
      e.preventDefault();
      e.stopPropagation();
      showDiscardNoteConfirm();
    }
  }, true);
  onDoc("pointerdown", (e) => {
    if (e.target?.id === "note-modal" && isNoteDirty()) {
      e.preventDefault();
      e.stopPropagation();
      showDiscardNoteConfirm();
    }
  }, true);
  onDoc("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (dialogEl) {
      e.preventDefault();
      e.stopPropagation();
      closeDialog();
      return;
    }
    const modal = byId("note-modal");
    if (modal && !modal.hidden && isNoteDirty()) {
      e.preventDefault();
      e.stopPropagation();
      showDiscardNoteConfirm();
    }
  }, true);
  onDoc("input", (e) => { if (e.target?.id === "note-text") scheduleScan(); });
  onWin("beforeunload", (e) => {
    if (isNoteDirty()) { e.preventDefault(); e.returnValue = ""; }
  });

  // Unsaved-changes hint inside the note modal.
  function scanNoteDirtyHint() {
    const save = byId("note-save");
    if (!save?.parentElement) return;
    let hint = save.parentElement.querySelector(".ux-feedback-note-dirty");
    if (!hint) {
      hint = h("span", "ux-feedback-note-dirty", "\u25CF Unsaved changes");
      save.parentElement.insertBefore(hint, save);
    }
    const show = isNoteDirty();
    if (hint.hidden === show) hint.hidden = !show;
  }

  // ============================================================
  // Scan loop: bridges, skeletons, empty states, media cards
  // ============================================================
  let scanQueued = false;
  function scheduleScan() {
    if (scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(() => { scanQueued = false; scan(); });
  }
  function scan() {
    safe(() => {
      const nowInOffice = inOffice();
      if (nowInOffice && !wasInOffice && !S.joined && !loading) {
        loading = true;
        loadingStartedAt = Date.now();
        later(() => { if (loading) endLoading(); }, LOADING_MAX_MS);
      }
      wasInOffice = nowInOffice;
    });
    safe(bridgeAppToast);
    safe(bridgeAppBanner);
    safe(renderSkeletons);
    safe(renderPeerSkeletons);
    safe(scanPeopleEmpty);
    safe(scanChatEmpty);
    safe(scanSearchEmpty);
    safe(scanNoteDirtyHint);
    safe(() => {
      if (inOffice() && S.joined && net && net.state === "closed" && !connectionDismissed && !errorCards.has("connection")) {
        scheduleConnectionCard();
      }
    });
    // Media cards also appear if the denied toast was somehow missed, and
    // clear themselves once permission is granted.
    safe(() => {
      if (!inOffice()) return;
      if (rtc?.micDenied && !rtc?.micOn && !dismissedMedia.mic && !errorCards.has("mic")) showMediaCard("mic");
      if (rtc?.camDenied && !rtc?.camOn && !dismissedMedia.cam && !errorCards.has("cam")) showMediaCard("cam");
      // Clear only once the device is actually live again; a cleared
      // denied flag alone (e.g. permission granted in settings, mic still
      // off) keeps the card so its Retry button remains the way back in.
      if (rtc?.micOn && errorCards.has("mic")) dismissErrorCard("mic");
      if (rtc?.camOn && errorCards.has("cam")) dismissErrorCard("cam");
    });
  }

  const bodyObserver = new MutationObserver(scheduleScan);
  bodyObserver.observe(document.body, { childList: true, subtree: true });
  disposers.push(() => bodyObserver.disconnect());
  const scanTimer = setInterval(scheduleScan, 900);
  disposers.push(() => clearInterval(scanTimer));

  scan();
  if (S.joined) endLoading();

  const api = {
    toastQueue: toastQueueApi,
    pushToast,
    dismissToast,
    clearToasts,
    showErrorCard,
    dismissErrorCard,
    showConnectionCard,
    showMediaCard,
    showSkeletons: () => { loading = true; renderSkeletons(); },
    hideSkeletons: () => { loading = false; renderSkeletons(); scheduleScan(); },
    confirmLeave: showLeaveConfirm,
    isNoteDirty,
    destroy() {
      for (const dispose of disposers.splice(0)) safe(dispose);
      for (const id of timers) { clearTimeout(id); }
      timers.clear();
      closeDialog();
      if (window.__nestworkUxFeedback === api) delete window.__nestworkUxFeedback;
    },
  };
  window.__nestworkUxFeedback = api;
  return api;
}

export default init;
