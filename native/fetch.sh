#!/bin/bash
# Run in an empty build folder. Fetch the source snapshots used by 0.0.1.
set -euo pipefail
unpack(){
    if [ -e "$2" ]; then echo "Refusing to overwrite $2" >&2; exit 1; fi
    mkdir "$2"
    curl --retry 3 -fsSL "https://codeload.github.com/$1/tar.gz/$3" -o "$2.tar.gz"
    echo "$4  $2.tar.gz" | sha256sum -c -
    tar xzf "$2.tar.gz" -C "$2" --strip-components=1
}
unpack CrispStrobe/CrispASR crisp eda0e65bd2cf773c2fbf4b84590a2760a504088c cd5aa49c266486ccd705114d47b104f0f79dc113e33ade60d491661525cfdf34
unpack CrispStrobe/ggml ggml 78f79429f4ed1a4051ca880b0c01a543f1e7ebff 0bc651a4df44e6c007ac5cdb28938c29026c092a521aee2f81e24f678a768a3a
unpack ggml-org/llama.cpp llama 0dc1839057881c3e00f5dcfc8f957153586b2d6d f14ce8e9c1583f0b2fda087fe4d585f12e5d9fd2cba123b334142774e6e214d6
unpack CrispStrobe/c2pa-audio c2pa 70acf8e147978d9e28f5e119f0785a0d89cf0a04 c47859a250a81c06f7960e44c78f5429165bfbe79c6e70452026925c3a7c49a4
cp -a ggml/. crisp/ggml/
cp -a c2pa/. crisp/third_party/c2pa-audio/
# Resolve CrispASR paths relative to its source tree when built as a subproject.
sed -i 's|${CMAKE_SOURCE_DIR}|${CMAKE_CURRENT_SOURCE_DIR}/..|g' crisp/src/CMakeLists.txt
sed -i 's|"sha256.h"|"../../third_party/c2pa-audio/src/sha256.h"|' crisp/src/core/crispasr_sha256.h
