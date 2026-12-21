# BAWK CLI in a real terminal

[Replay the 2B session](recording/BAWK-2B.cast) · [User guide](README.md) · [Verification](PROOF.md)

![A real local 2B answer in the CLI](recording/BAWK-2B.png)

The 40-second asciicast starts after a fresh pull from Litecoin. It includes startup verification, the model picker, a short prompt, the reply, the token probabilities and model details. Only the keys were scripted. The original timings reflect a Mac running other rendering work. The separate image below shows an earlier point in the same model download.

![Progress and time estimate for 1,968 of 3,000 fragments](recording/BAWK-pull.png)

Use an asciicast v2 player with resize support for `recording/BAWK-2B.cast`. The initial terminal is 80 × 27, the compact view 54 × 21 and the expanded view 88 × 30.

## Retry and repair test

![BAWK waiting two seconds before retrying a request after an HTTP 429](recording/BAWK-retry.png)

This controlled test used the published 0.2.0 loader with archived Litecoin bodies and simulated server responses. It resumed from 149 verified frames. A rate limit requested a three-second pause. BAWK counted down, retried once and restored two missing fragments using both repair pieces from the final group. The complete 1,274,396,256-byte model matched the pinned SHA-256 and answered a local prompt.

## Earlier Flight and Flock session

[Watch the actual 44-second run](recording/BAWK-live.mp4) · [Replay the terminal bytes](recording/BAWK-live.cast) · [Quick start](README.md) · [Verification](QA.md)

[Startup](recording/BAWK-startup.png) · [SSH and offline sharing](SHARING.md)

![Flock answers a follow-up in BAWK](recording/BAWK-chat.png)

The recording starts with `bawk` in a shell. Flight answers a question with the Dogecoin model, `/tokens` reveals that reply's predictions, and `/model` switches to Flock from Litecoin. Flock writes three lines and revises them on request. `/info` shows the actual measurements. Only the keystrokes were scripted. The installed model files are already present.

[Token probabilities](recording/BAWK-tokens.png) · [Model selection](recording/BAWK-picker.png) · [Model details](recording/BAWK-info.png) · [Recording method](recording/README.md)

### Run it locally

In the original workspace on Apple silicon, open `bawk-cli/dist/BAWK/Open BAWK.command` or run `./bawk-cli/dist/BAWK/bawk` from `noshi-media`. This folder contains the offline edition with both models.

For a separate Mac package, unzip it and open **Open BAWK.command** inside the extracted folder. The regular and lite archives include Flight. See the [quick start](README.md) to add Flock.

For a source checkout or source archive, follow [the build guide](BUILD.md) and run `./bawk` in the project root. To use the sibling verified file without copying, launch with `BAWK_FLOCK_FILE="$PWD/../BAWK-Lab/weights/bawk.gguf" ./bawk` when that project is present.
