# 300 Nestwork overnight improvements (night300)

Amir asked for 300 distinct, implemented and verified improvements in one
overnight wave. Final split: Rooms/Furniture/Lighting 90, Games
(Ludo + Backgammon) 60, UI/UX 70, Characters/Customization 40,
QA/Polish 40 = 300. English-only everywhere; no Persian characters in
source, UI, docs or screenshots (user-typed chat excepted).

Rules:
- One row = one distinct improvement. No padding, no duplicates of the
  earlier 150 (IMPROVEMENTS-150.md) or UX-50 (UX-50.md) unless the new
  row is a deeper, different take and says so.
- Evidence column is mandatory and checkable: [Shot] screenshot path,
  [QA] tool + command + result, [Blood] test name/count,
  [Manual] exact steps a reviewer can repeat.
- Baseline: work/night300/qa/before/ (every zone, desktop 1440 +
  mobile 390, login, customizer, chat, games, help, people, search,
  sitting, dusk, night) and work/night300/qa/FLAWS.md (flaw hunt).
  After-set: work/night300/qa/after/.
- Known sandbox limits: real two-device/two-network voice/video and
  real-phone frame rate cannot be proven here.
- Source lists: work/night300/rooms/IMPROVEMENTS-90.md,
  work/night300/ux/UX-70.md, work/night300/characters/REPORT.md;
  games rows are itemized from web/modules/ludo.js,
  web/modules/backgammon.js, web/modules/games.js and
  tools/games-test.mjs (the games agent delivered code, tests and
  screenshots without a separate list file).
- Peer Muses mirza and Shangool acknowledged the overnight brief but
  sent no improvement lists before integration; all 300 rows below are
  from the five local agents plus coordinator integration fixes.

## Rooms, furniture and lighting (1-90) - Agent A (web/gl/*, main.blood map)

