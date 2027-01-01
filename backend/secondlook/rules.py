"""Fixed rules that decide when to alert. The same input always gives the same alert."""

from dataclasses import dataclass, field
from datetime import datetime

CRITICAL = ("fire", "hazard", "weapon", "break_in")
VEHICLES = ("truck", "van", "car", "motorcycle")


@dataclass(frozen=True)
class Site:
    """Settings of one property."""
    name: str = "demo-warehouse"
    restricted: frozenset = field(default_factory=lambda: frozenset({"fence", "storage"}))
    night_from: int = 22
    night_to: int = 6
    loiter_seconds: int = 120
    lying_seconds: int = 10
    crowd_size: int = 12

    def is_night(self, t: datetime) -> bool:
        return t.hour >= self.night_from or t.hour < self.night_to


@dataclass(frozen=True)
class Rule:
    name: str
    level: str
    text: str
    advice: str


RULES = {r.name: r for r in (
    Rule("fire", "critical", "Smoke or fire at {zone}", "Call the fire service and keep people away from the area."),
    Rule("hazard", "critical", "Leak, flood or sparks at {zone}", "Keep people away and call maintenance now."),
    Rule("weapon", "critical", "Possible weapon at {zone}", "Keep staff inside and call the police."),
    Rule("break_in", "critical", "Possible break-in at {zone}", "Send security to the area now and keep the recording."),
    Rule("restricted", "high", "Person in restricted area at {zone}", "Ask the guard to check who it is."),
    Rule("loitering", "high", "Person loitering at {zone}", "Speak to the person through the gate or send the guard."),
    Rule("lying", "high", "Person on the ground at {zone}", "Send someone to help and be ready to call an ambulance."),
    Rule("unread", "medium", "Something unusual at {zone}, please read the note", "The agent did not understand this note. Read it and decide."),
    Rule("crowd", "medium", "{name} at {zone}", "Check whether an event is planned, and keep the exits free."),
    Rule("vehicle_night", "medium", "{name} after hours at {zone}", "Check whether a delivery was expected."),
)}


def met(seen, zone: str, now: datetime, here_seconds: float, lying_seconds: float, site: Site) -> list[str]:
    """Rules that are broken now, if the sighting is real."""
    if seen.type in CRITICAL or seen.type in ("crowd", "unread"):
        return [seen.type]
    out = []
    if seen.type == "person":
        if zone in site.restricted and not seen.guard:
            out.append("restricted")
        if not seen.guard and site.is_night(now) and here_seconds >= site.loiter_seconds:
            out.append("loitering")
        if seen.lying and lying_seconds >= site.lying_seconds:
            out.append("lying")
    elif seen.type in VEHICLES and site.is_night(now):
        out.append("vehicle_night")
    return out


def could_matter(seen, zone: str, now: datetime, site: Site) -> str | None:
    """The level of the worst rule this sighting breaks now or could break soon. None means it only needs to be logged."""
    if seen.type in CRITICAL:
        return "critical"
    if seen.type == "person" and (seen.lying or not seen.guard and (zone in site.restricted or site.is_night(now))):
        return "high"
    if seen.type in VEHICLES and site.is_night(now):
        return "medium"
    return None
