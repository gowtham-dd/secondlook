"""python -m secondlook.video.build: turns the kept detections into what the agent and the website read."""

import json
import subprocess
import sys
from collections import Counter
from datetime import datetime, timedelta

import cv2
import imageio_ffmpeg
import numpy as np

from ..agent import WATCH_SECONDS
from ..belief import PRIOR, log_odds, probability
from ..library import MEDIA, VIDEOS
from .detect import OUT, frames
from .detector import Box, Detector
from .fetch import CLIPS, DATA

KEEP, KEEP_UNCLEAR = 0.5, 0.3
ZOOM_OUT = 10  # the zoomed picture is this many times taller than the object. Separated best among 4, 6 and 10
# How often a person was really there, by detector score, in 80 sightings judged by eye. See docs/DECISIONS.md
FIRST = [(0.3, 0.57), (0.45, 0.58), (0.57, 0.75), (0.8, 0.79)]  # never certain at first sight
ZOOMED = [(0.15, 0.08), (0.4, 0.33), (0.57, 0.8), (0.72, 0.92), (0.9, 0.97)]
REAL_SHARE = 54 / 80  # of those sightings


def evidence(score: float, measured: list = FIRST, expected: float = PRIOR) -> float:
    """A detector score as evidence for the agent: 0.5 says nothing. Expected is how often it is real before looking."""
    real = float(np.interp(score, *zip(*measured)))
    return round(probability(log_odds(real) - log_odds(expected)), 3)


def inside(zones: dict, point: np.ndarray) -> str:
    for name, areas in zones.items():
        if any(cv2.pointPolygonTest(np.array(a, np.float32) * 1000, (float(point[0] * 1000), float(point[1] * 1000)), False) >= 0 for a in areas):
            return name
    return "grounds"


def save(name: str, file: str, picture: np.ndarray, quality: int = 80) -> str:
    (MEDIA / name).mkdir(parents=True, exist_ok=True)
    cv2.imencode(".jpg", picture, [cv2.IMWRITE_JPEG_QUALITY, quality])[1].tofile(MEDIA / name / file)
    return f"/media/{name}/{file}"


def cut(frame: np.ndarray, box: Box, times: float) -> tuple[np.ndarray, int, int]:
    """A part of the frame around an object, a number of times taller than the object."""
    h = int(min(max(120, box.height * times), frame.shape[0]))
    w = int(h * 1.6)
    x = int(np.clip((box.left + box.right - w) / 2, 0, frame.shape[1] - w))
    y = int(np.clip((box.top + box.bottom - h) / 2, 0, frame.shape[0] - h))
    return frame[y:y + h, x:x + w], x, y


def marked(frame: np.ndarray, box: Box, times: float, small: float = 1, size: tuple = (480, 300)) -> np.ndarray:
    """The same cut as a picture, with a box around the object."""
    part, x, y = cut(frame, box, times)
    if small < 1:  # as coarse as in the whole frame
        part = cv2.resize(part, None, fx=small, fy=small, interpolation=cv2.INTER_AREA)
    picture = cv2.resize(part, size, interpolation=cv2.INTER_NEAREST if small < 1 else cv2.INTER_CUBIC)
    sx, sy = size[0] * small / part.shape[1], size[1] * small / part.shape[0]
    corners = (int((box.left - x) * sx) - 6, int((box.top - y) * sy) - 6), (int((box.right - x) * sx) + 6, int((box.bottom - y) * sy) + 6)
    return cv2.rectangle(picture, *corners, (0, 196, 245), 2)


def zoom(detector: Detector, frame: np.ndarray, box: Box, name: str, file: str) -> dict:
    """A real second look: the same moment, cut from the 4K original, seen by the detector again."""
    part, x, y = cut(frame, box, ZOOM_OUT)
    near = [b for b in detector.find(part, x, y, 0.05) if b.type == "person" and abs((b.left + b.right - box.left - box.right) / 2) < box.height * 0.6 and abs((b.top + b.bottom - box.top - box.bottom) / 2) < box.height * 0.6]
    score = max((b.score for b in near), default=0.0)
    return {"description": "A person can be seen" if score >= 0.5 else "No person can be seen" if score < 0.3 else "It could be a person", "score": evidence(score, ZOOMED, REAL_SHARE),
            "height_px": round(box.height * 640 / part.shape[0]), "image_before": save(name, f"{file}_before.jpg", marked(frame, box, 2.5 * ZOOM_OUT, 1 / 6)),
            "image": save(name, f"{file}_after.jpg", marked(frame, box, 5))}


