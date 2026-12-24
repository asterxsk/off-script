# Build notes

Use a Linux x86-64 build host with Rust 1.90, CMake, Ninja, GCC/G++, curl, tar, sha256sum and Python 3. Prebuilt offline assets and pinned model metadata are in the source. No model weights or private signing material are in this archive.

Run these commands from the repository root. Native build folders are siblings of the source tree. For Windows or Android use the cross-compilation notes below after fetching dependencies.

```sh
export SRC="$PWD"
mkdir ../engines
cd ../engines
bash "$SRC/native/fetch.sh"
bash "$SRC/native/build.sh" linux speech
bash "$SRC/native/build.sh" linux writer
cargo build --release --locked --bin offscript --manifest-path "$SRC/core/Cargo.toml"
mkdir linux-app
cp "$SRC/core/target/release/offscript" linux-speech/libspeech.so linux-writer/libwriter.so linux-app/
cp -r "$SRC/LICENSE" "$SRC/licenses" "$SRC/models.json" linux-app/
```

The fetch script checks the source archive hashes, sets the two CrispASR submodule paths and adjusts two upstream include paths for the embedded build. The writer and speech backends use separate shared libraries to isolate their ggml dependencies. The native build uses three jobs by default. Override JOBS as appropriate.

## Windows x64

Install the LLVM MinGW UCRT x86-64 cross compiler, tested with the 20250114 release, and put its bin directory on PATH. From engines run the following.

```sh
rustup target add x86_64-pc-windows-gnu
export CARGO_TARGET_X86_64_PC_WINDOWS_GNU_LINKER="$SRC/native/llvm-linker.sh"
bash "$SRC/native/build.sh" windows speech
bash "$SRC/native/build.sh" windows writer
cargo build --release --locked --bin offscript --target x86_64-pc-windows-gnu --manifest-path "$SRC/core/Cargo.toml"
mkdir windows-app
cp "$SRC/core/target/x86_64-pc-windows-gnu/release/offscript.exe" windows-app/OffScript.exe
cp windows-speech/speech.dll windows-writer/writer.dll "$LLVM_MINGW/x86_64-w64-mingw32/bin/libunwind.dll" windows-app/
cp -r "$SRC/LICENSE" "$SRC/licenses" "$SRC/models.json" windows-app/
```

Set LLVM_MINGW to the toolchain root for the copy step. The linker wrapper selects the LLVM unwind runtime.

## Android ARM64

Use NDK r27c, SDK platform 35, Android build tools 35.0.0, JDK 21 and Kotlin 2.0.21. Set NDK, APIDIR, BUILDTOOLS and KOTLIN_HOME to their absolute directories. APIDIR must contain android.jar. Use a separate local keystore and set KEYSTORE to its absolute path, KEY_ALIAS to the signing alias and SIGN_PASS to its password. Do not commit credentials. The package script recreates android/out.

```sh
rustup target add aarch64-linux-android
export PATH="$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin:$PATH"
export CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER=aarch64-linux-android28-clang
bash "$SRC/native/build.sh" android speech
bash "$SRC/native/build.sh" android writer
RUSTFLAGS="-C link-arg=-Wl,-z,max-page-size=16384" cargo build --release --locked --lib --target aarch64-linux-android --manifest-path "$SRC/core/Cargo.toml"
export LIBS="$PWD/arm"
mkdir -p "$LIBS"
cp "$SRC/core/target/aarch64-linux-android/release/liboffscript.so" android-writer/libwriter.so android-speech/libspeech.so "$NDK"/toolchains/llvm/prebuilt/linux-x86_64/lib/clang/*/lib/linux/aarch64/libomp.so "$LIBS/"
llvm-strip "$LIBS"/*.so
cd "$SRC/android"
bash build.sh
```

## Tests and resources

From the source directory run `node tests/time.cjs` and `cargo test --locked --lib --manifest-path core/Cargo.toml`. The optional `python tests/ui.py` needs [Playwright and Chromium](CONTRIBUTING.md#run-the-desktop-ui-smoke-test), an available loopback port 39764 and a Linux release launcher built under core/target/release. The test uses a temporary profile and a simulated microphone.

For the opt-in model test, set FIXTURES to a folder containing the two Android model files from models.json, the Linux libspeech.so and libwriter.so, and test.pcm as mono little-endian signed 16-bit audio at 16 kHz. The test creates test.raw. Run `cargo test --release --manifest-path core/Cargo.toml --lib inference -- --ignored --nocapture`.

To regenerate optional assets install the locked npm dependencies and place GeoNames cities15000.txt, admin1CodesASCII.txt and countryInfo.txt in the same working folder as node_modules. Run `python prepare.py .`. The bundled offline assets already contain this data. The optional manifest.py script queries the pinned revisions. Preserve the script order in web/index.html because the desktop launcher bundles these scripts into one response.

## Android update compatibility

Keep the package ID and signing key consistent across releases. Increase both versionCode and the three-part numeric versionName in AndroidManifest.xml. For version X.Y.Z publish a GitHub release under a matching vX.Y.Z tag with an asset named OffScript-vX.Y.Z-Android-arm64.apk. The Android updater considers the 30 most recent public releases, including previews. It checks size, SHA-256 when provided by GitHub, package name, Android version code, version name and signing certificate before handing the APK to the system installer.

Use AAPT2 and package the four ARM64 libraries uncompressed and 16 KB aligned. The Android build runs tests/android-apk.py to validate the layout. Run the touch UI checks with `python tests/mobile.py` in the same Playwright environment as the desktop test. To test the release selector on a JVM after building Android, set JSON_JAR to the local org.json jar and run from the repository root.

```sh
kotlinc -classpath "$JSON_JAR:$APIDIR/android.jar:android/out/classes" android/Updates.kt tests/ReleaseTest.kt -d android/out/update-tests
java -cp "android/out/update-tests:$JSON_JAR:$KOTLIN_HOME/lib/kotlin-stdlib.jar:$APIDIR/android.jar:android/out/classes" app.offscript.ReleaseTestKt
```
