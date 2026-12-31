// Nestwork UX settings (items 41-45): settings search + reset, notification
// preferences, optional procedural interface sounds, nameplate density, and
// accent color + panel opacity with live preview. Self-contained, English
// only. Preferences persist under the nestwork-ux- localStorage prefix and
// apply immediately. Core office settings are mirrored from ctx.settings so
// search covers them too; changes mutate that live object in place, persist
// to its existing storage key, and re-emit settings-change.

const STORAGE_KEY = 'nestwork-ux-settings';
const CORE_STORAGE_KEY = 'hamneshin-settings'; // owned by modules/settings.js

const DEFAULTS = Object.freeze({
  // 42 notification preferences (each independently switchable)
  notifMentions: true,
  notifJoins: true,
  notifSounds: true,
  // 43 interface sounds (off by default, gentle when enabled)
  soundsOn: false,
  soundVolume: 30, // 0-100
  // 44 nameplate density
  plateTitles: true,
  plateStatus: true,
  plateMode: 'always', // 'always' | 'near'
  // 45 accent + panel opacity
  accent: '#2a9d8f',
  panelOpacity: 92, // 55-100
});

const CORE_DEFAULTS = Object.freeze({
  theme: 'light', dayPhase: 'auto', quality: 1,
  spatialAudio: true, notifications: true, reducedMotion: false, audioOnly: false,
});

const ACCENTS = [
  ['#2a9d8f', 'Mint'], ['#1f5c4d', 'Pine'], ['#f4a259', 'Amber'],
  ['#ef6461', 'Coral'], ['#7c6bd9', 'Violet'], ['#3a86c8', 'Sky'],
  ['#d96ba8', 'Rose'], ['#8a9a2e', 'Olive'],
];

