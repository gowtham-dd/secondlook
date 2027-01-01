"""The search bar: plain words such as "blue truck at the garage after 9 pm" find frames, without AI."""

import re
from difflib import get_close_matches

from .analyst import TIME, TYPES, hours
from .reading import COLOURS
from .store import Store

SKIP = set("""a an the of in on at near by and or any all every some me show find search look for give list where when was were is are there what who which did do does happened seen anything
everything something event events record records log logs entry entries list detail details video videos recording recordings frame frames moment moments picture pictures with from to between after before since until around this that it i my our we please
time times over during night morning afternoon evening o'clock am pm noon midnight drone site property see saw we've up""".split())
PARTS_OF_THE_DAY = {"night": ("22:00", "06:00"), "morning": ("06:00", "12:00"), "afternoon": ("12:00", "18:00"), "evening": ("18:00", "22:00")}
ALSO = {**TYPES, "vehicle": "vehicle|vehicles|car|truck|van|motorcycle", "fire": "fire|smoke|flames|burning", "alert": "alert|alerts|alarm|alarms|warning", "gate": "gate|gates", "crowd": "crowd|crowds|group|groups",
        "checked": "checked|unclear|uncertain|zoomed|second look", "harmless": "harmless|mistake|mistakes"}

# Only these are worth repairing. A word that is not here is taken as written, so "white" never becomes "while"
WORTH_REPAIRING = sorted({w for p in ALSO.values() for w in p.split("|") if len(w) > 3 and " " not in w} | {c for c in COLOURS.split("|") if len(c) > 3}
                         | set("garage fence storage entrance driveway roof grounds midnight loitering restricted".split()))


def index(store: Store, titles: dict[str, str], entries: list[dict] = ()) -> dict[tuple, str]:
    """All words that belong to a frame: what was seen, logged and alerted there, its place and its recording."""
    words = {(f["site"], f["id"]): [f["description"], f["zone"].replace("_", " "), titles.get(f["site"], "")] for f in store.rows("SELECT site, id, zone, description FROM frames")}
    for d in store.rows("SELECT site, frame, type, name, zone FROM detections WHERE belief >= 0.6"):
        words[d["site"], d["frame"]] += [d["type"].replace("_", " "), d["name"], d["zone"].replace("_", " ")]
    for e in store.rows("SELECT site, frame, text FROM events"):
        words[e["site"], e["frame"]].append(e["text"])
    for a in store.rows("SELECT site, frame, level, rule, text FROM alerts"):
        words[a["site"], a["frame"]] += ["alert", a["level"], a["rule"].replace("_", " "), a["text"]]
    for look in store.rows("SELECT site, frame, action, after, seen FROM looks"):
        words[look["site"], look["frame"]] += ["checked", look["seen"] or "", "harmless" if look["action"] == "decide" and look["after"] < 0.6 else ""]
    for e in entries:  # clothes and colours that were written down later
        if e["image"]:
            for f in e["frames"]:
                words[e["site"], f].append(e["text"])
    return {k: " ".join(v).lower() for k, v in words.items()}


def understand(text: str, known: set[str]) -> tuple[list[str], tuple[str, str] | None]:
    """The words to look for, with typing mistakes repaired, and the hours."""
    low = re.sub(r"\bfalse (alarm|alert|positive)s?\b", "harmless", text.lower())
    when = hours(low) or next((h for part, h in PARTS_OF_THE_DAY.items() if re.search(rf"\b{part}\b", low)), None)
    if hours(low):
        low = re.sub(rf"\b(between|from|after|since|before|until|at|around|to|and) {TIME}", " ", low)
    words = []
    for word in re.findall(r"[a-z0-9][a-z0-9-]*", low):
        if word in SKIP or word in words:
            continue
        if word not in WORTH_REPAIRING and not any(k.startswith(word) for k in known) and not any(re.fullmatch(p, word) for p in ALSO.values()):
            word = next(iter(get_close_matches(word, WORTH_REPAIRING, 1, 0.75)), word)
        words.append(word)
    return words, when


def pattern(word: str) -> str:
    """A word with the other words people use for it, also in the plural."""
    same = next((p for p in ALSO.values() if re.fullmatch(p, word)), None)
    return rf"\b({same})" if same else rf"\b{re.escape(word[:-1] if len(word) > 3 and word.endswith('s') else word)}" + ("" if len(word) > 3 else r"\b")


def find(text: str, words_of: dict[tuple, str], only: set[tuple] | None = None, known: set[str] = frozenset()) -> dict:
    """The frames that fit, the words and hours that were understood, and whether the frames only fit in part.

    Only: the frames that show the wanted clothes or colour. The known words are then already settled."""
    words, when = understand(text, {w for line in words_of.values() for w in re.findall(r"[a-z0-9][a-z0-9-]*", line)})
    if only is not None:
        rest = [w for w in words if w not in known]
        hits = {k: sum(bool(re.search(pattern(w), words_of[k])) for w in rest) for k in only if k in words_of}
        best = max(hits.values(), default=0)
        return {"frames": {k for k, n in hits.items() if n == best}, "words": words, "when": when, "near": bool(hits) and best < len(rest)}
    hits = {k: sum(bool(re.search(pattern(w), line)) for w in words) for k, line in words_of.items()}
    best = max(hits.values(), default=0)
    enough = best == len(words) or best and best * 2 >= len(words)
    return {"frames": {k for k, n in hits.items() if n == best} if enough else set(), "words": words, "when": when, "near": bool(enough) and best < len(words)}
