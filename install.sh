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
case "$file" in
  OpenModel-0.2.0-mac-arm64.dmg) expected=e9f6aee6787c3bd752a458b7761a2b8926822346dd159ef3643df28eb7e93ea6 ;;
  OpenModel-0.2.0-mac-x64.dmg) expected=29fe57a418ff5898cca827e76d9740b5884318a3c20b2cb055dcb553410e9875 ;;
  OpenModel-0.2.0-linux-arm64.AppImage) expected=ef97b13052324faccbc33b3b8c9f295e8a90ef832d91961fbc0bacffeb2426d5 ;;
  OpenModel-0.2.0-linux-x86_64.AppImage) expected=1b7fdea6f86f1b07eb7616fde2e04638c2256ee09da84e228509e9551c003fdb ;;
  *) echo "Unknown package $file" >&2; exit 1 ;;
esac
curl -qfsSL --proto '=https' --proto-redir '=https' --retry 3 -o "$file" \
  "https://github.com/huntington-ip/openmodel/releases/download/v$version/$file"
printf '%s  %s\n' "$expected" "$file" > selected.sha256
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
