# Building BAWK 0.2.0

Run from the `bawk-cli` source root. The developer tree is separate from the installed application. The archives contain no build-time npm dependencies and run no installation hooks.

## Install from a checkout

Run `./install.sh` to install with Node.js 24+ and no npm registry access. Run `./bawk` directly for development. These commands use the bundled Vercel Labs TUI subset built by `node tools/tui.mjs`. The original license is in `notices/tui.txt`. To reproduce the bundle after `npm ci --ignore-scripts` use `node tools/tui.mjs --check`.

`tools/setup.mjs` whitelists the runtime files and verifies `tools/runtime.sha256` before activating the command. After intentionally changing those files, review the diff, run `node tools/setup.mjs --manifest`, then `node tools/setup.mjs --check` and the tests. A hash list in a checkout detects accidental changes. The checkout itself must be trusted.

## Portable edition

Use Node.js 24 with WebAssembly JSPI, npm and Python 3.10 or later. The WebAssembly engine is included. Development setup may contact the npm registry. Chat never invokes npm.

```sh
node --version
npm ci --ignore-scripts
npm test
node tools/check-worker.mjs
npm run pack:portable
./bawk
```

The default tests skip only checks that require optional model or archive fixtures. A source checkout uses `./bawk` or `npm start`. Direct development commands require Node 24 on PATH. A downloaded Mac folder comes with its own runtime except in the lite edition.

