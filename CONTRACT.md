# Nestwork shared contract (v1, superseded by CONTRACT-V2.md)

Product: Nestwork, an independent virtual office. No Gather assets are copied.
Project: ~/workspace/projects/gather-blood/ - do not touch Drop World.

Architecture: Blood (Wasm) brain for movement/collision/zones/proximity/
interaction; WebGL2 painter with batched quads and a procedural atlas; DOM
for names/chat/video; WebSocket for presence/movement/chat/signaling;
WebRTC mesh for proximity voice/video with public STUN, no TURN by default.
Backend: separate Worker (Durable Object class) plus Pages `_worker.js`
routing /ws to the DO. v1 had one public room "main", a 48x32 map, 8 zones,
8 fixed avatars and 16 Blood tests. See CONTRACT-V2.md for the current
64x44 map, 14 zones, private offices and the full v2 protocol.
