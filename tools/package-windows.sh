#!/usr/bin/env bash
# Build a Windows folder: the static app, a launcher, and a short readme.
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root/src-app"
npm run build
stage="$(mktemp -d)"
cp -a dist/. "$stage/"
cp "$root/tools/windows/start-field-helper.bat" "$stage/"
cp "$root/tools/windows/start-field-helper.ps1" "$stage/"
cp "$root/tools/windows/README.txt" "$stage/"
out="$root/dist-windows/foreman-field-helper-windows.zip"
mkdir -p "$(dirname "$out")"
rm -f "$out"
(cd "$stage" && zip -qr "$out" .)
rm -rf "$stage"
bytes="$(wc -c < "$out" | tr -d ' ')"
echo "Wrote $out ($bytes bytes)"