[The Vercel Labs terminal framework](https://github.com/vercel-labs/tui) is pinned to `tui@0.5.3`. `runApp` drives the interface. BAWK uses terminal cells, native multiline editing, meters and sparklines. The chicken and logo are drawn with terminal glyphs. The app sleeps between updates. The lockfile also pins `esbuild-wasm@0.25.6`. The project npm settings omit optional platform compilers and suppress lifecycle scripts.

`npm run build` generates `dist/core` and two dependency reports. The builder checks the Flight model and decoder, rejects direct network dependencies in the UI bundle and keeps the downloader separate from the UI and inference code. Portable archives add the packaged wllama JS, a static Node worker adapter and compressed WebAssembly. The verifier recreates the worker source from pinned wllama and compares it byte for byte. The worker reads only the packaged runtime in memory. The program never evaluates code downloaded with a model.

## Bring the 2B model

```sh
./bawk pull 2b
./bawk verify 2b
./bawk chat 2b
```

To work offline, use `BAWK_2B_FILE` pointing to an exact, regular GGUF file. Test data and large weights are external. The optional fixture test below damages a checkpoint, removes or damages 48 fragments, reconstructs the model and verifies both the preferred local runtime and WebAssembly under a network guard. Allow 1.3 GB for its temporary output, plus space for the fixtures.

```sh
BAWK_TEST_2B_PARTS=/path/to/fragments BAWK_TEST_2B_FILE=/path/to/model.gguf node --test tests/two.test.mjs
```

The fragment directory accepts raw bodies named by inscription ID or pinned hash. See [PROOF.md](PROOF.md) for the reconstruction details.

## Bring the Flock model

Use one of the following. Omit this step for Flight-only development.

```sh
./bawk import flock /absolute/path/to/bawk.gguf
# Or point directly at the existing file for this shell
export BAWK_FLOCK_FILE=/absolute/path/to/bawk.gguf
# Or, with no local file and the override unset, use ./bawk pull flock
./bawk verify flock
```

For development inside the original `noshi-media` workspace, the local file is `../BAWK-Lab/weights/bawk.gguf`. The source archive includes no Flock weights. The CLI also recognizes `models/flock.gguf` relative to the installed application. The [catalog](catalog.json) and [recovery notes](PROOF.md) identify the required bytes.

## Native CPU runner

Use a C++17 toolchain, CMake 3.20 or newer and Ninja. For the Mac release build on Apple silicon with the Apple command line tools. Use the original [llama.cpp b13171 source](https://github.com/ggml-org/llama.cpp/releases/tag/b13171) for commit `88405c1af`. The reference source tarball had SHA-256 `87436fb8d5c089eb4949cb6cc5374108dfb30617b9f57cf4f886295cc4133499`. Compare your source provenance before building.

```sh
sh native/build.sh /path/to/llama.cpp-b13171
otool -L native/bin/darwin-arm64/flock
./bawk chat flock
BAWK_ENGINE=wasm ./bawk chat flock
```

The build does not fetch dependencies. It links llama.cpp and ggml statically, with server, network, RPC, GPU and runtime backend loading features disabled. The helper uses the already-verified file descriptor, three CPU threads, a single output distribution and 128-token microbatches. It uses mapped quantized weights without CPU repacking. The native executable is optional in a source tree. On Linux, the build script can also target the local architecture. The released Linux path is WebAssembly. The Mac packages include only the native runner.

## Release checks

```sh
BAWK_TEST_FLOCK=1 node --test --test-concurrency=1 tests/*.test.mjs
BAWK_ENGINE=wasm BAWK_TEST_FLOCK=1 node --test --test-concurrency=1 tests/live.test.mjs tests/terminal.test.mjs
python3 -I tests/pty.py
node tests/mirror.mjs
```

The PTY test needs a Unix terminal and a valid Flock file in the application or supplied through `BAWK_FLOCK_FILE`. It isolates its home and store. Use `BAWK_TEST_DIR` to test an extracted Mac folder. The optional mirror test needs OpenSSL, a valid Flock file and permission to bind a temporary HTTPS listener on loopback. It does not contact a remote server.

`npm run test:release` additionally expects the sibling `BAWK-Lab` and `research/dogecoin-llm` projects, their saved releases, Python recovery tools and a valid local Flock model. `node check-catalog.mjs` verifies the Flight and Flock archives and the 2B recovery index without network requests. The full archive fixtures are deliberately excluded from the source download.

On Apple silicon, extract a standalone Mac package to `dist/BAWK` and run `node tests/mac-sandbox.mjs` from a shell that can create sandbox profiles. The test uses a temporary copy of the release launcher and a controlled probe in place of the app. It checks file creation and binding a loopback listener in both the main process and a child.

On Linux, point `BAWK_TEST_DIR` at the extracted portable `package` folder and `BAWK_FLOCK_FILE` at the GGUF. Run `node tests/linux-pty.mjs` with util-linux `script` available. The test waits for the model and charts before sending the next keys. It can run on a read-only system with networking disabled.

For a local timing sample run `python3 -I tools/benchmark.py`. Set `BAWK_TEST_DIR` to the target installation. For the portable package, also set `BAWK_NODE` to an absolute Node executable. The script measures three fresh processes per model. On macOS, `ps` samples only each new benchmark process group. Results and limits are in [QA.md](QA.md).

## Mac archives and checksums

The regular and offline builds embed the official [Node.js v24.24.0 Apple silicon runtime](https://nodejs.org/dist/v24.24.0/node-v24.24.0-darwin-arm64.tar.xz). Verify the [upstream checksum list](https://nodejs.org/dist/v24.24.0/SHASUMS256.txt) and runtime provenance. The reference archive hash is `b44dda7ea8b483f634fc68905757ce3f75f20a52467d748a12dfc364eb605960`. The packaging tool checks the extracted executable and license against pinned hashes. Node's own signature does not sign BAWK.

```sh
export BAWK_NODE_DIR=/absolute/path/to/node-v24.24.0-darwin-arm64
export BAWK_FLOCK_FILE=/absolute/path/to/bawk.gguf
npm run build
python3 -I tools/package.py portable mac source
(cd dist && shasum -a 256 -c SHA256SUMS)
```

The `offline` target produces all three Mac editions. Use `mac` instead for the two smaller editions without packaging Flock. The `source` target includes the [demo](recording/README.md), test tools and documentation. Archive creation uses explicit inputs, stable ordering, file permissions and fixed timestamps. The same toolchain and identical inputs are required for bitwise comparison. The build does not publish, modify a wallet or sign with distribution credentials.

Use `shasum -a 256 -c SHA256SUMS` in an extracted folder before use. The external checksum list needs a trusted distribution channel. The Mac distribution has no Developer ID signature or Apple notarization. See [Sharing BAWK](SHARING.md) for the private SSH workflow.

## Optional public-file staging

`node tools/stage-mirror.mjs 2b` or `node tools/stage-mirror.mjs flock` creates or verifies one file in `dist/mirror/v1/weights/<SHA-256>` using a valid local model. This does not publish anything. A future operator can serve this file unchanged from a static HTTPS origin with byte-range support. See [distribution design](DESIGN.md) and [download behavior](API.md#distribution). Never expose the entire build or workspace through a file server.


## Header, installer and SSH checks

The shipped header is precomputed. `node tools/mark.mjs` regenerates `src/mark.mjs` from the modular glyph shapes. `node tools/mark.mjs --check` verifies it. Two automated tests check the TUI colors, positions, stable lettering and chicken motion. No font assets or drawing tools are loaded in chat.

Packaging the portable edition also produces `dist/install.sh` and `dist/BAWK-0.2.0-share.zip`. The shell installer embeds the expected SHA-256 of the tarball, and of the Mac ZIP when built. The sharing ZIP defaults to a local same-folder install. The installer checks a separate source only when the operator selects one. A private transfer needs an existing SSH login with shell access. An SSH server is never created.

Run the optional transfer check after packaging with `python3 -I tests/ssh.py`. It needs OpenSSH, Python 3 and Go 1.23 or newer with its build-time modules. Go can fetch the pinned test dependencies on first use. The test generates throwaway client and host keys. It connects an OpenSSH client to a test peer through pipes, pins the test host key and uses temporary homes. It covers repeat uploads, non-overwrite behavior, tampering, both installation paths and the literal command from the guide. The Go fixture is excluded from runtime downloads.

Packaging never uploads anything. To prepare an explicitly hosted build, supply `BAWK_DOWNLOAD_URL` with the exact HTTPS directory when invoking `tools/package.py`. This changes the default source of that installer and its kit checksum. A local install is still available with `--local DIR`. Keep any publication to the audited release files, and share trusted digests separately.
