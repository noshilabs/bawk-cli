# BAWK CLI · Model recovery and feasibility results

[Product spec](DESIGN.md) · [CLI contract](API.md) · [Pinned releases](catalog.json)

**20 December 2026 · Apple silicon · saved release data.** Both models answered locally. This document records the initial model tests. See [QA](QA.md) for tests of the finished release candidate. Relative archive paths refer to companion projects in the original noshi-media workspace.

## Direct inference with Flock

The local 396,704,640-byte GGUF matched the SHA-256 of the model reconstructed from Litecoin. Two separate local `llama-completion` processes ran in a network-restricted sandbox with `--offline`, no inference server and three CPU threads. The test piped the rendered prompt through stdin. It held the first exchange in memory and included it in the second prompt.

| User input | Generated text | Time to process exit |
| --- | --- | ---: |
| Write a one-line poem about a chicken on the moon. | The chicken hums in silence, a silent song on the moon's farthest edge. | 1.256 s |
| Change the chicken to a duck. Keep it to one line. | The duck hums in silence, a silent song on the moon's farthest edge. | 1.259 s |

These are individual runs after the file hash check. Each duration includes process startup and generation, with possible OS file caching. The isolated temporary home and working directory were empty after both processes exited. This was not a packet capture, a system-wide disk audit or a guarantee of memory erasure. The [release tests](QA.md) describe the separate network and persistence checks on the packaged client.

**Reproduction settings.** Use llama.cpp build 13171, commit `88405c1af`. Format messages using the BAWK template (`../BAWK-Lab/shared/engine.js`) with its empty thinking block. The backend trims one trailing newline when reading a prompt file, so add one newline after the rendered prompt. Send the bytes through an anonymous pipe. This command is for the macOS test backend with the verified GGUF already present.

```sh
llama-completion --offline --simple-io --no-display-prompt --no-escape \
  --no-warmup --reasoning off --device none -ngl 0 -c 1024 -n 64 \
  -t 3 -tb 3 --temp 0 -m BAWK-Lab/weights/bawk.gguf \
  --no-conversation -f /dev/stdin
```

The packaged native tool uses the direct library interface. The available `llama-cli` launcher attempted to allocate a port in the restricted environment. The direct completion backend succeeded without starting a service.

## Flight test

The runtime (`../research/dogecoin-llm/bawk/flight/engine/runtime.mjs`) decoded the 298,664-byte model with vocabulary from the saved HTML. Greedy generation for “How many parameters do you have?” returned “420,690 parameters. one brain cell.” in nine tokens. “Who are you?” produced “i am bawk. i study rockets. the chicken takes notes.” The release candidate uses these same bytes without a first-run fetch.

## Distribution measurement

The saved Flock release contains 385,793,952 bytes across the 1,000 compressed birds. The manifest and pin file add 149,913 bytes. Healthy extraction therefore needs 385,943,865 bytes across 1,002 original bodies, excluding optional repair reads and browser assets. The general verifier below also audits repairs and runtime files. A single uncompressed GGUF adds 10,760,775 bytes compared with that minimal extraction path.

## Recovery checks

From the `noshi-media` workspace, with the release archives, local GGUF, Node.js 24 and Python 3.10+ present, run the developer-only [catalog check](check-catalog.mjs).

```sh
node bawk-cli/check-catalog.mjs
```

The check is read-only. It runs the existing offline verifiers and compares their results to both catalog entries. It needs no account, internet, chain node or wallet. It is separate from the end-user CLI.

| Check | Observed result |
| --- | --- |
| Litecoin Flock | Verified the 73,667-byte manifest, checked 1,000 fragments and 32 repair groups, and reproduced the full GGUF digest. The file used for inference was the same size and had the same SHA-256. |
| Dogecoin Flight | The archive verifier checked 391 transaction IDs and inclusion proofs against its saved anchor at block 6,505,074. It reproduced the 561,307-byte HTML and 298,664-byte model. The local decoder matched the code embedded in the page. |

**Flock recovery path.** Start at the [model manifest](https://index.noshi.cc/content/0339fac890b3390156039a5c24b619f52c2b7945b1b150658b62bfc905c7186ei0) and compare its bytes against the inventory (`../BAWK-Lab/proofs/bawk-litecoin-inventory.csv`). For future rebuilds, fetch bird bodies via `/r/undelegated-content/<id>` so a delegated image viewer cannot stand in for a model fragment. Fetch pins, repairs and runtime files via `/content/<id>`. Check lengths, headers, slot order, decompressed hashes and parity with flock-recover.py (`../BAWK-Lab/tools/flock-recover.py`). Its extraction mode can repair one missing bird per group. Abort on corruption, a second missing bird in the same group or any final hash mismatch. Keep existing verified workers running if rebuilding a new copy fails.

**Flight recovery path.** Use the published archive (`../research/dogecoin-llm/bawk/publish/README.md`) or the [inscribed page](https://explorer.dogesoft.io/content/22433f30ab7630a662ac0502513eec36b59eea8bbb7768efd5636f522dea4c8bi0). Check the complete HTML digest before extracting its inert `weights` element. This release uses `data-pack="13"`. Use the reviewed unpacker (`../research/dogecoin-llm/bawk/packing.mjs`) and decoder (`../research/dogecoin-llm/bawk/flight/engine/runtime.mjs`). Check the recovered weight digest independently. No browser, page execution or GGUF conversion is needed.

The checks establish consistency with the saved release evidence. This review did not independently sync Litecoin or Dogecoin. Reconcile the chain anchors with trusted nodes when onboarding a release.

## Earlier hosted experiment

For comparison, the original loopback [llama.cpp server](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md) returned the two Flock replies in 5,371 and 5,370 bytes of event-stream data with prompt caching off. The HTTP client sent the question and the previous turns as readable JSON to the server. Small responses and disabled caching do not protect message contents from a hosted operator. The CLI excludes that path.
