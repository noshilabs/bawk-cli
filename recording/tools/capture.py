"""Record ONLY the scripted public demonstration. This is not part of the chat CLI."""

import codecs
import fcntl
import json
import os
import pty
import select
import signal
import struct
import tempfile
import termios
import time
from pathlib import Path

root = Path(__file__).resolve().parents[2]
binary = Path(os.environ.get("BAWK_DEMO_DIR", root)).resolve()
out = root / "recording"
work = out / "work"
work.mkdir(exist_ok=True)
width, height = 104, 32
home = tempfile.TemporaryDirectory(dir=work)
env = {
    "TERM": "xterm-256color",
    "COLORTERM": "truecolor",
    "PATH": str(binary) + ":/opt/homebrew/opt/node@24/bin:/usr/bin:/bin",
    "HOME": home.name,
    "ZDOTDIR": home.name,
    "LANG": "en_US.UTF-8",
    "LC_ALL": "en_US.UTF-8",
    "HISTFILE": "/dev/null",
    "PS1": "%F{214}%1~%f %B❯%b ",
    "PROMPT_EOL_MARK": "",
}
if "BAWK_DEMO_HOME" in os.environ:
    env["BAWK_HOME"] = os.environ["BAWK_DEMO_HOME"]
pid, fd = pty.fork()
if pid == 0:
    os.chdir(binary)
    fcntl.ioctl(1, termios.TIOCSWINSZ, struct.pack("HHHH", height, width, 0, 0))
    os.execve("/bin/zsh", ["zsh", "-dfi"], env)

start = time.monotonic()
events = []
keys = []
decode = codecs.getincrementaldecoder("utf-8")()


def now():
    return time.monotonic() - start


def pump(seconds):
    end = now() + seconds
    while (remaining := end - now()) > 0:
        if select.select([fd], [], [], remaining)[0]:
            b = os.read(fd, 65536)
            if not b:
                raise RuntimeError("shell ended")
            s = decode.decode(b)
            if s:
                events.append([round(now(), 6), "o", s])


def send(s):
    keys.append([round(now(), 5), "enter" if s == "\r" else "key"])
    os.write(fd, s.encode())


def type_in(s, interval=0.07):
    for i, c in enumerate(s):
        send(c)
        pump(interval * ((1, 0.71, 1.03, 0.8, 1.17, 1.05, 0.78)[i % 7] + (0.47 if c == " " else 0)))
    pump(0.21)


def ask(text, read, interval=0.07):
    type_in(text, interval)
    send("\r")
    pump(read)


try:
    pump(0.29)
    ask("bawk", 1.90, 0.135)
    if "Flight ready" not in "".join(entry[2] for entry in events):
        raise RuntimeError("terminal launch failed")
    ask("Who are you?", 2.55, 0.092)
    ask("/tokens", 3.36, 0.125)
    send("\x1b[C")
    pump(1.13)
    send("\x1b")
    pump(0.62)
    type_in("/", 0.12)
    pump(0.95)
    ask("model", 1.62, 0.115)
    send("\x1b[B")
    pump(1.84)
    send("\r")
    pump(2.65)
    ask("Write three lines about a hen at dawn.", 4.05, 0.083)
    ask("Now set it on Mars.", 4.70, 0.095)
    ask("/info", 4.05, 0.115)
    send("\x1b")
    pump(3.15)
    raw = "".join(entry[2] for entry in events)
    for fragment in [
        "420,690",
        "Select a model",
        "Flock ready",
        "Model details",
        "Local only",
        "First token",
        "Token time",
        "Token probabilities",
        "39.0%",
    ]:
        assert fragment in raw, fragment
    assert "Unable to start" not in raw and "?1049l" not in raw
    duration = round(now(), 5)
    print("seconds", duration, "keyboard events", len(keys), "terminal writes", len(events))
    spec = {
        "version": 2,
        "width": width,
        "height": height,
        "duration": duration,
        "title": "BAWK · Local model session",
        "env": {"TERM": env["TERM"], "COLORTERM": env["COLORTERM"]},
    }
    with (out / "BAWK-live.cast").open("w") as f:
        for event in [spec, *events]:
            print(json.dumps(event, ensure_ascii=False), file=f)
    (work / "keys.json").write_text(json.dumps(keys))
    send("\x04")
    pump(0.35)
finally:
    try:
        os.kill(pid, signal.SIGHUP)
    except ProcessLookupError:
        pass
    os.close(fd)
    os.waitpid(pid, 0)
    home.cleanup()
