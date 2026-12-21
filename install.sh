#!/usr/bin/env bash
(
set -euo pipefail
version=0.2.0
case "$(uname -m)" in
  arm64|aarch64) arch=arm64 ;;
  x86_64) arch=x64 ;;
  *) echo 'Requires x64 or ARM64.' >&2; exit 1 ;;
esac
case "$(uname -s)" in
  Darwin)
    if [[ "$(sysctl -n hw.optional.arm64 2>/dev/null || true)" == 1 ]]; then arch=arm64; fi
    file="OpenModel-$version-mac-$arch.dmg"
    dest="$HOME/Applications/OpenModel.app"
    if [[ -e "$dest" ]]; then
      if [[ "$(defaults read "$dest/Contents/Info" CFBundleShortVersionString 2>/dev/null || true)" == "$version" ]] && codesign --verify --deep --strict "$dest"; then
        echo "OpenModel $version is installed at $dest"
        exit 0
      fi
      echo "Quit OpenModel and move $dest aside before installing." >&2
      exit 1
    fi ;;
  Linux)
    if [[ "$arch" == x64 ]]; then arch=x86_64; fi
    file="OpenModel-$version-linux-$arch.AppImage"
    dest="$HOME/.local/bin/openmodel-desktop" ;;
  *) echo 'Requires macOS or Linux.' >&2; exit 1 ;;
esac
tmp=$(mktemp -d)
cleanup() {
  if [[ -d "$tmp/image" ]]; then hdiutil detach "$tmp/image" >/dev/null 2>&1 || return; fi
  rm -rf "$tmp"
}
trap cleanup EXIT
cd "$tmp"
gh release download "v$version" -R huntington-ip/openmodel -p "$file" -p SHA256SUMS
awk -v name="$file" '$2 == name { print $1 "  " name }' SHA256SUMS > selected.sha256
mkdir -p "$(dirname "$dest")"
if [[ "$file" == *.dmg ]]; then
  shasum -a 256 -c selected.sha256
  hdiutil attach -readonly -nobrowse -mountpoint "$tmp/image" "$file" >/dev/null
  codesign --verify --deep --strict "$tmp/image/OpenModel.app"
  ditto "$tmp/image/OpenModel.app" "$dest"
else
  sha256sum -c selected.sha256
  chmod 755 "$file"
  mv -f "$file" "$dest"
  menu="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
  mkdir -p "$menu"
  printf '%s\n' '[Desktop Entry]' 'Type=Application' 'Name=OpenModel' "Exec=\"$dest\"" 'Terminal=false' 'Categories=Development;' > "$menu/openmodel.desktop"
fi
echo "Installed OpenModel $version at $dest"
)
