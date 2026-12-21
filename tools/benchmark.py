"""Time a fresh process separately from warm local inference. No results saved by the app."""

import json
import os
import statistics
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

root = Path(__file__).resolve().parents[1]
directory = Path(os.environ.get("BAWK_TEST_DIR", root)).resolve()
command = [str(directory / "bawk")]
if os.environ.get("BAWK_NODE"):
    command = [os.environ["BAWK_NODE"], str(directory / "src/main.mjs")]


def run(model, env):
    start = time.perf_counter()
    child = subprocess.Popen(
        [*command, "ask", "-m", model],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        start_new_session=True,
        env=env,
    )
    times = []

    def read():
        first = child.stdout.read(1)
        times.append(time.perf_counter())
        more = child.stdout.read()
        times.append(time.perf_counter())
        if not first or not more:
            times.clear()

    reader = threading.Thread(target=read)
    reader.start()
    child.stdin.write(
        b"Who are you?\n" if model == "flight" else b"Write three lines about a moonlit hen.\n"
    )
    child.stdin.close()
    peak = 0
    while child.poll() is None:
        if sys.platform == "darwin":
            # Only read numeric memory use in the newly isolated test group.
            out = subprocess.run(
                ["/bin/ps", "-g", str(child.pid), "-o", "pgid=,rss="], capture_output=True, text=True
            )
            rss = sum(
                int(row.split()[1])
                for row in out.stdout.splitlines()
                if row.split()[0] == str(child.pid)
            )
            peak = max(peak, rss)
        time.sleep(0.025)
    reader.join()
    if child.returncode or not times:
        raise RuntimeError(child.stderr.read().decode()[:220])
    return {
        "first_ms": round((times[0] - start) * 1000),
        "exit_ms": round((times[1] - start) * 1000),
        "peak_group_rss_MiB": round(peak / 1024) if peak else None,
    }


with tempfile.TemporaryDirectory(prefix="bawk-benchmark-") as temp:
    env = {
        "HOME": temp,
        "TMPDIR": temp,
        "PATH": os.environ["PATH"],
        "LANG": "en_US.UTF-8",
        "BAWK_HOME": os.environ.get("BAWK_HOME", temp + "/data"),
    }
    for key in ("BAWK_FLOCK_FILE", "BAWK_ENGINE"):
        if key in os.environ:
            env[key] = os.environ[key]
    report = {}
    for model in ("flight", "flock"):
        results = [run(model, env) for _ in range(3)]
        report[model] = {
            "runs": results,
            "median": {
                k: statistics.median(r[k] for r in results)
                for k in results[0]
                if all(r[k] is not None for r in results)
            },
        }
    print(json.dumps(report))
