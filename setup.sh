#!/usr/bin/env bash
set -euo pipefail
brand=Vezquill
cd -- "$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)"
vq_color() { [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; }
vq_banner() {
  local title="$1" amber="" reset=""
  if vq_color; then
    amber=$'\033[38;2;255;180;94m'
    reset=$'\033[0m'
  fi
  if [ "${VEZQUILL_BANNER_SHOWN:-}" = 1 ]; then
    printf '%s\n' "${amber}◆${reset}  ${title}"
    return
  fi
  export VEZQUILL_BANNER_SHOWN=1
  printf '%s\n' \
    "${amber}█   █  █████  █████   ███   █   █  ███  █      █    ${reset}" \
    "${amber}█   █  █         █   █   █  █   █   █   █      █    ${reset}" \
    "${amber}█   █  ████     █    █   █  █   █   █   █      █    ${reset}" \
    "${amber} █ █   █       █     █ █ █  █   █   █   █      █    ${reset}" \
    "${amber}  █    █████  █████   ███    ███   ███  █████  █████${reset}" \
    "${amber}                         █${reset}" \
    "${amber}◆${reset}  ${title}"
}
vq_step() {
  local mark="$1" text="$2" kind="${3:-dim}" c="" reset=""
  if vq_color; then
    reset=$'\033[0m'
    case "$kind" in
      ok) c=$'\033[38;2;166;216;181m' ;;
      amber) c=$'\033[38;2;255;180;94m' ;;
      *) c=$'\033[2m' ;;
    esac
  fi
  printf '%s\n' "${c}${mark}${reset}  ${text}"
}
record=.vezquill-install.json
ownerFile=.vezquill-owner
if [ "${1:-}" = --uninstall ]; then
  shift
  exec /bin/bash scripts/uninstall-unix.sh "$@"
fi
# Reuse this checkout's private runtime without changing the system PATH permanently.
if [ ! -L "$record" ] && [ -f "$record" ] && [ "$(uname -s)" = Darwin ]; then
  id=$(/usr/bin/plutil -extract id raw -o - "$record")
  [[ "$id" =~ ^[a-f0-9-]{36}$ ]] || exit 1
  folder="$HOME/.local/share/$brand/toolchains/$id/node"
  runtime="$folder/runtime/bin/node"
  owner="$folder/$ownerFile"
  if [ ! -L "$folder" ] && [ ! -L "$folder/runtime" ] && [ ! -L "$folder/runtime/bin" ] && [ ! -L "$runtime" ] && [ ! -L "$owner" ] && [ -x "$runtime" ] && [ -f "$owner" ] && [ "$(cat "$owner")" = "$id" ]; then export PATH="$(dirname "$runtime"):$PATH"; fi
fi
if { ! command -v node >/dev/null 2>&1 || ! node -e 'process.exit(process.getBuiltinModule("node:sqlite")?0:1)' >/dev/null 2>&1; } && [ "$(uname -s)" = Darwin ]; then
  std="$HOME/Applications/Vezquill"
  std_rec="$std/.vezquill-install.json"
  if [ ! -L "$std" ] && [ ! -L "$std_rec" ] && [ -f "$std_rec" ]; then
    std_id=$(/usr/bin/plutil -extract id raw -o - "$std_rec" 2>/dev/null || true)
    if [[ "$std_id" =~ ^[a-f0-9-]{36}$ ]]; then
      std_folder="$HOME/.local/share/Vezquill/toolchains/$std_id/node"
      std_rt="$std_folder/runtime/bin/node"
      std_own="$std_folder/.vezquill-owner"
      if [ ! -L "$std_folder" ] && [ ! -L "$std_folder/runtime" ] && [ ! -L "$std_folder/runtime/bin" ] && [ ! -L "$std_rt" ] && [ ! -L "$std_own" ] && [ -x "$std_rt" ] && [ -f "$std_own" ] && [ "$(cat "$std_own")" = "$std_id" ]; then
        export PATH="$(dirname "$std_rt"):$PATH"
      fi
    fi
  fi
