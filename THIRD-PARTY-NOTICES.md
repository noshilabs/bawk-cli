# BAWK CLI credits and notices

The [MIT license](LICENSE) covers the original BAWK CLI code. The BAWK name, logos, artwork, recordings, fonts, model weights, release data and third-party components retain their own terms. This page indexes the notices included with the project.

## Inference and terminal

| Component | Where it is used | Notice |
| --- | --- | --- |
| Vercel Labs TUI | Terminal interface and vendored subset | [Apache 2.0](notices/tui.txt) |
| llama.cpp and ggml | Native and WebAssembly inference | [MIT](notices/llama.cpp.txt) |
| Wllama | Portable file worker and WebAssembly bindings | [MIT](notices/wllama.txt) |
| Node.js | Included in the standalone Mac build | The standalone distribution contains `notices/node.txt` with the runtime and dependency licenses. |
| Geist Mono | Terminal recording and preview | [SIL Open Font License](notices/geist-mono-OFL.txt) |

## Models and release data

- [Qwen3.5 2B Heretic](notices/qwen-2b.txt) is the Qwen model adapted by saidutta69. The optional GGUF is recovered locally from Litecoin or supplied by the user.
- [Flock](notices/flock.txt) uses p-e-w’s Qwen3 0.6B Heretic, converted to GGUF by Noshi Labs. The weights are optional.
- Flight includes a small model and runtime recovered from Dogecoin. [Model provenance](PROOF.md) and the [catalog](catalog.json) identify the releases and hashes. The CLI license grants no additional rights to model files or inscription data.

The [0.2.0 release](https://github.com/noshilabs/bawk-cli/releases/tag/v0.2.0) includes the individual notices relevant to each build. The reference to `THIRD-PARTY-NOTICES.md` in that release points to this index.
