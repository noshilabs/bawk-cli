"""Build reproducible offline artifacts from explicit file lists. Never publishes."""

import gzip
import hashlib
import io
import json
import os
import re
import shutil
import sys
import tarfile
import zipfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]
os.chdir(root)
dist = Path("dist")
version = json.loads(Path("package.json").read_text())["version"]
if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+(?:-[a-z0-9.-]+)?", version):
    raise ValueError("Invalid version")
base = "BAWK-" + version
catalog = json.loads(Path("catalog.json").read_text())
flock = next(m for m in catalog["models"] if m["alias"] == "flock")
core = dist / "core"
common = [
    "src/main.mjs",
    "src/network.mjs",
    "package.json",
    "catalog.json",
    "README.md",
    "API.md",
    "SHARING.md",
    "LICENSE",
    "vendor/2b/index.bin",
    "notices/qwen-2b.txt",
    "notices/flock.txt",
    "notices/tui.txt",
    "notices/llama.cpp.txt",
    "vendor/flight/BAWK-420690.bin",
    "vendor/flight/runtime.mjs",
]
web = [
    "vendor/flock/wllama.mjs",
    "vendor/flock/llama.wasm.gz",
    "vendor/flock/worker.cjs",
    "notices/wllama.txt",
]
runner = "native/bin/darwin-arm64/flock"
mac = ["bawk", "Open BAWK.command", "Install Flock.command", "Install 2B.command", runner]