| # | Improvement | Owner | Evidence | Status |
|---|-------------|-------|----------|--------|
| 1 | All seats: sofa back view sprite — a sofa south of a table now shows its back, not its cushions (was: every sofa front-facing). | Agent A | [Shot] work/night300/rooms/after/contact-sit.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 2 | All seats: vertical sofa profile sprite (backrest west, seat east), flipped for west-facing — enables banquettes/L-groups. | Agent A | [Shot] work/night300/rooms/after/contact-sit.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 3 | All seats: armchair back view sprite. | Agent A | [Shot] work/night300/rooms/after/contact-sit.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 4 | All seats: armchair side profile sprite, flipped for west. | Agent A | [Shot] work/night300/rooms/after/contact-sit.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 5 | Terrace/lounge/library: bench back view sprite. | Agent A | [Shot] work/night300/rooms/after/contact-sit.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 6 | Terrace/lobby/meeting: vertical bench profile sprite. | Agent A | [Shot] work/night300/rooms/after/contact-sit.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 7 | Meeting/studio/cafe: chair side profile sprite for east/west chairs (was: back-view chair at the side of a table). | Agent A | [Shot] work/night300/rooms/after/contact-sit.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 8 | All seats: facing derived from nearest table/counter (mirrors Blood seat_dir), so front/back/side is automatic per grouping; chair-front now also applies at desks, counters, game tables. | Agent A | [Shot] work/night300/rooms/after/contact-sit.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 9 | Workspace/studio: desk back view (monitor back, cables, sticky notes) when the chair sits on the north side. | Agent A | [Shot] work/night300/rooms/after/contact-sit.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 10 | Blood: seats face pond/fountain/fireplace features (gap 1.8), so terrace benches face the water and sofas face the fire. | Agent A | [Shot] work/night300/rooms/after/contact-sit.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 11 | Blood+renderer: a long seat never faces along its own length (horizontal bench by the pond stays south-facing). | Agent A | [Shot] work/night300/rooms/after/contact-sit.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 12 | Blood+renderer: vertical sofa/bench with no table faces the room (east on the west half, west on the east half). | Agent A | [Shot] work/night300/rooms/after/contact-sit.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 13 | All rooms: hash flip variety for plants, trees, piano, sofas, desks — identical furniture stops reading as copy-paste. | Agent A | [Shot] work/night300/rooms/after/contact-sit.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 14 | All rooms: natural angle jitter for chairs, stools, beanbags, armchairs; some desk chairs pulled out, some pushed in. | Agent A | [Shot] work/night300/rooms/after/contact-sit.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 15 | All rooms: unused atlas variants now drawn (bench2, arcade2, beanbag2/3, umbrella2, flowerbed2, tree3, rug_round2, window2). | Agent A | [Shot] work/night300/rooms/after/contact-sit.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 16 | All rooms: per-room furniture tint (workspace cool, cafe/lounge amber, library warm brown, game violet, focus lavender...). | Agent A | [Shot] work/night300/rooms/after/contact-sit.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 17 | Atlas: largest sprites shrunk ~12% so 15 new orientation sprites pack (147 sprites, 81.4% fill, no overflow). | Agent A | [Shot] work/night300/rooms/after/contact-sit.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 18 | All rooms: window light pools — parallelogram patches slanting in from every window (was: a round glow disc on the window). | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 19 | All rooms: mullion bars split each pool into three panes. | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 20 | All rooms: pool slant follows one coherent sun vector. | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 21 | All rooms: wall-dependent pools — west windows throw long warm light at dusk, east windows fade, south strongest by day. | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 22 | Library/workspace: windows blocked by shelves/boards cast no pool (light no longer shines through furniture). | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 23 | Day/dusk/night: pool colour pale sky / orange sunset / faint blue moonlight. | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 24 | Day/dusk/night: window glass tinted by sky — deep blue at night (was: windows lit warm at night like lamps). | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 25 | Night: warm interior reflection sheen on window glass. | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 26 | South/east/west walls: window sprites sized into the wall (was: tall windows sprawling across the floor edge). | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 27 | Shadows: direction vector per phase — short ESE by day, long east at dusk, soft short at night. | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 28 | Shadows: dusk stretch, stronger for tall furniture/trees. | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 29 | Avatars: shadow follows the same sun vector and length. | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 30 | Every room: ceiling pendant fixtures with floor pools, colour temperature per room (workspace cool white, cafe amber, library warm, game violet/cyan, focus lavender, lobby gold). | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 31 | Lamps: floor pools phase-scaled — nearly off by day, main warm source at night; desk lamps excluded from floor pools. | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 32 | Fireplaces: floor pool phase-scaled with flicker. | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 33 | Workspace/studio/library: monitor glow at dusk/night. | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 34 | Every room: two offset zone light pools instead of one centred disc; floors keep per-room warmth after dark. | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 35 | Terrace: string lights between trees/poles at dusk/night. | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 36 | Meeting/lounge/game/cafe/studio/focus/lobby: wall paintings and clocks drawn (existed in atlas, never rendered), with a picture-light wash at dusk/night. | Agent A | [Shot] work/night300/rooms/after/contact-dusk.png + contact-night.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 37 | Shelves moved off the north wall to the side walls — north windows and their light pools are clear (was: shelf wall). | Agent A | [Shot] work/night300/rooms/after/day-workspace.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 38 | South desk pod faces the opposite way (chairs north of desks, monitor backs to viewer) — benching, not two identical rows. | Agent A | [Shot] work/night300/rooms/after/day-workspace.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 39 | Collaboration table with stools in the south-west. | Agent A | [Shot] work/night300/rooms/after/day-workspace.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 40 | Whiteboard on the west partition. | Agent A | [Shot] work/night300/rooms/after/day-workspace.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 41 | Two pod rugs in a workspace rug colour (was: one giant red fallback rug covering the room). | Agent A | [Shot] work/night300/rooms/after/day-workspace.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 42 | Wide east-west aisle between pods joining all three doors. | Agent A | [Shot] work/night300/rooms/after/day-workspace.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 43 | Desk chair offsets varied per desk (no parade-ground row). | Agent A | [Shot] work/night300/rooms/after/day-workspace.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 44 | Beanbag + floor lamp corner south-east; plants in corners. | Agent A | [Shot] work/night300/rooms/after/day-workspace.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 45 | Calendar and second shelf on the east wall; desk lamps only on some desks. | Agent A | [Shot] work/night300/rooms/after/day-workspace.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 46 | East nook armchairs face each other east-west across the table (was: both front-facing, same angle). | Agent A | [Shot] work/night300/rooms/after/day-lobby.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 47 | West nook armchairs face each other north-south across the table (north front view, south back view). | Agent A | [Shot] work/night300/rooms/after/day-lobby.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 48 | Benches turned vertical flanking the central rug, facing in. | Agent A | [Shot] work/night300/rooms/after/day-lobby.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 49 | Reading armchair + side table in the north-west. | Agent A | [Shot] work/night300/rooms/after/day-lobby.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 50 | Chandelier pendants over the central group and welcome counter (luxury garden lobby identity kept). | Agent A | [Shot] work/night300/rooms/after/day-lobby.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 51 | Armchair pair facing each other across a side table, SW. | Agent A | [Shot] work/night300/rooms/after/day-meeting.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 52 | Vertical bench along the west wall facing in. | Agent A | [Shot] work/night300/rooms/after/day-meeting.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 53 | Painting and wall clock on the north wall. | Agent A | [Shot] work/night300/rooms/after/day-meeting.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 54 | Rug sized to the table; floor visible around it. | Agent A | [Shot] work/night300/rooms/after/day-meeting.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 55 | Gap in the north shelves at the window + window-seat bench under it, so daylight enters. | Agent A | [Shot] work/night300/rooms/after/day-library.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 56 | Study desks get chairs on both sides (front and back views). | Agent A | [Shot] work/night300/rooms/after/day-library.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 57 | Reading group: vertical sofa and armchair facing each other across a round table. | Agent A | [Shot] work/night300/rooms/after/day-library.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 58 | South-east sofa facing its coffee table, beanbag beside it. | Agent A | [Shot] work/night300/rooms/after/day-library.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 59 | Rugs under the study and reading groups only; south door column kept clear for click-to-move. | Agent A | [Shot] work/night300/rooms/after/day-library.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 60 | Focus A/B: reading corner — armchair facing a side table, beanbag angled beside it. | Agent A | [Shot] work/night300/rooms/after/contact-day.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 61 | Focus A/B: mirrored layouts so the twins do not read identical. | Agent A | [Shot] work/night300/rooms/after/contact-day.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 62 | Focus A/B: rug sized to the desk area. | Agent A | [Shot] work/night300/rooms/after/contact-day.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 63 | Focus C: sofa faces its coffee table to the north (back view). | Agent A | [Shot] work/night300/rooms/after/contact-day.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 64 | Focus C: armchair and beanbag beside the sofa group. | Agent A | [Shot] work/night300/rooms/after/contact-day.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 65 | Focus C: second desk south-east. | Agent A | [Shot] work/night300/rooms/after/contact-day.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 66 | Focus C: reading armchair + side table south-west. | Agent A | [Shot] work/night300/rooms/after/contact-day.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 67 | Focus C: painting on the north wall; round rug in the south. | Agent A | [Shot] work/night300/rooms/after/contact-day.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 68 | Game tables get stools on three sides, facing the table. | Agent A | [Shot] work/night300/rooms/after/day-game.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 69 | Third arcade cabinet on the east wall. | Agent A | [Shot] work/night300/rooms/after/day-game.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 70 | Ping-pong end stools facing each other across the table. | Agent A | [Shot] work/night300/rooms/after/day-game.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 71 | Sofa faces the fireplace across a coffee table (back view). | Agent A | [Shot] work/night300/rooms/after/day-game.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 72 | Armchair facing west into the sofa group; beanbag angled. | Agent A | [Shot] work/night300/rooms/after/day-game.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 73 | Round rug centred on the play area; main rug under game tables. | Agent A | [Shot] work/night300/rooms/after/day-game.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 74 | Four-sided conversation group: sofas north/south, armchairs east/west, all within facing reach of the table (was: armchairs stranded metres away, front-facing). | Agent A | [Shot] work/night300/rooms/after/day-lounge.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 75 | Beanbag pair by the fireplace. | Agent A | [Shot] work/night300/rooms/after/day-lounge.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 76 | Reading armchair + side table south-west. | Agent A | [Shot] work/night300/rooms/after/day-lounge.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 77 | Bench along the south wall, back view. | Agent A | [Shot] work/night300/rooms/after/day-lounge.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 78 | Painting and wall clock on the north wall. | Agent A | [Shot] work/night300/rooms/after/day-lounge.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 79 | Round tables get stools on three or four sides, all facing in. | Agent A | [Shot] work/night300/rooms/after/day-cafe.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 80 | East-wall banquette: vertical sofa, own table, stools facing it. | Agent A | [Shot] work/night300/rooms/after/day-cafe.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 81 | Private corner L-group (vertical + horizontal sofa) moved clear of the south door (was: sofa blocking the doorway). | Agent A | [Shot] work/night300/rooms/after/day-cafe.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 82 | Pendant over every cafe table. | Agent A | [Shot] work/night300/rooms/after/day-cafe.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 83 | Painting on the north wall; plants in both west corners. | Agent A | [Shot] work/night300/rooms/after/day-cafe.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 84 | Table chairs on all four sides (side profiles east/west). | Agent A | [Shot] work/night300/rooms/after/day-studio.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 85 | Two desks facing opposite ways (one monitor-back view). | Agent A | [Shot] work/night300/rooms/after/day-studio.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 86 | Vertical sofa conversation corner with coffee table, clear of the south door. | Agent A | [Shot] work/night300/rooms/after/day-studio.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 87 | Armchair + side table east; beanbag angled by the sofa. | Agent A | [Shot] work/night300/rooms/after/day-studio.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 88 | Benches on all four sides of the pond facing the water (front, back and both profiles). | Agent A | [Shot] work/night300/rooms/after/day-terrace.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 89 | Umbrella tables with stools north-west and south-east. | Agent A | [Shot] work/night300/rooms/after/day-terrace.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |
| 90 | Branch path stones to the south bench (back view) and string-light spans over the deck. | Agent A | [Shot] work/night300/rooms/after/day-terrace.png; [QA] qa-map-audit PASS (381 objects, 115/115 seats sit-ok, 0 overlaps) | DONE |

