// Nestwork UX 31-35 (agent 7): skip links + number-key landmarks, focus trap
// with focus return, interface text-size slider, status shape+label (never
// color alone), and a keyboard list of nearby interactive objects.
// Complements modules/a11y.js (Ctrl+K search, tour, contrast/motion prefs):
// plain digits 1-4 already trigger reactions there, so landmarks use Alt+digit,
// and its overlays keep their own Tab handling (excluded from our trap).

const LS_TEXT = "nestwork-ux-text-size";
const LS_HINT = "nestwork-ux-a11y-hint";
const INTERACT_NAMES = {
  1: "Shared whiteboard", 2: "Notice board", 3: "Coffee",
  4: "Meeting table", 5: "Lobby TV", 6: "Games", 7: "Piano and music",
  8: "Task board", 9: "Live poll", 10: "Focus timer",
  11: "Meeting notes", 12: "Wishing fountain", 13: "Day calendar",
};
const STATUS = [
  { name: "Available", shape: "circle" },
  { name: "Focused", shape: "diamond" },
  { name: "Busy", shape: "triangle" },
];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const h = (tag, cls, text) => {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text != null) el.textContent = text;
  return el;
};
const isTypingEl = (el) => !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" ||
  el.tagName === "SELECT" || el.isContentEditable);
function isVisible(el) {
  if (!el || el.hidden || !document.contains(el)) return false;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return false;
  // Ancestor-aware: an opacity-0 backdrop (closed customizer) must not
  // count as a visible modal, or the focus trap steals WASD focus.
  for (let n = el; n && n !== document.body; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") return false;
  }
  return true;
}

let initialized = false;

