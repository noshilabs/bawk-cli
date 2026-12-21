#!/bin/sh
set -eu
# Local, offline build from the exact b13171 release. No code is fetched.
src=$(realpath "${1:?Pass the llama.cpp b13171 source directory}")
cd "$(dirname "$0")"
build=${BAWK_BUILD_DIR:-build}
case $(uname -s) in
  Darwin) platform=darwin; export MACOSX_DEPLOYMENT_TARGET=13.0 ;;
  Linux) platform=linux ;;
  *) echo 'Use the portable WebAssembly edition on this platform.' >&2; exit 2 ;;
esac
case $(uname -m) in
  arm64|aarch64) arch=arm64 ;;
  x86_64) arch=x64 ;;
  *) echo 'Use the portable WebAssembly edition on this CPU.' >&2; exit 2 ;;
esac
dest=bin/$platform-$arch
mkdir -p "$dest"
cmake -S . -B "$build" -G Ninja -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DLLAMA_SOURCE="$src"
cmake --build "$build" --parallel "${BAWK_JOBS:-4}" --target flock
strip -x -o "$dest/flock.new" "$build/flock"
if [ "$platform" = darwin ]; then codesign -s - -f "$dest/flock.new"; fi
mv "$dest/flock.new" "$dest/flock"
