# BAWK product and distribution design

The first-run experience works without a model download. Flight adds 298,664 bundled weight bytes for short questions. When an exact local 2B file is available, BAWK starts Qwen3.5 2B Heretic by default. The user can override the choice with `bawk chat MODEL`, choose a model from `/model` or inspect the installed set with `bawk models`. No selection starts a network request.

A fresh checkout needs no runtime dependency download. An explicit `pull`, GGUF import, local readback or existing verified file supplies the larger model. Reusing local weights keeps the cost of an extra turn on the user's machine. Fetching layers on every launch would create more traffic and an ongoing dependency.

## Runtime boundaries

```text
terminal ⇄ Vercel TUI ⇄ session in memory ⇄ Flight decoder
                                          └─ 2B or Flock helper over pipes

explicit pull → HTTPS downloader → staging → verify → managed model
local import → readback or GGUF  → staging → verify → managed model
```

- The shipped catalog pins the model bytes and inscription IDs. On-chain provenance concerns model distribution. The chains see no conversation messages or chat transactions. [Release evidence](PROOF.md) describes what was checked against saved records.
- Flight uses the original JS decoder and a single bundled model. Each GGUF engine uses a verified open file descriptor and a local CPU process. No HTTP inference server, account system or socket is needed.
- The native helper runs one model for a session. It clears the inference cache after each turn. The UI sends the current bounded history explicitly. Dropping older turns is visible. Switching models resets context. A cancelled GGUF generation terminates that worker, and the CLI reloads the selected model.
- `/tokens` uses actual next-token predictions. `/info` and token-time charts use actual measurements. These views do not need an API or additional tracing service. Only the last reply keeps prediction details.
- The network component is a separate executable entry point. Its child process receives the model alias, an optional public origin, display flags and a storage directory. It gets no chat input or inherited authentication environment. Destination hosts still see request metadata.
- Privacy assumes a trusted local device, software package and filesystem. A digest verifies content against a catalog the user already trusts. It cannot authenticate an attacker-controlled replacement package. Device monitoring, swap and terminal recording remain outside BAWK's control.

## Recovery and failure behavior

The 2B index is a small, unsigned file distributed with the CLI. The decoder reads the pinned fragment IDs and hashes as data. The 1.19 GB packed stream is processed in order. The decoder holds one 128-fragment group for optional parity recovery, a partial encoded frame and a decoded frame. It never needs a second, full compressed copy on disk. Up to four concurrent readers share rate-limit cooldowns. The output doubles as the checkpoint. Resume rehashes complete decoded frames, truncates only the unfinished staging suffix and continues from the packed offset. Final verification covers every byte, even if the downloader reuses the whole file.

Both GGUFs use per-model locks and a final atomic rename. A download cannot overwrite an external file. A failed model switch preserves the prior session. No configuration, model metadata or server response can silently opt a user into remote inference.

## How it scales

```text
Release    chain readback → verify exact weights → stage immutable file
Install    static mirror or offline copy → local hash check → local store
Chat       keyboard ⇄ local engine + verified weights ⇄ terminal
```

**Traffic grows with first installs and replacement downloads.** A million additional turns on installed machines generate zero BAWK chat requests and require zero BAWK inference capacity. Device owners supply compute, RAM and power. Software maintenance and file delivery still cost money.

| Scenario | Model payload delivered |
| --- | ---: |
| 100,000 CLI installs, Flight included | 29.87 GB |
| 10,000 users recover 2B through the gateway | 11.91 TB additional |
| 100,000 users recover 2B through the gateway | 119.07 TB additional |
| 100,000 users fetch a single-file 2B GGUF | 127.44 TB additional |
| 10,000 of those users also install Flock | 3.97 TB additional |
| All 100,000 users install Flock | 39.67 TB additional |
| One million users install Flock | 396.70 TB additional |

Decimal units. Each row assumes one transfer per device, excluding runtime, packaging, retries, updates and protocol overhead. For a budget, multiply downloaded GB by the provider's delivered-GB rate and add request, storage and origin charges. A CDN reduces origin traffic. Users still receive the full artifact.


## Distribution economics

A healthy 2B pull uses 3,000 small reads. At 100,000 first installs that is 300 million requests. One immutable, cacheable GGUF per release brings this to approximately 100,000 full transfers, at the cost of about 83.7 MB more per 2B install. Range requests and retries add traffic. The local import path also supports offline or shared distribution.

The [measured recovery path](PROOF.md#distribution-measurement) needs 1,002 healthy responses and 385,943,865 bytes per clean Flock installation. Four simultaneous reads per installer limit concurrency. An interrupted install can reuse verified slots. The gateway has no role in chat.

For a broad rollout, prefer a static single-file object served by an HTTPS cache with range support. The single Flock GGUF is about 10.8 MB larger per install. At 100,000 clean Flock installs, this changes 100.2 million object requests into about 100,000 full downloads. Resumes and retries add requests. Preserve the exact public hash and leave both the original recovery path and local import available. The [build guide](BUILD.md) covers staging. No public mirror is deployed by this release.

A mirror should serve the GGUF with no transformation, support `Accept-Ranges: bytes` and exact `Content-Length`, and use immutable cache keys. Disable cookies, application tracking and request-body logging. A CDN or gateway can still see addresses, times and public object IDs. Measure cold- and warm-cache delivery, interruptions and origin costs in an authorized staging environment before advertising scale.

## If no bytes can reach the computer

These model engines require local weights for local inference. Using a private machine shared by several devices moves their messages to that machine. Confidential hosting would introduce a remote trust boundary, a different verification design and per-turn hosting cost. This version has no such mode or fallback.

## Release policy

Require a pinned manifest or archive, a complete captured release, extraction tests against the exact digest, verification of the runtime and offline inference before adding a model. Keep partial or experimental releases out of the picker. Version 0.2.0 includes the 2B release described in [PROOF.md](PROOF.md). Verify fingerprints against a trusted external copy when the release origin is in doubt.

## Roadmap

A future, opt-in cloud compute rental mode for private inference with abliterated models depends on selecting and evaluating a provider. The CLI currently has no vendor integration, remote execution path or payments. Remote inference would need a separate trust model, clear data-retention rules and explicit consent. Onchain archives remain a recovery option independent of any provider.

See the [command contract](API.md), [release checks](QA.md) and [build instructions](BUILD.md).
