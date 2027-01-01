// Nestwork UX 1-5 (agent 1): entry and onboarding.
//   1. Returning-user one-tap rejoin chip (saved name / avatar / office).
//   2. Live nameplate preview while typing name and job title.
//   3. Inline validation hints for name and office code, before submit.
//   4. Join progress steps (Connecting / Loading office / Ready) + skeleton.
//   5. Dismissible first-visit quick-start cards, remembered per browser.
//   6. Login scroll fix: the card is taller than a phone viewport, and
//      flex centering (align-items:center) pushed its top above the scroll
//      origin, so the title and name field were unreachable. Safe centering
//      via margin:auto + dvh + safe-area padding keeps every part reachable.
// Contract: export function init(ctx), self-contained, own CSS (ux-entry-),
// English only, name-only login unchanged. init() runs once on the login
// screen and again after joining, so it is idempotent. Every lookup is
// defensive: nothing here may throw, log, or block joining.

const AVATAR_COLORS = [
  { body: "#ef6461", hair: "#3b2a20", skin: "#f2c29b", style: 0 },
  { body: "#2a9d8f", hair: "#141414", skin: "#c68642", style: 1 },
  { body: "#4361ee", hair: "#5b3a1e", skin: "#ffdbac", style: 2 },
  { body: "#8338ec", hair: "#2b1055", skin: "#e8b08a", style: 3 },
  { body: "#ff5d8f", hair: "#6d2c00", skin: "#f2c29b", style: 1 },
  { body: "#f4a259", hair: "#22223b", skin: "#8d5524", style: 0 },
  { body: "#43aa8b", hair: "#7f4f24", skin: "#ffdbac", style: 2 },
  { body: "#3d5a80", hair: "#0f0f0f", skin: "#c68642", style: 3 },
];

