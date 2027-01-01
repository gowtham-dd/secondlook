"""python -m secondlook.video.describe: Gemini writes down once what each person and vehicle looks like, or that it is none. Run after opinion.

It gets the best pictures of each, cut from the 4K original. Clothes and colours only, never who somebody is. What it cannot see stays "unclear".
"""

import json
import sys
from concurrent.futures import ThreadPoolExecutor
from typing import Literal

import cv2
import numpy as np
from pydantic import BaseModel, Field

from ..ai import AI, Settings
from ..library import LOOKS, VIDEOS
from .build import cut, save
from .detect import frames
from .detector import Box
from .fetch import CLIPS
from .opinion import Pace

SMALLEST = 30  # pixels high in the 4K picture. Below this, clothes are a guess
BEST, TOGETHER = 3, 4  # pictures of each, and how many things in one question
Colour = Literal["black", "white", "grey", "blue", "red", "green", "yellow", "orange", "brown", "beige", "pink", "purple", "unclear"]
PROMPT = """Small pictures cut from a drone video, looking down at a site. Each picture shows one person or vehicle three times, side by side, at different moments.
The detector makes mistakes, so first judge whether it is really there.
Describe only the one inside the thin pink frame, in each picture. The pink frame is not part of it. Others may stand close by: leave them out.
Write only what can really be seen. Shade makes colours darker, and sunlight makes them paler. If you are not sure of a colour or a piece of clothing, write "unclear", or "" for things that are carried. Never guess, and never say who somebody is, their age or their origin.
Answer for every picture, in the same order."""


class Looks(BaseModel):
    number: int
    real: bool = Field(description="True only if the frame really holds the person or vehicle that the detector named. False for a bin, post, sign, hydrant, roof equipment, building or shadow")
    what: str = Field(max_length=40, description="If it is not real: what it is, in one to four words. Otherwise empty")
    top: Literal["shirt", "jacket", "dress", "vest", "unclear"] = Field(description="Only for people. A T-shirt or blouse is a shirt, a coat or hoodie is a jacket. Otherwise unclear")
    top_colour: Colour = Field(description="Only for people, otherwise unclear")
    bottom: Literal["trousers", "shorts", "skirt", "unclear"] = Field(description="Only for people")
    bottom_colour: Colour = Field(description="Only for people, otherwise unclear")
    carries: str = Field(max_length=40, description='Only what is clearly seen, such as "black backpack", otherwise empty')
    vehicle: Literal["car", "suv", "pickup", "van", "bus", "truck", "trailer", "unclear"] = Field(description="Only for vehicles")
    colour: Colour = Field(description="Only for vehicles: the paint, otherwise unclear")


class All(BaseModel):
    things: list[Looks]


def strip(pictures: list[np.ndarray]) -> np.ndarray:
    return np.hstack((pictures * BEST)[:BEST])


def picture(frame: np.ndarray, box: Box) -> np.ndarray:
    """The thing with a little of what is around it, in a thin frame."""
    high = max(box.height, (box.right - box.left) / 1.3)
    part, x, y = cut(frame, Box(box.left, (box.top + box.bottom - high) / 2, box.right, (box.top + box.bottom + high) / 2, box.score, box.type), 1.7)
    out = cv2.resize(part, (416, 260), interpolation=cv2.INTER_CUBIC)
    sx, sy = 416 / part.shape[1], 260 / part.shape[0]
    return cv2.rectangle(out, (int((box.left - x) * sx) - 4, int((box.top - y) * sy) - 4), (int((box.right - x) * sx) + 4, int((box.bottom - y) * sy) + 4), (200, 60, 255), 1)


def best_moments(video: dict) -> dict[str, list[tuple[int, list[float]]]]:
    """For each name the largest sightings, at least 3 seconds apart."""
    seen: dict[str, list] = {}
    for f in video["frames"]:
        for s in f["sightings"]:
            left, top, right, bottom = s["box"]
            if (bottom - top) * 2160 >= SMALLEST and left > 0.002 and right < 0.998 and top > 0.002 and bottom < 0.998:  # not cut off by the edge
                seen.setdefault(s["name"], []).append(((bottom - top) * s["score"], f["second"], s["box"]))
    out = {}
    for name, all in seen.items():
        kept: list = []
        for _, second, box in sorted(all, reverse=True):
            if len(kept) < BEST and not any(abs(second - s) < 3 for s, _ in kept):
                kept.append((second, box))
        out[name] = kept
    return out


def cutouts(name: str, video: dict) -> dict[str, np.ndarray]:
    moments, parts = best_moments(video), {}
    for second, frame in frames(name):
        height, width = frame.shape[:2]
        for who, kept in moments.items():
            for n, (at, (left, top, right, bottom)) in enumerate(kept):
                if at == second:
                    parts.setdefault(who, {})[n] = picture(frame, Box(left * width, top * height, right * width, bottom * height, 1, ""))
    out = {}
    for who, by in parts.items():
        ordered = [by[n] for n in sorted(by)]
        out[who] = strip(ordered)
        save(name, f"who_{who.replace(' ', '_').lower()}.jpg", ordered[0], 70)
    return out


def run(names: list[str], ai: AI) -> None:
    told = json.loads(LOOKS.read_text(encoding="utf-8")) if LOOKS.exists() else {}
    pace = Pace()
    for name in names:
        shown = list(cutouts(name, json.loads((VIDEOS / f"{name}.json").read_text(encoding="utf-8"))).items())
        groups = [shown[i:i + TOGETHER] for i in range(0, len(shown), TOGETHER)]

        def ask(group: list) -> dict[str, dict]:
            jpgs = [cv2.imencode(".jpg", p, [cv2.IMWRITE_JPEG_QUALITY, 92])[1].tobytes() for _, p in group]
            kinds = ", ".join(f"picture {i + 1}: a {who.split()[0].lower()}" for i, (who, _) in enumerate(group))
            for _ in range(4):
                pace.wait()
                answer = ai.ask(PROMPT, f"Found by the detector: {kinds}.", All, jpgs)
                if answer and [t.number for t in answer[0].things] == list(range(1, len(group) + 1)):
                    return {who: t.model_dump(exclude={"number"}) for (who, _), t in zip(group, answer[0].things)}
            return {}

        with ThreadPoolExecutor(3) as pool:
            told[name] = {who: looks for part in pool.map(ask, groups) for who, looks in part.items()}
        LOOKS.write_text(json.dumps(told, separators=(",", ":"), sort_keys=True), encoding="utf-8")
        print(name, len(shown), "shown,", len(told[name]), "described", flush=True)


if __name__ == "__main__":
    run(sys.argv[1:] or list(CLIPS), AI(Settings(ai_calls_a_day=1_000)))
