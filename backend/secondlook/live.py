"""Live mode: the agent works through a patrol or a recording frame by frame, and each decision is sent when it is made."""

import asyncio
import json
import time
from pathlib import Path

from .agent import Agent, Frame
from .library import PLACES, SCENARIOS, VIDEOS, report
from .rules import Site
from .store import Store

PATROL = json.loads((Path(__file__).parent / "patrol.json").read_text(encoding="utf-8"))


def frames_of(id: str) -> tuple[list[dict], Site]:
    source = PATROL if id == "patrol" else SCENARIOS.get(id) or json.loads((VIDEOS / f"{id}.json").read_text(encoding="utf-8"))
    settings = source.get("site", {})
    return source["frames"], Site(name="live", **({"restricted": frozenset(settings["restricted"])} if "restricted" in settings else {}))


def steps(id: str):
    """One message for each frame: what is new since the last one. A fresh agent each time, so nothing is known in advance."""
    frames, site = frames_of(id)
    store, seen = Store(), {"events": 0, "looks": 0}
    agent = Agent(store, site)
    for i, d in enumerate(frames):
        x, y = PLACES.get(d["zone"], (0, 0))
        began = time.perf_counter()
        agent.process(Frame.from_dict({"x": x, "y": y, **d}))
        took = (time.perf_counter() - began) * 1000
        now = report(store, site.name)
        yield {"index": i, "total": len(frames), "frame": now["frames"][-1], "events": now["events"][seen["events"]:], "looks": now["looks"][seen["looks"]:],
               "alerts": now["alerts"], "took": round(took, 1)}
        seen = {k: len(now[k]) for k in seen}


async def stream(id: str, pause: float):
    for step in steps(id):
        yield f"data: {json.dumps(step)}\n\n"
        await asyncio.sleep(pause)
    yield "event: end\ndata: {}\n\n"
