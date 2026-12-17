#!/bin/bash
set -euo pipefail
brand=Vezquill
cd -- "$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
record=.vezquill-install.json
ownerFile=.vezquill-owner
if command -v node >/dev/null 2>&1; then exec node scripts/uninstall-wizard.cjs "$@"; fi
[ "$(uname -s)" = Darwin ] && [ ! -L "$record" ] && [ -f "$record" ] || { printf 'Node is unavailable. Keep the installation record for manual cleanup.\n' >&2; exit 1; }
id=$(/usr/bin/plutil -extract id raw -o - "$record")
[[ "$id" =~ ^[a-f0-9-]{36}$ ]] || exit 1
folder="$HOME/.local/share/$brand/toolchains/$id/node"
[ ! -L "$folder" ] && [ ! -L "$folder/$ownerFile" ] && [ ! -L "$folder/runtime" ] && [ ! -L "$folder/runtime/bin" ] && [ ! -L "$folder/runtime/bin/node" ] && [ -f "$folder/$ownerFile" ] && [ "$(cat "$folder/$ownerFile")" = "$id" ] || exit 1
exec "$folder/runtime/bin/node" scripts/uninstall-wizard.cjs "$@"
