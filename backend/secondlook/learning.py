"""Learns which look is worth taking, with Q-learning in a simulator.

CLARITY was set after a test on 80 real sightings: zooming separated people from false finds with 0.86 (0.5 is guessing).
All other numbers are ASSUMED. The result shows what the best behaviour is if they hold, not how a real drone performs.
"""

import json
import random
from collections import defaultdict
from dataclasses import replace
from pathlib import Path

from .belief import ALERT_AT, PRIOR, is_unclear, log_odds, probability
from .safety import ACTIONS, ASK_HUMAN, CLOSER, DECIDE, ZOOM, Situation, allowed

POLICY_FILE = Path(__file__).with_name("policy.json")

COST = {"miss_high": 30.0, "miss_medium": 15.0, "false_alarm": 4.0, ASK_HUMAN: 2.0, ZOOM: 0.1, CLOSER: 1.0}
SECONDS = {ZOOM: 2, CLOSER: 20}
ZOOM_GAIN, CLOSER_GAIN = 3.0, 2.5   # how much taller an object becomes
CLOSE = 0.1
CLARITY = 42.0                      # pixels of height for one unit of clarity


def clarity(height_px: float, scale: float = CLARITY) -> float:
    """How well a look separates real from harmless. Larger objects are easier, up to a limit."""
    return min(3.0, max(0.3, height_px / scale))


def key(s: Situation) -> str:
    """The situation in a few steps, so that a table is enough and every choice can be read."""
    belief = 0 if s.belief < 0.05 else 1 + min(9, int(s.belief * 10))  # with a dear miss, 3% and 8% are not the same
    size = sum(s.height_px >= x for x in (20, 40, 80))
    return f"{belief}|{size}|{int(s.zoomed)}|{s.looks}|{int(CLOSER in allowed(s))}|{'high' if s.level != 'medium' else 'medium'}"


class World:
    """One unclear sighting. Whether it is real stays hidden from the agent."""

    def __init__(self, rng: random.Random, scale: float = CLARITY):
        self.rng, self.scale = rng, scale
        while True:
            self.real = rng.random() < PRIOR
            height = rng.uniform(8, 60)
            odds = log_odds(PRIOR) + self._evidence(height)
            if is_unclear(probability(odds)):
                break
        self.odds = odds
        self.now = Situation(probability(odds), height, rng.uniform(10, 100), rng.uniform(20, 60), rng.choice(("high", "medium")))

    def _evidence(self, height: float) -> float:
        # The agent reads scores as if CLARITY were right. With another scale the world is harder or easier than it thinks
        believed, true = clarity(height), clarity(height, self.scale)
        sign = 1 if self.real else -1
        return believed * (sign * true / 2 + self.rng.gauss(0, 1))

    def step(self, action: str) -> tuple[float, bool, str]:
        """Returns the reward, whether it is over, and the outcome."""
        s = self.now
        if action not in allowed(s):
            raise ValueError(f"{action} is not allowed")
        if action == ASK_HUMAN:
            return -COST[ASK_HUMAN], True, "asked"
        if action == DECIDE:
            alert = s.belief >= ALERT_AT
            if alert == self.real:
                return 0.0, True, "right"
            return (-COST["false_alarm"], True, "false_alarm") if alert else (-COST[f"miss_{s.level}"], True, "miss")
        height = s.height_px * (ZOOM_GAIN if action == ZOOM else CLOSER_GAIN)
        self.odds += self._evidence(height)
        self.now = replace(s, belief=probability(self.odds), height_px=height, looks=s.looks + 1, zoomed=s.zoomed or action == ZOOM,
                           battery=s.battery - (3 if action == CLOSER else 0), altitude=s.altitude / 2 if action == CLOSER else s.altitude)
        return -COST[action], False, ""


def train(episodes: int = 300_000, seed: int = 1) -> dict[str, dict[str, float]]:
    rng = random.Random(seed)
    q: dict = defaultdict(dict)
    seen: dict = defaultdict(int)
    for n in range(episodes):
        world, over = World(rng), False
        explore = max(0.1, 1 - n / (episodes * 0.6))
        while not over:
            state, options = key(world.now), allowed(world.now)
            action = rng.choice(options) if rng.random() < explore else max(options, key=lambda a: q[state].get(a, 0.0))
            reward, over, _ = world.step(action)
            future = 0.0 if over else max(q[key(world.now)].get(a, 0.0) for a in allowed(world.now))
            seen[state, action] += 1
            old = q[state].get(action, 0.0)
            q[state][action] = old + (reward + future - old) / seen[state, action] ** 0.7
    return {s: {a: round(v, 3) for a, v in sorted(values.items())} for s, values in sorted(q.items())}


# --- policies: each picks one of the allowed actions ---

def never_look(s: Situation) -> str:
    return DECIDE


def zoom_once(s: Situation) -> str:
    return ZOOM if ZOOM in allowed(s) else DECIDE


def by_hand(s: Situation) -> str:
    """The flow chart from the first spec: look while it is unclear and allowed, then ask a human."""
    if not is_unclear(s.belief):
        return DECIDE
    return next((a for a in (ZOOM, CLOSER) if a in allowed(s)), ASK_HUMAN)


def by_hand_tuned(s: Situation, low: float = 0.07, high: float = 0.70) -> str:
    """The handwritten rule with its two limits picked by trying them out, as a fair opponent for the learned policy."""
    if s.belief <= low or s.belief >= high:
        return DECIDE
    return next((a for a in (ZOOM, CLOSER) if a in allowed(s)), ASK_HUMAN)


class Learned:
    def __init__(self, q: dict[str, dict[str, float]] | None = None):
        self.q = q if q is not None else json.loads(POLICY_FILE.read_text(encoding="utf-8"))

    def values(self, s: Situation) -> dict[str, float]:
        known = self.q.get(key(s), {})
        return {a: known[a] for a in allowed(s) if a in known}

    def tied(self, s: Situation) -> bool:
        """Whether a slightly better action was passed over, because the difference is noise."""
        values = self.values(s)
        return bool(values) and values[self(s)] < max(values.values())

    def __call__(self, s: Situation) -> str:
        values = self.values(s)
        if not values:
            return by_hand(s)  # a situation never met in training
        best = max(values.values())
        # Values this close are noise from training. Then take the one that keeps the drone on patrol
        return min((a for a, v in values.items() if v >= best - CLOSE), key=lambda a: (SECONDS.get(a, 0), -values[a]))


def evaluate(policy, episodes: int = 40_000, seed: int = 999, scale: float = CLARITY) -> dict[str, float]:
    """Costs and outcomes on sightings that were not used for training. The same seed gives every policy the same start."""
    total, seconds, actions = 0.0, 0, 0
    count = {"miss": 0, "false_alarm": 0, "asked": 0, "right": 0}
    real = 0
    for n in range(episodes):
        world, over = World(random.Random(seed * 1_000_003 + n), scale), False
        real += world.real
        while not over:
            action = policy(world.now)
            reward, over, outcome = world.step(action)
            total -= reward
            seconds += SECONDS.get(action, 0)
            actions += action in SECONDS
        count[outcome] += 1
    return {"cost": total / episodes, "missed_of_real": count["miss"] / real, "false_alarm_of_harmless": count["false_alarm"] / (episodes - real),
            "asked_human": count["asked"] / episodes, "looks": actions / episodes, "seconds": seconds / episodes}
