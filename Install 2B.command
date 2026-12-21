#!/bin/sh
set -eu
cd "$(dirname "$0")"
printf '%s\n' 'BAWK  ·  Qwen3.5 2B Heretic' '' \
  'Rebuild the 1.27 GB model from public Litecoin fragments.' \
  'The gateway at index.noshi.cc can see your IP address and file requests.' \
  'Your chat runs on this Mac. Press Ctrl+C to pause, then run this again to resume.' ''
printf 'Install and open 2B? Type yes to continue › '
read -r answer || exit 0
[ "$answer" = yes ] || exit 0
./bawk pull 2b
exec ./bawk chat 2b
