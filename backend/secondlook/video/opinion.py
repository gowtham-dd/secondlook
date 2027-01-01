"""python -m secondlook.video.opinion: Gemini looks at each zoomed picture and says what it is. Run after build.

Its answer is evidence for the agent, like a detector score. The agent still adds it up, and the fixed rules still decide the alert.
On the 80 sightings judged by eye it agreed on 79, see docs/DECISIONS.md.
"""

import json
import sys
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import cv2
import numpy as np
from pydantic import BaseModel, Field

from ..ai import AI, Settings
from ..library import VIDEOS, Library
from .build import REAL_SHARE, ZOOM_OUT, evidence, marked
from .detect import frames
from .detector import Box
from .fetch import CLIPS

JUDGED = [(0.2, 2 / 29), (0.5, REAL_SHARE), (0.8, 54 / 55)]  # when asked once, 1 of 27 and 53 of 53 were people. One of each is added, so it is never certain
VOTES = 3
PROMPT = """Two zoomed pictures from a drone, looking down at a site. Both show the same spot: the first with its surroundings, the second closer.
A yellow box is drawn around one thing in both. Judge only what is in the box. It can be a person, or something that only looks like one, such as a bin, a sign, roof equipment, a post or a shadow."""


class Opinion(BaseModel):
    what: str = Field(description="What is in the box, in two to six plain words, starting with a or an. Never who someone is")
    person: int = Field(ge=0, le=100, description="0 to 100: how likely there is a real, living person in the box")


class Pace:
    """Leaves room for others who use the same AI account."""

    def __init__(self, seconds: float = 1.5):
        self.seconds, self.lock, self.next = seconds, threading.Lock(), 0.0

    def wait(self) -> None:
        with self.lock:
            start = max(self.next, time.monotonic())
            self.next = start + self.seconds
        time.sleep(max(0.0, start - time.monotonic()))


def pictures(frame: np.ndarray, box: Box) -> list[bytes]:
    return [cv2.imencode(".jpg", marked(frame, box, times, size=(640, 400)))[1].tobytes() for times in (ZOOM_OUT, 4)]


def ask(ai: AI, seen: list[bytes], pace: Pace) -> tuple[Opinion, str] | None:
    """The middle one of three answers, because the same picture does not always get the same answer."""
    answers = []
    for tries in range(VOTES + 3):
        pace.wait()
        if answer := ai.ask(PROMPT, "What is in the yellow box?", Opinion, seen):
            answers.append(answer)
            if len(answers) == VOTES:
                return sorted(answers, key=lambda a: a[0].person)[VOTES // 2]
        else:
            time.sleep(15)  # most likely too many calls in this minute
    return None


def run(names: list[str], ai: AI) -> None:
    videos = {name: json.loads((VIDEOS / f"{name}.json").read_text(encoding="utf-8")) for name in names}
    looks, shown, done, pace = {}, {}, {}, Pace()
    for name, video in videos.items():
        wanted = {f["second"]: [s for s in f["sightings"] if s.get("looks")] for f in video["frames"]}
        for second, frame in frames(name):
            height, width = frame.shape[:2]
            for s in wanted.get(second, []):
                look, (left, top, right, bottom) = s["looks"]["zoom"], s["box"]
                looks[look["image"]] = look
                shown[look["image"]] = pictures(frame, Box(left * width, top * height, right * width, bottom * height, s["score"], "person"))
    while True:  # only what the agent really asks for. An answer can change what it asks for next
        used = {r["image_after"] for r in Library(AI(services=[])).store.rows("SELECT image_after FROM looks")} & looks.keys() - done.keys()
        if not used:
            break
        todo = sorted(used)
        with ThreadPoolExecutor(3) as pool:
            for image, answer in zip(todo, pool.map(lambda i: ask(ai, shown[i], pace), todo)):
                done[image] = answer
                if answer:  # without an answer the detector's own second look stays
                    opinion, by = answer
                    looks[image].update(description=f"{by} sees {opinion.what[0].lower() + opinion.what[1:].rstrip('.')}", score=evidence(opinion.person / 100, JUDGED, REAL_SHARE))
        for name, video in videos.items():
            (VIDEOS / f"{name}.json").write_text(json.dumps(video, separators=(",", ":")), encoding="utf-8")
        print(len(todo), "asked,", sum(done[i] is not None for i in todo), "answered,", sum(done[i] is not None and done[i][0].person >= 50 for i in todo), "are people", flush=True)


if __name__ == "__main__":
    run(sys.argv[1:] or list(CLIPS), AI(Settings(ai_calls_a_day=1_000)))
