// Nestwork spotlight zoom: tap/click any video or screen-share tile (local
// or remote) to open it large — a centered modal on desktop, a bottom sheet
// on phones. Inside: pinch zoom, drag pan, double-tap reset, mouse wheel
// and drag on desktop, Escape / backdrop tap / close button to dismiss.
//
// The enlarged view is a second <video> bound to the very same MediaStream
// as the tile, so opening/closing never stops, restarts or renegotiates a
// track; the tile keeps playing underneath untouched. If the tile goes away
// (peer left, camera/screen stopped) the sheet closes itself; if the tile
// swaps source (camera -> screen) the sheet follows the new stream.

const MIN_SCALE = 1;
const MAX_SCALE = 6;
const DOUBLE_TAP_SCALE = 2.5;

const CSS = `
#video-bar .tile:has(> video){cursor:zoom-in}
#video-bar .tile:focus-visible{outline:3px solid #f4a259;outline-offset:2px}
.sz-expand{
  position:absolute;bottom:6px;inset-inline-end:6px;z-index:3;pointer-events:none;
  width:28px;height:28px;border-radius:9px;display:grid;place-items:center;
  background:rgba(10,25,20,.68);color:#fff7ea;font-size:15px;font-weight:800;line-height:1;
}
.sz-overlay{
  position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;
  padding:24px;background:rgba(6,18,14,.72);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);
  animation:sz-fade .18s ease-out;
}
.sz-overlay.sz-closing{opacity:0;transition:opacity .16s ease-in}
@keyframes sz-fade{from{opacity:0}}
.sz-card{
  position:relative;width:min(1120px,94vw);height:min(88dvh,calc(94vw * .74));min-height:320px;
  border-radius:22px;overflow:hidden;background:#0b1512;
  box-shadow:0 30px 80px rgba(0,0,0,.55),0 0 0 1px rgba(255,247,234,.14);
  animation:sz-pop .22s cubic-bezier(.2,.9,.3,1.2);
}
@keyframes sz-pop{from{transform:scale(.94) translateY(10px);opacity:.4}}
.sz-stage{
  position:absolute;inset:0;overflow:hidden;touch-action:none;cursor:grab;
  -webkit-touch-callout:none;-webkit-user-select:none;user-select:none;
  background:radial-gradient(120% 120% at 50% 40%,#173f35 0%,#0b1512 70%);
}
.sz-stage.sz-dragging{cursor:grabbing}
.sz-pan{position:absolute;inset:0;will-change:transform}
.sz-video{width:100%;height:100%;display:block;object-fit:contain;background:transparent}
.sz-video.mirror{transform:scaleX(-1)}
.sz-title{
  position:absolute;top:14px;inset-inline-start:14px;z-index:5;max-width:min(70%,420px);
  padding:8px 14px;border-radius:999px;background:rgba(10,25,20,.72);color:#fff7ea;
  font-size:14px;font-weight:800;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  pointer-events:none;
}
.sz-close{
  position:absolute;top:12px;inset-inline-end:12px;z-index:6;
  width:48px;height:48px;min-width:48px;min-height:48px;border-radius:50%;border:0;
  background:rgba(10,25,20,.78);color:#fff7ea;font-size:20px;font-weight:800;line-height:1;
  display:grid;place-items:center;cursor:pointer;box-shadow:0 6px 18px rgba(0,0,0,.4);
}
.sz-close:hover{background:rgba(165,38,34,.92)}
.sz-close:focus-visible,.sz-reset:focus-visible{outline:3px solid #f4a259;outline-offset:2px}
.sz-handle{display:none}
.sz-hint{
  position:absolute;bottom:14px;inset-inline-start:14px;z-index:5;pointer-events:none;
  padding:7px 12px;border-radius:999px;background:rgba(10,25,20,.62);color:#fff7ea;
  font-size:12px;font-weight:700;
}
.sz-tools{
  position:absolute;bottom:12px;inset-inline-end:12px;z-index:6;
  display:flex;align-items:center;gap:8px;
}
.sz-zoom{
  min-width:58px;text-align:center;padding:9px 10px;border-radius:999px;
  background:rgba(10,25,20,.72);color:#fff7ea;font-size:13px;font-weight:800;
  font-variant-numeric:tabular-nums;pointer-events:none;
}
.sz-reset{
  min-width:68px;min-height:44px;padding:10px 16px;border-radius:999px;border:0;
  background:rgba(255,247,234,.94);color:#173f35;font-size:13.5px;font-weight:900;cursor:pointer;
  box-shadow:0 6px 18px rgba(0,0,0,.35);
}
.sz-reset:active{transform:scale(.96)}
@media (max-width:760px){
  .sz-overlay{align-items:flex-end;padding:0}
  .sz-card{
    width:100%;height:min(86dvh,calc(100dvh - 64px));min-height:0;
    border-radius:24px 24px 0 0;animation:sz-sheet .28s cubic-bezier(.2,.9,.25,1);
  }
  @keyframes sz-sheet{from{transform:translateY(100%)}}
  .sz-overlay.sz-closing .sz-card{transform:translateY(100%);transition:transform .18s ease-in}
  .sz-handle{
    display:block;position:absolute;top:8px;left:50%;transform:translateX(-50%);z-index:5;
    width:52px;height:5px;border-radius:999px;background:rgba(255,247,234,.55);pointer-events:none;
  }
  .sz-title{top:20px;inset-inline-start:12px;max-width:calc(100% - 150px)}
  .sz-close{top:16px;inset-inline-end:12px}
  .sz-hint{display:none}
  .sz-tools{bottom:calc(12px + env(safe-area-inset-bottom))}
}
@media (prefers-reduced-motion:reduce){
  .sz-overlay,.sz-card{animation:none}
}
`;

