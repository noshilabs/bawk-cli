# BAWK CLI

Chat with models recovered from Dogecoin and Litecoin. BAWK runs them on your CPU and keeps the conversation in memory. No wallet, API key or inference server required.

[Get BAWK](https://github.com/noshilabs/bawk-cli/releases/latest) · [Watch a 44-second session](../PREVIEW.md) · [User guide](../README.md) · [Share over SSH](../SHARING.md)

![The BAWK terminal opens with the chicken, the Flight model and a local chat prompt](../recording/BAWK-startup.png)

## Run from GitHub

Use macOS or Linux with Node.js 24+, npm and a GitHub SSH key with repository access.

```sh
git clone git@github.com:noshilabs/bawk-cli.git
cd bawk-cli
npm ci --ignore-scripts
./bawk
```

Ask **Who are you?** and type `/tokens` to see the other words Flight considered. Press Esc to return to chat. Use `/model` to switch, `/info` for model provenance and timing, or `/exit` to quit.

To preview just the header before installing dependencies, run `cat glyph/terminal/BAWK-lockup.ans` from the checkout. See the [editable drawings](../glyph/projects/README.md) for the chicken and lettering.

## Install a build

Choose one archive from [Releases](https://github.com/noshilabs/bawk-cli/releases/latest). Verify its SHA-256 before opening it.

| If you have | Download | Start |
| --- | --- | --- |
| macOS or Linux with Node.js 24+ | `share.zip` | In `BAWK-share` run `sh ./install.sh` then `"$HOME/.local/bin/bawk"` |
| Apple silicon, macOS 13.5+ | `mac-arm64.zip` | Open **Open BAWK.command** inside the extracted folder |
| Apple silicon, macOS 13.5+, both models offline | `mac-arm64-offline.zip` | Open the same launcher |

Both Mac builds above include Node. The Mac releases have no Developer ID signature or Apple notarization. See the [installation guide](../README.md) for the lite and npm editions.

## Choose a model

- **Flight** comes with every build. This 299 KB Dogecoin model answers short prompts of up to 31 words.
- **Flock** supports longer chats. Its 397 MB Litecoin weights are optional. From a checkout, exit chat and run `./bawk pull flock`, or use `./bawk import flock /path/to/bawk.gguf` for an existing file. Then run `./bawk chat flock`.

The optional pull contacts a download host, which can see your IP address and file requests. Inference stays local. BAWK writes no chat logs. Shell history and terminal recording can still capture what you type.

## Develop

Run `npm test` for the standard suite. With Python 3.10+ available, `npm run pack:portable` builds the portable package and sharing kit in `dist/`. The [build guide](../BUILD.md) covers the optional native runner, model fixtures and release tests.

[Commands](../API.md) · [Architecture](../DESIGN.md) · [Onchain verification](../PROOF.md) · [Test results](../QA.md) · [Third-party notices](../notices/)