const CSS = `
.ux-entry-chip{display:flex;align-items:center;gap:12px;margin:0 0 18px;padding:10px 12px;
  background:linear-gradient(135deg,#e2f2ec,#fdf3df);border:1.5px solid rgba(42,157,143,.45);
  border-radius:16px;text-align:start;animation:ux-entry-pop .25s ease}
.ux-entry-chip canvas{width:44px;height:44px;flex:0 0 auto;border-radius:12px;background:#fff}
.ux-entry-chip-text{flex:1 1 auto;min-width:0;line-height:1.35}
.ux-entry-chip-text strong{display:block;font-size:15px;color:var(--teal,#173f35);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ux-entry-chip-text span{display:block;font-size:12.5px;color:var(--ink-soft,#5a6b63);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ux-entry-rejoin{flex:0 0 auto;padding:9px 16px;border-radius:999px;font-weight:800;font-size:14px;
  color:#fff;background:linear-gradient(135deg,var(--mint,#2a9d8f),var(--teal-2,#1f5c4d));
  box-shadow:0 6px 16px rgba(31,92,77,.3);transition:transform .12s}
.ux-entry-rejoin:hover{transform:translateY(-1px)}
.ux-entry-rejoin:disabled{opacity:.6;cursor:default;transform:none}
.ux-entry-chip-x{flex:0 0 auto;width:26px;height:26px;border-radius:50%;font-size:14px;
  color:var(--ink-soft,#5a6b63);line-height:1}
.ux-entry-chip-x:hover{background:rgba(23,63,53,.08)}
.ux-entry-preview{margin:16px 0 2px}
.ux-entry-preview-head{display:flex;align-items:baseline;gap:8px;margin:0 2px 8px}
.ux-entry-preview-head b{font-size:14px;color:var(--teal,#173f35)}
.ux-entry-preview-head span{font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;
  color:var(--mint,#2a9d8f)}
.ux-entry-plate{display:flex;align-items:center;gap:12px;padding:10px 14px;border-radius:16px;
  background:var(--glass-dark,rgba(23,63,53,.88));color:#fff7ea;box-shadow:var(--shadow,0 10px 34px rgba(20,40,32,.28))}
.ux-entry-plate canvas{width:46px;height:46px;flex:0 0 auto;border-radius:50%;
  background:rgba(255,247,234,.14);border:2px solid rgba(233,196,106,.8)}
.ux-entry-plate-text{flex:1 1 auto;min-width:0;line-height:1.3}
.ux-entry-plate-name{display:block;font-size:17px;font-weight:800;white-space:nowrap;
  overflow:hidden;text-overflow:ellipsis}
.ux-entry-plate-title{display:block;font-size:13px;color:rgba(255,247,234,.78);
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-height:17px}
.ux-entry-plate-empty{opacity:.55;font-style:italic;font-weight:600}
.ux-entry-plate-status{flex:0 0 auto;display:flex;align-items:center;gap:6px;font-size:12px;
  font-weight:700;color:rgba(255,247,234,.85)}
.ux-entry-plate-status i{width:9px;height:9px;border-radius:50%;background:#43aa8b;
  box-shadow:0 0 0 3px rgba(67,170,139,.3)}
.ux-entry-hint{margin:6px 2px 0;font-size:12.5px;line-height:1.5;color:var(--ink-soft,#5a6b63);
  min-height:19px;transition:color .15s}
.ux-entry-hint[data-state="ok"]{color:#1f7a5c;font-weight:600}
.ux-entry-hint[data-state="warn"]{color:#9a6a12;font-weight:600}
.ux-entry-hint[data-state="error"]{color:#c0392b;font-weight:600}
.ux-entry-quick{margin:20px 0 2px;text-align:start;animation:ux-entry-pop .25s ease}
.ux-entry-quick-head{display:flex;align-items:center;gap:8px;margin:0 2px 10px}
.ux-entry-quick-head b{flex:1 1 auto;font-size:14px;color:var(--teal,#173f35)}
.ux-entry-quick-got{padding:6px 14px;border-radius:999px;font-size:12.5px;font-weight:800;
  color:var(--teal,#173f35);background:var(--gold,#e9c46a);box-shadow:0 4px 12px rgba(20,40,32,.18)}
.ux-entry-quick-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.ux-entry-card{position:relative;padding:14px 12px 12px;border-radius:16px;background:#fff;
  border:1.5px solid rgba(23,63,53,.1);box-shadow:0 6px 18px rgba(20,40,32,.08)}
.ux-entry-card-icon{font-size:22px;line-height:1}
.ux-entry-card h3{margin:8px 0 4px;font-size:13.5px;color:var(--teal,#173f35)}
.ux-entry-card p{margin:0;font-size:12px;line-height:1.55;color:var(--ink-soft,#5a6b63)}
.ux-entry-card-x{position:absolute;top:6px;inset-inline-end:6px;width:22px;height:22px;
  border-radius:50%;font-size:12px;color:var(--ink-soft,#5a6b63);line-height:1}
.ux-entry-card-x:hover{background:rgba(23,63,53,.08)}
.ux-entry-fade{transition:opacity .3s,transform .3s;opacity:0;transform:translateY(4px)}
.ux-entry-progress{position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;
  background:rgba(15,38,31,.55);backdrop-filter:blur(3px);pointer-events:none;padding:18px}
.ux-entry-progress.ux-entry-on{display:flex}
.ux-entry-progress-card{width:min(380px,92vw);padding:24px 24px 20px;border-radius:22px;
  background:var(--paper,#fffaf0);box-shadow:var(--shadow,0 10px 34px rgba(20,40,32,.28));
  animation:ux-entry-pop .25s ease;text-align:start}
.ux-entry-progress-card h2{margin:0 0 16px;font-size:20px;color:var(--teal,#173f35)}
.ux-entry-steps{list-style:none;margin:0 0 18px;padding:0;display:grid;gap:12px}
.ux-entry-step{display:flex;align-items:center;gap:11px;font-size:15px;font-weight:600;
  color:var(--ink-soft,#5a6b63)}
.ux-entry-step i{flex:0 0 auto;width:26px;height:26px;border-radius:50%;display:grid;place-items:center;
  font-style:normal;font-size:14px;font-weight:800;background:rgba(23,63,53,.1);color:transparent}
.ux-entry-step[data-state="active"]{color:var(--teal,#173f35)}
.ux-entry-step[data-state="active"] i{background:transparent;border:3px solid rgba(42,157,143,.3);
  border-top-color:var(--mint,#2a9d8f);animation:ux-entry-spin .8s linear infinite}
.ux-entry-step[data-state="done"]{color:var(--teal,#173f35)}
.ux-entry-step[data-state="done"] i{background:var(--mint,#2a9d8f);color:#fff}
.ux-entry-skeleton{display:grid;grid-template-columns:1fr 74px;gap:10px}
.ux-entry-skel{border-radius:12px;background:linear-gradient(100deg,#eadfc8 40%,#f7ecd9 50%,#eadfc8 60%);
  background-size:200% 100%;animation:ux-entry-shimmer 1.3s linear infinite}
.ux-entry-skel-map{height:96px}
.ux-entry-skel-side{display:grid;gap:10px}
.ux-entry-skel-side .ux-entry-skel{height:26px}
@keyframes ux-entry-pop{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes ux-entry-spin{to{transform:rotate(360deg)}}
@keyframes ux-entry-shimmer{from{background-position:180% 0}to{background-position:-20% 0}}
@media (max-width:560px){.ux-entry-quick-grid{grid-template-columns:1fr}
  .ux-entry-chip{flex-wrap:wrap}.ux-entry-rejoin{flex:1 1 auto}}
@media (prefers-reduced-motion:reduce){.ux-entry-chip,.ux-entry-quick,.ux-entry-progress-card,
  .ux-entry-skel,.ux-entry-step[data-state="active"] i{animation:none}}
/* 6. Login scroll fix (see header). Overrides style.css #login centering:
   margin:auto centers the card only while it fits; once it is taller than
   the viewport the auto margins collapse and the whole card scrolls. */
#login{height:100vh;height:100dvh;align-items:flex-start;justify-content:flex-start;
  overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;
  overscroll-behavior:contain;touch-action:pan-y;
  padding:calc(16px + env(safe-area-inset-top,0px)) calc(16px + env(safe-area-inset-right,0px))
    calc(16px + env(safe-area-inset-bottom,0px)) calc(16px + env(safe-area-inset-left,0px))}
#login .login-card{margin:auto;max-width:100%}
#login input,#login #join-btn{scroll-margin-block:20px}
@media (max-width:560px){
  #login .login-card{padding:24px 18px 20px;border-radius:24px}
  #login .login-card h1{font-size:36px}
  #login .login-sub{margin-bottom:14px}
  .ux-entry-quick{margin-top:16px}
}
/* ---- wave100 E1-E4: tour stepper, shuffle, readiness, privacy pills ---- */
.ux-entry-privacy{display:flex;flex-wrap:wrap;justify-content:center;gap:6px;margin:10px 0 4px}
.ux-entry-privacy span{display:inline-flex;align-items:center;gap:5px;padding:6px 11px;border-radius:999px;
  background:#e2f2ec;border:1.5px solid rgba(42,157,143,.4);color:var(--teal,#173f35);
  font-size:12px;font-weight:800;line-height:1.2}
.ux-entry-privacy b{background:var(--teal,#173f35);color:#fff7ea;border-radius:5px;padding:0 6px;font-size:11px}
#login .login-hint{display:none}
.ux-entry-avatar-row{display:flex;align-items:center;gap:10px}
.ux-entry-avatar-row .field-label{flex:1}
.ux-entry-shuffle{display:inline-flex;align-items:center;gap:6px;min-height:40px;padding:7px 14px;
  border-radius:999px;background:var(--gold,#e9c46a);color:#4a3510;font-weight:900;font-size:13px;
  box-shadow:0 4px 12px rgba(20,40,32,.18);transition:transform .12s}
.ux-entry-shuffle:hover{transform:translateY(-1px) rotate(-1deg)}
.ux-entry-shuffle:active{transform:scale(.96)}
.ux-entry-ready{display:flex;gap:6px;margin:14px 0 8px}
.ux-entry-ready span{flex:1;display:flex;align-items:center;justify-content:center;gap:5px;
  padding:8px 4px;border-radius:12px;background:rgba(23,63,53,.07);color:var(--ink-soft,#5a6b63);
  font-size:12px;font-weight:800;text-align:center;transition:all .15s}
.ux-entry-ready span i{font-style:normal;width:18px;height:18px;flex:none;display:grid;place-items:center;
  border-radius:50%;background:rgba(23,63,53,.15);font-size:11px}
.ux-entry-ready span[data-ok="1"]{background:#dff2e9;color:#14634a}
.ux-entry-ready span[data-ok="1"] i{background:var(--mint,#2a9d8f);color:#fff}
#join-btn.ux-entry-join-ready{box-shadow:0 10px 28px rgba(42,157,143,.55),0 0 0 3px rgba(233,196,106,.8)}
.ux-entry-tour{margin:18px 0 2px;padding:16px;border-radius:20px;text-align:start;color:#fff7ea;
  background:linear-gradient(140deg,#123129,#1f5c4d 72%,#2a9d8f);box-shadow:0 14px 34px rgba(20,40,32,.3);
  animation:ux-entry-pop .25s ease}
.ux-entry-tour-head{display:flex;align-items:center;gap:8px}
.ux-entry-tour-head b{flex:1;font-size:15px}
.ux-entry-tour-count{font-size:11.5px;font-weight:900;letter-spacing:.06em;text-transform:uppercase;opacity:.85}
.ux-entry-tour-skip{min-height:36px;padding:5px 12px;border-radius:999px;background:rgba(255,247,234,.16);
  color:#fff7ea;font-weight:800;font-size:12.5px}
.ux-entry-tour-body{display:flex;gap:13px;align-items:flex-start;margin:12px 0 4px;min-height:64px}
.ux-entry-tour-icon{font-size:34px;line-height:1;flex:none;width:58px;height:58px;display:grid;place-items:center;
  border-radius:17px;background:rgba(255,247,234,.14)}
.ux-entry-tour-body h3{margin:1px 0 4px;font-size:16.5px}
.ux-entry-tour-body p{margin:0;font-size:13.5px;line-height:1.55;color:rgba(255,247,234,.88)}
.ux-entry-tour-body kbd{background:#fff7ea;color:#173f35;border-radius:6px;padding:0 7px;font-weight:900;font-family:inherit}
.ux-entry-tour-foot{display:flex;align-items:center;gap:10px;margin-top:10px}
.ux-entry-tour-dots{display:flex;gap:6px;flex:1}
.ux-entry-tour-dots i{width:9px;height:9px;border-radius:50%;background:rgba(255,247,234,.35);transition:all .15s}
.ux-entry-tour-dots i.on{width:26px;border-radius:99px;background:var(--gold,#e9c46a)}
.ux-entry-tour-nav{min-height:44px;padding:9px 18px;border-radius:999px;font-weight:900;font-size:14px;
  background:rgba(255,247,234,.16);color:#fff7ea}
.ux-entry-tour-next{background:var(--gold,#e9c46a);color:#4a3510;box-shadow:0 6px 16px rgba(0,0,0,.25)}
.ux-entry-tour-nav:disabled{opacity:.4}
.ux-entry-tour-replay{display:block;margin:14px auto 0;min-height:40px;padding:7px 16px;border-radius:999px;
  background:rgba(23,63,53,.08);color:var(--teal,#173f35);font-weight:800;font-size:13px}
@media (prefers-reduced-motion:reduce){.ux-entry-tour{animation:none}.ux-entry-shuffle:hover{transform:none}}
`;