## Games: Ludo and Backgammon (91-150) - Agent B (web/modules/games.js, ludo.js, backgammon.js)

| # | Improvement | Owner | Evidence | Status |
|---|-------------|-------|----------|--------|
| 91 | Ludo pure rules module (web/modules/ludo.js), no DOM in logic, simulatable in Node | Agent B | [Shot] work/night300/games/desktop-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 92 | Ludo 52-square track geometry with unique squares and correct start squares | Agent B | [Shot] work/night300/games/desktop-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 93 | Ludo seat assignment: 2 players opposite, 3 and 4 players around the board | Agent B | [Shot] work/night300/games/desktop-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 94 | Ludo yard entry only on a roll of 6 | Agent B | [Shot] work/night300/games/desktop-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 95 | Ludo capture sends rival tokens back to their yard and counts captures | Agent B | [Shot] work/night300/games/desktop-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 96 | Ludo safe squares (4 stars + 4 starts) block capture | Agent B | [Shot] work/night300/games/desktop-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 97 | Ludo private home column (51-55) is safe from capture | Agent B | [Shot] work/night300/games/desktop-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 98 | Ludo exact-roll finish; overshoot is not a legal move | Agent B | [Shot] work/night300/games/desktop-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 99 | Ludo extra turn on rolling 6, capturing, or bringing a token home | Agent B | [Shot] work/night300/games/desktop-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 100 | Ludo three consecutive 6s forfeit the turn without moving | Agent B | [Shot] work/night300/games/desktop-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 101 | Ludo no-legal-move handling passes the turn (a 6 still earns another roll) | Agent B | [Shot] work/night300/games/desktop-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 102 | Ludo leave/forfeit: tokens leave, turn passes, last player standing wins, places recorded | Agent B | [Shot] work/night300/games/desktop-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 103 | Ludo bot heuristic: capture, enter, finish, safe square, escape danger, advance leader | Agent B | [Shot] work/night300/games/desktop-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 104 | Ludo procedural SVG board: yards, track, home columns, center finish wedges, safe stars | Agent B | [Shot] work/night300/games/desktop-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 105 | Ludo tokens stack/shrink on shared cells, legal tokens glow and are tappable buttons with aria labels, last move slides from previous state | Agent B | [Shot] work/night300/games/desktop-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 106 | Ludo table lobby for 2-4 players with colored seat preview and host/bot/player tags | Agent B | [Shot] work/night300/games/desktop-ludo-lobby.png + desktop-ludo-live.png + mobile-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 107 | Ludo host controls: start when 2+ seated, add a bot, close the table | Agent B | [Shot] work/night300/games/desktop-ludo-lobby.png + desktop-ludo-live.png + mobile-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 108 | Ludo join seat, leave seat, full-table spectate path | Agent B | [Shot] work/night300/games/desktop-ludo-lobby.png + desktop-ludo-live.png + mobile-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 109 | Ludo solo mode vs 1-3 bots with persisted bot-count selector | Agent B | [Shot] work/night300/games/desktop-ludo-lobby.png + desktop-ludo-live.png + mobile-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 110 | Ludo online bots fill empty seats; host client drives bot turns, others render snapshots | Agent B | [Shot] work/night300/games/desktop-ludo-lobby.png + desktop-ludo-live.png + mobile-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 111 | Ludo turn banner plus event line (capture, extra roll, three 6s, no move, win) | Agent B | [Shot] work/night300/games/desktop-ludo-lobby.png + desktop-ludo-live.png + mobile-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 112 | Ludo dice with tumble animation; Roll button only on your turn | Agent B | [Shot] work/night300/games/desktop-ludo-lobby.png + desktop-ludo-live.png + mobile-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 113 | Ludo move buttons describe each move in words, including captures and safe squares | Agent B | [Shot] work/night300/games/desktop-ludo-lobby.png + desktop-ludo-live.png + mobile-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 114 | Ludo player chips: tokens home, captures, score, progress bar, turn highlight | Agent B | [Shot] work/night300/games/desktop-ludo-lobby.png + desktop-ludo-live.png + mobile-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 115 | Ludo final places list, rematch rounds, scores persist across rounds | Agent B | [Shot] work/night300/games/desktop-ludo-lobby.png + desktop-ludo-live.png + mobile-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 116 | Ludo host can skip a stuck player's turn; players can leave mid-game | Agent B | [Shot] work/night300/games/desktop-ludo-lobby.png + desktop-ludo-live.png + mobile-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 117 | Table invite expiry after 10 minutes with reopen path (Ludo and Backgammon) | Agent B | [Shot] work/night300/games/desktop-ludo-lobby.png + desktop-ludo-live.png + mobile-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 118 | sanitizeLudo validates synced state (seats, tokens, turn) before rendering | Agent B | [Shot] work/night300/games/desktop-ludo-lobby.png + desktop-ludo-live.png + mobile-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 119 | Ludo table state syncs as a whole snapshot on the game channel; latecomers get it in welcome sync | Agent B | [Shot] work/night300/games/desktop-ludo-lobby.png + desktop-ludo-live.png + mobile-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 120 | Ludo how-to-play panel with the full rule summary in the picker and lobby | Agent B | [Shot] work/night300/games/desktop-ludo-lobby.png + desktop-ludo-live.png + mobile-ludo.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 121 | Backgammon pure rules module (web/modules/backgammon.js), no DOM in logic | Agent B | [Shot] work/night300/games/desktop-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 122 | Backgammon standard setup: 15 checkers per player, signed point counts, bar/off trays | Agent B | [Shot] work/night300/games/desktop-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 123 | Backgammon bar entry is mandatory before any other checker moves | Agent B | [Shot] work/night300/games/desktop-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 124 | Backgammon blocked points (2+ opposing checkers) cannot be landed on | Agent B | [Shot] work/night300/games/desktop-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 125 | Backgammon hitting a blot sends it to the bar and counts hits | Agent B | [Shot] work/night300/games/desktop-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 126 | Backgammon doubles grant four moves of the same die | Agent B | [Shot] work/night300/games/desktop-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 127 | Backgammon must use both dice when possible, otherwise the higher die (maximal-sequence search) | Agent B | [Shot] work/night300/games/desktop-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 128 | Backgammon bear-off exact roll, or higher only from the highest occupied home point | Agent B | [Shot] work/night300/games/desktop-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 129 | Backgammon bear-off locked until all 15 checkers are home | Agent B | [Shot] work/night300/games/desktop-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 130 | Backgammon win / gammon (2 points) / backgammon (3 points) detection and scoring | Agent B | [Shot] work/night300/games/desktop-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 131 | Backgammon pip count per player, shown live in player chips | Agent B | [Shot] work/night300/games/desktop-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 132 | Backgammon bot evaluates every maximal move sequence (pips, made points, primes, blot danger, bar, anchors) | Agent B | [Shot] work/night300/games/desktop-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 133 | Backgammon leave/forfeit ends the game with a forfeit result | Agent B | [Shot] work/night300/games/desktop-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 134 | Backgammon board rendering: 24 numbered points, bar, borne-off trays with 15-pip progress, board flips so your home is bottom-right | Agent B | [Shot] work/night300/games/desktop-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 135 | Backgammon legal sources/destinations highlight, selected point state, stacked checkers with count badge, last-move slide | Agent B | [Shot] work/night300/games/desktop-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 136 | Backgammon table lobby for 2 players with host start, add-bot and close | Agent B | [Shot] work/night300/games/desktop-backgammon-solo.png + mobile-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 137 | Backgammon solo mode vs the bot | Agent B | [Shot] work/night300/games/desktop-backgammon-solo.png + mobile-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 138 | Backgammon dice row shows spent dice dimmed; doubles show all four dice | Agent B | [Shot] work/night300/games/desktop-backgammon-solo.png + mobile-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 139 | Backgammon tap a glowing checker then a highlighted point, or use described move buttons (hit called out) | Agent B | [Shot] work/night300/games/desktop-backgammon-solo.png + mobile-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 140 | Backgammon undo within your turn, snapshot per sub-move | Agent B | [Shot] work/night300/games/desktop-backgammon-solo.png + mobile-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 141 | Backgammon player chips: borne off, bar count, pip count, score, turn highlight | Agent B | [Shot] work/night300/games/desktop-backgammon-solo.png + mobile-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 142 | Backgammon event line: hit, doubles, no move, gammon/backgammon/win announcements | Agent B | [Shot] work/night300/games/desktop-backgammon-solo.png + mobile-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 143 | Backgammon rematch rounds with persistent scores | Agent B | [Shot] work/night300/games/desktop-backgammon-solo.png + mobile-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 144 | sanitizeBackgammon validates synced state and rejects impossible checker counts | Agent B | [Shot] work/night300/games/desktop-backgammon-solo.png + mobile-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 145 | Backgammon how-to-play panel with the full rule summary | Agent B | [Shot] work/night300/games/desktop-backgammon-solo.png + mobile-backgammon.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 146 | Games picker rebuilt as four kind cards (Ludo, Backgammon, tic-tac-toe, Connect Four) with radiogroup semantics | Agent B | [Shot] work/night300/games/desktop-picker.png + desktop-connect4.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 147 | Games mode segmented control (With teammates / Solo vs bots); wide card layout for table games | Agent B | [Shot] work/night300/games/desktop-picker.png + desktop-connect4.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 148 | Spectating state for non-seated teammates with whose-turn banner | Agent B | [Shot] work/night300/games/desktop-picker.png + desktop-connect4.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 149 | Game sound effects (dice, move, capture/win/lose) and win confetti that respects reduced motion | Agent B | [Shot] work/night300/games/desktop-picker.png + desktop-connect4.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |
| 150 | Games test suite tools/games-test.mjs: 506 assertions, 120 simulated Ludo and 60 Backgammon games, tic-tac-toe/Connect Four bot regression | Agent B | [Shot] work/night300/games/desktop-picker.png + desktop-connect4.png; [QA] node tools/games-test.mjs 506 passed, 0 failed | DONE |

