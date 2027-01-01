"""Finds people and vehicles with D-FINE-M (Apache-2.0) on the CPU. Based on the detector of my earlier project, NEXUS AI."""

import hashlib
import os
import urllib.request
from pathlib import Path
from typing import NamedTuple

import cv2
import numpy as np

MODEL = Path(__file__).parents[3] / "data" / "models" / "dfine_m.onnx"
URL = "https://huggingface.co/onnx-community/dfine_m_coco-ONNX/resolve/489756db2825cb068a588fe930af239a656d1fe1/onnx/model.onnx"
SHA256 = "70aaa837978a06ba44ad17398c7079ae5a1a7b1a9032b5d7053981e1ada02d6b"
SIZE = 640
CLASSES = {0: "person", 2: "car", 3: "motorcycle", 5: "van", 7: "truck"}  # COCO numbers. Its "bus" is nearly always a van here
IDS = np.array(list(CLASSES))


class Box(NamedTuple):
    left: float
    top: float
    right: float
    bottom: float
    score: float
    type: str

    @property
    def height(self) -> float:
        return self.bottom - self.top


class Detector:
    def __init__(self, threads: int | None = None):
        import onnxruntime

        if not MODEL.exists():
            MODEL.parent.mkdir(parents=True, exist_ok=True)
            MODEL.write_bytes(urllib.request.urlopen(URL, timeout=120).read())
        if hashlib.sha256(MODEL.read_bytes()).hexdigest() != SHA256:
            raise RuntimeError("The detection model is not the expected file")
        options = onnxruntime.SessionOptions()
        options.intra_op_num_threads = threads or max(1, (os.cpu_count() or 2) // 2)
        self.session = onnxruntime.InferenceSession(str(MODEL), options, providers=["CPUExecutionProvider"])

    def find(self, picture: np.ndarray, x: float = 0, y: float = 0, min_score: float = 0.3) -> list[Box]:
        """Objects in a picture. x and y say where the picture lies in the whole frame."""
        height, width = picture.shape[:2]
        data = cv2.cvtColor(cv2.resize(picture, (SIZE, SIZE)), cv2.COLOR_BGR2RGB).astype(np.float32) / 255
        logits, places = self.session.run(["logits", "pred_boxes"], {"pixel_values": data.transpose(2, 0, 1)[None]})
        scores = 1 / (1 + np.exp(-logits[0][:, IDS]))
        out = []
        for k in np.where(scores.max(1) >= min_score)[0]:
            cx, cy, w, h = places[0][k] * (width, height, width, height)
            out.append(Box(float(x + cx - w / 2), float(y + cy - h / 2), float(x + cx + w / 2), float(y + cy + h / 2), float(scores[k].max()), CLASSES[IDS[scores[k].argmax()]]))
        return merge(out)

    def sweep(self, frame: np.ndarray, parts: int = 4, min_score: float = 0.3) -> list[Box]:
        """Look at overlapping parts of the frame one by one, so that small objects keep their detail."""
        height, width = frame.shape[:2]
        h, w = height // (parts - 1), width // (parts - 1)
        out = []
        for y in np.linspace(0, height - h, parts).astype(int):
            for x in np.linspace(0, width - w, parts).astype(int):
                for b in self.find(frame[y:y + h, x:x + w], x, y, min_score):
                    # An object cut by an inner edge is seen whole in the next part
                    if (x > 0 and b.left < x + 4) or (y > 0 and b.top < y + 4) or (x + w < width and b.right > x + w - 4) or (y + h < height and b.bottom > y + h - 4):
                        continue
                    out.append(b)
        return merge(out)


def merge(boxes: list[Box], overlap: float = 0.5) -> list[Box]:
    """Keep the best of boxes that show the same object. People and vehicles do not hide each other."""
    out = []
    for people in (True, False):
        group = [b for b in boxes if (b.type == "person") == people]
        if group:
            keep = cv2.dnn.NMSBoxes([[b.left, b.top, b.right - b.left, b.bottom - b.top] for b in group], [b.score for b in group], 0.0, overlap)
            out += [group[i] for i in np.array(keep).flatten()]
    return out
