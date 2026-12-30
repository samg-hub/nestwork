// Nestwork — avatar customization panel (English, mobile-friendly, injected styles)
// initAvatarCustomizer(ctx) -> { open, close, toggle, getLook, getTitle, setLook, destroy }
// Every change applies live: localStorage['hamneshin-look'] = JSON {...look, title}
// and ctx.onLookChange(look, title) is called (if present).
// The open button registers via ctx.addDockButton; if absent, it creates its own floating button.
import { buildAvatarCanvas, LOOK_OPTIONS, normalizeLook, randomLook, DEFAULT_LOOK } from '../gl/avatar.js';

const STORE_KEY = 'hamneshin-look';
const STYLE_ID = 'hamneshin-avatar-customizer-style';

const CSS = `
.hac-backdrop{position:fixed;inset:0;z-index:1200;background:rgba(16,14,24,.52);backdrop-filter:blur(3px);
  display:flex;align-items:stretch;justify-content:flex-start;opacity:0;pointer-events:none;transition:opacity .22s}
.hac-backdrop.hac-open{opacity:1;pointer-events:auto}
.hac-panel{direction:ltr;font-family:inherit;color:#26222e;background:#fbf9f5;width:min(380px,100vw);
  height:100dvh;overflow-y:auto;overscroll-behavior:contain;box-shadow:8px 0 32px rgba(0,0,0,.28);
  transform:translateX(24px);transition:transform .22s;padding:14px 16px 22px;box-sizing:border-box}
.hac-backdrop.hac-open .hac-panel{transform:none}
.hac-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:10px}
.hac-head h2{font-size:19px;margin:0}
.hac-close{border:0;background:#efe9e0;width:36px;height:36px;border-radius:12px;font-size:17px;cursor:pointer;color:#5a5266}
.hac-stage{position:sticky;top:-14px;z-index:2;border-radius:18px;padding:10px 8px 4px;margin:0 -4px 6px;
  background:linear-gradient(180deg,#d9efe9,#f3ead9 78%);text-align:center;box-shadow:0 6px 18px rgba(60,50,30,.14)}
.hac-stage canvas{width:150px;height:200px;max-width:60vw}
.hac-modes{display:flex;gap:6px;justify-content:center;flex-wrap:wrap;padding:4px 0 8px}
.hac-modes button{border:1.5px solid #d8cfc0;background:#fff;border-radius:999px;padding:5px 13px;
  font:inherit;font-size:13px;cursor:pointer;color:#5a5266}
.hac-modes button.hac-sel{background:#2f8f83;border-color:#2f8f83;color:#fff;font-weight:700}
.hac-sec{margin-top:16px}
.hac-sec h3{font-size:14.5px;margin:0 0 8px;color:#4a4358}
.hac-swatches{display:flex;gap:9px;flex-wrap:wrap}
.hac-swatch{width:40px;height:40px;border-radius:50%;border:2px solid rgba(0,0,0,.14);cursor:pointer;padding:0;position:relative}
.hac-swatch.hac-sel{border-color:#2f8f83;box-shadow:0 0 0 3px #fff,0 0 0 5.5px #2f8f83}
.hac-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(64px,1fr));gap:8px}
.hac-opt{border:2px solid #e6ded0;background:#fff;border-radius:14px;padding:5px 2px 4px;cursor:pointer;
  font:inherit;font-size:11.5px;color:#5a5266;display:flex;flex-direction:column;align-items:center;gap:1px}
.hac-opt canvas{width:44px;height:59px;pointer-events:none}
.hac-opt.hac-sel{border-color:#2f8f83;background:#e9f5f2;color:#1f6a60;font-weight:700}
.hac-title{width:100%;box-sizing:border-box;font:inherit;font-size:15px;padding:10px 12px;border-radius:12px;
  border:1.5px solid #d8cfc0;background:#fff;color:#26222e}
.hac-title:focus{outline:2px solid #2f8f83;outline-offset:1px}
.hac-actions{display:flex;gap:8px;margin-top:20px}
.hac-actions button{flex:1;font:inherit;font-size:14.5px;padding:11px;border-radius:13px;cursor:pointer;border:0}
.hac-random{background:#efe9e0;color:#4a4358}
.hac-done{background:#2f8f83;color:#fff;font-weight:700}
.hac-fab{position:fixed;inset-inline-start:14px;bottom:86px;z-index:1100;border:0;cursor:pointer;
  background:#2f8f83;color:#fff;font:inherit;font-size:14px;font-weight:700;padding:11px 16px;border-radius:999px;
  box-shadow:0 8px 22px rgba(20,60,55,.35)}
@media (max-width:640px){
  .hac-backdrop{align-items:flex-end}
  .hac-panel{width:100vw;height:min(92dvh,760px);border-radius:22px 22px 0 0;transform:translateY(28px)}
  .hac-stage canvas{width:124px;height:165px}
  .hac-swatch{width:44px;height:44px}
}
`;

