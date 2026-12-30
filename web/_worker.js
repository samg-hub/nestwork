// Nestwork — Pages advanced-mode worker.
// /ws?room=CODE goes to that room's OfficeRoom Durable Object (hosted by
// the hamneshin-room Worker, bound as ROOM in deployment_configs); each
// code gets its own DO via idFromName(code). No room param = "main".
// Everything else is served from the static assets in dist.
const ROOM_RE = /^[a-z0-9-]{3,24}$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/ws") {
      const raw = url.searchParams.get("room");
      const room = raw === null ? "main" : raw;
      if (!ROOM_RE.test(room)) {
        return Response.json({ ok: false, error: "invalid room" }, { status: 400 });
      }
      if (!env.ROOM) {
        return new Response("room binding missing", { status: 503 });
      }
      const id = env.ROOM.idFromName(room);
      const stub = env.ROOM.get(id);
      return stub.fetch(request);
    }
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return new Response("not found", { status: 404 });
  },
};
