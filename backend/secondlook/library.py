"""Everything the website shows: text scenarios and real drone videos, each run through the agent when the server starts."""

import json
import threading
from pathlib import Path

from .agent import Agent, Frame
from .ai import AI
from .analyst import summary
from .rules import Site
from .store import Store

HERE = Path(__file__).parent
SCENARIOS = json.loads((HERE / "scenarios.json").read_text(encoding="utf-8"))
VIDEOS = HERE / "videos"      # results of the video analysis
PLACES = {"main_gate": (0, 60), "garage": (45, 20), "fence": (-70, 15), "storage": (30, -40)}  # metres from the dock, for text scenarios
MEDIA = HERE / "media"        # small videos and pictures for the website


class Library:
    def __init__(self, ai: AI):
        self.ai, self.store, self.lock = ai, Store(), threading.RLock()
        self.sources: dict[str, dict] = {}
        for id, scenario in SCENARIOS.items():
            self._add(id, scenario, "text")
        for file in sorted(VIDEOS.glob("*.json")):
            self._add(file.stem, json.loads(file.read_text(encoding="utf-8")), "video")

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
