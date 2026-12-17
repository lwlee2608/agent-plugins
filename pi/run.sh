#!/bin/sh
# Reserve stdout for MCP. Share the versioned cache with the Claude plugins.
set -eu
repo="$1-mcp"
shift
case $(uname -s) in
  Darwin) os=darwin ;;
  Linux) os=linux ;;
  *) echo "Unsupported OS: $(uname -s)" >&2; exit 1 ;;
esac
case $(uname -m) in
  x86_64 | amd64) arch=amd64 ;;
  arm64 | aarch64) arch=arm64 ;;
  *) echo "Unsupported CPU: $(uname -m)" >&2; exit 1 ;;
esac

name="${repo}_${os}_$arch"
entry=$(awk -v name="$name" '$2 == name { print $1, $3; exit }' "$(dirname "$0")/releases.txt")
[ -n "$entry" ] || { echo "No release for $name" >&2; exit 1; }
version=${entry% *}
want=${entry#* }
dir="${XDG_CACHE_HOME:-$HOME/.cache}/$repo/$version"
bin="$dir/$name"

verify() {
  if command -v sha256sum >/dev/null; then
    sum=$(sha256sum < "$1")
  else
    sum=$(shasum -a 256 < "$1")
  fi
  [ "${sum%% *}" = "$want" ] || { echo "$name: checksum mismatch ($1)" >&2; exit 1; }
}

if [ -x "$bin" ]; then
  verify "$bin"
else
  mkdir -p "$dir"
  tmp=$(mktemp "$dir/.download.XXXXXX")
  trap 'rm -f "$tmp"' EXIT
  curl -qfsSL --max-time 50 -o "$tmp" "https://github.com/lwlee2608/$repo/releases/download/v$version/$name"
  verify "$tmp"
  chmod 755 "$tmp"
  mv -f "$tmp" "$bin"
fi
exec "$bin" "$@"
