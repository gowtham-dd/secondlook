"""How well the hybrid search finds people, vehicles and events. Run from the backend folder: python -m checks.search

searches.json: 40 searches and their right answers, written by a separate agent that saw only the records, never the code.
For 10 of them nothing is right. The records were written by Gemini, so this measures the search, not whether Gemini saw the right colour.
"""

import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from secondlook import meaning
from secondlook.ai import AI, Settings
from secondlook.library import Library

STEPS = {"words, without clothes and colours": dict(meaning=False, check=False), "+ clothes and colours": dict(meaning=False, check=False), "+ meaning, the best 10": dict(check=None), "+ checked by AI": {}}


def score(cases: list[dict], found: list[set[int]]) -> dict:
    some = [(set(c["right"]), f - set(c["maybe"]), f) for c, f in zip(cases, found) if c["right"]]
    return {"found of what is right": round(100 * sum(len(r & f) / len(r) for r, _, f in some) / len(some)), "right of what is shown": round(100 * sum(len(r & s) / len(s) if s else 0 for r, s, _ in some) / len(some)),
            "searches with a right answer": sum(bool(r & f) for r, _, f in some), "of": len(some), "rightly empty": sum(not (f - set(c["maybe"])) for c, f in zip(cases, found) if not c["right"])}


if __name__ == "__main__":
    meaning.SHOWN = 1000
    cases = json.loads((Path(__file__).parent / "searches.json").read_text(encoding="utf-8"))
    ai = AI(Settings(ai_calls_a_day=1_000, usage_file=""))
    ai.warm_up()
    library = Library(ai)
    entries, described = library.entries, {e["id"] for e in library.entries.all if e["image"]}
    for name, how in STEPS.items():
        with ThreadPoolExecutor(3) as pool:
            got = list(pool.map(lambda c: entries.search(ai if "+ meaning" in name or "AI" in name else AI(Settings(_env_file=None), []), c["text"], **how), cases))
        found = [{m["id"] for m in g["matches"]} - (described if "without" in name else set()) for g in got]
        print(name, score(cases, found), {"without AI": sum(g["by"] == "search" for g in got)} if "AI" in name else "")
    for c, f, g in zip(cases, found, got):
        if set(c["right"]) - f or (f - set(c["right"]) - set(c["maybe"])):
            print(f"  {c['type']}: {c['text']!r}: {len(set(c['right']) & f)} of {len(c['right'])} found, {len(f - set(c['right']) - set(c['maybe']))} wrong {[entries.all[i - 1]['text'] for i in list(f - set(c['right']) - set(c['maybe']))[:3]]}, by {g['by']}, {g['steps']}")
