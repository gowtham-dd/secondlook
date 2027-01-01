"""The hybrid search: facts, words and meaning find candidates, and the AI checks which ones really fit.

Every person, vehicle, alert and harmless second look is one entry, linked to all its frames. Entries, word index and vectors live in SQLite.
The vectors are made beforehand with: python -m secondlook.meaning
"""

import base64
import hashlib
import json
import math
import re
import struct
from collections import OrderedDict
from threading import Lock

from pydantic import BaseModel, Field

from . import looks
from .agent import label
from .ai import AI, Settings, as_data
from .analyst import checks, within
from .belief import ALERT_AT
from .finder import ALSO, understand
from .store import Store

CANDIDATES, CHECKED, SHOWN, CLOSEST = 20, 24, 12, 4
EARLY = 60  # the usual number of reciprocal rank fusion: places near the top count more, but not by much
TABLES = """CREATE TABLE entries (id INTEGER PRIMARY KEY, site TEXT, title TEXT, kind TEXT, type TEXT, name TEXT, zones TEXT, first TEXT, last TEXT, frames TEXT, text TEXT, looks TEXT, image TEXT, vector BLOB);
CREATE VIRTUAL TABLE entry_words USING fts5(text, tokenize = 'porter');"""
SYSTEM = """A guard searches the records of a security drone. You get the search and numbered records that may fit. Choose the ones that really fit everything in the search.
Be strict. A different colour, piece of clothing, object, place or time does not fit. "Not clear" does not fit a search for clothes. Navy is blue, a T-shirt is a shirt, a coat or hoodie is a jacket, an SUV is a car and a pickup is a truck. The records never say whether a person is a man or a woman, so ignore that part of a search.
If no record fits, return an empty list. That is a good answer, because a wrong record wastes the guard's time.
"why": what fits, in three to eight plain words, only from the record. Put the best record first."""


class Fit(BaseModel):
    number: int
    why: str = Field(max_length=100)


class Chosen(BaseModel):
    fitting: list[Fit]


def key(text: str) -> str:
    return hashlib.sha1(text.encode()).hexdigest()[:12]


def pack(values: list[float]) -> str:
    """A direction as one byte for each number. That is exact enough to compare."""
    most = max(map(abs, values)) or 1
    return base64.b64encode(struct.pack(f"{len(values)}b", *(round(v / most * 127) for v in values))).decode()


def unit(blob: bytes) -> list[float]:
    values = struct.unpack(f"{len(blob)}b", blob)
    length = math.hypot(*values) or 1
    return [v / length for v in values]


