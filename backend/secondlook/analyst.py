"""Summaries and answers, built only from what was recorded."""

import re

from .agent import label
from .ai import AI, Answer, Caption, Sentence, as_data
from .reading import COLOURS
from .store import Store

NOTHING = "I have no record of that."
TYPES = {"truck": "truck|trucks|lorry|f150|f-150|pickup", "van": "van|vans|bus", "car": "car|cars", "person": "person|people|who|anyone|someone|somebody|man|guy|lady|woman|child|children|men|women|intruder",
         "fire": "fire|smoke", "hazard": "leak|flood|flooding|spill|sparks", "motorcycle": "motorcycle|motorbike"}
TOPICS = {"weapon|gun|knife|rifle": "weapon", "loiter|waiting|hanging around": "loitering", "break.?in|broke|burglar": "break-in", "crowd|group": "group|crowd",
          "restricted|trespass": "restricted", "on the ground|collapsed|injured": "on the ground"}
CHECKED = r"\b(false alarms?|harmless|second looks?|looked (again|twice)|checked|shadows?|mistakes?)\b"
TIME = r"(midnight|noon|\d{1,2}(?::\d{2})?\s*(?:am|pm)?)"
ANSWER = """You are the analyst of a security drone. Answer the owner's question in one to three short, plain sentences, using only the records.
Each record has an id. In "used", list the ids that prove your answer, and never write ids in the answer itself. If the records do not answer the question, set found to false.
Name single objects first, such as "Blue Ford F150", then counts. Never guess who a person is. Say "likely the same" about returning people or vehicles. Times are written as in the records.
Owners often say "car" for any vehicle, or "who" when a vehicle came: answer with what the records show, and say so, for example "No car, but a Blue Ford F150 came twice"."""
SUMMARY = """You are the analyst of a security drone. Write one plain sentence of at most 35 words that tells the property owner what happened, the most important thing first.
Use only the records. Say what was checked and found harmless only if nothing more important happened."""
CAPTION = """You look at one picture from a security drone, high above a property. Describe what can be seen in one or two plain sentences: people, vehicles, where they are and what they do.
A detector counted the objects listed in the data, and it can be wrong. Never guess who someone is. Mention a concern only if it can be seen."""


def records(store: Store, site: str | None) -> list[dict]:
    where, values = ("WHERE site = ?", (site,)) if site else ("", ())
    out = [{"id": f"A{r['id']}", "kind": "alert", **r} for r in store.rows(f"SELECT id, site, time, zone, level, status, text, advice, frame FROM alerts {where} ORDER BY time", *values)]
    out += [{"id": f"E{r['id']}", "kind": "log", **r} for r in store.rows(f"SELECT events.id, events.site, time, zone, entity, type AS object, text, frame FROM events LEFT JOIN entities ON entities.id = entity {where.replace('site', 'events.site')} ORDER BY time", *values)]
    for r in out:
        r["id"] = ("A" if r["kind"] == "alert" else "E") + str(r["id"]).lstrip("AE")
    return out


def checks(store: Store, site: str | None) -> list[dict]:
    """How each second look ended. Harmless ones give no alert, so this is where they can be found."""
    where, values = ("WHERE looks.site = ?", (site,)) if site else ("", ())
    rows, out = store.rows(f"SELECT looks.*, frames.time FROM looks JOIN frames ON frames.site = looks.site AND frames.id = looks.frame {where} ORDER BY looks.id", *values), []
    for i, r in enumerate(rows):
        if i + 1 == len(rows) or rows[i + 1]["step"] == 1:
            saw = next((x["seen"] for x in reversed(rows[:i + 1][-r["step"]:]) if x["seen"]), None)
            end = "a human was asked" if r["action"] == "ask_human" else "real" if r["after"] >= 0.6 else "harmless, no alert"
            out.append({"id": f"C{r['id']}", "kind": "check", "site": r["site"], "time": r["time"], "zone": r["zone"], "frame": r["frame"],
                        "text": f"Looked again at {label(r['zone'])}, {r['time'][11:16]}: {end}.{f' Seen: {saw}.' if saw else ''}"})
    return out


