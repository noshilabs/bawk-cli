# BAWK command reference

Applies to 0.1.0. The [catalog](catalog.json) fixes the two model releases. `flight` is the default. `flight-doge-1` and `flock-ltc-1` are accepted in place of the short aliases. Commands below assume the executable is on PATH. Use `./bawk` from a Mac release folder.

## Commands

```text
bawk
bawk chat [MODEL]
bawk ask [-m MODEL] [--json]
bawk models [--json]
bawk info [MODEL] [--json]
bawk verify [MODEL] [--json]
bawk import flock PATH [--json]
bawk pull flock [--mirror HTTPS_ORIGIN] [--json]
bawk remove flock [--yes] [--json]
bawk --help
bawk --version
```

- `chat` requires a real interactive terminal for input and output. `-m` and `--model` work with `chat`, `ask`, `info` and `verify`. Supply only one model selector.
- `ask` loads and verifies the selected model, then reads one question. An interactive terminal presents a prompt on stderr. A pipe is read through EOF as UTF-8. Pass sensitive text through a trusted input stream. Positional questions are rejected. An unquoted prompt in a shell command can enter history before BAWK runs.
- `models` returns Flight then Flock, including missing releases. `info` reports one model. Both check present files and can return success with `verified: false`. `verify` requires a matching local file. All verify weight bytes against the pinned release. None of these commands queries the chains.
- `import` makes a private managed copy from a local GGUF or a flat directory of raw inscription bodies named by ID. A readback needs the manifest, pins and each undelegated bird body, plus any needed repairs. It never downloads absent data.
- `pull` first checks for an existing valid file, then invokes a separate downloader when required. No prompt input reaches the downloader. A corrupt managed file may be replaced after successful verification. An invalid explicit override or packaged file fails closed.
- `remove` deletes only the managed Flock file, resumable data and unfinished import. Interactive removal requires typing `yes`. Scripts and JSON mode require `--yes`. External, bundled and app-folder copies remain intact. Flight belongs to the package.
- `--json` is for noninteractive data commands. Help and version are plain text. Chat has no JSON mode.

## Responses

Plain `ask` streams available text to stdout followed by a newline. Flight returns the complete short answer together. In JSON mode wait for one newline-terminated object on stdout. For example, `bawk ask --json` with the input `Who are you?` has this shape. Timing varies.

```json
{
  "model": "flight-doge-1",
  "chain": "dogecoin-mainnet",
  "execution": "local",
  "weights_sha256": "34cd6e249b77583465daae7d68e9c300333a6ab95fcc65da69f9b51128288762",
  "text": "i am bawk. i study rockets. the chicken takes notes.",
  "finish_reason": "stop",
  "completion_tokens": 13,
  "dropped_turns": 0,
  "elapsed_ms": 5
}
```

`finish_reason` is `stop` or `length`. The completion count excludes an end marker. `elapsed_ms` covers the reply, excluding process and model startup. Flock also reports `prompt_tokens` including template overhead and `first_token_ms` for the first output piece. A one-shot invocation has no previous turns. The token inspector is interactive only.

`models --json` emits an array. `info --json` and `verify --json` emit one catalog entry with `storage`, `status`, `verified` and, after successful verification, `observed` containing `bytes` and `sha256`. Storage values are `bundled`, `managed`, `portable`, `external` or `missing`. The TUI picker uses quick file metadata until selection. A successful load always checks the whole file.

Management commands emit `{"model":"flock-ltc-1","result":"installed"}` or another result string. Treat the exit code as authoritative. Text progress goes to stderr. JSON failures write one object to stderr, such as `{"error":{"code":"model_missing","message":"BAWK_FLOCK_FILE points to a missing file."}}`. File mismatches can include `expected` and `observed` properties. A size mismatch may leave the observed hash null. No question or answer is included in application error records.

| Exit | Meaning |
| ---: | --- |
| 0 | Completed, already present or no change requested |
| 2 | Invalid arguments, input, context size, terminal or confirmation |
| 3 | Missing model or required engine |
| 4 | Storage, busy installer, unavailable source or refused redirect |
| 5 | Failed integrity or file-safety check |
| 6 | Inference or other application failure |
| 130 | Interrupted noninteractive operation |

Plain streaming may have already printed some text on interruption. Do not consume partial output as a completed result.

## Inference and visualization

