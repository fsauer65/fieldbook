#!/bin/bash
# Run only on a trusted, freshly packaged Fieldbook build.
set -euo pipefail
profile=${FIELD_NOTARY_PROFILE:-Fieldbook}
case ${1:-check} in
  check|release) ;;
  *) echo "Usage: bash $0 check | release path/to/Fieldbook.app new-output-directory" >&2; exit 2 ;;
esac
missing=0
for tool in notarytool stapler; do
  if ! xcrun --find "$tool" >/dev/null 2>&1; then
    echo "Missing $tool. Install or update the Xcode Command Line Tools." >&2
    missing=1
  fi
done
identities=$(security find-identity -v -p codesigning | awk '/"Developer ID Application: / {print $2}')
identity=${FIELD_SIGN_ID:-$identities}
if [[ -z "$identity" || "$identity" == *$'\n'* ]] || ! grep -Fxq "$identity" <<< "$identities"; then
  echo "Create a Developer ID Application certificate through Apple Developer or Xcode and install it in Keychain. For multiple identities set FIELD_SIGN_ID to the certificate hash." >&2
  missing=1
fi
[[ $missing == 0 ]] || exit 1
xcrun notarytool history --keychain-profile "$profile" >/dev/null
echo "Signing identity and Apple notarization access verified."
[[ ${1:-check} == release ]] || exit 0
src=${2:?fresh app path required}
out=${3:?new output directory required}
[[ $(plutil -extract CFBundleIdentifier raw "$src/Contents/Info.plist") == org.fieldbook.offline.pilot ]]
codesign --verify --deep --strict "$src"
mkdir "$out"
app="$out/Fieldbook.app"
ditto "$src" "$app"
resources="$app/Contents/Resources/app"
version=$(plutil -extract version raw "$resources/package.json")
plutil -replace CFBundleShortVersionString -string "$version" "$app/Contents/Info.plist"
plutil -replace CFBundleVersion -string "$version" "$app/Contents/Info.plist"
jit="$out/jit.plist"
echo '<plist version="1.0"><dict><key>com.apple.security.cs.allow-jit</key><true/></dict></plist>' > "$jit"
sign() {
  codesign --force --timestamp --options runtime --sign "$identity" "$@"
}
# Sign leaves before sealing their containing bundles. Skip symlink aliases.
find "$app/Contents" -depth \( -type f -o -type d \) -print0 > "$out/paths"
while IFS= read -r -d '' item; do
  if [[ -d "$item" ]]; then
    case "$item" in
      *.framework|*.xpc) sign "$item" ;;
      *.app) sign --entitlements "$jit" "$item" ;;
    esac
  else
    kind=$(file -b "$item")
    case "$kind:$item" in
      *Mach-O*executable*:*/node) sign --entitlements "$jit" "$item" ;;
      *Mach-O*) sign "$item" ;;
    esac
  fi
done < "$out/paths"
sign --entitlements "$jit" "$app"
codesign --verify --deep --strict "$app"
ditto -c -k --keepParent "$app" "$out/submission.zip"
xcrun notarytool submit "$out/submission.zip" --keychain-profile "$profile" --wait --output-format json > "$out/result.json"
cat "$out/result.json"
[[ $(plutil -extract status raw "$out/result.json") == Accepted ]] || exit 1
xcrun stapler staple "$app"
xcrun stapler validate "$app"
codesign --verify --deep --strict "$app"
syspolicy_check distribution "$app"
ditto -c -k --keepParent "$app" "$out/Fieldbook-mac-arm64.zip"
echo "Verified release: $out/Fieldbook-mac-arm64.zip"