function loadStored() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (o && typeof o === 'object') {
      const look = o.look && typeof o.look === 'object' ? o.look : o;
      return { look: normalizeLook(look), title: typeof o.title === 'string' ? o.title.slice(0, 32) : '' };
    }
  } catch { /* storage unavailable */ }
  return null;
}

export function initAvatarCustomizer(ctx = {}) {
  if (typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  const stored = loadStored();
  let look = normalizeLook(
    (typeof ctx.look === 'function' ? ctx.look() : null) || stored?.look || DEFAULT_LOOK,
  );
  let title = (typeof ctx.me === 'function' ? ctx.me()?.title : '') || stored?.title || '';
  title = String(title).slice(0, 32);

  /* ---------- Build DOM ---------- */
  const backdrop = document.createElement('div');
  backdrop.className = 'hac-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', 'Customize avatar');
  backdrop.innerHTML = `
    <div class="hac-panel">
      <div class="hac-head"><h2>Customize avatar</h2>
        <button class="hac-close" type="button" aria-label="Close">✕</button></div>
      <div class="hac-stage">
        <canvas width="288" height="384" aria-label="Avatar preview"></canvas>
        <div class="hac-modes" role="group" aria-label="Preview mode">
          <button type="button" data-mode="walk">Walk</button>
          <button type="button" data-mode="dance">Dance</button>
          <button type="button" data-mode="wave">Wave</button>
          <button type="button" data-mode="turn">Turn</button>
        </div>
      </div>
      <div class="hac-sections"></div>
      <div class="hac-sec"><h3>Job title <span style="font-weight:400;color:#8a8199">(optional)</span></h3>
        <input class="hac-title" type="text" maxlength="32" placeholder="e.g. Product designer" aria-label="Job title"></div>
      <div class="hac-actions">
        <button type="button" class="hac-random">Random</button>
        <button type="button" class="hac-done">Done</button>
      </div>
    </div>`;
  document.body.appendChild(backdrop);

  const panel = backdrop.querySelector('.hac-panel');
  const preview = backdrop.querySelector('.hac-stage canvas');
  const pctx = preview.getContext('2d');
  const sectionsEl = backdrop.querySelector('.hac-sections');
  const titleInput = backdrop.querySelector('.hac-title');
  titleInput.value = title;

  /* ---------- Option sections ---------- */
  const optionButtons = new Map(); // `${key}:${value}` -> button
  const miniCanvases = [];         // {canvas, key, value} to repaint with the current look

  function makeSection(key, kind) {
    const opt = LOOK_OPTIONS[key];
    const sec = document.createElement('div');
    sec.className = 'hac-sec';
    const h = document.createElement('h3');
    h.textContent = opt.label;
    sec.appendChild(h);
    const wrap = document.createElement('div');
    wrap.className = kind === 'swatch' ? 'hac-swatches' : 'hac-grid';
    for (const v of opt.values) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.dataset.key = key;
      btn.dataset.value = String(v.value);
      btn.setAttribute('aria-label', `${opt.label}: ${v.label}`);
      btn.title = v.label;
      if (kind === 'swatch') {
        btn.className = 'hac-swatch';
        btn.style.background = v.color;
      } else {
        btn.className = 'hac-opt';
        const cv = document.createElement('canvas');
        cv.width = 96; cv.height = 128;
        btn.appendChild(cv);
        const cap = document.createElement('span');
        cap.textContent = v.label;
        btn.appendChild(cap);
        miniCanvases.push({ canvas: cv, key, value: v.value });
      }
      btn.addEventListener('click', () => {
        if (look[key] === v.value) return;
        look = { ...look, [key]: v.value };
        refreshSelection();
        refreshMinis();
        apply();
      });
      optionButtons.set(`${key}:${v.value}`, btn);
      wrap.appendChild(btn);
    }
    sec.appendChild(wrap);
    sectionsEl.appendChild(sec);
  }
  makeSection('skin', 'swatch');
  makeSection('hairStyle', 'mini');
  makeSection('hairColor', 'swatch');
  makeSection('body', 'mini');
  makeSection('accessory', 'mini');

  function refreshSelection() {
    for (const [id, btn] of optionButtons) {
      const [key, val] = id.split(':');
      const sel = look[key] === Number(val);
      btn.classList.toggle('hac-sel', sel);
      btn.setAttribute('aria-pressed', sel ? 'true' : 'false');
    }
  }
  function refreshMinis() {
    for (const m of miniCanvases) {
      const g = m.canvas.getContext('2d');
      g.clearRect(0, 0, m.canvas.width, m.canvas.height);
      const sprite = buildAvatarCanvas({ ...look, [m.key]: m.value }, 0, 0, false, 0);
      g.drawImage(sprite, 6, 2, m.canvas.width - 12, m.canvas.height - 4);
    }
  }

  /* ---------- Save and notify ---------- */
  let notifyTimer = 0;
  function apply(immediate = false) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ ...look, title }));
    } catch { /* ignore */ }
    const notify = () => {
      try { ctx.onLookChange?.({ ...look }, title); } catch { /* host threw */ }
      try { ctx.emit?.('look-change', { look: { ...look }, title }); } catch { /* optional */ }
    };
    if (immediate) { clearTimeout(notifyTimer); notify(); return; }
    clearTimeout(notifyTimer);
    notifyTimer = setTimeout(notify, 120);
  }

  titleInput.addEventListener('input', () => {
    title = titleInput.value.slice(0, 32);
    apply();
  });
  backdrop.querySelector('.hac-random').addEventListener('click', () => {
    look = randomLook();
    refreshSelection(); refreshMinis(); apply(true);
  });

  /* ---------- Live preview ---------- */
  let mode = 'walk';
  const modeButtons = [...backdrop.querySelectorAll('.hac-modes button')];
  function setMode(m) {
    mode = m;
    for (const b of modeButtons) b.classList.toggle('hac-sel', b.dataset.mode === m);
  }
  for (const b of modeButtons) b.addEventListener('click', () => setMode(b.dataset.mode));
  setMode('walk');

  let raf = 0, lastTs = 0, phase = 0, isOpen = false;
  function tick(ts) {
    if (!isOpen) return;
    const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
    lastTs = ts;
    phase += dt * 7; // 4-frame cycle in ~0.57s
    let dir = 0, emote = 0, frame = phase;
    if (mode === 'dance') emote = 1;
    else if (mode === 'wave') emote = 2;
    else if (mode === 'turn') { dir = Math.floor(phase / 3) % 4; frame = phase; }
    pctx.clearRect(0, 0, preview.width, preview.height);
    // Elliptical shadow under the feet
    pctx.fillStyle = 'rgba(70,55,30,0.20)';
    pctx.beginPath();
    pctx.ellipse(preview.width / 2, preview.height - 14, 62, 12, 0, 0, Math.PI * 2);
    pctx.fill();
    const sprite = buildAvatarCanvas(look, dir, frame, false, emote);
    pctx.drawImage(sprite, 24, 8, preview.width - 48, preview.height - 16);
    raf = requestAnimationFrame(tick);
  }

  /* ---------- Open/close ---------- */
  function open() {
    if (isOpen) return;
    isOpen = true;
    refreshSelection(); refreshMinis();
    backdrop.classList.add('hac-open');
    lastTs = 0;
    raf = requestAnimationFrame(tick);
    panel.querySelector('.hac-close')?.focus?.();
  }
  function close() {
    if (!isOpen) return;
    isOpen = false;
    backdrop.classList.remove('hac-open');
    cancelAnimationFrame(raf);
    apply(true); // make sure the final state is saved and notified
  }
  function toggle() { isOpen ? close() : open(); }

  backdrop.querySelector('.hac-close').addEventListener('click', close);
  backdrop.querySelector('.hac-done').addEventListener('click', close);
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) close(); });
  const onKey = (e) => { if (e.key === 'Escape' && isOpen) close(); };
  document.addEventListener('keydown', onKey);

  /* ---------- Open button ---------- */
  let fab = null;
  if (typeof ctx.addDockButton === 'function') {
    ctx.addDockButton({ id: 'avatar-customizer', icon: '🎨', label: 'Customize', onClick: toggle });
  } else {
    fab = document.createElement('button');
    fab.type = 'button';
    fab.className = 'hac-fab';
    fab.textContent = 'Customize avatar';
    fab.addEventListener('click', toggle);
    document.body.appendChild(fab);
  }

  refreshSelection();

  return {
    open, close, toggle,
    getLook: () => ({ ...look }),
    getTitle: () => title,
    setLook(nextLook, nextTitle) {
      look = normalizeLook(nextLook);
      if (typeof nextTitle === 'string') { title = nextTitle.slice(0, 32); titleInput.value = title; }
      refreshSelection(); refreshMinis(); apply(true);
    },
    destroy() {
      close();
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
      fab?.remove();
    },
  };
}
