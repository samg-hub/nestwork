# Nestwork — 100 noticeable improvements (301-400)

Wave after the overnight 300. Amir asked for 100 noticeable/visible improvements with Mirza and Shengol; both acknowledged their 50-item halves but sent no list before integration, so all 100 were implemented by five local teams. Each item has screenshot/test evidence in `work/wave100/`.

## Rooms, furniture, lighting, windows (301-320)

301. **Lobby marble floor** — warmer cream, visible grey/gold veining, brass+emerald diamond inlay at every tile corner (was washed-out near-blank). — DONE
302. **Cafe checker tile** — deeper terracotta, beveled tile edges, cream diamond motif on terracotta tiles. Evidence: after/desktop-cafe.png, after/mobile-cafe.png. — DONE
303. **Open-workspace floor** — new `workFloor`: slate carpet with chevron pinstripes (was flat solid). Evidence: after/desktop-workspace.png. — DONE
304. **Meeting-room floor** — new `meetingFloor`: deep teal with diamond lattice (was flat solid). Evidence: after/desktop-meeting.png. — DONE
305. **Library herringbone** — calmer, richer walnut tones with more plank variance. — DONE
306. **Terrace deck** — richer wood, stronger grain, darker plank gaps. — DONE
307. **Flowerbeds** — vivid greens, larger foliage mounds, 20 saturated pink/gold/orange (or violet) blooms, double size (was muted grey-green). — DONE
308. **Windows** — blue sky gradient, sun with halo, darker green hills. — DONE
309. **Walls** — stronger wainscot panels, brass chair rail, darker skirting, brass cornice edge on wall caps. Evidence: after/desktop-lobby.png (south wall). — DONE
310. **Desk monitors** — brighter blue screens, near-white code bars. — DONE
311. **Sofas** — larger throw pillows with button detail. — DONE
312. **Bookshelves** — vivid book spines with bigger labels and dark base bands. — DONE
313. **Cafe counter** — bigger pastries in the case, larger glowing bulb string. — DONE
314. **Rugs** — bolder accent borders, larger medallions. — DONE
315. **Plants** — fuller/brighter leaves with pink blossom dots. — DONE
316. **Pendant lights redesigned** — readable bronze dome + warm inner disc + bulb + halo and stronger floor pools (was a thin pole with a dot, reading as a floor stand). — DONE
317. **Lobby medallion + runner + sheen** — brass/emerald concentric floor medallion with dot ring, brass runner rails toward the welcome desk, animated glossy sheen bands over the marble; flat decals, path stays wide and clear. — DONE
318. **Room thresholds** — stronger zone inlay with inner hairline and corner diamonds, so every room boundary reads at a glance. Evidence: after/desktop-meeting.png, after/desktop-cafe.png. — DONE
319. **Cafe festoon bunting** — two sagging strings with colored pennants and warm bulbs across the cafe, visible by day and glowing at night (overhead, no crowding). — DONE
320. **Warmer nights + wall grounding** — lamp/fireplace floor pools and lamp halos roughly doubled, ambient-occlusion shadow pooling at wall feet. — DONE

## Avatar, customizer, animation (321-340)