def motion(places: list[tuple[int, np.ndarray, float]]) -> float | None:
    """Evidence from movement over the ground in the last seconds. Moving speaks for a person, standing still says little."""
    first, last = places[0], places[-1]
    if last[0] - first[0] < WATCH_SECONDS:
        return None
    speed = float(np.hypot(*(last[1] - first[1]))) / float(np.median([p[2] for p in places])) / (last[0] - first[0])  # body heights a second
    return 0.78 if speed > 0.25 else 0.4 if speed > 0.1 else 0.36


def build(name: str, detector: Detector) -> None:
    clip, seconds = CLIPS[name], json.loads((OUT / f"{name}.json").read_text(encoding="utf-8"))
    start = datetime.fromisoformat(clip["time"])
    seen = Counter(i for s in seconds for i in s["ids"])
    votes: dict[int, Counter] = {}
    for s in seconds:
        for b, i in zip(s["parts"], s["ids"]):
            votes.setdefault(i, Counter())[b[5]] += b[4]
    names, numbers, past, entered, out = {}, Counter(), {}, {}, []
    for (second, frame), s in zip(frames(name), seconds):
        height, width = frame.shape[:2]
        move, objects = np.array(s["move"]), []
        for values, i in zip(s["parts"], s["ids"]):
            box = Box(*values)
            foot = (move @ [(box.left + box.right) / 2, box.bottom, 1])[:2] / (width, height)
            zone = inside(clip["zones"], foot)
            middle = (move @ [(box.left + box.right) / 2, (box.top + box.bottom) / 2, 1])[:2]
            track = past.setdefault(i, [])
            track.append((second, middle, box.height))
            type = votes[i].most_common(1)[0][0]
            if entered.get(i, ("", 0))[0] != zone:
                entered[i] = zone, second
            watched = type == "person" and zone in clip["restricted"]
            if (type != "person" and zone == "roof") or not (box.score >= KEEP and seen[i] > 1 or watched and box.score >= KEEP_UNCLEAR):
                continue
            if i not in names:
                numbers[type] += 1
                names[i] = f"{type.capitalize()} {numbers[type]}"
            o = {"type": type, "name": names[i], "zone": zone, "score": evidence(box.score), "height_px": round(box.height * 640 * 3 / height),
                 "box": [round(v, 4) for v in (box.left / width, box.top / height, box.right / width, box.bottom / height)]}
            if watched:
                o["watched"] = second - track[0][0]
                if evidence_of_movement := motion([p for p in track if second - p[0] <= 6]):
                    o["motion"] = evidence_of_movement
            # A picture for the moments in which the agent can ask for one: after watching, or on entering the area
            if watched and o["watched"] >= WATCH_SECONDS and second - max(entered[i][1], track[0][0] + WATCH_SECONDS) <= 2:
                o["looks"] = {"zoom": zoom(detector, frame, box, name, f"{second:02d}_{names[i].replace(' ', '_').lower()}")}
            objects.append(o)
        people = Counter(o["zone"] for o in objects if o["type"] == "person")
        x, y = np.linalg.inv(move)[:2, 2] / 40  # simulated: the real drone position is not published
        out.append({"id": f"{second:02d}", "time": (start + timedelta(seconds=second)).isoformat(), "zone": people.most_common(1)[0][0] if people else "grounds",
                    "description": "", "second": second, "image": save(name, f"{second:02d}.jpg", cv2.resize(frame, (480, 270), interpolation=cv2.INTER_AREA), 72),
                    "x": round(float(x), 1), "y": round(float(y), 1), "altitude": 60, "battery": round(78 - second * 0.06, 1), "recorded": True, "sightings": objects})
    web = MEDIA / name / "video.mp4"
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-y", "-i", str(DATA / f"{name}.mp4"), "-vf", "scale=1280:720", "-c:v", "libx264", "-crf", "28", "-preset", "fast",
                    "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", str(web)], check=True)
    VIDEOS.mkdir(exist_ok=True)
    file = VIDEOS / f"{name}.json"
    written = json.loads(file.read_text(encoding="utf-8")) if file.exists() else {}
    result = {"title": clip["title"], "about": clip["about"], "video": f"/media/{name}/video.mp4", "site": {"restricted": clip["restricted"]}, "frames": out}
    result.update({k: written[k] for k in ("captions", "summary") if k in written})
    file.write_text(json.dumps(result, separators=(",", ":")), encoding="utf-8")
    print(name, len(out), "frames,", sum("looks" in o for f in out for o in f["sightings"]), "possible second looks", flush=True)


if __name__ == "__main__":
    model = Detector()
    for clip_name in sys.argv[1:] or CLIPS:
        build(clip_name, model)
