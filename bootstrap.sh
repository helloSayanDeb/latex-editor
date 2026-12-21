#!/bin/bash
set -euo pipefail
vq_color() { [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; }
vq_banner() {
  local title="$1"
  local amber="" reset=""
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
case "$#:${1:-}" in
  0:) action=install ;;
  1:--uninstall) action=uninstall ;;
  1:--update) action=update ;;
  *) echo 'Usage: bash bootstrap.sh [--uninstall|--update]' >&2; exit 2 ;;
esac
parent="$HOME/Applications"
[ "$(uname -s)" = Darwin ] || parent="$HOME/.local/share"
destination="${VEZQUILL_INSTALL_DIRECTORY:-$parent/Vezquill}"
while [[ "$destination" == */ ]]; do destination="${destination%/}"; done
if [ "$(uname -s)" != Darwin ] && ! command -v node >/dev/null; then echo "Install Node.js 22.13+ and npm first." >&2; exit 1; fi
case "$destination" in "$HOME"|/|"") echo 'Choose a dedicated installation folder';exit 1 ;; esac
# An uninstall can leave only personal data. Do not merge with arbitrary folders.
preserved_only() {
  local entry
  [ -d "$destination" ] && [ ! -L "$destination" ] || return 1
  for entry in "$destination"/* "$destination"/.[!.]* "$destination"/..?*; do
    [ ! -L "$entry" ] || return 1
    [ -e "$entry" ] || continue
    case "${entry##*/}" in
      projects|chat-history) [ -d "$entry" ] || return 1 ;;
      .DS_Store|vezquill-settings.json) [ -f "$entry" ] || return 1 ;;
      *) return 1 ;;
    esac
  done
}
reuse=no
if [ "$action" = install ] && preserved_only; then
  reuse=yes
elif [ -e "$destination" ] || [ -L "$destination" ]; then
  if [ -L "$destination" ] || [ ! -f "$destination/scripts/setup-wizard.cjs" ] || [ ! -f "$destination/package-lock.json" ] || [ ! -f "$destination/setup.sh" ]; then
    printf 'Choose a different installation directory. This path is occupied: %s\n' "$destination" >&2
    exit 1
  fi
  if [ "$action" = uninstall ]; then
    if [ ! -f "$destination/scripts/uninstall-unix.sh" ]; then
      [ -f "$destination/uninstall.sh" ] || { echo 'Uninstall script missing from this installation.' >&2; exit 1; }
      exec /bin/bash "$destination/uninstall.sh" </dev/tty
    fi
    exec /bin/bash "$destination/setup.sh" --uninstall </dev/tty
  fi
  if [ "$action" = install ] && [ -f "$destination/.vezquill-source.sha256" ] && [ -f "$destination/.next/BUILD_ID" ] && [ ! -f "$destination/scripts/update-source.cjs" ]; then
    vq_banner "Vezquill updater"
    vq_step "│" "An existing managed Vezquill installation was detected." dim
    printf 'Download the latest Vezquill and rebuild? [Y/n] (N opens the existing setup) '
    read -r answer </dev/tty
    case "$answer" in ''|y|Y|yes|YES) action=update ;; esac
  fi
  if [ "$action" != update ]; then
    exec /bin/bash "$destination/setup.sh" </dev/tty
  fi
fi
if [ "$action" = uninstall ]; then
  printf 'No Vezquill installation at %s\n' "$destination"
  exit 0
fi
if [ "$action" = update ]; then
  [ -f "$destination/.vezquill-install.json" ] || { echo 'Update requires a managed installation.'; exit 1; }
  work=$(mktemp -d "$(dirname "$destination")/.vezquill-update.XXXXXXXX")
else
  work=$(mktemp -d)
