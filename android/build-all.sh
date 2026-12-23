#!/usr/bin/env bash
set -euo pipefail

SRC=$(cd "$(dirname "$0")/.."; pwd)
ANDROID_HOME="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
: "${ANDROID_HOME:?Set ANDROID_HOME or ANDROID_SDK_ROOT}"
NDK="${NDK:-$ANDROID_HOME/ndk/27.2.12479018}"
: "${KEYSTORE:?Set KEYSTORE to the signing keystore path}"
: "${KEY_ALIAS:?Set KEY_ALIAS to the signing alias}"
: "${SIGN_PASS:?Set SIGN_PASS to the signing password}"

export ANDROID_HOME NDK
export BUILD_ROOT="${BUILD_ROOT:-$SRC/../offscript-android-build}"
export CARGO_TARGET_DIR="$BUILD_ROOT/cargo"
export RUSTFLAGS="${RUSTFLAGS:+$RUSTFLAGS }-C link-arg=-Wl,-z,max-page-size=16384"
export PATH="$NDK/toolchains/llvm/prebuilt/linux-x86_64/bin:$PATH"

ENGINE_ROOT="$BUILD_ROOT/engines"
export LIBS="$BUILD_ROOT/libs"
mkdir -p "$ENGINE_ROOT" "$LIBS"
if [ ! -d "$ENGINE_ROOT/crisp" ]; then
 (cd "$ENGINE_ROOT" && bash "$SRC/native/fetch.sh")
fi

build_abi() {
 local abi="$1" target linker omp_arch
 case "$abi" in
  arm64-v8a)
   target=aarch64-linux-android
   linker=aarch64-linux-android28-clang
   omp_arch=aarch64
   export CARGO_TARGET_AARCH64_LINUX_ANDROID_LINKER="$linker"
   ;;
  armeabi-v7a)
   target=armv7-linux-androideabi
   linker=armv7a-linux-androideabi28-clang
   omp_arch=arm
   export CARGO_TARGET_ARMV7_LINUX_ANDROIDEABI_LINKER="$linker"
   ;;
  x86)
   target=i686-linux-android
   linker=i686-linux-android28-clang
   omp_arch=i386
   export CARGO_TARGET_I686_LINUX_ANDROID_LINKER="$linker"
   ;;
  x86_64)
   target=x86_64-linux-android
   linker=x86_64-linux-android28-clang
   omp_arch=x86_64
   export CARGO_TARGET_X86_64_LINUX_ANDROID_LINKER="$linker"
   ;;
 esac

 rustup target add "$target"
 (
  cd "$ENGINE_ROOT"
  bash "$SRC/native/build.sh" android speech "$abi"
  bash "$SRC/native/build.sh" android writer "$abi"
 )
 cargo build --release --locked --lib --target "$target" --manifest-path "$SRC/core/Cargo.toml"

 local omp_lib=""
 for candidate in "$NDK"/toolchains/llvm/prebuilt/linux-x86_64/lib/clang/*/lib/linux/"$omp_arch"/libomp.so; do
  if [ -f "$candidate" ]; then omp_lib="$candidate"; break; fi
 done
 if [ -z "$omp_lib" ]; then echo "Could not locate libomp.so for $abi in $NDK" >&2; return 1; fi

 local abi_libs="$LIBS/$abi"
 mkdir -p "$abi_libs"
 cp "$CARGO_TARGET_DIR/$target/release/liboffscript.so" \
  "$ENGINE_ROOT/android-writer-$abi/libwriter.so" \
  "$ENGINE_ROOT/android-speech-$abi/libspeech.so" \
  "$omp_lib" "$abi_libs/"
 llvm-strip "$abi_libs"/*.so
}

for abi in arm64-v8a armeabi-v7a x86 x86_64; do
 echo "Building Android ABI: $abi"
 build_abi "$abi"
done

cd "$SRC/android"
bash build.sh
