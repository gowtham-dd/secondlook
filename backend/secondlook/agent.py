"""The agent: takes frames in order, remembers, looks again when it is worth it, and applies the rules."""

from dataclasses import dataclass, field, replace
from datetime import datetime, timedelta

from . import rules
from .belief import ALERT_AT, combine, is_unclear
from .learning import SECONDS, Learned
from .reading import Seen, read
from .safety import ASK_HUMAN, CLOSER, DECIDE, ZOOM, Situation, blocked
from .store import Store

NEW_VISIT_AFTER = timedelta(minutes=10)


@dataclass(frozen=True)
class Look:
    description: str
    score: float
    height_px: float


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

    @classmethod
    def from_dict(cls, d: dict) -> "Frame":
        d = dict(d, time=datetime.fromisoformat(d["time"]))
        d["looks"] = {k: Look(**v) for k, v in d.get("looks", {}).items()}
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
                           altitude=frame.altitude, battery=frame.battery, description=frame.description)
            for seen in read(frame.description):
                self._handle(frame, seen)

    def _handle(self, frame: Frame, seen: Seen) -> None:
        visit, is_new = self._remember(frame, seen)
        belief = combine([frame.score])
        if not is_new and not is_unclear(visit["belief"]):
            belief = visit["belief"]  # checked earlier in this visit

        level = rules.could_matter(seen, frame.zone, frame.time, self.site)
        alerted = bool(self.store.rows("SELECT 1 FROM alerts WHERE visit = ?", visit["id"]))
        if level == "critical":
            self._alert(frame, seen, visit, "open")  # warn first, check afterwards
        asked = False
        if level and is_unclear(belief) and not alerted:
            belief, asked = self._look_again(frame, seen, belief, level)

        self.store.db.execute("UPDATE visits SET belief = ? WHERE id = ?", (belief, visit["id"]))
        self.store.add("detections", site=self.site.name, frame=frame.id, entity=visit["entity"], type=seen.type, name=seen.name,
                       score=frame.score, height_px=frame.height_px, belief=round(belief, 3))
        real = belief >= ALERT_AT
        if level == "critical":
            if not alerted and not asked and not is_unclear(belief):
                self.store.db.execute("UPDATE alerts SET status = ? WHERE visit = ?", ("confirmed" if real else "stood down", visit["id"]))
        elif asked:
            self._alert(frame, seen, visit, "needs a human")
        elif real:
            self._alert(frame, seen, visit, "open")
        if is_new:
            self._log(frame, seen, visit, real)

    def _remember(self, frame: Frame, seen: Seen) -> tuple[dict, bool]:
        """The current visit of this object. Looks alone cannot prove it is the same one, so returns are called likely."""
        now = frame.time.isoformat()
        known = self.store.rows("SELECT id FROM entities WHERE site = ? AND type = ? AND name = ?", self.site.name, seen.type, seen.name)
        entity = known[0]["id"] if known else self.store.add("entities", site=self.site.name, type=seen.type, name=seen.name, first_seen=now, last_seen=now)
        self.store.db.execute("UPDATE entities SET last_seen = ? WHERE id = ?", (now, entity))
        last = self.store.rows("SELECT * FROM visits WHERE entity = ? ORDER BY id DESC LIMIT 1", entity)
        is_new = not last or last[0]["zone"] != frame.zone or frame.time - datetime.fromisoformat(last[0]["last_seen"]) > NEW_VISIT_AFTER
        visit = self.store.add("visits", entity=entity, zone=frame.zone, entered=now, belief=0.5) if is_new else last[0]["id"]
        self.store.db.execute("UPDATE visits SET last_seen = ?, lying_since = CASE WHEN ? THEN COALESCE(lying_since, ?) END WHERE id = ?", (now, seen.lying, now, visit))
        return self.store.rows("SELECT * FROM visits WHERE id = ?", visit)[0], is_new

    def _look_again(self, frame: Frame, seen: Seen, belief: float, level: str) -> tuple[float, bool]:
        """Let the policy choose until it decides. Returns the belief, and whether a human has to check."""
        scores = [frame.score]
        now = Situation(belief, frame.height_px, frame.battery, frame.altitude, level)
        while True:
            action = self.policy(now)
            stopped = blocked(now)
            look = frame.looks.get(action) if action in (ZOOM, CLOSER) else None
            reason = self._reason(action, now, stopped)
            if action in (ZOOM, CLOSER) and look is None:
                action, reason = ASK_HUMAN, f"The {action.replace('_', ' ')} gave no picture, so a human has to check."
            after = combine(scores + [look.score]) if look else now.belief
            self.store.add("looks", site=self.site.name, frame=frame.id, step=now.looks + 1, action=action, reason=reason, before=round(now.belief, 3),
                           after=round(after, 3), seen=look.description if look else None, seconds=SECONDS.get(action, 0))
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

    def _alert(self, frame: Frame, seen: Seen, visit: dict, status: str) -> None:
        here = (frame.time - datetime.fromisoformat(visit["entered"])).total_seconds()
        lying = (frame.time - datetime.fromisoformat(visit["lying_since"])).total_seconds() if visit["lying_since"] else 0
        broken = rules.met(seen, frame.zone, frame.time, here, lying, self.site)
        if status == "needs a human" and not broken:
            broken = ["unclear"]
        for name in broken:
            rule = rules.RULES.get(name) or rules.Rule("unclear", "medium", "Unclear {name} at {zone}, please check", "Look at the pictures and decide.")
            text = f"{rule.text.format(zone=label(frame.zone), name=seen.name)}, {frame.time:%H:%M}."
            if status == "needs a human" and name != "unclear":
                text = "Please check: possible " + text[0].lower() + text[1:]
            self.store.db.execute(
                "INSERT OR IGNORE INTO alerts (site, time, zone, rule, level, status, text, advice, visit, frame) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (self.site.name, frame.time.isoformat(), frame.zone, rule.name, rule.level, status, text, rule.advice, visit["id"], frame.id))

    def _log(self, frame: Frame, seen: Seen, visit: dict, real: bool) -> None:
        text = f"{seen.name if real else 'Possible ' + seen.name[0].lower() + seen.name[1:]} spotted at {label(frame.zone)}, {frame.time:%H:%M}."
        if seen.type in rules.VEHICLES and real:
            day = frame.time.date().isoformat()
            times = [r["entered"][11:16] for r in self.store.rows(
                "SELECT entered FROM visits WHERE entity = ? AND zone = ? AND substr(entered, 1, 10) = ? AND (belief >= ? OR id = ?) ORDER BY id",
                visit["entity"], frame.zone, day, ALERT_AT, visit["id"])]
            if len(times) > 1:
                text += f" Likely the same vehicle: {len(times)} visits today ({', '.join(times)})."
        self.store.add("events", site=self.site.name, time=frame.time.isoformat(), zone=frame.zone, entity=visit["entity"], text=text, frame=frame.id)


def label(zone: str) -> str:
    return zone.replace("_", " ")
