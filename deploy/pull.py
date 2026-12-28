#!/usr/bin/python3 -I
"""Install owner-approved GitHub releases as data. Never execute project code."""
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import re
import tempfile
from urllib.request import urlopen

REPO = "hey-simongrove/FeelStarship"
OWNER_ID = 33285905
ENV = "feelstarship-live"
ROOT = Path("/var/lib/feelstarship")


def fetch(url, limit):
    with urlopen(url, timeout=25) as response:
        data = response.read(limit + 1)
        if response.status != 200 or len(data) > limit:
            raise ValueError("Invalid response or size")
        return data


def latest():
    records = json.loads(fetch(
        f"https://api.github.com/repos/{REPO}/deployments?environment={ENV}&per_page=20",
        256000))
    candidates = [d for d in records
                  if d["environment"] == ENV and (d.get("creator") or {}).get("id") == OWNER_ID
                  and d["task"] == "deploy" and type(d["id"]) is int
                  and re.fullmatch("[0-9a-f]{40}", d["sha"])
                  and re.fullmatch("sha256:[0-9a-f]{64}", d.get("description") or "")]
    if not candidates:
        raise ValueError("Missing owner approval")
    d = max(candidates, key=lambda item: item["id"])
    return d["id"], d["sha"], d["description"][7:]


def save(path, data):
    with tempfile.NamedTemporaryFile(dir=ROOT, delete=False) as out:
        out.write(data)
        out.flush()
        os.fchmod(out.fileno(), 0o644)
        os.fsync(out.fileno())
    os.replace(out.name, path)


def update():
    number, sha, digest = latest()
    state = ROOT / ".deployment"
    target = ROOT / "index.html"
    previous = int(state.read_text()) if state.exists() else 0
    if number < previous or (number == previous and target.is_file()):
        return
    package = fetch(f"https://github.com/{REPO}/releases/download/game-{sha}/index.html.gz", 500000)
    if hashlib.sha256(package).hexdigest() != digest:
        raise ValueError("Release package digest mismatch")
    with gzip.GzipFile(fileobj=io.BytesIO(package)) as stream:
        html = stream.read(2000001)
    if len(html) > 2000000 or not html.startswith(b"<!doctype html>") or b'id="world"' not in html:
        raise ValueError("Invalid game HTML")
    if latest() != (number, sha, digest):
        raise ValueError("Approval changed during download")
    save(target, html)
    save(state, str(number).encode())
    print("Published", number, sha, hashlib.sha256(html).hexdigest())


if __name__ == "__main__":
    update()