def _clock(text: str) -> str:
    if text in ("midnight", "noon"):
        return {"midnight": "00:00", "noon": "12:00"}[text]
    h, m, half = re.fullmatch(r"(\d{1,2})(?::(\d{2}))?\s*(am|pm)?", text.strip()).groups()
    h = int(h) % 24
    return f"{h % 12 + 12 if half == 'pm' else h % 12 if half == 'am' else h:02d}:{m or '00'}"


def hours(words: str) -> tuple[str, str] | None:
    """From when to when the question asks. The end is not included."""
    if m := re.search(rf"\bbetween {TIME} and {TIME}|\bfrom {TIME} (?:to|until) {TIME}", words):
        start, end = [x for x in m.groups() if x]
        return _clock(start), _clock(end)
    if m := re.search(rf"\b(after|since|before|until|at|around) {TIME}", words):
        at = _clock(m[2])
        if m[1] in ("after", "since"):
            return at, "06:00" if at == "00:00" else "24:00"  # "after midnight" means the small hours
        if m[1] in ("before", "until"):
            return "00:00" if at != "00:00" else "18:00", at if at != "00:00" else "24:00"
        h, minute = int(at[:2]), at[3:]
        return (at, f"{h:02d}:{int(minute) + 1:02d}" if minute != "59" else f"{h + 1:02d}:00") if ":" in m[2] else (f"{h:02d}:00", f"{h + 1:02d}:00")
    return None


def within(time: str, when: tuple[str, str]) -> bool:
    start, end = when
    return start <= time[11:16] < end if start < end else time[11:16] >= start or time[11:16] < end  # the second one goes past midnight


def objects(store: Store, site: str | None) -> dict:
    """What was seen at all, with the most in one frame."""
    where, values = ("AND site = ?", (site,)) if site else ("", ())
    rows = store.rows(f"SELECT type, MAX(n) AS n FROM (SELECT type, COUNT(*) AS n FROM detections WHERE belief >= 0.6 AND type NOT IN ('crowd', 'unread') {where} GROUP BY site, frame, type) GROUP BY type ORDER BY n DESC", *values)
    names = {"person": "people", "fire": "smoke or fire", "weapon": "weapons", "hazard": "leaks or sparks", "break_in": "break-ins"}
    if not rows:
        return {"answer": NOTHING, "records": [], "by": "search"}
    seen = [names.get(r["type"], r["type"] + "s") + (f" (up to {r['n']} at once)" if r["n"] > 1 else "") for r in rows]
    text = " and ".join(filter(None, (", ".join(seen[:-1]), seen[-1])))
    return {"answer": f"Seen: {text}.", "records": [r for r in records(store, site) if r["kind"] == "log"][:30], "by": "search"}


def relevant(store: Store, question: str, site: str | None) -> tuple[list[dict], bool]:
    """Records about the objects, place and hours named in the question, and whether the question named any."""
    words, found = question.lower(), records(store, site)
    types = [t for t, pattern in TYPES.items() if re.search(rf"\b({pattern})\b", words)]
    if re.search(r"\b(vehicles?|traffic)\b", words):
        types += ["truck", "van", "car", "motorcycle"]
    if "car" in types and re.search(r"\b(twice|again|back|returned|repeat\w*|visits?|often)\b", words):
        types = ["truck", "van", "car", "motorcycle"]
    checked = bool(re.search(CHECKED, words))
    if checked:
        found = checks(store, site)
        if re.search(r"\b(false|harmless|shadows?|mistakes?)\b", words):
            found = [r for r in found if "harmless" in r["text"]]
    zones = [z for z in {r["zone"] for r in found} if label(z) in words or label(z).split()[-1] in words.split()]
    alerts_only = bool(re.search(r"\b(alerts?|alarms?|dangers?|dangerous|wrong|emergency|emergencies)\b", words))
    topics = [topic for asked, topic in TOPICS.items() if re.search(rf"\b({asked})", words)]
    colours = re.findall(rf"\b({COLOURS})\b", words)
    everything = found
    if types and not checked:
        frames = {(r["site"], r["frame"], r["zone"]) for t in types for r in store.rows("SELECT site, frame, zone FROM detections WHERE type = ?", t)}
        pattern = "|".join(TYPES[t] for t in types if t in TYPES)
        found = [r for r in found if (r["site"], r["frame"], r["zone"]) in frames and (r["kind"] == "alert" or re.search(rf"\b({pattern})\b", r["text"].lower().split(" at ")[0]))]  # a car park is not a car
        found.sort(key=lambda r: r.get("entity") is None and r["kind"] == "log")  # one named object says more than a count
    if zones:
        found = [r for r in found if r["zone"] in zones]
        if not found and re.search(r"\bwho\b", words):  # nobody was seen, but a vehicle may have come
            found = [r for r in everything if r["zone"] in zones and r.get("object") in ("truck", "van", "car", "motorcycle")]
    if topics:
        found = [r for r in found if re.search("|".join(topics), r["text"].lower())]
    if colours:
        found = [r for r in found if all(re.search(rf"\b{c}\b", r["text"].lower()) for c in colours)]
    if alerts_only and not checked:
        found = [r for r in found if r["kind"] == "alert"]
    if when := hours(words):
        found = [r for r in found if within(r["time"], when)]
    return found, bool(types or zones or checked or alerts_only or topics or colours or when)