let booted = false;
let api = null;
let refreshAll = null;
let completeProgress = null;

export function init(ctx = {}) {
  try {
    if (booted) {
      // Second call happens after joining (module loader): just refresh and,
      // if the server already welcomed us, settle the progress steps.
      try { refreshAll?.(); } catch (_) {}
      try { if (ctx?.S?.joined) completeProgress?.(); } catch (_) {}
      return api;
    }
    booted = true;
    api = build(ctx) || true;
    return api;
  } catch (_) {
    return api || true;
  }
}

function build(ctx) {
  if (typeof document === "undefined") return null;
  const byId = (id) => { try { return document.getElementById(id); } catch (_) { return null; } };
  const lsGet = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} };
  const clampAvatar = (v) => Math.min(7, Math.max(0, parseInt(v, 10) || 0));

  const form = byId("login-form");
  const nameInput = byId("name-input");
  const titleInput = byId("title-input");
  const roomInput = byId("room-input");
  const picker = byId("avatar-picker");
  const joinBtn = byId("join-btn");
  const loginError = byId("login-error");
  const loginSection = byId("login");
  const officeSection = byId("office");
  if (!form || !nameInput) return null; // not the entry screen; stay silent

  if (!byId("ux-entry-style")) {
    const style = document.createElement("style");
    style.id = "ux-entry-style";
    style.textContent = CSS;
    (document.head || document.documentElement)?.appendChild(style);
  }

  const savedName = (lsGet("hamneshin-name") || "").trim().slice(0, 24);
  const savedAvatar = clampAvatar(lsGet("hamneshin-avatar") ?? "0");
  let savedRooms = [];
  try {
    const parsed = JSON.parse(lsGet("nestwork-rooms") || "[]");
    if (Array.isArray(parsed)) savedRooms = parsed.filter((r) => typeof r === "string" && r && r !== "main");
  } catch (_) { savedRooms = []; }
  const savedRoom = savedRooms[0] || "";

  function drawMiniAvatar(canvas, idx) {
    try {
      const a = AVATAR_COLORS[clampAvatar(idx)];
      const c = canvas.getContext("2d");
      if (!c) return;
      const w = canvas.width, h = canvas.height, cx = w / 2;
      c.clearRect(0, 0, w, h);
      c.fillStyle = a.body;
      c.beginPath();
      c.ellipse(cx, h * 1.02, w * 0.34, h * 0.34, 0, Math.PI, Math.PI * 2);
      c.fill();
      c.fillStyle = a.skin;
      c.beginPath(); c.arc(cx, h * 0.42, w * 0.24, 0, Math.PI * 2); c.fill();
      c.fillStyle = a.hair;
      if (a.style === 1) {
        c.beginPath(); c.arc(cx, h * 0.4, w * 0.27, Math.PI * 0.95, Math.PI * 2.05); c.fill();
        c.fillRect(cx - w * 0.27, h * 0.38, w * 0.1, h * 0.34);
        c.fillRect(cx + w * 0.17, h * 0.38, w * 0.1, h * 0.34);
      } else if (a.style === 2) {
        for (let i = -2; i <= 2; i++) {
          c.beginPath(); c.arc(cx + i * w * 0.1, h * 0.24, w * 0.095, 0, Math.PI * 2); c.fill();
        }
      } else {
        c.beginPath(); c.arc(cx, h * 0.36, w * 0.245, Math.PI, Math.PI * 2); c.fill();
        if (a.style === 3) { c.beginPath(); c.arc(cx, h * 0.14, w * 0.1, 0, Math.PI * 2); c.fill(); }
      }
      c.fillStyle = "#22302b";
      c.beginPath(); c.arc(cx - w * 0.085, h * 0.44, w * 0.026, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.arc(cx + w * 0.085, h * 0.44, w * 0.026, 0, Math.PI * 2); c.fill();
      c.strokeStyle = "#22302b"; c.lineWidth = Math.max(1.5, w * 0.022); c.lineCap = "round";
      c.beginPath(); c.arc(cx, h * 0.48, w * 0.08, Math.PI * 0.15, Math.PI * 0.85); c.stroke();
    } catch (_) {}
  }
  function avatarCanvas(idx, size) {
    const canvas = document.createElement("canvas");
    canvas.width = size; canvas.height = size;
    canvas.setAttribute("aria-hidden", "true");
    drawMiniAvatar(canvas, idx);
    return canvas;
  }
  function selectedAvatarIndex() {
    try {
      const opts = picker ? [...picker.querySelectorAll(".avatar-opt")] : [];
      const i = opts.findIndex((el) => el.classList.contains("selected"));
      return i >= 0 ? i : savedAvatar;
    } catch (_) { return savedAvatar; }
  }

  // ---------- 2. live nameplate preview ----------
  const preview = document.createElement("div");
  preview.className = "ux-entry-preview";
  const previewHead = document.createElement("div");
  previewHead.className = "ux-entry-preview-head";
  const previewLabel = document.createElement("b");
  previewLabel.textContent = "Your nameplate";
  const previewTag = document.createElement("span");
  previewTag.textContent = "Live preview";
  previewHead.append(previewLabel, previewTag);
  const plate = document.createElement("div");
  plate.className = "ux-entry-plate";
  const plateAvatar = avatarCanvas(selectedAvatarIndex(), 96);
  const plateText = document.createElement("div");
  plateText.className = "ux-entry-plate-text";
  const plateName = document.createElement("span");
  plateName.className = "ux-entry-plate-name";
  const plateTitle = document.createElement("span");
  plateTitle.className = "ux-entry-plate-title";
  plateText.append(plateName, plateTitle);
  const plateStatus = document.createElement("span");
  plateStatus.className = "ux-entry-plate-status";
  const statusDot = document.createElement("i");
  plateStatus.append(statusDot, document.createTextNode("Available"));
  plate.append(plateAvatar, plateText, plateStatus);
  preview.append(previewHead, plate);
  let plateAvatarIdx = selectedAvatarIndex();

  function updatePreview() {
    try {
      const name = (nameInput.value || "").trim().slice(0, 24);
      const title = (titleInput?.value || "").trim().slice(0, 32);
      plateName.textContent = name || "Your name";
      plateName.classList.toggle("ux-entry-plate-empty", !name);
      plateTitle.textContent = title || "Add a job title (optional)";
      plateTitle.classList.toggle("ux-entry-plate-empty", !title);
      const idx = selectedAvatarIndex();
      if (idx !== plateAvatarIdx) { plateAvatarIdx = idx; drawMiniAvatar(plateAvatar, idx); }
    } catch (_) {}
  }
  try {
    if (titleInput?.parentNode) titleInput.parentNode.insertBefore(preview, titleInput.nextSibling);
    else form.appendChild(preview);
  } catch (_) {}

  // ---------- 3. inline validation hints ----------
  function makeHint(id, afterEl) {
    const hint = document.createElement("p");
    hint.className = "ux-entry-hint";
    hint.id = id;
    hint.setAttribute("aria-live", "polite");
    try {
      if (afterEl?.parentNode) afterEl.parentNode.insertBefore(hint, afterEl.nextSibling);
    } catch (_) {}
    return hint;
  }
  function linkDescribedBy(input, hintId) {
    try {
      if (!input) return;
      const current = (input.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
      if (!current.includes(hintId)) input.setAttribute("aria-describedby", [...current, hintId].join(" "));
    } catch (_) {}
  }
  const nameHint = makeHint("ux-entry-name-hint", nameInput);
  linkDescribedBy(nameInput, "ux-entry-name-hint");
  const roomRow = roomInput?.closest?.(".room-row") || roomInput;
  const roomHint = roomInput ? makeHint("ux-entry-room-hint", roomRow) : null;
  linkDescribedBy(roomInput, "ux-entry-room-hint");

  function setHint(hint, state, text) {
    if (!hint) return;
    hint.dataset.state = state;
    hint.textContent = text;
  }
  function updateNameHint() {
    try {
      const raw = nameInput.value || "";
      const n = raw.trim().length;
      if (!raw) setHint(nameHint, "info", "1-24 characters. This is the name teammates see above your avatar.");
      else if (n === 0) setHint(nameHint, "warn", "Spaces alone will not work. Add at least one visible character.");
      else if (n >= 21) setHint(nameHint, "warn", `Almost at the limit: ${n}/24 characters.`);
      else setHint(nameHint, "ok", `✓ Looks good (${n}/24).`);
    } catch (_) {}
  }
  function updateRoomHint() {
    try {
      if (!roomInput || !roomHint) return;
      const raw = (roomInput.value || "").trim();
      const code = raw.toLowerCase();
      if (!raw) {
        setHint(roomHint, "info",
          "Empty joins the public office. A code (3-24 lowercase letters, numbers, dashes) makes a private office.");
        return;
      }
      const bad = [...code].find((ch) => !/[a-z0-9-]/.test(ch));
      if (bad) {
        setHint(roomHint, "error", `Only lowercase letters, numbers and dashes. Remove "${bad}".`);
      } else if (code.length < 3) {
        const more = 3 - code.length;
        setHint(roomHint, "warn", `Too short: add ${more} more character${more === 1 ? "" : "s"} (minimum 3).`);
      } else if (raw !== code) {
        setHint(roomHint, "warn", `Codes are lowercase, so this will join "${code}".`);
      } else if (code.startsWith("-") || code.endsWith("-")) {
        setHint(roomHint, "warn", "That works, but a code starting or ending with a dash is hard to share.");
      } else {
        setHint(roomHint, "ok", `✓ Private office "${code}". Share this code to invite your team.`);
      }
    } catch (_) {}
  }
  function updateHints() { updateNameHint(); updateRoomHint(); }

  // ---------- 1. returning-user one-tap rejoin chip ----------
  if (savedName && form.parentNode) {
    const chip = document.createElement("div");
    chip.className = "ux-entry-chip";
    const chipText = document.createElement("div");
    chipText.className = "ux-entry-chip-text";
    const chipTitle = document.createElement("strong");
    chipTitle.textContent = `Welcome back, ${savedName}`;
    const chipSub = document.createElement("span");
    chipSub.textContent = savedRoom
      ? `Rejoin office "${savedRoom}" with one tap`
      : "Rejoin the public office with one tap";
    chipText.append(chipTitle, chipSub);
    const rejoinBtn = document.createElement("button");
    rejoinBtn.type = "button";
    rejoinBtn.className = "ux-entry-rejoin";
    rejoinBtn.textContent = savedRoom ? `Rejoin ${savedRoom}` : "Rejoin";
    const chipX = document.createElement("button");
    chipX.type = "button";
    chipX.className = "ux-entry-chip-x";
    chipX.textContent = "✕";
    chipX.title = "Hide for this visit";
    chipX.setAttribute("aria-label", "Hide welcome back chip for this visit");
    chipX.addEventListener("click", () => { try { chip.remove(); } catch (_) {} });
    rejoinBtn.addEventListener("click", () => {
      try {
        rejoinBtn.disabled = true;
        nameInput.value = savedName;
        if (roomInput) roomInput.value = savedRoom;
        const opt = picker?.querySelectorAll(".avatar-opt")?.[savedAvatar];
        if (opt && !opt.classList.contains("selected")) opt.click();
        updatePreview(); updateHints();
        if (typeof form.requestSubmit === "function") form.requestSubmit();
        else joinBtn?.click();
        setTimeout(() => { try { rejoinBtn.disabled = false; } catch (_) {} }, 4000);
      } catch (_) {
        try { rejoinBtn.disabled = false; } catch (_) {}
      }
    });
    chip.append(avatarCanvas(savedAvatar, 96), chipText, rejoinBtn, chipX);
    try { form.parentNode.insertBefore(chip, form); } catch (_) {}
  }

  // ---------- 5. first-visit quick-start cards ----------
  if (!savedName && lsGet("nestwork-ux-quickstart") !== "done" && form.parentNode) {
    const cards = [
      ["🚶", "Walk around", "Use WASD or the arrow keys, or click anywhere to walk there. Scroll to zoom."],
      ["🎙️", "Talk by proximity", "Step close to a teammate to hear them. Mic and camera stay off until you turn them on."],
      ["🔑", "Bring your team", "Share the invite link inside and your team lands in this same office."],
    ];
    const section = document.createElement("section");
    section.className = "ux-entry-quick";
    section.setAttribute("aria-label", "Quick start");
    const head = document.createElement("div");
    head.className = "ux-entry-quick-head";
    const headTitle = document.createElement("b");
    headTitle.textContent = "New here? Three quick things";
    const gotBtn = document.createElement("button");
    gotBtn.type = "button";
    gotBtn.className = "ux-entry-quick-got";
    gotBtn.textContent = "Got it";
    head.append(headTitle, gotBtn);
    const grid = document.createElement("div");
    grid.className = "ux-entry-quick-grid";
    const dismissSection = (remember) => {
      try {
        if (remember) lsSet("nestwork-ux-quickstart", "done");
        section.classList.add("ux-entry-fade");
        setTimeout(() => { try { section.remove(); } catch (_) {} }, 320);
      } catch (_) {}
    };
    gotBtn.addEventListener("click", () => dismissSection(true));
    for (const [icon, title, text] of cards) {
      const card = document.createElement("article");
      card.className = "ux-entry-card";
      const iconEl = document.createElement("div");
      iconEl.className = "ux-entry-card-icon";
      iconEl.textContent = icon;
      iconEl.setAttribute("aria-hidden", "true");
      const h = document.createElement("h3");
      h.textContent = title;
      const p = document.createElement("p");
      p.textContent = text;
      const x = document.createElement("button");
      x.type = "button";
      x.className = "ux-entry-card-x";
      x.textContent = "✕";
      x.setAttribute("aria-label", `Dismiss card: ${title}`);
      x.addEventListener("click", () => {
        try {
          card.remove();
          if (!grid.children.length) dismissSection(true);
        } catch (_) {}
      });
      card.append(iconEl, h, p, x);
      grid.appendChild(card);
    }
    section.append(head, grid);
    try {
      const hint = form.parentNode.querySelector(".login-hint");
      if (hint) form.parentNode.insertBefore(section, hint);
      else form.parentNode.appendChild(section);
    } catch (_) {}
  }

  // ---------- 4. join progress steps ----------
  const overlay = document.createElement("div");
  overlay.className = "ux-entry-progress";
  overlay.setAttribute("role", "status");
  overlay.setAttribute("aria-live", "polite");
  const progressCard = document.createElement("div");
  progressCard.className = "ux-entry-progress-card";
  const progressTitle = document.createElement("h2");
  progressTitle.textContent = "Entering Nestwork";
  const stepsList = document.createElement("ol");
  stepsList.className = "ux-entry-steps";
  const stepEls = ["Connecting", "Loading office", "Ready"].map((label) => {
    const li = document.createElement("li");
    li.className = "ux-entry-step";
    li.dataset.state = "todo";
    const mark = document.createElement("i");
    mark.textContent = "✓";
    li.append(mark, document.createTextNode(label));
    stepsList.appendChild(li);
    return li;
  });
  const skeleton = document.createElement("div");
  skeleton.className = "ux-entry-skeleton";
  skeleton.setAttribute("aria-hidden", "true");
  const skelMap = document.createElement("div");
  skelMap.className = "ux-entry-skel ux-entry-skel-map";
  const skelSide = document.createElement("div");
  skelSide.className = "ux-entry-skel-side";
  for (let i = 0; i < 3; i++) {
    const bar = document.createElement("div");
    bar.className = "ux-entry-skel";
    skelSide.appendChild(bar);
  }
  skeleton.append(skelMap, skelSide);
  progressCard.append(progressTitle, stepsList, skeleton);
  overlay.appendChild(progressCard);
  try { document.body?.appendChild(overlay); } catch (_) {}

  let progressState = "idle"; // idle | connecting | loading | ready | done
  let progressTimers = [];
  const later = (fn, ms) => { progressTimers.push(setTimeout(() => { try { fn(); } catch (_) {} }, ms)); };
  const clearTimers = () => { progressTimers.forEach(clearTimeout); progressTimers = []; };
  function setStep(index, state) {
    try { if (stepEls[index]) stepEls[index].dataset.state = state; } catch (_) {}
  }
  function hideProgress() {
    clearTimers();
    progressState = "idle";
    overlay.classList.remove("ux-entry-on");
    progressTitle.textContent = "Entering Nestwork";
    stepEls.forEach((_, i) => setStep(i, "todo"));
  }
  function startProgress() {
    if (progressState !== "idle") return;
    progressState = "connecting";
    progressTitle.textContent = "Entering Nestwork";
    setStep(0, "active"); setStep(1, "todo"); setStep(2, "todo");
    overlay.classList.add("ux-entry-on");
    later(hideProgress, 20000); // hard cap: never linger, never block
  }
  function officeShown() {
    if (progressState !== "connecting") return;
    progressState = "loading";
    setStep(0, "done"); setStep(1, "active");
    later(() => {
      if (progressState !== "loading") return;
      progressState = "ready";
      setStep(1, "done"); setStep(2, "active");
    }, 550);
    // Server welcome may lag; the app banner already explains retrying.
    later(() => { if (progressState === "loading" || progressState === "ready") finishProgress(); }, 9000);
  }
  function finishProgress() {
    if (progressState === "idle" || progressState === "done") return;
    progressState = "done";
    clearTimers();
    setStep(0, "done"); setStep(1, "done"); setStep(2, "done");
    progressTitle.textContent = "You're in!";
    later(hideProgress, 700);
  }
  function failProgress() {
    if (progressState === "idle") return;
    // Join failed and the login form is back: get out of the way at once so
    // the app's own error message is what the user reads.
    hideProgress();
  }
  completeProgress = finishProgress;

  try {
    form.addEventListener("submit", () => {
      // The app's submit handler runs first; only show progress when it
      // accepted the join (button disabled) and showed no error.
      setTimeout(() => {
        try {
          const errorShown = loginError && !loginError.hidden && loginError.textContent.trim();
          if (errorShown) { failProgress(); return; }
          if (joinBtn?.disabled || (officeSection && !officeSection.hidden)) startProgress();
          if (officeSection && !officeSection.hidden) officeShown();
        } catch (_) {}
      }, 0);
    });
  } catch (_) {}

  try {
    if (typeof MutationObserver === "function") {
      const observer = new MutationObserver(() => {
        try {
          if (officeSection && !officeSection.hidden) officeShown();
          const errorShown = loginError && !loginError.hidden && loginError.textContent.trim();
          const backOnLogin = loginSection && !loginSection.hidden;
          if (errorShown && backOnLogin) failProgress();
        } catch (_) {}
      });
      if (officeSection) observer.observe(officeSection, { attributes: true, attributeFilter: ["hidden"] });
      if (loginSection) observer.observe(loginSection, { attributes: true, attributeFilter: ["hidden"] });
      if (loginError) observer.observe(loginError, { attributes: true, childList: true, characterData: true, subtree: true });
    }
  } catch (_) {}

  try {
    if (typeof ctx?.on === "function") ctx.on("join", () => finishProgress());
  } catch (_) {}

  // ---------- wiring for preview + hints ----------
  const refreshSoon = () => setTimeout(() => { updatePreview(); updateHints(); }, 0);
  try {
    nameInput.addEventListener("input", () => { updatePreview(); updateNameHint(); });
    nameInput.addEventListener("blur", updateNameHint);
    titleInput?.addEventListener("input", updatePreview);
    roomInput?.addEventListener("input", updateRoomHint);
    roomInput?.addEventListener("blur", updateRoomHint);
    picker?.addEventListener("click", refreshSoon); // avatar choice bubbles up after the app handler
    byId("create-room-btn")?.addEventListener("click", refreshSoon);
    byId("recent-rooms")?.addEventListener("click", refreshSoon);
  } catch (_) {}

  // ---------- wave100 E1-E4 ----------
  const mk = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  try {
    // E4. Privacy pills under the subtitle (replace the plain hint line).
    const sub = form.parentNode?.querySelector(".login-sub");
    if (sub && !form.parentNode.querySelector(".ux-entry-privacy")) {
      const pills = mk("div", "ux-entry-privacy");
      pills.setAttribute("aria-label", "Microphone and camera privacy");
      const pill = (html) => { const s = mk("span"); s.innerHTML = html; return s; };
      pills.append(
        pill("🔒 Mic off until you enable it"),
        pill("📷 Camera off by default"),
        pill("Hold <b>V</b> = mic only, never camera"),
      );
      sub.after(pills);
    }
    // E2. Shuffle-my-look button beside the avatar label.
    const avatarLabel = byId("avatar-label");
    if (avatarLabel && picker && !form.querySelector(".ux-entry-shuffle")) {
      const row = mk("div", "ux-entry-avatar-row");
      avatarLabel.before(row);
      row.appendChild(avatarLabel);
      const shuffle = mk("button", "ux-entry-shuffle", "🎲 Shuffle look");
      shuffle.type = "button";
      shuffle.title = "Pick a random avatar";
      shuffle.addEventListener("click", () => {
        try {
          const opts = [...picker.querySelectorAll(".avatar-opt")];
          if (!opts.length) return;
          let next = Math.floor(Math.random() * opts.length);
          if (opts.length > 1 && opts[next].classList.contains("selected")) next = (next + 1) % opts.length;
          opts[next].click();
          setTimeout(() => { updatePreview(); updateReady(); }, 0);
        } catch (_) {}
      });
      row.appendChild(shuffle);
    }
    // E3. Readiness checklist above the join button.
    let readyEls = null;
    if (joinBtn && !form.querySelector(".ux-entry-ready")) {
      const ready = mk("div", "ux-entry-ready");
      ready.setAttribute("aria-label", "Ready to join checklist");
      readyEls = ["Name", "Avatar", "Title"].map((label) => {
        const s = mk("span");
        s.append(mk("i", null, "…"), document.createTextNode(label));
        ready.appendChild(s);
        return s;
      });
      joinBtn.before(ready);
    }
    var updateReady = () => {
      try {
        if (!readyEls) return;
        const states = [
          (nameInput.value || "").trim().length > 0,
          true, // an avatar is always selected
          (titleInput?.value || "").trim().length > 0,
        ];
        const labels = ["Name set", "Avatar picked", states[2] ? "Title set" : "Title optional"];
        readyEls.forEach((s, i) => {
          s.dataset.ok = states[i] ? "1" : "0";
          s.firstChild.textContent = states[i] ? "✓" : "…";
          s.lastChild.textContent = labels[i];
        });
        joinBtn?.classList.toggle("ux-entry-join-ready", states[0]);
      } catch (_) {}
    };
    nameInput.addEventListener("input", updateReady);
    titleInput?.addEventListener("input", updateReady);
    picker?.addEventListener("click", () => setTimeout(updateReady, 0));
    updateReady();

    // E1. "First 60 seconds" guided tour stepper (after the form).
    const TOUR_KEY = "nestwork-ux-tour60";
    const TOUR = [
      ["🚶", "Walk to people", "Use WASD, arrow keys, tap, or click anywhere. Voice gets louder as you step closer."],
      ["🎙️", "Hold V to talk", "Hold <kbd>V</kbd> for push-to-talk — microphone only, it never turns your camera on."],
      ["📷", "Camera is your choice", "Press <kbd>C</kbd> or the Camera button only when you want to be seen."],
      ["💬", "Chat, react, wave", "Open Chat for Everyone / Nearby / Private, react to messages, and wave from the People list."],
    ];
    const tourHost = form.parentNode;
    if (tourHost && !tourHost.querySelector(".ux-entry-tour,.ux-entry-tour-replay")) {
      const buildTour = () => {
        tourHost.querySelector(".ux-entry-tour-replay")?.remove();
        let step = 0;
        const card = mk("section", "ux-entry-tour");
        card.setAttribute("aria-label", "First 60 seconds tour");
        const head = mk("div", "ux-entry-tour-head");
        const count = mk("span", "ux-entry-tour-count");
        const skip = mk("button", "ux-entry-tour-skip", "Skip tour");
        skip.type = "button";
        head.append(mk("b", null, "⚡ Your first 60 seconds"), count, skip);
        const body = mk("div", "ux-entry-tour-body");
        const icon = mk("div", "ux-entry-tour-icon");
        icon.setAttribute("aria-hidden", "true");
        const texts = mk("div");
        const h = mk("h3"), p = mk("p");
        texts.append(h, p);
        body.append(icon, texts);
        const foot = mk("div", "ux-entry-tour-foot");
        const dots = mk("div", "ux-entry-tour-dots");
        const dotEls = TOUR.map(() => { const d = mk("i"); dots.appendChild(d); return d; });
        const back = mk("button", "ux-entry-tour-nav", "Back");
        back.type = "button";
        const next = mk("button", "ux-entry-tour-nav ux-entry-tour-next", "Next");
        next.type = "button";
        foot.append(dots, back, next);
        card.append(head, body, foot);
        const render = () => {
          const [ic, title, text] = TOUR[step];
          icon.textContent = ic;
          h.textContent = title;
          p.innerHTML = text;
          count.textContent = `Step ${step + 1} of ${TOUR.length}`;
          dotEls.forEach((d, i) => d.classList.toggle("on", i === step));
          back.disabled = step === 0;
          next.textContent = step === TOUR.length - 1 ? "Done ✓" : "Next →";
        };
        const finish = () => { lsSet(TOUR_KEY, "done"); card.remove(); addReplay(); };
        skip.addEventListener("click", finish);
        back.addEventListener("click", () => { if (step > 0) { step--; render(); } });
        next.addEventListener("click", () => { if (step < TOUR.length - 1) { step++; render(); } else finish(); });
        render();
        const hint = tourHost.querySelector(".login-hint");
        if (hint) tourHost.insertBefore(card, hint); else tourHost.appendChild(card);
      };
      const addReplay = () => {
        if (tourHost.querySelector(".ux-entry-tour-replay")) return;
        const replay = mk("button", "ux-entry-tour-replay", "⚡ Replay the 60-second tour");
        replay.type = "button";
        replay.addEventListener("click", buildTour);
        const hint = tourHost.querySelector(".login-hint");
        if (hint) tourHost.insertBefore(replay, hint); else tourHost.appendChild(replay);
      };
      if (lsGet(TOUR_KEY) === "done") addReplay(); else buildTour();
    }
  } catch (_) {}

  refreshAll = () => { updatePreview(); updateHints(); try { updateReady(); } catch (_) {} };
  updatePreview();
  updateHints();
  return { refresh: refreshAll };
}
