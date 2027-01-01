"""Fixed limits on what the agent may do. The policy only ever chooses from what is allowed here."""

from dataclasses import dataclass

ZOOM, CLOSER, DECIDE, ASK_HUMAN = "zoom", "fly_closer", "decide", "ask_human"
ACTIONS = (ZOOM, CLOSER, DECIDE, ASK_HUMAN)

MIN_BATTERY = 30    # percent
MIN_ALTITUDE = 15   # metres
MAX_LOOKS = 2       # for each sighting


@dataclass(frozen=True)
class Situation:
    belief: float
    height_px: float      # how tall the object is in the picture
    battery: float
    altitude: float
    level: str            # critical, high or medium
    zoomed: bool = False
    looks: int = 0
    no_fly: bool = False
    recorded: bool = False  # the picture comes from a file, so the drone cannot be moved


def blocked(s: Situation) -> dict[str, str]:
    """The actions that are not allowed now, each with the reason."""
    out = {}
    if s.looks >= MAX_LOOKS:
        out[ZOOM] = out[CLOSER] = f"{MAX_LOOKS} looks already used"
        return out
    if s.zoomed:
        out[ZOOM] = "already zoomed in"
    if s.recorded:
        out[CLOSER] = "recorded video, the drone cannot be moved"
    elif s.battery <= MIN_BATTERY:
        out[CLOSER] = f"battery at {s.battery:.0f}%, more than {MIN_BATTERY}% needed"
    elif s.altitude / 2 < MIN_ALTITUDE:
        out[CLOSER] = f"would go below {MIN_ALTITUDE} m"
    elif s.no_fly:
        out[CLOSER] = "no-fly area"
    return out


def allowed(s: Situation) -> list[str]:
    stop = blocked(s)
    return [a for a in ACTIONS if a not in stop]
