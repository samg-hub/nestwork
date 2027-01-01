#!/usr/bin/env python3
"""Deploy Nestwork to Cloudflare.

Steps:
  1. Upload Worker "hamneshin-room" (OfficeRoom Durable Object class,
     sqlite migration v1; retries without migrations on tag-precondition
     error 10079, i.e. the migration was already applied).
  2. Create/find Pages project "hamneshin-office".
  3. PATCH deployment_configs (production + preview) preserving existing
     settings and setting the ROOM durable-object binding to
     OfficeRoom in script hamneshin-room.
  4. Direct-upload web/dist (including _worker.js) and create a deployment.

Uses the already-connected custom Cloudflare connector credential flow
(dynamic_credentials, same pattern as Drop World); no token is read,
printed, or stored here.
"""
import base64
import copy
import json
import mimetypes
import os
import subprocess
import sys
import urllib.error
import urllib.request

sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
from dynamic_credentials import add_surrogate_to_request, read_json_response

ACCOUNT = "dba9657f762f0db6cda298d7b084b545"
HERE = os.path.dirname(os.path.abspath(__file__))
DIST = os.path.join(HERE, "..", "web", "dist")
ROOM_WORKER = os.path.join(HERE, "..", "worker", "room-worker.js")
API = "https://api.cloudflare.com/client/v4"
WORKER_NAME = "hamneshin-room"
PAGES_PROJECT = "hamneshin-office"
COMPATIBILITY_DATE = "2025-06-01"
MIME = {
    ".wasm": "application/wasm",
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".webp": "image/webp",
    ".webmanifest": "application/manifest+json",
    ".woff2": "font/woff2",
}


def call(method, path, body=None, jwt=None, form=None, ctype=None):
    """Cloudflare API call; returns parsed JSON (also on HTTP errors so
    callers can inspect error codes), or None if unparseable. Never prints
    credentials or request bodies."""
    data = form
    headers = {}
    if body is not None:
        data = json.dumps(body).encode()
        headers["Content-Type"] = "application/json"
    if ctype:
        headers["Content-Type"] = ctype
    req = urllib.request.Request(API + path, data=data, method=method, headers=headers)
    if jwt:
        req.add_header("Authorization", f"Bearer {jwt}")
    else:
        add_surrogate_to_request(req, "custom.cloudflare",
                                 allowed_hosts=["api.cloudflare.com"])
    try:
        with urllib.request.urlopen(req, timeout=180) as r:
            return read_json_response(r)
    except urllib.error.HTTPError as e:
        raw = e.read().decode(errors="replace")
        print(method, path, "HTTP", e.code, raw[:1200])
        try:
            return json.loads(raw)
        except ValueError:
            return None


def error_codes(resp):
    return [err.get("code") for err in (resp or {}).get("errors") or []]


def multipart(parts):
    """parts: list of (name, filename_or_None, content_type, bytes)."""
    boundary = "----hamneshinboundary7f3a"
    form = b""
    for name, filename, ctype, data in parts:
        disp = f'form-data; name="{name}"'
        if filename:
            disp += f'; filename="{filename}"'
        form += (f"--{boundary}\r\nContent-Disposition: {disp}\r\n"
                 f"Content-Type: {ctype}\r\n\r\n").encode()
        form += data + b"\r\n"
    form += f"--{boundary}--\r\n".encode()
    return form, f"multipart/form-data; boundary={boundary}"


def upload_room_worker():
    with open(ROOM_WORKER, "rb") as f:
        module = f.read()
    metadata = {
        "main_module": "room-worker.js",
        "compatibility_date": COMPATIBILITY_DATE,
        "bindings": [
            {
                "type": "durable_object_namespace",
                "name": "ROOM",
                "class_name": "OfficeRoom",
            },
            {
                # Personal music libraries (R2 is not enabled on the
                # account; KV values hold up to 25 MB, tracks cap at 15 MB).
                "type": "kv_namespace",
                "name": "MUSIC_KV",
                "namespace_id": "478ad9d86892459e842f2dd8f71bec04",
            },
        ],
        # Preserve Worker secrets (TURN_KEY_ID/TURN_KEY_API_TOKEN) across
        # code-only uploads; values are never read or printed here.
        "keep_bindings": ["secret_text"],
        "migrations": {
            "new_tag": "v1",
            "steps": [{"new_sqlite_classes": ["OfficeRoom"]}],
        },
    }
    for attempt in (1, 2):
        form, ctype = multipart([
            ("metadata", None, "application/json",
             json.dumps(metadata).encode()),
            ("room-worker.js", "room-worker.js",
             "application/javascript+module", module),
        ])
        resp = call("PUT", f"/accounts/{ACCOUNT}/workers/scripts/{WORKER_NAME}",
                    form=form, ctype=ctype)
        if resp and resp.get("success"):
            print("worker uploaded", WORKER_NAME,
                  "(with migrations)" if attempt == 1 else "(without migrations)")
            return True
        if attempt == 1 and 10079 in error_codes(resp):
            # Migration tag precondition: v1 already applied; retry as-is.
            print("migration already applied (10079), retrying without migrations")
            metadata.pop("migrations", None)
            continue
        print("worker upload failed", error_codes(resp))
        return False
    return False


