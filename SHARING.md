# Share BAWK 0.2.0

## Install directly from the public repository

On macOS or Linux with Git, Node.js 24+ with WebAssembly JSPI and a GitHub SSH key, run

```sh
git clone --depth 1 --branch v0.2.0 git@github.com:noshilabs/bawk-cli.git && ./bawk-cli/install.sh
"$HOME/.local/bin/bawk"
```

The public HTTPS equivalent uses `https://github.com/noshilabs/bawk-cli.git` and needs no SSH key. The checkout's `install.sh` copies a fixed list of release files and runs an offline verification. It needs no npm, sudo, network or shell profile edit. After installation the original checkout can be moved. Use `"$HOME/.local/bin/bawk" pull 2b` when you want to recover the 1.27 GB model. The next `bawk` starts 2B automatically.

## Transfer an archive

The following instructions use the **release installer inside BAWK-share** or the installer asset from the same release. The archive installer supports the SSH transport flags shown below.

The small kit includes Flight, the 2B index and the portable GGUF engine. It excludes both optional GGUF files, chat sessions, settings and SSH keys. Chat runs on the recipient’s computer. The SSH connection transfers files only.

## Send one file directly

Send `BAWK-0.2.0-share.zip` to the recipient. Verify the ZIP against a release checksum obtained independently. Unzip it and open a terminal inside `BAWK-share`. On macOS or Linux with Node.js 24 or later, run

```sh
sh ./install.sh
"$HOME/.local/bin/bawk"
```

This works offline. No administrator access or npm install is required. If `$HOME/.local/bin` is on PATH, start subsequent chats with `bawk`. Type `/model` to switch, `/tokens` to inspect, or `/exit` to quit. Add the 2B model with `bawk pull 2b`, or import it from a local GGUF.

## Share through an existing SSH account

Replace `user@host` with an SSH destination you are authorized to use. A configured SSH alias works too. The recipient must already be able to read the same account’s files. Verify the server identity through a trusted channel on first connection. Never send a login password or private key with the release.

**Sender** — from the extracted kit or the developer’s `dist` folder, run

```sh
sh ./install.sh --stage user@host
```

This uploads only `BAWK-0.2.0-portable.tgz` into the remote account’s `~/bawk-releases/`. The server needs a POSIX shell, `mktemp`, `cmp` and either `sha256sum` or `shasum`. Both ends check the archive. Repeating the command accepts the same bytes and refuses to replace a different file.

The first line printed after upload is a standalone download command with a pinned checksum. Share that line privately with an authorized recipient. They can use it in an empty folder without the installer. To print the line again without connecting, use `sh ./install.sh --from user@host`.

**Recipient** — with a trusted copy of `install.sh`, one command downloads, checks and installs the release

```sh
sh ./install.sh --ssh user@host
```

The equivalent command using SSH directly is

```sh
ssh -axT -o ClearAllForwardings=yes user@host 'cat bawk-releases/BAWK-0.2.0-portable.tgz' | sh ./install.sh --stdin
```

The remote bytes go to a temporary file. Extraction starts only after its SHA-256 matches the value inside the local installer.

After using the standalone download line from the sender, you can also install the verified archive with Node.js 24+ and npm in a user-writable prefix

```sh
npm install --offline --ignore-scripts --no-audit --no-fund --global --prefix "$HOME/.local" ./BAWK-0.2.0-portable.tgz
"$HOME/.local/bin/bawk"
```

## Other setups

- On Apple silicon, `BAWK-0.2.0-mac-arm64.zip` includes Node and Flight. Keep this ZIP alongside the matching release installer and use `--mac` on both ends to transfer it. The Mac builds have no Developer ID distribution signature or Apple notarization. Follow your device’s normal trust policy.
- The optional `offline` build target additionally packages Flock for a private transfer. No published 0.2.0 artifact contains a 2B or Flock GGUF.
- To install elsewhere, set `BAWK_PREFIX` to an absolute path. The installer uses `bin/bawk` and `lib/bawk/0.2.0-<edition>` under that prefix. It leaves other commands and model stores alone.
- A failed check leaves no active replacement. If a host already holds different bytes for the same version, verify the origin and version before trying again.
- The kit does not start an SSH service, create an account or grant access. An SSH alias is only meaningful on a computer where it is configured. For public distribution, share the ZIP through a trusted download site.

[OpenSSH client reference](https://man.openbsd.org/ssh) · [BAWK commands](API.md)
