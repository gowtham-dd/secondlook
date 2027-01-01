"""The agent: takes frames in order, remembers, looks again when it is worth it, and applies the rules."""

import json
import math
from collections import Counter
from dataclasses import asdict, dataclass, field, replace
from datetime import datetime, timedelta

from . import fleet, rules
from .belief import ALERT_AT, CLEAR_HIGH, combine, is_unclear
from .learning import SECONDS, Learned
from .reading import Seen, may_be_same, read, unread
from .safety import ASK_HUMAN, CLOSER, DECIDE, MAX_LOOKS, MIN_ALTITUDE, MIN_BATTERY, ZOOM, Situation, blocked
from .store import Store

NEW_VISIT_AFTER = timedelta(minutes=10)
UNWATCHED = timedelta(minutes=60)  # the drone was elsewhere and nobody was seen leaving, so it may still be the same person or danger
SAME_INCIDENT = timedelta(minutes=10)  # one alert for a rule and place, however many people take part
VERDICT_LASTS = timedelta(minutes=2)  # then an unclear sighting is checked again
BOTH_LOOK = timedelta(minutes=2)  # one drone sees somebody and another does not: for this long, the one who sees is believed
SILENT = timedelta(minutes=30)  # a drone that did not report for this long is not sent anywhere
ROAMING = timedelta(minutes=30)
ON_THE_WAY = timedelta(minutes=2)  # a drone that was sent looks at one place only
RUNNING = 7.0  # metres a second. Nobody gets from one place to another faster
COMPARED = 0.04  # how sure it still is when two different AI checks of several moments say that nothing is there
WATCH_SECONDS = 3  # in video, see first whether it moves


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
    watched: int | None = None    # seconds in view so far, for video
    motion: float | None = None   # evidence from how it moved meanwhile
    not_real: str = ""            # what it is instead, when two AI checks agree. Made beforehand, see video/agree.py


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
    drone: str = "D1"
    things: list[Seen] | None = None                      # the description as read by the AI. Without it, the word list reads it

    def objects(self) -> list[Sighting]:
        if self.sightings is not None:
            return self.sightings
        seen = self.things
        if seen is None:
            seen = read(self.description) or ([Seen("unread", "Note")] if unread(self.description) else [])
        return [Sighting(s, self.score, self.height_px, self.zone, looks=self.looks) for s in seen]

    @classmethod
    def from_dict(cls, d: dict) -> "Frame":
        d = dict(d, time=datetime.fromisoformat(d["time"]))
        d["looks"] = {k: Look(**v) for k, v in d.get("looks", {}).items()}
        if "sightings" in d:
            d["sightings"] = [Sighting(Seen(s["type"], s["name"]), s["score"], s["height_px"], s["zone"], tuple(s["box"]),
                                       {k: Look(**v) for k, v in s.get("looks", {}).items()}, s.get("watched"), s.get("motion"), s.get("not_real", "")) for s in d["sightings"]]
        return cls(**d)


