"""Exercise the real CLI using an ephemeral terminal. Only pass/fail labels are printed."""

import fcntl
import os
import pty
import select
import signal
import struct
import tempfile
import termios
import time
import uuid
from pathlib import Path

ROOT = Path(os.environ.get("BAWK_TEST_DIR", Path(__file__).resolve().parents[1])).resolve()


def smoke(folder, compact=False):
    env = {
        "PATH": os.environ["PATH"],
        "TERM": "xterm-256color",
        "COLORTERM": "truecolor",
        "HOME": str(folder),
        "TMPDIR": str(folder),
        "BAWK_HOME": str(folder / "data"),
        "XDG_CACHE_HOME": str(folder / "cache"),
        "LANG": "en_US.UTF-8",
        "LC_ALL": "en_US.UTF-8",
        "BAWK_ENDPOINT": "https://invalid.example",
        "BAWK_MOTION": "0",
    }
    for name in ("BAWK_FLOCK_FILE", "BAWK_ENGINE"):
        if name in os.environ:
            env[name] = os.environ[name]
    if compact:
        env["NO_COLOR"] = "1"
    canary = "canary" + uuid.uuid4().hex

    def resize(fd, columns, rows):
        fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack("HHHH", rows, columns, 0, 0))

    pid, fd = pty.fork()
    if not pid:
        os.chdir(folder)
        resize(1, 46 if compact else 100, 18 if compact else 32)
        launcher = str(ROOT / ("bawk" if compact else "Open BAWK.command"))
        os.execve(launcher, [launcher], env)
    terminal = b""

    def chunk(wait):
        nonlocal terminal
        if select.select([fd], [], [], wait)[0]:
            data = os.read(fd, 65536)
            if not data:
                raise EOFError("Unexpected terminal exit")
            terminal += data
            return data
        return b""

    def expect(s, timeout=6):
        end = time.monotonic() + timeout
        fresh = b""
        while s.encode() not in fresh:
            if time.monotonic() > end:
                raise TimeoutError("Waiting for " + s)
            fresh += chunk(0.1)
        if s != "?1049l":
            settle(0.07)

    def settle(seconds=0.18):
        end = time.monotonic() + seconds
        while time.monotonic() < end:
            chunk(max(0, end - time.monotonic()))

    def send(data):
        for c in data:
            os.write(fd, c.encode())
            time.sleep(0.009)

    try:
        expect("Flight ready")
        if compact:
            assert b"38;2;" not in terminal and b"48;2;" not in terminal
            resize(fd, 84, 28)
            settle()
        send("Who are you?\r")
        expect("i am bawk")
        send("/tokens\r")
        expect("Token probabilities")
        os.write(fd, b"\x1b")
        settle(0.24)
        if not compact:
            send("/model\r")
            expect("Select a model")
            os.write(fd, b"\x1b[B")
            settle(0.24)
            send("\r")
            expect("Flock ready", 40)
            send("Write a long story about a bird.\r")
            expect("esc to cancel")
            os.write(fd, b"\x03")
            expect("Reply cancelled.", 40)
            send("Answer with a single word. What is a hen?\r")
            expect("CPU", 12)
            send("/info\r")
            expect("Model details")
            os.write(fd, b"\x1b")
            settle()
            send("/model flight\r")
            expect("Flight ready")
        os.write(fd, b"\x1b[200~" + canary.encode() + b"\x1b[201~")
        settle()
        send("\r")
        expect("CPU")
        send("/clear\r")
        expect("Flight ready")
        send("/exit\r")
        expect("?1049l")
        done, code = os.waitpid(pid, 0)
        pid = 0
        assert code == 0
        assert b"\x1b[?1049h" in terminal
        print(
            "ok",
            "NO_COLOR and resize"
            if compact
            else "real session with cancellation and model switching",
        )
    finally:
        if pid:
            try:
                os.kill(pid, signal.SIGHUP)
            except ProcessLookupError:
                pass
            os.waitpid(pid, 0)
        os.close(fd)
    files = [p for p in folder.rglob("*") if p.is_file()]
    for f in files:
        assert canary.encode() not in f.read_bytes(), "canary persisted"
    assert not files, "unexpected data written to the isolated profile"


with tempfile.TemporaryDirectory(prefix="bawk-qa-") as d:
    for compact in (False, True):
        smoke(Path(d), compact)
print("ok no files in isolated profile")
