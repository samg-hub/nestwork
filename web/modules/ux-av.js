// Nestwork UX 16-20: voice and video clarity.
// 16 "You can hear" roster, 17 microphone test, 18 push-to-talk,
// 19 own speaking ring + meter, 20 camera preview with framing guide.
// Plus the mobile bottom control bar (#controls): pinned to the visual
// viewport so the mic/camera buttons are never under the browser toolbar,
// the home indicator or the on-screen keyboard.
// Self-contained: injects its own CSS (ux-av- prefix), edits no other file,
// never leaves a test/preview media track running after close.
export function init(ctx = {}) {
  try {
    if (typeof document === "undefined" || !document.body) return null;
    if (document.getElementById("ux-av-root")) return null; // already initialised

    const S = ctx.S || {};
    const rtc = ctx.rtc || null;
    const toast = typeof ctx.toast === "function" ? (m) => { try { ctx.toast(m); } catch (_) {} } : () => {};
    const byId = (id) => { try { return (ctx.$ && ctx.$(id)) || document.getElementById(id); } catch (_) { return null; } };
    const clamp01 = (v) => Math.max(0, Math.min(1, v));
    const store = {
      get(k) { try { return localStorage.getItem("nestwork-ux-av-" + k); } catch (_) { return null; } },
      set(k, v) { try { localStorage.setItem("nestwork-ux-av-" + k, v); } catch (_) {} },
    };

    // ---------- CSS ----------
    const style = document.createElement("style");
    style.id = "ux-av-style";
    style.textContent = `
.ux-av-root{font-family:var(--font,"Segoe UI",system-ui,sans-serif);color:var(--ink,#22302b)}
.ux-av-roster{position:absolute;top:calc(106px + env(safe-area-inset-top));inset-inline-start:12px;z-index:16;
  width:200px;max-width:52vw;background:var(--glass,rgba(255,250,240,.92));border-radius:16px;
  box-shadow:var(--shadow,0 10px 34px rgba(20,40,32,.28));padding:8px 10px 9px;backdrop-filter:blur(6px)}
.ux-av-roster-head{display:flex;align-items:center;gap:6px;width:100%;background:none;border:0;cursor:pointer;
  font:inherit;text-align:start;padding:1px 0;color:inherit}
.ux-av-roster-title{font-size:12.5px;font-weight:900;letter-spacing:.02em;color:var(--teal,#173f35)}
.ux-av-roster-count{margin-inline-start:auto;font-size:11px;font-weight:800;color:#fff;background:var(--mint,#2a9d8f);
  border-radius:999px;min-width:20px;height:18px;display:grid;place-items:center;padding:0 6px}
.ux-av-roster-count.ux-av-zero{background:#9db3a8}
.ux-av-roster-chev{font-size:11px;color:var(--ink-soft,#5a6b63);transition:transform .15s}
.ux-av-roster.ux-av-collapsed .ux-av-roster-chev{transform:rotate(-90deg)}
.ux-av-roster.ux-av-collapsed .ux-av-roster-body{display:none}
.ux-av-roster.ux-av-empty{width:auto;max-width:200px;padding:5px 10px;border-radius:999px}
.ux-av-roster.ux-av-empty .ux-av-roster-body,.ux-av-roster.ux-av-empty .ux-av-roster-chev{display:none}
.ux-av-roster.ux-av-empty .ux-av-roster-title{font-size:12px}
.ux-av-roster-mic{font-size:11px;font-weight:700;color:var(--ink-soft,#5a6b63);margin:2px 0 5px}
.ux-av-roster-mic.ux-av-live{color:#1c7a4d}
.ux-av-roster-list{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:3px}
.ux-av-roster-row{display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:700;min-width:0}
.ux-av-dot{flex:none;width:9px;height:9px;border-radius:50%;background:#c3d2c9;box-shadow:inset 0 0 0 2px rgba(23,63,53,.18)}
.ux-av-dot.ux-av-speaking{background:#2fbf71;box-shadow:0 0 0 3px rgba(47,191,113,.3)}
.ux-av-dot.ux-av-muted{background:#d8b4ae}
.ux-av-roster-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ux-av-roster-dist{flex:none;font-size:11px;font-weight:800;color:var(--ink-soft,#5a6b63);font-variant-numeric:tabular-nums}
.ux-av-roster-empty{font-size:12px;font-weight:600;color:var(--ink-soft,#5a6b63);line-height:1.45}
.ux-av-toolbar{position:absolute;inset-inline-end:72px;bottom:148px;z-index:23;display:flex;flex-direction:column;gap:4px;
  align-items:flex-end}
.ux-av-toolbar .ux-av-tool{display:none}
.ux-av-toolbar .ux-av-toolbar-toggle{display:flex;order:4;width:44px;height:44px;padding:0;border-radius:50%;
  align-items:center;justify-content:center;background:var(--glass-dark,rgba(23,63,53,.88));
  box-shadow:var(--shadow,0 10px 34px rgba(20,40,32,.28))}
.ux-av-toolbar .ux-av-toolbar-toggle span{display:none}
.ux-av-toolbar.ux-av-open{padding:6px;border-radius:18px;align-items:stretch;
  background:var(--glass-dark,rgba(23,63,53,.88));box-shadow:var(--shadow,0 10px 34px rgba(20,40,32,.28))}
.ux-av-toolbar.ux-av-open .ux-av-tool{display:flex;justify-content:flex-start}
.ux-av-toolbar.ux-av-open .ux-av-ptt{order:1}
.ux-av-toolbar.ux-av-open .ux-av-mic-test{order:2}
.ux-av-toolbar.ux-av-open .ux-av-cam-preview{order:3}
.ux-av-toolbar.ux-av-open .ux-av-toolbar-toggle{width:auto;height:36px;border-radius:12px;padding:8px 10px;
  justify-content:flex-start;background:transparent;box-shadow:none}
.ux-av-toolbar.ux-av-open .ux-av-toolbar-toggle span{display:inline}
.ux-av-tool{display:flex;align-items:center;gap:8px;border:0;cursor:pointer;font:inherit;color:#fff7ea;background:transparent;
  font-size:12.5px;font-weight:800;padding:8px 12px;border-radius:12px;text-align:start;white-space:nowrap;
  transition:background .13s;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}
.ux-av-tool:hover{background:rgba(255,250,240,.14)}
.ux-av-tool:focus-visible,.ux-av-btn:focus-visible,.ux-av-roster-head:focus-visible{outline:3px solid var(--amber,#f4a259);outline-offset:2px}
.ux-av-tool svg{flex:none}
.ux-av-tool kbd{margin-inline-start:auto;font:inherit;font-size:10.5px;background:rgba(255,250,240,.18);
  border-radius:5px;padding:1px 6px}
.ux-av-ptt.ux-av-live{background:#c0392b;color:#fff;animation:ux-av-pulse 1s ease-in-out infinite}
.ux-av-ptt.ux-av-arming{background:var(--amber,#f4a259);color:#3a2a12}
@keyframes ux-av-pulse{0%,100%{box-shadow:0 0 0 0 rgba(231,76,60,.55)}50%{box-shadow:0 0 0 7px rgba(231,76,60,0)}}
.ux-av-live-chip{position:absolute;left:50%;bottom:calc(150px + env(safe-area-inset-bottom));transform:translateX(-50%);
  z-index:44;background:#c0392b;color:#fff;font-size:13.5px;font-weight:900;padding:9px 18px;border-radius:999px;
  box-shadow:var(--shadow,0 10px 34px rgba(20,40,32,.28));white-space:nowrap;pointer-events:none}
.ux-av-live-chip[hidden]{display:none}
.ux-av-ring{position:absolute;inset:1px;border-radius:999px;border:3px solid #2fbf71;pointer-events:none;
  opacity:0;transform:scale(.96);transition:opacity .09s linear,transform .09s linear}
.ux-av-meter{position:absolute;top:2px;left:22%;right:22%;height:4px;border-radius:99px;pointer-events:none;
  background:rgba(255,250,240,.25);overflow:hidden;opacity:0;transition:opacity .15s}
.ux-av-meter-fill{display:block;height:100%;width:100%;border-radius:99px;transform-origin:left center;transform:scaleX(0);
  background:linear-gradient(90deg,#2fbf71 55%,var(--gold,#e9c46a) 80%,var(--coral,#ef6461))}
.ux-av-overlay{position:fixed;inset:0;z-index:58;display:grid;place-items:center;padding:16px;background:rgba(14,34,28,.55)}
.ux-av-overlay[hidden]{display:none}
.ux-av-card{width:min(94vw,392px);max-height:92dvh;overflow-y:auto;background:var(--paper,#fffaf0);border-radius:22px;
  padding:16px 18px 18px;box-shadow:0 30px 80px rgba(0,0,0,.45)}
.ux-av-card-head{display:flex;align-items:center;gap:8px}
.ux-av-card-title{margin:0;font-size:17px;font-weight:900;color:var(--teal,#173f35);flex:1}
.ux-av-x{flex:none;width:32px;height:32px;border:0;border-radius:50%;cursor:pointer;font-size:15px;font-weight:800;
  background:rgba(23,63,53,.1);color:inherit}
.ux-av-card-sub{margin:6px 0 12px;font-size:13px;line-height:1.5;color:var(--ink-soft,#5a6b63);font-weight:600}
.ux-av-level{height:16px;border-radius:99px;background:rgba(23,63,53,.12);overflow:hidden;position:relative}
.ux-av-level-fill{height:100%;width:100%;transform-origin:left center;transform:scaleX(0);border-radius:99px;
  background:linear-gradient(90deg,#2fbf71 55%,var(--gold,#e9c46a) 80%,var(--coral,#ef6461))}
.ux-av-level-peak{position:absolute;top:0;bottom:0;width:3px;background:var(--teal,#173f35);opacity:.65;left:0}
.ux-av-verdict{margin:10px 0 2px;font-size:14.5px;font-weight:900;color:var(--teal,#173f35);min-height:21px}
.ux-av-note{margin:4px 0 0;font-size:12.5px;line-height:1.5;color:var(--ink-soft,#5a6b63);font-weight:600}
.ux-av-note.ux-av-error{color:#a52a26}
.ux-av-stage{position:relative;border-radius:16px;overflow:hidden;background:#10241d;aspect-ratio:4/3}
.ux-av-stage video{width:100%;height:100%;object-fit:cover;display:block;transform:scaleX(-1)}
.ux-av-thirds{position:absolute;inset:0;pointer-events:none;
  background:linear-gradient(90deg,transparent calc(33.3% - 1px),rgba(255,255,255,.28) 33.3%,transparent calc(33.3% + 1px),
  transparent calc(66.6% - 1px),rgba(255,255,255,.28) 66.6%,transparent calc(66.6% + 1px)),
  linear-gradient(0deg,transparent calc(33.3% - 1px),rgba(255,255,255,.28) 33.3%,transparent calc(33.3% + 1px),
  transparent calc(66.6% - 1px),rgba(255,255,255,.28) 66.6%,transparent calc(66.6% + 1px))}
.ux-av-face-guide{position:absolute;left:50%;top:7%;width:44%;aspect-ratio:3/3.9;transform:translateX(-50%);
  border:2.5px dashed rgba(255,255,255,.9);border-radius:50%;pointer-events:none;
  box-shadow:0 0 0 999px rgba(10,25,20,.18)}
.ux-av-stage-cap{position:absolute;left:50%;bottom:9px;transform:translateX(-50%);white-space:nowrap;pointer-events:none;
  background:rgba(10,25,20,.72);color:#fff;font-size:12px;font-weight:800;padding:4px 12px;border-radius:999px}
.ux-av-actions{display:flex;gap:8px;margin-top:16px;flex-wrap:wrap}
.ux-av-btn{flex:1;min-width:118px;border:0;cursor:pointer;font:inherit;font-size:14px;font-weight:900;
  padding:11px 14px;border-radius:13px;background:rgba(23,63,53,.1);color:var(--teal,#173f35)}
.ux-av-btn.ux-av-primary{background:var(--mint,#2a9d8f);color:#fff}
.ux-av-btn[disabled]{opacity:.55;cursor:default}
/* Mobile bottom bar. #office is position:fixed inset:0 with html,body at
   height:100%, i.e. the LARGE viewport: on a real phone its bottom edge
   sits under the browser toolbar / home indicator, so a bar anchored
   14px from that edge is simply not on screen. Fix: size the office with
   100dvh and pin #controls fixed above the visual-viewport gap
   (--ux-av-vv-gap, set from visualViewport in JS: keyboard height or
   toolbar overlay) plus the safe area. Buttons flex to fit the width:
   the bar content was 392px wide, wider than a 360/390px phone, so it
   scrolled sideways and cut buttons off. #office #controls specificity
   beats the plain #controls rules in style.css / ux-mobile.js. */
:root{--ux-av-vv-gap:0px}
@keyframes ux-av-busy{50%{opacity:.45}}
@media(max-width:760px), (max-height:500px) and (pointer:coarse){
  html,body{height:100dvh}
  #office{height:100dvh;bottom:auto}
  #office #controls{position:fixed;left:6px;right:6px;width:auto;max-width:none;
    transform:none;overflow:visible;justify-content:space-between;z-index:48;
    bottom:calc(var(--ux-av-vv-gap,0px) + env(safe-area-inset-bottom,0px) + 10px);
    gap:2px;padding:6px}
  #office #controls .ctl-btn{flex:1 1 0;min-width:0;min-height:50px;padding:6px 2px 4px}
  #office #controls .ctl-wrap{flex:1 1 0;display:flex;min-width:0}
  #office #controls .ctl-wrap .ctl-btn{flex:1 1 0;width:100%}
  #office #controls .ctl-label{font-size:9.5px;letter-spacing:-.02em;max-width:100%;
    overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  #office #controls .ctl-btn[aria-busy="true"]{animation:ux-av-busy .9s ease-in-out infinite}
}
@media(prefers-reduced-motion:reduce){#office #controls .ctl-btn[aria-busy="true"]{animation:none}}
/* Mobile AV tools (Hold to talk / Test mic / Preview cam): collapsed to a
   single 44px toggle at the side, above the interact button and clear of
   the centre, toasts and the Stand prompt. The panel only opens on tap
   and closes on any tap outside it (JS below). Desktop keeps the full
   toolbar and never shows the toggle. */
.ux-av-toolbar-toggle{display:none}
@media(max-width:760px), (max-height:500px) and (pointer:coarse){
  body #office .ux-av-toolbar{inset-inline-end:calc(68px + env(safe-area-inset-right,0px));
    bottom:calc(var(--ux-av-vv-gap,0px) + env(safe-area-inset-bottom,0px) + 164px);
    width:auto;padding:0;gap:3px;background:transparent;box-shadow:none;
    align-items:flex-end;z-index:47}
  body #office .ux-av-toolbar .ux-av-tool{display:none}
  body #office .ux-av-toolbar .ux-av-toolbar-toggle{display:flex;order:4;
    width:44px;height:44px;padding:0;border-radius:50%;align-items:center;justify-content:center;
    background:var(--glass-dark,rgba(23,63,53,.88));
    box-shadow:var(--shadow,0 10px 34px rgba(20,40,32,.28))}
  body #office .ux-av-toolbar .ux-av-toolbar-toggle span{display:none}
  body #office .ux-av-toolbar.ux-av-open{background:var(--glass-dark,rgba(23,63,53,.88));
    padding:6px;border-radius:18px;align-items:stretch;
    box-shadow:var(--shadow,0 10px 34px rgba(20,40,32,.28))}
  body #office .ux-av-toolbar.ux-av-open .ux-av-tool{display:flex;justify-content:flex-start;
    padding:9px 10px;font-size:12px}
  body #office .ux-av-toolbar.ux-av-open .ux-av-tool span{display:inline}
  body #office .ux-av-toolbar.ux-av-open .ux-av-ptt{order:1}
  body #office .ux-av-toolbar.ux-av-open .ux-av-mic-test{order:2}
  body #office .ux-av-toolbar.ux-av-open .ux-av-cam-preview{order:3}
  body #office .ux-av-toolbar.ux-av-open .ux-av-toolbar-toggle{width:auto;height:36px;
    border-radius:12px;padding:8px 10px;justify-content:flex-start;background:transparent;box-shadow:none}
  body #office .ux-av-toolbar.ux-av-open .ux-av-toolbar-toggle span{display:inline}
}
@media(max-height:500px) and (pointer:coarse){
  body #office .ux-av-toolbar{bottom:calc(var(--ux-av-vv-gap,0px) + env(safe-area-inset-bottom,0px) + 140px)}
  body #office .ux-av-toolbar.ux-av-open .ux-av-tool{padding:7px 10px}
}
@media(max-width:760px){
  .ux-av-roster{top:calc(96px + env(safe-area-inset-top));inset-inline-start:8px;width:168px;padding:7px 9px 8px}
  .ux-av-toolbar{inset-inline-end:64px;bottom:calc(196px + env(safe-area-inset-bottom));padding:5px}
  .ux-av-tool{font-size:11.5px;padding:8px 10px;gap:6px}
  .ux-av-tool kbd{display:none}
  .ux-av-live-chip{bottom:calc(196px + env(safe-area-inset-bottom));font-size:12.5px}
}
@media(prefers-reduced-motion:reduce){.ux-av-ptt.ux-av-live{animation:none}.ux-av-ring{transition:none}}
/* ---- wave100 E13-E16 ---- */
/* E13 video tiles */
#office #video-bar{gap:12px;padding:6px}
#office #video-bar .tile{width:176px;height:124px;border-radius:20px;border:3px solid rgba(255,250,240,.65);
  background:linear-gradient(150deg,#2a6b58,#123129);box-shadow:0 16px 38px rgba(10,30,24,.45)}
#office #video-bar .tile.me{border-color:var(--gold,#e9c46a)}
#office #video-bar .tile.ux-av-speaking{border-color:#2fbf71;box-shadow:0 0 0 4px rgba(47,191,113,.55),0 16px 38px rgba(10,30,24,.45)}
#office #video-bar .tile .tile-name{left:0;right:0;bottom:0;border-radius:0;padding:16px 12px 8px;
  font-size:13.5px;font-weight:900;background:linear-gradient(transparent,rgba(8,22,17,.88))}
#office #video-bar .tile .tile-mic{top:8px;inset-inline-end:8px;width:32px;height:32px;font-size:15px;
  background:#c0392b;border:2px solid rgba(255,255,255,.75)}
#office #video-bar .tile.ux-av-mic-live .tile-mic{background:#1c9d5f}
#office #video-bar .tile .tile-ph canvas{width:78px;height:78px}
.ux-av-you-badge{position:absolute;top:8px;inset-inline-start:8px;z-index:2;background:var(--gold,#e9c46a);
  color:#4a3510;font-size:10.5px;font-weight:900;letter-spacing:.05em;padding:3px 9px;border-radius:999px}
.ux-av-spot-hint{position:absolute;bottom:36px;inset-inline-start:8px;z-index:2;background:rgba(8,22,17,.72);
  color:#fff7ea;font-size:10.5px;font-weight:800;padding:3px 9px;border-radius:999px;opacity:0;transition:opacity .15s}
#office #video-bar .tile:hover .ux-av-spot-hint{opacity:1}
@media(hover:none){.ux-av-spot-hint{opacity:.92}}
@media(max-width:760px){
  #office #video-bar .tile{width:128px;height:94px;border-radius:16px}
  #office #video-bar .tile .tile-name{font-size:12px;padding:12px 9px 6px}
  .ux-av-spot-hint{display:none}
}
/* E14 mic/cam key badges + state colors */
#mic-btn,#cam-btn{position:relative}
.ux-av-key{position:absolute;top:-7px;inset-inline-end:-4px;z-index:3;min-width:20px;height:20px;padding:0 5px;
  display:grid;place-items:center;border-radius:7px;background:#fff7ea;color:#173f35;
  font-size:11px;font-weight:900;box-shadow:0 3px 8px rgba(0,0,0,.35);pointer-events:none}
#controls .ctl-btn.on .ctl-label{color:#b9f4d4}
#controls .ctl-btn.off .ctl-label{opacity:.85}
#mic-btn.on,#cam-btn.on{box-shadow:inset 0 0 0 2px rgba(47,191,113,.9)}
/* E15 earshot roster */
.ux-av-roster{width:224px;border:2px solid rgba(42,157,143,.35);border-radius:19px}
.ux-av-roster-title{font-size:13.5px}
.ux-av-roster-title::before{content:"🎧 "}
.ux-av-roster-mic{padding:6px 9px;border-radius:10px;background:rgba(23,63,53,.08);font-weight:800}
.ux-av-roster-mic.ux-av-live{background:#dff2e9;color:#14634a}
.ux-av-roster-row{padding:4px 2px}
.ux-av-bars{display:inline-flex;align-items:flex-end;gap:2px;flex:none;height:14px}
.ux-av-bars i{width:4px;border-radius:2px;background:rgba(23,63,53,.18)}
.ux-av-bars i:nth-child(1){height:5px}.ux-av-bars i:nth-child(2){height:9px}.ux-av-bars i:nth-child(3){height:14px}
.ux-av-bars i.on{background:#2a9d8f}
.ux-av-bars[data-level="3"] i.on{background:#1c9d5f}
/* E16 labeled voice-tools pill + descriptions */
body #office .ux-av-toolbar .ux-av-toolbar-toggle{width:auto;height:48px;padding:0 16px;border-radius:999px;
  gap:8px;font-size:13px;font-weight:900;color:#fff7ea}
body #office .ux-av-toolbar .ux-av-toolbar-toggle span{display:inline}
.ux-av-tool-desc{display:none}
body #office .ux-av-toolbar.ux-av-open{width:min(252px,calc(100vw - 24px))}
body #office .ux-av-toolbar.ux-av-open .ux-av-tool{flex-wrap:wrap;row-gap:1px;padding:10px 12px}
body #office .ux-av-toolbar.ux-av-open .ux-av-tool-desc{display:block;flex-basis:100%;
  font-size:11px;font-weight:600;opacity:.78;padding-inline-start:24px;line-height:1.35;white-space:normal}
@media(max-width:760px){
  body #office .ux-av-toolbar .ux-av-toolbar-toggle{height:48px;padding:0 14px}
  .ux-av-roster{width:190px}
}
`;
    document.head.appendChild(style);

    const root = document.createElement("div");
    root.id = "ux-av-root";
    root.className = "ux-av-root";
    // Inside #office so everything hides on the login screen automatically.
    (byId("office") || document.body).appendChild(root);

    const el = (tag, cls, text) => {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    };
    const ICON = {
      ear: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 10a6 6 0 1 1 12 0c0 4-3 4.5-3 8a3 3 0 0 1-6 0"/><path d="M9.5 10a2.5 2.5 0 1 1 5 0c0 2-1.6 2.4-1.6 4.5"/></svg>',
      mic: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
      cam: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="13" height="10" rx="2.5"/><path d="M16 10.5 21 7v10l-5-3.5"/></svg>',
    };

    // ---------- shared audio-level plumbing ----------
    let audioCtx = null;
    function ensureAudioCtx() {
      try {
        if (!audioCtx) {
          const AC = window.AudioContext || window.webkitAudioContext;
          if (!AC) return null;
          audioCtx = new AC();
        }
        if (audioCtx.state === "suspended") audioCtx.resume().catch(() => {});
        return audioCtx;
      } catch (_) { return null; }
    }
    // One analyser per stream; caller owns disconnect(). Returns null if unavailable.
    function makeLevelMeter(stream) {
      try {
        const ac = ensureAudioCtx();
        if (!ac || !stream) return null;
        const source = ac.createMediaStreamSource(stream);
        const analyser = ac.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.55;
        source.connect(analyser);
        const buf = new Float32Array(analyser.fftSize);
        const byteBuf = new Uint8Array(analyser.fftSize);
        let smooth = 0;
        return {
          level() {
            try {
              let sum = 0;
              if (analyser.getFloatTimeDomainData) {
                analyser.getFloatTimeDomainData(buf);
                for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
              } else {
                analyser.getByteTimeDomainData(byteBuf);
                for (let i = 0; i < byteBuf.length; i++) { const v = (byteBuf[i] - 128) / 128; sum += v * v; }
              }
              const rms = Math.sqrt(sum / analyser.fftSize);
              const raw = clamp01(rms * 3.4);
              smooth = raw > smooth ? smooth + (raw - smooth) * 0.65 : smooth + (raw - smooth) * 0.18;
              return smooth;
            } catch (_) { return 0; }
          },
          disconnect() { try { source.disconnect(); } catch (_) {} try { analyser.disconnect(); } catch (_) {} },
        };
      } catch (_) { return null; }
    }
    function stopStream(stream) {
      try { stream?.getTracks?.().forEach((t) => { try { t.stop(); } catch (_) {} }); } catch (_) {}
    }
    function humanMediaError(err, kind) {
      const name = err?.name || "";
      const noun = kind === "cam" ? "Camera" : "Microphone";
      if (!navigator.mediaDevices?.getUserMedia)
        return noun + " access needs a secure (HTTPS) page in a modern browser. Nothing was turned on.";
      if (name === "NotAllowedError" || name === "SecurityError")
        return noun + " access was blocked. Allow it in your browser's site settings (the icon by the address bar), then try again. Nothing was turned on.";
      if (name === "NotFoundError" || name === "OverconstrainedError")
        return "No " + noun.toLowerCase() + " was found on this device. Plug one in or pick another in Settings, then try again.";
      if (name === "NotReadableError" || name === "AbortError")
        return "Your " + noun.toLowerCase() + " seems busy in another app or tab. Close that, then try again.";
      return "The " + noun.toLowerCase() + " could not be started. Check the device and browser permission, then try again.";
    }
    const micConstraints = () => {
      try { if (rtc?.micConstraints) return rtc.micConstraints(); } catch (_) {}
      return { audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } };
    };
    const camConstraints = () => {
      try { if (rtc?.camConstraints) return rtc.camConstraints(); } catch (_) {}
      return { video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" } };
    };

    // ---------- toolbar (entry points for 17, 18, 20) ----------
    const toolbar = el("div", "ux-av-toolbar");
    toolbar.setAttribute("role", "group");
    toolbar.setAttribute("aria-label", "Voice and video tools");
    const pttBtn = el("button", "ux-av-tool ux-av-ptt");
    pttBtn.type = "button";
    pttBtn.innerHTML = ICON.mic + "<span>Hold to talk</span><kbd>V</kbd>";
    pttBtn.title = "Push-to-talk: hold this button or the V key to speak, release to mute";
    pttBtn.setAttribute("aria-label", "Push-to-talk. Hold to speak, release to mute. Shortcut: hold V.");
    pttBtn.setAttribute("aria-pressed", "false");
    const micTestBtn = el("button", "ux-av-tool ux-av-mic-test");
    micTestBtn.type = "button";
    micTestBtn.innerHTML = ICON.ear + "<span>Test mic</span>";
    micTestBtn.title = "Check your microphone level before turning it on";
    const camPrevBtn = el("button", "ux-av-tool ux-av-cam-preview");
    camPrevBtn.type = "button";
    camPrevBtn.innerHTML = ICON.cam + "<span>Preview cam</span>";
    camPrevBtn.title = "See yourself and frame your shot before turning the camera on";
    // Mobile only (CSS hides it on desktop): the tools stay collapsed
    // behind this one small side button until the user asks for them.
    const toolbarToggle = el("button", "ux-av-tool ux-av-toolbar-toggle");
    toolbarToggle.type = "button";
    toolbarToggle.innerHTML = ICON.mic + "<span>Voice tools</span>";
    toolbarToggle.title = "Voice and video tools";
    toolbarToggle.setAttribute("aria-label", "Voice and video tools");
    toolbarToggle.setAttribute("aria-expanded", "false");
    // wave100 E16: one-line description under each voice tool.
    const addDesc = (btn, text) => btn.appendChild(el("span", "ux-av-tool-desc", text));
    addDesc(pttBtn, "Hold V (or this button) — mic only, never camera.");
    addDesc(micTestBtn, "Private level check. Nobody can hear you.");
    addDesc(camPrevBtn, "Private framing check. Nobody can see you.");
    toolbar.append(pttBtn, micTestBtn, camPrevBtn, toolbarToggle);
    // Voice-tools pill/section removed at the owner's request: the
    // toolbar is never mounted. Hold-V push-to-talk and the bottom
    // mic/camera buttons remain; mic-test/preview stay reachable via
    // Settings through the module API below.
    const setToolbarOpen = (open) => {
      toolbar.classList.toggle("ux-av-open", !!open);
      toolbarToggle.setAttribute("aria-expanded", String(!!open));
    };
    toolbarToggle.addEventListener("click", () => {
      setToolbarOpen(!toolbar.classList.contains("ux-av-open"));
    });
    // Tap anywhere outside the open panel closes it; Escape too.
    document.addEventListener("pointerdown", (e) => {
      try {
        if (!toolbar.classList.contains("ux-av-open")) return;
        if (e.target instanceof Element && toolbar.contains(e.target)) return;
        setToolbarOpen(false);
      } catch (_) {}
    }, { passive: true });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && toolbar.classList.contains("ux-av-open")) setToolbarOpen(false);
    });

    const liveChip = el("div", "ux-av-live-chip", "You are live - release to mute");
    liveChip.hidden = true;
    liveChip.setAttribute("role", "status");
    root.appendChild(liveChip);

    // ---------- mobile bottom bar: visual-viewport pinning ----------
    // gap = how much of the layout viewport is covered at the bottom by
    // the keyboard or an overlaying browser toolbar. The injected CSS
    // lifts #controls by exactly that much (+ safe area + 10px), so the
    // mic button is always on the visible part of the screen. Also mirrors
    // rtc pending state onto aria-busy for the busy pulse.
    let lastVvGap = -1, lastBusy = "";
    function syncControlsViewport() {
      try {
        const vv = window.visualViewport;
        let gap = vv ? Math.max(0, window.innerHeight - (vv.height + vv.offsetTop)) : 0;
        gap = Math.min(gap, Math.max(0, window.innerHeight - 140));
        gap = Math.round(gap);
        if (gap !== lastVvGap) {
          lastVvGap = gap;
          document.documentElement.style.setProperty("--ux-av-vv-gap", gap + "px");
        }
        const local = rtc?.localState?.() || {};
        const busy = (local.micPending ? "m" : "") + (local.camPending ? "c" : "");
        if (busy !== lastBusy) {
          lastBusy = busy;
          byId("mic-btn")?.setAttribute("aria-busy", String(!!local.micPending));
          byId("cam-btn")?.setAttribute("aria-busy", String(!!local.camPending));
        }
      } catch (_) { /* bar pinning must never break the office */ }
    }
    try {
      window.visualViewport?.addEventListener?.("resize", syncControlsViewport);
      window.visualViewport?.addEventListener?.("scroll", syncControlsViewport);
      window.addEventListener("resize", syncControlsViewport);
      window.addEventListener("orientationchange", syncControlsViewport);
    } catch (_) {}
    syncControlsViewport();

    // ---------- 16. "You can hear" roster ----------
    const roster = el("section", "ux-av-roster");
    roster.setAttribute("aria-label", "Teammates you can hear");
    const rosterHead = el("button", "ux-av-roster-head");
    rosterHead.type = "button";
    rosterHead.title = "Teammates close enough to hear, and who can hear you";
    const rosterTitle = el("span", "ux-av-roster-title", "You can hear");
    const rosterCount = el("span", "ux-av-roster-count ux-av-zero", "0");
    const rosterChev = el("span", "ux-av-roster-chev", "\u25BE");
    rosterHead.append(rosterTitle, rosterCount, rosterChev);
    const rosterBody = el("div", "ux-av-roster-body");
    const rosterMic = el("p", "ux-av-roster-mic", "Your mic is off");
    const rosterList = el("ul", "ux-av-roster-list");
    const rosterEmpty = el("p", "ux-av-roster-empty", "Nobody is in earshot. Walk up to a teammate to talk.");
    rosterBody.append(rosterMic, rosterList, rosterEmpty);
    roster.append(rosterHead, rosterBody);
    root.appendChild(roster);
    if (store.get("roster-collapsed") === "1") roster.classList.add("ux-av-collapsed");
    rosterHead.setAttribute("aria-expanded", String(!roster.classList.contains("ux-av-collapsed")));
    rosterHead.addEventListener("click", () => {
      const collapsed = roster.classList.toggle("ux-av-collapsed");
      rosterHead.setAttribute("aria-expanded", String(!collapsed));
      store.set("roster-collapsed", collapsed ? "1" : "0");
    });

    let rosterKey = "";
    function renderRoster(scene) {
      try {
        const near = new Set((typeof ctx.nearIds === "function" ? ctx.nearIds() : []) || []);
        const peers = (typeof ctx.peers === "function" ? ctx.peers() : []) || [];
        const me = (typeof ctx.me === "function" ? ctx.me() : null) || null;
        // Precise distance comes from the tick scene (slot -> dist); fall back to positions.
        const distBySlot = new Map();
        for (const sp of scene?.peers || []) if (sp && sp.slot != null) distBySlot.set(sp.slot, sp.dist);
        const rows = [];
        for (const p of peers) {
          if (!p || !near.has(p.id)) continue;
          let dist = distBySlot.get(p.slot);
          if (typeof dist !== "number" || !isFinite(dist)) {
            dist = me && typeof p.x === "number" ? Math.hypot(p.x - me.x, p.y - me.y) : null;
          }
          let speaking = false, muted = false;
          try { speaking = !!S.qualityByPeer?.get?.(p.id)?.speaking; } catch (_) {}
          try {
            const a = S.remoteStreams?.get?.(p.id)?.getAudioTracks?.()[0];
            muted = !a || a.muted || !a.enabled;
          } catch (_) {}
          rows.push({ id: p.id, name: String(p.name || "Teammate"), dist, speaking, muted });
        }
        rows.sort((a, b) => (a.dist ?? 99) - (b.dist ?? 99));
        const micOn = !!rtc?.micOn;
        const key = rows.map((r) => [r.id, r.name, r.speaking ? 1 : 0, r.muted ? 1 : 0,
          r.dist == null ? "-" : Math.round(r.dist * 2)].join(":")).join("|") + "#" + (micOn ? 1 : 0);
        if (key === rosterKey) return;
        rosterKey = key;
        rosterCount.textContent = String(rows.length);
        rosterCount.classList.toggle("ux-av-zero", rows.length === 0);
        rosterMic.textContent = micOn
          ? (rows.length ? "Your mic is on - they can hear you" : "Your mic is on - nobody is close enough to hear")
          : "Your mic is off";
        rosterMic.classList.toggle("ux-av-live", micOn && rows.length > 0);
        rosterEmpty.hidden = rows.length > 0;
        roster.classList.toggle("ux-av-empty", rows.length === 0);
        rosterList.textContent = "";
        for (const r of rows.slice(0, 8)) {
          const li = el("li", "ux-av-roster-row");
          const dot = el("span", "ux-av-dot" + (r.speaking ? " ux-av-speaking" : r.muted ? " ux-av-muted" : ""));
          dot.title = r.speaking ? "Speaking now" : r.muted ? "Mic off" : "Mic on";
          const name = el("span", "ux-av-roster-name", r.name);
          name.title = r.name;
          const dist = el("span", "ux-av-roster-dist",
            r.dist == null ? "nearby" : (r.dist < 0.95 ? "right here" : r.dist.toFixed(1) + " m"));
          // wave100 E15: earshot signal bars (closer = more bars).
          const level = r.dist == null ? 2 : r.dist < 1.6 ? 3 : r.dist < 3.2 ? 2 : 1;
          const bars = el("span", "ux-av-bars");
          bars.dataset.level = String(level);
          bars.title = level === 3 ? "Very clear" : level === 2 ? "Clear" : "Faint — step closer";
          for (let i = 0; i < 3; i++) bars.appendChild(el("i", i < level ? "on" : ""));
          li.append(dot, name, bars, dist);
          rosterList.appendChild(li);
        }
        if (rows.length > 8) {
          const li = el("li", "ux-av-roster-row");
          li.append(el("span", "ux-av-dot"), el("span", "ux-av-roster-name", "+" + (rows.length - 8) + " more nearby"));
          rosterList.appendChild(li);
        }
      } catch (_) { /* roster must never break the office */ }
    }

    // ---------- 19. Own speaking ring + meter on the mic button ----------
    // Children of #mic-btn: app.js rewrites the button's className, not its children.
    let ring = null, meterFill = null, meterTrack = null;
    try {
      const micBtn = byId("mic-btn");
      if (micBtn && !micBtn.querySelector(".ux-av-ring")) {
        ring = el("span", "ux-av-ring");
        ring.setAttribute("aria-hidden", "true");
        meterTrack = el("span", "ux-av-meter");
        meterTrack.setAttribute("aria-hidden", "true");
        meterFill = el("span", "ux-av-meter-fill");
        meterTrack.appendChild(meterFill);
        micBtn.append(ring, meterTrack);
      }
      // wave100 E14: V / C key badges on the mic and camera buttons.
      for (const [id, key] of [["mic-btn", "V"], ["cam-btn", "C"]]) {
        const btn = byId(id);
        if (btn && !btn.querySelector(".ux-av-key")) {
          const badge = el("span", "ux-av-key", key);
          badge.setAttribute("aria-hidden", "true");
          btn.appendChild(badge);
        }
      }
    } catch (_) {}
    // wave100 E13: tile state decoration (speaking ring, mic color, badges).
    // Tiles are rebuilt by app.js, so this runs on tick and only touches
    // classes / adds a badge once per tile node.
    function decorateTiles() {
      try {
        const bar = byId("video-bar");
        if (!bar) return;
        for (const tile of bar.querySelectorAll(".tile")) {
          const mic = tile.querySelector(".tile-mic");
          const live = !!mic && !/🔇|🚫/.test(mic.textContent || "");
          tile.classList.toggle("ux-av-mic-live", live);
          let speaking = false;
          try { speaking = !!S.qualityByPeer?.get?.(tile.dataset.key)?.speaking; } catch (_) {}
          if (tile.classList.contains("me")) speaking = !!rtc?.micOn && ownLevel > 0.07;
          tile.classList.toggle("ux-av-speaking", speaking);
          if (tile.classList.contains("me")) {
            if (!tile.querySelector(".ux-av-you-badge"))
              tile.appendChild(el("span", "ux-av-you-badge", "YOU"));
          } else if (!tile.querySelector(".ux-av-spot-hint")) {
            tile.appendChild(el("span", "ux-av-spot-hint", "Tap to spotlight"));
          }
        }
      } catch (_) {}
    }
    let ownMeter = null, ownMeterTrack = null, ownRaf = 0, ownLevel = 0;
    function bindOwnMeter() {
      try {
        const track = rtc?.micTrack || null;
        if (track === ownMeterTrack) return;
        if (ownMeter) { ownMeter.disconnect(); ownMeter = null; }
        ownMeterTrack = track;
        if (track && track.readyState === "live" && typeof MediaStream !== "undefined") {
          ownMeter = makeLevelMeter(new MediaStream([track]));
        }
      } catch (_) { ownMeter = null; }
    }
    function ownLoop() {
      ownRaf = 0;
      try {
        bindOwnMeter();
        const micOn = !!rtc?.micOn;
        const target = micOn && ownMeter ? ownMeter.level() : 0;
        ownLevel = target > ownLevel ? target : ownLevel * 0.82;
        if (ownLevel < 0.004) ownLevel = 0;
        if (ring) {
          const speaking = micOn && ownLevel > 0.07;
          ring.style.opacity = micOn ? String(0.25 + ownLevel * 0.75) : "0";
          ring.style.transform = "scale(" + (0.96 + ownLevel * 0.09).toFixed(3) + ")";
          ring.style.borderColor = speaking ? "#2fbf71" : "rgba(255,250,240,.55)";
        }
        if (meterTrack) meterTrack.style.opacity = micOn ? "1" : "0";
        if (meterFill) meterFill.style.transform = "scaleX(" + ownLevel.toFixed(3) + ")";
        if (micOn || ownLevel > 0) ownRaf = requestAnimationFrame(ownLoop);
      } catch (_) { /* silent */ }
    }
    function kickOwnLoop() { if (!ownRaf) { try { ownRaf = requestAnimationFrame(ownLoop); } catch (_) {} } }
    // AudioContext may start suspended until a gesture; resume on the next one.
    const resumeOnGesture = () => { ensureAudioCtx(); kickOwnLoop(); };
    window.addEventListener("pointerdown", resumeOnGesture, { passive: true });
    window.addEventListener("keydown", resumeOnGesture);

    // ---------- 17 + 20. Mic test / camera preview dialog ----------
    const overlay = el("div", "ux-av-overlay");
    overlay.hidden = true;
    const card = el("div", "ux-av-card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    const cardHead = el("div", "ux-av-card-head");
    const cardTitle = el("h2", "ux-av-card-title", "");
    const closeBtn = el("button", "ux-av-x", "\u2715");
    closeBtn.type = "button";
    closeBtn.title = "Close and stop the test";
    closeBtn.setAttribute("aria-label", "Close and stop");
    cardHead.append(cardTitle, closeBtn);
    const cardSub = el("p", "ux-av-card-sub", "");
    const cardBody = el("div", "ux-av-card-body");
    const actions = el("div", "ux-av-actions");
    const primaryBtn = el("button", "ux-av-btn ux-av-primary", "");
    primaryBtn.type = "button";
    const stopBtn = el("button", "ux-av-btn", "Stop test");
    stopBtn.type = "button";
    const doneBtn = el("button", "ux-av-btn", "Close");
    doneBtn.type = "button";
    actions.append(primaryBtn, stopBtn, doneBtn);
    card.append(cardHead, cardSub, cardBody, actions);
    overlay.appendChild(card);
    root.appendChild(overlay);

    // kind: "mic" | "cam"; ownStream is ours to stop, borrowed means rtc's live track.
    let panel = null; // {kind, stream, borrowed, meter, raf, timer, opener, peak, startedAt, verdictEl, fillEl, peakEl, noteEl, videoEl}
    function teardownPanelStream() {
      if (!panel) return;
      if (panel.raf) cancelAnimationFrame(panel.raf);
      if (panel.timer) clearTimeout(panel.timer);
      if (panel.meter) panel.meter.disconnect();
      if (panel.videoEl) { try { panel.videoEl.srcObject = null; } catch (_) {} }
      if (!panel.borrowed) stopStream(panel.stream); // fully close our test/preview tracks
      panel.stream = null; panel.meter = null; panel.raf = 0; panel.timer = 0;
    }
    function closePanel() {
      if (!panel && overlay.hidden) return;
      const opener = panel?.opener;
      teardownPanelStream();
      panel = null;
      overlay.hidden = true;
      cardBody.textContent = "";
      try { opener?.focus?.(); } catch (_) {}
    }
    closeBtn.addEventListener("click", closePanel);
    doneBtn.addEventListener("click", closePanel);
    overlay.addEventListener("pointerdown", (e) => { if (e.target === overlay) closePanel(); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !overlay.hidden) { e.preventDefault(); closePanel(); }
    });
    stopBtn.addEventListener("click", () => {
      if (!panel) return;
      teardownPanelStream();
      panel.noteEl.textContent = panel.borrowed
        ? "Closed. Your live " + (panel.kind === "cam" ? "camera" : "microphone") + " stays on - use the main button to turn it off."
        : "Test stopped and the device is released. Nothing is being captured.";
      panel.noteEl.classList.remove("ux-av-error");
      if (panel.verdictEl) panel.verdictEl.textContent = "Stopped";
      stopBtn.disabled = true;
      primaryBtn.disabled = panel.kind === "mic" ? !!rtc?.micOn : !!rtc?.camOn;
    });

    async function openPanel(kind, opener) {
      closePanel(); // opening one always stops the other: never two local captures
      const isMic = kind === "mic";
      panel = { kind, stream: null, borrowed: false, meter: null, raf: 0, timer: 0,
        opener, peak: 0, startedAt: Date.now(), verdictEl: null, fillEl: null,
        peakEl: null, noteEl: null, videoEl: null };
      const mine = panel;
      cardTitle.textContent = isMic ? "Test your microphone" : "Preview your camera";
      card.setAttribute("aria-label", cardTitle.textContent);
      cardBody.textContent = "";
      primaryBtn.textContent = isMic ? "Turn on mic" : "Turn on camera";
      primaryBtn.disabled = true;
      stopBtn.disabled = false;
      stopBtn.textContent = isMic ? "Stop test" : "Stop preview";
      overlay.hidden = false;
      try { closeBtn.focus(); } catch (_) {}

      const note = el("p", "ux-av-note", "");
      mine.noteEl = note;
      let verdict = null, fill = null, peakMark = null, video = null;
      if (isMic) {
        cardSub.textContent = "This test is private - nobody can hear you. Say a few words and watch the level.";
        const level = el("div", "ux-av-level");
        level.setAttribute("role", "meter");
        level.setAttribute("aria-label", "Microphone level");
        level.setAttribute("aria-valuemin", "0");
        level.setAttribute("aria-valuemax", "100");
        level.setAttribute("aria-valuenow", "0");
        fill = el("div", "ux-av-level-fill");
        peakMark = el("div", "ux-av-level-peak");
        level.append(fill, peakMark);
        verdict = el("p", "ux-av-verdict", "Starting microphone...");
        cardBody.append(level, verdict, note);
        mine.verdictEl = verdict; mine.fillEl = fill; mine.peakEl = peakMark; mine.levelEl = level;
      } else {
        cardSub.textContent = "This preview is private - nobody can see you. Center your face in the oval, with light in front of you, not behind.";
        const stage = el("div", "ux-av-stage");
        video = document.createElement("video");
        video.autoplay = true; video.muted = true; video.playsInline = true;
        video.setAttribute("aria-label", "Your camera preview");
        const guide = el("div", "ux-av-face-guide");
        const thirds = el("div", "ux-av-thirds");
        const cap = el("span", "ux-av-stage-cap", "Center your face in the oval");
        stage.append(video, thirds, guide, cap);
        verdict = el("p", "ux-av-verdict", "Starting camera...");
        cardBody.append(stage, verdict, note);
        mine.verdictEl = verdict; mine.videoEl = video;
      }

      // Already live: meter/preview the real track, and closing must not stop it.
      const liveTrack = isMic ? rtc?.micTrack : rtc?.camTrack;
      const alreadyOn = isMic ? !!rtc?.micOn : !!rtc?.camOn;
      try {
        if (alreadyOn && liveTrack?.readyState === "live" && typeof MediaStream !== "undefined") {
          mine.stream = new MediaStream([liveTrack]);
          mine.borrowed = true;
          note.textContent = "Your " + (isMic ? "microphone" : "camera") +
            " is already on, so this shows your live " + (isMic ? "level" : "picture") +
            ". Closing this will not turn it off.";
        } else {
          if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error("unsupported"), { name: "NotSupportedError" });
          mine.stream = await navigator.mediaDevices.getUserMedia(isMic ? micConstraints() : camConstraints());
          if (panel !== mine) { stopStream(mine.stream); return; } // closed while permission was pending
          note.textContent = "Private check only - the device is released as soon as you close this.";
        }
      } catch (err) {
        if (panel !== mine) return;
        verdict.textContent = isMic ? "Microphone unavailable" : "Camera unavailable";
        note.textContent = humanMediaError(err, kind);
        note.classList.add("ux-av-error");
        stopBtn.disabled = true;
        primaryBtn.disabled = true;
        return;
      }
      if (panel !== mine) { if (!mine.borrowed) stopStream(mine.stream); return; }

      primaryBtn.disabled = alreadyOn;
      if (alreadyOn) primaryBtn.textContent = isMic ? "Mic is on" : "Camera is on";
      // Safety net: a forgotten test/preview releases the device on its own.
      mine.timer = setTimeout(() => {
        if (panel === mine) { closePanel(); toast((isMic ? "Mic test" : "Camera preview") + " closed - device released."); }
      }, 45000);

      if (isMic) {
        mine.meter = makeLevelMeter(mine.stream);
        if (!mine.meter) {
          verdict.textContent = "Level meter unavailable in this browser";
          note.textContent = "Your microphone opened fine, but this browser cannot show a live level here.";
          return;
        }
        let lastText = 0;
        const loop = () => {
          if (panel !== mine || !mine.meter) return;
          const levelNow = mine.meter.level();
          mine.peak = Math.max(levelNow, mine.peak * 0.995);
          if (fill) fill.style.transform = "scaleX(" + levelNow.toFixed(3) + ")";
          if (peakMark) peakMark.style.left = "calc(" + (mine.peak * 100).toFixed(1) + "% - 1px)";
          const now = Date.now();
          if (now - lastText > 180) {
            lastText = now;
            mine.levelEl?.setAttribute("aria-valuenow", String(Math.round(levelNow * 100)));
            const waited = now - mine.startedAt > 1600;
            verdict.textContent =
              mine.peak < 0.03 ? (waited ? "We cannot hear you yet - say something" : "Listening... say a few words")
              : mine.peak < 0.14 ? "A little quiet - move closer to the mic"
              : mine.peak > 0.92 ? "Very loud - move back a little"
              : "Sounds good";
          }
          mine.raf = requestAnimationFrame(loop);
        };
        mine.raf = requestAnimationFrame(loop);
      } else {
        try {
          video.srcObject = mine.stream;
          const p = video.play?.();
          if (p?.catch) p.catch(() => {});
          verdict.textContent = "Looking good?";
        } catch (_) {
          verdict.textContent = "Preview could not be shown";
          note.textContent = "Your camera opened, but the preview failed. Close this and use the Camera button.";
          note.classList.add("ux-av-error");
        }
      }
    }
    micTestBtn.addEventListener("click", () => { setToolbarOpen(false); openPanel("mic", micTestBtn).catch(() => {}); });
    camPrevBtn.addEventListener("click", () => { setToolbarOpen(false); openPanel("cam", camPrevBtn).catch(() => {}); });

    primaryBtn.addEventListener("click", async () => {
      if (!panel) return;
      const { kind, stream, borrowed } = panel;
      const isMic = kind === "mic";
      primaryBtn.disabled = true;
      // Hand our tested track to rtc when possible: instant, no second permission round.
      let adopted = false;
      try {
        const track = isMic ? stream?.getAudioTracks?.()[0] : stream?.getVideoTracks?.()[0];
        const adopt = isMic ? rtc?.adoptMicTrack : rtc?.adoptCamTrack;
        if (!borrowed && track?.readyState === "live" && typeof adopt === "function") {
          adopt.call(rtc, track);
          if (isMic) rtc.setMicEnabled?.(true); else rtc.setCamEnabled?.(true);
          rtc.emitLocal?.();
          adopted = isMic ? !!rtc.micOn : !!rtc.camOn;
          if (adopted) panel.borrowed = true; // track is now the real mic/camera, do not stop it
        }
      } catch (_) { adopted = false; }
      closePanel();
      if (adopted) {
        toast(isMic ? "Microphone on; nearby teammates can hear you." : "Camera on.");
        kickOwnLoop();
        return;
      }
      try {
        const on = isMic ? await rtc?.toggleMic?.() : await rtc?.toggleCam?.();
        if (on) toast(isMic ? "Microphone on; nearby teammates can hear you." : "Camera on.");
        else if (isMic ? rtc?.micDenied : rtc?.camDenied)
          toast(humanMediaError({ name: "NotAllowedError" }, kind));
      } catch (_) {}
      kickOwnLoop();
    });

    // ---------- 18. Push-to-talk (hold V or the button) ----------
    let ptt = null; // {wasOn, live}
    function pttPaint() {
      const live = !!ptt?.live, arming = !!ptt && !live;
      pttBtn.classList.toggle("ux-av-live", live);
      pttBtn.classList.toggle("ux-av-arming", arming);
      pttBtn.setAttribute("aria-pressed", String(live));
      const label = pttBtn.querySelector("span");
      if (label) label.textContent = live ? "Live - release to mute" : arming ? "Opening mic..." : "Hold to talk";
      liveChip.hidden = !live;
      liveChip.textContent = ptt?.wasOn ? "You are live" : "You are live - release to mute";
    }
    // Release fully stops the track PTT opened (device indicator out),
    // instead of leaving a muted-but-captured microphone behind.
    function pttReleaseMic() {
      try {
        if (typeof rtc?.stopMic === "function") rtc.stopMic();
        else rtc?.setMicEnabled?.(false);
      } catch (_) {}
    }
    async function pttStart() {
      if (ptt) return;
      // Push-to-talk touches the microphone ONLY: it never requests,
      // starts, enables or stops the camera, whatever state it is in.
      const wasOn = !!rtc?.micOn;
      const hadTrack = rtc?.micTrack?.readyState === "live";
      ptt = { wasOn, hadTrack, live: false };
      pttPaint();
      try {
        if (rtc?.micTrack?.readyState === "live") {
          rtc.setMicEnabled?.(true);
        } else if (typeof rtc?.toggleMic === "function") {
          const on = await rtc.toggleMic();
          if (!on) {
            if (ptt) { ptt = null; pttPaint(); }
            toast(rtc?.micDenied
              ? "Microphone permission was denied; enable it in browser settings. Everything else still works."
              : "Microphone could not be started.");
            return;
          }
        } else {
          ptt = null; pttPaint();
          toast("Microphone is not available in this browser.");
          return;
        }
      } catch (_) { ptt = null; pttPaint(); return; }
      if (!ptt) { // released while the mic was still opening: stop it at once
        if (!wasOn && !hadTrack) pttReleaseMic();
        else if (!wasOn) rtc?.setMicEnabled?.(false);
        pttPaint();
        return;
      }
      ptt.live = !!rtc?.micOn;
      pttPaint();
      kickOwnLoop();
    }
    function pttEnd() {
      if (!ptt) return;
      const { wasOn, hadTrack } = ptt;
      ptt = null;
      // Restore the exact state from before the press: a mic PTT opened is
      // fully stopped, a pre-existing muted track goes back to muted, an
      // already-open mic stays open. Camera is never touched.
      if (!wasOn && !hadTrack) pttReleaseMic();
      else if (!wasOn) rtc?.setMicEnabled?.(false);
      pttPaint();
      kickOwnLoop();
    }
    const isTyping = (e) => {
      const t = e?.target;
      if (!t) return false;
      const tag = (t.tagName || "").toLowerCase();
      return tag === "input" || tag === "textarea" || tag === "select" || t.isContentEditable === true;
    };
    window.addEventListener("keydown", (e) => {
      try {
        if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.code !== "KeyV" && (e.key || "").toLowerCase() !== "v") return;
        if (isTyping(e) || !overlay.hidden) return; // never steal typing or dialog keys
        e.preventDefault();
        pttStart().catch(() => {});
      } catch (_) {}
    });
    window.addEventListener("keyup", (e) => {
      try {
        if (e.code === "KeyV" || (e.key || "").toLowerCase() === "v") pttEnd();
      } catch (_) {}
    });
    pttBtn.addEventListener("pointerdown", (e) => {
      try { e.preventDefault(); pttBtn.setPointerCapture?.(e.pointerId); } catch (_) {}
      pttStart().catch(() => {});
    });
    for (const ev of ["pointerup", "pointercancel", "lostpointercapture"])
      pttBtn.addEventListener(ev, pttEnd);
    pttBtn.addEventListener("contextmenu", (e) => e.preventDefault());
    pttBtn.addEventListener("keydown", (e) => {
      if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); pttStart().catch(() => {}); }
    });
    pttBtn.addEventListener("keyup", (e) => {
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); pttEnd(); }
    });
    window.addEventListener("blur", pttEnd);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") { pttEnd(); closePanel(); }
    });
    window.addEventListener("pagehide", () => { pttEnd(); closePanel(); });

    // ---------- wiring ----------
    let lastScene = null;
    try {
      ctx.on?.("tick", (scene) => {
        lastScene = scene || lastScene;
        renderRoster(lastScene);
        decorateTiles();
        bindOwnMeter();
        kickOwnLoop();
        syncControlsViewport();
      });
      ctx.on?.("join", () => { renderRoster(lastScene); decorateTiles(); kickOwnLoop(); syncControlsViewport(); });
    } catch (_) {}
    renderRoster(null);
    pttPaint();

    return {
      openMicTest: () => openPanel("mic", micTestBtn),
      openCameraPreview: () => openPanel("cam", camPrevBtn),
      closePanel,
      roster: () => roster,
      syncControlsViewport,
      setToolbarOpen,
    };
  } catch (_) {
    return null; // voice/video helpers must never block joining or moving
  }
}
