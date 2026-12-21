#!/usr/bin/env bash
(
set -euo pipefail
version=0.2.2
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
  OpenModel-0.2.2-mac-arm64.dmg) expected=640e3e82d556c801c794a895ac88372b1ebd9f50aa50700a2ff2fe47da6bf2de ;;
  OpenModel-0.2.2-mac-x64.dmg) expected=f868dddce170e6472e4bd17b79aa8fa1866955ca8c2f1de61e98c14700efd3bc ;;
  OpenModel-0.2.2-linux-arm64.AppImage) expected=a3e8b79d557f7b07c8d5a8c45d87abd6cabb1739a91d920402122552c9dc8531 ;;
  OpenModel-0.2.2-linux-x86_64.AppImage) expected=6edb350a321084cc1583b3c72847a5dc5606ce363ba7c77c9f8f286af89e66f1 ;;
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
