# Research: a Gather-like virtual office in Blood - Nestwork

Request: rewrite the Gather virtual office idea in Blood, name-only login,
real multiplayer with proximity voice and video, then upgrade it far beyond
the original with exactly 150 distinct verified improvements, English-only.

## Gather features that inspired the build

- 2D pixel office, customizable avatars, walking and collision
- Proximity audio/video that connects when avatars are close
- Private areas where everyone inside hears each other and outsiders do not
- Presence status, follow/locate, reactions, screen sharing
- Text chat: nearby, everyone, private; people list
- Interactive objects: whiteboard, documents, games

Nestwork implements all of the above plus private offices with invite links,
spatial stereo audio, collaboration tools (tasks, pomodoro, polls, notes,
calendar), in-office multiplayer games, a music corner, day/dusk/night
lighting, click-to-move pathfinding, search, and an accessibility layer.
Deliberately not built: map editor, third-party integrations, recording and
AI meeting notes, permanent personal desks (login is name-only and no
permanent personal data is stored).

## Lesson from Drop World: Blood brain, GPU painter

Per-pixel software rendering in Wasm cost 50-95 ms/frame on phones. Nestwork
uses the proven pattern: Blood simulates (movement, collision, zones,
proximity, pathfinding, spatial audio, game logic) and hands a scene buffer
to WebGL2, which paints with batched quads and a procedural atlas. DOM draws
names, chat and panels.

Blood installed: 0.0.28. The export/handle/scene pattern comes from Drop World.

## Architecture

- `main.blood` -> WebAssembly core with 50 tests.
- Browser: WebGL2 renderer, English LTR DOM UI, WebSocket for presence,
  movement, chat and signaling, WebRTC mesh for nearby voice/video with
  public STUN and distance-based spatial audio. Media is optional.
- Cloudflare: Pages for assets plus a Worker with a Durable Object per office
  code. No permanent storage; rate limits, abuse counter, 60-user room cap.

Honest WebRTC limitation: without TURN, symmetric NAT or UDP-blocking
networks may not connect media. ICE restart and reconnect help but cannot
guarantee it. Users may provide their own TURN configuration.
