// Nestwork — settings (English only, LTR)
// initSettings(ctx): full settings panel + dock button + theme/light apply.
// Storage: localStorage['hamneshin-settings'] (key kept for compatibility;
// the lang field is pinned to 'en' — there is no language option).
// Events via ctx: 'settings-change' with the settings object
//                 (+ numeric dayPhaseValue 0/1/2 for the renderer).
// ctx.settings always points at the live settings object.

import { t, applyI18n } from './i18n.js';

export const SETTINGS_STORAGE_KEY = 'hamneshin-settings';

export const DEFAULT_SETTINGS = Object.freeze({
  lang: 'en',            // pinned: English only, no language switch
  theme: 'light',         // 'dark' | 'light'
  dayPhase: 'auto',      // 'auto' | 'day' | 'dusk' | 'night'
  quality: 1,            // 0 low | 1 medium | 2 high (matches renderer view.quality)
  spatialAudio: true,
  notifications: true,
  reducedMotion: false,
  audioOnly: false,
});

const DAY_PHASE_VALUE = { day: 0, dusk: 1, night: 2 };

/** Numeric light phase for the renderer: 0 day, 1 dusk, 2 night. auto = device clock. */
export function resolveDayPhase(settings, date = new Date()) {
  const phase = settings?.dayPhase;
  if (phase in DAY_PHASE_VALUE) return DAY_PHASE_VALUE[phase];
  const h = date.getHours();
  if (h >= 6 && h < 17) return 0;
  if (h >= 17 && h < 20) return 1;
  return 2;
}

function sanitize(raw) {
  const s = { ...DEFAULT_SETTINGS };
  if (!raw || typeof raw !== 'object') return s;
  s.lang = 'en'; // English only; any stored language choice is discarded
  if (raw.theme === 'dark' || raw.theme === 'light') s.theme = raw.theme;
  if (['auto', 'day', 'dusk', 'night'].includes(raw.dayPhase)) s.dayPhase = raw.dayPhase;
  const q = Number(raw.quality);
  if ([0, 1, 2].includes(q)) s.quality = q;
  for (const k of ['spatialAudio', 'notifications', 'reducedMotion', 'audioOnly']) {
    if (typeof raw[k] === 'boolean') s[k] = raw[k];
  }
  return s;
}

export function loadSettings() {
  let saved = null;
  try { saved = JSON.parse(globalThis.localStorage?.getItem(SETTINGS_STORAGE_KEY) || 'null'); } catch { saved = null; }
  const s = sanitize(saved);
  // Default reduced motion from the OS, only until the user saves anything.
  if (!saved && globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    s.reducedMotion = true;
  }
  return s;
}

export function saveSettings(settings) {
  try { globalThis.localStorage?.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings)); } catch { /* private mode */ }
}

/** Apply settings to the document: theme classes + dataset for other modules. */
export function applySettings(settings) {
  const doc = globalThis.document;
  if (!doc) return settings;
  const root = doc.documentElement;
  root.lang = 'en';
  root.dir = 'ltr';
  root.classList.toggle('theme-dark', settings.theme === 'dark');
  root.classList.toggle('theme-light', settings.theme === 'light');
  root.classList.toggle('hamneshin-theme-dark', settings.theme === 'dark');
  root.classList.toggle('hamneshin-theme-light', settings.theme === 'light');
  root.classList.toggle('reduced-motion', !!settings.reducedMotion);
  root.classList.toggle('audio-only', !!settings.audioOnly);
  root.dataset.theme = settings.theme;
  root.dataset.quality = String(settings.quality);
  root.dataset.dayPhase = String(resolveDayPhase(settings));
  root.dataset.dayPhaseMode = settings.dayPhase;
  root.dataset.spatialAudio = settings.spatialAudio ? 'on' : 'off';
  root.dataset.notifications = settings.notifications ? 'on' : 'off';
  root.dataset.reducedMotion = settings.reducedMotion ? 'on' : 'off';
  root.dataset.audioOnly = settings.audioOnly ? 'on' : 'off';
  root.style.colorScheme = settings.theme;
  const meta = doc.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', settings.theme === 'light' ? '#f6efe3' : '#173f35');
  return settings;
}

