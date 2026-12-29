#!/bin/bash
# Builds the APK without Gradle. On Ubuntu 24.04:
#   sudo apt install aapt apksigner zipalign dalvik-exchange libandroid-23-java default-jdk nodejs npm python3
# Optional variables:
#   KEY_DIR  folder with the signing key (chave.jks and chave.senha). A new one is created when it is missing.
#            Keep it safe and never publish it: without it, an update does not install over the old version.
#   SEED     starter content to use instead of ../seed.json
set -e
cd "$(dirname "$0")"
JAR=/usr/lib/android-sdk/platforms/android-23/android.jar
KEY_DIR=${KEY_DIR:-.}
WWW=build/assets/www

rm -rf build; mkdir -p build/classes build/gen $WWW

# 1. The web app, plus what the phone needs to work without a CDN: the font and the Azure Speech SDK.
if [ ! -d vendor ]; then
  mkdir vendor
  (cd vendor && npm pack --silent microsoft-cognitiveservices-speech-sdk@1.53.0 @fontsource-variable/figtree >/dev/null
   for f in *.tgz; do mkdir "${f%%-[0-9]*}"; tar xzf "$f" -C "${f%%-[0-9]*}" --strip-components=1; done; rm ./*.tgz)
fi
cp -r ../css ../js ../icon.svg $WWW/
cp android.js $WWW/js/platform/
cp "${SEED:-../seed.json}" $WWW/seed.json
cp vendor/microsoft-*/distrib/browser/microsoft.cognitiveservices.speech.sdk.bundle-min.js $WWW/speech-sdk.js
cp vendor/fontsource-*/files/figtree-latin-wght-normal.woff2 $WWW/figtree.woff2
cp vendor/fontsource-*/files/figtree-latin-ext-wght-normal.woff2 $WWW/figtree-ext.woff2 # the ō
python3 - $WWW/index.html <<'PY'
import re, sys
page = open('../index.html', encoding='utf8').read()
font = '<style>@font-face { font-family: Figtree; src: url(figtree.woff2) format("woff2"); font-weight: 300 900; } @font-face { font-family: Figtree; src: url(figtree-ext.woff2) format("woff2"); font-weight: 300 900; unicode-range: U+0100-02BA; }</style>'
page, n = re.subn(r'<link\s[^>]*fonts\.googleapis[^>]*>', font, page)
local = '<script src="js/platform/local.js"></script>'
assert n == 1 and local in page
open(sys.argv[1], 'w', encoding='utf8').write(page.replace(local, local + '<script src="js/platform/android.js"></script>'))
PY

# 2. Resources, Java and the package.
aapt package -f -m -M AndroidManifest.xml -S res -A build/assets -I $JAR -J build/gen -F build/app.zip
javac -nowarn -source 8 -target 8 -bootclasspath $JAR -d build/classes $(find src build/gen -name '*.java')
dalvik-exchange --dex --min-sdk-version=26 --output=build/classes.dex build/classes
(cd build && aapt add app.zip classes.dex >/dev/null)
zipalign -f 4 build/app.zip build/aligned.apk

# 3. Signature.
if [ ! -f "$KEY_DIR/chave.jks" ]; then
  openssl rand -hex 16 > "$KEY_DIR/chave.senha"
  keytool -genkeypair -keystore "$KEY_DIR/chave.jks" -alias app -keyalg RSA -keysize 3072 -validity 10000 \
    -storepass:file "$KEY_DIR/chave.senha" -dname "CN=omu"
fi
apksigner sign --ks "$KEY_DIR/chave.jks" --ks-pass "file:$KEY_DIR/chave.senha" --out omu.apk build/aligned.apk
apksigner verify --verbose omu.apk
