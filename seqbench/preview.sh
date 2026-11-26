#!/bin/sh
# Run one arm's app as it stood after a step, from a copy (the kept repo is never touched).
#   ./preview.sh <run dir>/<arm>__<model>__<n> <step 0-6> [port]
set -e
cell=$(cd "$1" && pwd); step=$2; port=${3:-4800}
here=$(cd "$(dirname "$0")" && pwd)
out="$here/../preview/$(basename "$cell")-step-$step"
rm -rf "$out"; mkdir -p "$out"
git -C "$cell/ws" archive "step-$step" | tar -x -C "$out"
cp -Rc "$here/ui_seed/node_modules" "$out/node_modules"
(cd "$out" && npm run build >/dev/null && echo "code: $out" && exec node server.ts --dir "$out/tmp/preview-notes" --port "$port")
