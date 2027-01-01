<p align="center">
  <img src="https://hamneshin-office.pages.dev/assets/readme-banner.png" alt="Nestwork — Virtual Office" width="100%">
</p>

<p align="center">
  <a href="https://hamneshin-office.pages.dev"><b>▶ Open the live office</b></a> ·
  <a href="https://hamneshin-office.pages.dev/edit-map">Map editor</a> ·
  <a href="#controls">Controls</a> ·
  <a href="#local-development">Local development</a>
</p>

<p align="center">
  <img alt="Blood" src="https://img.shields.io/badge/Blood-Wasm-7c3aed">
  <img alt="WebGL2" src="https://img.shields.io/badge/renderer-WebGL2-0e7490">
  <img alt="Cloudflare" src="https://img.shields.io/badge/Cloudflare-Pages%20%2B%20Durable%20Objects-f38020">
  <img alt="English only" src="https://img.shields.io/badge/UI-English%20only-14604a">
  <img alt="Tests" src="https://img.shields.io/badge/tests-Blood%2058%2F58%20%C2%B7%20games%20506%2F506-2f9e63">
</p>

**Nestwork** is a playful 2D multiplayer virtual office with proximity voice and
video — an independent reimagining of the Gather idea. Join with just a name and walk a 64×50 office (customize your avatar
inside, from Tools → Customize; your look is saved for next time): a luxury garden-atrium
lobby, open workspace, meeting room, focus rooms, café, library, game room,
terrace with a koi pond, lounge and a private collaboration studio.

**Everyone joins one single shared room.** There are no user-created private
rooms or room codes — open the link, type your name, and you are in the office
with everybody else.

| | |
|---|---|
| **Live office** | https://hamneshin-office.pages.dev |
| **Map editor** | https://hamneshin-office.pages.dev/edit-map (password-protected) |
| **Repository** | https://github.com/samg-hub/nestwork |

## Screenshots

