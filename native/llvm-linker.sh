#!/bin/bash
a=()
for arg in "$@";do case "$arg" in -lgcc_eh|-lgcc) ;; *)a+=("$arg");;esac;done
exec x86_64-w64-mingw32-clang "${a[@]}" -lunwind