fi
if ! command -v node >/dev/null 2>&1 || ! node -e 'process.exit(process.getBuiltinModule("node:sqlite")?0:1)'; then
  [ "$(uname -s)" = Darwin ] || { echo 'Install Node.js 22.13+ and retry.' >&2; exit 1; }
  vq_banner "Private Node.js runtime"
  vq_step "│" "System tools remain unchanged." dim
  printf 'Download a private Node.js runtime for Vezquill (system tools unchanged)? [y/N] '
  read -r answer
  case "$answer" in y|Y|yes|YES) ;; *) exit 1 ;; esac
  if [ ! -L "$record" ] && [ -f "$record" ]; then id=$(/usr/bin/plutil -extract id raw -o - "$record"); else id=$(uuidgen | tr '[:upper:]' '[:lower:]'); fi
  [[ "$id" =~ ^[a-f0-9-]{36}$ ]] || exit 1
  target="$HOME/.local/share/$brand/toolchains/$id/node"
  if [ -e "$target" ] || [ -L "$target" ]; then
    [ ! -L "$HOME/.local/share/$brand/toolchains/$id" ] && [ ! -L "$target" ] && [ ! -L "$target/$ownerFile" ] && [ -f "$target/$ownerFile" ] && [ "$(cat "$target/$ownerFile")" = "$id" ] && [ ! -L "$target/runtime" ] && [ ! -L "$target/runtime/bin" ] && [ ! -L "$target/runtime/bin/node" ] ||
      { echo 'Private runtime ownership check failed.' >&2; exit 1; }
  else
    mkdir -p "$target"
    printf '%s' "$PWD" > "$HOME/.local/share/$brand/toolchains/$id/.vezquill-root"
    printf '%s' "$id" > "$target/$ownerFile"
  fi
  /usr/bin/osascript -l JavaScript scripts/setup-record.jxa "$PWD" "$id" "$target" installing
  vq_step "○" "Fetching Node.js v24.x checksums..." dim
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt -o "$target/sums"
  case "$(uname -m)" in
    arm64) arch=arm64 ;;
    x86_64) arch=x64 ;;
    *) echo 'Unsupported Mac architecture.' >&2; exit 1 ;;
  esac
  asset=$(awk -v arch="$arch" '$2 ~ ("^node-v24[.][0-9]+[.][0-9]+-darwin-" arch "[.]tar[.]gz$") {print $2;exit}' "$target/sums")
  [ -n "$asset" ] || { echo 'Official archive unavailable';exit 1; }
  vq_step "○" "Downloading $asset..." dim
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' "https://nodejs.org/dist/latest-v24.x/$asset" -o "$target/node.tar.gz"
  vq_step "○" "Verifying SHA-256 digest..." dim
  expected=$(awk -v file="$asset" '$2==file {print $1}' "$target/sums")
  actual=$(shasum -a 256 "$target/node.tar.gz" | awk '{print $1}')
  [ "$actual" = "$expected" ] || { echo 'Node checksum mismatch';exit 1; }
  vq_step "◇" "SHA-256 verified" ok
  vq_step "○" "Extracting runtime..." dim
  node_tf=$(/usr/bin/tar -tf "$target/node.tar.gz")
  while IFS= read -r entry; do
    [ -z "$entry" ] && continue
    case "$entry" in
      pax_global_header|.|./) continue ;;
      /*|\\*|[A-Za-z]:*) echo "Unsafe path in Node archive: $entry" >&2; exit 1 ;;
    esac
    clean="${entry#./}"
    case "/$clean/" in
      */../*) echo "Traversal path in Node archive: $entry" >&2; exit 1 ;;
    esac
  done <<< "$node_tf"
  node_tvf=$(/usr/bin/tar -tvf "$target/node.tar.gz")
  while IFS= read -r line; do
    [ -z "$line" ] && continue
    case "$line" in
      [lL]*) link="${line#* -> }"; case "$link" in ""|/*|"$line") echo "Unsafe Node link" >&2; exit 1;; esac ;;
      [hcbpsHCBPS]*) echo 'Refusing Node archive containing links or special files.' >&2; exit 1 ;;
    esac
  done <<< "$node_tvf"
  stage=$(mktemp -d "$target/runtime-stage.XXXXXX")
  /usr/bin/tar -xzf "$target/node.tar.gz" -C "$stage" --strip-components=1
  stage_real=$(cd "$stage" && pwd -P)
  while IFS= read -r -d '' sym; do
    link=$(readlink "$sym")
    case "$link" in /*|""|..|*/..) echo "Unsafe Node link" >&2; exit 1;; esac
    resolved=$(cd "$(dirname "$sym")" && cd "$(dirname "$link")" && pwd -P)
    case "$resolved/" in "$stage_real/"*) ;; *) echo "Node link escapes runtime" >&2; exit 1;; esac
    [ -f "$sym" ] || { echo "Broken Node runtime link" >&2; exit 1; }
  done < <(/usr/bin/find "$stage" -type l -print0)
  [ ! -e "$target/runtime" ] || { echo 'Private runtime already exists. Use setup.sh --uninstall to remove it before retrying.' >&2; exit 1; }
  mv -- "$stage" "$target/runtime"
  export PATH="$target/runtime/bin:$PATH"
  /usr/bin/osascript -l JavaScript scripts/setup-record.jxa "$PWD" "$id" "$target" installed
  rm -f -- "$target/node.tar.gz" "$target/sums"
  vq_step "◇" "Private Node.js runtime ready" ok
fi
exec node scripts/setup-wizard.cjs "$@"
