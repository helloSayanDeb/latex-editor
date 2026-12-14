#!/bin/bash
set -euo pipefail
brand=Vezquill
cd -- "$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
record=.vezquill-install.json
ownerFile=.vezquill-owner
if [ ! -e "$record" ] && [ -f .lemmata-install.json ]; then record=.lemmata-install.json; ownerFile=.lemmata-owner; fi
if command -v node >/dev/null 2>&1; then exec node scripts/uninstall-wizard.cjs "$@"; fi
[ "$(uname -s)" = Darwin ] && [ -f "$record" ] || { printf 'Node is unavailable. Keep the installation record for manual cleanup.\n' >&2; exit 1; }
id=$(/usr/bin/plutil -extract id raw -o - "$record")
[[ "$id" =~ ^[a-f0-9-]{36}$ ]] || exit 1
if [ -d "$HOME/.local/share/Lemmata/toolchains/$id" ]; then brand=Lemmata; fi
folder="$HOME/.local/share/$brand/toolchains/$id/node"
[ -f "$folder/$ownerFile" ] && [ "$(cat "$folder/$ownerFile")" = "$id" ] && [ ! -L "$folder" ] || exit 1
exec "$folder/runtime/bin/node" scripts/uninstall-wizard.cjs "$@"