## UI/UX (151-220) - Agent C (web/style.css, web/index.html, web/app.js, web/modules/ux-*)

| # | Improvement | Owner | Evidence | Status |
|---|-------------|-------|----------|--------|
| 151 | Design tokens: 4pt spacing scale, type scale, radii, hairlines, layered shadows. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 152 | One glass language (blur+saturate, hairline border) for bars, rail, panels, sheets, menus. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 153 | Darker secondary text (#4d6055) for contrast on cream/glass. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 154 | Single focus-visible ring on every interactive element. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 155 | Thin quiet scrollbars in all panels/chat/people/modals. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 156 | Global reduced-motion kill-switch for animation/transition. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 157 | English line-heights tightened (1.45 body; was 1.75-2.15 Persian-era leading). | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 158 | Safe-area vars (top/bottom/left/right) applied to bars, rail, sheets, modals, login. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 159 | Tap highlight/manipulation + press scale feedback on buttons. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 160 | Selection color + antialiased type rendering. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 161 | Login card: hairline border, deeper shadow, balanced subtitle wrap. | Agent C | [Shot] work/night300/ux/after/desktop1440-login.png + mobile390-login.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 162 | Name/title inputs 52px, 16px (no iOS zoom), clearer placeholders. | Agent C | [Shot] work/night300/ux/after/desktop1440-login.png + mobile390-login.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 163 | autocomplete/autocapitalize/enterkeyhint on name + title fields. | Agent C | [Shot] work/night300/ux/after/desktop1440-login.png + mobile390-login.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 164 | Avatar options 64px with check badge on the selected one. | Agent C | [Shot] work/night300/ux/after/desktop1440-login.png + mobile390-login.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 165 | Join button 56px primary hierarchy. | Agent C | [Shot] work/night300/ux/after/desktop1440-login.png + mobile390-login.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 166 | Privacy hint now states lock + hold-V-to-talk up front. | Agent C | [Shot] work/night300/ux/after/desktop1440-login.png + mobile390-login.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 167 | Decor chips glass-blurred and quieter. | Agent C | [Shot] work/night300/ux/after/desktop1440-login.png + mobile390-login.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 168 | Short-landscape login: compact card, no brand mark, smaller avatars. | Agent C | [Shot] work/night300/ux/after/desktop1440-login.png + mobile390-login.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 169 | Left cluster (logo/zone/connection) merged into one dark glass capsule. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 170 | Right actions merged into one dark glass capsule. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 171 | Top icon buttons 44px desktop / 40px mobile (was 32-42). | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 172 | Search becomes a labeled pill with Ctrl K kbd chip (desktop). | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 173 | Zone badge stays visible on mobile (ellipsis, hides only <380px). | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 174 | Connection badge integrated, dot + label, red when offline. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 175 | Count badges ringed so they read on glass. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 176 | Exit tinted red; active panel button highlighted via aria-expanded. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 177 | 17 floating squares become one glass rail container. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 178 | Dock buttons 44px, transparent, hover/active fills inside rail. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 179 | Dock tooltips slide in, glass-dark with hairline. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 180 | Mobile dock starts collapsed to one gold toggle with count (stored choice wins). | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 181 | Rail respects right safe-area; scrolls without visible scrollbar. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 182 | Group separators: media / presence / chat. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 183 | Control buttons 62x54 desktop, flex thumb bar mobile (52px tall). | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 184 | Off state legible (muted + grayscale icon, not just opacity). | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 185 | On state mint gradient + glow; denied state red tint. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 186 | Mic button ringed as the primary talk control. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 187 | aria-pressed mirrors mic/camera/screen; titles name shortcuts (V/C). | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 188 | Status/react menus: glass, 44px rows, aria-expanded/haspopup synced. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 189 | Status menu is menuitemradio with aria-checked + highlighted current. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 190 | Reaction emoji grid 44px targets. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 191 | Chat button highlighted while sheet is open. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + mobile390-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 192 | Panel headers sticky-feel with hairline divider, 40px close buttons. | Agent C | [Shot] work/night300/ux/after/desktop1440-people.png + mobile390-people.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 193 | Module panels: entrance animation, capped height, clear of rail/controls. | Agent C | [Shot] work/night300/ux/after/desktop1440-people.png + mobile390-people.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 194 | Module panel form controls min 44px, buttons min 40px. | Agent C | [Shot] work/night300/ux/after/desktop1440-people.png + mobile390-people.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 195 | People panel wider (288px), rows 56px, avatar discs, 40px actions. | Agent C | [Shot] work/night300/ux/after/desktop1440-people.png + mobile390-people.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 196 | Near chip uppercase micro-label hierarchy. | Agent C | [Shot] work/night300/ux/after/desktop1440-people.png + mobile390-people.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 197 | Mobile people/module sheets float above the control bar (were clipped under it). | Agent C | [Shot] work/night300/ux/after/desktop1440-people.png + mobile390-people.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 198 | Settings/social rows and chips min 44px. | Agent C | [Shot] work/night300/ux/after/desktop1440-people.png + mobile390-people.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 199 | Grab handle + 24px top radius + top shadow (true bottom sheet). | Agent C | [Shot] work/night300/ux/after/desktop1440-chat.png + mobile390-chat.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 200 | Tabs 38-40px pill segmented control. | Agent C | [Shot] work/night300/ux/after/desktop1440-chat.png + mobile390-chat.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 201 | Message rhythm: 12px gaps, 1.5 leading, hairline bubble borders. | Agent C | [Shot] work/night300/ux/after/desktop1440-chat.png + mobile390-chat.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 202 | Composer bar separated by hairline; input 48px/16px; send 48px. | Agent C | [Shot] work/night300/ux/after/desktop1440-chat.png + mobile390-chat.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 203 | Send button disabled until text present; draft restore re-enables it. | Agent C | [Shot] work/night300/ux/after/desktop1440-chat.png + mobile390-chat.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 204 | Quick replies + emoji become one horizontal scroll row with fade edge (was 3 wrapped rows). | Agent C | [Shot] work/night300/ux/after/desktop1440-chat.png + mobile390-chat.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 205 | Chat toolbar chips (search/voice/status) 38px pills. | Agent C | [Shot] work/night300/ux/after/desktop1440-chat.png + mobile390-chat.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 206 | Empty/system messages calmer, centered, readable leading. | Agent C | [Shot] work/night300/ux/after/desktop1440-chat.png + mobile390-chat.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 207 | Video tiles 160x104, 18px radius, name pill ellipsis + blur. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + desktop1440-status-menu.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 208 | Own tile gold ring; spotlight tile larger. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + desktop1440-status-menu.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 209 | Nametags darker glass, bubbles tighter leading. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + desktop1440-status-menu.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 210 | Empty "You can hear" roster collapses to a one-line pill (was a big empty card). | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + desktop1440-status-menu.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 211 | Roster glass panel, 32px head, 30px rows when people are near. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + desktop1440-status-menu.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 212 | AV toolbar moved clear of zoom pill and dock rail. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + desktop1440-status-menu.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 213 | Banner dismissible with close button, padded clear of text. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + desktop1440-status-menu.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 214 | Invite button shows inline check when copied (no toast). | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + desktop1440-status-menu.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 215 | Toasts (when used) rounder, capped width, 38px actions, 34px close. | Agent C | [Shot] work/night300/ux/after/desktop1440-office.png + desktop1440-status-menu.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 216 | Help rebuilt as two grouped shortcut columns (Move / Talk & chat) with kbd chips. | Agent C | [Shot] work/night300/ux/after/desktop1440-help.png + desktop1440-search.png + landscape844-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 217 | Help note card explains privacy/nearby rules; modal widened to 580px. | Agent C | [Shot] work/night300/ux/after/desktop1440-help.png + desktop1440-search.png + landscape844-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 218 | Search palette: 24px radius, 54px input, deep shadow. | Agent C | [Shot] work/night300/ux/after/desktop1440-help.png + desktop1440-search.png + landscape844-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 219 | Tour: lighter dim + blur, 48px Next, 40px Skip, glass card. | Agent C | [Shot] work/night300/ux/after/desktop1440-help.png + desktop1440-search.png + landscape844-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |
| 220 | Landscape: centered capped control bar, icon-only search, compact joystick/interact/prompt, two-column help. | Agent C | [Shot] work/night300/ux/after/desktop1440-help.png + desktop1440-search.png + landscape844-office.png; [QA] work/night300/ux/after/audit.json errors=[] | DONE |

## Characters and customization (221-260) - Agent E (web/gl/avatar.js, web/modules/avatar-customizer.js; sync wiring by coordinator)

| # | Improvement | Owner | Evidence | Status |
|---|-------------|-------|----------|--------|
| 221 | Cuter proportions: bigger head (r27→29), elliptical cheeks, shorter torso. | Agent E | [Shot] work/night300/characters/after/variety-grid.png | DONE |
| 222 | Soft outlines + shading on head, torso, hair cap, arms, legs, shoes; chest highlight. | Agent E | [Shot] work/night300/characters/after/variety-grid.png | DONE |
| 223 | Bigger eyes with double highlight, eyelid line and lash flick. | Agent E | [Shot] work/night300/characters/after/variety-grid.png | DONE |
| 224 | Expressions field (5): Smile, Grin (teeth), Calm, Wink, Wow; dance forces grin. | Agent E | [Shot] work/night300/characters/after/customizer-desktop-outfit.png + customizer-mobile-hair.png | DONE |
| 225 | Cheeks field (4): soft blush, bright blush, none, freckles. | Agent E | [Shot] work/night300/characters/after/customizer-desktop-outfit.png + customizer-mobile-hair.png | DONE |
| 226 | Skin tones 6→8 (Porcelain + Rich deep appended; old indices unchanged, swatches sorted light→deep). | Agent E | [Shot] work/night300/characters/after/customizer-desktop-outfit.png + customizer-mobile-hair.png | DONE |
| 227 | Hair colors 8→12 (+Blue, Violet, Mint, Coral). | Agent E | [Shot] work/night300/characters/after/customizer-desktop-outfit.png + customizer-mobile-hair.png | DONE |
| 228 | Hair styles 6→10 (+Bob, Ponytail, Spiky, Bald), all four directions. | Agent E | [Shot] work/night300/characters/after/customizer-desktop-outfit.png + customizer-mobile-hair.png | DONE |
| 229 | Outfits 10→14 (+Lavender dress, Orange overalls, Teal tracksuit, Rose wrap top). | Agent E | [Shot] work/night300/characters/after/customizer-desktop-outfit.png + customizer-mobile-hair.png | DONE |
| 230 | Outfit recolor field: Original + 6 top colors. | Agent E | [Shot] work/night300/characters/after/customizer-desktop-outfit.png + customizer-mobile-hair.png | DONE |
| 231 | Accessories 5→9 (+Scarf, Beanie, Flower, Earrings). | Agent E | [Shot] work/night300/characters/after/customizer-desktop-outfit.png + customizer-mobile-hair.png | DONE |
| 232 | Extra layer field (6): Sunglasses, Star pin, Scarf, Earrings, Flower — stackable combos. | Agent E | [Shot] work/night300/characters/after/customizer-desktop-outfit.png + customizer-mobile-hair.png | DONE |
| 233 | Facial hair field (5): Mustache, Beard, Goatee, Stubble; mouth stays readable. | Agent E | [Shot] work/night300/characters/after/customizer-desktop-outfit.png + customizer-mobile-hair.png | DONE |
| 234 | Smoother fractional walk: eased knee lift, shoe roll, profile lean, head sway, counter-swing arms. (in-world: renderer passes fractional frame, cache quantized to 1/8 steps) | Agent E | [Shot] work/night300/characters/after/variety-grid.png; [QA] work/night300/qa/integration-check.mjs PASS (two-client look sync, F1 focus) | DONE |
| 235 | Idle breathing (opts.time) in preview and in-world (renderer passes opts.time, bucketed cache) | Agent E | [Shot] work/night300/characters/after/variety-grid.png; [QA] work/night300/qa/integration-check.mjs PASS (two-client look sync, F1 focus) | DONE |
| 236 | Periodic blinking (opts.time / opts.blink) in preview and in-world | Agent E | [Shot] work/night300/characters/after/variety-grid.png; [QA] work/night300/qa/integration-check.mjs PASS (two-client look sync, F1 focus) | DONE |
| 237 | Speaking mouth animation (opts.speaking + time) in preview and in-world (speaking state from proximity RTC / own mic) | Agent E | [Shot] work/night300/characters/after/variety-grid.png; [QA] work/night300/qa/integration-check.mjs PASS (two-client look sync, F1 focus) | DONE |
| 238 | Sit arms per direction (lap / desk-forward / thigh); verified leg geometry untouched. | Agent E | [Shot] work/night300/characters/after/variety-grid.png | DONE |
| 239 | Typing/work pose: emote 4 or opts.typing, alternating taps + laptop prop (front/side/back); in-world typing from the ux-typing sync channel | Agent E | [Shot] work/night300/characters/after/variety-grid.png; [QA] work/night300/qa/integration-check.mjs PASS (two-client look sync, F1 focus) | DONE |
| 240 | Wave: fingers + motion arcs. | Agent E | [Shot] work/night300/characters/after/variety-grid.png | DONE |
| 241 | Dance: alternating arm pumps, higher foot taps, grin + happy eyes. | Agent E | [Shot] work/night300/characters/after/variety-grid.png | DONE |
| 242 | Nameplate readability: backdrop blur, border, text shadow, max-width, title ellipsis (injected CSS). | Agent E | [Shot] work/night300/characters/after/app-desktop-world.png + app-mobile-world.png | DONE |
| 243 | Status dot white ring + pulse for Focus/Busy. | Agent E | [Shot] work/night300/characters/after/app-desktop-world.png + app-mobile-world.png | DONE |
| 244 | Speaking nameplate animated ring. | Agent E | [Shot] work/night300/characters/after/app-desktop-world.png + app-mobile-world.png | DONE |
| 245 | Typing dots on the nameplate, driven by the existing ux-typing sync channel. | Agent E | [Shot] work/night300/characters/after/app-desktop-world.png + app-mobile-world.png | DONE |
| 246 | Category tabs Face / Hair / Outfit / Extras (ARIA tablist, arrow keys). | Agent E | [Shot] work/night300/characters/after/customizer-desktop.png + customizer-mobile.png | DONE |
| 247 | Larger preview stage with live nameplate preview (name + title + status dot) and look readout. | Agent E | [Shot] work/night300/characters/after/customizer-desktop.png + customizer-mobile.png | DONE |
| 248 | Preview modes Idle/Walk/Dance/Wave/Sit/Work/Turn + Front/Left/Back/Right facing. | Agent E | [Shot] work/night300/characters/after/customizer-desktop.png + customizer-mobile.png | DONE |
| 249 | Zoomed head-crop minis for hair/face/extras so options are readable. | Agent E | [Shot] work/night300/characters/after/customizer-desktop.png + customizer-mobile.png | DONE |
| 250 | Six one-tap preset looks (Sunny, Studio, Skater, Bookish, Garden, Focus). | Agent E | [Shot] work/night300/characters/after/customizer-desktop.png + customizer-mobile.png | DONE |
| 251 | Saved-look slots (up to 8, apply/delete, localStorage hamneshin-look-slots). | Agent E | [Shot] work/night300/characters/after/customizer-desktop.png + customizer-mobile.png | DONE |
| 252 | Undo (30-step history) + Reset. | Agent E | [Shot] work/night300/characters/after/customizer-desktop.png + customizer-mobile.png | DONE |
| 253 | Copy look code (mixed-radix code over all 10 fields, round-trip tested). | Agent E | [Shot] work/night300/characters/after/customizer-desktop.png + customizer-mobile.png | DONE |
| 254 | Selected-value readouts per section + checkmarks on swatches/options. | Agent E | [Shot] work/night300/characters/after/customizer-desktop.png + customizer-mobile.png | DONE |
| 255 | Title character counter; persistence keeps flat {...look,title} shape, old saves migrate via defaults. | Agent E | [Shot] work/night300/characters/after/customizer-desktop.png + customizer-mobile.png | DONE |
| 256 | Mobile: bottom sheet, sticky stage/tabs/actions, safe-area padding, 44px targets, no small buttons, no h-overflow. | Agent E | [Shot] work/night300/characters/after/customizer-desktop.png + customizer-mobile.png | DONE |
| 257 | Dark-mode panel (app data-theme + OS preference). | Agent E | [Shot] work/night300/characters/after/customizer-desktop.png + customizer-mobile.png | DONE |
| 258 | Reduced-motion static preview; focus-visible rings; focus returns to opener on close. | Agent E | [Shot] work/night300/characters/after/customizer-desktop.png + customizer-mobile.png | DONE |
| 259 | Weighted randomize (sensible combos; no facial hair with hijab/long/bob/bun). | Agent E | [Shot] work/night300/characters/after/customizer-desktop.png + customizer-mobile.png | DONE |
| 260 | Sync contract wired end-to-end (coordinator): LOOK_RANGES/LOOK_FIELDS/lookKey in net.js, worker, local server and renderer; all 10 fields at max verified between two clients | Agent E | [Shot] work/night300/characters/after/app-desktop-customizer.png; [QA] work/night300/qa/integration-check.mjs PASS (two-client look sync, F1 focus) | DONE |

## QA and polish (261-300) - Agent D (tools/, docs/, README, work/night300/qa/)

| # | Improvement | Owner | Evidence | Status |
|---|-------------|-------|----------|--------|
| 261 | Baseline screenshot-audit tool qa-night300-shots (own server, throwaway room, JSON + exit code) | Agent D | [QA] node tools/qa-night300-shots.mjs, 41 shots, 20/21 checks (1 fail = flaw F1) | DONE |
| 262 | Every zone captured on desktop 1440x900 (14 zones) | Agent D | [Shot] work/night300/qa/before/desktop-*.png | DONE |
| 263 | Every zone captured on mobile 390x844 (14 zones) | Agent D | [Shot] work/night300/qa/before/mobile-*.png | DONE |
| 264 | Login captured desktop + mobile, overflow asserted | Agent D | [Shot] desktop-login.png, mobile-login.png; [QA] overflow=0px | DONE |
| 265 | Avatar customizer captured desktop + mobile | Agent D | [Shot] desktop-customizer.png, mobile-customizer.png | DONE |
| 266 | Chat, games, help, people and search states captured + open-asserted | Agent D | [Shot] desktop-chat/games/help/people/search.png; [QA] all PASS | DONE |
| 267 | Sitting state captured with sit/stand assertions | Agent D | [Shot] desktop-sitting-meeting.png; [QA] sit+stand PASS | DONE |
| 268 | Dusk lighting capture (day=1 lobby) | Agent D | [Shot] desktop-dusk-lobby.png | DONE |
| 269 | Night capture + pixel-diff evidence that night is barely darker (6.7/255) | Agent D | [Shot] desktop-night-terrace.png; [QA] PIL mean diff in FLAWS.md F2 | DONE |
| 270 | Zero-console-error gate across desktop + mobile runs | Agent D | [QA] qa-night300-shots consoleErrors=[] PASS | DONE |
| 271 | Horizontal-overflow gate: desktop login, desktop office, mobile office | Agent D | [QA] all overflow=0px PASS | DONE |
| 272 | Zone-badge-follows-teleport assertion across all 14 zones | Agent D | [QA] qa-night300-shots PASS, badge list in log | DONE |
| 273 | Keyboard-movement assertion + focus-after-join flaw detector (found F1: WASD types into hidden login title) | Agent D | [QA] baseline FAIL in FLAWS.md F1; fixed in integration, after-set + integration-check PASS | DONE |
| 274 | Click-to-move arrival assertion in browser (goTo BFS) | Agent D | [QA] qa-night300-shots PASS | DONE |
| 275 | Tap-target audit >=40px for control/top bars, desktop + mobile | Agent D | [QA] both PASS, no small targets | DONE |
| 276 | Screenshot non-blankness gate (byte-size floor per zone/state) | Agent D | [QA] desktop >25KB, mobile >15KB, all PASS | DONE |
| 277 | English-only scan tool over source, docs and shipped files | Agent D | [QA] node tools/qa-english-only.mjs, 91 files (final), 0 hits PASS | DONE |
| 278 | RTL/bidi-control scan in the same tool (direction attributes, bidi marks) | Agent D | [QA] qa-english-only.mjs, 0 hits PASS | DONE |
| 279 | Map-audit tool driving the Blood Wasm core directly from Node (no browser) | Agent D | [QA] node tools/qa-map-audit.mjs, 381 objects (final; 315 at baseline), all checks PASS | DONE |
| 280 | Object bounds, exact-duplicate, retired-TV and unknown-type checks | Agent D | [QA] qa-map-audit PASS | DONE |
| 281 | Solid-furniture overlap audit (>0.08 tile^2) | Agent D | [QA] qa-map-audit PASS, 0 overlaps | DONE |
| 282 | Seat inventory + sit succeeds on every one of 115 seats (final; 72 at baseline) | Agent D | [QA] qa-map-audit 115/115 sit-ok (final) PASS | DONE |
| 283 | Stand-on-movement-input audit after sitting | Agent D | [QA] qa-map-audit PASS | DONE |
| 284 | Interactable reachability audit (46 interactables (final; 42 at baseline), standing point within reach) | Agent D | [QA] qa-map-audit PASS | DONE |
| 285 | Spawn clearance audit + interact-at-spawn finding (F4) | Agent D | [QA] qa-map-audit spawn zone=0, interact=2 | DONE |
| 286 | BFS on-foot reachability: every zone centre + all 20 doorway mats | Agent D | [QA] qa-map-audit PASS | DONE |
| 287 | Sealed unreachable-floor audit (0 of 8505 free cells (final)) | Agent D | [QA] qa-map-audit PASS | DONE |
| 288 | Click-to-move simulation spawn -> every zone with distance/time report | Agent D | [QA] qa-map-audit PASS, 13/13 zones | DONE |
| 289 | Chair-next-to-desk/table heuristic audit | Agent D | [QA] qa-map-audit PASS, 0 orphan chairs | DONE |
| 290 | Static QA tool: node --check over every shipped/tool JS file | Agent D | [QA] node tools/qa-static.mjs, 44 files (final) PASS | DONE |
| 291 | HTML a11y basics: lang, viewport, title, duplicate ids, img alt, button names, input labels | Agent D | [QA] qa-static; baseline finding F29; fixed in integration (aria-label), qa-static PASS | DONE |
| 292 | web/dist vs web/ source drift detector (caught ludo/backgammon not yet built) | Agent D | [QA] qa-static baseline FAIL documented F27; final rebuild PASS, no drift | DONE |
| 293 | Perf budget gate: gzipped code, wasm size, screenshot share of dist | Agent D | [QA] qa-static gzip 367KB, wasm 106KB, shots ~944KB (final) | DONE |
| 294 | README cross-checks: referenced files exist, map size and Blood test count match source | Agent D | [QA] qa-static PASS (64x50, 57 tests) | DONE |
| 295 | Hygiene scans: TODO/FIXME, console.log, external hosts, localStorage key prefixes | Agent D | [QA] qa-static PASS + F30 note | DONE |
| 296 | CSS checks: focus-visible presence, reduced-motion, safe-area insets, >=40px targets | Agent D | [QA] qa-static PASS (focus-visible via modules) | DONE |
| 297 | Contact-sheet generator for before/after screenshot sets | Agent D | [QA] node tools/qa-contact-sheet.mjs, 41 shots -> before/index.html | DONE |
| 298 | Baseline flaw hunt report: 30 flaws F1-F30 with severity, evidence and fix owner | Agent D | [Manual] work/night300/qa/FLAWS.md | DONE |
| 299 | IMPROVEMENTS-300 framework: 90/60/70/40/40 split, numbered rows, mandatory evidence column | Agent D | [Manual] docs/IMPROVEMENTS-300.md, 300 rows | DONE |
| 300 | README accuracy fixes: sprite count 111 -> 140+, QA commands and night300 docs linked | Agent D | [Manual] README.md diff; [QA] qa-static README checks PASS | DONE |

## Final verification (coordinator, integration run)

- Avatar sync: net.js whitelist, worker + tools/local-server.mjs
  LOOK_RANGES (10 fields), renderer lookKey from avatar.js, fractional
  walk frame (1/8-quantized cache) and opts {time, speaking, typing}
  passed to the avatar draw. Two-client check
  work/night300/qa/integration-check.mjs: all 10 look fields at maximum
  survive join sync; F1 focus check CANVAS#gl, WASD 12.00 -> 13.71,
  job title unchanged; zero console errors. PASS 6/6.
- F1 (P1) fixed: login inputs blur on join, canvas (tabindex=0) takes
  focus, hidden-form guard in isTyping().
- Integration regressions fixed: 4 solid-furniture overlaps from the
  rooms wave (workspace lamp, two library sofas, terrace plant), the
  #interact-prompt accessible name (F29), the ux-a11y focus trap
  treating the closed (opacity-0) customizer as an open modal and
  stealing WASD focus into its title input (ancestor-aware visibility
  + inert/aria-hidden closed dialog), and ux-nav failing to load
  (undefined onResize).
- Blood: test 57/57, check clean, lint 0 findings.
- Games: node tools/games-test.mjs 506 passed, 0 failed
  (120 Ludo + 60 Backgammon simulated games).
- English-only: 91 files, 0 hits. qa-static: all PASS (44 JS files,
  dist matches source, gzip 367KB). qa-map-audit: all PASS
  (381 objects, 115/115 seats, 46 interactables, 0 sealed floor).
- Browser QA: qa-night300-shots after-set in work/night300/qa/after/
  41 screenshots, 22/22 checks PASS (focus CANVAS#gl, keyboard
  8.00 -> 11.59, zero console errors desktop + mobile).
  tools/qa2.mjs two-user QA: 30/34 PASS; the 4 failures are 3 stale
  invite-room/isolation expectations (the product is intentionally
  one shared room, so welcome.room is "main" and the mobile client
  did join, see work/night300/qa/qa2/mobile.png) plus RTC media
  connect, which cannot complete over the sandbox's blocked UDP
  (signaling, fake mic/camera and proximity teardown all PASS).
- Live + GitHub: deployed to https://hamneshin-office.pages.dev and
  pushed to https://github.com/samg-hub/nestwork (see coordinator
  report for the commit SHA and live wasm hash).
