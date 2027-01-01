#!/bin/sh
# Build Hamneshin for the web: compile the Blood core to WebAssembly and
# assemble web/dist for Cloudflare Pages. Front-end files are copied only
# when present, so this also works before they exist.
set -eu
cd "$(dirname "$0")"
BLOOD="${BLOOD:-$HOME/.blood/bin/blood}"

mkdir -p web/blood web/dist
# The web package mirrors the core source without native link settings;
# keep it in sync on every build.
cp main.blood web/blood/main.blood
(cd web/blood && "$BLOOD" build hamneshin --target wasm32-unknown-unknown --emit cdylib --opt 3 -o ../dist/hamneshin.wasm)

for f in web/index.html web/map-editor.html web/style.css web/_worker.js; do
    if [ -f "$f" ]; then
        cp "$f" web/dist/
    fi
done
for f in web/*.js; do
    if [ -f "$f" ]; then
        cp "$f" web/dist/
    fi
done
if [ -d web/gl ]; then
    rm -rf web/dist/gl
    cp -r web/gl web/dist/gl
fi
if [ -d web/modules ]; then
    rm -rf web/dist/modules
    cp -r web/modules web/dist/modules
fi
if [ -d web/screenshots ]; then
    rm -rf web/dist/screenshots
    cp -r web/screenshots web/dist/screenshots
fi
echo "web build ok: web/dist/hamneshin.wasm ($(wc -c < web/dist/hamneshin.wasm) bytes)"
