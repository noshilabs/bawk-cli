# BAWK 0.2.0 verification

**21 December 2026** · Apple silicon, Node.js 24.23.0. [How to reproduce](BUILD.md) · [Recovery evidence](PROOF.md) · [2B session](PREVIEW.md)

- The release suite passed 45 tests with both optional 2B fixtures and the Flock fixtures enabled. There were no skipped tests. The separate worker, catalog, Vercel TUI bundle, glyph and terminal checks also passed.
- An empty store pulled all 3,000 public Litecoin data bodies through `index.noshi.cc`. Installation, re-verification and an inference session succeeded. A guarded repeat pull reused the local file. Offline import from the archived bodies produced exactly the same 1,274,396,256 bytes.
- A fault-injection run recovered one absent and one corrupted fragment in each of 24 groups, including the short final group. It also revalidated and resumed after a damaged saved frame. A clean interrupted recovery stopped after 304 reads and completed after 2,697 additional reads. Three losses in one group failed closed.
- Both native and portable Qwen3.5 2B inference passed under a network guard. Prompt input, model selection, cancellation, token inspection, terminal resize and monochrome output were exercised. Timings in the recordings reflect the workload during capture.
- The retry tests used deterministic clocks and simulated response codes, timeouts, DNS, truncated streams, rate limiting and bad checksums. A loopback HTTPS test stopped at 2 MiB, automatically backed off after a 503, continued after a second dropped connection at 3 MiB, verified the complete Flock file, reused it with no request and rejected a redirect.
- A fresh prefix with spaces installed from a checkout without a package registry. The installer verified the runtime allowlist and Flight, accepted an identical repeat and left conflicting executables and linked install directories alone.
- With networking disabled, a non-root Ubuntu 24.04 ARM64 container ran 2B from both the source installer and the portable release on Node.js 24.24.0. It also exercised the Flight and Flock terminal screens. The standalone Mac build ran 2B with network access denied to chat and its native helper. The lite Mac build answered the same prompt with a system Node installation.
- A clean offline npm prefix installed the portable archive with scripts disabled. OpenSSH clients transferred the portable and Mac archives to and from a test peer with temporary keys. Repeat installs succeeded. Altered files were rejected.

The 2B index is unsigned. The checks establish byte equality against pinned release data. Chain inclusion and the integrity of a user's operating system require separate checks. The Windows code path has not been tested for this release.

---

# Archived verification for 0.1.0

The measurements below apply only to the earlier version and its two models.

**21 December 2026** · Tested on Apple M1 Pro, 16 GiB RAM, macOS 15.7.7, and Ubuntu 24.04 ARM64 in a local container. Standalone and Linux runtime checks used Node.js 24.24.0. [Build and test commands](BUILD.md) · [Original recovery evidence](PROOF.md) · [Watch the recording](recording/BAWK-live.mp4)

## Result

- **32/32 tests passed** in the macOS workspace with both real models and saved recovery fixtures. The native helper used three CPU threads. The suite included an 827-token input, oversized prompt rejection, context trimming, repeated generation, and cancellation followed by another prompt.
- **11/11 inference and interface tests passed again** with the WebAssembly engine forced. This is a second execution of a subset of the 32 tests. Greedy continuations can differ across the two backends.
- The lite, standalone and fully offline Mac archives ran through the actual `Open BAWK.command` launcher in isolated terminal sessions. Each exercised cancellation, model switching, clearing, bracketed paste, resizing and monochrome mode. The terminal returned from the alternate screen. The temporary home contained no files after the tests.
- Installed the portable tarball in a fresh npm prefix with the registry offline and scripts disabled. The sharing kit also installed without npm under a path containing spaces. Flight answered correctly. A truncated archive failed without replacing that installation.
- Real OpenSSH clients used a pipe-connected test peer with ephemeral keys and a pinned host key. The test transferred the portable package and Mac ZIP, repeated a transfer, ran the printed one-liner under sh and zsh, ran the documented SSH pipeline, and rejected mismatched bytes on both ends. No public host was used.
- Ubuntu ARM64 ran the extracted portable package as a non-root user with a read-only filesystem, all capabilities dropped and container networking disabled. Both models produced JSON answers. The terminal test exercised both token inspectors, a model switch, the timing chart, context meter and clean exit. A first fixed-delay script missed a chart on a slow start. The checked-in test now waits for each expected screen.
- In the previous build, a clean pull of the same public Flock release from `index.noshi.cc` took roughly 4 minutes on the test connection. The recovered 396,704,640 bytes matched the source GGUF, the offline package and the staged single-file object byte for byte. The standalone Mac runner then generated the demo’s 42-token first poem from the new managed copy with networking denied.
- The 44-second MP4 was replayed from 249 PTY output events. The export decoded through all 1,320 H.264 frames at 1920 × 1080 and 30 fps. Inspected the picker, prediction bars, chat, timing and detail screens. No model output is supplied by the recorder.

