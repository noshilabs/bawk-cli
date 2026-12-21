# BAWK terminal session

[Watch the actual 44-second run](recording/BAWK-live.mp4) · [Replay the terminal bytes](recording/BAWK-live.cast) · [Quick start](README.md) · [Verification](QA.md)

[Startup](recording/BAWK-startup.png) · [SSH and offline sharing](SHARING.md)

![Flock answers a follow-up in BAWK](recording/BAWK-chat.png)

The recording starts with `bawk` in a shell. Flight answers a question with the Dogecoin model, `/tokens` reveals that reply's predictions, and `/model` switches to Flock from Litecoin. Flock writes three lines and revises them on request. `/info` shows the actual measurements. Only the keystrokes were scripted. The installed model files are already present.

[Token probabilities](recording/BAWK-tokens.png) · [Model selection](recording/BAWK-picker.png) · [Model details](recording/BAWK-info.png) · [Recording method](recording/README.md)

### Run it locally

In the original workspace on Apple silicon, open `bawk-cli/dist/BAWK/Open BAWK.command` or run `./bawk-cli/dist/BAWK/bawk` from `noshi-media`. This folder contains the offline edition with both models.

For a separate Mac package, unzip it and open **Open BAWK.command** inside the extracted folder. The regular and lite archives include Flight. See the [quick start](README.md) to add Flock.

For a source checkout or source archive, follow [the build guide](BUILD.md) and run `./bawk` in the project root. To use the sibling verified file without copying, launch with `BAWK_FLOCK_FILE="$PWD/../BAWK-Lab/weights/bawk.gguf" ./bawk` when that project is present.
