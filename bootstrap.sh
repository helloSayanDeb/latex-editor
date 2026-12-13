#!/bin/bash
set -euo pipefail
case "$#:${1:-}" in
  0:) action=install ;;
  1:--uninstall) action=uninstall ;;
  1:--update) action=update ;;
  *) echo 'Usage: bash bootstrap.sh [--uninstall|--update]' >&2; exit 2 ;;
esac
parent="$HOME/Applications"
[ "$(uname -s)" = Darwin ] || parent="$HOME/.local/share"
destination="${VEZQUILL_INSTALL_DIRECTORY:-$parent/Vezquill}"
if [ -z "${VEZQUILL_INSTALL_DIRECTORY:-}" ] && [ -d "$parent/Lemmata" ]; then
  [ ! -e "$destination" ] || { echo 'Two installation folders exist. Set VEZQUILL_INSTALL_DIRECTORY to select one.' >&2; exit 1; }
  destination="$parent/Lemmata"
fi
case "$destination" in "$HOME"|/|"") echo 'Choose a dedicated installation folder';exit 1 ;; esac
if [ -e "$destination" ] || [ -L "$destination" ]; then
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
curl --fail --location --proto '=https' https://api.github.com/repos/helloSayanDeb/latex-editor/commits/main -o "$work/commit.json"
if [ "$(uname -s)" = Darwin ]; then
 revision=$(/usr/bin/plutil -extract sha raw -o - "$work/commit.json")
else
 revision=$(node -e 'console.log(JSON.parse(require("fs").readFileSync(process.argv[1])).sha)' "$work/commit.json")
fi
[[ "$revision" =~ ^[a-f0-9]{40}$ ]] || { echo 'Invalid repository revision';exit 1; }
curl --fail --location --proto '=https' "https://codeload.github.com/helloSayanDeb/latex-editor/zip/$revision" -o "$work/source.zip"
unzip -q "$work/source.zip" -d "$work/extract"
source="$work/extract/latex-editor-$revision"
[ -f "$source/scripts/setup-wizard.cjs" ] || { echo 'Publish the current setup wizard before using this bootstrap.';exit 1; }
mkdir -p -- "$(dirname "$destination")"
(cd -- "$source" && find . -type f -exec shasum -a 256 {} +) > "$work/source.sha256"
mv -- "$work/source.sha256" "$source/.vezquill-source.sha256"
manifest_hash=$(shasum -a 256 "$source/.vezquill-source.sha256" | cut -d ' ' -f1)
destination="$(cd -- "$(dirname "$destination")" && pwd -P)/$(basename "$destination")"
if [ "$action" = update ]; then
  if [ "$(uname -s)" = Darwin ]; then
    id=$(/usr/bin/plutil -extract id raw -o - "$destination/.vezquill-install.json")
    [[ "$id" =~ ^[a-f0-9-]{36}$ ]] || exit 1
    runtime="$HOME/.local/share/Vezquill/toolchains/$id/node"
    if [ -x "$runtime/runtime/bin/node" ] && [ "$(cat "$runtime/.vezquill-owner")" = "$id" ]; then
      export PATH="$runtime/runtime/bin:$PATH"
    fi
  fi
  node "$source/scripts/update-source.cjs" "$destination" "$revision"
  exit 0
fi
if [ "$(uname -s)" = Darwin ]; then
 /usr/bin/osascript -l JavaScript "$source/scripts/bootstrap-record.jxa" "$source" "$destination" "$revision" "$manifest_hash"
else
 node -e 'const [source,root,revision,sourceManifestHash]=process.argv.slice(1);require("fs").writeFileSync(require("path").join(source,".vezquill-install.json"),JSON.stringify({schema:1,id:require("crypto").randomUUID(),root,revision,sourceManifestHash,components:[]}),{flag:"wx"})' "$source" "$destination" "$revision" "$manifest_hash"
fi
mv -- "$source" "$destination"
cd -- "$destination"
rm -rf -- "$work"
trap - EXIT
exec /bin/bash ./setup.sh </dev/tty