fi
trap 'rm -rf -- "$work"' EXIT
vq_sha256() {
  if command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$1" | awk '{print $1}'
  else
    sha256sum "$1" | awk '{print $1}'
  fi
}
vq_json_meta() {
  local json_file="$1" suffix="$2"
  if command -v node >/dev/null 2>&1; then
    node -e '
      const fs = require("node:fs");
      const r = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
      const suffix = process.argv[2];
      const tag = String(r.tag_name || "");
      const m = /^v?(\d{1,8}\.\d{1,8}\.\d{1,8})$/.exec(tag);
      if (!m) process.exit(1);
      const version = m[1];
      const name = "Vezquill-" + version + "-" + suffix;
      const asset = (r.assets || []).find(a => a && a.name === name);
      const expectedUrl = "https://github.com/helloSayanDeb/latex-editor/releases/download/" + tag + "/" + name;
      if (!asset || asset.browser_download_url !== expectedUrl || !/^sha256:[a-f0-9]{64}$/.test(asset.digest || "")) process.exit(1);
      const tc = /^[a-f0-9]{40}$/.test(r.target_commitish || "") ? r.target_commitish : "";
      console.log([tag, version, name, asset.browser_download_url, asset.digest, tc].join("\t"));
    ' "$json_file" "$suffix"
  else
    /usr/bin/osascript -l JavaScript -e '
      function run(argv) {
        ObjC.import("Foundation");
        var txt = ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError(argv[0], 4, null));
        var r = JSON.parse(txt);
        var suffix = argv[1];
        var tag = String(r.tag_name || "");
        var m = /^v?(\d{1,8}\.\d{1,8}\.\d{1,8})$/.exec(tag);
        if (!m) throw Error("Invalid release tag");
        var version = m[1];
        var name = "Vezquill-" + version + "-" + suffix;
        var assets = r.assets || [];
        var asset = null;
        for (var i = 0; i < assets.length; i++) {
          if (assets[i] && assets[i].name === name) { asset = assets[i]; break; }
        }
        var expectedUrl = "https://github.com/helloSayanDeb/latex-editor/releases/download/" + tag + "/" + name;
        if (!asset || asset.browser_download_url !== expectedUrl || !/^sha256:[a-f0-9]{64}$/.test(asset.digest || "")) throw Error("Missing verifiable release asset");
        var tc = /^[a-f0-9]{40}$/.test(r.target_commitish || "") ? r.target_commitish : "";
        return [tag, version, name, asset.browser_download_url, asset.digest, tc].join("\t");
      }
    ' "$json_file" "$suffix"
  fi
}
vq_json_obj() {
  local json_file="$1"
  if command -v node >/dev/null 2>&1; then
    node -e 'const o=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")).object||{};console.log([o.type||"",o.sha||""].join("\t"));' "$json_file"
  else
    /usr/bin/osascript -l JavaScript -e 'function run(a){ObjC.import("Foundation");var o=JSON.parse(ObjC.unwrap($.NSString.stringWithContentsOfFileEncodingError(a[0],4,null))).object||{};return [o.type||"",o.sha||""].join("\t");}' "$json_file"
  fi
}
vq_check_tar() {
  local archive="$1" tf_out tvf_out entry clean line
  tf_out=$(/usr/bin/tar -tf "$archive")
  while IFS= read -r entry; do
    [ -z "$entry" ] && continue
    case "$entry" in
      pax_global_header|.|./) continue ;;
      /*|\\*|[A-Za-z]:*) echo "Unsafe path in release archive: $entry" >&2; return 1 ;;
    esac
    clean="${entry#./}"
    case "/$clean/" in
      */../*) echo "Traversal path in release archive: $entry" >&2; return 1 ;;
    esac
  done <<< "$tf_out"
  tvf_out=$(/usr/bin/tar -tvf "$archive")
  while IFS= read -r line; do
    [ -z "$line" ] && continue
    case "$line" in
      [lhcbpsLHCBPS]*) echo "Refusing release archive containing links or special files." >&2; return 1 ;;
    esac
  done <<< "$tvf_out"
}
vq_banner "Download & setup"
vq_step "│" "Destination: $destination" dim
case "$(uname -s)" in
  Darwin) platform_suffix="macOS.tar.gz" ;;
  Linux) platform_suffix="Linux.tar.gz" ;;
  *) echo 'Unsupported platform.' >&2; exit 1 ;;
esac
vq_step "○" "Checking latest release..." dim
curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' \
  -H 'Accept: application/vnd.github+json' -H 'User-Agent: Vezquill-bootstrap' \
  https://api.github.com/repos/helloSayanDeb/latex-editor/releases/latest -o "$work/release.json"
meta_out=$(vq_json_meta "$work/release.json" "$platform_suffix")
IFS=$'\t' read -r tag_name version asset_name asset_url release_digest revision <<< "$meta_out"
expected_hex="${release_digest#sha256:}"
if [ -n "$tag_name" ]; then
  ref_url="https://api.github.com/repos/helloSayanDeb/latex-editor/git/ref/tags/$tag_name"
  if curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' -H 'Accept: application/vnd.github+json' -H 'User-Agent: Vezquill-bootstrap' "$ref_url" -o "$work/ref.json" 2>/dev/null; then
    IFS=$'\t' read -r obj_type obj_sha < <(vq_json_obj "$work/ref.json")
    depth=0
    while [ "$depth" -lt 3 ] && [[ "$obj_sha" =~ ^[a-f0-9]{40}$ ]]; do
      if [ "$obj_type" = commit ]; then
        revision="$obj_sha"
        break
      elif [ "$obj_type" = tag ]; then
        if curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' -H 'Accept: application/vnd.github+json' -H 'User-Agent: Vezquill-bootstrap' "https://api.github.com/repos/helloSayanDeb/latex-editor/git/tags/$obj_sha" -o "$work/tag.json" 2>/dev/null; then
          IFS=$'\t' read -r obj_type obj_sha < <(vq_json_obj "$work/tag.json")
          depth=$((depth + 1))
          continue
        fi
      fi
      break
    done
  fi
fi
vq_step "◇" "Release v${version}" ok
vq_step "○" "Downloading ${asset_name}..." dim
curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' -H 'User-Agent: Vezquill-bootstrap' "$asset_url" -o "$work/release.tar.gz"
actual_hex=$(vq_sha256 "$work/release.tar.gz")
if [ "$actual_hex" != "$expected_hex" ]; then
  rm -f -- "$work/release.tar.gz"
  echo 'Release archive SHA-256 checksum mismatch' >&2
  exit 1
fi
vq_step "◇" "Downloaded & verified ${asset_name}" ok
vq_step "○" "Extracting & recording local SHA-256 manifest..." dim
vq_check_tar "$work/release.tar.gz"
mkdir -p -- "$work/extract"
/usr/bin/tar -xzf "$work/release.tar.gz" -C "$work/extract"
if [ -f "$work/extract/scripts/setup-wizard.cjs" ]; then
  source="$work/extract"
else
  single_dir=""
  entry_count=0
  for entry in "$work/extract"/*; do
    [ -e "$entry" ] || continue
    entry_count=$((entry_count + 1))
    [ "$entry_count" -eq 1 ] && [ -d "$entry" ] && [ ! -L "$entry" ] && single_dir="$entry"
  done
  if [ "$entry_count" -ne 1 ] || [ -z "$single_dir" ]; then
    echo 'Unexpected release archive layout.' >&2
    exit 1
  fi
  source="$single_dir"
fi
[ -f "$source/scripts/setup-wizard.cjs" ] || { echo 'Publish the current setup wizard before using this bootstrap.';exit 1; }
if [ -f "$source/START-HERE.txt" ] && [ ! -L "$source/START-HERE.txt" ]; then
  start_rev=$(sed -n 's/^Source revision \([a-f0-9]\{40\}\)$/\1/p' "$source/START-HERE.txt" | head -n 1 || true)
  [ -n "$start_rev" ] && revision="$start_rev"
fi
[[ "$revision" =~ ^[a-f0-9]{40}$ ]] || revision="${expected_hex:0:40}"
mkdir -p -- "$(dirname "$destination")"
if command -v shasum >/dev/null 2>&1; then
  (cd -- "$source" && find . -type f ! -name '.vezquill-source.sha256' -exec shasum -a 256 {} +) > "$work/source.sha256"
else
  (cd -- "$source" && find . -type f ! -name '.vezquill-source.sha256' -exec sha256sum {} +) > "$work/source.sha256"
fi
mv -- "$work/source.sha256" "$source/.vezquill-source.sha256"
manifest_hash=$(vq_sha256 "$source/.vezquill-source.sha256")
vq_step "◇" "Recorded local SHA-256 manifest" ok
destination="$(cd -- "$(dirname "$destination")" && pwd -P)/$(basename "$destination")"
if [ "$action" = update ]; then
  if [ "$(uname -s)" = Darwin ] && [ ! -L "$destination/.vezquill-install.json" ]; then
    id=$(/usr/bin/plutil -extract id raw -o - "$destination/.vezquill-install.json")
    [[ "$id" =~ ^[a-f0-9-]{36}$ ]] || exit 1
    base="$destination/toolchains"
    if [ ! -e "$base/$id" ] && [ ! -L "$base/$id" ]; then base="$HOME/.local/share/Vezquill/toolchains"; fi
    [ ! -L "$base" ] && [ ! -L "$base/$id" ] || exit 1
    folder="$base/$id/node"
    ownerFile="$folder/.vezquill-owner"
    if [ ! -L "$folder" ] && [ ! -L "$folder/runtime" ] && [ ! -L "$folder/runtime/bin" ] && [ ! -L "$folder/runtime/bin/node" ] && [ ! -L "$ownerFile" ] && [ -x "$folder/runtime/bin/node" ] && [ -f "$ownerFile" ] && [ "$(cat "$ownerFile")" = "$id" ]; then
      export PATH="$folder/runtime/bin:$PATH"
    fi
  fi
  node "$source/scripts/update-source.cjs" "$destination" "$revision"
  exit 0
fi
if [ "$(uname -s)" = Darwin ]; then
 /usr/bin/osascript -l JavaScript "$source/scripts/bootstrap-record.jxa" "$source" "$destination" "$revision" "$manifest_hash" "$release_digest"
else
 node -e 'const [source,root,revision,sourceManifestHash,releaseDigest]=process.argv.slice(1);require("fs").writeFileSync(require("path").join(source,".vezquill-install.json"),JSON.stringify({schema:1,id:require("crypto").randomUUID(),root,revision,releaseDigest,sourceManifestHash,components:[]}),{flag:"wx"})' "$source" "$destination" "$revision" "$manifest_hash" "$release_digest"
fi
if [ "$reuse" = yes ]; then
  preserved_only || { echo 'Installation folder changed. Your work was kept.' >&2; exit 1; }
  for item in "$source"/* "$source"/.[!.]* "$source"/..?*; do
    [ -e "$item" ] || continue
    case "${item##*/}" in projects|chat-history|vezquill-settings.json|.DS_Store) echo 'Unexpected data in release.' >&2; exit 1 ;; esac
  done
  cp -Rn "$source/." "$destination/"
else
  mv -- "$source" "$destination"
fi
vq_step "◇" "Staged Vezquill source to $destination" ok
cd -- "$destination"
rm -rf -- "$work"
trap - EXIT
exec /bin/bash ./setup.sh </dev/tty
