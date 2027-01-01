"""Summaries and answers, built only from what was recorded."""

import re

from .agent import label
from .ai import AI, Answer, Caption, Sentence, as_data
from .store import Store

NOTHING = "I have no record of that."
TYPES = {"truck": "truck|trucks|lorry|f150|f-150|pickup", "van": "van|vans|bus", "car": "car|cars", "person": "person|people|who|anyone|someone|somebody|man|woman|men|women|intruder",
         "fire": "fire|smoke", "motorcycle": "motorcycle|motorbike"}
ANSWER = """You are the analyst of a security drone. Answer the owner's question in one to three short, plain sentences, using only the records.
Each record has an id. In "used", list the ids that prove your answer. If the records do not answer the question, set found to false.
Never guess who a person is. Say "likely the same" about returning people or vehicles. Times are written as in the records."""
SUMMARY = """You are the analyst of a security drone. Write one plain sentence of at most 35 words that tells the property owner what happened, the most important thing first.
Use only the records. Say what was checked and found harmless only if nothing more important happened."""
CAPTION = """You look at one picture from a security drone, high above a property. Describe what can be seen in one or two plain sentences: people, vehicles, where they are and what they do.
A detector counted the objects listed in the data, and it can be wrong. Never guess who someone is. Mention a concern only if it can be seen."""


def records(store: Store, site: str | None) -> list[dict]:
    where, values = ("WHERE site = ?", (site,)) if site else ("", ())
    out = [{"id": f"A{r['id']}", "kind": "alert", **r} for r in store.rows(f"SELECT id, site, time, zone, level, status, text, advice, frame FROM alerts {where} ORDER BY time", *values)]
    out += [{"id": f"E{r['id']}", "kind": "log", **r} for r in store.rows(f"SELECT id, site, time, zone, entity, text, frame FROM events {where} ORDER BY time", *values)]
    for r in out:
        r["id"] = ("A" if r["kind"] == "alert" else "E") + str(r["id"]).lstrip("AE")
    return out


def relevant(store: Store, question: str, site: str | None) -> tuple[list[dict], bool]:
    """Records about the objects, place and hours named in the question, and whether the question named any."""
    words, found = question.lower(), records(store, site)
    types = [t for t, pattern in TYPES.items() if re.search(rf"\b({pattern})\b", words)]
    if re.search(r"\b(vehicles?|traffic)\b", words):
        types += ["truck", "van", "car", "motorcycle"]
    zones = [z for z in {r["zone"] for r in found} if label(z) in words or label(z).split()[-1] in words.split()]
    alerts_only = bool(re.search(r"\b(alerts?|alarms?|dangers?|dangerous|wrong|emergency|emergencies)\b", words))
    hour = re.search(r"\b(after|since|before|until)\s+(midnight|noon|(\d{1,2})(?::(\d{2}))?\s*(am|pm)?)", words)
    if types:
        frames = {(r["site"], r["frame"], r["zone"]) for t in types for r in store.rows("SELECT site, frame, zone FROM detections WHERE type = ?", t)}
        pattern = "|".join(TYPES[t] for t in types if t in TYPES)
        found = [r for r in found if (r["site"], r["frame"], r["zone"]) in frames and (r["kind"] == "alert" or re.search(rf"\b({pattern})\b", r["text"].lower().split(" at ")[0]))]  # a car park is not a car
        found.sort(key=lambda r: r.get("entity") is None and r["kind"] == "log")  # one named object says more than a count
    if zones:
        found = [r for r in found if r["zone"] in zones]
    if alerts_only:
        found = [r for r in found if r["kind"] == "alert"]
    if hour:
        clock = {"midnight": "00:00", "noon": "12:00"}.get(hour[2])
        if not clock:
            h = int(hour[3]) % 24
            h = h % 12 + 12 if hour[5] == "pm" else h % 12 if hour[5] == "am" else h
            clock = f"{h:02d}:{hour[4] or '00'}"
        # "After midnight" means the small hours, not the rest of the day
        end = "06:00" if clock == "00:00" else "24:00"
        found = [r for r in found if (clock <= r["time"][11:16] < end if hour[1] in ("after", "since") else r["time"][11:16] < clock)]
    return found, bool(types or zones or alerts_only or hour)


def answer(store: Store, ai: AI, question: str, site: str | None = None, history: list[dict] = ()) -> dict:
    """Search first, then let the AI write the answer from what was found. Ids that were not found are thrown away."""
    found, named = relevant(store, question, site)
    about = records(store, site) if history or not named else found  # a follow-up can point to an earlier answer
    about = about[:80]
    if about:
        facts = [{k: r[k] for k in ("id", "kind", "time", "zone", "text", "status", "advice") if k in r} for r in about]
        reply = ai.ask(ANSWER, f"Records:\n{as_data(facts)}\nEarlier in this conversation:\n{as_data(list(history))}\nQuestion:\n{as_data(question)}", Answer)
        if reply:
            text, by = reply
            used = [r for r in about if r["id"] in text.used]
            if text.found and used:
                return {"answer": text.answer, "records": used, "by": by}
            return {"answer": NOTHING, "records": [], "by": by}
    if not named:
        return {"answer": "Without the AI I can answer about objects, places, times and alerts. Try \"show all truck events\".", "records": [], "by": "search"}
    if not found:
        return {"answer": NOTHING, "records": [], "by": "search"}
    shown = " ".join(r["text"] for r in found[:4])
    return {"answer": shown + (f" And {len(found) - 4} more below." if len(found) > 4 else ""), "records": found[:30], "by": "search"}


def summary(store: Store, ai: AI, site: str) -> dict:
    found = records(store, site)
    reply = ai.ask(SUMMARY, f"Records:\n{as_data([{k: r[k] for k in ('kind', 'time', 'zone', 'text', 'status') if k in r} for r in found[:80]])}", Sentence) if found else None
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
    reply = ai.ask(CAPTION, f"Counted by the detector:\n{as_data(objects)}", Caption, [picture])
    return {"text": reply[0].description, "concern": reply[0].concern, "by": reply[1]} if reply else None