def ensure_project(name):
    chk = call("GET", f"/accounts/{ACCOUNT}/pages/projects/{name}")
    if chk and chk.get("success"):
        print("project exists", name, chk["result"].get("subdomain"))
        return chk["result"]
    res = call("POST", f"/accounts/{ACCOUNT}/pages/projects",
               {"name": name, "production_branch": "main"})
    if res and res.get("success"):
        print("created", name, res["result"].get("subdomain"))
        return res["result"]
    return None


def patch_deployment_configs(project):
    # Re-GET so we preserve the project's current structure/settings.
    chk = call("GET", f"/accounts/{ACCOUNT}/pages/projects/{project}")
    if not chk or not chk.get("success"):
        print("could not GET project for deployment_configs")
        return False
    configs = copy.deepcopy(chk["result"].get("deployment_configs") or {})
    # Pages API shape (verified live): durable_object_namespaces is a map
    # of binding name -> {namespace_id}; the array form is silently dropped.
    ns = call("GET", f"/accounts/{ACCOUNT}/workers/durable_objects/namespaces")
    namespace_id = None
    for item in (ns or {}).get("result") or []:
        if item.get("script") == WORKER_NAME and item.get("class") == "OfficeRoom":
            namespace_id = item.get("id")
    if not namespace_id:
        print("OfficeRoom namespace not found; is the room worker uploaded?")
        return False
    for env in ("production", "preview"):
        cfg = configs.get(env)
        if not isinstance(cfg, dict):
            cfg = {}
            configs[env] = cfg
        cfg.pop("durable_object_bindings", None)
        cfg["durable_object_namespaces"] = {"ROOM": {"namespace_id": namespace_id}}
        cfg.setdefault("compatibility_date", COMPATIBILITY_DATE)
    resp = call("PATCH", f"/accounts/{ACCOUNT}/pages/projects/{project}",
                {"deployment_configs": configs})
    if resp and resp.get("success"):
        print("deployment_configs patched (ROOM -> OfficeRoom in", WORKER_NAME + ")")
        return True
    print("deployment_configs PATCH failed", error_codes(resp))
    return False


def upload_dist(project):
    if not os.path.isdir(DIST):
        sys.exit(f"dist not found: {DIST} (run build-web.sh first)")
    if not os.path.isfile(os.path.join(DIST, "_worker.js")):
        sys.exit("dist/_worker.js missing (build-web.sh must copy web/_worker.js)")

    files = []
    for root, _, names in os.walk(DIST):
        for n in names:
            full = os.path.join(root, n)
            files.append(("/" + os.path.relpath(full, DIST), full))
    files.sort()
    # Pages asset hashes: blake3(base64(contents) + extension)[:32],
    # computed by the repo-local tools/hash.mjs (no external tooling).
    hashes = json.loads(subprocess.check_output(
        ["node", os.path.join(HERE, "hash.mjs"), DIST]))
    manifest = {rel: hashes[rel] for rel, _ in files}
    print("manifest", manifest)

    tok = call("GET", f"/accounts/{ACCOUNT}/pages/projects/{project}/upload-token")
    if not tok or not tok.get("success"):
        sys.exit("could not get upload token")
    jwt = tok["result"]["jwt"]  # never printed/stored
    missing = call("POST", "/pages/assets/check-missing",
                   {"hashes": list(manifest.values())}, jwt=jwt)
    need = set((missing or {}).get("result") or manifest.values())
    payload = []
    for rel, full in files:
        if manifest[rel] not in need:
            continue
        ext = os.path.splitext(full)[1]
        with open(full, "rb") as f:
            content = f.read()
        payload.append({
            "key": manifest[rel],
            "value": base64.b64encode(content).decode(),
            "metadata": {"contentType": MIME.get(ext)
                         or mimetypes.guess_type(full)[0]
                         or "application/octet-stream"},
            "base64": True,
        })
    if payload:
        up = call("POST", "/pages/assets/upload", payload, jwt=jwt)
        print("assets uploaded", len(payload),
              "ok" if up and up.get("success") else error_codes(up))
        if not up or not up.get("success"):
            sys.exit("asset upload failed")
    call("POST", "/pages/assets/upsert-hashes",
         {"hashes": list(manifest.values())}, jwt=jwt)

    # Pages advanced mode: _worker.js must ALSO be a separate form part in
    # the deployment request, otherwise it is just a static asset and /ws
    # falls back to index.html (verified live 2026-12-31).
    with open(os.path.join(DIST, "_worker.js"), "rb") as f:
        worker_js = f.read()
    form, ctype = multipart([
        ("manifest", None, "application/json", json.dumps(manifest).encode()),
        ("branch", None, "text/plain", b"main"),
        ("_worker.js", "_worker.js", "application/javascript", worker_js),
    ])
    dep = call("POST",
               f"/accounts/{ACCOUNT}/pages/projects/{project}/deployments",
               form=form, ctype=ctype)
    if not dep or not dep.get("success"):
        sys.exit("deploy failed")
    print("DEPLOYED", dep["result"].get("url"))
    print("PRODUCTION", f"https://{project}.pages.dev")


def main():
    if not upload_room_worker():
        sys.exit("room worker upload failed")
    if not ensure_project(PAGES_PROJECT):
        sys.exit("could not create/find Pages project")
    if not patch_deployment_configs(PAGES_PROJECT):
        sys.exit("deployment_configs patch failed")
    upload_dist(PAGES_PROJECT)


if __name__ == "__main__":
    main()
