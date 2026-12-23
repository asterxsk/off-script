# Build notes

Use a Linux x86-64 build host with Rust 1.90, CMake, Ninja, GCC/G++, curl, tar, sha256sum and Python 3. Prebuilt offline assets and pinned model metadata are in the source. No model weights or private signing material are in this archive.

Run these commands from the extracted offscript directory. Native build folders are siblings of the source tree. For Windows or Android use the cross-compilation notes below after fetching dependencies.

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
cp -r "$SRC/licenses" "$SRC/models.json" linux-app/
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
cp -r "$SRC/licenses" "$SRC/models.json" windows-app/
```

Set LLVM_MINGW to the toolchain root for the copy step. The linker wrapper selects the LLVM unwind runtime.

## Android

Use NDK r27c, SDK platform 35, Android build tools 35.0.0, JDK 21, Kotlin 2.0.21, CMake and Ninja. The build creates one signed APK containing native libraries for ARM64, ARMv7, x86 and x86_64, with 16 KB ELF and APK alignment. Set ANDROID_HOME, NDK, APIDIR, BUILDTOOLS and KOTLIN_HOME to their absolute directories. APIDIR must contain android.jar. Use a separate local keystore and set KEYSTORE to its absolute path, KEY_ALIAS to the signing alias and SIGN_PASS to its password. Do not commit credentials.

```sh
rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android
export ANDROID_HOME=/absolute/path/to/Android/Sdk
export NDK="$ANDROID_HOME/ndk/27.2.12479018"
export APIDIR="$ANDROID_HOME/platforms/android-35"
export BUILDTOOLS="$ANDROID_HOME/build-tools/35.0.0"
export KOTLIN_HOME=/absolute/path/to/kotlin-compiler-2.0.21
export KEYSTORE=/absolute/path/to/offscript-release.jks
export KEY_ALIAS=offscript
export SIGN_PASS='your-keystore-password'
bash "$SRC/android/build-all.sh"
```

The resulting APK is `android/out/OffScript.apk`. GitHub Actions builds this Android APK for all four ABIs and does not build the desktop packages. Configure the `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEY_ALIAS` and `ANDROID_SIGNING_PASSWORD` repository secrets with the publisher's real signing key to attach the APK to a published release. Without them, the workflow produces an artifact signed with a one-run test key whose certificate subject is `Wrong Turn Publisher`; that subject is not proof of publisher identity, and the APK is not attached to a release or upgradeable by later builds.

## Tests and resources

From the source directory run `node tests/time.cjs` and `cargo test --locked --lib --manifest-path core/Cargo.toml`. The optional `python tests/ui.py` needs Python Playwright, CHROME set to a Chromium executable, an available loopback port 39764 and a Linux release launcher built under core/target/release. The test uses a temporary profile and a simulated microphone.

For the opt-in model test, set FIXTURES to a folder containing the two Android model files from models.json, the Linux libspeech.so and libwriter.so, and test.pcm as mono little-endian signed 16-bit audio at 16 kHz. The test creates test.raw. Run `cargo test --release --manifest-path core/Cargo.toml --lib inference -- --ignored --nocapture`.

To regenerate optional assets install the locked npm dependencies and place GeoNames cities15000.txt, admin1CodesASCII.txt and countryInfo.txt in the same working folder as node_modules. Run `python prepare.py .`. The bundled offline assets already contain this data. The optional manifest.py script queries the pinned revisions. Preserve the script order in web/index.html because the desktop launcher bundles these scripts into one response.
