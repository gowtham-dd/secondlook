"""The agent: takes frames in order, remembers, looks again when it is worth it, and applies the rules."""

import json
from collections import Counter, defaultdict
from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta

from . import rules
from .belief import ALERT_AT, combine, is_unclear
from .learning import SECONDS, Learned
from .reading import Seen, read
from .safety import ASK_HUMAN, CLOSER, DECIDE, ZOOM, Situation, blocked
from .store import Store

NEW_VISIT_AFTER = timedelta(minutes=10)
MANY = 2  # more new objects of a kind than this share one line in the log


@dataclass(frozen=True)
class Look:
    description: str
    score: float
    height_px: float
    image_before: str | None = None
    image: str | None = None


@dataclass(frozen=True)
class Sighting:
    """One object in a frame."""
    seen: Seen
    score: float
    height_px: float
    zone: str
    box: tuple | None = None  # left, top, right, bottom, as parts of the picture
    looks: dict[str, Look] = field(default_factory=dict)


@dataclass(frozen=True)
class Frame:
    id: str
    time: datetime
    zone: str
    description: str
    score: float = 0.95       # how strongly the detector sees the objects in this frame
    height_px: float = 90
    x: float = 0
    y: float = 0
    altitude: float = 40
    battery: float = 80
    looks: dict[str, Look] = field(default_factory=dict)  # what a closer look would show
    second: float | None = None                           # in the video
    image: str | None = None
    recorded: bool = False
    sightings: list[Sighting] | None = None               # from the detector. Without it, the description is read

    def objects(self) -> list[Sighting]:
        if self.sightings is not None:
            return self.sightings
        return [Sighting(seen, self.score, self.height_px, self.zone, looks=self.looks) for seen in read(self.description)]

    @classmethod
    def from_dict(cls, d: dict) -> "Frame":
        d = dict(d, time=datetime.fromisoformat(d["time"]))
        d["looks"] = {k: Look(**v) for k, v in d.get("looks", {}).items()}
        if "sightings" in d:
            d["sightings"] = [Sighting(Seen(s["type"], s["name"]), s["score"], s["height_px"], s["zone"], tuple(s["box"]),
                                       {k: Look(**v) for k, v in s.get("looks", {}).items()}) for s in d["sightings"]]
        return cls(**d)


