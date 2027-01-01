// Nestwork — avatar customization panel (English, mobile-first, injected styles)
// initAvatarCustomizer(ctx) -> { open, close, toggle, getLook, getTitle, setLook, destroy }
// Every change applies live: localStorage['hamneshin-look'] = {...look, title}
// (flat, as app.js spreads it; old saves migrate via normalizeLook defaults)
// and ctx.onLookChange(look, title) is called (if present). Saved-look slots
// live in localStorage['hamneshin-look-slots']. The open button registers via
// ctx.addDockButton; if absent, it creates its own floating button.
// This module also carries the nameplate polish (readable plates, status
// ring, speaking ring, typing dots from the ux-typing sync channel) as
// scoped injected styles, since style.css belongs to another owner.
import {
  buildAvatarCanvas, LOOK_OPTIONS, normalizeLook, randomLook, DEFAULT_LOOK, lookToCode,
} from '../gl/avatar.js';

const STORE_KEY = 'hamneshin-look';
const SLOTS_KEY = 'hamneshin-look-slots';
const STYLE_ID = 'hamneshin-avatar-customizer-style';

const CSS = `
.hac-backdrop{position:fixed;inset:0;z-index:1200;background:rgba(16,14,24,.52);backdrop-filter:blur(3px);
  display:flex;align-items:stretch;justify-content:flex-start;opacity:0;pointer-events:none;transition:opacity .22s}
.hac-backdrop.hac-open{opacity:1;pointer-events:auto}
.hac-panel{direction:ltr;font-family:inherit;color:#26222e;background:#fbf9f5;width:min(428px,100vw);
  height:100dvh;display:flex;flex-direction:column;box-shadow:8px 0 32px rgba(0,0,0,.28);
  transform:translateX(24px);transition:transform .22s;padding:14px 16px 0;box-sizing:border-box}
.hac-backdrop.hac-open .hac-panel{transform:none}
.hac-head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex:none}
.hac-head h2{font-size:19px;margin:0}
.hac-head h2:focus{outline:none}
body .hac-head h2:focus-visible{box-shadow:none!important}
.hac-opt span{display:block;min-height:26px;line-height:1.15}
.hac-close{border:0;background:#efe9e0;width:40px;height:40px;border-radius:12px;font-size:17px;cursor:pointer;color:#5a5266}
.hac-stage{flex:none;border-radius:18px;padding:8px 8px 6px;text-align:center;position:relative;overflow:hidden;
  background:
    radial-gradient(circle at 84% 16%,rgba(255,209,102,.95) 0 26px,rgba(255,209,102,.35) 27px 44px,transparent 45px),
    radial-gradient(ellipse 64px 20px at 16% 18%,rgba(255,255,255,.75) 55%,transparent 72%),
    radial-gradient(ellipse 44px 16px at 24% 13%,rgba(255,255,255,.7) 55%,transparent 72%),
    radial-gradient(ellipse 84px 22px at 68% 10%,rgba(255,255,255,.6) 55%,transparent 72%),
    radial-gradient(ellipse 46% 13% at 50% 82%,rgba(47,143,131,.34),transparent 70%),
    radial-gradient(ellipse 62% 17% at 50% 84%,rgba(47,143,131,.16),transparent 72%),
    linear-gradient(180deg,#bfe6da 0,#e6f2df 52%,#f3ead9 78%,#ecd9b8 100%);
  box-shadow:0 6px 18px rgba(60,50,30,.14),inset 0 0 0 1.5px rgba(255,255,255,.55);
  animation:hac-sky-drift 14s ease-in-out infinite alternate}
@keyframes hac-sky-drift{from{background-position:0 0,0 0,0 0,0 0,0 0,0 0,0 0}
  to{background-position:0 0,26px 4px,20px 3px,-30px 6px,0 0,0 0,0 0}}
.hac-stage canvas{width:168px;height:224px;max-width:60vw;position:relative;z-index:1;
  filter:drop-shadow(0 10px 10px rgba(70,50,20,.22))}
.hac-plate{display:inline-flex;align-items:center;gap:6px;max-width:88%;padding:4px 12px;border-radius:999px;
  background:linear-gradient(180deg,rgba(38,74,62,.94),rgba(18,40,33,.94));color:#fff7ea;
  font-size:12.5px;font-weight:700;white-space:nowrap;border:1px solid rgba(255,233,180,.45);
  box-shadow:0 4px 12px rgba(0,0,0,.32),inset 0 1px 0 rgba(255,255,255,.22);margin-top:-6px;position:relative;z-index:1}
.hac-plate .hac-plate-title{background:rgba(255,247,234,.16);border-radius:999px;padding:1px 8px}
.hac-plate .hac-dot{width:8px;height:8px;border-radius:50%;background:#3ecf6e;flex:none;
  box-shadow:0 0 0 2px rgba(255,255,255,.85)}
.hac-plate .hac-plate-title{font-weight:500;opacity:.85;overflow:hidden;text-overflow:ellipsis}
.hac-readout{font-size:12px;color:#6a6076;margin:6px 4px 0;min-height:15px}
.hac-modes{display:flex;gap:6px;justify-content:center;flex-wrap:wrap;padding:6px 0 2px}
.hac-modes button{border:1.5px solid #d8cfc0;background:#fff;border-radius:999px;padding:6px 12px;min-height:38px;
  font:inherit;font-size:13px;cursor:pointer;color:#5a5266}
.hac-modes button.hac-sel{background:linear-gradient(180deg,#37a894,#247a6c);border-color:#247a6c;color:#fff;
  font-weight:700;box-shadow:0 4px 10px rgba(36,122,108,.35)}
.hac-shuffle{border:1.5px solid #d8cfc0;background:#fff;color:#2f8f83;font:inherit;font-size:11.5px;
  font-weight:700;border-radius:999px;padding:3px 10px;min-height:28px;cursor:pointer;vertical-align:2px;margin-left:6px}
.hac-shuffle:hover{border-color:#2f8f83;background:#e9f5f2}
.hac-facing{display:flex;gap:4px;justify-content:center;padding:4px 0 6px}
.hac-facing button{border:0;background:transparent;font:inherit;font-size:12px;color:#8a8199;cursor:pointer;
  padding:4px 9px;min-height:38px;border-radius:999px}
.hac-facing button.hac-sel{background:rgba(47,143,131,.16);color:#1f6a60;font-weight:700}
.hac-presets{display:flex;gap:8px;overflow-x:auto;padding:10px 2px 4px;flex:none;scrollbar-width:none}
.hac-presets::-webkit-scrollbar{display:none}
.hac-preset{flex:none;border:2px solid #e6ded0;background:#fff;border-radius:14px;padding:4px 6px 3px;cursor:pointer;
  font:inherit;font-size:11px;color:#5a5266;display:flex;flex-direction:column;align-items:center;gap:0}
.hac-preset canvas{width:42px;height:56px;pointer-events:none}
.hac-preset{transition:transform .16s,border-color .16s,box-shadow .16s}
.hac-preset:hover{border-color:#2f8f83;transform:translateY(-3px);box-shadow:0 8px 16px rgba(60,50,30,.16)}
.hac-tabs{display:flex;gap:6px;flex:none;padding:8px 0 2px}
.hac-tab{flex:1;border:0;background:#efe9e0;color:#5a5266;font:inherit;font-size:13.5px;font-weight:600;
  padding:10px 4px;min-height:42px;border-radius:12px;cursor:pointer}
.hac-tab[aria-selected="true"]{background:linear-gradient(180deg,#37a894,#247a6c);color:#fff;
  box-shadow:0 4px 10px rgba(36,122,108,.3)}
.hac-scroll{overflow-y:auto;overscroll-behavior:contain;flex:1;padding-bottom:14px;scrollbar-width:thin}
.hac-sec{margin-top:16px}
.hac-sec h3{font-size:14.5px;margin:0 0 8px;color:#4a4358}
.hac-sec h3 .hac-sec-val{font-weight:500;color:#2f8f83}
.hac-swatches{display:grid;grid-template-columns:repeat(8,42px);gap:6px}
.hac-swatch{width:42px;height:42px;border-radius:50%;border:2px solid rgba(0,0,0,.14);cursor:pointer;padding:0;position:relative}
.hac-swatch.hac-sel{border-color:#2f8f83;box-shadow:0 0 0 3px #fff,0 0 0 5.5px #2f8f83}
.hac-swatch.hac-sel::after{content:"✓";position:absolute;inset:0;display:grid;place-items:center;
  color:#fff;font-size:19px;font-weight:800;text-shadow:0 1px 3px rgba(0,0,0,.65)}
.hac-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(66px,1fr));gap:8px}
.hac-opt{border:2px solid #e6ded0;background:#fff;border-radius:14px;padding:5px 2px 4px;cursor:pointer;min-height:44px;
  font:inherit;font-size:11.5px;color:#5a5266;display:flex;flex-direction:column;align-items:center;gap:1px;position:relative}
.hac-opt canvas{width:46px;height:61px;pointer-events:none}
.hac-opt.hac-sel{border-color:#2f8f83;background:#e9f5f2;color:#1f6a60;font-weight:700}
.hac-opt.hac-sel::after{content:"✓";position:absolute;top:3px;right:6px;color:#2f8f83;font-weight:800;font-size:13px}
.hac-panel button:focus-visible,.hac-panel input:focus-visible{outline:3px solid #2f8f83;outline-offset:2px}
.hac-title-row{display:flex;align-items:baseline;justify-content:space-between}
.hac-count{font-size:11.5px;color:#8a8199}
.hac-title{width:100%;box-sizing:border-box;font:inherit;font-size:15px;padding:11px 12px;border-radius:12px;
  border:1.5px solid #d8cfc0;background:#fff;color:#26222e}
.hac-slots{display:flex;gap:8px;flex-wrap:wrap;align-items:stretch}
.hac-slot{position:relative;border:2px solid #e6ded0;background:#fff;border-radius:14px;padding:4px 6px 3px;cursor:pointer;
  font:inherit;font-size:11px;color:#5a5266;display:flex;flex-direction:column;align-items:center}
.hac-slot canvas{width:42px;height:56px;pointer-events:none}
.hac-slot-del{position:absolute;top:-7px;right:-7px;width:22px;height:22px;border-radius:50%;border:0;
  background:#c0392b;color:#fff;font-size:12px;line-height:1;cursor:pointer;padding:0}
.hac-save-slot{border:2px dashed #c9bda6;background:transparent;border-radius:14px;cursor:pointer;font:inherit;
  font-size:12.5px;color:#6a6076;padding:8px 12px;min-height:44px}
.hac-actions{display:flex;gap:8px;flex:none;padding:10px 0 calc(12px + env(safe-area-inset-bottom))}
.hac-actions button{flex:1;font:inherit;font-size:14px;padding:12px 4px;min-height:48px;border-radius:13px;cursor:pointer;border:0}
.hac-random{background:#2f8f83;color:#fff;font-weight:700}
.hac-undo,.hac-reset{background:#efe9e0;color:#4a4358}
.hac-undo:disabled{opacity:.45;cursor:default}
.hac-done{background:#26222e;color:#fff;font-weight:700}
.hac-code{background:none;border:0;font:inherit;font-size:12.5px;color:#2f8f83;cursor:pointer;padding:8px 4px;min-height:38px;text-decoration:underline}
.hac-fab{position:fixed;inset-inline-start:14px;bottom:86px;z-index:1100;border:0;cursor:pointer;
  background:#2f8f83;color:#fff;font:inherit;font-size:14px;font-weight:700;padding:11px 16px;border-radius:999px;
  box-shadow:0 8px 22px rgba(20,60,55,.35)}
/* Dark panel (app theme attribute or OS preference) */
html[data-theme="dark"] .hac-panel{background:#22202b;color:#f0ead8}
html[data-theme="dark"] .hac-sec h3{color:#d8d0e4}
html[data-theme="dark"] .hac-opt,html[data-theme="dark"] .hac-preset,html[data-theme="dark"] .hac-slot,
html[data-theme="dark"] .hac-modes button,html[data-theme="dark"] .hac-title{background:#2e2b3a;color:#d8d0e4;border-color:#454158}
html[data-theme="dark"] .hac-opt.hac-sel{background:#1d3a36;color:#9fe8d8}
html[data-theme="dark"] .hac-tab,html[data-theme="dark"] .hac-close,
html[data-theme="dark"] .hac-undo,html[data-theme="dark"] .hac-reset{background:#353243;color:#d8d0e4}
html[data-theme="dark"] .hac-tab[aria-selected="true"]{background:#2f8f83;color:#fff}
html[data-theme="dark"] .hac-readout{color:#a99fc0}
@media (prefers-color-scheme:dark){
  html:not([data-theme="light"]) .hac-panel{background:#22202b;color:#f0ead8}
  html:not([data-theme="light"]) .hac-sec h3{color:#d8d0e4}
  html:not([data-theme="light"]) .hac-opt,html:not([data-theme="light"]) .hac-preset,
  html:not([data-theme="light"]) .hac-slot,html:not([data-theme="light"]) .hac-modes button,
  html:not([data-theme="light"]) .hac-title{background:#2e2b3a;color:#d8d0e4;border-color:#454158}
  html:not([data-theme="light"]) .hac-opt.hac-sel{background:#1d3a36;color:#9fe8d8}
  html:not([data-theme="light"]) .hac-tab,html:not([data-theme="light"]) .hac-close,
  html:not([data-theme="light"]) .hac-undo,html:not([data-theme="light"]) .hac-reset{background:#353243;color:#d8d0e4}
  html:not([data-theme="light"]) .hac-tab[aria-selected="true"]{background:#2f8f83;color:#fff}
}
@media (max-width:640px){
  .hac-backdrop{align-items:flex-end}
  .hac-panel{width:100vw;height:min(94dvh,820px);border-radius:22px 22px 0 0;transform:translateY(28px);
    padding:12px 14px 0}
  .hac-stage canvas{width:112px;height:149px}
  .hac-modes{flex-wrap:nowrap;overflow-x:auto;justify-content:flex-start;scrollbar-width:none}
  .hac-modes::-webkit-scrollbar{display:none}
  .hac-modes button{padding:6px 10px;font-size:12.5px;flex:none}
  .hac-preset canvas{width:36px;height:48px}
  .hac-swatches{grid-template-columns:repeat(4,44px)}
  .hac-grid{grid-template-columns:repeat(auto-fill,minmax(62px,1fr))}
}
@media (prefers-reduced-motion:reduce){
  .hac-backdrop,.hac-panel,.hac-preset{transition:none}
  .hac-stage{animation:none}
}
/* ---- Nameplate polish (in-world labels owned by app.js/style.css) ---- */
body .label .nametag{backdrop-filter:blur(5px);
  background:linear-gradient(180deg,rgba(34,66,56,.92),rgba(15,36,29,.92))!important;
  border:1px solid rgba(255,233,180,.38);border-radius:999px;
  box-shadow:0 4px 12px rgba(10,25,20,.38),inset 0 1px 0 rgba(255,255,255,.2);
  max-width:min(230px,62vw);text-shadow:0 1px 2px rgba(0,0,0,.45)}
body .label.me .nametag{background:linear-gradient(180deg,rgba(47,143,131,.96),rgba(31,92,77,.96))!important;
  border-color:rgba(233,196,106,.85)}
body .label .nametag .p-title{font-weight:500;opacity:.92;overflow:hidden;text-overflow:ellipsis;
  background:rgba(255,247,234,.16);border-radius:999px;padding:0 7px}
body .label .st-dot{box-shadow:0 0 0 2px rgba(255,255,255,.9)}
body .label .st-1,body .label .st-2{animation:hac-status-pulse 1.6s ease-in-out infinite}
@keyframes hac-status-pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.35)}}
body .label.speaking .nametag{animation:hac-speaking-ring 1.1s ease-out infinite}
body .label.speaking .nametag::before{content:"";width:15px;height:11px;flex:none;border-radius:2px;
  background:repeating-linear-gradient(90deg,#3ecf6e 0 3px,transparent 3px 6px);
  transform-origin:center;animation:hac-eq .55s ease-in-out infinite alternate}
@keyframes hac-eq{from{transform:scaleY(.35)}to{transform:scaleY(1)}}
@keyframes hac-speaking-ring{
  0%{box-shadow:0 0 0 0 rgba(62,207,110,.55),0 4px 12px rgba(10,25,20,.38)}
  100%{box-shadow:0 0 0 9px rgba(62,207,110,0),0 4px 12px rgba(10,25,20,.38)}}
body .label.hac-typing .nametag::after{content:"•••";letter-spacing:2px;color:#0f2a22;
  background:#9fe8d8;border-radius:999px;padding:0 7px 2px;font-size:11px;line-height:1.2;
  animation:hac-typing-blink 1s steps(2,start) infinite}
@keyframes hac-typing-blink{50%{opacity:.35}}
@media (max-width:640px){
  body .label .nametag{font-size:11.5px;padding:2px 8px;max-width:46vw}
}
@media (prefers-reduced-motion:reduce){
  body .label .st-1,body .label .st-2,body .label.speaking .nametag,
  body .label.speaking .nametag::before,
  body .label.hac-typing .nametag::after{animation:none}
}
`;

