#!/bin/sh
set -eu
cd "$(dirname "$0")"
printf '%s\n' 'BAWK  ·  Flock for Litecoin' '' \
  'This installs a 397 MB model on this Mac.' \
  'If it is missing, BAWK downloads public fragments from index.noshi.cc.' \
  'The gateway can see your address and which files you request.' \
  'The chat stays on your computer.' ''
printf 'Install and open Flock? Type yes to continue › '
read -r answer || exit 0
[ "$answer" = yes ] || exit 0
./bawk pull flock
exec ./bawk chat flock