| Lobby | Café |
|---|---|
| ![Lobby](https://hamneshin-office.pages.dev/screenshots/lobby.jpg) | ![Café](https://hamneshin-office.pages.dev/screenshots/cafe.jpg) |
| **Library** | **Terrace and koi pond** |
| ![Library](https://hamneshin-office.pages.dev/screenshots/library.jpg) | ![Terrace](https://hamneshin-office.pages.dev/screenshots/terrace.jpg) |
| **Game room** | **Avatar customizer** |
| ![Game room](https://hamneshin-office.pages.dev/screenshots/game-room.jpg) | ![Avatar customizer](https://hamneshin-office.pages.dev/screenshots/avatar-customizer.jpg) |
| **Ludo** | **Backgammon (mobile)** |
| ![Ludo](https://hamneshin-office.pages.dev/screenshots/ludo.jpg) | ![Backgammon](https://hamneshin-office.pages.dev/screenshots/backgammon.jpg) |
| **Map editor — every component with its real in-game picture** | **Loading screen** |
| ![Map editor](https://hamneshin-office.pages.dev/screenshots/map-editor.jpg) | ![Loading](https://hamneshin-office.pages.dev/screenshots/loading.jpg) |
| **Entry (mobile)** | **In the office** |
| ![Entry](https://hamneshin-office.pages.dev/screenshots/entry-mobile.jpg) | ![Office](https://hamneshin-office.pages.dev/screenshots/office.jpg) |

## Features

### One shared office
- Name-only login with an optional job title; one shared room for everyone,
  old room codes and links are forced into the main room.
- Real multiplayer on Cloudflare Durable Objects with delta movement traffic,
  reconnect and session recovery, and anti-abuse limits.
- Day / dusk / night lighting with coherent window light, lamp glow, an
  animated fireplace and wall clocks that show real local time.
- Every room is reachable through wide openings; floors run flush to the
  walls, rugs never cross thresholds, and furniture never blocks a corridor.
  Automated audits prove all 91 room pairs connect with real player radius.

### Proximity voice and video
- Voice and video connect automatically with nearby teammates — closer means
  louder, with spatial stereo. Meeting, focus and studio rooms are private:
  outside voices stay out, and you can knock from the people list.
- **Hold `V` to talk: microphone only, never camera.** Releasing `V`
  disconnects the microphone and never touches a separately enabled camera.
  `C` toggles the camera.
- Mic and camera stay off until you enable them. Device picker, spotlight,
  screen sharing and quality tiers are built in. Cloudflare TURN is enabled
  for connections across networks.

### Chat and collaboration
- Chat for everyone, nearby-only chat, and private messages, with replies,
  reactions, mentions, voice notes and per-tab drafts. The chat is a compact
  bottom sheet; on mobile the typing area stays above the bottom bar and
  keyboard.
- Shared whiteboard, notice board, task board, pomodoro, polls, meeting
  notes and a calendar, plus `Ctrl+K` search over people, rooms and objects.
- Presence status (available / focused / busy), find / follow / knock / wave,
  and a guided first-minute tour.

### Characters
- Deep customization: skin tones, hairstyles and colors, outfits with
  colorways, accessories plus a stackable extra layer, facial hair,
  expressions, blush and freckles, and eye color.
- Animated preview (idle / walk / dance / wave / sit / work), preset looks,
  saved-look slots, undo and copyable look codes. Appearance syncs to
  everyone in the office.
- Sit on any of the 115 seats — direction is derived from the nearest desk,
  counter or fireplace, and legs always land in front of the chair.

### Games
- **Ludo** for 2–4 players online: table lobby, sit or spectate, bots fill
  empty seats, animated dice, roll a 6 to enter, captures, safe squares,
  home column, exact finish, extra turns and final ranking with rematch.
  Solo play with one to three bots works too.
- **Backgammon** for two players: 24 points, doubles as four moves, hitting
  blots, bar entry, bearing off, win / gammon / backgammon scoring, live pip
  count, undo within a turn, board flip and a strong bot.
- Tic-tac-toe, Connect Four, fountain wishes and a music corner.

### A living office
- **Grandma Rose** wanders the office on real map paths — sweeping the lobby,
  café and game room, dusting shelves and desks, and resting by the pond.
  She never walks through walls and her broom stays on the floor.
- **Seven koi** swim in the terrace pond with smooth turning paths, tail
  wiggle and surface ripples. A **Feed** button appears near the pond:
  scatter pellets and every fish swims over to you — visible to everyone.
- **Private music library:** each person uploads music to their own profile
  and plays it to the whole hall. Others hear the music and see only the
  playing title, never your list. The library is tied to your browser/device.

### Map editor
A password-protected visual editor lives at
[`/edit-map`](https://hamneshin-office.pages.dev/edit-map):

- Every one of the ~380 map components is shown with its **real in-game
  picture** — the editor and the game share one art module, so what you see
  is exactly what players get.
- Select, drag, resize, rotate, flip, duplicate and delete components; add
  from a palette of 34 component types with real thumbnails.
- Edit properties (type, position, size, color, collision, interaction),
  search and layer lists, undo/redo, zoom/pan with pinch, and grid snap.
- **Save draft** privately, then **Publish to live map**: the published map
  is stored server-side and one authoritative map drives rendering, seats,
  collision, interactions and pathfinding for every player. A walkability
  warning appears before publishing if a room would become sealed.
- Revert to the default map, and JSON export/import.

## Controls

| Action | Desktop | Mobile |
|---|---|---|
| Walk | `W A S D` or arrow keys, or click to walk there | Joystick or tap |
| Run | `Shift` | Push the joystick further |
| Zoom | Scroll, or the zoom pill at the top | Pinch, or the zoom pill |
| Interact | `E` | Tap the prompt |
| Sit / stand | `X` | Sit button |
| Push-to-talk (mic only) | Hold `V` | Mic button |
| Camera | `C` | Camera button |
| Chat | `Enter` | Chat button |
| Search | `Ctrl+K` | Tools → Search |
| Wave / dance | `F` / `G` | React menu |
| Close panels | `Esc` | Tap outside |

## Architecture

Blood is the brain, the GPU is the painter:

```
┌──────────────────────────── browser ────────────────────────────┐
│  Blood core (Wasm)          WebGL2 renderer      DOM UI         │
│  movement · collision       procedural atlas     chat · panels  │
│  seats · pathfinding   ──▶  rooms · furniture ──▶ games · music │
│  proximity · zones          avatars · lighting   editor        │
└──────────────┬──────────────────────┬───────────────────────────┘
               │ WebSocket            │ WebRTC (proximity AV)
        Cloudflare Worker +     Cloudflare TURN
        Durable Object (room)   (media relay)
```

- **`main.blood`** — the whole simulation core in
  [Blood](https://github.com/anomalyco/blood), compiled to WebAssembly:
  movement, collision, seat logic, BFS click-to-move pathfinding, private
  zones, proximity and spatial-audio math. It shades no pixels.
- **`web/gl/`** — WebGL2 renderer with a fully procedural sprite atlas
  (161 sprites, no image assets for the office itself), shared with the map
  editor through `web/gl/map-art.js` so editor and game art cannot drift.
- **`web/modules/`** — UI and feature modules: chat, collaboration, games
  (Ludo, backgammon), avatar customizer, music, Grandma, accessibility.
- **`worker/room-worker.js`** — Cloudflare Worker + Durable Object holding
  the single shared room: presence, movement deltas, chat, game tables,
  published map storage and the editor's server-side password/session.
- **Loading screen** — fullscreen garden-atrium scene with real progress
  tied to actual load stages (renderer, Blood core, furniture, connection,
  join), error/retry state and reduced-motion support. It never delays the
  game artificially.

## Project structure

```
main.blood            Blood simulation core (source of truth)
package.blood         Blood package manifest
web/
  index.html          entry, loading screen, office shell
  style.css           UI styles
  app.js  net.js  rtc.js
  gl/                 WebGL2 renderer + procedural atlas + shared map art
  modules/            chat, games, customizer, music, Grandma, a11y…
  map-editor.html     /edit-map editor page
  edit-map.js         editor logic
  assets/             logo, favicon, app icons, OG image
  screenshots/        README screenshots (served by the live site)
  loader-*.webp       loading-screen backgrounds
worker/room-worker.js Cloudflare Worker + Durable Object
tools/                build, deploy and QA scripts
docs/                 improvement waves (300 / 400 / simplify-10 / art)
build-web.sh          compile Blood → Wasm, assemble web/dist
```

## Local development

Prerequisites: the Blood toolchain (`~/.blood/bin/blood`), Node.js, and
Python 3 for deployment.

```sh
# Build: compile the Blood core to Wasm and assemble web/dist
./build-web.sh

# Run locally (serves web/dist with the room API stubbed for QA)
PORT=8825 node tools/local-server.mjs
# → http://127.0.0.1:8825
```

### Tests

```sh
~/.blood/bin/blood test          # Blood core tests (58)
node tools/games-test.mjs        # Ludo + backgammon rules (506)
node tools/qa-corridors.mjs      # doors, room pairs, rugs, Grandma route
node tools/qa-publish-map.mjs    # editor publish → seats/collision regression
node tools/qa-logo.mjs           # logo assets + loading/entry/top bar
node tools/qa-loader.mjs         # loading screen states
node tools/qa-english-only.mjs   # zero non-English UI strings
```

### Deploy

```sh
./build-web.sh
python3 tools/deploy.py   # Worker + Durable Object + Pages direct upload
```

Deployment targets the Cloudflare Pages project `hamneshin-office` and the
Worker `hamneshin-room`. The published map stored server-side is preserved
across deploys.

## Improvement history

Nestwork was built in counted, screenshot-verified waves:

- [300 improvements](docs/IMPROVEMENTS-300.md) — rooms, lighting, Ludo and
  backgammon, UI/UX, character customization, QA.
- [Improvements 301–400](docs/IMPROVEMENTS-400.md) — art, avatars, UI,
  games, chat/AV/entry.
- [Art wave](docs/ART-WAVE.md) — every graphical component redrawn with
  before/after sheets, plus bundle optimization.
- [Simplify-10](docs/SIMPLIFY-10.md) — ten UX simplification steps with
  before/after screenshots.

## Performance and size (honest numbers)

- Game payload is about **2.1 MB** after JS minification (README screenshots
  and logo/OG assets are extra and load only when referenced); the Blood
  Wasm core is about **111 KB**. The office art is procedural code, not
  image files; the only photographic assets are the two loading-screen
  backgrounds (~133 KB portrait / ~205 KB landscape, only one downloads).
- Headless software-GL frame rates are not representative of a real phone
  GPU; the renderer's per-frame cost is measured in QA, but real-device FPS
  still needs confirmation on physical hardware.

## Limitations

- Real two-device / two-network proximity audio-video still needs a physical
  device test; signaling, track arrival and TURN configuration are verified,
  but media transport cannot be proven from the development sandbox (UDP is
  blocked there).
- Real-phone frame rate, touch feel and browser audio are not yet confirmed
  on physical devices.
- The music library is tied to one browser/device: clearing site data or
  switching device loses access to your list.
- Entry is name-only by design; the map editor is the only password-gated
  surface.

## Credits

- Built with [Blood](https://github.com/anomalyco/blood) (brain) and WebGL2
  (painter), hosted on Cloudflare Pages + Workers + Durable Objects.
- An independent project, inspired by the virtual-office idea; no third-party
  game assets are used — all office art is procedural.

## License / status

No license has been declared for this repository yet; all rights reserved by
the owner until one is added. The project is actively developed and deployed
at the live link above.
