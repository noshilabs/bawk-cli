# BAWK CLI

**A private terminal for onchain language models.** BAWK 0.2.0 can rebuild Qwen3.5 2B Heretic from Litecoin, verify it locally and run it on your CPU. The Vercel TUI includes a model picker, a live download display and a token inspector. You can chat offline after installation. No wallet, API key or inference account required.

[Downloads](https://github.com/noshilabs/bawk-cli/releases/tag/v0.2.0) · [Terminal recording](https://github.com/noshilabs/bawk-cli/blob/main/PREVIEW.md) · [Commands](API.md) · [SSH sharing](SHARING.md)

## Install from GitHub

Use macOS or Linux, Git and Node.js 24+ with WebAssembly JSPI. For SSH, configure a GitHub SSH key first. Run one of the following in a directory without an existing `bawk-cli` checkout.

```sh
git clone --depth 1 --branch v0.2.0 git@github.com:noshilabs/bawk-cli.git && ./bawk-cli/install.sh
```

For a public download without a GitHub account, use HTTPS.

```sh
git clone --depth 1 --branch v0.2.0 https://github.com/noshilabs/bawk-cli.git && ./bawk-cli/install.sh
```

The installer verifies a fixed set of files, copies only the runtime into `~/.local/lib/bawk` and links `~/.local/bin/bawk`. It leaves unrelated commands, shell profiles and model storage alone. No npm install or sudo needed. The checksum file ships in the checkout, so obtain the code from a trusted source.

## Start 2B

```sh
"$HOME/.local/bin/bawk" pull 2b
"$HOME/.local/bin/bawk" chat 2b
```

If `~/.local/bin` is on PATH, type `bawk`. In the checkout or extracted Mac folder use `./bawk`. Without arguments BAWK opens a local 2B copy if present, otherwise the small Flight demo. It never downloads a model automatically.

The first `pull 2b` reads about 1.19 GB from `index.noshi.cc`, reconstructs 152 frames and writes a 1.27 GB GGUF. Allow at least 1.3 GB of disk space for a clean install, plus working memory for the runtime. The source and portable builds use single-threaded WebAssembly. On Apple silicon the native release runs the same model through llama.cpp.

**Pause and resume.** Ctrl+C pauses the pull. Repeat `bawk pull 2b` to continue. The loader shows progress, elapsed time, a time estimate, repair counts and retry countdowns. A failed connection, rate limit or temporary server error triggers a bounded retry. If a file is unavailable or damaged, BAWK can repair up to two fragments in each group of 128 when enough parity is available. It verifies the output before replacing the installed model. A repeat pull of a valid model makes no network request.

**Bring your own copy.** To avoid the gateway, use `bawk import 2b /path/to/model.gguf` or point `BAWK_2B_FILE` at an existing regular file. The file must match the [pinned GGUF](catalog.json). To rebuild offline, supply a directory of raw fragments named by ID or hash. `bawk verify 2b` reports the observed digest. `bawk remove 2b` prompts before deleting managed copies and unfinished transfers. It leaves your original files alone.

## Models and controls

| Selector | Model | Source | Disk |
| --- | --- | --- | ---: |
| `2b` | Qwen3.5 2B Heretic, Q4_K_M | Litecoin | 1.27 GB |
| `flight` | Flight, 420,690 parameters, up to 31 input words | Dogecoin, bundled | 299 KB |
| `flock` | Qwen3 0.6B Heretic, Q4_K_M | Litecoin | 397 MB |

`bawk models` lists all three releases. `bawk chat flight` works immediately. `bawk pull flock` adds Flock. Both GGUF models support a 1,024-token context and up to 128 new tokens. Model outputs can be wrong. Verify important answers independently.

| Control | Action |
| --- | --- |
| `/` | Browse commands. Arrows move, Tab completes and Enter selects. |
| `/model` | Switch models. A failed switch keeps the current chat. |
| `/tokens` | Inspect four predictions for each token in the last reply. Step with ← and →. |
| `/info` | Show model provenance, weight verification and inference timing. |
| `/clear` or Ctrl+L | Clear the conversation and last token trace. |
| Esc | Return to chat, clear a draft or interrupt generation. |
| `/help` or `/exit` | Show shortcuts or close BAWK. |

Use a UTF-8 terminal. The full chicken and lettering appear at 78 × 23 or larger. A 100 × 32 window keeps the header during replies. The compact view supports 38 × 14. Set `BAWK_MOTION=0` to stop animation or `NO_COLOR=1` for monochrome. For scripting, pipe a question to `bawk ask -m 2b --json`. Avoid placing sensitive text on a command line.

## Prebuilt packages

Choose a file from [Releases](https://github.com/noshilabs/bawk-cli/releases/latest) and compare its SHA-256 with a trusted copy of the release checksums before opening. Filenames start with `BAWK-0.2.0-`.

| Edition | How to start |
| --- | --- |
| `share.zip` | Unzip and run `sh ./install.sh` inside `BAWK-share`. Requires Node.js 24+. |
| `mac-arm64.zip` | On Apple silicon, macOS 13.5+, extract and open **Open BAWK.command**. Includes Node and the native runner. |
| `mac-arm64-lite.zip` | Same native runner. Provide Node.js 24+. |
| `portable.tgz` | Run `npm install -g --offline --ignore-scripts --no-audit --no-fund --prefix "$HOME/.local" ./BAWK-0.2.0-portable.tgz`. |
| `source.zip` | Extract, then run `./install.sh` inside `bawk-cli`. Developer tools are optional. |

All editions bundle Flight. Optional GGUFs are installed separately. Mac users can also run **Install 2B.command** in the Mac package. The Mac packages have no Developer ID signature or Apple notarization. Follow your device's normal trust policy.

## Privacy and trust

Only an explicit `pull` contacts a model host. It can see your network address, requested public files and timing. Git, SSH and package transfers operate separately. For local inference the weights must be available on the device. BAWK keeps conversation state in memory, writes no chat history, sends no telemetry and has no remote inference fallback. The standalone Mac launcher also applies OS restrictions. Terminal recording, shell history, redirected output, crash dumps, swap, synced storage and other local software can expose data. Clearing a session cannot guarantee erasure.

The included 2B recovery index is **unsigned**. The CLI compares it with a pinned digest and reads its maps as data. A matching hash verifies bytes relative to the chosen release. It does not independently prove chain inclusion or authenticate the publisher. See the [verification record](https://github.com/noshilabs/bawk-cli/blob/main/PROOF.md).

## License

The [MIT license](LICENSE) covers original BAWK CLI code. The BAWK name, artwork, fonts, recordings, model weights, release data and third-party code retain their respective terms. See [notices](https://github.com/noshilabs/bawk-cli/tree/main/notices) for model and dependency credits. The [build guide](https://github.com/noshilabs/bawk-cli/blob/main/BUILD.md) covers development and release tests.