export function init(ctx) {
  const { S, rtc } = ctx || {};
  if (!document.getElementById("sz-style")) {
    const style = document.createElement("style");
    style.id = "sz-style";
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  // ---- state -------------------------------------------------------------
  let overlay = null; // root element while open
  let card = null;
  let stage = null;
  let panEl = null;
  let videoEl = null;
  let zoomEl = null;
  let current = null; // { key, peerId, name, stream, pinnedByUs }
  let scale = 1;
  let tx = 0;
  let ty = 0;
  let watchTimer = 0;
  let lastTap = null; // { t, x, y }
  let prevOverflow = "";

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const isSheet = () => window.matchMedia("(max-width: 760px)").matches;

  function contentSize() {
    const r = stage.getBoundingClientRect();
    const vw = videoEl?.videoWidth || 0;
    const vh = videoEl?.videoHeight || 0;
    if (!vw || !vh) return { w: r.width, h: r.height, stageW: r.width, stageH: r.height };
    const k = Math.min(r.width / vw, r.height / vh);
    return { w: vw * k, h: vh * k, stageW: r.width, stageH: r.height };
  }

  function clampPan() {
    if (!stage) return;
    const { w, h, stageW, stageH } = contentSize();
    const maxX = Math.max(0, (scale * w - stageW) / 2);
    const maxY = Math.max(0, (scale * h - stageH) / 2);
    tx = clamp(tx, -maxX, maxX);
    ty = clamp(ty, -maxY, maxY);
  }

  function apply() {
    clampPan();
    if (panEl) panEl.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${scale})`;
    if (zoomEl) zoomEl.textContent = `${Math.round(scale * 100)}%`;
    if (overlay) {
      overlay.dataset.scale = scale.toFixed(3);
      overlay.dataset.x = tx.toFixed(1);
      overlay.dataset.y = ty.toFixed(1);
    }
  }

  function resetZoom() {
    scale = 1;
    tx = 0;
    ty = 0;
    apply();
  }

  // Zoom keeping the content point under (clientX, clientY) fixed.
  function zoomAt(clientX, clientY, nextScale) {
    const r = stage.getBoundingClientRect();
    const px = clientX - (r.left + r.width / 2);
    const py = clientY - (r.top + r.height / 2);
    const s = clamp(nextScale, MIN_SCALE, MAX_SCALE);
    if (s === scale) return;
    tx = px - ((px - tx) * s) / scale;
    ty = py - ((py - ty) * s) / scale;
    scale = s;
    if (scale <= MIN_SCALE + 0.001) { scale = 1; tx = 0; ty = 0; }
    apply();
  }

  // ---- source watching: close/follow when the tile changes --------------
  function tileFor(key) {
    const bar = document.getElementById("video-bar");
    if (!bar) return null;
    for (const t of bar.querySelectorAll(".tile")) if (t.dataset.key === key) return t;
    return null;
  }

  function checkSource() {
    if (!current) return;
    const tile = tileFor(current.key);
    const v = tile?.querySelector("video");
    if (!tile || !v || !v.srcObject) { close("source-gone"); return; }
    const track = v.srcObject.getVideoTracks?.()[0];
    if (!track || track.readyState !== "live") { close("track-ended"); return; }
    // Compare tracks, not stream identity: the local preview wraps the same
    // track in a fresh MediaStream on every tile re-render, and that churn
    // must not reset the user's zoom. Only a real camera <-> screen swap
    // (a different track) is followed.
    if (track !== current.track) {
      current.stream = v.srcObject;
      current.track = track;
      videoEl.srcObject = current.stream;
      videoEl.className = `sz-video${v.classList.contains("mirror") ? " mirror" : ""}`;
      videoEl.play?.().catch(() => {});
      resetZoom();
    }
  }

  // ---- open / close --------------------------------------------------------
  function open(tile) {
    const v = tile?.querySelector("video");
    const stream = v?.srcObject;
    if (!stream) return false;
    if (overlay) close("replace", true);

    const key = tile.dataset.key || "";
    const isMe = key === "me" || tile.classList.contains("me");
    const name = tile.querySelector(".tile-name")?.textContent?.trim() || (isMe ? "You" : "Teammate");
    const peerId = isMe ? null : key;
    let pinnedByUs = false;
    if (peerId != null && S?.spotlightId !== peerId) {
      try { rtc?.setSpotlight?.(peerId); pinnedByUs = true; } catch (_) {}
    }
    current = { key, peerId, name, stream, track: stream.getVideoTracks?.()[0] || null, pinnedByUs };

    overlay = document.createElement("div");
    overlay.className = "sz-overlay";
    overlay.dataset.key = key;
    card = document.createElement("div");
    card.className = "sz-card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", `Enlarged video: ${name}`);

    stage = document.createElement("div");
    stage.className = "sz-stage";
    panEl = document.createElement("div");
    panEl.className = "sz-pan";
    videoEl = document.createElement("video");
    videoEl.className = `sz-video${v.classList.contains("mirror") ? " mirror" : ""}`;
    videoEl.autoplay = true;
    videoEl.playsInline = true;
    videoEl.muted = true; // audio already plays via the tile / spatial audio
    videoEl.disablePictureInPicture = true;
    videoEl.srcObject = stream; // same stream: no track is stopped or rebuilt
    panEl.appendChild(videoEl);
    stage.appendChild(panEl);

    const handle = document.createElement("div");
    handle.className = "sz-handle";
    const title = document.createElement("div");
    title.className = "sz-title";
    title.textContent = name;
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "sz-close";
    closeBtn.textContent = "✕";
    closeBtn.setAttribute("aria-label", "Close enlarged video");
    closeBtn.addEventListener("click", () => close("button"));
    const hint = document.createElement("div");
    hint.className = "sz-hint";
    hint.textContent = "Pinch / scroll to zoom · drag to pan · double-tap resets";
    const tools = document.createElement("div");
    tools.className = "sz-tools";
    zoomEl = document.createElement("span");
    zoomEl.className = "sz-zoom";
    zoomEl.textContent = "100%";
    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.className = "sz-reset";
    resetBtn.textContent = "Reset";
    resetBtn.setAttribute("aria-label", "Reset zoom");
    resetBtn.addEventListener("click", resetZoom);
    tools.append(zoomEl, resetBtn);

    card.append(stage, handle, title, closeBtn, hint, tools);
    overlay.appendChild(card);
    document.body.appendChild(overlay);

    prevOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    scale = 1; tx = 0; ty = 0; lastTap = null;
    apply();
    videoEl.play?.().catch(() => {});
    closeBtn.focus({ preventScroll: true });

    overlay.addEventListener("pointerdown", (e) => {
      if (e.target === overlay) close("backdrop");
    });
    bindGestures();
    watchTimer = window.setInterval(checkSource, 400);
    return true;
  }

  function close(_reason, instant = false) {
    if (!overlay) return;
    const root = overlay;
    const vid = videoEl;
    if (current?.pinnedByUs) {
      try { rtc?.setSpotlight?.(null); } catch (_) {}
    }
    current = null;
    overlay = null; card = null; stage = null; panEl = null; videoEl = null; zoomEl = null;
    window.clearInterval(watchTimer);
    document.documentElement.style.overflow = prevOverflow;
    // Detach only our clone; the shared stream and its tracks keep running.
    if (vid) { try { vid.pause(); } catch (_) {} vid.srcObject = null; }
    if (instant) { root.remove(); return; }
    root.classList.add("sz-closing");
    window.setTimeout(() => root.remove(), 190);
  }

  // ---- gestures ------------------------------------------------------------
  function bindGestures() {
    const pointers = new Map(); // id -> {x, y}
    let lastDist = 0;
    let lastMid = null;
    let downAt = 0;
    let downPos = null;
    let moved = 0;
    let pinched = false;
    let sheetDragY = 0;

    const midOf = () => {
      const [a, b] = [...pointers.values()];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    };
    const distOf = () => {
      const [a, b] = [...pointers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };

    stage.addEventListener("pointerdown", (e) => {
      stage.setPointerCapture?.(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) {
        downAt = e.timeStamp; // event time, not handler time (busy main thread)
        downPos = { x: e.clientX, y: e.clientY };
        moved = 0;
        pinched = false;
        sheetDragY = 0;
      } else if (pointers.size === 2) {
        pinched = true;
        lastDist = distOf();
        lastMid = midOf();
      }
      stage.classList.add("sz-dragging");
      e.preventDefault();
    });

    stage.addEventListener("pointermove", (e) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (downPos) moved = Math.max(moved, Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y));

      if (pointers.size === 2) {
        const dist = distOf();
        const mid = midOf();
        if (lastDist > 0 && dist > 0) zoomAt(mid.x, mid.y, scale * (dist / lastDist));
        if (lastMid) { tx += mid.x - lastMid.x; ty += mid.y - lastMid.y; apply(); }
        lastDist = dist;
        lastMid = mid;
      } else if (pointers.size === 1) {
        if (scale > 1.01) {
          tx += dx; ty += dy; apply();
        } else if (isSheet() && card) {
          // Pull the sheet down to dismiss (only while unzoomed).
          sheetDragY = Math.max(0, sheetDragY + dy);
          if (sheetDragY > 0) card.style.transform = `translateY(${sheetDragY}px)`;
        }
      }
      e.preventDefault();
    });

    const endPointer = (e) => {
      if (!pointers.has(e.pointerId)) return;
      pointers.delete(e.pointerId);
      if (pointers.size < 2) { lastDist = 0; lastMid = null; }
      if (pointers.size === 0) {
        stage.classList.remove("sz-dragging");
        if (card && sheetDragY > 0) {
          const dismiss = sheetDragY > 90;
          card.style.transform = "";
          sheetDragY = 0;
          if (dismiss) { close("swipe-down"); return; }
        }
        // Tap / double-tap (mouse and touch share this path). Timing uses
        // event timestamps and generous windows: on a busy phone the gap
        // between the two taps can stretch well past desktop norms.
        const quick = e.timeStamp - downAt < 2000;
        if (!pinched && quick && moved < 16 && downPos) {
          const now = e.timeStamp;
          if (lastTap && downAt - lastTap.t < 1200 &&
              Math.hypot(downPos.x - lastTap.x, downPos.y - lastTap.y) < 48) {
            lastTap = null;
            if (scale > 1.01) resetZoom();
            else zoomAt(downPos.x, downPos.y, DOUBLE_TAP_SCALE);
          } else {
            lastTap = { t: now, x: downPos.x, y: downPos.y };
          }
        }
        downPos = null;
      }
    };
    stage.addEventListener("pointerup", endPointer);
    stage.addEventListener("pointercancel", endPointer);

    stage.addEventListener("wheel", (e) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : 1;
      zoomAt(e.clientX, e.clientY, scale * Math.exp(-e.deltaY * unit * 0.0016));
    }, { passive: false });

    stage.addEventListener("dblclick", (e) => e.preventDefault());
    stage.addEventListener("contextmenu", (e) => e.preventDefault());
    stage.addEventListener("gesturestart", (e) => e.preventDefault());
  }

  // ---- tile entry points ---------------------------------------------------
  function decorateTiles() {
    const bar = document.getElementById("video-bar");
    if (!bar) return;
    for (const tile of bar.querySelectorAll(".tile")) {
      const hasVideo = !!tile.querySelector("video");
      if (!hasVideo) continue;
      if (!tile.querySelector(".sz-expand")) {
        const badge = document.createElement("span");
        badge.className = "sz-expand";
        badge.textContent = "⤢";
        badge.setAttribute("aria-hidden", "true");
        tile.appendChild(badge);
      }
      if (!tile.hasAttribute("tabindex")) tile.tabIndex = 0;
      tile.setAttribute("role", "button");
      const name = tile.querySelector(".tile-name")?.textContent?.trim() || "video";
      tile.setAttribute("aria-label", `Enlarge video: ${name}`);
      tile.title = `${name} — tap to enlarge`;
    }
    if (current) checkSource();
  }

  // Capture phase: win over the tile's own spotlight-toggle click, but only
  // when there is an actual video to enlarge. Placeholder tiles (camera off)
  // and the Retry button keep their existing behavior.
  document.addEventListener("click", (e) => {
    if (overlay) return;
    const tile = e.target?.closest?.("#video-bar .tile");
    if (!tile || e.target.closest("button")) return; // Retry etc. keep working
    if (!tile.querySelector("video")?.srcObject) return;
    e.preventDefault();
    e.stopPropagation();
    open(tile);
  }, true);

  document.addEventListener("keydown", (e) => {
    if (overlay) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close("escape"); }
      else if (e.key === "+" || e.key === "=") zoomAt(innerWidth / 2, innerHeight / 2, scale * 1.3);
      else if (e.key === "-") zoomAt(innerWidth / 2, innerHeight / 2, scale / 1.3);
      else if (e.key === "0") resetZoom();
      return;
    }
    const tile = e.target?.closest?.("#video-bar .tile");
    if (tile && (e.key === "Enter" || e.key === " ") && tile.querySelector("video")?.srcObject) {
      e.preventDefault();
      open(tile);
    }
  }, true);

  window.addEventListener("resize", () => { if (overlay) apply(); });

  const bar = document.getElementById("video-bar");
  if (bar) new MutationObserver(decorateTiles).observe(bar, { childList: true });
  decorateTiles();

  const api = {
    open: (key) => {
      const tile = key ? tileFor(String(key)) : document.querySelector("#video-bar .tile:has(> video)");
      return tile ? open(tile) : false;
    },
    close: () => close("api"),
    reset: resetZoom,
    state: () => ({
      open: !!overlay,
      key: current?.key ?? null,
      name: current?.name ?? null,
      scale: Number(scale.toFixed(3)),
      x: Math.round(tx),
      y: Math.round(ty),
      sheet: overlay ? isSheet() : null,
    }),
  };
  window.__spotlightZoom = api;
  return api;
}
