# BAWK

**Private terminal chat with models recovered from Dogecoin and Litecoin.** Version 0.1.0.

Start with Flight. It fits in 299 KB and answers short English questions in character. For longer conversations switch to Flock, a 397 MB model. Both run on your CPU. No account, wallet, key, local server or blockchain node is needed.

## Start with the sharing ZIP

Unzip `BAWK-0.1.0-share.zip` on a Mac or Linux machine with Node.js 24 or later. Use a trusted copy and open a terminal in its folder. No npm registry, administrator access or shell profile changes are needed.

```sh
sh ./install.sh
"$HOME/.local/bin/bawk"
```

The installer verifies the archive and Flight before activating the command. If `$HOME/.local/bin` is on PATH, just type `bawk`. See [Sharing BAWK](SHARING.md) for SSH transfers. Get the checksums or installer from a source you trust independently of the transfer.

## Start on Apple silicon

1. Unzip one Mac edition and keep the BAWK folder together. The standalone builds target macOS 13.5 or later.
2. Open **Open BAWK.command** in Finder or run `./bawk` inside that folder. Type `Who are you?` and press Enter.
3. Try `/tokens` to inspect how the model chose each word or token. Press Esc, then use `/model` and the arrow keys to switch. Switching clears the previous conversation.

| Edition | Contents |
| --- | --- |
| `mac-arm64-offline.zip` | Both models and Node. No further installation or network access needed. |
| `mac-arm64.zip` | Flight, Node and the native Flock runner. Add Flock when wanted. |
| `mac-arm64-lite.zip` | Flight and the same runner. Supply Node.js 24. |
| `portable.tgz` | Flight and a WebAssembly Flock runner. Supply Node.js 24 and npm. Tested on Apple silicon and Linux ARM64. |
| `source.zip` | Sources, engine assets, tests, build instructions, verification notes and demo. Supply development tools and optionally Flock. |

Each filename begins with `BAWK-0.1.0-`. On macOS, compare `shasum -a 256 <archive>` with a trusted copy of the release checksums before opening. The Mac releases have no Developer ID distribution signature or Apple notarization. Gatekeeper may block a transferred copy.

## Portable installation

With Node.js 24 and the local archive, install in a user-writable npm prefix. This command needs no registry or install scripts.

```sh
npm install -g --offline --ignore-scripts ./BAWK-0.1.0-portable.tgz
bawk
```

The remaining examples use `bawk`. Mac folder users can use `./bawk`.

## Add Flock once

- **Already included** in the offline Mac edition. Open `/model` or start with `bawk chat flock`.
- **Have a file** already? Run `bawk import flock /path/to/bawk.gguf` to make a verified local copy. To avoid copying, set `BAWK_FLOCK_FILE` to the existing file's absolute path.
- **Need a download**? Exit chat and run `bawk pull flock`. On Mac you can also open **Install Flock.command** and type `yes`. The installer fetches public fragments from `index.noshi.cc`, checks them and verifies the reconstructed file. Run the same command again to resume.

Check the result with `bawk verify flock`. The file must match the [catalog](catalog.json) exactly. All 1,000 Litecoin birds combine into one model. An unrelated GGUF will fail verification. A missing or invalid file never triggers an automatic download.

## In the terminal

| Control | Action |
| --- | --- |
| `/` | Browse commands. Arrows move, Tab completes and Enter selects. |
| `/model` | Choose Flight or Flock. A failed switch keeps the current chat. |
| `/tokens` | Inspect four predictions for each generated token in the last reply. Use ← and → to step. |
| `/info` | Show the inscription, model hash and actual inference measurements. Flock includes context use. |
| `/clear` or Ctrl+L | Clear the conversation and last token trace. |
| Esc | Return to chat, clear a draft or interrupt generation. |
| `/help` · `/exit` | Show shortcuts or close BAWK. |

Use a UTF-8 terminal. The full chicken and BAWK lettering appear from 78 × 23 cells. A 100 × 32 window keeps the large header during replies. The compact view goes down to 38 × 14. Set `BAWK_MOTION=0` to stop mascot motion or `NO_COLOR=1` for the compact monochrome view. For plain text, use `bawk ask`.

## What stays private

Model bytes reach your computer once, bundled or installed separately. Your prompts and answers stay on that computer. BAWK keeps chat in memory and has no transcript file, telemetry, tool calls, update check or remote inference fallback. The standalone Mac launcher also applies OS restrictions to chat. The other editions rely on local application behavior.

Within the CLI only `pull` requests network data. File transfers such as SSH and the optional installer operate separately. A download host can see your network address, the public files requested and the timing. Use the offline edition or import a trusted copy to avoid contacting a model host. A compromised computer, terminal logging, shell history, swap, crash dumps or redirected output can still expose content. Keep private text out of shell arguments. Clearing a chat is not secure erasure.

Flight is a tiny character model. Flock is a quantized 0.6B model. Both can repeat themselves and invent facts. Check important answers independently.

See the [command reference](API.md) for scripting, limits, storage and recovery. The source edition includes `BUILD.md`, `DESIGN.md`, `PROOF.md` and `QA.md`.
