#!/bin/bash
set -eu
ROOT=$(cd "$(dirname "$0")";pwd)
case "$1" in
android) options="-DCMAKE_TOOLCHAIN_FILE=$NDK/build/cmake/android.toolchain.cmake -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=android-28 -DANDROID_STL=c++_static -DANDROID_SUPPORT_FLEXIBLE_PAGE_SIZES=ON" ;;
windows) options="-DCMAKE_SYSTEM_NAME=Windows -DCMAKE_SYSTEM_PROCESSOR=x86_64 -DCMAKE_C_COMPILER=x86_64-w64-mingw32-clang -DCMAKE_CXX_COMPILER=x86_64-w64-mingw32-clang++ -DCMAKE_RC_COMPILER=x86_64-w64-mingw32-windres -DCMAKE_SHARED_LINKER_FLAGS=-static" ;;
*) options="" ;;
esac
if [ "$2" = writer ];then backend=llama; engine="$PWD/llama";else backend=crispasr-lib; engine="$PWD/crisp";fi
cmake -S "$ROOT" -B "$1-$2" -G Ninja $options -DCMAKE_BUILD_TYPE=Release -DCMAKE_CXX_FLAGS_RELEASE="-O2 -DNDEBUG" -DPART="$2" -DENGINE="$engine" -DBACKEND="$backend"
cmake --build "$1-$2" --target "$2" -j${JOBS:-3}