// ── Injected panel styles (self-contained, LTR, mobile-friendly) ──
const STYLE_ID = 'hamneshin-settings-style';
function injectStyle() {
  const doc = globalThis.document;
  if (!doc || doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `
.hs-settings{font-family:inherit;color:inherit;min-width:min(340px,86vw);max-width:420px;
  max-height:min(78vh,640px);overflow-y:auto;padding:4px 2px;box-sizing:border-box}
.hs-settings *{box-sizing:border-box}
.hs-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:6px}
.hs-head h2{margin:0;font-size:19px}
.hs-close{width:40px;height:40px;border:0;border-radius:12px;cursor:pointer;font-size:16px;
  background:rgba(127,127,127,.16);color:inherit}
.hs-row{padding:12px 2px;border-top:1px solid rgba(127,127,127,.22)}
.hs-row:first-of-type{border-top:0}
.hs-label{font-weight:700;font-size:15px;margin-bottom:8px}
.hs-hint{font-size:12.5px;opacity:.72;margin-top:3px;line-height:1.7}
.hs-seg{display:flex;gap:6px;flex-wrap:wrap}
.hs-seg button{flex:1 1 auto;min-height:44px;padding:8px 10px;border-radius:12px;cursor:pointer;
  border:1.5px solid rgba(127,127,127,.4);background:transparent;color:inherit;
  font:inherit;font-size:14px;transition:background .15s,border-color .15s}
.hs-seg button[aria-pressed="true"]{background:#2a9d8f;border-color:#2a9d8f;color:#fff;font-weight:700}
.hs-toggle-row{display:flex;align-items:center;justify-content:space-between;gap:14px}
.hs-toggle-row .hs-label{margin:0}
.hs-switch{position:relative;flex:0 0 auto;width:56px;height:32px;border-radius:999px;cursor:pointer;
  border:1.5px solid rgba(127,127,127,.45);background:rgba(127,127,127,.25);padding:0}
.hs-switch::after{content:"";position:absolute;top:3px;left:3px;width:23px;height:23px;
  border-radius:50%;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.35);transition:transform .18s}
.hs-switch[aria-checked="true"]{background:#2a9d8f;border-color:#2a9d8f}
.hs-switch[aria-checked="true"]::after{transform:translateX(24px)}
.hs-reset{width:100%;min-height:44px;margin-top:14px;border-radius:12px;cursor:pointer;font:inherit;
  border:1.5px solid rgba(220,90,70,.65);background:transparent;color:#e0654f;font-weight:700}
.hs-settings button:focus-visible{outline:3px solid #f4a259;outline-offset:2px}
.hs-overlay{position:fixed;inset:0;z-index:1200;display:flex;align-items:center;justify-content:center;
  background:rgba(10,20,17,.55);padding:14px}
.hs-card{background:#173f35;color:#fff7ea;border-radius:20px;padding:18px;
  box-shadow:0 18px 50px rgba(0,0,0,.45);max-width:min(440px,94vw);width:100%}
html.theme-light .hs-card{background:#fffaf0;color:#21312b}
.hs-fab{position:fixed;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:1100;
  width:48px;height:48px;border-radius:50%;border:0;cursor:pointer;font-size:21px;
  background:#173f35;color:#fff7ea;box-shadow:0 6px 20px rgba(0,0,0,.35)}
@media (max-width:560px){.hs-settings{min-width:0;width:100%}.hs-seg button{font-size:13.5px}}
@media (prefers-reduced-motion:reduce){.hs-seg button,.hs-switch::after{transition:none}}
html.reduced-motion .hs-seg button,html.reduced-motion .hs-switch::after{transition:none}`;
  doc.head.appendChild(style);
}

export function initSettings(ctx = {}) {
  injectStyle();
  const settings = loadSettings();
  let panelEl = null;
  let ownOverlay = null;

  if (ctx && typeof ctx === 'object') ctx.settings = settings;

  const snapshot = () => ({ ...settings, dayPhaseValue: resolveDayPhase(settings) });

  function emitSettings() {
    applySettings(settings);
    saveSettings(settings);
    ctx.emit?.('settings-change', snapshot());
    globalThis.dispatchEvent?.(new CustomEvent('hamneshin-settings-change', { detail: snapshot() }));
  }

  function set(patch, { fromPanel = true } = {}) {
    Object.assign(settings, sanitize({ ...settings, ...patch }));
    emitSettings();
    if (fromPanel) renderPanel();
    return snapshot();
  }

  // Notifications: ask for browser permission only on the user's own action.
  function maybeAskNotificationPermission(on) {
    if (!on || !globalThis.Notification) return;
    if (Notification.permission === 'default') Notification.requestPermission().catch(() => {});
  }

  // ── Panel building ──
  function segRow(labelKey, field, options) {
    const btns = options.map(([value, key]) =>
      `<button type="button" data-hs-field="${field}" data-hs-value="${value}"
        aria-pressed="${String(settings[field]) === String(value)}">${t(key)}</button>`).join('');
    return `<div class="hs-row"><div class="hs-label">${t(labelKey)}</div>
      <div class="hs-seg" role="group" aria-label="${t(labelKey)}">${btns}</div></div>`;
  }

  function toggleRow(labelKey, hintKey, field) {
    return `<div class="hs-row"><div class="hs-toggle-row">
      <div><div class="hs-label">${t(labelKey)}</div>
      <div class="hs-hint">${t(hintKey)}</div></div>
      <button type="button" class="hs-switch" role="switch" data-hs-toggle="${field}"
        aria-checked="${!!settings[field]}" aria-label="${t(labelKey)}"></button>
    </div></div>`;
  }

  function panelHtml() {
    return `<div class="hs-settings" dir="ltr">
      <div class="hs-head"><h2>⚙️ ${t('settings.title')}</h2>
        <button type="button" class="hs-close" data-hs-close aria-label="${t('common.close')}">✕</button></div>
      ${segRow('settings.theme', 'theme', [['dark', 'settings.themeDark'], ['light', 'settings.themeLight']])}
      ${segRow('settings.dayCycle', 'dayPhase', [['auto', 'settings.auto'], ['day', 'settings.day'], ['dusk', 'settings.dusk'], ['night', 'settings.night']])}
      <div class="hs-hint" style="padding:0 2px">${t('settings.dayCycleHint')}</div>
      ${segRow('settings.quality', 'quality', [[0, 'settings.qualityLow'], [1, 'settings.qualityMedium'], [2, 'settings.qualityHigh']])}
      ${toggleRow('settings.spatialAudio', 'settings.spatialAudioHint', 'spatialAudio')}
      ${toggleRow('settings.notifications', 'settings.notificationsHint', 'notifications')}
      ${toggleRow('settings.reducedMotion', 'settings.reducedMotionHint', 'reducedMotion')}
      ${toggleRow('settings.audioOnly', 'settings.audioOnlyHint', 'audioOnly')}
      <button type="button" class="hs-reset" data-hs-reset>${t('settings.reset')}</button>
    </div>`;
  }

  function wirePanel(el) {
    el.querySelectorAll('[data-hs-field]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const field = btn.dataset.hsField;
        let value = btn.dataset.hsValue;
        if (field === 'quality') value = Number(value);
        set({ [field]: value });
      });
    });
    el.querySelectorAll('[data-hs-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const field = btn.dataset.hsToggle;
        const next = !settings[field];
        if (field === 'notifications') maybeAskNotificationPermission(next);
        set({ [field]: next });
      });
    });
    el.querySelector('[data-hs-reset]')?.addEventListener('click', () => {
      set({ ...DEFAULT_SETTINGS });
      ctx.toast?.(t('settings.resetDone'));
    });
    el.querySelector('[data-hs-close]')?.addEventListener('click', closePanel);
  }

  function renderPanel() {
    if (!panelEl || !panelEl.isConnected) return;
    panelEl.innerHTML = panelHtml();
    wirePanel(panelEl);
  }

  function openPanel() {
    injectStyle();
    if (panelEl?.isConnected && !panelEl.hidden) { renderPanel(); return panelEl; }
    if (typeof ctx.openPanel === 'function') {
      panelEl = ctx.openPanel(panelHtml());
      ownOverlay = null;
    } else {
      ownOverlay = document.createElement('div');
      ownOverlay.className = 'hs-overlay';
      ownOverlay.innerHTML = '<div class="hs-card" role="dialog" aria-modal="true"></div>';
      document.body.appendChild(ownOverlay);
      panelEl = ownOverlay.firstElementChild;
      ownOverlay.addEventListener('click', (e) => { if (e.target === ownOverlay) closePanel(); });
    }
    if (panelEl) {
      panelEl.hidden = false;
      panelEl.innerHTML = panelHtml();
      wirePanel(panelEl);
      panelEl.querySelector('.hs-close')?.focus?.();
    }
    return panelEl;
  }

  function closePanel() {
    if (ownOverlay) { ownOverlay.remove(); ownOverlay = null; panelEl = null; return; }
    if (typeof ctx.closePanel === 'function') ctx.closePanel();
    else if (panelEl) panelEl.hidden = true;
  }

  // Dock button (or a floating one when ctx has no dock).
  if (typeof ctx.addDockButton === 'function') {
    ctx.addDockButton({ id: 'settings', icon: '⚙️', label: t('settings.title'), onClick: openPanel });
  } else if (globalThis.document) {
    const fab = document.createElement('button');
    fab.className = 'hs-fab';
    fab.textContent = '⚙️';
    fab.setAttribute('aria-label', t('settings.open'));
    fab.title = t('settings.title');
    fab.addEventListener('click', openPanel);
    document.body.appendChild(fab);
  }

  // Auto light cycle: re-check every 5 minutes; emit only on phase change.
  let lastPhase = resolveDayPhase(settings);
  const timer = globalThis.setInterval?.(() => {
    if (settings.dayPhase !== 'auto') return;
    const phase = resolveDayPhase(settings);
    if (phase !== lastPhase) { lastPhase = phase; emitSettings(); }
  }, 5 * 60 * 1000);
  timer?.unref?.(); // do not hold Node tests open

  // Initial apply + notify the other modules (renderer/rtc read from this).
  applyI18n();
  emitSettings();

  return {
    settings,
    get: snapshot,
    set,
    openPanel,
    closePanel,
    resolveDayPhase: () => resolveDayPhase(settings),
  };
}

export const init = initSettings;
export default initSettings;
