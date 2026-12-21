# BAWK terminal recordings

The [2B asciicast](BAWK-2B.cast) records the original public-gateway run after installation. The [terminal image](BAWK-2B.png) is a second take on the same Mac with the same GGUF rebuilt from local readback. [Download progress](BAWK-pull.png) comes from the actual public transfer. The short prompts are scripted. All model output and prediction probabilities come from the CLI.

## Earlier Flight and Flock recording

[Watch the demo](BAWK-live.mp4) · [Terminal replay](BAWK-live.cast)

The demo captures the packaged Apple silicon executable running in a 104 × 32 pseudo-terminal with a temporary home, zsh and two verified local models. Typing is scripted. The answers, token distributions, render timing, model selector, speed and context numbers come directly from BAWK. The standard CLI contains no session recorder. These development scripts are excluded from the runtime editions.

| Approximate time | Action |
| ---: | --- |
| 0 s | Launch BAWK |
| 4 s | Ask Flight a question |
| 8 s | Show token probabilities and step through the reply |
| 15 s | Open the picker and select Flock |
| 19 s | Verify and load Flock |
| 25 s | Generate three lines about a hen |
| 31 s | Ask for a version set on Mars |
| 37 s | Check the model identity, timing and context use |
| 41 s | Return to chat |

## Replay

From the project root, use Node.js 24, npm, Chrome or a compatible Chromium executable and FFmpeg with libx264. The tools have their own lockfile. The browser page is offline, and all external requests are blocked. The recording is silent, 1920 × 1080, 30 fps, H.264 with BT.709 color and fast start.

```sh
npm ci --prefix recording/tools --ignore-scripts --no-audit --no-fund
node recording/tools/replay.mjs --proofs
node recording/tools/replay.mjs
ffmpeg -v error -xerror -i recording/work/terminal.mp4 -f null -
```

If Chrome is outside the normal location, set `CHROME` to its executable path. The renderer replays the timed output in xterm.js 6.0.0 with WebGL and the included Geist Mono font. It reuses prior frames between terminal updates. Preview stills and text snapshots go into `recording/work`. With the supplied cast, frames 285, 514, 1155 and 1284 correspond to [tokens](BAWK-tokens.png), [the picker](BAWK-picker.png), [info](BAWK-info.png) and [chat](BAWK-chat.png).

## Recapture on macOS

Only use the public demo script. A terminal recording is readable plaintext. The following overwrites `recording/BAWK-live.cast`. Run it with the extracted offline edition and no sensitive content in the terminal. The script launches a separate PTY and records only its output.

```sh
BAWK_DEMO_DIR="$PWD/dist/BAWK" python3 -I recording/tools/capture.py
```

For the standard Mac build, also set `BAWK_DEMO_HOME` to a test store containing the verified managed Flock file. The script checks for the expected views. Allow more time on slow hardware and check frame positions before replacing the published stills. Text can differ with other CPU kernels. See [BUILD.md](../BUILD.md).