class Agent:
    def __init__(self, store: Store, site: rules.Site | None = None, policy=None):
        self.store, self.site, self.policy = store, site or rules.Site(), policy or Learned()
        self.breaking: Counter = Counter()
        self.matched: set[int] = set()  # objects already found in this frame
        self.logged: dict[tuple[str, str], int] = {}
        self.names: list[str] = []      # people in this frame, as described
        self.drones: dict[str, tuple[datetime, fleet.Drone]] = {}  # where each one was last
        self.sent: dict[str, tuple[datetime, str]] = {}  # the last flight of each drone for a closer look
        self.followed: set[tuple[int, str]] = set()
        self.revealed: list[Sighting] = []  # dangers that only the second look showed

    def process(self, frame: Frame) -> None:
        """Handle one frame. The same frame sent twice changes nothing."""
        with self.store.lock, self.store.db:
            if self.store.rows("SELECT 1 FROM frames WHERE site = ? AND id = ? AND drone = ?", self.site.name, frame.id, frame.drone):
                return
            if self.store.rows("SELECT 1 FROM frames WHERE site = ? AND id = ?", self.site.name, frame.id):
                frame = replace(frame, id=f"{frame.drone}-{frame.id}")  # two drones may count their frames in the same way
                if self.store.rows("SELECT 1 FROM frames WHERE site = ? AND id = ?", self.site.name, frame.id):
                    return
            if frame.drone in self.sent and frame.time > self.sent[frame.drone][0]:
                del self.sent[frame.drone]  # it reports again, so it is where it says
            self.drones[frame.drone] = frame.time, fleet.Drone(frame.drone, frame.x, frame.y, frame.altitude, frame.battery, frame.zone)
            self.store.add("frames", site=self.site.name, id=frame.id, drone=frame.drone, time=frame.time.isoformat(), zone=frame.zone, x=frame.x, y=frame.y,
                           altitude=frame.altitude, battery=frame.battery, description=frame.description, second=frame.second, image=frame.image)
            self.breaking = Counter()  # how many break each rule in this frame, by place
            self.matched = set()
            new, real_ones, objects = [], [], list(frame.objects())
            self.names, self.revealed = [s.seen.name for s in objects if s.seen.type == "person"], []
            for sighting in objects:  # grows when a second look shows a danger
                visit, is_new, real = self._handle(frame, sighting)
                if real:
                    real_ones.append(sighting)
                if is_new:
                    new.append((sighting, visit, real))
                objects += self.revealed
                self.revealed = []
            people = Counter()
            for s in real_ones:
                people[s.zone] += s.seen.count if s.seen.type == "person" else 0
            for zone, n in people.items():
                if n >= self.site.crowd_size:
                    self._handle(frame, Sighting(Seen("crowd", f"Group of {self.site.crowd_size} or more people"), 0.99, 0, zone))
            if frame.sightings is None:
                self._left(frame)
                self._log_each(frame, new)
            else:
                self._log_counts(frame, real_ones)
                self.store.db.execute("UPDATE frames SET description = ? WHERE site = ? AND id = ?", (describe(real_ones), self.site.name, frame.id))

    def _handle(self, frame: Frame, sighting: Sighting) -> tuple[dict, bool, bool]:
        """Returns the visit, whether it is new, and whether the sighting counts as real."""
        seen, zone = sighting.seen, sighting.zone
        visit, is_new = self._remember(frame, seen, zone)
        if seen.type == "person" and not is_new and frame.sightings is None and visit["before"] and visit["before"] != frame.drone and (visit["id"], frame.drone) not in self.followed:
            self._event(frame, zone, visit["entity"], f"{frame.drone} now follows {lower(seen.name)} at {label(zone)}, seen by {visit['before']} before, {frame.time:%H:%M}.")
        self.followed.add((visit["id"], frame.drone))
        level = rules.could_matter(seen, zone, frame.time, self.site)
        critical = level == "critical"
        scores = [sighting.score] + ([sighting.motion] if sighting.motion else [])
        belief, asked, wait = combine(scores), False, False
        if seen.type == "unread":
            self._alert(frame, seen, zone, visit, "needs a human")
            return visit, is_new, True
        if critical:
            self._alert(frame, seen, zone, visit, "open")  # warn first, check afterwards
        fresh = visit["settled"] and frame.time - datetime.fromisoformat(visit["settled"]) <= VERDICT_LASTS
        # An earlier verdict is kept for a while, but a clear sighting always counts more, and harmless smoke is always checked again
        if fresh and not (critical and visit["belief"] < ALERT_AT) and not (sighting.watched is None and belief >= CLEAR_HIGH and visit["belief"] < belief):
            belief = visit["belief"]
        elif level and (is_unclear(belief) or sighting.watched is not None and belief >= CLEAR_HIGH):  # in video, nothing is reported without a zoom
            wait = not critical and sighting.watched is not None and sighting.watched < WATCH_SECONDS
            if not wait:
                belief, asked = self._look_again(frame, sighting, scores, level)
                self.store.db.execute("UPDATE visits SET settled = ? WHERE id = ?", (frame.time.isoformat(), visit["id"]))
                if sighting.not_real and (asked or belief >= ALERT_AT):
                    self._compare(frame, sighting, belief)
                    asked = False
        if sighting.not_real and not critical:
            belief = min(belief, COMPARED)

        self.store.db.execute("UPDATE visits SET belief = ? WHERE id = ?", (belief, visit["id"]))
        self.store.add("detections", site=self.site.name, frame=frame.id, entity=visit["entity"], type=seen.type, name=seen.name, zone=zone,
                       score=sighting.score, height_px=sighting.height_px, belief=round(belief, 3), box=json.dumps(sighting.box) if sighting.box else None)
        real = belief >= ALERT_AT and not wait and not asked
        if critical:
            if not asked and not is_unclear(belief):
                self.store.db.execute("UPDATE alerts SET status = ? WHERE site = ? AND (rule = ? OR visit = ? AND level = 'critical') AND zone = ? AND last_time = ? AND status != 'confirmed'",  # a weak view never cancels a clear one
                                      ("confirmed" if real else "stood down", self.site.name, seen.type, visit["id"], zone, frame.time.isoformat()))
        elif asked:
            self._alert(frame, seen, zone, visit, "needs a human")
        elif real:
            self._alert(frame, seen, zone, visit, "open")
        return visit, is_new, real

    def _remember(self, frame: Frame, seen: Seen, zone: str) -> tuple[dict, bool]:
        """The current visit of this object. Looks alone cannot prove it is the same one, so returns are called likely."""
        now, gap = frame.time.isoformat(), self._gap(frame, seen, zone)
        known = self.store.rows("SELECT id FROM entities WHERE site = ? AND type = ? AND name = ? ORDER BY last_seen DESC, id DESC", self.site.name, seen.type, seen.name)
        if frame.sightings is None and seen.type == "person":
            known = [k for k in known if self._reachable(k["id"], frame, zone)]
        if frame.sightings is None and (same := self._still_here(frame, seen, zone)):
            known = [{"id": same}]
        entity = known[0]["id"] if known else self.store.add("entities", site=self.site.name, type=seen.type, name=seen.name, first_seen=now, last_seen=now)
        self.store.db.execute("UPDATE entities SET last_seen = MAX(last_seen, ?) WHERE id = ?", (now, entity))
        last = self.store.rows("SELECT * FROM visits WHERE entity = ? ORDER BY id DESC LIMIT 1", entity)
        self.matched.add(entity)
        never_left = seen.still and last and not last[0]["left"]
        is_new = not last or last[0]["zone"] != zone or bool(last[0]["left"]) or not never_left and frame.time - datetime.fromisoformat(last[0]["last_seen"]) > gap
        visit = self.store.add("visits", entity=entity, zone=zone, entered=now, since=now, belief=0.5) if is_new else last[0]["id"]
        if not is_new and frame.time - datetime.fromisoformat(last[0]["last_seen"]) > NEW_VISIT_AFTER:
            self.store.db.execute("UPDATE visits SET since = ? WHERE id = ?", (now, visit))  # nobody watched in between
        self.store.db.execute("UPDATE visits SET last_seen = MAX(COALESCE(last_seen, ''), ?), lying_since = CASE WHEN ? THEN COALESCE(lying_since, ?) END, drone = ?, x = ?, y = ? WHERE id = ?", (now, seen.lying, now, frame.drone, frame.x, frame.y, visit))
        return {**self.store.rows("SELECT * FROM visits WHERE id = ?", visit)[0], "before": None if is_new else last[0]["drone"]}, is_new

    def _reachable(self, entity: int, frame: Frame, zone: str) -> bool:
        """Two drones can see two people who look alike. Nobody can be at both places within a few seconds."""
        last = self.store.rows("SELECT zone, x, y, last_seen FROM visits WHERE entity = ? ORDER BY id DESC LIMIT 1", entity)
        if not last or last[0]["zone"] == zone:
            return True
        passed = abs((frame.time - datetime.fromisoformat(last[0]["last_seen"])).total_seconds())
        return math.hypot(last[0]["x"] - frame.x, last[0]["y"] - frame.y) <= passed * RUNNING

    def _gap(self, frame: Frame, seen: Seen, zone: str) -> timedelta:
        matters = seen.type not in rules.VEHICLES and rules.could_matter(seen, zone, frame.time, self.site)
        return UNWATCHED if matters and frame.sightings is None else NEW_VISIT_AFTER

    def _still_here(self, frame: Frame, seen: Seen, zone: str) -> int | None:
        """Text describes the same person in different words, so a fitting description at the same place shortly before is the same visit."""
        recent = self.store.rows("SELECT e.id, e.name FROM visits v JOIN entities e ON e.id = v.entity WHERE e.site = ? AND e.type = ? AND v.zone = ? AND v.left = 0 AND v.last_seen >= ? ORDER BY e.name = ? DESC, v.id DESC",
                                 self.site.name, seen.type, zone, (frame.time - self._gap(frame, seen, zone)).isoformat(), seen.name)
        return next((r["id"] for r in recent if r["id"] not in self.matched and may_be_same(r["name"], seen.name)), None)

    def _left(self, frame: Frame) -> None:
        """Whoever was at this place and is not in this frame has left. Another drone may look from a side where nobody can be seen, and a picture can arrive late."""
        for r in self.store.rows("SELECT v.id, v.entity, v.drone, v.last_seen, e.type, e.name FROM visits v JOIN entities e ON e.id = v.entity WHERE e.site = ? AND v.zone = ? AND v.left = 0", self.site.name, frame.zone):
            passed = frame.time - datetime.fromisoformat(r["last_seen"])
            if r["entity"] in self.matched or passed < timedelta(0) or r["drone"] != frame.drone and passed <= BOTH_LOOK:
                continue
            self.store.db.execute("UPDATE visits SET left = 1 WHERE id = ?", (r["id"],))
            if r["type"] in rules.CRITICAL:
                self._event(frame, frame.zone, r["entity"], f"{r['name']} no longer seen at {label(frame.zone)}, {frame.time:%H:%M}.")

    def _look_again(self, frame: Frame, sighting: Sighting, scores: list[float], level: str) -> tuple[float, bool]:
        """Let the policy choose until it decides. Returns the belief, and whether a human has to check."""
        best, options = self._who(frame)
        now = Situation(combine(scores), sighting.height_px, frame.battery, frame.altitude, level, recorded=frame.recorded)
        if best:  # the one who would fly closer counts, and not only the one who saw it
            now = replace(now, battery=max(best.battery, MIN_BATTERY + 1), altitude=self.drones[best.drone][1].altitude)
        while True:
            # The policy is for unclear sightings. A clear one in video is zoomed once, because that costs almost nothing
            sure = now.looks == 0 and now.belief >= CLEAR_HIGH and ZOOM in sighting.looks
            action = ZOOM if sure else self.policy(now) if is_unclear(now.belief) else DECIDE
            stopped = blocked(now)
            look = sighting.looks.get(action) if action in (ZOOM, CLOSER) else None
            reason = self._reason(action, now, stopped)
            if options and (action == CLOSER or CLOSER in stopped and not now.looks >= MAX_LOOKS and action == ASK_HUMAN):
                reason += " " + fleet.explain(best, options)
            if action in (ZOOM, CLOSER) and look is None:
                action, reason = ASK_HUMAN, f"The {action.replace('_', ' ')} gave no picture, so a human has to check."
            after = combine(scores + [look.score]) if look else now.belief
            self.store.add("looks", site=self.site.name, frame=frame.id, step=now.looks + 1, action=action, reason=reason, before=round(now.belief, 3),
                           after=round(after, 3), seen=look.description if look else None, seconds=best.seconds if best and action == CLOSER else SECONDS.get(action, 0), zone=sighting.zone,
                           drone=best.drone if best and action == CLOSER else frame.drone, options=json.dumps([asdict(o) for o in options]) if options else None,
                           image_before=look.image_before if look else None, image_after=look.image if look else None)
            if not look:
                return now.belief, action == ASK_HUMAN
            if action == CLOSER and best:
                self._sent(frame, sighting, best, options)
            if frame.sightings is None:
                self.revealed += [Sighting(s, look.score, look.height_px, sighting.zone) for s in read(look.description) if s.type in rules.CRITICAL and s.type != sighting.seen.type and look.score >= ALERT_AT]
            scores = scores + [look.score]
            now = replace(now, belief=after, height_px=look.height_px, looks=now.looks + 1, zoomed=now.zoomed or action == ZOOM,
                          altitude=now.altitude / 2 if action == CLOSER else now.altitude)

    def _compare(self, frame: Frame, sighting: Sighting, belief: float) -> None:
        """The last step in video: the best pictures of several moments. Only noted here, the two AI checks were made beforehand."""
        last = self.store.rows("SELECT step FROM looks WHERE site = ? ORDER BY id DESC LIMIT 1", self.site.name)[0]
        self.store.add("looks", site=self.site.name, frame=frame.id, step=last["step"] + 1, action="compare",
                       reason=f"Two different AI checks compared the best pictures of several moments. Both say that there is no {sighting.seen.type}.",
                       before=round(belief, 3), after=COMPARED, seen=f"Gemini sees {sighting.not_real}", seconds=0, zone=sighting.zone, drone=frame.drone)

    def _who(self, frame: Frame) -> tuple[fleet.Option | None, list[fleet.Option]]:
        """Which drone would fly closer. With one drone there is nothing to choose."""
        ready = [d for t, d in self.drones.values() if abs(frame.time - t) <= SILENT]
        if frame.recorded or len(ready) < 2:
            return None, []
        busy = {id: f"looking closer at {label(zone)}" for id, (t, zone) in self.sent.items() if zone != frame.zone and abs(frame.time - t) <= ON_THE_WAY}
        for r in self.store.rows("SELECT a.zone, a.rule, v.drone FROM alerts a JOIN visits v ON v.id = a.visit WHERE a.site = ? AND a.level = 'critical' AND a.status != 'stood down' AND v.left = 0 AND a.last_time >= ?",
                                 self.site.name, (frame.time - SAME_INCIDENT).isoformat()):
            there = [d.id for d in ready if d.zone == r["zone"]]  # one of them has to stay
            if there:
                busy[r["drone"] if r["drone"] in there else there[0]] = f"watching the {r['rule'].replace('_', '-')} at {label(r['zone'])}"
        return fleet.choose([replace(d, busy=busy.get(d.id, "")) for d in ready], frame.x, frame.y)

    def _sent(self, frame: Frame, sighting: Sighting, best: fleet.Option, options: list[fleet.Option]) -> None:
        """The chosen drone is now at the place, lower and with less battery."""
        was = self.drones[best.drone][1]
        self.drones[best.drone] = frame.time, fleet.Drone(best.drone, frame.x, frame.y, max(was.altitude / 2, MIN_ALTITUDE), best.battery, frame.zone)
        if best.metres:
            self.sent[best.drone] = frame.time, frame.zone
            why = next((f" {o.drone} could not: {o.blocked}." for o in options if o.drone == frame.drone and o.blocked), "")
            self._event(frame, sighting.zone, None, f"{best.drone} flew {best.metres} m from {label(was.zone)} to {label(sighting.zone)} for a closer look, {frame.time:%H:%M}.{why}")

    def _reason(self, action: str, s: Situation, stopped: dict[str, str]) -> str:
        what = {ZOOM: "Zoom in", CLOSER: "Fly closer", DECIDE: "Decide now", ASK_HUMAN: "Ask a human"}[action]
        text = f"{what}: {s.belief:.0%} sure it is real, {s.height_px:.0f} px tall."
        if isinstance(self.policy, Learned) and (values := self.policy.values(s)):
            text += " Expected cost: " + ", ".join(f"{a.replace('_', ' ')} {abs(v):.1f}" for a, v in sorted(values.items(), key=lambda p: -p[1])) + "."
            if self.policy.tied(s):
                text += " The best two are about equal, so the one that takes the drone no time is used."
        if stopped:
            text += " Blocked: " + "; ".join(f"{a.replace('_', ' ')} ({why})" for a, why in stopped.items()) + "."
        return text

    def _alert(self, frame: Frame, seen: Seen, zone: str, visit: dict, status: str) -> None:
        here, first_here = ((frame.time - datetime.fromisoformat(visit[k])).total_seconds() for k in ("since", "entered"))
        lying = (frame.time - datetime.fromisoformat(visit["lying_since"])).total_seconds() if visit["lying_since"] else 0
        broken = rules.met(seen, zone, frame.time, here, lying, self.site)
        if status == "needs a human" and not broken:
            broken = ["unclear"]
        if not broken and seen.type == "person" and not seen.guard and frame.sightings is None and self.site.is_night(frame.time) and self.site.minds_people(zone) and self._roams(frame, visit):
            broken.append("prowling")
        broken = [(name, status) for name in broken]
        # Here before and here again, but not watched in between: only a human can tell whether it was loitering
        broken = broken or [(name, "needs a human") for name in rules.met(seen, zone, frame.time, first_here, lying, self.site)]
        now = frame.time.isoformat()
        for name, status in broken:
            rule = rules.RULES.get(name) or rules.Rule("unclear", "medium", "Unclear {name} at {zone}, please check", "Look at the pictures and decide.")
            level = self.site.level(zone, rule.level) if name in rules.BY_AREA else rule.level
            unsure = status == "needs a human"
            self.breaking[name, zone, unsure] += seen.count
            most = self.breaking[name, zone, unsure]
            known = self.store.rows("SELECT * FROM alerts WHERE site = ? AND rule = ? AND zone = ? AND (last_time >= ? OR visit = ?) ORDER BY id DESC LIMIT 1",
                                    self.site.name, rule.name, zone, (frame.time - SAME_INCIDENT).isoformat(), visit["id"])
            if known and known[0]["status"] == "stood down":
                known = []
            if known and not self._same_incident(known[0], frame, seen, visit):
                known = []
            first = known[0] if known else None
            if first and unsure and first["status"] != "needs a human":
                continue  # already reported with more certainty
            upgrade = bool(first) and first["status"] == "needs a human" and not unsure
            if first and not upgrade:
                most = max(most, first["most"])
            when = frame.time if not first or upgrade else datetime.fromisoformat(first["time"])
            text = f"{rule.text.format(zone=label(zone), name=seen.name)}, {when:%H:%M}."
            if most > 1 and text.startswith("Person "):
                text = f"{most} people {text.removeprefix('Person ')}"
            if unsure and name not in ("unclear", "unread"):
                text = "Please check: possible " + text[0].lower() + text[1:] if most == 1 else f"Please check: possibly {text}"
            if not first:
                self.store.add("alerts", site=self.site.name, time=now, zone=zone, rule=rule.name, level=level, status=status, text=text, advice=rule.advice,
                               frame=frame.id, last_time=now, most=most, visit=visit["id"], drone=frame.drone)
            elif upgrade:
                self.store.db.execute("UPDATE alerts SET time = ?, status = ?, text = ?, frame = ?, last_time = ?, most = ? WHERE id = ?", (now, status, text, frame.id, now, most, first["id"]))
            else:
                self.store.db.execute("UPDATE alerts SET last_time = ?, text = ?, most = ? WHERE id = ?", (now, text, most, first["id"]))

    def _roams(self, frame: Frame, visit: dict) -> bool:
        """The same person at two or more places within half an hour."""
        places = self.store.rows("SELECT COUNT(DISTINCT zone) AS n FROM visits WHERE entity = ? AND last_seen >= ? AND belief >= ?", visit["entity"], (frame.time - ROAMING).isoformat(), ALERT_AT)
        return places[0]["n"] > 1

    def _same_incident(self, first: dict, frame: Frame, seen: Seen, visit: dict) -> bool:
        """Whether this belongs to an alert that was already given. Another person, or a danger that was over and is back, is a new one."""
        if frame.sightings is not None or first["visit"] == visit["id"]:
            return True
        other = self.store.rows("SELECT v.left, v.entity, e.name FROM visits v JOIN entities e ON e.id = v.entity WHERE v.id = ?", first["visit"])[0]
        if seen.type in rules.CRITICAL:
            return not other["left"]
        if seen.type != "person" or seen.count > 1 or other["entity"] == visit["entity"]:
            return True
        return any(may_be_same(other["name"], n) for n in (seen.name, *self.names))

    def _log_each(self, frame: Frame, new: list[tuple[Sighting, dict, bool]]) -> None:
        for sighting, visit, real in new:
            seen, zone = sighting.seen, sighting.zone
            if seen.type == "unread":
                self._event(frame, zone, None, f"Not understood at {label(zone)}, {frame.time:%H:%M}: \"{frame.description}\"")
                continue
            name = seen.name if real else "Possible " + seen.name[0].lower() + seen.name[1:]
            again = self._visits_today(frame, zone, visit, seen.name) if seen.type in rules.VEHICLES and real else ""
            self._event(frame, zone, visit["entity"], f"{name} spotted at {label(zone)}, {frame.time:%H:%M}.{again}{' Looks like security, so no alert.' if seen.guard else ''}")

    def _log_counts(self, frame: Frame, real: list[Sighting]) -> None:
        """Busy video: a line when people or vehicles appear at a place, and when there are clearly more than before."""
        for (kind, zone), n in Counter((kind_of(s.seen), s.zone) for s in real).items():
            before = self.logged.get((kind, zone), 0)
            if n > before * 1.5 + (1 if before else 0):
                self.logged[kind, zone] = n
                more = "now " if before else ""
                types = Counter(s.seen.type for s in real if s.zone == zone and kind_of(s.seen) == "vehicle").most_common() if kind == "vehicle" else []
                which = f" ({', '.join(amount(m, t) for t, m in types)})" if types else ""
                self._event(frame, zone, None, f"{more}{amount(n, kind)}".capitalize() + f"{which} {'' if before else 'spotted '}at {label(zone)}, {frame.time:%H:%M}.")

    def _visits_today(self, frame: Frame, zone: str, visit: dict, visit_name: str) -> str:
        times = [r["entered"][11:16] for r in self.store.rows(
            "SELECT entered FROM visits WHERE entity = ? AND zone = ? AND substr(entered, 1, 10) = ? AND (belief >= ? OR id = ?) ORDER BY id",
            visit["entity"], zone, frame.time.date().isoformat(), ALERT_AT, visit["id"])]
        same = "Same number plate" if visit_name.endswith(")") else "Likely the same vehicle"
        return f" {same}: {len(times)} visits today ({', '.join(times)})." if len(times) > 1 else ""

    def _event(self, frame: Frame, zone: str, entity: int | None, text: str) -> None:
        self.store.add("events", site=self.site.name, time=frame.time.isoformat(), zone=zone, entity=entity, text=text, frame=frame.id)


def lower(name: str) -> str:
    return name[0].lower() + name[1:]


def label(zone: str) -> str:
    return zone.replace("_", " ")


def kind_of(seen: Seen) -> str:
    return "vehicle" if seen.type in rules.VEHICLES else seen.type


def amount(n: int, kind: str) -> str:
    return f"{n} {('person' if n == 1 else 'people') if kind == 'person' else kind + ('' if n == 1 else 's')}"


def describe(real: list[Sighting]) -> str:
    """What the checked sightings of a video frame show, in one or two sentences."""
    kinds, people = Counter(kind_of(s.seen) for s in real), Counter(s.zone for s in real if s.seen.type == "person")
    if not kinds:
        return "Nobody and no vehicles in view."
    text = " and ".join(amount(kinds[k], k) for k in ("person", "vehicle") if kinds[k]) + " in view."
    if people:
        (zone, most), n = people.most_common(1)[0], kinds["person"]
        text += f" {'All' if most == n else f'Most people ({most})' if most * 2 > n else f'The largest group ({most})'} at {label(zone)}." if n > 1 else f" The person is at {label(zone)}."
    return text
