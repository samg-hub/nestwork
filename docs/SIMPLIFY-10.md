# Nestwork simplification — exactly 10 steps

Owner request (2027-01-01): simplify the office UX in 10 steps, with a
before/after picture for each. Evidence: `work/simplify10/pairs/`
(individual pairs) and `work/simplify10/contact-sheet-1.png` /
`contact-sheet-2.png`. Features stay reachable; only clutter goes.

1. **Zoom pill to the top** — Recenter / − / % / + moved from
   centre-screen to a compact pill at the top, between Hide and TOOLS
   on mobile and centred under the top bar on desktop. Always visible
   in the office; 44px targets; % resets to 100%.
2. **Voice tools + USE removed** — the Voice tools pill/section and the
   big USE button are gone on mobile and desktop. Hold-V push-to-talk,
   bottom Mic/Camera, tapping the context prompt, E/X keys and the
   bottom Sit button still cover every interaction.
3. **Simpler top bar** — duplicate Settings gear removed (dock keeps
   Settings), mobile zone badge fully readable ("Lobby", not "L"),
   connection is a clean dot, no clipped "Connecti..." skeleton text.
4. **Tools rail on demand** — the 17-icon rail starts collapsed behind
   one labelled TOOLS toggle on desktop too (mobile already did);
   expanding is one tap and the choice is remembered.
5. **Calmer bottom bar** — red off-dots and V/C keyboard chips removed
   on touch screens; off state reads from the dimmed icon + label.
6. **Simpler entry** — floating decor chips, readiness checklist pills
   and info/ok helper text removed from login; warnings/errors still
   show, and the Enter button is visible without scrolling.
7. **Chat quick replies on focus** — Thanks/On my way/Got it chips
   appear only while composing, so the open chat reads clean.
8. **Short Map toggle, no edge pill** — "Map / Hide" without the map
   emoji, and the left-edge chat hint pill is gone (Chat button stays).
9. **Quieter joystick** — smaller, semi-transparent until touched, no
   dashed dead-zone ring.
10. **Name + dot only** — nameplates drop the AVAILABLE text and the
    own muted-mic icon; name and status dot remain.

Overlay audit in the same pass: interact prompt and Feed button moved
to the right side above the bottom bar, video tiles anchored left
below the top chrome (never over the zoom pill), banners/focus
banner/wave prompt/error cards sit below the top bar + zoom pill, and
the hearing roster drops below the zoom pill on mobile. Toasts stay
removed; English-only, one shared room, published map and art wave
untouched.

Bonus (separate from the 10 steps): fullscreen loading screen with an
animated garden-atrium scene (arches, sun, pond koi, plants), real
stage progress (renderer, core, map, connect, welcome), error/retry
state, reduced-motion support, and a fade/scale exit into the game.
Evidence: `work/loader/loader-mobile.png`, `loader-desktop.png`,
`loader-error-mobile.png`, `loader-transition-mobile.png`.
