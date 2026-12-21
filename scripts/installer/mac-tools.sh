#!/bin/bash
mac_tools() {
  local base="$1/toolchains" legacy="$HOME/.local/share/Vezquill/toolchains"
  [[ "$2" =~ ^[a-f0-9-]{36}$ ]] || return 1
  if [ ! -e "$base/$2" ] && [ ! -L "$base/$2" ] && [ -d "$legacy/$2" ]; then base="$legacy"; fi
  [ ! -L "$base" ] && [ ! -L "$base/$2" ] || return 1
  printf "%s" "$base/$2"
}