321. **Twin buns hair** (`hairStyle 10`) — two tied buns with accent ties, front/side/back. Evidence: grid "10 · Twin buns", world (Amir), cust. — DONE
322. **Side braid hair** (`hairStyle 11`) — segmented braid over one shoulder (front), behind shoulder (side), down the center back. Evidence: grid "11 · Side braid", world (Mina, crown + braid). — DONE
323. **Buzz cut hair** (`hairStyle 12`) — close crop with a crisp hairline and shine, all directions. Evidence: grid "12 · Buzz cut", world (Sam). — DONE
324. **Three new outfits** (`body 14–16`) — Sunshine raincoat (hood, snaps, belt + buckle, reflective stripe, pockets), Varsity jacket (cream sleeves, chest/back "N", snaps, striped hem), Cozy knit (turtleneck, cable-knit columns front and back, ribbed hem). Evidence: grid outfit row 14–16, world (Amir/Mina/Sam), cust outfit tab. — DONE
325. **Cat-ear headband** (`accessory 9`) — dark ears, pink inners, headband arc. Evidence: grid "9 · Cat ears", world/cust (Amir). — DONE
326. **Crown** (`accessory 10`) — tilted gold crown, three gems, orb points. — DONE
327. **Necklace extra layer** (`extra 6`) — gold chain + teardrop pendant (front/side), chain arc at the back. Evidence: grid "6 · Necklace", cust preview. — DONE
328. **Three new expressions** (`expression 5–7`) — Laugh (joyful arc eyes, wide open smile, tongue, cheek creases), Sleepy (heavy lids, yawn, drifting "z z"), Hearts (heart eyes, raised brows). Evidence: grid expression row 5–7, world (Amir laugh, Sam sleepy, Mina hearts). — DONE
329. **Eye color customization** (new field `eyeColor 0–5`: Dark brown, Amber, Green, Blue, Violet, Gray) — white + colored iris + pupil + highlights, swatch section in the Face tab, included in `lookKey`/readout/presets. — DONE
330. **Six new colors** — hair Lavender/Peach/Emerald (`hairColor 12–14`) and outfit Sunshine/Sky/Charcoal (`outfitColor 7–9`). Evidence: world (lavender/peach/emerald hair), cust swatches. — DONE
331. **Sparkle cheeks + Beauty mark** (`blush 4–5`) — star sparkles over the blush; beauty mark beside the mouth. Evidence: grid cheeks row 4–5, world (Amir sparkles, Mina beauty mark). — DONE
332. **Walk life** — squash-and-stretch + body lean while walking, bigger bounce, soft dust puffs kicked up at each step peak. Evidence: grid "Walk front/side/back", world (Kian/Sam mid-stride). — DONE
333. **Idle life** — pupils wander side to side (gaze), head sway, breathing chest width + bob, existing blink kept. Period fits the renderer's 3.5s idle sprite-bucket cycle. Evidence: grid "Idle", cust Idle mode. — DONE
334. **Sit life** — relaxed seated sway plus a tapping toe (front and profile), hands-on-lap geometry unchanged (seat fix preserved). — DONE
335. **Wave upgrade** — bent-elbow arm, wider hand arc, fingers, motion arcs and twinkling star sparkles around the hand. Evidence: grid "Wave", cust Wave mode, app cafe wave. — DONE
336. **Dance upgrade** — higher bounce, body sway + squash, bigger arm pumps, floating music notes and falling confetti. Evidence: grid "Dance", world (Lena), cust outfit-tab Dance preview. — DONE
337. **Work upgrade** — coffee cup with curling steam beside the keyboard, key-tap sparkles, code lines on the profile laptop screen (back-view lid logo kept). Evidence: grid "Work", world (Roya). — DONE
338. **Detail pass on every avatar** — two-tone sneakers (toe cap, accent stripe, sole, lace bars), sleeve cuff bands, hem stitching, hair strand lines, chin shadow on the neck, inner ears, cheek light. Evidence: grid (all cells), world close look. — DONE
339. **Nameplates + speaking feedback** — gradient plates with gold rim (own plate teal/gold), title as a pill, animated equalizer bars + pulsing ring while speaking, typing dots as a mint pill, status-dot pulse kept; avatar-side green sound arcs radiate while speaking. "Speaking", app cafe plate. — DONE
340. **Customizer stage + shortcuts** — scenic animated stage (sun, drifting clouds, ground rings, drop shadow), bigger preview (168px desktop / 112px mobile), gradient plate/tabs/mode pills, preset hover lift, three new presets (Rainy day, Royal, Cozy) showcasing the new options, per-section "⟳ Shuffle" buttons, richer look readout, skin-swatch row no longer overflows the desktop panel. Evidence: cust shots before vs after. — DONE

