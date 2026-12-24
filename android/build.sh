#!/bin/bash
set -eu
out="$PWD/out";rm -rf "$out";mkdir -p "$out"/{classes,lib/arm64-v8a}
export PATH="$BUILDTOOLS:$KOTLIN_HOME/bin:$PATH"
aapt package -f -M AndroidManifest.xml -S res -A ../web -I "$APIDIR/android.jar" -J "$out" -F "$out/base.apk"
javac --release 8 -d "$out/classes" "$out/R.java"
kotlinc -classpath "$APIDIR/android.jar:$out/classes" -jvm-target 1.8 Main.kt -d "$out/classes"
cd "$out"
jar cf app.jar -C classes .
d8 --release --min-api 28 --lib "$APIDIR/android.jar" --output . app.jar "$KOTLIN_HOME/lib/kotlin-stdlib.jar"
cp "$LIBS"/*.so lib/arm64-v8a/
cp -r ../../licenses .
cp ../../LICENSE licenses/Off-Script.txt
zip -qr base.apk licenses
zip -q base.apk classes.dex lib/arm64-v8a/*.so
zipalign -f -p 4 base.apk aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-key-alias "$KEY_ALIAS" --ks-pass env:SIGN_PASS --out OffScript.apk aligned.apk
apksigner verify --verbose OffScript.apk
