#!/bin/sh
# Install the runtime shipped in this checkout. No registry, network or sudo.
set -eu
umask 077
unset NODE_OPTIONS NODE_DEBUG NODE_DEBUG_NATIVE NODE_V8_COVERAGE NODE_REDIRECT_WARNINGS NODE_COMPILE_CACHE
here=$(CDPATH= cd -P "$(dirname "$0")" && pwd)
case "$#" in
  0) ;;
  *) echo 'Run ./install.sh from the checkout. Set BAWK_PREFIX for a custom location.' >&2; exit 2 ;;
esac
for runtime in /opt/homebrew/opt/node@24/bin/node /usr/local/opt/node@24/bin/node node; do
  if command -v "$runtime" >/dev/null 2>&1 && "$runtime" -e 'process.exit(+process.versions.node.split(".")[0]>=24 && typeof WebAssembly.Suspending==="function" ? 0 : 1)' </dev/null 2>/dev/null; then
    exec "$runtime" "$here/tools/setup.mjs"
  fi
done
echo 'Install Node.js 24+ with WebAssembly JSPI or use the standalone Apple silicon build.' >&2
exit 3
