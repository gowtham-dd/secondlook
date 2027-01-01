"""Follows objects from one frame to the next by distance, because small people do not overlap between frames.

The movement of the drone is taken out first: without that, parked cars seem to drive.
"""

import cv2
import numpy as np
from scipy.optimize import linear_sum_assignment

from .detector import Box

LOST_AFTER = 3  # frames


class Camera:
    """How the picture moved since the first frame."""

    def __init__(self):
        self.last, self.to_first = None, np.eye(3)

    def update(self, frame: np.ndarray) -> np.ndarray:
        scale = 960 / frame.shape[1]
        grey = cv2.cvtColor(cv2.resize(frame, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
        if self.last is not None:
            points = cv2.goodFeaturesToTrack(self.last, 500, 0.01, 10)
            moved, found, _ = cv2.calcOpticalFlowPyrLK(self.last, grey, points, None)
            ok = found.ravel() == 1
            step, _ = cv2.estimateAffinePartial2D(moved[ok], points[ok])
            if step is not None:
                step = np.vstack([step, [0, 0, 1]])
                resize = np.diag([scale, scale, 1])
                self.to_first = self.to_first @ np.linalg.inv(resize) @ step @ resize
        self.last = grey
        return self.to_first


class Tracker:
    def __init__(self):
        self.tracks: dict[int, dict] = {}
        self.count = 0

    def update(self, boxes: list[Box], to_first: np.ndarray, frame: int) -> list[int]:
        """A number for each box. The same number means most likely the same object."""
        self.tracks = {i: t for i, t in self.tracks.items() if frame - t["frame"] <= LOST_AFTER}
        places = [(to_first @ [(b.left + b.right) / 2, (b.top + b.bottom) / 2, 1])[:2] for b in boxes]
        ids = [0] * len(boxes)
        known = list(self.tracks.items())
        if known and boxes:
            cost = np.full((len(known), len(boxes)), 1e6)
            for i, (_, t) in enumerate(known):
                expected = t["place"] + t["speed"] * (frame - t["frame"])
                for j, b in enumerate(boxes):
                    reach = (1.5 if b.type == "person" else 1.2) * max(b.height, t["height"])
                    distance = float(np.hypot(*(places[j] - expected)))
                    if (b.type == "person") == t["person"] and distance < reach:
                        cost[i, j] = distance
            for i, j in zip(*linear_sum_assignment(cost)):
                if cost[i, j] < 1e6:
                    number, t = known[i]
                    t["speed"] = 0.5 * t["speed"] + 0.5 * (places[j] - t["place"]) / (frame - t["frame"])
                    t.update(place=places[j], frame=frame, height=boxes[j].height)
                    ids[j] = number
        for j, b in enumerate(boxes):
            if not ids[j]:
                self.count += 1
                ids[j] = self.count
                self.tracks[self.count] = {"place": places[j], "speed": np.zeros(2), "frame": frame, "height": b.height, "person": b.type == "person"}
        return ids
