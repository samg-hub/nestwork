// Nestwork — Pages advanced-mode worker.
// /ws?room=CODE goes to that room's OfficeRoom Durable Object (hosted by
// the hamneshin-room Worker, bound as ROOM in deployment_configs); each
// code gets its own DO via idFromName(code). No room param = "main".
// /api/turn?room=CODE goes to the same DO, which issues short-lived
// Cloudflare TURN credentials only to joined room members presenting
// their join token (Authorization: Bearer), and only if
// TURN_KEY_ID/TURN_KEY_API_TOKEN are set as secrets on the room worker;
// anonymous callers get 401, unconfigured TURN answers {configured:false}.
// Everything else is served from the static assets in dist.
const ROOM_RE = /^[a-z0-9-]{3,24}$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/ws" || url.pathname === "/api/turn" || url.pathname.startsWith("/api/music/") || url.pathname === "/api/map" || url.pathname.startsWith("/api/edit-map/")) {
      const room = "main"; // one shared room: legacy ?room= codes land here too
      if (!env.ROOM) {
        if (url.pathname === "/api/turn") {
          // No room binding: TURN simply is not configured; clients stay STUN-only.
          return Response.json({ configured: false }, { headers: { "Cache-Control": "no-store" } });
        }
        return new Response("room binding missing", { status: 503 });
      }
      const id = env.ROOM.idFromName(room);
      const stub = env.ROOM.get(id);
      return stub.fetch(request);
    }
    if (env.ASSETS) {
      if (url.pathname === "/edit-map") {
        const page = new URL(request.url);
        page.pathname = "/map-editor";
        return env.ASSETS.fetch(new Request(page, request));
      }
      return env.ASSETS.fetch(request);
    }
    return new Response("not found", { status: 404 });
  },
};