Inputs are limited to 8 KiB. Terminal control sequences are filtered. Newlines are supported, with Shift+Enter where the terminal reports it. Prefix a literal leading slash with a second slash. PgUp and PgDn scroll. Ctrl+C cancels work or closes an empty chat, and Ctrl+D exits at an empty prompt. `/clear` drops the current turns. A model switch succeeds before the old session is discarded. No chat or model choice is restored on startup.

| Property | Flight | Flock |
| --- | --- | --- |
| Weights | 298,664 bytes, 5-bit BAWK | 396,704,640 bytes, GGUF Q4_K_M |
| Runtime | Bundled Flight decoder | Native llama.cpp b13171, 3 CPU threads, or wllama 4.0.0, 1 WebAssembly thread |
| Input | 1–31 recognized English words or numbers | 1,024 tokens total, up to 896 input tokens including template |
| Prior context | Previous question when it fits | Up to eight prior pairs, oldest dropped first |
| Reply | Up to 23 tokens | Up to 128 tokens |

The screen keeps up to 32 exchanges. The model can see less. Both engines choose greedily. Different implementations, processors and numeric kernels can change token choices. Flock neutralizes user-supplied chat-template markers and clears the native KV cache after each turn. On WebAssembly, clearing the chat restarts the helper.

`/tokens` opens on the last reply's lowest-probability chosen token. The bars show the chosen token and three other candidates at that step. Their probabilities use the full vocabulary, so the four values can add up to less than 100%. They measure next-token likelihood, never factual accuracy. Use the arrows, Home or End. A numeric ID represents a piece that cannot be displayed independently.

`/info` shows the last reply's measured duration. Flock adds the first output delay and actual prompt plus completion tokens used. The CPU rate divides the token count by the full reply duration. The token-time sparkline shows up to 14 recent inter-token intervals, scaled to their own range, excluding the initial wait. A chart requires enough timing samples and screen space.

## Local storage

BAWK uses the first applicable Flock location in this order.

1. An explicit `BAWK_FLOCK_FILE` local file. This overrides all other locations, including after an import. Unset it to use a managed file.
2. `<data directory>/<weights SHA-256>.gguf`, maintained by import, pull and remove.
3. `models/flock.gguf` inside the application directory, as in the offline Mac edition. There is no search through the current project.

Set `BAWK_HOME` to an absolute, private directory to override the default. macOS uses `~/Library/Application Support/BAWK`. Linux uses `$XDG_DATA_HOME/bawk` or `~/.local/share/bawk`. The Windows code path uses `%LOCALAPPDATA%\BAWK` and has not been tested on Windows. Keep files on trusted local storage. Network mounts, synced folders and untrusted runtimes are outside the privacy boundary.

Managed directories must be owned by the user and cannot be group- or world-writable on Unix. Managed files are created with mode 0600. Links to a final model file and linked storage directories are rejected. The installer stages a sibling file, verifies length and SHA-256, flushes it and renames it into place. An existing good file survives failed imports. Allow about 397 MB of additional free space per staging copy, plus space for the original and any partial download. Concurrent installers fail with `busy`. An interrupted pull leaves a resumable `.part`. A killed writer's lock is reclaimed when its owner no longer exists.

## Distribution

The default pull reads a pinned manifest and pin set at `https://index.noshi.cc/content/<id>` and 1,000 raw birds at `/r/undelegated-content/<id>`. It checks headers, slots, decompression bounds and individual SHA-256 values. A single absent bird per group can be restored with its pinned repair record. Corruption or two unavailable birds in one group stops installation. Repeating the pull checks previously recovered slots before requesting more. A full healthy pull makes 1,002 requests before retries. At most four reads run at once.

An operator may serve the exact GGUF at `/v1/weights/<weights SHA-256>`. Pass its bare HTTPS origin with `--mirror`. No credentials, path, query, fragment, redirect, content transformation or alternate model is accepted. A resume expects the exact byte range through EOF with HTTP 206. HTTP 200 restarts from zero. The completed file must match the same pinned size and digest. No hosted single-file mirror is assumed.

The standalone Apple silicon launcher uses `sandbox-exec` to deny network access for all operations except an explicit pull. Normal chat additionally denies file writes except for terminal devices and `/dev/null`. The source, lite and portable builds use application-level isolation. BAWK never starts an inference listener. Run only a trusted package and protect the machine and its terminal history. See [the quick start](README.md) for privacy limits.