## UI/UX mobile + desktop (341-360)

341. **Top bar (desktop+mobile)** — taller glass capsules (topbar 70→76px desktop, 60→64px mobile), 46px icon targets, labelled "Invite" pill on desktop, exit separated with a divider + red hover, gold logo dot, pin on the zone badge. Mobile: zone badge ("Lobby") stays visible in one row instead of vanishing/truncating. Evidence: after-desktop-office-settled, after-mobile-office (before-mobile-office had no zone badge). — DONE
342. **Connection badge** — state-tinted pill (amber connecting / green connected / red offline) with a 10px dot, readable at a glance instead of plain text on glass. Evidence: after-desktop-office-settled. — DONE
343. **Desktop dock rail** — 58px rail, 46px buttons, bigger hover labels, scroll-fade edges, and it now stops clear of the camera pill / Use button (max-height calc(100dvh−238px), was full-height overlapping them). — DONE
344. **Mobile Tools toggle** — gold 46×52px toggle with a visible "TOOLS" caption and an unclipped count badge (17); before first paint it was a clipped dark dot. Evidence: after-mobile-office-settled vs before-mobile-office. — DONE
345. **Bottom controls (desktop)** — 66×60px buttons (was 62×54), 22px icons, 12px labels, red "off" dot on Mic/Camera/Screen, green glow when on, 46px pop-menu rows. Evidence: after-desktop-office-settled. — DONE
346. **Bottom controls (mobile)** — all 7 controls fit from first paint with equal thumb targets (49×58px), "Available" no longer truncates, bar is transform-free and safe-area aware. Before: Mic/Camera/Screen were clipped off the left edge on first paint. Evidence: after-mobile-office vs before-mobile-office. — DONE
347. **Interact prompt** — dark teal pill with gold border above the bottom bar; on touch screens the text is rewritten "Notice board - E" → "✋ Notice board" (no E key on phones; ux-mobile observer). Evidence: after-mobile-office-settled. — DONE
348. **Hand / Use button** — labelled "USE" under the hand, gold ring, repositioned clear of the dock and camera pill on both sizes. — DONE
349. **Joystick** — smaller (98px mobile), dark translucent ring with four direction ticks and a grippy knob, instead of a huge pale disc covering the floor. Evidence: after-mobile-office vs before-mobile-office. — DONE
350. **Chat bottom sheet** — equal-width Everyone/Nearby tabs (was lopsided), 44px close, 54px grab handle, 52px composer input + send, 15px message text, mobile height 58dvh so the room stays visible above it. — DONE
351. **People panel** — 326px wide (was 288), sticky header, 62px rows, 42px avatars, 44px action buttons. Evidence: after-desktop-people-chat. — DONE
352. **Module panels** — 424px wide, 20px padding, 22px radius, 48px inputs, max-height leaves the bottom bar visible; on mobile they become inset sheets under the top bar. Evidence: after-desktop-quick-travel (same geometry family), CSS in style.css wave100 block. — DONE
353. **Quick travel menu (ux-nav)** — 344px glass panel, 50px area rows, 50px search field, 44px close, 20px footer checkboxes; mobile inset sheet. Evidence: after-desktop-quick-travel vs before. — DONE
354. **Camera / zoom pill + Map & more (ux-nav)** — dark glass matching the bottom bar (was a floating white pill), 44px targets, tabular zoom %, positioned clear of the dock; mobile "Map & more" is a 44px pill anchored under the top bar, not floating centre. Evidence: after-desktop-office-settled, after-mobile-office-settled. — DONE
355. **Off-screen teammate chips (ux-nav)** — 38px chips with a gold arrow disc, 12px status dot and 13px name. CSS-only (needs a second user to photograph; verified by rule inspection, not screenshot). — DONE
356. **Video tiles + hearing roster** — 170×112px tiles with readable name chips; the empty "You can hear 0" roster pill is hidden until someone is actually near, decluttering the top-left. Evidence: after-desktop-office-settled vs before (pill gone). — DONE
357. **Login** — roomier 462px card, 74px avatar targets, 56px inputs, 60px Enter button, "Hold V to talk (mic only)" with a key cap. — DONE
358. **Modals + help** — 26px radius cards, 44px close, 40px help rows with bigger key caps; on phones modals become bottom sheets (88dvh, safe-area padding) instead of centred cards. Evidence: after-desktop-help. — DONE
359. **Feedback surfaces (ux-feedback, no new toasts)** — error cards with 44px icon/actions/close, roomier empty states (32px icon), confirm dialog becomes a full-width bottom sheet with 52px stacked buttons on mobile. Evidence: empty state in after-desktop-people-chat; rest CSS. — DONE
360. **Type / focus / safe-area system** — 15px base, 17.5px panel headings, tabular numerals in badges, gold+teal focus ring, and safe-area insets on top bar, dock, controls, panels, modals and banner (banner also gets a 44px dismiss); landscape phones get compact chrome. Evidence: all after-shots; rules in the wave100 block at the end of style.css. — DONE

