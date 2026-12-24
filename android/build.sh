#!/bin/bash
set -eu
out="$PWD/out";rm -rf "$out";mkdir -p "$out"/{classes,lib/arm64-v8a}
export PATH="$BUILDTOOLS:$KOTLIN_HOME/bin:$PATH"
aapt2 compile --dir res -o "$out/resources.zip"
aapt2 link -o "$out/base.apk" -I "$APIDIR/android.jar" --manifest AndroidManifest.xml \
  --java "$out" -A ../web "$out/resources.zip"
javac --release 8 -d "$out/classes" "$out/app/offscript/R.java"
kotlinc -classpath "$APIDIR/android.jar:$out/classes" -jvm-target 1.8 Main.kt Updates.kt -d "$out/classes"
cd "$out"
jar cf app.jar -C classes .
d8 --release --min-api 28 --lib "$APIDIR/android.jar" --output . app.jar "$KOTLIN_HOME/lib/kotlin-stdlib.jar"
cp "$LIBS"/{liboffscript,libomp,libspeech,libwriter}.so lib/arm64-v8a/
cp -r ../../licenses .
cp ../../LICENSE licenses/Off-Script.txt
zip -qr base.apk licenses
zip -q -0 base.apk classes.dex lib/arm64-v8a/*.so
zipalign -f -P 16 4 base.apk aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-key-alias "$KEY_ALIAS" --ks-pass env:SIGN_PASS --out OffScript.apk aligned.apk
zipalign -c -P 16 4 OffScript.apk
apksigner verify --verbose OffScript.apk
python3 ../../tests/android-apk.py OffScript.apk
