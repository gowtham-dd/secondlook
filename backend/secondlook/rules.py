"""Fixed rules that decide when to alert. The same input always gives the same alert."""

from dataclasses import dataclass, field
from datetime import datetime

CRITICAL = ("fire", "hazard", "weapon", "break_in", "violence", "injury")
ALWAYS = (*CRITICAL, "damage", "suspicious", "crowd", "unread")  # the same by day and by night
VEHICLES = ("truck", "van", "car", "motorcycle")


LEVELS = {"low": None, "medium": "medium", "high": "high", "critical": "critical"}  # how risky an area is, and how loud its alerts are. Low is only written in the log


@dataclass(frozen=True)
class Area:
    """What the owner allows at one place. "allowed": always fine. "night": not at night. "never": not at all."""
    people: str = "allowed"
    vehicles: str = "allowed"
    linger: int = 0  # seconds a person may stay there at night. 0 means as long as they like
    risk: str = "medium"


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
    areas: dict[str, Area] = field(default_factory=dict)  # places with rules of their own. All other places follow the settings above

    def is_night(self, t: datetime) -> bool:
        if self.night_from <= self.night_to:
            return self.night_from <= t.hour < self.night_to
        return t.hour >= self.night_from or t.hour < self.night_to

    def forbids(self, rule: str, t: datetime) -> bool:
        return rule == "never" or rule == "night" and self.is_night(t)

    def level(self, zone: str, usual: str) -> str:
        """The owner decides how serious an area is. Fire, weapons and injuries do not ask for this."""
        area = self.areas.get(zone)
        return LEVELS[area.risk] or usual if area else usual

    def minds_people(self, zone: str) -> bool:
        area = self.areas.get(zone)
        return not area or area.risk != "low" and (area.people != "allowed" or area.linger > 0)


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
    Rule("violence", "critical", "Fight or attack at {zone}", "Send security now and call the police. Nobody should step in alone."),
    Rule("injury", "critical", "Person hurt at {zone}", "Call an ambulance and send a first aider."),
    Rule("restricted", "high", "Person in restricted area at {zone}", "Ask the guard to check who it is."),
    Rule("loitering", "high", "Person loitering at {zone}", "Speak to the person through the gate or send the guard."),
    Rule("lying", "high", "Person on the ground at {zone}", "Send someone to help and be ready to call an ambulance."),
    Rule("prowling", "high", "Person moving around the site at night, now at {zone}", "Follow with a drone and send the guard."),
    Rule("damage", "high", "Damage at {zone}", "Check whether somebody came in, and repair it today."),
    Rule("suspicious", "medium", "Suspicious behaviour at {zone}", "Keep a drone there and look at the pictures."),
    Rule("open", "medium", "Gate or door open at night at {zone}", "Send the guard to close it and look around."),
    Rule("unread", "medium", "Something unusual at {zone}, please read the note", "The agent did not understand this note. Read it and decide."),
    Rule("crowd", "medium", "{name} at {zone}", "Check whether an event is planned, and keep the exits free."),
    Rule("vehicle_night", "medium", "{name} after hours at {zone}", "Check whether a delivery was expected."),
    Rule("vehicle_banned", "medium", "{name} where no vehicle is allowed, at {zone}", "Ask the driver to leave, and check how it came in."),
)}
BY_AREA = ("restricted", "loitering", "prowling", "vehicle_night", "vehicle_banned")  # rules whose level follows the risk of the area


def met(seen, zone: str, now: datetime, here_seconds: float, lying_seconds: float, site: Site) -> list[str]:
    """Rules that are broken now, if the sighting is real."""
    if seen.type in ALWAYS or seen.type == "open" and site.is_night(now):
        return [seen.type]
    out = []
    if area := site.areas.get(zone):
        if seen.type == "person":
            if area.risk != "low" and not seen.guard:
                if site.forbids(area.people, now):
                    out.append("restricted")
                elif area.linger and site.is_night(now) and here_seconds >= area.linger:
                    out.append("loitering")
            if seen.lying and lying_seconds >= site.lying_seconds:
                out.append("lying")
        elif seen.type in VEHICLES and area.risk != "low" and site.forbids(area.vehicles, now):
            out.append("vehicle_banned" if area.vehicles == "never" else "vehicle_night")
        return out
    if seen.type == "person":
        if zone in site.restricted and not seen.guard:
            out.append("restricted")
        elif not seen.guard and site.is_night(now) and here_seconds >= site.loiter_seconds:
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
    if seen.type == "damage":
        return "high"
    if seen.type == "suspicious" or seen.type == "open" and site.is_night(now):
        return "medium"
    if area := site.areas.get(zone):
        if seen.type == "person":
            matters = not seen.guard and (site.forbids(area.people, now) or area.linger and site.is_night(now))
            return "high" if seen.lying else LEVELS[area.risk] if matters else None
        return LEVELS[area.risk] if seen.type in VEHICLES and site.forbids(area.vehicles, now) else None
    if seen.type == "person" and (seen.lying or not seen.guard and (zone in site.restricted or site.is_night(now))):
        return "high"
    if seen.type in VEHICLES and site.is_night(now):
        return "medium"
    return None
