# Nestwork - Virtual Office in Blood

A playful 2D multiplayer virtual office with proximity voice and video, an
independent reimagining of the Gather idea. Join with just a name, pick and
customize your avatar, and walk a 64x50 office: lobby, open workspace, meeting
room, focus rooms, cafe, library, game room, terrace, lounge and a private
collaboration studio.

**Live:** https://hamneshin-office.pages.dev

## Highlights

- Name-only login, optional job title; everyone joins one single shared room
- Customizable avatars: 8 skin tones, 10 hair styles, 12 hair colors,
  14 outfits with recolor, accessories + a stackable extra layer, facial
  hair, expressions and cheeks; presets, saved-look slots, undo, look
  codes, animated preview (idle/walk/dance/wave/sit/work) and full
  multiplayer look sync; sit, wave, dance, typing and speaking poses
- Real multiplayer on Cloudflare Durable Objects (one shared room for everyone)
- Proximity voice/video with spatial stereo audio, screen sharing, spotlight
- Chat for everyone / nearby / private, replies, reactions, mentions, voice notes
- Collaboration: whiteboard, task board, pomodoro, live poll, meeting notes, calendar
- Games: Ludo for 2-4 players and Backgammon (tables with teammates,
  bots filling seats, or solo vs bots; captures, safe stars, hitting
  blots, doubles, gammon/backgammon scoring), plus tic-tac-toe and
  Connect Four, fountain wishes, and a music corner:
  procedural moods plus a private per-profile upload library (audio stored in
  Cloudflare KV, only you see your list; playing a track shares it with the
  whole office via a short-lived signed link)
- Day / dusk / night lighting, ambient particles, click-to-move pathfinding
- English-only LTR interface, search (Ctrl+K), keyboard shortcuts, guided tour
- Mobile touch joystick, adaptive quality, `?perf=1` performance overlay
- 50 UX improvements: one-tap rejoin, quick travel, typing indicator, mic test,
  push-to-talk, swipe gestures, session recap (see `UX-50.md`)
- 300 overnight improvements (rooms/lighting 90, Ludo + Backgammon 60,
  UI/UX 70, characters 40, QA/polish 40), each with evidence:
  see `docs/IMPROVEMENTS-300.md`
- Grandma Rose, the cleaning NPC, pathfinds through doorways (BFS on the
  map grid) to sweep, dust and rest by the pond; every doorway is a wide
  2.6-tile gap with a clean brass threshold and furniture kept out of
  circulation (audited by `tools/qa-corridors.mjs`)
- Chat is a compact bottom sheet on desktop and mobile; hold V to talk
  (microphone only, never camera), C toggles the camera

## Architecture (Blood brain, GPU painter)

- `main.blood` -> WebAssembly: movement, collision, zones, proximity, BFS
  pathfinding, sitting, spatial audio math, game win logic; 57 Blood tests.
- `web/gl/` WebGL2 renderer with a procedural atlas (140+ sprites), Y sorting,
  soft shadows, day-cycle lighting and ambient particles.
- `web/app.js` + `web/modules/` + `net.js` + `rtc.js`: English UI, WebSocket
  presence/chat/signaling, WebRTC mesh with nearby teammates only.
- `worker/room-worker.js`: Durable Object room on Cloudflare; Pages
  `_worker.js` routes `/ws`, `/api/turn` and `/api/music/*` to the one shared
  room. Uploaded music lives in the `MUSIC_KV` KV namespace under a hash of an
  unguessable per-browser profile token; no names or libraries are exposed.

Voice/video uses Cloudflare Realtime TURN. TURN is active on the live
deployment (key `nestwork`, secrets on the room Worker); self-hosters set
`TURN_KEY_ID` + `TURN_KEY_API_TOKEN` as secrets on their room Worker (first
1,000 GB/month free, then $0.05/GB). Short-lived (2h) TURN credentials are
issued by `GET /api/turn` only to joined room members presenting the
join token from their welcome message; anonymous and cross-site requests
are rejected and issuance is rate-limited. Without those secrets the
endpoint answers `{configured:false}`, clients stay STUN-only, and some
hard NAT networks may fail to connect voice/video (chat and movement
still work). Users can also supply their own TURN config in
`localStorage["hamneshin-turn"]`. The mesh targets small nearby groups
(up to 8 connections).

## Build, test, deploy

```sh
~/.blood/bin/blood test && ~/.blood/bin/blood check && ~/.blood/bin/blood lint
./build-web.sh                 # web/dist + hamneshin.wasm
node tools/local-server.mjs    # local server on http://127.0.0.1:8791
node tools/games-test.mjs      # Ludo + Backgammon rules/simulation (506 checks)
node tools/qa2.mjs             # automated two-user QA + screenshots in work/qa2
node tools/qa-english-only.mjs # English-only / no-RTL scan of source and docs
node tools/qa-static.mjs       # syntax, HTML a11y basics, dist drift, perf budget
node tools/qa-map-audit.mjs    # Wasm map audit: seats, overlaps, paths, reachability
node tools/qa-corridors.mjs    # doorway clear widths, all-pairs room routes, Grandma path
node tools/qa-corridor-shots.mjs # choke-point + Grandma screenshots, desktop/mobile
node tools/qa-night300-shots.mjs # every zone + UI states, desktop/mobile screenshots
node tools/qa-contact-sheet.mjs  # HTML contact sheet for a screenshot directory
node tools/load-test.mjs       # 30 simulated clients against the local server
node tools/abuse-test.mjs      # anti-abuse protocol tests (local only)
node tools/visual-qa.mjs       # before/after screenshots
python3 tools/deploy.py        # Worker + Pages on Cloudflare
```

See `docs/IMPROVEMENTS-300.md` for the overnight 300-improvement wave
(rooms/lighting 90, Ludo + Backgammon 60, UI/UX 70, characters 40,
QA/polish 40) with its evidence column, `work/night300/qa/FLAWS.md` for
the baseline flaw hunt and `work/night300/qa/before/` for the baseline
screenshots. See `IMPROVEMENTS-150.md` for the 150 verified improvements over v1 and
`UX-50.md` for the 50 UX improvements (entry, navigation, chat, voice/video,
collaboration, mobile, accessibility, feedback, settings, presence),
`CONTRACT-V2.md` for the shared build contract and `RESEARCH.md` for research.