export function init(ctx = {}) {
  if (initialized) return window.__nestworkUxA11y;
  initialized = true;
  const S = ctx.S || {};
  const $id = (id) => {
    try { const el = typeof ctx.$ === "function" ? ctx.$(id) : null; if (el) return el; } catch (_) {}
    return document.getElementById(id);
  };
  const toast = (m) => { try { ctx.toast?.(m); } catch (_) {} };
  const inOffice = () => !!(S.inOffice || S.joined || ($id("office") && !$id("office").hidden));

  injectStyle();

  // Screen-reader announcer (our own; a11y.js announces zones/joins)
  const announcer = h("div", "ux-a11y-sr-only");
  announcer.setAttribute("aria-live", "polite");
  announcer.setAttribute("aria-atomic", "true");
  document.body.appendChild(announcer);
  let announceTimer = null;
  const announce = (msg) => {
    if (!msg) return;
    clearTimeout(announceTimer);
    announcer.textContent = "";
    announceTimer = setTimeout(() => { announcer.textContent = msg; }, 40);
  };

  // ---------- 31. Skip links + landmarks + Alt+number shortcuts ----------
  const LANDMARKS = [
    { key: "1", label: "Controls", hint: "microphone, camera, status", go: () => focusEl($id("mic-btn")) },
    { key: "2", label: "Chat", hint: "message box", go: () => { $id("chat-panel")?.classList.add("open"); focusEl($id("chat-input")); } },
    { key: "3", label: "People", hint: "who is in the office", go: goPeople },
    { key: "4", label: "Office map", hint: "walk with WASD or arrows", go: () => focusEl($id("gl")) },
    { key: "5", label: "Tools", hint: "office tool dock", go: () => focusEl($id("dock")?.querySelector("button")) },
  ];
  function focusEl(el) {
    if (!el) return false;
    try { el.focus({ preventScroll: true }); } catch (_) { try { el.focus(); } catch (_) {} }
    return document.activeElement === el;
  }
  function goPeople() {
    const panel = $id("people-panel");
    if (panel && panel.hidden) $id("people-btn")?.click();
    requestAnimationFrame(() => {
      const target = panel?.querySelector("#people-list li") || panel?.querySelector(".panel-close") || panel;
      if (target && !target.hasAttribute("tabindex") && target.tagName !== "BUTTON") target.tabIndex = -1;
      focusEl(target);
    });
  }
  function goLandmark(i) {
    const lm = LANDMARKS[i];
    if (!lm) return;
    if (!inOffice()) { toast("Join the office first, then use the skip links."); return; }
    lm.go();
    announce(`${lm.label}: ${lm.hint}`);
  }

  const skipNav = h("nav", "ux-a11y-skipnav");
  skipNav.setAttribute("aria-label", "Skip links");
  skipNav.appendChild(h("span", "ux-a11y-skipnav-title", "Skip to:"));
  LANDMARKS.forEach((lm, i) => {
    const a = h("a", "ux-a11y-skiplink", `${lm.label} (Alt+${lm.key})`);
    a.href = "#";
    a.addEventListener("click", (e) => { e.preventDefault(); goLandmark(i); });
    skipNav.appendChild(a);
  });
  skipNav.appendChild(h("span", "ux-a11y-skipnav-hint", "Alt+O lists nearby objects"));
  document.body.prepend(skipNav);

  // Landmark roles/labels where the markup does not already provide them
  function labelLandmarks() {
    const dock = $id("dock");
    if (dock && !dock.getAttribute("role")) { dock.setAttribute("role", "toolbar"); dock.setAttribute("aria-label", "Office tools"); }
    const video = $id("video-bar");
    if (video && !video.getAttribute("role")) { video.setAttribute("role", "region"); video.setAttribute("aria-label", "Nearby teammates video"); }
    const controls = $id("controls");
    if (controls && !controls.getAttribute("aria-label")) controls.setAttribute("aria-label", "Controls");
    const chat = $id("chat-panel");
    if (chat && !chat.getAttribute("aria-label")) chat.setAttribute("aria-label", "Chat");
    const people = $id("people-panel");
    if (people && !people.getAttribute("aria-label")) people.setAttribute("aria-label", "People in the office");
  }
  labelLandmarks();

  // One-time short guide after joining (also in the skip nav and Access panel)
  let hintShown = false;
  function maybeShowHint() {
    if (hintShown) return;
    hintShown = true;
    try {
      if (localStorage.getItem(LS_HINT) === "1") return;
      localStorage.setItem(LS_HINT, "1");
    } catch (_) {}
    setTimeout(() => {
      if (inOffice()) toast("Keyboard: Alt+1 controls, Alt+2 chat, Alt+3 people, Alt+4 map, Alt+5 tools, Alt+O nearby objects.");
    }, 1600);
  }
  try { ctx.on?.("join", maybeShowHint); } catch (_) {}
  if (inOffice()) maybeShowHint();

  // ---------- 33. Interface text-size slider (90-130%, persisted) ----------
  let textPct = 100;
  try { textPct = clamp(parseInt(localStorage.getItem(LS_TEXT), 10) || 100, 90, 130); } catch (_) {}
  function applyTextSize(pct, save = true) {
    textPct = clamp(Math.round(pct / 5) * 5, 90, 130);
    const root = document.documentElement;
    root.style.setProperty("--ux-a11y-scale", String(textPct / 100));
    root.classList.toggle("ux-a11y-scaled", textPct !== 100);
    root.dataset.uxTextSize = String(textPct);
    if (save) { try { localStorage.setItem(LS_TEXT, String(textPct)); } catch (_) {} }
    return textPct;
  }
  applyTextSize(textPct, false);

  // ---------- Shared dialog builder (Access panel + nearby list) ----------
  let openDialogEl = null;
  function buildDialog(label) {
    const overlay = h("div", "ux-a11y-overlay");
    overlay.hidden = true;
    const card = h("div", "ux-a11y-card");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", label);
    const head = h("div", "ux-a11y-card-head");
    head.appendChild(h("h2", "ux-a11y-card-title", label));
    const closeBtn = h("button", "ux-a11y-close", "✕");
    closeBtn.type = "button";
    closeBtn.setAttribute("aria-label", "Close");
    closeBtn.addEventListener("click", () => closeDialog(overlay));
    head.appendChild(closeBtn);
    const body = h("div", "ux-a11y-card-body");
    card.append(head, body);
    overlay.appendChild(card);
    overlay.addEventListener("pointerdown", (e) => { if (e.target === overlay) closeDialog(overlay); });
    overlay.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); closeDialog(overlay); }
    });
    document.body.appendChild(overlay);
    return { overlay, card, body, closeBtn };
  }
  function showDialog(dlg, opener) {
    if (openDialogEl && openDialogEl !== dlg.overlay) openDialogEl.hidden = true;
    if (opener) trapOpeners.set(dlg.overlay, opener);
    openDialogEl = dlg.overlay;
    dlg.overlay.hidden = false;
    requestAnimationFrame(() => {
      const first = dlg.body.querySelector("input, button:not(.ux-a11y-close)") || dlg.closeBtn;
      focusEl(first);
    });
  }
  function closeDialog(overlay) {
    if (!overlay || overlay.hidden) return;
    overlay.hidden = true; // focus return happens in the trap observer below
    if (openDialogEl === overlay) openDialogEl = null;
  }

  // Access panel: text slider + landmark guide + status legend + nearby list
  let accessDlg = null;
  function openAccess(opener) {
    if (!accessDlg) {
      accessDlg = buildDialog("Accessibility");
      const b = accessDlg.body;

      const sliderRow = h("div", "ux-a11y-row");
      const sliderLabel = h("label", "ux-a11y-row-label", "Interface text size");
      sliderLabel.htmlFor = "ux-a11y-text-slider";
      const slider = h("input", "ux-a11y-slider");
      slider.type = "range";
      slider.id = "ux-a11y-text-slider";
      slider.min = "90"; slider.max = "130"; slider.step = "5";
      slider.setAttribute("aria-describedby", "ux-a11y-text-value");
      const value = h("output", "ux-a11y-slider-value");
      value.id = "ux-a11y-text-value";
      const paint = () => { slider.value = String(textPct); value.textContent = `${textPct}%`; };
      slider.addEventListener("input", () => { applyTextSize(Number(slider.value)); paint(); });
      slider.addEventListener("change", () => { announce(`Interface text size ${textPct} percent`); });
      const reset = h("button", "ux-a11y-btn ux-a11y-btn-ghost", "Reset 100%");
      reset.type = "button";
      reset.addEventListener("click", () => { applyTextSize(100); paint(); announce("Interface text size 100 percent"); });
      const sliderWrap = h("div", "ux-a11y-slider-wrap");
      sliderWrap.append(h("span", "ux-a11y-slider-end", "A"), slider, h("span", "ux-a11y-slider-end ux-a11y-slider-end-big", "A"), value);
      sliderRow.append(sliderLabel, sliderWrap, reset);
      b.appendChild(sliderRow);
      accessDlg.paintSlider = paint;

      b.appendChild(h("h3", "ux-a11y-group", "Jump to a part of the office"));
      const guide = h("div", "ux-a11y-guide");
      LANDMARKS.forEach((lm, i) => {
        const btn = h("button", "ux-a11y-guide-btn");
        btn.type = "button";
        btn.append(h("kbd", "ux-a11y-kbd", `Alt+${lm.key}`), h("span", null, `${lm.label} - ${lm.hint}`));
        btn.addEventListener("click", () => { closeDialog(accessDlg.overlay); goLandmark(i); });
        guide.appendChild(btn);
      });
      const nearBtn = h("button", "ux-a11y-guide-btn");
      nearBtn.type = "button";
      nearBtn.append(h("kbd", "ux-a11y-kbd", "Alt+O"), h("span", null, "Nearby objects - jump to and use things around you"));
      nearBtn.addEventListener("click", () => openNearby(accessDlg.overlay));
      guide.appendChild(nearBtn);
      b.appendChild(guide);

      b.appendChild(h("h3", "ux-a11y-group", "Status shapes (not color alone)"));
      const legend = h("div", "ux-a11y-legend");
      STATUS.forEach((st, i) => {
        const item = h("span", "ux-a11y-legend-item");
        const dot = h("i", `ux-a11y-shape st-${i}`);
        dot.setAttribute("aria-hidden", "true");
        item.append(dot, h("span", null, `${st.name} (${st.shape})`));
        legend.appendChild(item);
      });
      const conn = h("span", "ux-a11y-legend-item");
      conn.append(h("i", "ux-a11y-shape ux-a11y-shape-conn-on"), h("span", null, "Connected (circle)"));
      const connOff = h("span", "ux-a11y-legend-item");
      connOff.append(h("i", "ux-a11y-shape ux-a11y-shape-conn-off"), h("span", null, "Offline (triangle)"));
      legend.append(conn, connOff);
      b.appendChild(legend);
      b.appendChild(h("p", "ux-a11y-note",
        "Tab stays inside an open dialog, and closing it returns focus to the button that opened it."));
    }
    accessDlg.paintSlider?.();
    showDialog(accessDlg, opener || document.activeElement);
  }

  // ---------- 35. Keyboard list of nearby interactive objects ----------
  let nearbyDlg = null;
  const mePos = () => {
    try { const m = typeof ctx.me === "function" ? ctx.me() : null; if (m && isFinite(m.x) && isFinite(m.y)) return m; } catch (_) {}
    if (S.scene && isFinite(S.scene.x)) return S.scene;
    return null;
  };
  function nearbyObjects() {
    const me = mePos();
    const objects = Array.isArray(S.objects) ? S.objects : [];
    const seen = new Set();
    const list = [];
    for (const o of objects) {
      if (!o || !INTERACT_NAMES[o.interact] || !isFinite(o.x) || !isFinite(o.y)) continue;
      const cx = o.x + (o.w || 1) / 2, cy = o.y + (o.h || 1) / 2;
      const key = `${o.interact}:${Math.round(cx)}:${Math.round(cy)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const dist = me ? Math.hypot(cx - me.x, cy - me.y) : null;
      list.push({ interact: o.interact, name: INTERACT_NAMES[o.interact], cx, cy,
        standX: cx, standY: o.y + (o.h || 1) + 0.7, dist,
        dx: me ? cx - me.x : 0, dy: me ? cy - me.y : 0 });
    }
    list.sort((a, b) => (a.dist ?? 1e9) - (b.dist ?? 1e9));
    const near = list.filter((o) => o.dist != null && o.dist <= 10).slice(0, 12);
    return near.length ? { items: near, far: false } : { items: list.slice(0, 5), far: true };
  }
  const compass = (dx, dy) => {
    if (Math.hypot(dx, dy) < 0.8) return "right here";
    const ns = dy < -0.5 ? "north" : dy > 0.5 ? "south" : "";
    const ew = dx > 0.5 ? "east" : dx < -0.5 ? "west" : "";
    return [ns, ew].filter(Boolean).join("-") || "nearby";
  };
  function actOnObject(item, mode) {
    if (!item) return;
    const sceneInteract = S.scene?.interact | 0;
    closeDialog(nearbyDlg.overlay);
    if (mode === "interact" || (mode === "go" && sceneInteract === item.interact && item.dist != null && item.dist <= 3)) {
      const btn = $id("interact-prompt");
      if (btn && sceneInteract === item.interact) {
        btn.click();
        announce(`Using ${item.name}`);
        return;
      }
      mode = "go"; // not actually in range yet: walk there first
    }
    if (mode === "jump") {
      let ok = false;
      try { if (typeof ctx.teleport === "function") { ctx.teleport(item.standX, item.standY); ok = true; } } catch (_) {}
      if (!ok) try { ctx.goTo?.(item.standX, item.standY); } catch (_) {}
      toast(`${item.name}: press E to interact.`);
      announce(`Jumped to ${item.name}. Press E to interact.`);
      focusEl($id("gl"));
      return;
    }
    let ok = false;
    try { if (typeof ctx.goTo === "function") { ctx.goTo(item.standX, item.standY); ok = true; } } catch (_) {}
    if (!ok) try { ctx.teleport?.(item.standX, item.standY); } catch (_) {}
    toast(`Walking to ${item.name} - press E when you arrive.`);
    announce(`Walking to ${item.name}`);
    focusEl($id("gl"));
  }
  function openNearby(opener) {
    if (!inOffice()) { toast("Join the office first, then list nearby objects."); return; }
    if (!nearbyDlg) {
      nearbyDlg = buildDialog("Nearby objects");
      nearbyDlg.body.appendChild(h("p", "ux-a11y-note",
        "Arrow keys move through the list. Enter walks there (or uses it if you are already beside it), Shift+Enter jumps there."));
      nearbyDlg.listEl = h("div", "ux-a11y-nearby-list");
      nearbyDlg.listEl.setAttribute("role", "listbox");
      nearbyDlg.listEl.setAttribute("aria-label", "Interactive objects near you");
      nearbyDlg.body.appendChild(nearbyDlg.listEl);
    }
    const { items, far } = nearbyObjects();
    const sceneInteract = S.scene?.interact | 0;
    const listEl = nearbyDlg.listEl;
    listEl.innerHTML = "";
    if (far && items.length) {
      listEl.appendChild(h("p", "ux-a11y-note", "Nothing interactive within 10 steps. The nearest objects are:"));
    }
    if (!items.length) {
      listEl.appendChild(h("p", "ux-a11y-empty", "No interactive objects found yet. Walk around and try again."));
    }
    items.forEach((item, i) => {
      const inRange = sceneInteract === item.interact && item.dist != null && item.dist <= 3;
      const steps = item.dist == null ? "" : `${Math.max(1, Math.round(item.dist))} steps ${compass(item.dx, item.dy)}`;
      const row = h("button", "ux-a11y-nearby-row" + (inRange ? " ux-a11y-in-range" : ""));
      row.type = "button";
      row.setAttribute("role", "option");
      row.setAttribute("aria-selected", i === 0 ? "true" : "false");
      row.setAttribute("aria-label",
        `${item.name}${steps ? `, ${steps}` : ""}${inRange ? ", in range, Enter interacts" : ", Enter walks there, Shift Enter jumps"}`);
      row.append(h("span", "ux-a11y-nearby-name", item.name),
        h("span", "ux-a11y-nearby-meta", inRange ? "In range - Enter to use" : steps));
      row.addEventListener("click", (e) => actOnObject(item, e.shiftKey ? "jump" : "go"));
      row.addEventListener("focus", () => {
        listEl.querySelectorAll(".ux-a11y-nearby-row").forEach((r) =>
          r.setAttribute("aria-selected", r === row ? "true" : "false"));
        announce(item.name + (inRange ? ", in range" : steps ? `, ${steps}` : ""));
      });
      row.addEventListener("keydown", (e) => {
        const rows = [...listEl.querySelectorAll(".ux-a11y-nearby-row")];
        const idx = rows.indexOf(row);
        if (e.key === "ArrowDown") { e.preventDefault(); focusEl(rows[Math.min(rows.length - 1, idx + 1)]); }
        else if (e.key === "ArrowUp") { e.preventDefault(); focusEl(rows[Math.max(0, idx - 1)]); }
        else if (e.key === "Home") { e.preventDefault(); focusEl(rows[0]); }
        else if (e.key === "End") { e.preventDefault(); focusEl(rows[rows.length - 1]); }
        else if (e.key === "Enter" && e.shiftKey) { e.preventDefault(); actOnObject(item, "jump"); }
      });
      listEl.appendChild(row);
    });
    showDialog(nearbyDlg, opener || document.activeElement);
    if (items.length) announce(`${items.length} nearby object${items.length === 1 ? "" : "s"}. First: ${items[0].name}.`);
  }

  // Dock button (floating fallback if there is no dock)
  let dockOk = false;
  try {
    if (typeof ctx.addDockButton === "function") {
      dockOk = !!ctx.addDockButton({ id: "ux-a11y-access", icon: "♿", label: "Access",
        onClick: (e) => openAccess(e?.currentTarget || document.activeElement) });
    }
  } catch (_) { dockOk = false; }
  if (!dockOk) {
    const fab = h("button", "ux-a11y-fab", "♿");
    fab.type = "button";
    fab.title = "Accessibility (text size, landmarks, nearby objects)";
    fab.setAttribute("aria-label", "Accessibility");
    fab.addEventListener("click", () => openAccess(fab));
    document.body.appendChild(fab);
  }

  // ---------- 32. Focus trap + focus return ----------
  // Modal dialogs trap Tab and pull focus in. Non-modal open panels trap Tab
  // only while focus is already inside them, so chat/map stay reachable.
  // a11y.js overlays manage their own Tab, so they are excluded here.
  const trapOpeners = new Map(); // container -> opener element
  const trackedOpen = new Map(); // container -> "modal" | "panel"
  let lastOutsideFocus = null;

  const isOwnTrapExcluded = (el) =>
    el.classList?.contains("a11y-overlay") || el.classList?.contains("a11y-tour") ||
    el.classList?.contains("ux-a11y-skipnav");
  function trapContainers() {
    const found = [];
    document.querySelectorAll('.modal, [aria-modal="true"], .module-panel, #people-panel').forEach((el) => {
      if (isOwnTrapExcluded(el) || !isVisible(el)) return;
      const modal = el.classList.contains("modal") || el.getAttribute("aria-modal") === "true";
      found.push({ el, mode: modal ? "modal" : "panel" });
    });
    return found;
  }
  const insideTrap = (el) => !!el?.closest?.('.modal, [aria-modal="true"], .module-panel, #people-panel');
  document.addEventListener("focusin", (e) => {
    if (e.target && e.target !== document.body && !insideTrap(e.target)) lastOutsideFocus = e.target;
  }, true);
  document.addEventListener("pointerdown", (e) => {
    const btn = e.target?.closest?.("button, a[href], [tabindex]");
    if (btn && !insideTrap(btn)) lastOutsideFocus = btn;
  }, true);

  function focusablesIn(container) {
    return [...container.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), ' +
      'select:not([disabled]), [tabindex]:not([tabindex="-1"])')]
      .filter((el) => isVisible(el) && !el.closest("[hidden]"));
  }
  function restoreFocus(container) {
    const opener = trapOpeners.get(container);
    trapOpeners.delete(container);
    const active = document.activeElement;
    const focusLost = !active || active === document.body || container.contains(active) || !document.contains(active);
    if (!focusLost) return;
    if (opener && document.contains(opener) && isVisible(opener)) { focusEl(opener); return; }
    if (lastOutsideFocus && document.contains(lastOutsideFocus) && isVisible(lastOutsideFocus)) {
      focusEl(lastOutsideFocus); return;
    }
    if (inOffice()) focusEl($id("gl"));
  }
  let scanQueued = false;
  function scanTraps() {
    scanQueued = false;
    try {
      labelLandmarks();
      const now = trapContainers();
      const nowSet = new Set(now.map((c) => c.el));
      for (const [el] of [...trackedOpen]) {
        if (!nowSet.has(el)) { trackedOpen.delete(el); restoreFocus(el); }
      }
      for (const { el, mode } of now) {
        if (trackedOpen.has(el)) continue;
        trackedOpen.set(el, mode);
        if (!trapOpeners.has(el) && lastOutsideFocus && !el.contains(lastOutsideFocus)) {
          trapOpeners.set(el, lastOutsideFocus);
        }
        if (mode === "modal" && !el.contains(document.activeElement)) {
          // Move focus into the dialog (its label is announced); prefer a
          // real input, otherwise the dialog itself, so Tab starts at the top.
          const input = el.querySelector("textarea, input:not([type='hidden'])");
          if (input && isVisible(input)) focusEl(input);
          else {
            const card = el.querySelector(".modal-card, .ux-a11y-card") || el;
            if (!card.hasAttribute("tabindex")) card.tabIndex = -1;
            focusEl(card);
          }
        }
      }
    } catch (_) {}
  }
  const queueScan = () => {
    if (scanQueued) return;
    scanQueued = true;
    requestAnimationFrame(scanTraps);
  };
  const observer = new MutationObserver(queueScan);
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden", "class"] });
  queueScan();

  window.addEventListener("keydown", (e) => {
    // Landmark + nearby shortcuts; never while typing or with Ctrl/Cmd
    if (e.altKey && !e.ctrlKey && !e.metaKey && !isTypingEl(e.target)) {
      const digit = /^Digit([1-5])$/.exec(e.code || "");
      if (digit) {
        e.preventDefault();
        // Landmarks must not pull focus out of a modal dialog
        if (trapContainers().some((c) => c.mode === "modal")) { announce("Close the dialog first, then use the landmark shortcuts."); return; }
        goLandmark(Number(digit[1]) - 1);
        return;
      }
      if (e.code === "KeyO" && !e.repeat) {
        e.preventDefault();
        const modals = trapContainers().filter((c) => c.mode === "modal");
        if (modals.length && !modals.every((c) => accessDlg && c.el === accessDlg.overlay)) {
          announce("Close the dialog first, then list nearby objects.");
          return;
        }
        openNearby(document.activeElement);
        return;
      }
    }
    if (e.key !== "Tab") return;
    if (e.target?.closest?.(".a11y-overlay, .a11y-tour")) return; // a11y.js traps its own
    try {
      const containers = trapContainers();
      if (!containers.length) return;
      const modals = containers.filter((c) => c.mode === "modal");
      // Topmost modal wins; otherwise trap only within the panel holding focus
      const target = modals.length ? modals[modals.length - 1].el
        : containers.find((c) => c.el.contains(document.activeElement))?.el;
      if (!target) return;
      const items = focusablesIn(target);
      e.preventDefault();
      if (!items.length) {
        if (!target.hasAttribute("tabindex")) target.tabIndex = -1;
        focusEl(target);
        return;
      }
      const idx = items.indexOf(document.activeElement);
      const next = idx === -1
        ? (e.shiftKey ? items[items.length - 1] : items[0])
        : items[(idx + (e.shiftKey ? -1 : 1) + items.length) % items.length];
      focusEl(next);
    } catch (_) {}
  }, true);

  // ---------- 34. Status shape + label ----------
  // Shapes/labels are CSS (below) so they survive the app re-rendering dots.
  // Here we only make sure the connection text is never hidden on mobile and
  // the own-status button announces shape + name.
  function paintStatusLabels() {
    try {
      const btn = $id("status-btn");
      const st = STATUS[clamp(S.status | 0, 0, 2)];
      if (btn && st) btn.setAttribute("aria-label", `Status: ${st.name} (${st.shape}). Change status`);
      document.querySelectorAll("#status-menu button[data-status]").forEach((b) => {
        const s = STATUS[clamp(Number(b.dataset.status) | 0, 0, 2)];
        if (s) b.setAttribute("aria-label", `Set status ${s.name} (${s.shape})`);
      });
    } catch (_) {}
  }
  paintStatusLabels();
  try { ctx.on?.("tick", paintStatusLabels); } catch (_) {}

  const api = { openAccess, openNearby, goLandmark, applyTextSize, nearbyObjects,
    get textPct() { return textPct; },
    destroy() { observer.disconnect(); skipNav.remove(); announcer.remove(); initialized = false; } };
  window.__nestworkUxA11y = api;
  return api;
}

function injectStyle() {
  if (document.getElementById("ux-a11y-style")) return;
  const style = document.createElement("style");
  style.id = "ux-a11y-style";
  style.textContent = `
.ux-a11y-sr-only{position:absolute!important;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;border:0}

/* 31: skip links, revealed on keyboard focus */
.ux-a11y-skipnav{position:fixed;top:-160px;left:50%;transform:translateX(-50%);z-index:320;
  display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:center;max-width:96vw;
  padding:8px 10px;border-radius:999px;background:var(--teal,#173f35);color:#fff7ea;
  box-shadow:0 12px 32px rgba(0,0,0,.4);transition:top .15s;font-size:13px}
.ux-a11y-skipnav:focus-within{top:calc(8px + env(safe-area-inset-top))}
.ux-a11y-skipnav-title{font-weight:900;padding-inline-start:6px}
.ux-a11y-skiplink{color:#fff7ea;font-weight:800;text-decoration:none;padding:7px 11px;border-radius:999px;background:rgba(255,247,234,.14)}
.ux-a11y-skiplink:hover,.ux-a11y-skiplink:focus{background:var(--mint,#2a9d8f);color:#fff}
.ux-a11y-skipnav-hint{opacity:.85;padding-inline-end:6px}

/* 33: text scaling (zoom for panels, font-size for bars and nametags) */
html.ux-a11y-scaled #chat-panel,html.ux-a11y-scaled #people-panel,
html.ux-a11y-scaled .modal-card,html.ux-a11y-scaled .module-panel,
html.ux-a11y-scaled .pop-menu,
html.ux-a11y-scaled #interact-prompt,html.ux-a11y-scaled #banner,
html.ux-a11y-scaled .login-card{zoom:var(--ux-a11y-scale,1)}
html.ux-a11y-scaled .ctl-label{font-size:calc(11px * var(--ux-a11y-scale,1))}
html.ux-a11y-scaled .ctl-btn .ctl-icon{font-size:calc(20px * var(--ux-a11y-scale,1))}
html.ux-a11y-scaled .label .nametag{font-size:calc(12.5px * var(--ux-a11y-scale,1))}
html.ux-a11y-scaled #zone-badge,html.ux-a11y-scaled #conn-badge{font-size:calc(13px * var(--ux-a11y-scale,1))}
html.ux-a11y-scaled .dock-btn{width:calc(46px * var(--ux-a11y-scale,1));height:calc(46px * var(--ux-a11y-scale,1));font-size:calc(20px * var(--ux-a11y-scale,1))}

/* 34: status = shape + text label, never color alone.
   Available = circle, Focused = diamond, Busy = triangle. */
.st-dot.st-0,#status-dot.st-0,#status-menu .st-0,.ux-a11y-shape.st-0{border-radius:50%}
.st-dot.st-1,#status-dot.st-1,#status-menu .st-1,.ux-a11y-shape.st-1{border-radius:2px;transform:rotate(45deg) scale(.88)}
.st-dot.st-2,#status-dot.st-2,#status-menu .st-2,.ux-a11y-shape.st-2{border-radius:0;clip-path:polygon(50% 0,100% 100%,0 100%)}
.label .nametag .st-dot{width:auto;height:auto;background:transparent;clip-path:none;transform:none;
  border-radius:0;display:inline-flex;align-items:center;gap:4px}
.label .nametag .st-dot::before{content:"";width:9px;height:9px;flex:none}
.label .nametag .st-0::before{background:#3ecf6e;border-radius:50%}
.label .nametag .st-1::before{background:#b388ff;border-radius:2px;transform:rotate(45deg) scale(.88)}
.label .nametag .st-2::before{background:#ff5252;clip-path:polygon(50% 0,100% 100%,0 100%)}
.label .nametag .st-dot::after{font-size:8.5px;font-weight:900;
  letter-spacing:.06em;text-transform:uppercase;opacity:.92}
.label .nametag .st-0::after{content:"Available"}
.label .nametag .st-1::after{content:"Focused"}
.label .nametag .st-2::after{content:"Busy"}
#conn-badge.conn-on i{border-radius:50%}
#conn-badge.conn-off i{border-radius:0;clip-path:polygon(50% 0,100% 100%,0 100%)}
#conn-badge:not(.conn-on):not(.conn-off) i{border-radius:2px;transform:rotate(45deg) scale(.88)}
#conn-badge span{display:inline!important} /* connection label stays on mobile too */
.ux-a11y-shape{display:inline-block;width:12px;height:12px;flex:none}
.ux-a11y-shape-conn-on{background:#3ecf6e;border-radius:50%}
.ux-a11y-shape-conn-off{background:#ff5252;clip-path:polygon(50% 0,100% 100%,0 100%)}

/* Access / nearby dialogs */
.ux-a11y-overlay{position:fixed;inset:0;z-index:140;display:grid;justify-items:center;align-items:start;
  padding:calc(8dvh + env(safe-area-inset-top)) 14px 14px;background:rgba(14,34,28,.55)}
.ux-a11y-card{width:min(520px,100%);max-height:84dvh;display:flex;flex-direction:column;overflow:hidden;
  background:var(--paper,#fffaf0);color:var(--ink,#22302b);border-radius:22px;
  box-shadow:0 30px 80px rgba(0,0,0,.45);zoom:var(--ux-a11y-scale,1)}
.ux-a11y-card-head{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:16px 18px 6px}
.ux-a11y-card-title{margin:0;font-size:19px;font-weight:900;color:var(--teal,#173f35)}
.ux-a11y-close{width:40px;height:40px;flex:none;border-radius:50%;background:rgba(23,63,53,.1);
  font-weight:800;font-size:15px;font-family:inherit}
.ux-a11y-close:hover{background:rgba(23,63,53,.2)}
.ux-a11y-card-body{overflow-y:auto;padding:6px 18px calc(18px + env(safe-area-inset-bottom));overscroll-behavior:contain}
.ux-a11y-group{margin:16px 0 6px;font-size:12.5px;font-weight:900;letter-spacing:.03em;
  text-transform:uppercase;color:var(--ink-soft,#5a6b63)}
.ux-a11y-note{margin:8px 0;font-size:13.5px;line-height:1.6;color:var(--ink-soft,#5a6b63)}
.ux-a11y-empty{padding:22px 10px;text-align:center;color:var(--ink-soft,#5a6b63);font-size:14.5px}
.ux-a11y-row{display:flex;flex-direction:column;gap:8px;padding:8px 0 2px}
.ux-a11y-row-label{font-weight:900;font-size:15px}
.ux-a11y-slider-wrap{display:flex;align-items:center;gap:10px}
.ux-a11y-slider{flex:1;min-width:0;height:36px;accent-color:var(--mint,#2a9d8f);cursor:pointer}
.ux-a11y-slider-end{font-weight:900;font-size:13px;color:var(--ink-soft,#5a6b63)}
.ux-a11y-slider-end-big{font-size:20px}
.ux-a11y-slider-value{min-width:52px;text-align:center;font-weight:900;font-size:15px;
  background:rgba(23,63,53,.09);border-radius:999px;padding:5px 8px}
.ux-a11y-btn{min-height:42px;padding:9px 16px;border-radius:999px;font-weight:800;font-size:13.5px;font-family:inherit;align-self:flex-start}
.ux-a11y-btn-ghost{background:rgba(23,63,53,.09);color:var(--ink,#22302b)}
.ux-a11y-guide{display:flex;flex-direction:column}
.ux-a11y-guide-btn{display:flex;align-items:center;gap:12px;text-align:start;padding:9px 6px;
  border-bottom:1px solid rgba(23,63,53,.08);font-size:14.5px;font-weight:700;font-family:inherit;color:inherit;background:none}
.ux-a11y-guide-btn:hover{background:rgba(42,157,143,.12);border-radius:10px}
.ux-a11y-kbd{display:inline-block;min-width:58px;text-align:center;padding:2px 8px;border-radius:7px;background:#efe4cb;
  border:1px solid #d8c69c;border-bottom-width:3px;font-family:inherit;font-weight:800;font-size:12.5px;flex:none}
.ux-a11y-legend{display:flex;flex-wrap:wrap;gap:8px 16px;padding:4px 0}
.ux-a11y-legend-item{display:inline-flex;align-items:center;gap:7px;font-size:13.5px;font-weight:700}

/* 35: nearby objects list */
.ux-a11y-nearby-list{display:flex;flex-direction:column;gap:6px;margin-top:6px}
.ux-a11y-nearby-row{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;
  text-align:start;padding:12px 14px;min-height:52px;border-radius:14px;background:rgba(23,63,53,.06);
  font-family:inherit;color:inherit}
.ux-a11y-nearby-row:hover,.ux-a11y-nearby-row:focus{background:rgba(42,157,143,.18)}
.ux-a11y-nearby-row.ux-a11y-in-range{background:rgba(62,207,110,.2);outline:2px solid rgba(42,157,143,.55)}
.ux-a11y-nearby-name{font-weight:900;font-size:15px}
.ux-a11y-nearby-meta{font-size:12.5px;font-weight:700;color:var(--ink-soft,#5a6b63);white-space:nowrap}

.ux-a11y-fab{position:fixed;left:12px;bottom:calc(118px + env(safe-area-inset-bottom));z-index:36;
  width:52px;height:52px;border-radius:50%;background:var(--glass,rgba(255,250,240,.94));
  box-shadow:0 10px 28px rgba(20,40,32,.3);font-size:22px;display:grid;place-items:center}
html.ux-a11y-scaled .board-card{zoom:1} /* the whiteboard canvas is content, not interface text */
@media (max-width:560px){
  html.ux-a11y-scaled #chat-panel,html.ux-a11y-scaled #people-panel,
  html.ux-a11y-scaled .modal-card,html.ux-a11y-scaled .module-panel,
  .ux-a11y-card{zoom:min(var(--ux-a11y-scale,1),1.12)}
  .ux-a11y-overlay{padding-top:calc(3dvh + env(safe-area-inset-top))}
  .ux-a11y-skipnav{border-radius:20px;max-width:94vw;overflow-x:auto;flex-wrap:nowrap;white-space:nowrap}.ux-a11y-skipnav-hint{display:none}
  .ux-a11y-nearby-meta{white-space:normal;text-align:end}
}
`;
  document.head.appendChild(style);
}