class Entries:
    def __init__(self, store: Store, sources: dict[str, dict], seen: dict[str, dict], vectors: dict[str, str]):
        self.store, self.titles = store, {s["id"]: s["title"] for s in sources.values()}
        self._answers: OrderedDict[tuple, dict] = OrderedDict()
        self._lock = Lock()
        store.db.executescript(TABLES)
        for e in self._collect(seen):
            text = self.text(e)
            blob = base64.b64decode(vectors[key(text)]) if key(text) in vectors else None
            id = store.add("entries", **{**e, "zones": json.dumps(e["zones"]), "frames": json.dumps(e["frames"]), "looks": json.dumps(e["looks"]), "vector": blob})
            store.add("entry_words", rowid=id, text=text)
        self._vectors = {r["id"]: unit(r["vector"]) for r in store.rows("SELECT id, vector FROM entries WHERE vector IS NOT NULL")}
        self.all = [{**r, "zones": json.loads(r["zones"]), "frames": json.loads(r["frames"]), "looks": json.loads(r["looks"])} for r in
                    store.rows("SELECT id, site, title, kind, type, name, zones, first, last, frames, text, looks, image FROM entries")]

    @staticmethod
    def text(e: dict) -> str:
        """What is searched. The time is left out, because the clock is an exact filter."""
        name = "" if re.fullmatch(r"(Person|Car|Truck|Van|Motorcycle) \d+", e["name"]) or e["name"] in e["text"] else f" {e['name']}."
        return f"{e['text'].rstrip('.')}.{name} At {', '.join(map(label, e['zones']))}. {e['title']}"

    def _collect(self, seen: dict[str, dict]):
        rows = self.store.rows("""SELECT d.site, d.type, d.name, d.zone, d.frame, f.time FROM detections d JOIN frames f ON f.site = d.site AND f.id = d.frame
                                  WHERE d.belief >= ? AND d.type NOT IN ('crowd', 'unread') ORDER BY d.site, d.name, f.time""", ALERT_AT)
        things: dict[tuple, list[dict]] = {}
        for r in rows:
            things.setdefault((r["site"], r["type"], r["name"]), []).append(r)
        for (site, type, name), sightings in things.items():
            facts = seen.get(site, {}).get(name)
            if facts and not facts["real"]:
                continue  # the detector was wrong, for example a building that it took for a truck
            video = site in seen
            facts = facts or ({} if video else looks.from_name(type, name))
            text = looks.says(type, facts) if video else name
            yield {"site": site, "title": self.titles[site], "kind": "person" if type == "person" else "vehicle" if type in looks.ANY else "danger", "type": type, "name": name, "zones": list(dict.fromkeys(r["zone"] for r in sightings)),
                   "first": sightings[0]["time"], "last": sightings[-1]["time"], "frames": list(dict.fromkeys(r["frame"] for r in sightings)), "text": text, "looks": facts,
                   "image": f"/media/{site}/who_{name.replace(' ', '_').lower()}.jpg" if video and facts else None}
        for a in self.store.rows("SELECT * FROM alerts ORDER BY id"):
            yield {"site": a["site"], "title": self.titles[a["site"]], "kind": "alert", "type": a["rule"], "name": f"{a['level']} alert", "zones": [a["zone"]], "first": a["time"], "last": a["last_time"], "frames": [a["frame"]], "text": a["text"], "looks": {}, "image": None}
        for c in checks(self.store, None):
            if "harmless" in c["text"]:
                yield {"site": c["site"], "title": self.titles[c["site"]], "kind": "harmless", "type": "harmless", "name": "Harmless", "zones": [c["zone"]], "first": c["time"], "last": c["time"], "frames": [c["frame"]], "text": c["text"], "looks": {}, "image": None}

    def frames_of(self, w: looks.Wanted, zone: str | None = None) -> set[tuple[str, str]]:
        """The frames that show somebody or something with exactly these facts."""
        return {(e["site"], f) for e in self.all if looks.fits(w, e["type"], e["looks"]) and (not zone or zone in e["zones"]) for f in e["frames"]}

    # --- the three ways to find, each gives ids with the best first ---

    def _by_words(self, words: list[str]) -> list[int]:
        terms = [t for w in words for t in next((p for p in ALSO.values() if re.fullmatch(p, w)), w).split("|")]
        if not terms:
            return []
        asked = " OR ".join('"' + t.replace('"', "") + '"' for t in terms)
        return [r["rowid"] for r in self.store.rows("SELECT rowid FROM entry_words WHERE entry_words MATCH ? ORDER BY bm25(entry_words)", asked)]

    def _by_meaning(self, ai: AI, text: str) -> list[int] | None:
        values = ai.embed(f"task: search result | query: {text}") if self._vectors else None
        if not values:
            return None
        length = math.hypot(*values) or 1
        asked = [v / length for v in values]
        return [id for _, id in sorted(((math.sumprod(asked, v), id) for id, v in self._vectors.items()), reverse=True)]

    def search(self, ai: AI, text: str, source: str | None = None, type: str | None = None, zone: str | None = None, clock: tuple[str, str] | None = None, meaning: bool = True, check: bool | None = True) -> dict:
        """Check: whether the AI looks at the candidates. None: the order decides alone, which is only used to measure it."""
        asked = (text.lower(), source, type, zone, clock, meaning, check)
        with self._lock:
            if asked in self._answers:
                return self._answers[asked]
        w = looks.wanted(text)
        words, when = understand(text, set())
        places = {z for e in self.all for z in e["zones"] if label(z) in text.lower()}
        if not places and re.search(r"\bgate\b", text.lower()):
            places = {"main_gate"}

        def fits_filter(e: dict) -> bool:
            kind = not (w.person or w.vehicle) or e["kind"] in ("alert", "harmless") and not w.exact or (e["type"] == "person" if w.person else e["type"] != "person")
            time = not (when or clock) or any(all(within(t, c) if c is when else c[0] <= t[11:16] <= c[1] for c in (when, clock) if c) for t in (e["first"], e["last"]))
            return kind and time and (not source or e["site"] == source) and (not type or e["type"] == type) and (not zone or zone in e["zones"]) and (not places or bool(places & set(e["zones"])))

        kept = {e["id"]: e for e in self.all if fits_filter(e)}
        facts = [id for id, e in kept.items() if looks.fits(w, e["type"], e["looks"])] if w.exact else None
        by_words = [i for i in self._by_words(words) if i in kept][:CANDIDATES]
        by_meaning = self._by_meaning(ai, text) if meaning and kept else None
        by_meaning = None if by_meaning is None else [i for i in by_meaning if i in kept][:CANDIDATES]
        points: dict[int, float] = {}
        for found, equal in ((facts, True), (by_words, False), (by_meaning, False)):
            for place, id in enumerate(found or []):
                points[id] = points.get(id, 0) + (2 / (EARLY + 1) if equal else 1 / (EARLY + 1 + place))  # a fact counts twice
        ranked = sorted(points, key=lambda i: -points[i])
        alike: dict[str, list[int]] = {}  # five red cars on one car park are one question to the AI
        for i in ranked:
            alike.setdefault(self.text(kept[i]), []).append(i)
        groups = list(alike.values())[:CHECKED]
        chosen, by = self._checked(ai, text, [[kept[i] for i in g] for g in groups]) if check and ranked else (None, "")
        if check is None:
            chosen = [(i, "") for i in ranked[:10]]
        if chosen is None:  # no AI: only what the facts or every single word can prove
            rest = [x for x in words if x not in w.used and not any(x in label(z) for z in places)]
            sure = facts if facts is not None else by_words if rest or not ranked else ranked
            plain = {i: re.findall(r"[a-z0-9-]+", self.text(kept[i]).lower()) for i in sure}
            chosen = [(i, "") for i in ranked if i in plain and all(any(re.match(next((p for p in ALSO.values() if re.fullmatch(p, x)), re.escape(x.rstrip("s"))), y) for y in plain[i]) for x in rest)] if ranked else []
        by_facts, near = set(facts or []), {i for i, _ in chosen}
        out = {"matches": [self._shown(kept[i], why, [n for n, l in (("facts", by_facts), ("words", by_words), ("meaning", by_meaning or [])) if i in l]) for i, why in chosen[:SHOWN]], "total": len(chosen),
               "closest": [self._shown(kept[i], "", []) for i in ranked if i not in near][:CLOSEST] if not chosen else [],
               "steps": {"entries": len(self.all), "kept": len(kept), "facts": None if facts is None else len(facts), "words": len(by_words), "meaning": None if by_meaning is None else len(by_meaning),
                         "checked": sum(map(len, groups)) if by else None, "fit": len(chosen)}, "by": by or "search"}
        if by or not (check and ai.services):  # an answer without AI is not kept if the AI was only busy
            with self._lock:
                self._answers[asked] = out
                if len(self._answers) > 300:
                    self._answers.popitem(last=False)
        return out

    def _checked(self, ai: AI, text: str, candidates: list[list[dict]]) -> tuple[list[tuple[int, str]] | None, str]:
        records = [{"number": n, "record": self.text(g[0]), "time": f"{min(e['first'] for e in g)[11:16]} to {max(e['last'] for e in g)[11:16]}"} for n, g in enumerate(candidates, 1)]
        reply = ai.ask(SYSTEM, f"Search:\n{as_data(text)}\nRecords:\n{as_data(records)}", Chosen, quick=True, what="search")
        if not reply:
            return None, ""
        fitting = {f.number: f.why for f in reply[0].fitting if 1 <= f.number <= len(candidates)}
        return [(e["id"], why) for n, why in fitting.items() for e in candidates[n - 1]], reply[1]

    @staticmethod
    def _shown(e: dict, why: str, found_by: list[str]) -> dict:
        return {**{k: e[k] for k in ("id", "site", "title", "kind", "type", "name", "zones", "first", "last", "text", "image")}, "frame": e["frames"][len(e["frames"]) // 2], "frames": len(e["frames"]), "why": why, "found_by": found_by}


def main() -> None:
    """Asks for the vectors that are still missing, and throws away those that no entry uses any more."""
    from concurrent.futures import ThreadPoolExecutor

    from .library import VECTORS, Library

    ai = AI(Settings(ai_calls_a_day=5_000, usage_file=""))
    ai.warm_up()
    texts = {key(t): t for t in map(Entries.text, Library(AI(Settings(_env_file=None), [])).entries.all)}
    old = json.loads(VECTORS.read_text(encoding="utf-8")) if VECTORS.exists() else {}
    missing = [k for k in texts if k not in old]

    def ask(k: str) -> tuple[str, str | None]:
        for _ in range(4):
            if values := ai.embed(f"title: none | text: {texts[k]}"):
                return k, pack(values)
        return k, None

    with ThreadPoolExecutor(6) as pool:
        new = {k: v for k, v in pool.map(ask, missing) if v}
    VECTORS.write_text(json.dumps({k: v for k, v in sorted({**old, **new}.items()) if k in texts}, indent=0), encoding="utf-8")
    print(len(texts), "different texts,", len(new), "new,", len(missing) - len(new), "without an answer")


if __name__ == "__main__":
    main()