## Games: Ludo + Backgammon polish (361-380)

361. **Game-picker art headers** — each kind card gets a procedural scene (Ludo corner tokens, Backgammon wood stripes, TTT grid, C4 discs), icon medallion, and a ✓ badge on the selected card. — DONE
362. **Turn banner + event pills** — banner is now a seat-colored pill with a colored dot, pulsing glow on your turn, animated waiting dots for bots; capture/hit/win events pop in as red/gold pills. — DONE
363. **Player cards** — seat-color top bar, turn card lifts/scales with a bobbing TURN tag, glossier progress bars; Backgammon cards gain a pip-progress bar they didn't have. Evidence: `desktop-ludo.png`. — DONE
364. **Dice tray + hero roll** — dice sit in a green felt tray with a text note ("Six! Extra roll 🎉", "2 moves left…", "Doubles — four moves!"), a rolled 6 is a glowing gold die, spent dice tilt/shrink, and the Roll button is a chunky orange 3D button with a shaking dice glyph. — DONE
365. **Ludo board art** — walnut table frame with gold inlay, RED/GREEN/ YELLOW/BLUE yard name labels, dashed yard rings, safe stars on gold discs, trophy medallion in the center. Evidence: `desktop-ludo.png`. — DONE
366. **Ludo destination ghost rings** — every legal token shows a pulsing dashed ring on its landing square, numbered by token; red ⚔ for a capture, gold for home, orange for entering. Evidence: `mobile-ludo.png` (ghosts 1, 2, 4 and the ⚔ capture ring). — DONE
367. **Ludo pawns + crowns** — glossy domed pawns with a white star core and ground shadow; legal pawns bounce instead of just glowing; finished tokens wear a 👑. Evidence: `desktop-win.png` (crowns at center). — DONE
368. **Capture/hit burst + bar alert** — expanding red rings and a ⚔️ disc mark the square where the last Ludo capture / Backgammon hit landed; the Backgammon bar pulses red while anyone is on it. — DONE
369. **Ludo race strip** — checkered progress track above the board with a colored dot per player racing to the 🏁. Evidence: `desktop-ludo.png`. — DONE
370. **Backgammon board art** — wood-grain rim with gold inlay, OUTER/HOME quadrant labels, point numbers in cream discs. — DONE
371. **Backgammon checkers** — ridged rims (conic mask), movable checkers lift and bounce with an amber halo, selected stack gets a solid ring. — DONE
372. **Backgammon destination die badges** — each highlighted point shows a bobbing badge with the die value(s) that land there (e.g. `3/1`). — DONE
373. **Pip tug-of-war meter** — cream-vs-walnut bar above the board with "Amir leads by 42 pips · 151 vs 193 pips". Evidence: `desktop-backgammon.png`, `mobile-backgammon.png`. — DONE
374. **Win hero + podium** — gold trophy card (bouncing 🏆, final score / off-count) replaces the plain banner for table, online and bot games; Ludo shows a 🥇🥈🥉 podium with scores. Evidence: `desktop-win.png`, `desktop-ttt-win.png`. — DONE
375. **Confetti + rematch** — 46 confetti pieces in three shapes (rect, ribbon, star) and a big breathing orange "Play again" hero button. — DONE
376. **Tic-tac-toe** — wooden frame board, marks pop in with rotation, and an animated gradient strike line draws across the winning three (all 8 lines). Evidence: `desktop-ttt-win.png`. — DONE
377. **Connect Four** — framed board with gold inlay, ridged glossy discs, bounce-settle drop animation, pulsing win discs, bobbing column arrows and column numbers 1–7. Evidence: `mobile-connect4.png`. — DONE
378. **Move-button badges** — numbered/die disc on every move button and color coding: red = capture/hit, gold = home/bear-off, orange = safe/enter, teal = plain move. Evidence: `mobile-backgammon.png`, `mobile-ludo.png`. — DONE
379. **Lobby/rematch UX** — seat rows get seat-color stripes, 👑 host / 🤖 bot / 🪑 player tags, pulsing empty seats with animated waiting dots, a "1/4 seated" ready meter, and correct 4-seat colors in the preview. Evidence: `desktop-lobby.png`, `mobile-lobby.png`. — DONE
380. **Mobile layout** — player cards become a 2-column grid, the dice tray sticks to the bottom of the sheet while scrolling (roll/dice always reachable, board never covered), boards go near full-bleed, move list full width. Evidence: `mobile-ludo.png`, `mobile-backgammon.png`; measured horizontal overflow = 0. — DONE

