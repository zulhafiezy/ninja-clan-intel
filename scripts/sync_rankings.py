#!/usr/bin/env python3
"""Collect one public SSE message and atomically update the season-31 archive."""
import datetime as dt
import json
import pathlib
import sys
import urllib.request

URL = "https://ninjakaizen.com/live/clan-ranking"
END = dt.datetime(2027, 1, 17, 5, tzinfo=dt.timezone.utc)
START = dt.datetime(2026, 12, 29, tzinfo=dt.timezone.utc)
ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "rankings.json"
BASE = ROOT / "data" / "season31.json"

def now():
    return dt.datetime.now(dt.timezone.utc)

def ts(t):
    return t.isoformat(timespec="seconds").replace("+00:00", "Z")

def stamp(value):
    return dt.datetime.fromisoformat(value.replace("Z", "+00:00"))

def integer(n):
    return type(n) is int and 0 <= n <= 9007199254740991

def normalize(rows):
    if not isinstance(rows, list) or len(rows) != 20:
        raise ValueError("Expected the full top-20 public ranking")
    seen, clans, leader, prev = set(), [], None, None
    for i, row in enumerate(rows, 1):
        if not isinstance(row, dict):
            raise ValueError("Invalid row")
        cid, name, rep, members, cap = (row.get(k) for k in ("id", "name", "reputation", "totalMembers", "maxMembers"))
        if not all(integer(x) for x in (cid, rep, members, cap)) or cid == 0 or cid in seen or not isinstance(name, str) or not name.strip() or len(name) > 150 or not 0 < cap <= 1000 or members > cap:
            raise ValueError("Invalid clan data")
        if leader is None:
            leader = rep
        if prev is not None and rep > prev:
            raise ValueError("Ranking is not sorted by reputation")
        if row.get("gap") != leader - rep or row.get("interval") != (0 if prev is None else prev - rep):
            raise ValueError("Inconsistent ranking totals")
        seen.add(cid)
        prev = rep
        clans.append({"id": cid, "name": name, "rank": i, "reputation": rep, "members": members, "capacity": cap})
    return clans

def get_event():
    req = urllib.request.Request(URL, headers={"Accept": "text/event-stream"})
    with urllib.request.urlopen(req, timeout=15) as response:
        if response.status != 200 or response.headers.get_content_type() != "text/event-stream":
            raise ValueError("Source is not a public event stream")
        data, total = [], 0
        for _ in range(200):
            line = response.readline(262145)
            total += len(line)
            if not line or total > 524288 or len(line) > 262144:
                raise ValueError("Incomplete or oversized stream message")
            line = line.decode("utf-8").rstrip("\r\n")
            if line.startswith("data:"):
                data.append(line[5:].lstrip(" "))
            elif not line and data:
                return normalize(json.loads("\n".join(data)))
    raise ValueError("No complete event")

def update(old, snapshot, baseline):
    if old and (old.get("schemaVersion") != 1 or old.get("season") != "31"):
        raise ValueError("Existing archive schema mismatch")
    previous = old["latest"] if old else baseline
    if stamp(snapshot["capturedAt"]) <= stamp(previous["capturedAt"]):
        raise ValueError("Non-increasing capture time")
    # The stream has no season identifier. Refuse a sudden aggregate reset to
    # avoid mixing the next season into this archive, in addition to the cutoff.
    p = sum(x["reputation"] for x in previous["clans"])
    n = sum(x["reputation"] for x in snapshot["clans"])
    if p > 0 and n < p * 0.20:
        raise ValueError("Possible season reset; preserve previous archive")
    hourly = list(old.get("hourly", [])) if old else []
    if hourly and stamp(hourly[-1]["capturedAt"]).replace(minute=0,second=0,microsecond=0) == stamp(snapshot["capturedAt"]).replace(minute=0,second=0,microsecond=0):
        hourly[-1] = snapshot
    else:
        hourly.append(snapshot)
    return {"schemaVersion": 1, "season": "31", "source": URL, "mode": "github-actions",
            "latest": snapshot, "previous": previous, "hourly": hourly}

def main():
    t = now()
    if not START <= t < END:
        print("Season 31 collection window closed; no source request.")
        return
    clans = get_event()
    t = now()
    if t >= END:
        print("Collection crossed season cutoff; no update.")
        return
    baseline = json.loads(BASE.read_text())["snapshots"][-1]
    old = json.loads(OUT.read_text()) if OUT.exists() else None
    result = update(old, {"capturedAt": ts(t), "clans": clans}, baseline)
    tmp = OUT.with_suffix(".tmp")
    tmp.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    tmp.replace(OUT)
    print(f"Verified {len(clans)} clans at {ts(t)}; {len(result['hourly'])} hourly samples.")

if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, TypeError) as error:
        print(f"Collection failed; existing archive unchanged: {error}", file=sys.stderr)
        sys.exit(1)