const TABS = [
  { id: 'face', label: 'Face', sections: [['skin', 'swatch'], ['expression', 'zoom'], ['eyeColor', 'swatch'], ['blush', 'zoom'], ['facialHair', 'zoom']] },
  { id: 'hair', label: 'Hair', sections: [['hairStyle', 'zoom'], ['hairColor', 'swatch']] },
  { id: 'outfit', label: 'Outfit', sections: [['body', 'mini'], ['outfitColor', 'swatch']] },
  { id: 'extras', label: 'Extras', sections: [['accessory', 'zoom'], ['extra', 'zoom']] },
];

const PRESETS = [
  { label: 'Sunny', look: { skin: 2, hairStyle: 7, hairColor: 3, body: 0, accessory: 7, extra: 5, expression: 1, blush: 1 } },
  { label: 'Studio', look: { skin: 4, hairStyle: 9, hairColor: 5, body: 2, accessory: 1, facialHair: 2, expression: 2 } },
  { label: 'Skater', look: { skin: 3, hairStyle: 8, hairColor: 10, body: 12, accessory: 6, expression: 4, blush: 1 } },
  { label: 'Bookish', look: { skin: 6, hairStyle: 6, hairColor: 9, body: 10, accessory: 1, extra: 2, expression: 0, blush: 3 } },
  { label: 'Garden', look: { skin: 5, hairStyle: 1, hairColor: 11, body: 8, accessory: 5, extra: 4, expression: 1, outfitColor: 5 } },
  { label: 'Focus', look: { skin: 1, hairStyle: 4, hairColor: 8, body: 3, accessory: 3, expression: 2 } },
  { label: 'Rainy day', look: { skin: 2, hairStyle: 10, hairColor: 12, body: 14, accessory: 9, extra: 6, expression: 5, blush: 4, eyeColor: 3 } },
  { label: 'Royal', look: { skin: 6, hairStyle: 11, hairColor: 13, body: 15, accessory: 10, extra: 2, expression: 7, blush: 5, eyeColor: 4 } },
  { label: 'Cozy', look: { skin: 4, hairStyle: 12, hairColor: 14, body: 16, accessory: 3, expression: 6, eyeColor: 2 } },
];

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
function loadSlots() {
  try {
    const arr = JSON.parse(localStorage.getItem(SLOTS_KEY) || '[]');
    return Array.isArray(arr) ? arr.slice(0, 8).map((l) => normalizeLook(l)) : [];
  } catch { return []; }
}

