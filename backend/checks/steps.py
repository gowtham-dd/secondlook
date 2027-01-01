"""Which step removes which alerts on the three real videos. Run from the backend folder: python -m checks.steps

Persons in a restricted area are counted, with the same code as on the website and single steps switched off.
"""

import json
from dataclasses import replace

from secondlook.agent import Agent, Frame
from secondlook.library import VIDEOS
from secondlook.rules import Site
from secondlook.safety import DECIDE
from secondlook.store import Store


class Counted(Agent):
    """Also remembers every person who would be reported if nothing were grouped."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.reported: set[tuple[str, str]] = set()

    def _handle(self, frame, sighting):
        visit, is_new, real = super()._handle(frame, sighting)
        asked = bool(self.store.rows("SELECT 1 FROM looks WHERE site = ? AND frame = ? AND action = 'ask_human'", self.site.name, frame.id))
        if sighting.seen.type == "person" and sighting.zone in self.site.restricted and (real or asked and sighting.looks and not sighting.not_real):
            self.reported.add((sighting.zone, sighting.seen.name))
        return visit, is_new, real


def count(watch: bool, look: bool, compare: bool) -> dict[str, tuple[int, int]]:
    """For each video: people reported one by one, and alerts after grouping by place and time."""
    out = {}
    for file in sorted(VIDEOS.glob("*.json")):
        source = json.loads(file.read_text(encoding="utf-8"))
        agent = Counted(Store(), Site(name=file.stem, restricted=frozenset(source["site"]["restricted"])), None if look else lambda s: DECIDE)
        for d in source["frames"]:
            f = Frame.from_dict(d)
            agent.process(replace(f, sightings=[replace(s, looks=s.looks if look else {}, watched=s.watched if watch else None, motion=s.motion if watch else None, not_real=s.not_real if compare else "") for s in f.sightings]))
        out[file.stem] = len(agent.reported), len(agent.store.rows("SELECT 1 FROM alerts"))
    return out


if __name__ == "__main__":
    print(f"{'steps':34}{'one by one':>12}{'grouped':>9}")
    for name, *on in (("detector only", False, False, False), ("+ watch 3 seconds and movement", True, False, False), ("+ second look", True, True, False), ("+ compare several moments", True, True, True)):
        r = count(*on)
        print(f"{name:34}{sum(a for a, _ in r.values()):>12}{sum(b for _, b in r.values()):>9}   {r}")
