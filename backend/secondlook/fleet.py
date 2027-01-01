"""Several drones on one site: who flies closer when a sighting needs a second look.

The policy decides whether to fly closer. This file decides who, with a short sum that anyone can check by hand.
SPEED and RANGE are assumed, not measured.
"""

import math
import random
from dataclasses import dataclass, replace

from .safety import MIN_ALTITUDE, MIN_BATTERY

SPEED = 10.0           # metres a second
RANGE = 60.0           # metres for one percent of battery
LOOK_SECONDS = 20      # going down and looking, at the place itself
TIRED = 50             # below this battery, every missing percent counts like one second more
NEAR = 5.0             # metres. Closer than this, the drone is already there


@dataclass(frozen=True)
class Drone:
    id: str
    x: float
    y: float
    altitude: float
    battery: float
    zone: str = ""
    busy: str = ""     # why it must stay where it is


@dataclass(frozen=True)
class Option:
    """What it would take one drone to fly closer."""
    drone: str
    metres: int
    seconds: int
    battery: int       # left after the flight there
    blocked: str = ""

    @property
    def cost(self) -> float:
        return self.seconds + max(0, TIRED - self.battery)


def option(d: Drone, x: float, y: float) -> Option:
    metres = math.hypot(d.x - x, d.y - y)
    metres = 0.0 if metres < NEAR else metres
    left = d.battery - metres / RANGE
    why = (d.busy if d.busy and metres else f"battery {'would be' if metres else 'at'} {left:.0f}%, more than {MIN_BATTERY}% needed" if left <= MIN_BATTERY
           else f"would go below {MIN_ALTITUDE} m" if d.altitude / 2 < MIN_ALTITUDE else "")
    return Option(d.id, round(metres), round(metres / SPEED) + LOOK_SECONDS, round(left), why)


def choose(drones: list[Drone], x: float, y: float) -> tuple[Option | None, list[Option]]:
    """The best drone that is allowed to go, and all of them for the record. The same input always gives the same drone."""
    options = sorted((option(d, x, y) for d in drones), key=lambda o: (bool(o.blocked), o.cost, o.drone))
    return (options[0] if options and not options[0].blocked else None), options


def explain(best: Option | None, options: list[Option]) -> str:
    others = "; ".join(f"{o.drone} {f'blocked ({o.blocked})' if o.blocked else f'{o.metres} m, {o.battery}% battery left'}" for o in options if o is not best)
    told = f"{best.drone} goes: {f'{best.metres} m away' if best.metres else 'already there'}, {best.battery}% battery left." if best else "No drone may fly closer."
    return told + (f" Others: {others}." if others else "")


# --- is it worth it? A simulation ---

def who_saw_it(drones: list[Drone], x: float, y: float) -> Option | None:
    first = option(drones[0], x, y)
    return None if first.blocked else first


def compare(sizes: tuple[int, ...] = (1, 2, 3, 5), rounds: int = 20_000, seed: int = 7) -> list[dict]:
    """How often a closer look is possible, and how long it takes. Places and batteries are random, so this shows the idea and not a real site."""
    out = []
    for n in sizes:
        rng, count = random.Random(seed), {"saw": [0, 0], "fleet": [0, 0]}
        for _ in range(rounds):
            x, y = rng.uniform(-100, 100), rng.uniform(-100, 100)
            drones = [Drone(f"D{i + 1}", rng.uniform(-100, 100), rng.uniform(-100, 100), rng.uniform(20, 60), rng.uniform(10, 100), busy="watching a fire" if rng.random() < 0.1 else "") for i in range(n)]
            drones[0] = replace(drones[0], x=x, y=y)  # the one that saw it
            for name, best in (("saw", who_saw_it(drones, x, y)), ("fleet", choose(drones, x, y)[0])):
                if best:
                    count[name][0] += 1
                    count[name][1] += best.seconds
        out.append({"drones": n, **{k: {"possible": round(done / rounds, 3), "seconds": round(s / max(done, 1), 1)} for k, (done, s) in count.items()}})
    return out
