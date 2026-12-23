#!/bin/bash
set -eu
out="$PWD/out";rm -rf "$out";mkdir -p "$out"/{classes,lib}
export PATH="$BUILDTOOLS:$KOTLIN_HOME/bin:$PATH"
aapt package -f -M AndroidManifest.xml -S res -A ../web -I "$APIDIR/android.jar" -J "$out" -F "$out/base.apk"
javac --release 8 -d "$out/classes" "$out/R.java"
kotlinc -classpath "$APIDIR/android.jar:$out/classes" -jvm-target 1.8 Main.kt -d "$out/classes"
cd "$out"
jar cf app.jar -C classes .
d8 --release --min-api 28 --lib "$APIDIR/android.jar" --output . app.jar "$KOTLIN_HOME/lib/kotlin-stdlib.jar"
for abi_dir in "$LIBS"/*; do
 [ -d "$abi_dir" ] || continue
 abi=${abi_dir##*/}
 mkdir -p "lib/$abi"
 cp "$abi_dir"/*.so "lib/$abi/"
done
if [ ! -d "$LIBS/arm64-v8a" ]; then
 mkdir -p lib/arm64-v8a
 cp "$LIBS"/*.so lib/arm64-v8a/
fi
found=false
for abi_dir in lib/*; do
 [ -d "$abi_dir" ] || continue
 for name in liboffscript.so libspeech.so libwriter.so; do
  if [ ! -f "$abi_dir/$name" ]; then echo "Missing $name for ${abi_dir##*/}" >&2; exit 1; fi
 done
 found=true
done
if [ "$found" != true ]; then echo "No native libraries found in $LIBS" >&2; exit 1; fi
cp -r ../../licenses .
zip -qr base.apk licenses
zip -q base.apk classes.dex
zip -qr base.apk lib
zipalign -f -P 16 4 base.apk aligned.apk
apksigner sign --ks "$KEYSTORE" --ks-key-alias "$KEY_ALIAS" --ks-pass env:SIGN_PASS --out OffScript.apk aligned.apk
apksigner verify --verbose OffScript.apk
zipalign -c -P 16 4 OffScript.apk
