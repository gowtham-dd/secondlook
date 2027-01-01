"""The control room: many sites on one screen, with the alert that matters most on top.

The sites and their night are made up, and the agent works through them for real. A guard can mark an alert as real or as a false alarm.
Marks change the order of the list for that site, rule and place, and for people only for the same description. They never remove an alert, and never touch a critical one.
"""

import json
import time
from datetime import datetime, timedelta
from functools import lru_cache
from pathlib import Path
from threading import Lock

from .agent import Agent, Frame
from .library import PLACES
from .rules import Site
from .store import Store

NIGHT = json.loads((Path(__file__).parent / "night.json").read_text(encoding="utf-8"))
START = datetime(2027, 1, 2, 22)
EVERY = 15         # minutes between two reports of a drone
HOURS = 4
LEVELS = {"critical": 0, "high": 1, "medium": 2}
QUIET_BELOW = 0.3  # two false alarms and no real one
CALM = {"main_gate": "The main gate is closed and quiet", "garage": "Empty garage, no vehicles", "fence": "Nothing at the fence", "storage": "Storage yard is quiet"}
_lock = Lock()


def frames_of(site: dict) -> list[dict]:
    """Calm rounds of every drone, with the events of this site in between."""
    out, zones = [], list(CALM)
    for d, full in enumerate(site["drones"]):
        for n in range(HOURS * 60 // EVERY):
            minute = n * EVERY + d * 4 + 1
            zone = zones[(n + d * 2) % 4]
            near = any(e["zone"] == zone and abs(e["at"] - minute) <= 10 for e in site["events"])  # do not call a place empty while something happens there
            if not near:
                out.append({"at": minute, "drone": f"D{d + 1}", "zone": zone, "description": CALM[zone]})
    out += [{"drone": "D1", **e} for e in site["events"]]
    out.sort(key=lambda f: f["at"])
    return [{"id": f"{i:03d}", "time": (START + timedelta(minutes=f["at"])).isoformat(), "battery": round(max(8, site["drones"][int(f["drone"][1]) - 1] - f["at"] * 0.12), 1),
             "x": PLACES[f["zone"]][0], "y": PLACES[f["zone"]][1], **{k: v for k, v in f.items() if k != "at"}} for i, f in enumerate(out)]


@lru_cache(maxsize=1)
def _night() -> dict:
    store, began, sites, count = Store(), time.perf_counter(), [], 0
    for s in NIGHT["sites"]:
        agent, tracks = Agent(store, Site(name=s["id"])), {}
        for d in frames_of(s):
            agent.process(Frame.from_dict(d))
            tracks.setdefault(d["drone"], []).append([d["time"][11:16], d["zone"], round(d["battery"])])
            count += 1
        sites.append({"id": s["id"], "name": s["name"], "drones": [{"id": k, "track": v} for k, v in sorted(tracks.items())]})
    took = time.perf_counter() - began
    alerts = []
    for a in store.rows("SELECT * FROM alerts ORDER BY time, id"):
        looks = store.rows("SELECT action, reason, before, after, seen, drone, seconds FROM looks WHERE site = ? AND frame = ? AND zone = ? ORDER BY id", a["site"], a["frame"], a["zone"])
        frame = store.rows("SELECT description, drone, battery FROM frames WHERE site = ? AND id = ?", a["site"], a["frame"])[0]
        who = store.rows("SELECT e.type, e.name FROM visits v JOIN entities e ON e.id = v.entity WHERE v.id = ?", a["visit"])[0]
        alerts.append({**a, "who": who["name"] if who["type"] == "person" else "", "sees": frame["description"], "looks": looks})
    return {"sites": sites, "alerts": alerts, "frames": count, "seconds": round(took, 2), "looks": store.rows("SELECT COUNT(*) AS n FROM looks WHERE step = 1")[0]["n"]}


def night() -> dict:
    with _lock:  # two first visitors must not build it twice
        return _night()


def kind(a: dict) -> tuple:
    """What a mark is about. Another person at the same place is not the same thing."""
    return a["site"], a["rule"], a["zone"], a["who"]


def trust(marks: dict[int, bool], alerts: list[dict]) -> dict[tuple, tuple[float, int, int]]:
    """For each kind of alert: the share of alerts worth a look, starting at one half, with the number of real and false ones."""
    count: dict[tuple, list[int]] = {}
    for a in alerts:
        if a["id"] in marks:
            count.setdefault(kind(a), [0, 0])[0 if marks[a["id"]] else 1] += 1
    return {k: ((1 + real) / (2 + real + false), real, false) for k, (real, false) in count.items()}


def queue(marks: dict[int, bool]) -> list[dict]:
    """Every alert in the order in which a guard should look, each with the reason for its place."""
    alerts = night()["alerts"]
    known, out = trust(marks, alerts), []
    for a in alerts:
        share, real, false = known.get(kind(a), (0.5, 0, 0))
        critical = a["level"] == "critical"
        over = a["status"] == "stood down"
        quiet = not critical and share < QUIET_BELOW
        why = ("Checked again and not real." if over else "Critical alerts always come first." if critical else
               f"Marked as a false alarm here {false} times, so it waits at the end." if quiet else
               f"Marked here before: {real} real, {false} false. So it comes {'after the others' if false > real else 'first'} in its level." if real != false else
               "The agent was not sure and needs your eyes." if a["status"] == "needs a human" else "Sorted by level, then the newest first.")
        out.append({**a, "why": why, "quiet": quiet or over, "marked": marks.get(a["id"]), "_order": (over, quiet, LEVELS[a["level"]], 0 if critical else -share)})
    out.sort(key=lambda a: a["time"], reverse=True)
    out.sort(key=lambda a: a["_order"])
    return [{k: v for k, v in a.items() if k != "_order"} for a in out]


def room(marks: dict[int, bool]) -> dict:
    n = night()
    return {"sites": n["sites"], "queue": queue(marks), "frames": n["frames"], "seconds": n["seconds"], "looks": n["looks"]}
