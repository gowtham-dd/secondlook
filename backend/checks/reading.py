"""How well the written notes are read. Run from the backend folder: python -m checks.reading

known.json: 50 cases written by a strict reviewer of version 2.3. The word list was improved with them, so they only show that nothing broke.
unseen.json: 60 cases written by a separate agent that never saw the code, used after the reader was finished.
When the AI answers too late, the word list reads that case. Such cases are listed with "read by word list".
"""

import json
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from secondlook.ai import AI
from secondlook.api import try_out
from secondlook.assistant import TryFrame

ALSO_RIGHT = {"lying": {"injury"}, "loitering": {"prowling"}}  # the stronger rule for the same thing
ASKED = {"unread", "unclear"}


def judge(case: dict, alerts: list[dict]) -> str:
    got, wanted = {a["rule"] for a in alerts}, set(case["expect"]) - {"none"}
    if not wanted:
        return "right" if not got else "asked a human" if got <= ASKED else "false alarm"
    if "ANY" in wanted:
        return "right" if got else "silent"
    wanted |= set().union(*(ALSO_RIGHT.get(w, set()) for w in wanted))
    return "right" if got & wanted and not got & set(case["must_not"]) else "asked a human" if got & ASKED else "wrong rule" if got else "silent"


def run(cases: list[dict], ai: AI | None) -> tuple[Counter, list[str]]:
    with ThreadPoolExecutor(4 if ai else 1) as pool:
        got = list(pool.map(lambda c: try_out([TryFrame(**f) for f in c["frames"]], ai), cases))
    said = [judge(c, g["alerts"]) for c, g in zip(cases, got)]
    return Counter(said), [f"{c['name']}: {s}, read by {g['read_by']}" for c, s, g in zip(cases, said, got) if s != "right" or ai and g["read_by"] == "word list"]


if __name__ == "__main__":
    ai = AI()
    ai.warm_up()
    for file in ("known", "unseen"):
        cases = json.loads((Path(__file__).parent / f"{file}.json").read_text(encoding="utf-8"))
        for name, reader in (("word list", None), ("AI", ai)):
            count, wrong = run(cases, reader)
            print(f"{file}, read by {name}: {dict(count)}", *(wrong if reader else []), sep="\n  ")
