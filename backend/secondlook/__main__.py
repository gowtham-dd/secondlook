"""python -m secondlook demo | train | compare | describe"""

import json
import sys
from pathlib import Path

from . import learning
from .agent import Agent, Frame
from .store import Store

SCENARIOS = json.loads(Path(__file__).with_name("scenarios.json").read_text(encoding="utf-8"))


def demo() -> None:
    for scenario in SCENARIOS.values():
        store = Store()
        agent = Agent(store)
        for d in scenario["frames"]:
            agent.process(Frame.from_dict(d))
        print(f"\n== {scenario['title']}")
        for r in store.rows("SELECT * FROM looks ORDER BY id"):
            print(f"  LOOK   {r['reason']}" + (f" Saw: {r['seen']}. Now {r['after']:.0%} sure." if r["seen"] else ""))
        for r in store.rows("SELECT text FROM events ORDER BY id"):
            print(f"  LOG    {r['text']}")
        for r in store.rows("SELECT * FROM alerts ORDER BY id"):
            print(f"  ALERT  [{r['level']}, {r['status']}] {r['text']} {r['advice']}")


def compare() -> None:
    policies = {"never look": learning.never_look, "zoom once": learning.zoom_once, "by hand": learning.by_hand, "by hand, tuned": learning.by_hand_tuned, "learned": learning.Learned()}
    for title, scale in (("World as assumed", learning.CLARITY), ("Harder world (half as clear), not retrained", 2 * learning.CLARITY)):
        print(f"\n{title}\n{'policy':15}{'cost':>8}{'missed':>9}{'false al.':>11}{'asked':>8}{'looks':>7}{'seconds':>9}")
        for name, policy in policies.items():
            r = learning.evaluate(policy, scale=scale)
            print(f"{name:15}{r['cost']:8.2f}{r['missed_of_real']:9.1%}{r['false_alarm_of_harmless']:11.1%}{r['asked_human']:8.1%}{r['looks']:7.2f}{r['seconds']:9.1f}")


def train() -> None:
    learning.POLICY_FILE.write_text(json.dumps(learning.train(), indent=1), encoding="utf-8")
    print("saved", learning.POLICY_FILE)


def describe() -> None:
    """Lets the AI caption every fifth frame of the videos and write their summaries, once. The website then needs no AI call for them."""
    from .ai import AI
    from .analyst import caption, summary
    from .library import MEDIA, VIDEOS, Library, report

    ai = AI()
    if not ai.services:
        sys.exit("No AI service is set up. See .env.example")
    library = Library(ai)
    for file in sorted(VIDEOS.glob("*.json")):
        saved, captions = json.loads(file.read_text(encoding="utf-8")), {}
        for f in report(library.store, file.stem)["frames"][::5]:
            picture = (MEDIA / f["image"].removeprefix("/media/")).read_bytes()
            if found := caption(ai, picture, {"detector": f["description"]}):
                captions[f["id"]] = found
        saved["captions"] = captions
        written = summary(library.store, ai, file.stem)
        if written["by"] != "log":
            saved["summary"] = written
        file.write_text(json.dumps(saved, separators=(",", ":")), encoding="utf-8")
        print(file.stem, len(captions), "captions,", written)


if __name__ == "__main__":
    {"demo": demo, "train": train, "compare": compare, "describe": describe}[sys.argv[1] if len(sys.argv) > 1 else "demo"]()
