"""python -m secondlook.video.agree: a second question about everything that the description called "not real". Run after describe.

One AI answer is not enough to take a person away: it called a person in a turquoise jacket "a pillar". So Gemini is asked again, in other words,
with the surroundings, and for each moment alone. Only if every answer says that nothing is there, the sighting no longer counts.
"""

import json
import sys
from concurrent.futures import ThreadPoolExecutor

from pydantic import BaseModel, Field

from ..ai import AI, Settings
from ..library import LOOKS, VIDEOS
from .describe import best_moments
from .detect import frames
from .detector import Box
from .fetch import CLIPS
from .opinion import Pace, pictures

NEVER = 5  # percent. Above this, any single answer keeps the sighting. At 20, one person half hidden by a shadow would have been lost
PROMPT = """Two pictures from a drone, looking down at a site. Both show the same spot: the first with its surroundings, the second closer.
A yellow box is drawn in both. Say how likely it is that {what} is inside the box, also if only a part of it is inside, if the box is too large, or if there is a long shadow next to it.
Missing somebody is much worse than one check too many."""


class Inside(BaseModel):
    what: str = Field(description="What is in the box, in two to six plain words")
    likely: int = Field(ge=0, le=100)


def mark(video: dict, looks: dict) -> None:
    """Write into the recording what both answers agree on. The agent reads it from there."""
    for f in video["frames"]:
        for s in f["sightings"]:
            s.pop("not_real", None)
            look = looks.get(s["name"], {})
            if look.get("still", 100) <= NEVER:
                s["not_real"] = look["what"]


def run(names: list[str], ai: AI) -> None:
    told, pace = json.loads(LOOKS.read_text(encoding="utf-8")), Pace(0.7)
    for name in names:
        video = json.loads((VIDEOS / f"{name}.json").read_text(encoding="utf-8"))
        doubted = {who for who, looks in told[name].items() if not looks["real"]}
        moments, shown = best_moments(video), {who: [] for who in doubted}
        for second, frame in frames(name):
            height, width = frame.shape[:2]
            for who in doubted:
                for at, (left, top, right, bottom) in moments[who]:
                    if at == second:
                        shown[who].append(pictures(frame, Box(left * width, top * height, right * width, bottom * height, 1, "")))

        def most_likely(who: str) -> int:
            """The highest of all answers. No answer counts as "maybe"."""
            what, top = "a real person" if who.startswith("Person") else "a real vehicle with wheels, such as a car, van or truck", 0
            for seen in (shown[who] * 2)[:max(2, len(shown[who]))]:  # at least two answers
                answer = None
                for _ in range(4):
                    pace.wait()
                    if answer := ai.ask(PROMPT.format(what=what), "How likely?", Inside, seen):
                        break
                top = max(top, answer[0].likely if answer else 50)
                if top > NEVER:
                    break
            return top

        with ThreadPoolExecutor(4) as pool:
            for who, top in zip(doubted, pool.map(most_likely, doubted)):
                told[name][who]["still"] = top
        mark(video, told[name])
        LOOKS.write_text(json.dumps(told, separators=(",", ":"), sort_keys=True), encoding="utf-8")
        (VIDEOS / f"{name}.json").write_text(json.dumps(video, separators=(",", ":")), encoding="utf-8")
        print(name, len(doubted), "doubted,", sum(told[name][w]["still"] <= NEVER for w in doubted), "taken away. Kept:", {w: (told[name][w]["what"], told[name][w]["still"]) for w in sorted(doubted) if told[name][w]["still"] > NEVER}, flush=True)


if __name__ == "__main__":
    run(sys.argv[1:] or list(CLIPS), AI(Settings(ai_calls_a_day=2_000, usage_file="")))
