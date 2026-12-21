#!/bin/bash
set -euo pipefail
cd -- "$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
record=.vezquill-install.json
ownerFile=.vezquill-owner
if [ "$(uname -s)" = Darwin ]; then export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"; fi
if [ "$(uname -s)" = Darwin ] && [ ! -L "$record" ] && [ -f "$record" ]; then
  id=$(/usr/bin/plutil -extract id raw -o - "$record")
  [[ "$id" =~ ^[a-f0-9-]{36}$ ]] || exit 1
  source scripts/installer/mac-tools.sh
  folder="$(mac_tools "$PWD" "$id")/node"
  [ ! -L "$folder" ] && [ ! -L "$folder/$ownerFile" ] && [ ! -L "$folder/runtime" ] && [ ! -L "$folder/runtime/bin" ] && [ ! -L "$folder/runtime/bin/node" ] && [ -f "$folder/$ownerFile" ] && [ "$(cat "$folder/$ownerFile")" = "$id" ] && [ -x "$folder/runtime/bin/node" ] &&
    exec "$folder/runtime/bin/node" scripts/uninstall-wizard.cjs "$@"
fi
if command -v node >/dev/null 2>&1; then exec node scripts/uninstall-wizard.cjs "$@"; fi
echo 'Node is unavailable. Keep the installation record for manual cleanup.' >&2
exit 1