class Agent:
    def __init__(self, store: Store, site: rules.Site | None = None, policy=None):
        self.store, self.site, self.policy = store, site or rules.Site(), policy or Learned()

    def process(self, frame: Frame) -> None:
        """Handle one frame. The same frame sent twice changes nothing."""
        with self.store.db:
            if self.store.rows("SELECT 1 FROM frames WHERE site = ? AND id = ?", self.site.name, frame.id):
                return
            self.store.add("frames", site=self.site.name, id=frame.id, time=frame.time.isoformat(), zone=frame.zone, x=frame.x, y=frame.y,
                           altitude=frame.altitude, battery=frame.battery, description=frame.description, second=frame.second, image=frame.image)
            new, people = [], Counter()
            for sighting in frame.objects():
                visit, is_new, real = self._handle(frame, sighting)
                people[sighting.zone] += real and sighting.seen.type == "person"
                if is_new:
                    new.append((sighting, visit, real))
            self._log(frame, new)
            for zone, n in people.items():
                if n >= self.site.crowd_size:
                    self._handle(frame, Sighting(Seen("crowd", f"Group of {self.site.crowd_size} or more people"), 0.99, 0, zone))

    def _handle(self, frame: Frame, sighting: Sighting) -> tuple[dict, bool, bool]:
        """Returns the visit, whether it is new, and whether the sighting counts as real."""
        seen, zone = sighting.seen, sighting.zone
        visit, is_new = self._remember(frame, seen, zone)
        belief = combine([sighting.score])
        if not is_new and not is_unclear(visit["belief"]):
            belief = visit["belief"]  # checked earlier in this visit

        level = rules.could_matter(seen, zone, frame.time, self.site)
        alerted = bool(self.store.rows("SELECT 1 FROM alerts WHERE visit = ?", visit["id"]))
        if level == "critical":
            self._alert(frame, seen, zone, visit, "open")  # warn first, check afterwards
        asked = False
        if level and is_unclear(belief) and not alerted:
            belief, asked = self._look_again(frame, sighting, belief, level)

        self.store.db.execute("UPDATE visits SET belief = ? WHERE id = ?", (belief, visit["id"]))
        self.store.add("detections", site=self.site.name, frame=frame.id, entity=visit["entity"], type=seen.type, name=seen.name, zone=zone,
                       score=sighting.score, height_px=sighting.height_px, belief=round(belief, 3), box=json.dumps(sighting.box) if sighting.box else None)
        real = belief >= ALERT_AT
        if level == "critical":
            if not alerted and not asked and not is_unclear(belief):
                self.store.db.execute("UPDATE alerts SET status = ? WHERE visit = ?", ("confirmed" if real else "stood down", visit["id"]))
        elif asked:
            self._alert(frame, seen, zone, visit, "needs a human")
        elif real:
            self._alert(frame, seen, zone, visit, "open")
        return visit, is_new, real

    def _remember(self, frame: Frame, seen: Seen, zone: str) -> tuple[dict, bool]:
        """The current visit of this object. Looks alone cannot prove it is the same one, so returns are called likely."""
        now = frame.time.isoformat()
        known = self.store.rows("SELECT id FROM entities WHERE site = ? AND type = ? AND name = ?", self.site.name, seen.type, seen.name)
        entity = known[0]["id"] if known else self.store.add("entities", site=self.site.name, type=seen.type, name=seen.name, first_seen=now, last_seen=now)
        self.store.db.execute("UPDATE entities SET last_seen = ? WHERE id = ?", (now, entity))
        last = self.store.rows("SELECT * FROM visits WHERE entity = ? ORDER BY id DESC LIMIT 1", entity)
        is_new = not last or last[0]["zone"] != zone or frame.time - datetime.fromisoformat(last[0]["last_seen"]) > NEW_VISIT_AFTER
        visit = self.store.add("visits", entity=entity, zone=zone, entered=now, belief=0.5) if is_new else last[0]["id"]
        self.store.db.execute("UPDATE visits SET last_seen = ?, lying_since = CASE WHEN ? THEN COALESCE(lying_since, ?) END WHERE id = ?", (now, seen.lying, now, visit))
        return self.store.rows("SELECT * FROM visits WHERE id = ?", visit)[0], is_new

    def _look_again(self, frame: Frame, sighting: Sighting, belief: float, level: str) -> tuple[float, bool]:
        """Let the policy choose until it decides. Returns the belief, and whether a human has to check."""
        scores = [sighting.score]
        now = Situation(belief, sighting.height_px, frame.battery, frame.altitude, level, recorded=frame.recorded)
        while True:
            action = self.policy(now)
            stopped = blocked(now)
            look = sighting.looks.get(action) if action in (ZOOM, CLOSER) else None
            reason = self._reason(action, now, stopped)
            if action in (ZOOM, CLOSER) and look is None:
                action, reason = ASK_HUMAN, f"The {action.replace('_', ' ')} gave no picture, so a human has to check."
            after = combine(scores + [look.score]) if look else now.belief
            self.store.add("looks", site=self.site.name, frame=frame.id, step=now.looks + 1, action=action, reason=reason, before=round(now.belief, 3),
                           after=round(after, 3), seen=look.description if look else None, seconds=SECONDS.get(action, 0), zone=sighting.zone,
                           image_before=look.image_before if look else None, image_after=look.image if look else None)
            if not look:
                return now.belief, action == ASK_HUMAN
            scores.append(look.score)
            now = replace(now, belief=after, height_px=look.height_px, looks=now.looks + 1, zoomed=now.zoomed or action == ZOOM,
                          altitude=now.altitude / 2 if action == CLOSER else now.altitude)

    def _reason(self, action: str, s: Situation, stopped: dict[str, str]) -> str:
        what = {ZOOM: "Zoom in", CLOSER: "Fly closer", DECIDE: "Decide now", ASK_HUMAN: "Ask a human"}[action]
        text = f"{what}: {s.belief:.0%} sure it is real, {s.height_px:.0f} px tall."
        if isinstance(self.policy, Learned) and (values := self.policy.values(s)):
            text += " Expected cost: " + ", ".join(f"{a.replace('_', ' ')} {abs(v):.1f}" for a, v in sorted(values.items(), key=lambda p: -p[1])) + "."
        if stopped:
            text += " Blocked: " + "; ".join(f"{a.replace('_', ' ')} ({why})" for a, why in stopped.items()) + "."
        return text

    def _alert(self, frame: Frame, seen: Seen, zone: str, visit: dict, status: str) -> None:
        here = (frame.time - datetime.fromisoformat(visit["entered"])).total_seconds()
        lying = (frame.time - datetime.fromisoformat(visit["lying_since"])).total_seconds() if visit["lying_since"] else 0
        broken = rules.met(seen, zone, frame.time, here, lying, self.site)
        if status == "needs a human" and not broken:
            broken = ["unclear"]
        for name in broken:
            rule = rules.RULES.get(name) or rules.Rule("unclear", "medium", "Unclear {name} at {zone}, please check", "Look at the pictures and decide.")
            text = f"{rule.text.format(zone=label(zone), name=seen.name)}, {frame.time:%H:%M}."
            if status == "needs a human" and name != "unclear":
                text = "Please check: possible " + text[0].lower() + text[1:]
            self.store.db.execute(
                "INSERT OR IGNORE INTO alerts (site, time, zone, rule, level, status, text, advice, visit, frame) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (self.site.name, frame.time.isoformat(), zone, rule.name, rule.level, status, text, rule.advice, visit["id"], frame.id))

    def _log(self, frame: Frame, new: list[tuple[Sighting, dict, bool]]) -> None:
        """One line for each new object, or one for all when many of a kind arrive together."""
        groups = defaultdict(list)
        for sighting, visit, real in new:
            kind = "person" if sighting.seen.type == "person" else "vehicle" if sighting.seen.type in rules.VEHICLES else sighting.seen.type
            groups[kind, sighting.zone, real].append((sighting.seen, visit))
        for (kind, zone, real), members in groups.items():
            if len(members) > MANY:
                what = f"{len(members)} {'people' if kind == 'person' else 'vehicles'}"
                self._event(frame, zone, None, f"{what if real else 'Possibly ' + what} spotted at {label(zone)}, {frame.time:%H:%M}.")
                continue
            for seen, visit in members:
                name = seen.name if real else "Possible " + seen.name[0].lower() + seen.name[1:]
                self._event(frame, zone, visit["entity"], f"{name} spotted at {label(zone)}, {frame.time:%H:%M}." + (self._visits_today(frame, zone, visit) if kind == "vehicle" and real else ""))

    def _visits_today(self, frame: Frame, zone: str, visit: dict) -> str:
        times = [r["entered"][11:16] for r in self.store.rows(
            "SELECT entered FROM visits WHERE entity = ? AND zone = ? AND substr(entered, 1, 10) = ? AND (belief >= ? OR id = ?) ORDER BY id",
            visit["entity"], zone, frame.time.date().isoformat(), ALERT_AT, visit["id"])]
        return f" Likely the same vehicle: {len(times)} visits today ({', '.join(times)})." if len(times) > 1 else ""

    def _event(self, frame: Frame, zone: str, entity: int | None, text: str) -> None:
        self.store.add("events", site=self.site.name, time=frame.time.isoformat(), zone=zone, entity=entity, text=text, frame=frame.id)


def label(zone: str) -> str:
    return zone.replace("_", " ")
