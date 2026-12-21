"""Exercise the OpenSSH client over pipes with an isolated test-only peer.
There is no listener, system login or access to personal SSH keys or configuration.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
from subprocess import run, PIPE
from shlex import quote
import os
import shutil
import json

root = Path(__file__).resolve().parents[1]
dist = Path(os.environ.get("BAWK_DIST", root / "dist")).resolve()
install = dist / "install.sh"
version = json.loads((root / "package.json").read_text())["version"]
ssh = shutil.which("ssh")


def script(path, text):
    path.write_text("#!/bin/sh\nset -eu\n" + text + "\n")
    path.chmod(0o700)


with TemporaryDirectory(prefix="bawk-ssh-") as tmp:
    t = Path(tmp)
    for name in ("client", "host"):
        run(["ssh-keygen", "-q", "-t", "ed25519", "-N", "", "-f", t / name], check=True)
    (t / "known_hosts").write_text("fixture " + (t / "host.pub").read_text())
    (t / "remote").mkdir()
    (t / "home").mkdir()
    run(["go", "build", "-mod=readonly", "-o", t / "pipe", "."],
        cwd=root / "tests/ssh-pipe", check=True)
    proxy = quote(str(t / "pipe")) + " " + quote(str(t))
    (t / "client.conf").write_text(f"""
Host fixture
    HostName fixture
    User bawk
    UserKnownHostsFile "{t}/known_hosts"
    GlobalKnownHostsFile /dev/null
    StrictHostKeyChecking yes
    BatchMode yes
    IdentityFile "{t}/client"
    IdentitiesOnly yes
    IdentityAgent none
    ProxyCommand {proxy}
""")
    script(t / "ssh", f'exec {quote(ssh)} -F {quote(str(t / "client.conf"))} "$@"')
    env = {"HOME": str(t / "home"), "PATH": str(t) + ":" + os.environ["PATH"],
           "BAWK_PREFIX": str(t / "install location"), "LC_ALL": "C"}

    def check(args, ok=True, data=None, custom=None):
        p = run(args, cwd=t, input=data or b"", stdout=PIPE, stderr=PIPE, timeout=60,
                env=env if custom is None else {**env, **custom})
        if ok != (p.returncode == 0):
            raise RuntimeError(str(args[:3]) + ' ' + str(p.returncode) + ' ' + p.stderr.decode()[-650:])
        return p.stdout

    check(["ssh", "-T", "fixture", "true"])
    print("ok OpenSSH client and private test peer over a pipe", flush=True)
    for host in ["-oBad", "invalid host", "server;something", "abc@def@foo", "host/path"]:
        check(["sh", install, "--from", host], ok=False)
    check(["sh", install, "--stage", "fixture"])
    filename = f"BAWK-{version}-portable.tgz"
    archive = t / "remote/bawk-releases" / filename
    assert list(archive.parent.iterdir()) == [archive]
    assert archive.read_bytes() == (dist / filename).read_bytes()
    check(["sh", install, "--stage", "fixture"])
    check(["sh", install, "--ssh", "fixture"])
    binary = Path(env["BAWK_PREFIX"]) / "bin/bawk"
    assert check([binary, "--version"]).decode().strip() == version
    assert b"i am bawk" in check([binary, "ask"], data=b"Who are you?\n")
    print("ok SSH upload, identical repeat, download, verified install and Flight reply", flush=True)
    command = check(["sh", install, "--from", "fixture"]).decode().splitlines()[0]
    check(["sh", "-c", command])
    assert (t / filename).read_bytes() == (dist / filename).read_bytes()
    check(["sh", "-c", command], ok=False)
    if shutil.which("zsh"):
        (t / filename).unlink()
        check(["zsh", "-f", "-c", command])
        assert (t / filename).read_bytes() == archive.read_bytes()
    check(["sh", install, "--stdin"], data=(t / filename).read_bytes(),
          custom={"BAWK_PREFIX":str(t / "one-line")})
    assert check([t / "one-line/bin/bawk", "--version"]).decode().strip() == version
    print("ok standalone SSH download, no overwrite, verified stdin install", flush=True)
    shutil.copyfile(install, t / "install.sh")
    documented = next(line for line in (root / "SHARING.md").read_text().splitlines()
                      if line.startswith("ssh -axT "))
    check(["sh", "-c", documented.replace("user@host", "fixture")],
          custom={"BAWK_PREFIX":str(t / "documented")})
    assert check([t / "documented/bin/bawk", "--version"]).decode().strip() == version
    print("ok exact SSH pipeline from the guide", flush=True)
    archive.write_bytes(b"broken")
    (t / filename).unlink()
    check(["sh", "-c", command], ok=False)
    assert not (t / filename).exists()
    assert not list(t.glob(".bawk.*"))
    check(["sh", install, "--ssh", "fixture"], ok=False)
    check(["sh", install, "--stage", "fixture"], ok=False)
    assert archive.read_bytes() == b"broken"
    assert check([binary, "--version"]).decode().strip() == version
    print("ok bad transfers leave the existing client and host files intact")

    mac = dist / f"BAWK-{version}-mac-arm64.zip"
    if mac.is_file():
        check(["sh", install, "--mac", "--stage", "fixture"])
        line = check(["sh", install, "--mac", "--from", "fixture"]).decode().splitlines()[0]
        check(["sh", "-c", line])
        assert (t / mac.name).read_bytes() == mac.read_bytes()
        print("ok standalone Mac edition SSH round trip")
