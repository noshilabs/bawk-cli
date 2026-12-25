# BAWK CLI

**Run Qwen3.5 2B Heretic from Litecoin in your terminal.** Recover the model once, then chat on your CPU, including offline. No wallet, account, API key or hosted inference service required for chat.

[Download v0.2.0](https://github.com/noshilabs/bawk-cli/releases/tag/v0.2.0) · [Terminal preview](../PREVIEW.md) · [User guide](../README.md) · [SSH sharing](../SHARING.md) · [Model verification](../PROOF.md)

[![The BAWK terminal with the chicken, Qwen3.5 2B Heretic and a real local answer](https://raw.githubusercontent.com/noshilabs/bawk-cli/refs/heads/main/recording/BAWK-2B.png)](../recording/BAWK-2B.png)

## Install over SSH

Use macOS or Linux with Git, Node.js 24+ with WebAssembly JSPI, and a GitHub SSH key. The tagged checkout includes the Vercel TUI runtime. Installation uses local files, needs no npm or sudo and leaves your shell profile unchanged.

```sh
git clone --depth 1 --branch v0.2.0 git@github.com:noshilabs/bawk-cli.git && ./bawk-cli/install.sh
```

For a public download without a GitHub key, use HTTPS.

```sh
git clone --depth 1 --branch v0.2.0 https://github.com/noshilabs/bawk-cli.git && ./bawk-cli/install.sh
```

## Chat with 2B

```sh
"$HOME/.local/bin/bawk" pull 2b
"$HOME/.local/bin/bawk" chat 2b
```

If `~/.local/bin` is on your PATH, use `bawk`. Running it without arguments starts the installed 2B model or the small bundled Flight demo. In chat, use `/model` to switch, `/tokens` to inspect the last answer, `/info` for provenance and `/exit` to quit.

The first `pull 2b` reads about **1.19 GB** through `index.noshi.cc` and writes one **1.27 GB** GGUF. Watch the fragment counter, progress bar and time estimate. Temporary failures retry automatically. Press Ctrl+C to pause, then repeat the command to resume. The CLI checks each saved frame and verifies the complete model before activating it.

[![BAWK showing verified Litecoin fragments and an estimated time remaining](https://raw.githubusercontent.com/noshilabs/bawk-cli/refs/heads/main/recording/BAWK-pull.png)](../recording/BAWK-pull.png)

[See the retry countdown and repair test](../PREVIEW.md#retry-and-repair-test).

The pinned, unsigned index describes 3,000 data fragments and 48 repairs. Up to two missing or damaged fragments can be recovered per group of 128 when enough repair data is available. A matching hash checks file contents. Independent inclusion checks require a separate Litecoin index.

## Privacy

During a pull, the gateway sees your IP address and the files requested. To skip network access entirely, import the exact release with `bawk import 2b /path/to/model.gguf`. Chat runs locally and BAWK saves no transcript. Your terminal, shell history, swap and operating system can still retain data.

## Other ways to run

- Apple silicon users can download the standalone Mac build from [Releases](https://github.com/noshilabs/bawk-cli/releases/latest). It includes Node and the native llama.cpp runner. The archive has no Apple Developer ID signature or notarization.
- `bawk chat flight` runs the bundled 299 KB Dogecoin model. `bawk pull flock` adds the optional 397 MB Qwen3 0.6B Heretic model.
- Developers can run `npm ci --ignore-scripts` and `npm test` in a fresh checkout. See the [build guide](../BUILD.md) for optional integration tests.

[CLI reference](../API.md) · [Architecture](../DESIGN.md) · [Test results](../QA.md) · [Glyph artwork](../glyph/projects/README.md)

Original CLI code is available under the [MIT license](../LICENSE). Models, artwork, recordings and [third-party code](../THIRD-PARTY-NOTICES.md) retain their respective terms.
