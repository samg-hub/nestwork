# Nestwork v2 upgrade contract - beyond Gather

Project: ~/workspace/projects/gather-blood/ - do not touch Drop World, do not
push to GitHub. Independent Nestwork identity; no Gather assets copied.
Login stays name-only. English-only, LTR, zero Persian/Arabic characters in
source, comments, UI, docs and screenshots (user-typed chat excepted).
Each agent writes only its owned files; front-end modules inject their own
styles. After work: `node --check` (or Blood tests) and a short report.

## v1 baseline
48x32 map, 8 zones, 8 fixed avatars, 16 Blood tests, 230KB dist bundle,
51KB wasm, two-user QA 19/21 (ICE unprovable in the sandbox due to UDP),
headless software FPS 12, one public room, 60-user cap.

## v2 map (locked) - 64x44 tiles, origin top-left
Spawn lobby (12, 38) facing north. Proximity radius 5. Private/focus rules
as v1. Zones (id, name, x, y, w, h, private):
0 Lobby (1,29,24,14,0) | 1 Meeting room (49,1,14,11,1) | 2 Cafe (37,13,12,14,0)
3 Focus A (1,1,6,7,1) | 4 Focus B (8,1,6,7,1) | 5 Open workspace (30,1,18,11,0)
6 Cafe nook (41,21,8,6,1) | 7 Hallway (rest,0) | 8 Library (15,1,14,11,0)
9 Game room (1,13,14,15,0) | 10 Terrace (26,29,22,14,0) | 11 Studio (49,13,14,14,1)
12 Focus C (49,29,14,14,1) | 13 Lounge (16,13,20,14,0)
Overlapping zones: smallest area wins. Walls around private zones with
2-tile doorways. Object types 0..34, interact ids 1..13 (whiteboard, notice,
coffee, meeting table, TV, games, music, tasks, poll, timer, notes, fountain,
calendar).

## Blood v2 (agent 4: main.blood, package.blood, web/blood/package.blood)
All v1 exports kept, plus office_set_target/clear_target (BFS pathfinding),
office_sit, office_spatial (volume/pan), office_scene2 (24-float header,
32 peers x 14), office_set_peer2, office_ttt_winner, office_c4_winner
(three u32 words: cells 0..15/16..31/32..41, 2 bits each). At least 40 tests.

## Renderer (agent 1 renderer.js, agent 2 atlas.js, agent 3 avatar.js)
createRenderer(canvas) -> {resize, draw(view), project, unproject, setZoom,
destroy}. view adds dayPhase 0|1|2, zoom, follow, quality, target; me/peers
add look, sitting, emote, speaking, title. Avatar look =
{skin 0..5, hairStyle 0..5, hairColor 0..7, body 0..9, accessory 0..4}.

## Protocol v2 (agent 5: worker, _worker, local-server, deploy)
All v1 messages kept, plus: rooms via /ws?room=CODE (^[a-z0-9-]{3,24}$,
default main, separate DO per code); join {name, avatar, look, title};
sync {channel, data} for tasks/poll/timer/calendar/notes/board2/game/music/
locks with last-state memory and welcome.sync (16KB cap, 4/s); knock, emote,
sit, look relays; voice base64 (300KB cap, 1/3s); chat mid/replyTo and
chat-react; ping/pong echoing client ts; 64x44 movement clamp; strict rate
limits, abuse counter disconnecting after 50 bad messages, 60 users/room,
no permanent personal data.

## Front-end modules (coordinator: app.js, index.html, style.css, build-web.sh)
Each module exports init(ctx) and injects its own styles. ctx provides
{S, net, rtc, $, toast, t, lang, on, emit, me, peers, nearIds, teleport,
goTo, follow, openPanel, addDockButton, sendChat, react, emote, look,
onLookChange(look, title), settings}. Events: join, peer-join, peer-leave,
chat, sync, zone, interact, tick, settings-change.
Agent ownership: 6 rtc.js, 7 i18n/settings, 8 chat-plus, 9 collab, 10 games,
11 a11y, 12 net.js + perf, 13 abuse-test, 14 qa2 + load-test, 15 visual-qa.
Conversion agents 16-23 made every file English-only after Amir's order.