## Chat, AV, onboarding, presence (381-400)

381. **"Your first 60 seconds" guided tour stepper** — gradient card under the join form: 4 steps (Walk to people → Hold V to talk → Camera is your choice → Chat, react, wave) with icon, progress dots, Step n of 4, Back/Next/Skip, remembered in localStorage, "Replay the 60-second tour" button afterwards. Evidence: `after/desktop-login-tour.png`, `after/mobile-login-tour.png` (before: quick-start cards only). — DONE
382. **🎲 Shuffle look button** beside "Pick your avatar" — one tap picks a random different avatar and refreshes the nameplate preview. — DONE
383. **Readiness checklist above Enter the office** — Name set / Avatar picked / Title set-or-optional pills tick live as you type; join button gets a gold ready ring when the name is valid. Evidence: `after/desktop-login.png` (all three ticked), `after/desktop-login-tour.png`. — DONE
384. **Privacy pills under the subtitle** replacing the plain hint line: "🔒 Mic off until you enable it", "📷 Camera off by default", "Hold V = mic only, never camera". Evidence: `after/desktop-login.png`, `after/mobile-login.png`. — DONE
385. **Expand/compact sheet toggle (⤢/⤡)** in the chat header — sheet grows from compact (558px) to tall (774px at 900px viewport, animated, choice persisted); mobile tall mode still stops above the bottom nav/keyboard. "chat expand grows sheet 558 -> 774". — DONE
386. **Audience scope banner** under the tabs, color-coded per tab: green "Everyone in the office sees this message", amber "Nearby only — just teammates standing close to you see this", purple "Private — only you and <name> see this"; input placeholder follows the tab too. `after/desktop-chat-tall-near.png` (Nearby), `after/mobile-chat.png`. — DONE
387. **Character counter + send readiness** — `n/500` pill beside Send (red at ≥450), Send is greyed with no text and vivid/enlarged once you type. (12/500, vivid send), `after/desktop-chat-tall-near.png` (0/500, greyed). — DONE
388. **Colored sender-initial discs** in every message name line (stable color per name, right-aligned for your own messages) so speakers scan at a glance. Evidence: `after/desktop-chat.png` (orange B), `after/desktop-chat-reactions.png` (red A for Me). — DONE
389. **Always-visible labeled Reply / React row** under every message (36px pills), replacing hover-only 26px icon circles that were nearly invisible on touch. Evidence: `after/desktop-chat-reactions.png` (before: faint circles at message corner). — DONE
390. **Bigger reaction chips + labeled picker** — chips are 34px+ with pop animation and mine-highlight; picker gains a "REACT" caption and 44px emoji targets. Evidence: chip created through the UI in the shot run (`chips after react 1`, DOM check `chips:1`); picker opens from the labeled React button in `after/desktop-chat-reactions.png`. — DONE
391. **Reply quote card** — gradient quote with bold author, snippet, and a "Jump ↑" chip; whole card is a keyboard-focusable button that jumps to the original. Evidence: `after/desktop-chat-reactions.png` ("↩ Bob Coffee at the bar in 5? Jump ↑" above "Yes! See you there"). — DONE
392. **Mention card** — typing `@` opens a headed card ("MENTION A TEAMMATE · Enter ↵") with initial discs, job title or "Tap to mention", and a "🎧 Nearby" chip for people in earshot. Evidence: `after/desktop-chat.png` (@Bob, Nearby). — DONE
393. **Video tile redesign** — larger tiles (176×124 desktop), full-width gradient name bar, red muted / green live mic badge, gold "YOU" badge on your tile, "Tap to spotlight" hint on teammates, green speaking ring driven by peer quality / own level. Evidence: `after/desktop-office.png`, `after/mobile-office.png`. — DONE
394. **V / C key badges** on the Mic and Camera buttons in the bottom bar, plus green inset ring + label tint when on — shortcuts are now visible where the buttons are. Evidence: `after/desktop-office.png`, `after/mobile-chat.png`. — DONE
395. **Earshot roster upgrade** — "🎧 You can hear" card with mic-state banner (green when live) and per-person signal bars (closer = more bars, title Very clear / Clear / Faint) next to the distance. Evidence: `after/desktop-office.png` (Bob, 3 bars, 1.2 m). — DONE
396. **Labeled Voice tools pill + tool descriptions** — the collapsed circle becomes a "🎙 Voice tools" pill; expanded panel explains each tool ("Hold V (or this button) — mic only, never camera", "Private level check. Nobody can hear you", "Private framing check. Nobody can see you"). Evidence: `after/desktop-office.png` (open panel), `after/desktop-chat.png` (closed pill). — DONE
397. **Presence summary + teammate filter** at the top of People: "👥 2 here · 🎧 1 nearby · 🟢 2 available" and a "🔍 Find a teammate…" search that live-filters rows with a no-match message. Evidence: `after/desktop-people.png`, `after/mobile-people.png`; script check filter "Bob" narrows list to 1 row. — DONE
398. **Labeled people-row actions** — Find / Follow / Knock / Wave are now full-width labeled pills on their own row line, and the teammate's name is no longer truncated away (before: "Bob" was squeezed out by icon circles). Evidence: `after/desktop-people.png`, `after/mobile-people.png`. — DONE
399. **Settings entry points** — ⚙️ gear in the top bar plus a full "Settings — Theme, sound, camera and accessibility" row in People; both open the real settings panel (was dock-only). Evidence: `after/desktop-people.png` (gear top-right), `after/desktop-settings.png` (panel opened from the row; script check PASS). — DONE
400. **My-profile status card** in People — gradient card with your initial, name, title/status, and Available / Focused / Busy chips that actually set your status. Evidence: `after/desktop-people.png`, `after/mobile-people.png`; script check chip sets status to Focused (then restored to Available). — DONE

Total: 100 items (301-400), machine-counted.