export function initAvatarCustomizer(ctx = {}) {
  if (typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  const reducedMotion = typeof matchMedia !== 'undefined' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches;

  const stored = loadStored();
  let look = normalizeLook(
    (typeof ctx.look === 'function' ? ctx.look() : null) || stored?.look || DEFAULT_LOOK,
  );
  let title = (typeof ctx.me === 'function' ? ctx.me()?.title : '') || stored?.title || '';
  title = String(title).slice(0, 32);
  let slots = loadSlots();
  const history = [];

  /* ---------- Build DOM ---------- */
  const backdrop = document.createElement('div');
  backdrop.className = 'hac-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-label', 'Customize avatar');
  backdrop.setAttribute('aria-hidden', 'true');
  backdrop.inert = true; // closed dialog must not take keyboard focus
  backdrop.innerHTML = `
    <div class="hac-panel">
      <div class="hac-head"><h2 tabindex="-1">Customize avatar</h2>
        <button class="hac-close" type="button" aria-label="Close">✕</button></div>
      <div class="hac-stage">
        <canvas width="288" height="384" aria-label="Avatar preview"></canvas>
        <div><span class="hac-plate"><i class="hac-dot"></i><span class="hac-plate-name">You</span>
          <span class="hac-plate-title"></span></span></div>
        <div class="hac-readout" aria-live="polite"></div>
        <div class="hac-modes" role="group" aria-label="Preview mode">
          <button type="button" data-mode="idle">Idle</button>
          <button type="button" data-mode="walk">Walk</button>
          <button type="button" data-mode="dance">Dance</button>
          <button type="button" data-mode="wave">Wave</button>
          <button type="button" data-mode="sit">Sit</button>
          <button type="button" data-mode="work">Work</button>
          <button type="button" data-mode="turn">Turn</button>
        </div>
        <div class="hac-facing" role="group" aria-label="Facing">
          <button type="button" data-dir="0">Front</button>
          <button type="button" data-dir="2">Left</button>
          <button type="button" data-dir="1">Back</button>
          <button type="button" data-dir="3">Right</button>
        </div>
      </div>
      <div class="hac-presets" aria-label="Preset looks"></div>
      <div class="hac-tabs" role="tablist" aria-label="Customization categories"></div>
      <div class="hac-scroll">
        <div class="hac-sections"></div>
        <div class="hac-sec"><div class="hac-title-row">
          <h3>Job title <span style="font-weight:400;color:#8a8199">(optional)</span></h3>
          <span class="hac-count">0/32</span></div>
          <input class="hac-title" type="text" maxlength="32" placeholder="e.g. Product designer" aria-label="Job title"></div>
        <div class="hac-sec"><h3>Saved looks</h3>
          <div class="hac-slots"></div></div>
        <div class="hac-sec"><button type="button" class="hac-code">Copy look code</button></div>
      </div>
      <div class="hac-actions">
        <button type="button" class="hac-random">Random</button>
        <button type="button" class="hac-undo" disabled>Undo</button>
        <button type="button" class="hac-reset">Reset</button>
        <button type="button" class="hac-done">Done</button>
      </div>
    </div>`;
  document.body.appendChild(backdrop);

  const panel = backdrop.querySelector('.hac-panel');
  const preview = backdrop.querySelector('.hac-stage canvas');
  const pctx = preview.getContext('2d');
  const sectionsEl = backdrop.querySelector('.hac-sections');
  const titleInput = backdrop.querySelector('.hac-title');
  const countEl = backdrop.querySelector('.hac-count');
  const readoutEl = backdrop.querySelector('.hac-readout');
  const plateName = backdrop.querySelector('.hac-plate-name');
  const plateTitle = backdrop.querySelector('.hac-plate-title');
  const undoBtn = backdrop.querySelector('.hac-undo');
  titleInput.value = title;

  /* ---------- Presets ---------- */
  const presetsEl = backdrop.querySelector('.hac-presets');
  for (const preset of PRESETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hac-preset';
    btn.setAttribute('aria-label', `Preset look: ${preset.label}`);
    const cv = document.createElement('canvas');
    cv.width = 84; cv.height = 112;
    const g = cv.getContext('2d');
    g.drawImage(buildAvatarCanvas(preset.look, 0, 0, false, 0), 4, 2, 76, 108);
    btn.appendChild(cv);
    const cap = document.createElement('span');
    cap.textContent = preset.label;
    btn.appendChild(cap);
    btn.addEventListener('click', () => setLookInternal(preset.look));
    presetsEl.appendChild(btn);
  }

  /* ---------- Tabs + option sections ---------- */
  const tabsEl = backdrop.querySelector('.hac-tabs');
  const optionButtons = new Map();
  const miniCanvases = [];
  const sectionHeads = new Map();
  const tabPanels = new Map();
  let activeTab = 'face';

  function makeSection(parent, key, kind) {
    const opt = LOOK_OPTIONS[key];
    const sec = document.createElement('div');
    sec.className = 'hac-sec';
    const h = document.createElement('h3');
    h.innerHTML = `${opt.label} <span class="hac-sec-val"></span>`;
    const shuffle = document.createElement('button');
    shuffle.type = 'button';
    shuffle.className = 'hac-shuffle';
    shuffle.textContent = '⟳ Shuffle';
    shuffle.setAttribute('aria-label', `Shuffle ${opt.label.toLowerCase()}`);
    shuffle.addEventListener('click', () => {
      const values = opt.values.map((v) => v.value).filter((v) => v !== look[key]);
      pushHistory();
      look = { ...look, [key]: values[Math.floor(Math.random() * values.length)] };
      try { navigator.vibrate?.(8); } catch { /* no haptics */ }
      refreshAll();
      apply();
    });
    h.appendChild(shuffle);
    sec.appendChild(h);
    sectionHeads.set(key, h.querySelector('.hac-sec-val'));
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
        if (v.color) btn.style.background = v.color;
        else btn.style.background = 'conic-gradient(#e4572e,#f4a261,#2a9d8f,#4361ee,#9b5de5,#e4572e)';
      } else {
        btn.className = 'hac-opt';
        const cv = document.createElement('canvas');
        cv.width = 92; cv.height = 122;
        btn.appendChild(cv);
        const cap = document.createElement('span');
        cap.textContent = v.label;
        btn.appendChild(cap);
        miniCanvases.push({ canvas: cv, key, value: v.value, zoom: kind === 'zoom' });
      }
      btn.addEventListener('click', () => {
        if (look[key] === v.value) return;
        pushHistory();
        look = { ...look, [key]: v.value };
        try { navigator.vibrate?.(8); } catch { /* no haptics */ }
        refreshAll();
        apply();
      });
      optionButtons.set(`${key}:${v.value}`, btn);
      wrap.appendChild(btn);
    }
    sec.appendChild(wrap);
    parent.appendChild(sec);
  }

  for (const tab of TABS) {
    const tabBtn = document.createElement('button');
    tabBtn.type = 'button';
    tabBtn.className = 'hac-tab';
    tabBtn.id = `hac-tab-${tab.id}`;
    tabBtn.setAttribute('role', 'tab');
    tabBtn.setAttribute('aria-selected', tab.id === activeTab ? 'true' : 'false');
    tabBtn.setAttribute('aria-controls', `hac-panel-${tab.id}`);
    tabBtn.textContent = tab.label;
    tabBtn.addEventListener('click', () => setTab(tab.id));
    tabsEl.appendChild(tabBtn);

    const panelEl = document.createElement('div');
    panelEl.id = `hac-panel-${tab.id}`;
    panelEl.setAttribute('role', 'tabpanel');
    panelEl.setAttribute('aria-labelledby', `hac-tab-${tab.id}`);
    panelEl.hidden = tab.id !== activeTab;
    for (const [key, kind] of tab.sections) makeSection(panelEl, key, kind);
    sectionsEl.appendChild(panelEl);
    tabPanels.set(tab.id, panelEl);
  }
  tabsEl.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const idx = TABS.findIndex((t) => t.id === activeTab);
    const next = TABS[(idx + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length];
    setTab(next.id);
    backdrop.querySelector(`#hac-tab-${next.id}`)?.focus();
  });
  function setTab(id) {
    activeTab = id;
    for (const tab of TABS) {
      backdrop.querySelector(`#hac-tab-${tab.id}`)
        ?.setAttribute('aria-selected', tab.id === id ? 'true' : 'false');
      tabPanels.get(tab.id).hidden = tab.id !== id;
    }
    refreshMinis();
  }

  function refreshSelection() {
    for (const [id, btn] of optionButtons) {
      const [key, val] = id.split(':');
      const sel = look[key] === Number(val);
      btn.classList.toggle('hac-sel', sel);
      btn.setAttribute('aria-pressed', sel ? 'true' : 'false');
    }
    for (const [key, el] of sectionHeads) {
      const v = LOOK_OPTIONS[key].values.find((x) => x.value === look[key]);
      el.textContent = v ? `· ${v.label}` : '';
    }
    const labelOf = (key) => LOOK_OPTIONS[key].values.find((x) => x.value === look[key])?.label || '';
    readoutEl.textContent =
      `${labelOf('hairStyle')} hair · ${labelOf('body')} · ${labelOf('expression')}` +
      (look.accessory ? ` · ${labelOf('accessory')}` : '') +
      ` · ${labelOf('eyeColor')} eyes`;
    plateName.textContent = (typeof ctx.me === 'function' && ctx.me()?.name) || 'You';
    plateTitle.textContent = title;
    countEl.textContent = `${title.length}/32`;
    undoBtn.disabled = history.length === 0;
  }
  function refreshMinis() {
    for (const m of miniCanvases) {
      if (m.canvas.offsetParent === null && !isOpen) continue;
      const g = m.canvas.getContext('2d');
      g.clearRect(0, 0, m.canvas.width, m.canvas.height);
      const sprite = buildAvatarCanvas({ ...look, [m.key]: m.value }, 0, 0, false, 0);
      if (m.zoom) {
        // Crop to head/shoulders so hair, face and extras stay readable.
        g.drawImage(sprite, 26, 0, 92, 96, 2, 2, m.canvas.width - 4, 100);
      } else {
        g.drawImage(sprite, 8, 2, m.canvas.width - 16, m.canvas.height - 4);
      }
    }
  }
  function refreshAll() { refreshSelection(); refreshMinis(); }

  /* ---------- Saved slots ---------- */
  const slotsEl = backdrop.querySelector('.hac-slots');
  function renderSlots() {
    slotsEl.innerHTML = '';
    slots.forEach((slotLook, i) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hac-slot';
      btn.setAttribute('aria-label', `Apply saved look ${i + 1}`);
      const cv = document.createElement('canvas');
      cv.width = 84; cv.height = 112;
      cv.getContext('2d').drawImage(buildAvatarCanvas(slotLook, 0, 0, false, 0), 4, 2, 76, 108);
      btn.appendChild(cv);
      const cap = document.createElement('span');
      cap.textContent = `Look ${i + 1}`;
      btn.appendChild(cap);
      btn.addEventListener('click', () => setLookInternal(slotLook));
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'hac-slot-del';
      del.textContent = '✕';
      del.setAttribute('aria-label', `Delete saved look ${i + 1}`);
      del.addEventListener('click', (e) => {
        e.stopPropagation();
        slots.splice(i, 1);
        persistSlots(); renderSlots();
      });
      btn.appendChild(del);
      slotsEl.appendChild(btn);
    });
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'hac-save-slot';
    save.textContent = slots.length >= 8 ? 'Slots full (8)' : '+ Save current look';
    save.disabled = slots.length >= 8;
    save.addEventListener('click', () => {
      slots.push({ ...look });
      persistSlots(); renderSlots();
    });
    slotsEl.appendChild(save);
  }
  function persistSlots() {
    try { localStorage.setItem(SLOTS_KEY, JSON.stringify(slots)); } catch { /* ignore */ }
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
  function pushHistory() {
    history.push({ ...look });
    if (history.length > 30) history.shift();
  }
  function setLookInternal(next) {
    pushHistory();
    look = normalizeLook(next);
    refreshAll(); apply(true);
  }

  titleInput.addEventListener('input', () => {
    title = titleInput.value.slice(0, 32);
    refreshSelection();
    apply();
  });
  backdrop.querySelector('.hac-random').addEventListener('click', () => setLookInternal(randomLook()));
  undoBtn.addEventListener('click', () => {
    const prev = history.pop();
    if (!prev) return;
    look = prev;
    refreshAll(); apply(true);
  });
  backdrop.querySelector('.hac-reset').addEventListener('click', () => setLookInternal(DEFAULT_LOOK));
  backdrop.querySelector('.hac-code').addEventListener('click', async (e) => {
    const code = String(lookToCode(look));
    try {
      await navigator.clipboard.writeText(code);
      e.target.textContent = `Copied code ${code}`;
    } catch {
      e.target.textContent = `Look code: ${code}`;
    }
    setTimeout(() => { e.target.textContent = 'Copy look code'; }, 2600);
  });

  /* ---------- Live preview ---------- */
  let mode = 'walk';
  let facing = 0;
  const modeButtons = [...backdrop.querySelectorAll('.hac-modes button')];
  const facingButtons = [...backdrop.querySelectorAll('.hac-facing button')];
  function setMode(m) {
    mode = m;
    for (const b of modeButtons) b.classList.toggle('hac-sel', b.dataset.mode === m);
  }
  function setFacing(dir) {
    facing = dir;
    for (const b of facingButtons) b.classList.toggle('hac-sel', Number(b.dataset.dir) === dir);
  }
  for (const b of modeButtons) b.addEventListener('click', () => setMode(b.dataset.mode));
  for (const b of facingButtons) b.addEventListener('click', () => setFacing(Number(b.dataset.dir)));
  setMode('walk'); setFacing(0);

  let raf = 0, lastTs = 0, phase = 0, isOpen = false;
  function tick(ts) {
    if (!isOpen) return;
    const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
    lastTs = ts;
    if (!reducedMotion) phase += dt * 7; // 4-frame cycle in ~0.57s
    const time = reducedMotion ? 0 : ts / 1000;
    let dir = facing, emote = 0, frame = phase, sitting = false;
    if (mode === 'idle') frame = 0;
    else if (mode === 'dance') emote = 1;
    else if (mode === 'wave') emote = 2;
    else if (mode === 'sit') { sitting = true; frame = 0; }
    else if (mode === 'work') { sitting = true; emote = 4; }
    else if (mode === 'turn') { dir = Math.floor(phase / 3) % 4; }
    pctx.clearRect(0, 0, preview.width, preview.height);
    pctx.fillStyle = 'rgba(70,55,30,0.20)';
    pctx.beginPath();
    pctx.ellipse(preview.width / 2, preview.height - 14, 62, 12, 0, 0, Math.PI * 2);
    pctx.fill();
    const sprite = buildAvatarCanvas(look, dir, frame, sitting, emote,
      { time, typing: mode === 'work' });
    pctx.drawImage(sprite, 24, 8, preview.width - 48, preview.height - 16);
    raf = requestAnimationFrame(tick);
  }

  /* ---------- Typing dots on in-world nameplates ---------- */
  const typers = new Map(); // name -> expiry ms
  let typingSweep = 0;
  function sweepTyping() {
    const now = Date.now();
    for (const [name, exp] of typers) if (exp < now) typers.delete(name);
    document.querySelectorAll('.label').forEach((el) => {
      const tag = el.querySelector('.nametag');
      const text = tag ? tag.textContent.trim() : '';
      const typing = [...typers.keys()].some((name) => text.startsWith(name));
      el.classList.toggle('hac-typing', typing);
    });
    if (typers.size === 0 && typingSweep) {
      clearInterval(typingSweep); typingSweep = 0;
    }
  }
  try {
    ctx.on?.('sync', (msg) => {
      if (!msg || msg.channel !== 'ux-typing' || msg.welcome) return;
      const d = msg.data;
      if (!d || typeof d.name !== 'string' || !d.name) return;
      if (d.on) typers.set(d.name.slice(0, 40), Date.now() + 4500);
      else typers.delete(d.name.slice(0, 40));
      sweepTyping();
      if (typers.size && !typingSweep) typingSweep = setInterval(sweepTyping, 1000);
    });
  } catch { /* bus unavailable */ }

  /* ---------- Open/close ---------- */
  let lastFocus = null;
  function open() {
    if (isOpen) return;
    isOpen = true;
    lastFocus = document.activeElement;
    refreshAll(); renderSlots();
    backdrop.classList.add('hac-open');
    backdrop.removeAttribute('aria-hidden');
    backdrop.inert = false;
    lastTs = 0;
    raf = requestAnimationFrame(tick);
    panel.querySelector('.hac-head h2')?.focus?.({ preventScroll: true });
  }
  function close() {
    if (!isOpen) return;
    isOpen = false;
    backdrop.classList.remove('hac-open');
    backdrop.setAttribute('aria-hidden', 'true');
    backdrop.inert = true;
    cancelAnimationFrame(raf);
    apply(true); // make sure the final state is saved and notified
    try { lastFocus?.focus?.(); } catch { /* gone */ }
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
  renderSlots();

  return {
    open, close, toggle,
    getLook: () => ({ ...look }),
    getTitle: () => title,
    setLook(nextLook, nextTitle) {
      look = normalizeLook(nextLook);
      if (typeof nextTitle === 'string') { title = nextTitle.slice(0, 32); titleInput.value = title; }
      refreshAll(); apply(true);
    },
    destroy() {
      close();
      document.removeEventListener('keydown', onKey);
      if (typingSweep) clearInterval(typingSweep);
      backdrop.remove();
      fab?.remove();
    },
  };
}
