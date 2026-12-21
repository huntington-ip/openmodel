#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
BUN="${BUN:-bun}"
mkdir -p dist
for platform in "${@:-darwin-arm64 linux-x64 windows-x64}"; do
 for target in $platform; do
  folder="dist/openmodel-$target"
  case "$target" in darwin-arm64|darwin-x64|linux-arm64|linux-x64|windows-arm64|windows-x64) ;; *) echo "Unknown target $target" >&2; exit 2 ;; esac
  mkdir -p "$folder"
  if [[ -L "$folder/openmodel" ]]; then unlink "$folder/openmodel"; fi
  file=openmodel
  if [[ $target == windows-* ]]; then file=openmodel.exe; fi
  "$BUN" build openmodel.mjs --compile --target="bun-$target" --outfile "$folder/$file"
  cp README.md "$folder/"
  if [[ $target == darwin-* ]]; then
    app="$folder/OpenModel.app/Contents"
    mkdir -p "$app/MacOS" "$app/Resources"
    cp mac-Info.plist "$app/Info.plist"
    mv "$folder/openmodel" "$app/MacOS/openmodel"
    ln -sf OpenModel.app/Contents/MacOS/openmodel "$folder/openmodel"
    if [[ -e icon.icns ]]; then cp icon.icns "$app/Resources/"; fi
    if [[ "$(uname)" == Darwin ]]; then codesign -s - -f "$folder/OpenModel.app"; fi
  fi
  (cd "$folder"; zip -qy -r "../openmodel-$target.zip" .)
 done
done
