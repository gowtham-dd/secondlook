"""How sure we are that a sighting is real. Shared by the live agent and the training simulator.

A look gives a score between 0 and 1, where 0.5 says nothing. Scores are added up as evidence (log odds).
PRIOR is assumed, not measured: three in ten unclear sightings are real.
"""

import math

PRIOR = 0.3
ALERT_AT = 0.6      # the rules treat a sighting as real from here
CLEAR_LOW, CLEAR_HIGH = 0.1, 0.8  # outside this range there is nothing left to check


def log_odds(p: float) -> float:
    p = min(max(p, 1e-4), 1 - 1e-4)
    return math.log(p / (1 - p))


def probability(odds: float) -> float:
    return 1 / (1 + math.exp(-max(-30.0, min(30.0, odds))))


def combine(scores: list[float]) -> float:
    return probability(log_odds(PRIOR) + sum(log_odds(s) for s in scores))


def is_unclear(belief: float) -> bool:
    return CLEAR_LOW < belief < CLEAR_HIGH