def plain(text: str) -> str:
    """Ids are for us, not for the owner: "came twice (E1, E2)" becomes "came twice"."""
    text = re.sub(r"(,|\band\b)?\s*\b(?:[AECX]\d+|P\w+/\w+)\b", "", text)
    return re.sub(r"\s+([.,)])", r"\1", re.sub(r"\s*\([\s,;]*\)", "", text)).strip()


def answer(store: Store, ai: AI, question: str, site: str | None = None, history: list[dict] = ()) -> dict:
    """Search first, then let the AI write the answer from what was found. Ids that were not found are thrown away."""
    found, named = relevant(store, question, site)
    if not named and re.search(r"\b(what|which|list|show)\b.*\bobjects?\b", question.lower()):
        return objects(store, site)  # counting is exact in the index, and an AI can leave things out
    about = records(store, site) if history or not named else found  # a follow-up can point to an earlier answer
    if re.search(CHECKED, question.lower()):
        about = found
    about = about[:80]
    if about:
        facts = [{k: r[k] for k in ("id", "kind", "time", "zone", "object", "text", "status", "advice") if r.get(k)} for r in about]
        reply = ai.ask(ANSWER, f"Records:\n{as_data(facts)}\nEarlier in this conversation:\n{as_data(list(history))}\nQuestion:\n{as_data(question)}", Answer, what="chat")
        if reply:
            text, by = reply
            used = [r for r in about if r["id"] in text.used]
            if text.found and used:
                if found and re.match(r"\W*(show|list|give)\b.*\b(all|every)\b", question.lower()):
                    used = found[:30]  # "show all" means all, whatever the AI picked
                return {"answer": plain(text.answer), "records": used, "by": by}
            return {"answer": NOTHING, "records": [], "by": by}
    if not named and re.search(r"\b(objects?|things?|what (was|were|is|can|did))\b", question.lower()):
        return objects(store, site)
    if not named:
        return {"answer": "Without the AI I can answer about objects, places, times and alerts. Try \"show all truck events\".", "records": [], "by": "search"}
    if not found:
        return {"answer": NOTHING, "records": [], "by": "search"}
    shown = " ".join(r["text"] for r in found[:4])
    return {"answer": shown + (f" And {len(found) - 4} more below." if len(found) > 4 else ""), "records": found[:30], "by": "search"}


def summary(store: Store, ai: AI, site: str) -> dict:
    found = records(store, site)
    reply = ai.ask(SUMMARY, f"Records:\n{as_data([{k: r[k] for k in ('kind', 'time', 'zone', 'text', 'status') if k in r} for r in found[:80]])}", Sentence, what="summary") if found else None
    if reply:
        return {"text": reply[0].sentence, "by": reply[1]}
    alerts, logs = [r for r in found if r["kind"] == "alert"], [r for r in found if r["kind"] == "log"]
    if alerts:
        rest = len(alerts) - 1
        text = alerts[0]["text"].rstrip(".") + (f", and {rest} more alert{'s' if rest > 1 else ''}." if rest else ", and nothing else needed attention.")
    else:
        text = f"No alerts. {logs[-1]['text']}" if logs else "Nothing was seen."
    return {"text": text, "by": "log"}


def caption(ai: AI, picture: bytes, objects: dict) -> dict | None:
    reply = ai.ask(CAPTION, f"Counted by the detector:\n{as_data(objects)}", Caption, [picture], what="summary")
    return {"text": reply[0].description, "concern": reply[0].concern, "by": reply[1]} if reply else None