def digest(file):
    h = hashlib.sha256()
    with file.open("rb") as stream:
        for block in iter(lambda: stream.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def verify(file, expected):
    if digest(file) != expected:
        raise RuntimeError("Hash mismatch for " + str(file))


def named(files):
    return {f: Path(f) for f in files}


def manifest(files):
    lines = [digest(source) + "  " + name + "\n" for name, source in sorted(files.items())]
    return "".join(lines).encode()


def write(edition, files, folder="BAWK", npm=False):
    suffix = ".tgz" if npm else ".zip"
    path = dist / (base + "-" + edition + suffix)
    tmp = path.with_suffix(".tmp")
    check = manifest(files)

    def entries():
        for name, src in sorted(files.items()):
            mode = (
                0o755
                if name in mac or name in ["src/main.mjs", "runtime/node", "native/build.sh", "install.sh"]
                else 0o644
            )
            with src.open("rb") as f:
                yield folder + "/" + name, mode, src.stat().st_size, f
        yield folder + "/SHA256SUMS", 0o644, len(check), io.BytesIO(check)

    with tmp.open("wb") as out:
        if npm:
            with (
                gzip.GzipFile(filename="", fileobj=out, mode="wb", mtime=0) as z,
                tarfile.open(fileobj=z, mode="w|") as tar,
            ):
                for name, mode, size, data in entries():
                    item = tarfile.TarInfo(name)
                    item.mode, item.size = mode, size
                    tar.addfile(item, data)
        else:
            with zipfile.ZipFile(out, "w") as z:
                for name, mode, size, data in entries():
                    item = zipfile.ZipInfo(name, (2026, 12, 20, 0, 0, 0))
                    item.create_system = 3
                    item.external_attr = (0o100000 | mode) << 16
                    item.compress_type = (
                        zipfile.ZIP_STORED if name.endswith(".gguf") else zipfile.ZIP_DEFLATED
                    )
                    item.file_size = size
                    with z.open(item, "w") as dest:
                        shutil.copyfileobj(data, dest, 1 << 20)
    tmp.replace(path)
    print(path, path.stat().st_size, flush=True)


def portable():
    files = {name: core / name for name in common}
    verify(Path(web[0]), "ccfebd604d9c618523c96491b6e2732488ef43a72be814f1f8bc7d1d79aa9643")
    verify(Path(web[1]), "c42bd4ab549a547d967a3d4d357d7c172f47238a59bc9650dfb58d4e4636127b")
    verify(Path(web[2]), "6c9bd6b9aef5297e4a37904aaf51000318584b90c4ea361e249169b2f94038a8")
    files.update(named(web + ["src/portable.mjs", "bawk"]))
    write("portable", files, "package", npm=True)


def standalone(offline):
    binary = Path(runner).read_bytes()
    if any(prefix in binary for prefix in (b"/Users/", b"/Volumes/", b"/private/tmp/")):
        raise RuntimeError("Rebuild the native runner with source path remapping")
    files = {name: core / name for name in common}
    files.update(named(mac))
    write("mac-arm64-lite", files)
    runtime = Path(os.environ["BAWK_NODE_DIR"])
    verify(runtime / "bin/node", "83f766c7d54f39f0f8f99bf6ae4364c1db505399c2fb270155d3d975d2789c37")
    verify(runtime / "LICENSE", "0d3371e921ea91519c5fb046f169eb2fb3ac3a9cee53d06a7e87604425dc491b")
    files.update({"runtime/node": runtime / "bin/node", "notices/node.txt": runtime / "LICENSE"})
    write("mac-arm64", files)
    if offline:
        model = Path(os.environ.get("BAWK_FLOCK_FILE", "models/flock.gguf"))
        verify(model, flock["weights"]["sha256"])
        files["models/flock.gguf"] = model
        write("mac-arm64-offline", files)


def source():
    files = named(
        [
            "bawk",
            "Open BAWK.command",
            "Install Flock.command",
            "Install 2B.command",
            "install.sh",
            "tools/runtime.sha256",
            "vendor/2b/index.bin",
            "vendor/tui.mjs",
            "LICENSE",
            "package.json",
            "package-lock.json",
            ".npmrc",
            ".gitignore",
            "catalog.json",
            "check-catalog.mjs",
            "README.md",
            "API.md",
            "SHARING.md",
            "DESIGN.md",
            "PROOF.md",
            "BUILD.md",
            "QA.md",
            "PREVIEW.md",
            "THIRD-PARTY-NOTICES.md",
            "tools/install.sh.in",
            "glyph/src/tiles.mjs",
            "glyph/src/vector.mjs",
            "glyph/src/type.mjs",
            "glyph/src/terminal.mjs",
            "native/CMakeLists.txt",
            "native/build.sh",
            "native/flock.cpp",
            "vendor/flight/BAWK-420690.bin",
            "vendor/flight/runtime.mjs",
            "recording/BAWK-2B.png",
            "recording/BAWK-pull.png",
            "recording/BAWK-retry.png",
            "recording/BAWK-2B.cast",
            "recording/BAWK-startup.png",
            "recording/BAWK-live.cast",
            "recording/BAWK-live.mp4",
            "recording/BAWK-chat.png",
            "recording/BAWK-picker.png",
            "recording/BAWK-tokens.png",
            "recording/BAWK-info.png",
            "recording/README.md",
            "recording/geist-mono.woff2",
        ]
        + web
    )
    for pattern in [
        "glyph/projects/*.gdc",
        "glyph/projects/*.otf",
        "glyph/projects/*.csv",
        "glyph/projects/*.md",
        "glyph/terminal/*.ans",
        "glyph/art/*.svg",
        "src/*.mjs",
        "tools/*.mjs",
        "tools/*.py",
        "tests/*.mjs",
        "tests/*.py",
        "tests/ssh-pipe/*.go",
        "tests/ssh-pipe/go.mod",
        "tests/ssh-pipe/go.sum",
        "notices/*.txt",
        "recording/tools/*.mjs",
        "recording/tools/*.py",
        "recording/tools/package*.json",
    ]:
        files.update(named([str(f) for f in Path(".").glob(pattern)]))
    write("source", files, "bawk-cli")


def installer():
    archive = dist / (base + "-portable.tgz")
    mac_zip = dist / (base + "-mac-arm64.zip")
    template = Path("tools/install.sh.in").read_text()
    site = os.environ.get("BAWK_DOWNLOAD_URL", "")
    if site and not re.fullmatch(r"https://[a-z0-9.-]+(?:/[a-zA-Z0-9._-]+)*/?", site):
        raise ValueError("Use a plain HTTPS base URL")
    content = (template.replace("@VERSION@", version)
               .replace("@PORTABLE@", digest(archive))
               .replace("@MAC@", digest(mac_zip) if mac_zip.is_file() else "")
               .replace("@SITE@", site))
    tmp = dist / "install.sh.tmp"
    tmp.write_text(content)
    tmp.chmod(0o755)
    tmp.replace(dist / "install.sh")


if __name__ == "__main__":
    dist.mkdir(exist_ok=True)
    targets = {
        "portable": portable,
        "mac": lambda: standalone(False),
        "offline": lambda: standalone(True),
        "source": source,
    }
    for entry in sys.argv[1:] or ["portable"]:
        targets[entry]()
    artifacts = {}
    for tail in ("portable.tgz", "mac-arm64.zip", "mac-arm64-lite.zip", "mac-arm64-offline.zip", "source.zip"):
        path = dist / (base + "-" + tail)
        if path.is_file():
            artifacts[path.name] = path
    if (dist / (base + "-portable.tgz")).is_file():
        installer()
        artifacts["install.sh"] = dist / "install.sh"
        tgz = base + "-portable.tgz"
        write("share", {
            tgz: artifacts[tgz],
            "install.sh": artifacts["install.sh"],
            "SHARING.md": core / "SHARING.md",
            "API.md": core / "API.md",
            "catalog.json": core / "catalog.json",
        }, "BAWK-share")
        artifacts[base + "-share.zip"] = dist / (base + "-share.zip")
    (dist / "SHA256SUMS").write_bytes(manifest(artifacts))
