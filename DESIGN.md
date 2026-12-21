# BAWK product and distribution design

The shortest route from an empty terminal to a private first answer is to bundle a working small model. Flight adds 298,664 bytes before compression. A new user can ask a first question without a model picker, wallet or second download. The first screen discloses the 31-word limit and points to `/model` for longer conversations.

A user who wants a larger local model can bring a verified copy, install Flock once, or choose the offline Mac edition. This keeps the default lightweight. All model weights have to be present somewhere on the device during inference. Fetching the layers on every launch would create more traffic and an ongoing dependency.

## Runtime boundaries

```text
terminal ⇄ Vercel TUI ⇄ session in memory ⇄ Flight decoder
                                          └─ Flock helper over pipes

explicit pull → HTTPS downloader → staging → verify → managed model
local import → readback or GGUF  → staging → verify → managed model
```

- The shipped catalog pins the model bytes and inscription IDs. On-chain provenance concerns model distribution. The chains see no conversation messages or chat transactions. [Release evidence](PROOF.md) describes what was checked against saved records.
- Flight uses the original JS decoder and a single bundled model. Flock uses a verified open file descriptor and a local CPU process. No HTTP inference server, account system or socket is needed.
- The native helper runs one model for a session. It clears the inference cache after each turn. The UI sends the current bounded history explicitly. Dropping older turns is visible. Switching models resets context. A cancelled Flock generation terminates that worker, and the CLI reloads the selected model.
- `/tokens` uses actual next-token predictions. `/info` and token-time charts use actual measurements. These views do not need an API or additional tracing service. Only the last reply keeps prediction details.
- The network component is a separate executable entry point. Its child process receives a public origin when specified and a storage directory. It gets no chat input or inherited authentication environment. Destination hosts still see request metadata.
- Privacy assumes a trusted local device, software package and filesystem. A digest verifies content against a catalog the user already trusts. It cannot authenticate an attacker-controlled replacement package. Device monitoring, swap and terminal recording remain outside BAWK's control.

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
| 10,000 of those users also install Flock | 3.97 TB additional |
| All 100,000 users install Flock | 39.67 TB additional |
| One million users install Flock | 396.70 TB additional |

Decimal units. Each row assumes one transfer per device, excluding runtime, packaging, retries, updates and protocol overhead. For a budget, multiply downloaded GB by the provider's delivered-GB rate and add request, storage and origin charges. A CDN reduces origin traffic. Users still receive the full artifact.


## Distribution economics

The [measured recovery path](PROOF.md#distribution-measurement) needs 1,002 healthy responses and 385,943,865 bytes per clean Flock installation. That is the built-in network option for this version. Four simultaneous reads per installer limit concurrency. An interrupted install can reuse verified slots. The gateway has no role in chat.

For a broad rollout, prefer a static single-file object served by an HTTPS cache with range support. The single GGUF is about 10.8 MB larger per install. At 100,000 clean Flock installs, this changes 100.2 million object requests into about 100,000 full downloads. Resumes and retries add requests. Preserve the exact public hash and leave both the original recovery path and local import available. The [build guide](BUILD.md) covers staging. No public mirror is deployed by this release.

A mirror should serve the GGUF with no transformation, support `Accept-Ranges: bytes` and exact `Content-Length`, and use immutable cache keys. Disable cookies, application tracking and request-body logging. A CDN or gateway can still see addresses, times and public object IDs. Measure cold- and warm-cache delivery, interruptions and origin costs in an authorized staging environment before advertising scale.

## If no bytes can reach the computer

These model engines require local weights for local inference. Using a private machine shared by several devices moves their messages to that machine. Confidential hosting would introduce a remote trust boundary, a different verification design and per-turn hosting cost. This version has no such mode or fallback.

## Release policy

Require a pinned manifest or archive, a complete captured release, extraction tests against the exact digest, verification of the runtime and offline inference before adding a model. Keep partial or experimental releases out of the picker. A future 2B entry needs its own final mainnet evidence, all 3,000 data and 48 repair records checked, independent recovery and representative device tests. It is outside this release.

See the [command contract](API.md), [release checks](QA.md) and [build instructions](BUILD.md).
