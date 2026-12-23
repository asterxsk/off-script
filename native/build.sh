#!/bin/bash
set -eu
ROOT=$(cd "$(dirname "$0")";pwd)
build="$1-$2"
case "$1" in
android)
 abi="${3:-arm64-v8a}"
 case "$abi" in arm64-v8a|armeabi-v7a|x86|x86_64) ;; *) echo "Unsupported Android ABI: $abi" >&2; exit 2 ;; esac
 options="-DCMAKE_TOOLCHAIN_FILE=$NDK/build/cmake/android.toolchain.cmake -DANDROID_ABI=$abi -DANDROID_PLATFORM=android-28 -DANDROID_STL=c++_static -DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON"
 if [ "$abi" = armeabi-v7a ]; then options="$options -DGGML_LLAMAFILE=OFF"; fi
 if [ -n "${3:-}" ]; then build="$build-$abi"; fi
 ;;
windows) options="-DCMAKE_SYSTEM_NAME=Windows -DCMAKE_SYSTEM_PROCESSOR=x86_64 -DCMAKE_C_COMPILER=x86_64-w64-mingw32-clang -DCMAKE_CXX_COMPILER=x86_64-w64-mingw32-clang++ -DCMAKE_RC_COMPILER=x86_64-w64-mingw32-windres -DCMAKE_SHARED_LINKER_FLAGS=-static" ;;
*) options="" ;;
esac
if [ "$2" = writer ];then backend=llama; engine="$PWD/llama";else backend=crispasr-lib; engine="$PWD/crisp";fi
cmake -S "$ROOT" -B "$build" -G Ninja $options -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_FLAGS_RELEASE="-O2 -DNDEBUG" -DPART="$2" -DENGINE="$engine" -DBACKEND="$backend"
cmake --build "$build" --target "$2" -j${JOBS:-3}
