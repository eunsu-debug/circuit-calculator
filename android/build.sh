#!/bin/bash
# Builds the APK with Ubuntu's Android packages (no Gradle needed):
#   sudo apt-get install -y android-sdk-platform-23 aapt dalvik-exchange zipalign apksigner
# Env (optional): VERSION_CODE, VERSION_NAME, KEYSTORE (path), KEYSTORE_PASSWORD, KEY_ALIAS, KEY_PASSWORD
set -euo pipefail
cd "$(dirname "$0")"
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
VC=${VERSION_CODE:-1}; VN=${VERSION_NAME:-0.1}
rm -rf build; mkdir -p build/gen build/classes build/dex build/assets
# web/index.html -> offline page (Google Fonts swapped for bundled fonts)
mkdir -p build/assets/fonts && cp ../fonts/*.woff2 build/assets/fonts/ && sed 's#url(#url(fonts/#g' ../fonts/fonts.css > build/assets/fonts.css
{ printf '%s\n' '<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><link rel="stylesheet" href="fonts.css"><style>:root{box-sizing:border-box}body{margin:0;padding:0}img{max-width:100%}[hidden]{display:none!important}</style></head><body>'
  grep -v -e 'fonts.googleapis.com' -e 'fonts.gstatic.com' ../web/index.html
  printf '\n%s\n' '</body></html>'; } > build/assets/index.html
sed -e "s/android:versionCode=\"[0-9]*\"/android:versionCode=\"$VC\"/" -e "s/android:versionName=\"[^\"]*\"/android:versionName=\"$VN\"/" AndroidManifest.xml > build/AndroidManifest.xml
aapt package -f -m -J build/gen -M build/AndroidManifest.xml -S res -I $JAR --min-sdk-version 26 --target-sdk-version 34
javac -nowarn -Xlint:-options --release 8 -classpath $JAR -d build/classes $(find src build/gen -name '*.java')
dalvik-exchange --dex --output=build/dex/classes.dex build/classes
aapt package -f -M build/AndroidManifest.xml -S res -A build/assets -I $JAR --min-sdk-version 26 --target-sdk-version 34 -0 woff2 -F build/unsigned.apk
(cd build/dex && aapt add ../unsigned.apk classes.dex >/dev/null)
zipalign -f -p 4 build/unsigned.apk build/aligned.apk
KS=${KEYSTORE:-}
if [ -z "$KS" ]; then
  echo "WARNING: no KEYSTORE given, signing with a throwaway key (cannot update an installed app signed with another key)" >&2
  KS=build/throwaway.keystore; KEYSTORE_PASSWORD=android; KEY_ALIAS=androiddebugkey; KEY_PASSWORD=android
  keytool -genkeypair -keystore $KS -storepass android -keypass android -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US" >/dev/null 2>&1
fi
apksigner sign --ks "$KS" --ks-pass env:KEYSTORE_PASSWORD --ks-key-alias "$KEY_ALIAS" --key-pass env:KEY_PASSWORD --out build/circuit-calculator.apk build/aligned.apk
apksigner verify build/circuit-calculator.apk
ls -la build/circuit-calculator.apk
