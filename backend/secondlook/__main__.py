"""python -m secondlook demo | train | compare"""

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
    policies = {"never look": learning.never_look, "zoom once": learning.zoom_once, "by hand": learning.by_hand, "learned": learning.Learned()}
    for title, scale in (("World as assumed", 30.0), ("Harder world (half as clear), not retrained", 60.0)):
        print(f"\n{title}\n{'policy':12}{'cost':>8}{'missed':>9}{'false al.':>11}{'asked':>8}{'looks':>7}{'seconds':>9}")
        for name, policy in policies.items():
            r = learning.evaluate(policy, scale=scale)
            print(f"{name:12}{r['cost']:8.2f}{r['missed_of_real']:9.1%}{r['false_alarm_of_harmless']:11.1%}{r['asked_human']:8.1%}{r['looks']:7.2f}{r['seconds']:9.1f}")


def train() -> None:
    learning.POLICY_FILE.write_text(json.dumps(learning.train(), indent=1), encoding="utf-8")
    print("saved", learning.POLICY_FILE)


if __name__ == "__main__":
    {"demo": demo, "train": train, "compare": compare}[sys.argv[1] if len(sys.argv) > 1 else "demo"]()
