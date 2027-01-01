"""Everything the website shows: text scenarios and real drone videos, each run through the agent when the server starts."""

import json
import threading
from pathlib import Path

from . import looks
from .agent import Agent, Frame
from .ai import AI
from .analyst import summary, within
from .belief import ALERT_AT
from .finder import find, index
from .meaning import Entries
from .rules import Site
from .store import Store

HERE = Path(__file__).parent
SCENARIOS = json.loads((HERE / "scenarios.json").read_text(encoding="utf-8"))
VIDEOS = HERE / "videos"      # results of the video analysis
LOOKS = HERE / "looks.json"   # what people and vehicles in the videos look like
VECTORS = HERE / "vectors.json"  # the meaning of each entry, as numbers
PLACES = {"main_gate": (0, 60), "garage": (45, 20), "fence": (-70, 15), "storage": (30, -40)}  # metres from the dock, for text scenarios
MEDIA = HERE / "media"        # small videos and pictures for the website


class Library:
    def __init__(self, ai: AI):
        self.ai, self.store, self.lock = ai, Store(), threading.RLock()
        self.sources: dict[str, dict] = {}
        self._overview: dict | None = None
        self._words: dict[tuple, str] = {}
        for id, scenario in SCENARIOS.items():
            self._add(id, scenario, "text")
        for file in sorted(VIDEOS.glob("*.json")):
            self._add(file.stem, json.loads(file.read_text(encoding="utf-8")), "video")
        self.seen, vectors = ({} if not f.exists() else json.loads(f.read_text(encoding="utf-8")) for f in (LOOKS, VECTORS))
        self.entries = Entries(self.store, self.sources, self.seen, vectors)

    def _add(self, id: str, source: dict, kind: str) -> None:
        settings = source.get("site", {})
        site = Site(name=id, **({"restricted": frozenset(settings["restricted"])} if "restricted" in settings else {}))
        agent = Agent(self.store, site)
        for d in source["frames"]:
            x, y = PLACES.get(d["zone"], (0, 0))
            agent.process(Frame.from_dict({"x": x, "y": y, **d}))
        self.sources[id] = {"id": id, "kind": kind, "title": source["title"], "about": source.get("about", ""), "video": source.get("video"),
                            "zones": source.get("zones", {}), "restricted": sorted(site.restricted), "captions": source.get("captions", {}), "summary": source.get("summary")}

    def list(self) -> list[dict]:
        with self.lock:
            alerts = {r["site"]: r["n"] for r in self.store.rows("SELECT site, COUNT(*) AS n FROM alerts GROUP BY site")}
        return [{"id": s["id"], "kind": s["kind"], "title": s["title"], "about": s["about"], "alerts": alerts.get(s["id"], 0),
                 "image": s["video"] and s["video"].replace("video.mp4", "08.jpg")} for s in self.sources.values()]

    def search(self, text: str = "", source: str | None = None, type: str | None = None, zone: str | None = None, clock: tuple[str, str] | None = None, limit: int = 200) -> dict:
        """Free words and filters together. Recordings never change, so the words are collected once."""
        self._words = self._words or index(self.store, {s["id"]: s["title"] for s in self.sources.values()}, self.entries.all)
        w = looks.wanted(text)
        meant = find(text, self._words, self.entries.frames_of(w, zone) if w.exact else None, w.used)
        found = [{**f, "source": f["site"], "title": self.sources[f["site"]]["title"]} for f in self.store.frames(source, type, zone, clock=clock, limit=5_000)
                 if (f["site"], f["id"]) in meant["frames"] and (not meant["when"] or within(f["time"], meant["when"]))]
        return {**meant, "frames": found[:limit], "total": len(found)}

    def overview(self) -> dict:
        """Everything the dashboard shows, in one small answer. Recordings never change, so it is counted once."""
        if self._overview is None:
            rows, cases = self.store.rows, {"harmless": 0, "real": 0, "human": 0}
            looks = rows("SELECT site, step, action, after FROM looks ORDER BY id")
            for i, look in enumerate(looks):
                if i + 1 == len(looks) or looks[i + 1]["step"] == 1:  # the last step of a case
                    cases["human" if look["action"] == "ask_human" else "real" if look["after"] >= ALERT_AT else "harmless"] += 1
            counts = {(r["site"], r["frame"]): r for r in rows(f"""SELECT site, frame, SUM(type = 'person') AS people, SUM(type IN ('car', 'truck', 'van', 'motorcycle')) AS vehicles
                FROM detections WHERE belief >= {ALERT_AT} GROUP BY site, frame""")}
            series: dict[str, list] = {}
            for f in rows("SELECT site, id, time FROM frames ORDER BY time"):
                n = counts.get((f["site"], f["id"]), {})
                series.setdefault(f["site"], []).append({"id": f["id"], "time": f["time"], "people": n.get("people") or 0, "vehicles": n.get("vehicles") or 0})
            self._overview = {"frames": rows("SELECT COUNT(*) AS n FROM frames")[0]["n"], "cases": cases, "alerts": rows("SELECT * FROM alerts ORDER BY time DESC, id"),
                              "recordings": [{**s, "series": series.get(s["id"], []), "summary": (self.sources[s["id"]]["summary"] or {}).get("text", "")} for s in self.list()]}
        return self._overview

    @staticmethod
    def results() -> dict:
        """What was measured beforehand, on the laptop."""
        return json.loads((HERE / "results.json").read_text(encoding="utf-8"))

    def show(self, id: str) -> dict:
        source = self.sources[id]
        with self.lock:
            result = report(self.store, id)
        if not source["summary"]:  # outside the lock, because the AI can take seconds
            source["summary"] = summary(self.store, self.ai, id)
        return {**source, **result}


def report(store: Store, site: str) -> dict:
    boxes: dict[str, list] = {}
    for d in store.rows("SELECT frame, type, name, zone, score, belief, box FROM detections WHERE site = ?", site):
        boxes.setdefault(d.pop("frame"), []).append({**d, "box": json.loads(d["box"]) if d["box"] else None})
    return {"frames": [{**f, "objects": boxes.get(f["id"], [])} for f in store.rows("SELECT * FROM frames WHERE site = ? ORDER BY time", site)],
            "events": store.rows("SELECT * FROM events WHERE site = ? ORDER BY time, id", site),
            "alerts": store.rows("SELECT * FROM alerts WHERE site = ? ORDER BY time, id", site),
            "looks": store.rows("SELECT * FROM looks WHERE site = ? ORDER BY id", site)}
