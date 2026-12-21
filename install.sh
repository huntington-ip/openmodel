#!/usr/bin/env bash
(
set -euo pipefail
version=0.2.1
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
  OpenModel-0.2.1-mac-arm64.dmg) expected=96795e5e3e25b3778cd0c8e679d9d3418a072e3ae4fc1de5f5efdef4d50815ac ;;
  OpenModel-0.2.1-mac-x64.dmg) expected=96055ef91cdfbab78ac59dd910353edd90a19d8acd0e9e9be4ac6e393dcc5859 ;;
  OpenModel-0.2.1-linux-arm64.AppImage) expected=1e71276f9bd66686df41ae35f6ee44e26697da114436cb33fc5eaeaa0c327cfc ;;
  OpenModel-0.2.1-linux-x86_64.AppImage) expected=50ef00e0dd81fcd636ad94b774421d9ba54b33a3e95fcf5519c94f80cea5a491 ;;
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
