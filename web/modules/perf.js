// Nestwork — performance overlay ?perf=1: FPS, frame cost, ping, peers, message rate and quality.
// Without perf=1 it costs nothing: no DOM, no rAF, no listeners — just reading one URL parameter.
// Module contract: export function init(ctx) — ctx per CONTRACT-V2 (net/peers/S/settings/on).

export function perfEnabled() {
  try { return new URLSearchParams(location.search).get("perf") === "1"; }
  catch (_) { return false; }
}

const QUALITY_LABEL = ["low", "medium", "high"];

export function init(ctx = {}) {
  if (!perfEnabled() || typeof document === "undefined") return null;

  const el = document.createElement("div");
  el.id = "hamneshin-perf";
  el.dir = "ltr";
  el.style.cssText = [
    "position:fixed", "top:8px", "inset-inline-start:8px", "z-index:99999",
    "font:12px/1.55 ui-monospace,Menlo,Consolas,monospace", "color:#d7ffe0",
    "background:rgba(8,18,12,.82)", "border:1px solid rgba(120,255,170,.35)",
    "border-radius:10px", "padding:8px 11px", "pointer-events:none",
    "white-space:pre", "min-width:196px",
  ].join(";");
  el.textContent = "perf …";
  document.body.appendChild(el);

  const net = ctx.net || null;
  let frames = 0, frameMsSum = 0, worstMs = 0, lastT = performance.now();
  let fps = 0, avgFrameMs = 0, tickMs = null, lastTickAt = 0;
  let prevStats = net?.getStats ? net.getStats() : null;
  let prevStatsAt = performance.now();
  let inRate = 0, outRate = 0, moveRate = 0;
  let raf = 0, destroyed = false;

  // App frame cost from the coordinator tick event (if any); otherwise from rAF spacing.
  const offTick = typeof ctx.on === "function"
    ? ctx.on("tick", () => {
        const t = performance.now();
        if (lastTickAt) tickMs = tickMs == null ? t - lastTickAt : tickMs * 0.8 + (t - lastTickAt) * 0.2;
        lastTickAt = t;
      })
    : null;

  const loop = (t) => {
    if (destroyed) return;
    const dt = t - lastT;
    lastT = t;
    if (dt > 0 && dt < 1000) { frames++; frameMsSum += dt; if (dt > worstMs) worstMs = dt; }
    raf = requestAnimationFrame(loop);
  };
  raf = requestAnimationFrame(loop);

  const peerCount = () => {
    try {
      const p = typeof ctx.peers === "function" ? ctx.peers() : null;
      if (Array.isArray(p)) return p.length;
      if (p && typeof p.size === "number") return p.size;
    } catch (_) { /* ignore */ }
    return net?.peerCount ?? 0;
  };

  const quality = () => {
    const q = ctx.S?.quality ?? ctx.settings?.quality ?? ctx.quality;
    if (q === 0 || q === 1 || q === 2) return `${q} (${QUALITY_LABEL[q]})`;
    const ms = net?.latencyAvgMs;
    if (ms == null) return "—";
    return ms < 80 ? "good" : ms < 180 ? "fair" : "poor";
  };

  const render = () => {
    const t = performance.now();
    const windowMs = Math.max(1, t - prevStatsAt);
    fps = frames * 1000 / windowMs;
    avgFrameMs = frames ? frameMsSum / frames : 0;
    frames = 0; frameMsSum = 0;
    const worst = worstMs; worstMs = 0;

    if (net?.getStats) {
      const s = net.getStats();
      if (prevStats) {
        const sec = windowMs / 1000;
        inRate = (s.received - prevStats.received) / sec;
        outRate = (s.sent - prevStats.sent) / sec;
        moveRate = (s.movesSent - prevStats.movesSent) / sec;
      }
      prevStats = s;
    }
    prevStatsAt = t;

    const ping = net?.latencyMs == null ? "—"
      : `${net.latencyMs}ms (avg ${net.latencyAvgMs ?? net.latencyMs})`;
    el.textContent = [
      `FPS      ${fps.toFixed(0)}`,
      `frame    ${avgFrameMs.toFixed(1)}ms  worst ${worst.toFixed(0)}ms`,
      tickMs != null ? `tick     ${tickMs.toFixed(1)}ms` : null,
      `ping     ${ping}`,
      `peers    ${peerCount()}  room ${net?.room ?? "main"}`,
      `msg in   ${inRate.toFixed(1)}/s`,
      `msg out  ${outRate.toFixed(1)}/s  (move ${moveRate.toFixed(1)}/s)`,
      `queue    ${net?.queueLength ?? 0}  reconnects ${net?.stats?.reconnects ?? 0}`,
      `quality  ${quality()}`,
    ].filter(Boolean).join("\n");
  };
  const timer = setInterval(render, 500);
  render();

  return {
    el,
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      clearInterval(timer);
      if (typeof offTick === "function") offTick();
      el.remove();
    },
  };
}

export const initPerf = init;
export default init;
