"""python -m secondlook.video.detect <clip>: one frame a second, as a whole and part by part. Slow, so the result is kept."""

import json
import sys
import time

import cv2

from .detector import Detector
from .fetch import CLIPS, DATA
from .tracker import Camera, Tracker

OUT = DATA.parent / "detections"


def frames(name: str):
    capture = cv2.VideoCapture(str(DATA / f"{name}.mp4"))
    fps = capture.get(cv2.CAP_PROP_FPS)
    index = 0
    while capture.grab():
        if index % round(fps) == 0:
            yield index // round(fps), capture.retrieve()[1]
        index += 1


def main(name: str, threads: int = 4) -> None:
    detector, camera, tracker, out = Detector(threads), Camera(), Tracker(), []
    for second, frame in frames(name):
        a = time.perf_counter()
        whole = detector.find(frame)
        b = time.perf_counter()
        parts = detector.sweep(frame)
        c = time.perf_counter()
        move = camera.update(frame)
        out.append({"second": second, "whole": whole, "parts": parts, "ids": tracker.update(parts, move, second), "move": move.tolist(), "ms": [round((b - a) * 1000), round((c - b) * 1000)]})
        if second % 5 == 0:
            print(name, second, len(whole), len(parts), flush=True)
    OUT.mkdir(exist_ok=True)
    (OUT / f"{name}.json").write_text(json.dumps(out), encoding="utf-8")


if __name__ == "__main__":
    main(sys.argv[1])