## Delivery

| Archive | Compressed bytes | Requires |
| --- | ---: | --- |
| Mac lite | 2,125,301 | Apple silicon, Node.js 24 |
| Mac standard | 41,685,755 | Apple silicon |
| Mac offline, both models | 438,390,566 | Apple silicon |
| Portable | 3,575,412 | Node.js 24 with WebAssembly JSPI |
| Sharing ZIP | 3,587,522 | Node.js 24 with WebAssembly JSPI |

The main CLI bundle is 103,575 bytes and the separate download entry point is 12,050 bytes before compression. These measurements exclude the engines, model files and notices. No runtime npm packages need to be fetched after delivery.

The worker, runtime and model digests were checked against the pinned build inputs. The release archive builder uses explicit file lists. It preserves the older candidate separately from this release.

The Mac runtime's bytes matched the checksum-verified upstream executable. macOS verified the original Node signature and the helper's local ad hoc signature. These are individual executable checks. The full distribution has no Developer ID signature or notarization. Check the supplied release-level `SHA256SUMS` for current archive hashes. Every archive also has its own content manifest.

## Local performance from the previous build

Median of three independent `ask` processes per row on the same Mac. All tests included process launch, reading and hashing the weights, loading the model and generating the reply. The OS file cache was available. The benchmarks used “Who are you?” for Flight and “Write three lines about a moonlit hen.” for Flock. They measure an entire one-shot invocation. The in-app timing starts after loading.

| Package and model | First output | Output complete | Sampled peak group RSS |
| --- | ---: | ---: | ---: |
| Standalone Mac, Flight | 98 ms | 108 ms | 67 MiB |
| Standalone Mac, native Flock | 521 ms | 1,003 ms | 622 MiB |
| Portable on Mac, Flight | 82 ms | 87 ms | 70 MiB |
| Portable on Mac, WebAssembly Flock | 2,162 ms | 3,617 ms | 891 MiB |

The benchmark samples the CLI process group approximately every 25 ms plus sampling overhead. RSS can count shared pages more than once and miss brief peaks. These figures are measurements on one machine. They establish no minimum RAM requirement or latency guarantee. Before disabling extra weight repacking the native Flock median was 962 MiB and 1,018 ms to first output.

In the recording, Flock generated 42 tokens in 610 ms. The follow-up used 123 of 1,024 context tokens including the reply, with a 393 ms first output and 44 tokens in 887 ms. Those observations include interactive token inspection. The chart is a relative view of recent per-token timings.

## Privacy and integrity checks

| Check | Result |
| --- | --- |
| Network attempt detector | A deliberate DNS lookup triggered the Node test guard. Model listing, inspection, verification, local generation and an already-present pull did not. |
| Standalone Mac profile | A test probe behind the packaged wrapper received EPERM for a loopback listener and file creation in chat, ask, models and verify. The child inherited the restrictions. Import and remove allowed writing while still denying the listener. |
| Session persistence | Unique test prompts left no files in the temporary terminal profile. Interrupting stdin returned 130 without echoing the partial prompt. No prompts are accepted as positional CLI arguments. |
| Terminal safety | Split terminal control strings, clipboard requests and bidi overrides were filtered. The UI handled 38 × 14 through 115 × 42 cells, an undersized terminal, multi-line input and Unicode editing. |
| Inference visualization | The Flight inspector reproduced “study” at 39.0% and “chase” at 31.7%. Both models produced four candidates per tested token. The selected token led each set and the probabilities did not exceed total mass one. |
| Saved records | The offline verifier reproduced the Dogecoin HTML, Flight decoder and weight file, and compared the Flock runtime and full GGUF against the Litecoin release. See [PROOF.md](PROOF.md). |
| Recovery | Rebuilt all 1,000 slots with one missing bird in every one of the 32 groups. Two missing in a group, a forged manifest and a corrupt fragment failed as expected. |
| Installer safety | A single changed byte could not replace a good managed model. Tests covered simulated disk exhaustion, a competing writer, forced process termination, stale lock recovery, linked files and non-regular inputs. |
| HTTPS mirror | Stopped an actual local TLS transfer after 2 MiB, resumed at the exact range and verified the result. Repeating the pull made no new request. Redirects and malformed ranges were rejected. A full-response restart was tested separately. |

## Release scope

These checks cover the specific test systems and saved chain evidence. They are not an independent security audit, complete packet trace or proof of secure erasure. The Linux container used an external read-only GGUF. Windows, Intel Mac, Linux x86-64, lower-memory devices, public CDN load and a fresh independent chain sync remain untested. These are local artifacts. This build did not publish packages or enable a public SSH server. The Mac distribution has no Developer ID signature or notarization.
