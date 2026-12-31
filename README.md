# Nestwork - Virtual Office in Blood

A playful 2D multiplayer virtual office with proximity voice and video, an
independent reimagining of the Gather idea. Join with just a name, pick and
customize your avatar, and walk a 64x44 office: lobby, open workspace, meeting
room, focus rooms, cafe, library, game room, terrace, lounge and a private
collaboration studio.

**Live:** https://hamneshin-office.pages.dev

![Nestwork lobby](https://hamneshin-office.pages.dev/screenshots/lobby.jpg)

## Gallery

| Terrace and pond | Avatar customizer |
| --- | --- |
| ![Terrace and pond](https://hamneshin-office.pages.dev/screenshots/terrace.jpg) | ![Avatar customizer](https://hamneshin-office.pages.dev/screenshots/avatar-customizer.jpg) |
| **Library** | **Game room** |
| ![Library](https://hamneshin-office.pages.dev/screenshots/library.jpg) | ![Game room](https://hamneshin-office.pages.dev/screenshots/game-room.jpg) |
| **Cafe** | **Meeting room** |
| ![Cafe](https://hamneshin-office.pages.dev/screenshots/cafe.jpg) | ![Meeting room](https://hamneshin-office.pages.dev/screenshots/meeting-room.jpg) |

## Highlights

- Name-only login, optional job title, private offices with invite links
- Customizable avatars (skin, hair, outfits, accessories), sit, wave, dance
- Real multiplayer on Cloudflare Durable Objects, one room per office code
- Proximity voice/video with spatial stereo audio, screen sharing, spotlight
- Chat for everyone / nearby / private, replies, reactions, mentions, voice notes
- Collaboration: whiteboard, task board, pomodoro, live poll, meeting notes, calendar
- Games: tic-tac-toe and Connect Four, procedural music corner, fountain wishes
- Day / dusk / night lighting, ambient particles, click-to-move pathfinding
- English-only LTR interface, search (Ctrl+K), keyboard shortcuts, guided tour
- Mobile touch joystick, adaptive quality, `?perf=1` performance overlay
- 50 UX improvements: one-tap rejoin, quick travel, typing indicator, mic test,
  push-to-talk, swipe gestures, toast queue, session recap (see `UX-50.md`)

## Architecture (Blood brain, GPU painter)

- `main.blood` -> WebAssembly: movement, collision, zones, proximity, BFS
  pathfinding, sitting, spatial audio math, game win logic; 57 Blood tests.
- `web/gl/` WebGL2 renderer with a procedural atlas (111 sprites), Y sorting,
  soft shadows, day-cycle lighting and ambient particles.
- `web/app.js` + `web/modules/` + `net.js` + `rtc.js`: English UI, WebSocket
  presence/chat/signaling, WebRTC mesh with nearby teammates only.
- `worker/room-worker.js`: Durable Object room on Cloudflare; Pages
  `_worker.js` routes `/ws?room=CODE` to it. No permanent personal data stored.

Voice/video uses Cloudflare Realtime TURN when the operator sets
`TURN_KEY_ID` + `TURN_KEY_API_TOKEN` as secrets on the room Worker (first
1,000 GB/month free, then $0.05/GB). Short-lived (2h) TURN credentials are
issued by `GET /api/turn` only to joined room members presenting the
join token from their welcome message; anonymous and cross-site requests
are rejected and issuance is rate-limited. Without those secrets the
endpoint answers `{configured:false}`, clients stay STUN-only, and some
hard NAT networks may fail to connect voice/video (chat and movement
still work). Users can also supply their own TURN config in
`localStorage["hamneshin-turn"]`. The mesh targets small nearby groups
(up to 8 connections).

## Build and test

```sh
~/.blood/bin/blood test && ~/.blood/bin/blood check && ~/.blood/bin/blood lint
./build-web.sh                 # web/dist + hamneshin.wasm
node tools/local-server.mjs    # local server on http://127.0.0.1:8791
node tools/qa2.mjs             # automated two-user QA + screenshots in work/qa2
node tools/load-test.mjs       # 30 simulated clients against the local server
node tools/abuse-test.mjs      # anti-abuse protocol tests (local only)
node tools/visual-qa.mjs       # before/after screenshots
```

See `IMPROVEMENTS-150.md` for the 150 verified improvements over v1 and
`UX-50.md` for the 50 UX improvements (entry, navigation, chat, voice/video,
collaboration, mobile, accessibility, feedback, settings, presence),
`RESEARCH.md` for the original research notes.

## Deploy

The live site runs on Cloudflare Pages with `worker/room-worker.js` as a
Durable Object room backend and `web/_worker.js` routing `/ws?room=CODE` to
it. Build with `./build-web.sh`, then publish `web/dist/` to Pages and deploy
the room worker with your own Cloudflare account.