function sanitize(raw) {
  const p = { ...DEFAULTS };
  if (!raw || typeof raw !== 'object') return p;
  for (const k of ['notifMentions', 'notifJoins', 'notifSounds', 'soundsOn', 'plateTitles', 'plateStatus']) {
    if (typeof raw[k] === 'boolean') p[k] = raw[k];
  }
  const vol = Number(raw.soundVolume);
  if (Number.isFinite(vol)) p.soundVolume = Math.min(100, Math.max(0, Math.round(vol)));
  if (raw.plateMode === 'always' || raw.plateMode === 'near') p.plateMode = raw.plateMode;
  if (typeof raw.accent === 'string' && /^#[0-9a-f]{6}$/i.test(raw.accent)) p.accent = raw.accent.toLowerCase();
  const op = Number(raw.panelOpacity);
  if (Number.isFinite(op)) p.panelOpacity = Math.min(100, Math.max(55, Math.round(op)));
  return p;
}

function loadPrefs() {
  try { return sanitize(JSON.parse(globalThis.localStorage?.getItem(STORAGE_KEY) || 'null')); }
  catch { return { ...DEFAULTS }; }
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `
.ux-settings-root{font-family:inherit;color:inherit;min-width:min(330px,86vw);max-width:430px;
  max-height:min(80dvh,680px);overflow-y:auto;padding:2px;box-sizing:border-box}
.ux-settings-root *{box-sizing:border-box}
.ux-settings-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.ux-settings-head h2{margin:0;font-size:18px}
.ux-settings-sub{margin:2px 0 10px;font-size:12.5px;opacity:.72;line-height:1.55}
.ux-settings-search{position:relative;margin-bottom:6px}
.ux-settings-search input{width:100%;min-height:44px;padding:10px 38px 10px 14px;border-radius:13px;
  font:inherit;font-size:14.5px;color:inherit;background:rgba(127,127,127,.12);
  border:1.5px solid rgba(127,127,127,.35);outline:none}
.ux-settings-search input:focus{border-color:var(--ux-settings-accent,#2a9d8f);
  box-shadow:0 0 0 3px color-mix(in srgb,var(--ux-settings-accent,#2a9d8f) 28%,transparent)}
.ux-settings-search-clear{position:absolute;right:6px;top:50%;transform:translateY(-50%);
  width:32px;height:32px;border:0;border-radius:50%;cursor:pointer;background:transparent;
  color:inherit;font-size:14px;opacity:.7}
.ux-settings-count{font-size:11.5px;opacity:.65;margin:0 2px 4px}
.ux-settings-section{margin-top:8px}
.ux-settings-section>h3{margin:12px 2px 2px;font-size:12px;letter-spacing:.09em;
  text-transform:uppercase;opacity:.6}
.ux-settings-row{padding:11px 2px;border-top:1px solid rgba(127,127,127,.2)}
.ux-settings-row[hidden],.ux-settings-section[hidden]{display:none}
.ux-settings-flex{display:flex;align-items:center;justify-content:space-between;gap:14px}
.ux-settings-label{font-weight:700;font-size:14.5px}
.ux-settings-hint{font-size:12.5px;opacity:.72;margin-top:2px;line-height:1.55}
.ux-settings-switch{position:relative;flex:0 0 auto;width:54px;height:31px;border-radius:999px;
  cursor:pointer;border:1.5px solid rgba(127,127,127,.45);background:rgba(127,127,127,.25);padding:0}
.ux-settings-switch::after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;
  border-radius:50%;background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.35);transition:transform .18s}
.ux-settings-switch[aria-checked="true"]{background:var(--ux-settings-accent,#2a9d8f);
  border-color:var(--ux-settings-accent,#2a9d8f)}
.ux-settings-switch[aria-checked="true"]::after{transform:translateX(23px)}
.ux-settings-seg{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.ux-settings-seg button{flex:1 1 auto;min-height:42px;padding:8px 10px;border-radius:12px;
  cursor:pointer;border:1.5px solid rgba(127,127,127,.4);background:transparent;color:inherit;
  font:inherit;font-size:13.5px}
.ux-settings-seg button[aria-pressed="true"]{background:var(--ux-settings-accent,#2a9d8f);
  border-color:var(--ux-settings-accent,#2a9d8f);color:#fff;font-weight:700}
.ux-settings-range{display:flex;align-items:center;gap:12px;margin-top:8px}
.ux-settings-range input[type="range"]{flex:1;min-height:32px;accent-color:var(--ux-settings-accent,#2a9d8f)}
.ux-settings-range output{flex:0 0 46px;text-align:right;font-weight:700;font-size:13.5px;
  font-variant-numeric:tabular-nums}
.ux-settings-swatches{display:flex;gap:9px;flex-wrap:wrap;align-items:center;margin-top:10px}
.ux-settings-swatch{width:38px;height:38px;border-radius:50%;cursor:pointer;padding:0;
  border:2.5px solid rgba(127,127,127,.35)}
.ux-settings-swatch[aria-pressed="true"]{border-color:currentColor;outline:2.5px solid var(--ux-settings-accent,#2a9d8f);
  outline-offset:2px;transform:scale(1.08)}
.ux-settings-custom{display:inline-flex;align-items:center;gap:7px;font-size:12.5px;font-weight:700}
.ux-settings-custom input[type="color"]{width:42px;height:38px;padding:2px;border-radius:11px;
  border:1.5px solid rgba(127,127,127,.4);background:transparent;cursor:pointer}
.ux-settings-preview{margin-top:12px;padding:13px;border-radius:15px;
  background:var(--glass,rgba(255,250,240,.92));border:1.5px solid var(--ux-settings-accent,#2a9d8f);
  box-shadow:0 8px 22px rgba(20,40,32,.18)}
.ux-settings-preview-title{font-weight:800;font-size:14px;color:var(--ux-settings-accent,#2a9d8f)}
.ux-settings-preview p{margin:3px 0 10px;font-size:12.5px;opacity:.78;line-height:1.55}
.ux-settings-preview-btn{border:0;border-radius:999px;padding:8px 16px;cursor:pointer;font:inherit;
  font-weight:800;font-size:13px;color:#fff;background:var(--ux-settings-accent,#2a9d8f)}
.ux-settings-plate-preview{display:inline-flex;align-items:center;gap:6px;margin-top:10px;
  padding:3px 12px;border-radius:999px;background:rgba(23,42,36,.85);color:#fff7ea;
  font-size:12.5px;font-weight:700}
.ux-settings-plate-dot{width:8px;height:8px;border-radius:50%;background:#3ecf6e;flex:none}
.ux-settings-plate-job{opacity:.75;font-weight:600}
.ux-settings-tests{display:flex;gap:6px;flex-wrap:wrap;margin-top:9px}
.ux-settings-tests button{min-height:38px;padding:7px 13px;border-radius:999px;cursor:pointer;
  border:1.5px solid rgba(127,127,127,.4);background:transparent;color:inherit;font:inherit;font-size:13px}
.ux-settings-empty{padding:22px 10px;text-align:center;font-size:13.5px;opacity:.75;line-height:1.7}
.ux-settings-reset{width:100%;min-height:45px;margin:16px 0 4px;border-radius:13px;cursor:pointer;
  font:inherit;border:1.5px solid rgba(220,90,70,.65);background:transparent;color:#d95b47;font-weight:800}
.ux-settings-confirm{margin-top:16px;padding:13px;border-radius:14px;
  border:1.5px solid rgba(220,90,70,.6);background:rgba(220,90,70,.09)}
.ux-settings-confirm p{margin:0 0 11px;font-size:13.5px;line-height:1.6}
.ux-settings-confirm-btns{display:flex;gap:8px}
.ux-settings-confirm-btns button{flex:1;min-height:43px;border-radius:12px;cursor:pointer;
  font:inherit;font-weight:800;border:1.5px solid rgba(127,127,127,.4);background:transparent;color:inherit}
.ux-settings-confirm-btns .ux-settings-danger{background:#d95b47;border-color:#d95b47;color:#fff}
.ux-settings-root button:focus-visible,.ux-settings-root input:focus-visible{
  outline:3px solid var(--ux-settings-accent,#2a9d8f);outline-offset:2px}
/* 44: nameplate density applied to the live map labels */
html.ux-settings-no-titles .label .p-title{display:none}
html.ux-settings-no-status .label .st-dot{display:none}
.label .nametag{transition:opacity .25s}
.label.ux-settings-plate-far .nametag{opacity:0}
@media (max-width:560px){.ux-settings-root{min-width:0;width:100%}}
@media (prefers-reduced-motion:reduce){
  .ux-settings-switch::after,.label .nametag{transition:none}}
html.reduced-motion .ux-settings-switch::after,html.reduced-motion .label .nametag{transition:none}`;

export function init(ctx = {}) {
  const doc = globalThis.document;
  if (!doc) return {};
  let prefs = loadPrefs();
  let panelEl = null;
  let confirmReset = false;
  let searchQuery = '';

  try {
    if (!doc.getElementById('ux-settings-style')) {
      const style = doc.createElement('style');
      style.id = 'ux-settings-style';
      style.textContent = CSS;
      doc.head.appendChild(style);
    }
  } catch { /* styling is best-effort */ }

  const save = () => {
    try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(prefs)); } catch { /* private mode */ }
  };

  // ── Apply (45 accent/opacity, 44 nameplate classes) ──────────────────
  function apply() {
    try {
      const root = doc.documentElement;
      root.style.setProperty('--ux-settings-accent', prefs.accent);
      root.style.setProperty('--mint', prefs.accent);
      const dark = root.dataset.theme === 'dark' || ctx.settings?.theme === 'dark';
      const rgb = dark ? '28,43,38' : '255,250,240';
      root.style.setProperty('--glass', `rgba(${rgb},${(prefs.panelOpacity / 100).toFixed(2)})`);
      root.classList.toggle('ux-settings-no-titles', !prefs.plateTitles);
      root.classList.toggle('ux-settings-no-status', !prefs.plateStatus);
      root.dataset.uxPlateMode = prefs.plateMode;
      if (prefs.plateMode !== 'near') clearFarPlates();
    } catch { /* never block the office */ }
  }

  function set(patch) {
    prefs = sanitize({ ...prefs, ...patch });
    save();
    apply();
    refreshPanel();
  }

  // ── 43: procedural interface sounds ──────────────────────────────────
  let audioCtx = null;
  let lastClickAt = 0;
  function ensureAudio() {
    try {
      const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!AC) return null;
      if (!audioCtx) audioCtx = new AC();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return audioCtx;
    } catch { return null; }
  }
  function tone(freq, at, dur, type = 'sine') {
    const ac = ensureAudio();
    if (!ac) return;
    try {
      const t0 = ac.currentTime + at;
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      const peak = Math.max(0.0001, (prefs.soundVolume / 100) * 0.12); // stays gentle
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(peak, t0 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(gain).connect(ac.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.05);
    } catch { /* audio is optional */ }
  }
  function playSound(kind, { force = false } = {}) {
    if (prefs.soundVolume <= 0) return;
    if (!force && !prefs.soundsOn) return;
    if (kind === 'click') tone(660, 0, 0.07, 'triangle');
    else if (kind === 'notify') { tone(880, 0, 0.16); tone(1174.66, 0.11, 0.2); }
    else if (kind === 'join') { tone(523.25, 0, 0.14); tone(659.25, 0.1, 0.14); tone(783.99, 0.2, 0.22); }
  }
  try {
    doc.addEventListener('pointerdown', (e) => {
      if (!prefs.soundsOn) return;
      const now = Date.now();
      if (now - lastClickAt < 70) return;
      if (e.target?.closest?.('button, a, [role="button"], [role="switch"]')) {
        lastClickAt = now;
        playSound('click');
      }
    }, { passive: true });
  } catch { /* optional */ }

  // ── 42: notification preferences ─────────────────────────────────────
  const masterOn = () => ctx.settings?.notifications !== false;
  function notify(kind, title, body) {
    try {
      if (!masterOn()) return;
      if (kind === 'mention' && !prefs.notifMentions) return;
      if (kind === 'join' && !prefs.notifJoins) return;
      ctx.toast?.(body ? `${title}: ${body}` : title);
      if (prefs.notifSounds) playSound(kind === 'join' ? 'join' : 'notify');
      if (doc.hidden && globalThis.Notification?.permission === 'granted') {
        new Notification(title, { body: body || '', tag: `nestwork-${kind}` });
      }
    } catch { /* notifications must never break chat */ }
  }
  try {
    ctx.on?.('chat', (msg) => {
      try {
        if (!msg || typeof msg.text !== 'string') return;
        const myId = ctx.S?.myId;
        if (msg.from && myId && msg.from === myId) return;
        const myName = String(ctx.S?.name || ctx.me?.()?.name || '').trim();
        const isDm = msg.scope === 'dm' || (myId && msg.to === myId);
        const mentioned = myName.length > 1
          && msg.text.toLowerCase().includes(`@${myName.toLowerCase()}`);
        if (isDm) notify('mention', `Private message from ${msg.name || 'a teammate'}`, msg.text.slice(0, 90));
        else if (mentioned) notify('mention', `${msg.name || 'A teammate'} mentioned you`, msg.text.slice(0, 90));
      } catch { /* ignore malformed chat */ }
    });
    ctx.on?.('peer-join', (peer) => {
      const name = peer?.name;
      if (typeof name === 'string' && name) notify('join', `${name} joined the office`);
    });
    // Re-apply glass tint when the core theme flips.
    ctx.on?.('settings-change', () => { apply(); refreshPanel(); });
  } catch { /* bus is optional */ }

  // ── 44: near-only nameplates ─────────────────────────────────────────
  // Labels carry no peer id, so match each label's screen position to the
  // projected peer positions and fade plates of teammates who are not near.
  function clearFarPlates() {
    try { doc.querySelectorAll('.label.ux-settings-plate-far')
      .forEach((el) => el.classList.remove('ux-settings-plate-far')); } catch { /* noop */ }
  }
  function updateNearPlates() {
    if (prefs.plateMode !== 'near') return;
    try {
      const project = ctx.S?.renderer?.project;
      const labels = [...doc.querySelectorAll('.label')];
      if (typeof project !== 'function' || !labels.length) return;
      const near = new Set((ctx.nearIds?.() || []).map(String));
      const spots = (ctx.peers?.() || []).map((p) => {
        const s = project(p.x, p.y);
        return s ? { id: String(p.id), sx: s.sx, sy: s.sy } : null;
      }).filter(Boolean);
      for (const el of labels) {
        if (el.classList.contains('me') || el.style.display === 'none') {
          el.classList.remove('ux-settings-plate-far');
          continue;
        }
        const m = /translate\((-?[\d.]+)px,\s*(-?[\d.]+)px\)/.exec(el.style.transform || '');
        if (!m) continue;
        const lx = Number(m[1]); const ly = Number(m[2]);
        let best = null; let bestDist = 130; // label sits above the avatar
        for (const s of spots) {
          const d = Math.hypot(s.sx - lx, s.sy - ly);
          if (d < bestDist) { bestDist = d; best = s; }
        }
        el.classList.toggle('ux-settings-plate-far', !!best && !near.has(best.id));
      }
    } catch { /* plates stay visible on any mismatch */ }
  }
  try {
    const timer = globalThis.setInterval?.(updateNearPlates, 600);
    timer?.unref?.();
  } catch { /* optional */ }

  // ── Core office settings (mirrored so search covers everything) ──────
  function coreSet(patch) {
    try {
      const s = ctx.settings;
      if (!s || typeof s !== 'object') return;
      Object.assign(s, patch);
      s.lang = 'en';
      try { globalThis.localStorage?.setItem(CORE_STORAGE_KEY, JSON.stringify(s)); } catch { /* private mode */ }
      const root = doc.documentElement;
      root.classList.toggle('theme-dark', s.theme === 'dark');
      root.classList.toggle('theme-light', s.theme === 'light');
      root.classList.toggle('reduced-motion', !!s.reducedMotion);
      root.classList.toggle('audio-only', !!s.audioOnly);
      root.dataset.theme = s.theme;
      root.dataset.quality = String(s.quality);
      root.dataset.notifications = s.notifications ? 'on' : 'off';
      root.dataset.reducedMotion = s.reducedMotion ? 'on' : 'off';
      root.dataset.audioOnly = s.audioOnly ? 'on' : 'off';
      root.style.colorScheme = s.theme;
      apply(); // glass tint follows the theme
      ctx.emit?.('settings-change', s);
    } catch { /* core settings stay as they were */ }
    refreshPanel();
  }

  // ── 41: searchable panel + reset with confirmation ───────────────────
  const switchRow = (key, label, hint, on, keywords) => `
    <div class="ux-settings-row" data-ux-row data-ux-search="${esc(keywords)}">
      <div class="ux-settings-flex">
        <div><div class="ux-settings-label">${label}</div>
        <div class="ux-settings-hint">${hint}</div></div>
        <button type="button" class="ux-settings-switch" role="switch" data-ux-toggle="${key}"
          aria-checked="${!!on}" aria-label="${label}"></button>
      </div>
    </div>`;

  const segRow = (key, label, hint, value, options, keywords, core = false) => `
    <div class="ux-settings-row" data-ux-row data-ux-search="${esc(keywords)}">
      <div class="ux-settings-label">${label}</div>
      ${hint ? `<div class="ux-settings-hint">${hint}</div>` : ''}
      <div class="ux-settings-seg" role="group" aria-label="${label}">
        ${options.map(([v, text]) => `<button type="button" data-ux-seg="${key}" data-ux-value="${v}"
          ${core ? 'data-ux-core="1"' : ''} aria-pressed="${String(value) === String(v)}">${text}</button>`).join('')}
      </div>
    </div>`;

  function panelHtml() {
    const s = ctx.settings || CORE_DEFAULTS;
    return `<div class="ux-settings-root">
      <div class="ux-settings-head"><h2>Personalize</h2></div>
      <p class="ux-settings-sub">Notifications, sounds, nameplates and colors. Everything applies instantly and is saved on this device.</p>
      <div class="ux-settings-search">
        <input type="search" data-ux-search-input placeholder="Search settings, e.g. sound, theme, nameplate"
          aria-label="Search settings" value="${esc(searchQuery)}" autocomplete="off">
        <button type="button" class="ux-settings-search-clear" data-ux-search-clear
          aria-label="Clear search" ${searchQuery ? '' : 'hidden'}>&#10005;</button>
      </div>
      <p class="ux-settings-count" data-ux-count aria-live="polite"></p>

      <section class="ux-settings-section" data-ux-section>
        <h3>Notifications</h3>
        ${switchRow('notifMentions', 'Mentions and private messages',
          'Toast (and a browser notification when the tab is hidden) when someone @mentions you or messages you privately.',
          prefs.notifMentions, 'notifications mentions private messages dm ping alert toast')}
        ${switchRow('notifJoins', 'Teammate joins',
          'Let me know when a teammate joins the office.',
          prefs.notifJoins, 'notifications joins arrivals teammate entered online alert')}
        ${switchRow('notifSounds', 'Notification sounds',
          'Play a soft chime with mention and join notifications. Needs interface sounds below.',
          prefs.notifSounds, 'notifications sounds chime audio alert mention join')}
      </section>

      <section class="ux-settings-section" data-ux-section>
        <h3>Interface sounds</h3>
        ${switchRow('soundsOn', 'Interface sounds',
          'Soft procedural sounds for clicks, notifications and joins. Off by default.',
          prefs.soundsOn, 'sounds audio click interface ui volume mute chime')}
        <div class="ux-settings-row" data-ux-row data-ux-search="sounds volume loudness level audio">
          <div class="ux-settings-label">Sound volume</div>
          <div class="ux-settings-range">
            <input type="range" min="0" max="100" step="1" value="${prefs.soundVolume}"
              data-ux-range="soundVolume" aria-label="Sound volume">
            <output data-ux-output="soundVolume">${prefs.soundVolume}%</output>
          </div>
          <div class="ux-settings-tests">
            <button type="button" data-ux-test="click">Test click</button>
            <button type="button" data-ux-test="notify">Test notification</button>
            <button type="button" data-ux-test="join">Test join</button>
          </div>
        </div>
      </section>

      <section class="ux-settings-section" data-ux-section>
        <h3>Nameplates</h3>
        ${segRow('plateMode', 'Show nameplates', 'Near only fades plates of teammates who are not close enough to talk to. Your own plate always shows.',
          prefs.plateMode, [['always', 'Always'], ['near', 'Near only']],
          'nameplate name tag label density near always distance plates')}
        ${switchRow('plateTitles', 'Job titles on nameplates',
          'Show each teammate\'s job title next to their name.',
          prefs.plateTitles, 'nameplate title job role label density')}
        ${switchRow('plateStatus', 'Status dot on nameplates',
          'Show the colored availability dot next to each name.',
          prefs.plateStatus, 'nameplate status dot availability busy focus label density')}
        <div class="ux-settings-row" data-ux-row data-ux-search="nameplate preview example label">
          <div class="ux-settings-label">Preview</div>
          <span class="ux-settings-plate-preview">
            ${prefs.plateStatus ? '<span class="ux-settings-plate-dot"></span>' : ''}Alex
            ${prefs.plateTitles ? '<span class="ux-settings-plate-job">Designer</span>' : ''}
          </span>
        </div>
      </section>

      <section class="ux-settings-section" data-ux-section>
        <h3>Appearance</h3>
        <div class="ux-settings-row" data-ux-row data-ux-search="accent color colour theme highlight picker appearance">
          <div class="ux-settings-label">Accent color</div>
          <div class="ux-settings-hint">Used for buttons, switches and highlights across the office.</div>
          <div class="ux-settings-swatches">
            ${ACCENTS.map(([hex, name]) => `<button type="button" class="ux-settings-swatch"
              style="background:${hex}" data-ux-accent="${hex}" title="${name}"
              aria-label="Accent ${name}" aria-pressed="${prefs.accent === hex}"></button>`).join('')}
            <label class="ux-settings-custom">
              <input type="color" value="${prefs.accent}" data-ux-accent-custom aria-label="Custom accent color">
              Custom
            </label>
          </div>
        </div>
        <div class="ux-settings-row" data-ux-row data-ux-search="panel opacity transparency glass blur appearance">
          <div class="ux-settings-label">Panel opacity</div>
          <div class="ux-settings-hint">Lower values let more of the office show through panels.</div>
          <div class="ux-settings-range">
            <input type="range" min="55" max="100" step="1" value="${prefs.panelOpacity}"
              data-ux-range="panelOpacity" aria-label="Panel opacity">
            <output data-ux-output="panelOpacity">${prefs.panelOpacity}%</output>
          </div>
          <div class="ux-settings-preview" aria-hidden="true">
            <div class="ux-settings-preview-title">Live preview</div>
            <p>This card uses your accent color and panel opacity, just like the real panels.</p>
            <button type="button" class="ux-settings-preview-btn" tabindex="-1">Accent button</button>
          </div>
        </div>
      </section>

      <section class="ux-settings-section" data-ux-section>
        <h3>Office settings</h3>
        ${segRow('theme', 'Theme', '', s.theme, [['dark', 'Dark'], ['light', 'Light']],
          'theme dark light mode appearance', true)}
        ${segRow('dayPhase', 'Office light', 'Auto follows your device clock.', s.dayPhase,
          [['auto', 'Auto'], ['day', 'Day'], ['dusk', 'Dusk'], ['night', 'Night']],
          'day dusk night light cycle phase time', true)}
        ${segRow('quality', 'Graphics quality', '', s.quality,
          [[0, 'Low'], [1, 'Medium'], [2, 'High']], 'quality graphics performance fps', true)}
        ${switchRow('core:spatialAudio', 'Spatial audio', 'Voices get quieter and pan as teammates move away.',
          s.spatialAudio, 'spatial audio voice sound distance pan')}
        ${switchRow('core:notifications', 'All notifications', 'Master switch for every notification above.',
          s.notifications, 'notifications master all alerts mute')}
        ${switchRow('core:reducedMotion', 'Reduced motion', 'Calm down animations across the office.',
          s.reducedMotion, 'reduced motion animation accessibility calm')}
        ${switchRow('core:audioOnly', 'Audio only', 'Turn cameras off to save bandwidth.',
          s.audioOnly, 'audio only camera video bandwidth')}
      </section>

      <div class="ux-settings-empty" data-ux-empty hidden>
        No settings match your search.<br>Try "sound", "theme" or "nameplate".
      </div>

      ${confirmReset ? `
      <div class="ux-settings-confirm" role="alertdialog" aria-label="Confirm reset">
        <p>Reset every setting on this page, including office settings, back to its default? This cannot be undone.</p>
        <div class="ux-settings-confirm-btns">
          <button type="button" data-ux-reset-cancel>Keep my settings</button>
          <button type="button" class="ux-settings-danger" data-ux-reset-confirm>Yes, reset all</button>
        </div>
      </div>` : `
      <button type="button" class="ux-settings-reset" data-ux-reset>Reset all settings to defaults</button>`}
    </div>`;
  }

  function applySearch() {
    if (!panelEl?.isConnected) return;
    const q = searchQuery.trim().toLowerCase();
    let visible = 0;
    panelEl.querySelectorAll('[data-ux-row]').forEach((row) => {
      const hay = `${row.dataset.uxSearch || ''} ${row.textContent || ''}`.toLowerCase();
      const show = !q || q.split(/\s+/).every((word) => hay.includes(word));
      row.hidden = !show;
      if (show) visible += 1;
    });
    panelEl.querySelectorAll('[data-ux-section]').forEach((sec) => {
      sec.hidden = ![...sec.querySelectorAll('[data-ux-row]')].some((r) => !r.hidden);
    });
    const empty = panelEl.querySelector('[data-ux-empty]');
    if (empty) empty.hidden = visible > 0;
    const count = panelEl.querySelector('[data-ux-count]');
    if (count) count.textContent = q ? `${visible} setting${visible === 1 ? '' : 's'} match "${searchQuery.trim()}"` : '';
    const clear = panelEl.querySelector('[data-ux-search-clear]');
    if (clear) clear.hidden = !searchQuery;
  }

  function wirePanel(el) {
    el.querySelector('[data-ux-search-input]')?.addEventListener('input', (e) => {
      searchQuery = e.target.value || '';
      applySearch();
    });
    el.querySelector('[data-ux-search-clear]')?.addEventListener('click', () => {
      searchQuery = '';
      const input = el.querySelector('[data-ux-search-input]');
      if (input) { input.value = ''; input.focus(); }
      applySearch();
    });
    el.querySelectorAll('[data-ux-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.uxToggle;
        if (key.startsWith('core:')) {
          const field = key.slice(5);
          const next = !ctx.settings?.[field];
          if (field === 'notifications' && next
              && globalThis.Notification?.permission === 'default') {
            Notification.requestPermission().catch(() => {});
          }
          coreSet({ [field]: next });
        } else {
          const next = !prefs[key];
          if (key === 'soundsOn' && next) ensureAudio(); // unlock inside the gesture
          set({ [key]: next });
          if (key === 'soundsOn' && next) playSound('notify');
        }
      });
    });
    el.querySelectorAll('[data-ux-seg]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.uxSeg;
        let value = btn.dataset.uxValue;
        if (btn.dataset.uxCore) {
          if (key === 'quality') value = Number(value);
          coreSet({ [key]: value });
        } else set({ [key]: value });
      });
    });
    el.querySelectorAll('[data-ux-range]').forEach((input) => {
      input.addEventListener('input', () => {
        const key = input.dataset.uxRange;
        prefs = sanitize({ ...prefs, [key]: Number(input.value) });
        save();
        apply();
        const out = el.querySelector(`[data-ux-output="${key}"]`);
        if (out) out.textContent = `${prefs[key]}%`;
      });
      input.addEventListener('change', () => {
        if (input.dataset.uxRange === 'soundVolume') playSound('notify', { force: true });
      });
    });
    el.querySelectorAll('[data-ux-accent]').forEach((btn) => {
      btn.addEventListener('click', () => set({ accent: btn.dataset.uxAccent }));
    });
    el.querySelector('[data-ux-accent-custom]')?.addEventListener('input', (e) => {
      prefs = sanitize({ ...prefs, accent: e.target.value });
      save();
      apply();
      el.querySelectorAll('[data-ux-accent]').forEach((b) => {
        b.setAttribute('aria-pressed', String(prefs.accent === b.dataset.uxAccent));
      });
    });
    el.querySelectorAll('[data-ux-test]').forEach((btn) => {
      btn.addEventListener('click', () => playSound(btn.dataset.uxTest, { force: true }));
    });
    el.querySelector('[data-ux-reset]')?.addEventListener('click', () => {
      confirmReset = true;
      renderPanel();
      panelEl?.querySelector('[data-ux-reset-cancel]')?.focus?.();
    });
    el.querySelector('[data-ux-reset-cancel]')?.addEventListener('click', () => {
      confirmReset = false;
      renderPanel();
    });
    el.querySelector('[data-ux-reset-confirm]')?.addEventListener('click', () => {
      confirmReset = false;
      prefs = { ...DEFAULTS };
      save();
      apply();
      coreSet({ ...CORE_DEFAULTS });
      ctx.toast?.('All settings are back to their defaults');
      renderPanel();
    });
  }

  function renderPanel() {
    if (!panelEl?.isConnected) return;
    const active = doc.activeElement;
    const inside = active && panelEl.contains(active);
    const wasSearch = inside && active.dataset?.uxSearchInput !== undefined;
    // Remember the focused control so re-rendering does not drop keyboard focus.
    let focusSel = null;
    if (inside && !wasSearch) {
      for (const attr of ['uxToggle', 'uxSeg', 'uxAccent', 'uxTest']) {
        if (active.dataset?.[attr] !== undefined) {
          const name = attr.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
          const val = active.dataset.uxValue;
          focusSel = `[data-${name}="${active.dataset[attr]}"]`
            + (val !== undefined ? `[data-ux-value="${val}"]` : '');
          break;
        }
      }
    }
    panelEl.innerHTML = panelHtml();
    wirePanel(panelEl);
    applySearch();
    if (focusSel) panelEl.querySelector(focusSel)?.focus?.();
    if (wasSearch) {
      const input = panelEl.querySelector('[data-ux-search-input]');
      if (input) {
        input.focus();
        try { input.setSelectionRange(input.value.length, input.value.length); } catch { /* noop */ }
      }
    }
  }
  // Refresh control states without stealing focus from search or sliders.
  function refreshPanel() {
    if (!panelEl?.isConnected) return;
    const active = doc.activeElement;
    if (active && panelEl.contains(active)
        && (active.type === 'range' || active.type === 'color')) return;
    renderPanel();
  }

  function openPanel() {
    try {
      if (typeof ctx.openPanel === 'function') {
        panelEl = ctx.openPanel(panelHtml());
      } else {
        panelEl = doc.createElement('div');
        panelEl.innerHTML = panelHtml();
        doc.body.appendChild(panelEl);
      }
      if (panelEl) {
        panelEl.innerHTML = panelHtml();
        wirePanel(panelEl);
        applySearch();
        panelEl.querySelector('[data-ux-search-input]')?.focus?.();
      }
    } catch { /* panel is optional */ }
    return panelEl;
  }

  try {
    ctx.addDockButton?.({ id: 'ux-settings', icon: '\u{1F39B}\uFE0F', label: 'Personalize', onClick: openPanel });
  } catch { /* dock is optional */ }

  apply();
  return { openPanel, getPrefs: () => ({ ...prefs }), playSound };
}

export default init;
