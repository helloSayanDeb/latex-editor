#!/usr/bin/env bash
set -euo pipefail
brand=Vezquill
cd -- "$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
record=.vezquill-install.json
ownerFile=.vezquill-owner
if [ ! -e "$record" ] && [ -f .lemmata-install.json ]; then record=.lemmata-install.json; ownerFile=.lemmata-owner; fi
if [ "${1:-}" = --uninstall ]; then
  shift
  exec /bin/bash scripts/uninstall-unix.sh "$@"
fi
# Reuse this checkout's private runtime without changing the system PATH permanently.
if [ -f "$record" ] && [ "$(uname -s)" = Darwin ]; then
  id=$(/usr/bin/plutil -extract id raw -o - "$record")
  [[ "$id" =~ ^[a-f0-9-]{36}$ ]] || exit 1
  if [ -d "$HOME/.local/share/Lemmata/toolchains/$id" ]; then brand=Lemmata; fi
  runtime="$HOME/.local/share/$brand/toolchains/$id/node/runtime/bin/node"
  owner="$HOME/.local/share/$brand/toolchains/$id/node/$ownerFile"
  if [ -x "$runtime" ] && [ -f "$owner" ] && [ "$(cat "$owner")" = "$id" ]; then export PATH="$(dirname "$runtime"):$PATH"; fi
fi
if { ! command -v node >/dev/null 2>&1 || ! node -e 'process.exit(process.getBuiltinModule("node:sqlite")?0:1)' >/dev/null 2>&1; } && [ "$(uname -s)" = Darwin ]; then
  for std in "$HOME/Applications/Vezquill" "$HOME/Applications/Lemmata"; do
    std_rec="$std/.vezquill-install.json"
    [ -f "$std_rec" ] || std_rec="$std/.lemmata-install.json"
    [ -f "$std_rec" ] || continue
    std_id=$(/usr/bin/plutil -extract id raw -o - "$std_rec" 2>/dev/null || true)
    [[ "$std_id" =~ ^[a-f0-9-]{36}$ ]] || continue
    std_brand=Vezquill
    [ -d "$HOME/.local/share/Lemmata/toolchains/$std_id" ] && std_brand=Lemmata
    std_rt="$HOME/.local/share/$std_brand/toolchains/$std_id/node/runtime/bin/node"
    std_own="$HOME/.local/share/$std_brand/toolchains/$std_id/node/.vezquill-owner"
    [ -f "$std_own" ] || std_own="$HOME/.local/share/$std_brand/toolchains/$std_id/node/.lemmata-owner"
    if [ -x "$std_rt" ] && [ -f "$std_own" ] && [ "$(cat "$std_own")" = "$std_id" ]; then export PATH="$(dirname "$std_rt"):$PATH"; break; fi
  done
fi
if ! command -v node >/dev/null 2>&1 || ! node -e 'process.exit(process.getBuiltinModule("node:sqlite")?0:1)'; then
  [ "$(uname -s)" = Darwin ] || { echo 'Install Node.js 22.13+ and retry.' >&2; exit 1; }
  printf 'Download a private Node.js runtime for Vezquill (system tools unchanged)? [y/N] '
  read -r answer
  case "$answer" in y|Y|yes|YES) ;; *) exit 1 ;; esac
  if [ -f "$record" ]; then id=$(/usr/bin/plutil -extract id raw -o - "$record"); else id=$(uuidgen | tr '[:upper:]' '[:lower:]'); fi
  [[ "$id" =~ ^[a-f0-9-]{36}$ ]] || exit 1
  target="$HOME/.local/share/$brand/toolchains/$id/node"
  if [ -e "$target" ]; then
    [ ! -L "$target" ] && [ -f "$target/$ownerFile" ] && [ "$(cat "$target/$ownerFile")" = "$id" ] && [ ! -L "$target/runtime" ] ||
      { echo 'Private runtime ownership check failed.' >&2; exit 1; }
  else
    mkdir -p "$target"
    printf '%s' "$PWD" > "$HOME/.local/share/$brand/toolchains/$id/.vezquill-root"
    printf '%s' "$id" > "$target/$ownerFile"
  fi
  /usr/bin/osascript -l JavaScript scripts/setup-record.jxa "$PWD" "$id" "$target" installing
  curl --fail --location --proto '=https' https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt -o "$target/sums"
  case "$(uname -m)" in
    arm64) arch=arm64 ;;
    x86_64) arch=x64 ;;
    *) echo 'Unsupported Mac architecture.' >&2; exit 1 ;;
  esac
  asset=$(awk -v arch="$arch" '$2 ~ ("^node-v24[.][0-9]+[.][0-9]+-darwin-" arch "[.]tar[.]gz$") {print $2;exit}' "$target/sums")
  [ -n "$asset" ] || { echo 'Official archive unavailable';exit 1; }
  curl --fail --location --proto '=https' "https://nodejs.org/dist/latest-v24.x/$asset" -o "$target/node.tar.gz"
  expected=$(awk -v file="$asset" '$2==file {print $1}' "$target/sums")
  actual=$(shasum -a 256 "$target/node.tar.gz" | awk '{print $1}')
  [ "$actual" = "$expected" ] || { echo 'Node checksum mismatch';exit 1; }
  stage=$(mktemp -d "$target/runtime-stage.XXXXXX")
  tar -xzf "$target/node.tar.gz" -C "$stage" --strip-components=1
  [ ! -e "$target/runtime" ] || { echo 'Private runtime already exists. Use setup.sh --uninstall to remove it before retrying.' >&2; exit 1; }
  mv -- "$stage" "$target/runtime"
  export PATH="$target/runtime/bin:$PATH"
  /usr/bin/osascript -l JavaScript scripts/setup-record.jxa "$PWD" "$id" "$target" installed
  rm -f -- "$target/node.tar.gz" "$target/sums"
fi
exec node scripts/setup-wizard.cjs "$@"
