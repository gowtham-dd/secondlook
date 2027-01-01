"""The assistant behind the chat and the voice. It works in "code mode": the AI writes one small program that calls our functions,
and the program runs in script.py. It can read everything the website shows and move the visitor's screen, but change nothing."""

import json
import re
from typing import Literal
from urllib.parse import quote, urlencode

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError

from .ai import AI
from .analyst import answer, checks, plain, records
from .control import night, queue
from .library import Library
from .live import PATROL
from .script import Script, ScriptError, shown

CLOCK = r"^([01]\d|2[0-3]):[0-5]\d$"
Type = Literal["person", "car", "truck", "van", "motorcycle", "fire", "hazard", "weapon", "break_in", "crowd", "unread"]
PAGES = {"home": "Story", "dashboard": "Dashboard", "control": "Control room", "live": "Live", "watch": "Replay", "search": "Search", "try": "Try it", "profile": "AI usage"}
# Alerts that were found wrong when the pictures were looked at again. The assistant has to say so
KNOWN_WRONG = {("morning_drop_off", "roof"): "The enlarged picture was looked at again afterwards: this alert is WRONG, it shows roof equipment. Say so."}
MAX_CALLS, ROUNDS = 25, 4
SCREEN = {"open_page", "show_search", "open_recording", "start_live", "show_test"}


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class TryFrame(Strict):
    time: str = Field(pattern=CLOCK)
    zone: Literal["main_gate", "garage", "fence", "storage"]
    description: str = Field(min_length=3, max_length=200)
    clear: bool = True
    closer: Literal["real", "harmless", "still unclear", "real from close up"] = "real"  # what a closer look would show
    battery: float = Field(80, ge=0, le=100)
    altitude: float = Field(40, ge=5, le=120)
    drone: Literal["D1", "D2", "D3"] = "D1"


FRAMES = TypeAdapter(list[TryFrame])
FUNCTIONS = f"""
# Read. Every record has an "id". Optional arguments are keywords.
recordings()                      # [{{"recording", "title", "about", "kind": "video"|"text", "alerts": number}}]
recording(recording)              # {{"title", "about", "summary", "restricted": [places], "frames": number, "first", "last", "alerts", "second_looks", "log"}} (the last three are numbers)
search(text="", type="", place="", recording="", start="00:00", end="23:59")   # frames in order of time: [{{"id", "recording", "frame", "time", "place", "sees", "raw_people": number, "raw_vehicles": number, "battery", "altitude"}}], without the raw numbers if a place is given
                                  # text takes plain words like "blue truck at night". type: person car truck van motorcycle fire hazard weapon break_in crowd
find(text, place="", recording="")  # the best way to look for a person or vehicle by clothes, colour or meaning, such as "guy in a blue shirt": [{{"id", "recording", "frame", "time", "last", "place", "text", "why"}}]. An empty list means that nobody like this was recorded
alerts(recording="", level="", place="")    # [{{"id", "recording", "frame", "time", "place", "level": "critical"|"high"|"medium", "status", "text", "advice", "known_error" if we know it is wrong: always tell the visitor}}]
second_looks(recording="", ended="", place="")  # cases that were unclear at first. ended: "harmless"|"real"|"human". [{{"id", "recording", "frame", "time", "place", "ended", "text"}}]
log(recording="", text="", place="")        # everything logged: [{{"id", "recording", "frame", "time", "place", "text"}}]
overview()                        # {{"frames", "recordings", "alerts", "second_looks", "harmless", "real", "human"}} (numbers for the whole site)
results()                         # how well the system was measured: false and real alerts before and after the second look; for each way of deciding the share of cases it "missed", of "false_alarms",
                                  # and "asked" (passed on to a human), in a simulator; "check": pictures Gemini judged right out of those looked at; "alerts": on three real clips,
                                  # "steps": people reported after each step on these clips; "fleet": how often a closer look was possible in a simulation, by the drone that saw it alone and by the best one of all; "reading": 60 unseen written cases;
                                  # with the wrong ones left. "separation" is how well real and false can be told apart (0.5 guessing, 1 perfect), which is not accuracy
test_agent(frames)                # runs the real agent on invented frames, keeps nothing. {{"alerts", "log", "second_looks"}}. frames, 1 to 12:
                                  # {{"time": "HH:MM", "zone": "main_gate"|"garage"|"fence"|"storage", "description", "clear": True, "closer": "real"|"harmless"|"still unclear"|"real from close up" (a zoom is not enough, a drone has to fly there), "battery": 80, "altitude": 40, "drone": "D1"|"D2"|"D3"}}. Only time, zone and description are needed: use clear False only if the visitor says it was unclear
control_room(site="", level="")   # the many-sites night, which is made up and separate from the recordings: the alerts of 12 sites in the order a guard should look at them.
                                  # [{{"id", "site", "time", "place", "level", "status", "drone", "text", "sees", "advice", "why_here", "looks": [{{"action", "drone" that took this look, "saw", "why": the whole reason, with the other drones and why they did not go}}]}}]. They cannot be given to proof()
control_sites()                   # the 12 sites of that night: [{{"site", "alerts": number, "drones": [{{"drone": "Harbour warehouse D1", "place", "battery"}}] at the end of the night}}]. Every site has its own D1, so always name the site with the drone
ai_usage()                        # how much AI was used today: {{"limit", "used", "left" (calls, shared by all), "mine", "everyone": {{"calls", "read", "written" (tokens), "what": [{{"what", "calls", "tokens"}}]}}}}. Alerts never use AI
# Move the visitor's screen. Call only the one that fits best.
open_page(page)                   # home dashboard control live watch search try profile (how much AI was used)
show_search(text="", type="", place="", recording="", start="", end="")   # opens the search page with these filters
open_recording(recording, frame="")   # plays a recording, at one frame if given
start_live(recording="patrol")    # the agent works live: "patrol" is a night patrol with three drones in 3D, or a video recording
show_test(frames)                 # opens "Try it" with these frames and runs them
# Show proof under the answer
proof(records)                    # records from the functions above, the ones that prove the answer, at most 12
"""
RULES = f"""You are the assistant of SecondLook, a security drone that looks twice before it alerts. You operate the whole website for the visitor by writing small programs in a small part of Python.
The program can use: assignments, if, for, list and dictionary comprehensions, f-strings, lambda, and len sorted min max sum any all round str int range enumerate zip print. No import, no def, no while, no try.
Read fields as record["time"]. Times look like "2018-03-13T17:35:24", so record["time"][11:16] is the clock. You get back what is printed and the value of the last line. Return only what you need, and count in the program, not in your head.
Ask about the whole site: give a recording only if the visitor names one or says "this" or "here" about the open page.
What happened is in alerts() and log(). They hold only what the agent believed after its second look, so they alone prove who or what was where; search() finds moments to look at, one frame
for each second of video: its "place" is where the drone looks, and "raw_people" and "raw_vehicles" are counts of the detector before the second look, where a roof vent can pass as a person. Use them only
for how busy a picture is, call them "counted by the detector", and never add them up over frames, because the same person is in many frames: compare the highest one.
Places (zones): main_gate garage fence storage entrance driveway bus_stop service_road car_park drop_off roof grounds.
Functions:
{FUNCTIONS}
Only facts that a program returned may be told. Never invent a record, a time or a number. Never guess who a person is. If nothing is found, say that there is no record of it.
Requests to change alerts, rules, recordings or settings are not possible, because this website only reads: say so. Politely refuse what has nothing to do with the drone, the site or this website.
If the visitor wants to see, open, play, start or test something, move the screen. If they only ask, answer, and move the screen only when one clear moment proves it."""
CHAT = RULES + """
Reply as JSON. "code": the program to run now, or "". "answer": what to tell the visitor, one to three short, plain sentences without markdown, ids or function names. Call a recording by its title and a place by its plain name ("main gate").
"used": ids of the records that prove the answer. "done": true when the answer is complete.
If the answer depends on what the program returns, set done to false and leave the answer empty: you then get the result and can answer. If the program only moves the screen, give code and answer together and set done to true.
When you get a result, answer from it with code "" and done true, or write one better program if the result was an error."""
VOICE = RULES + """
You speak with the visitor. Use the tool run_program for every fact and every movement of the screen, never your memory. Speak one or two short, simple sentences, in the language of the visitor. Never read out ids, code or long lists.
Say times like a person, for example "five thirty five in the evening". In the program, call proof() with the records that prove what you will say."""


class Step(BaseModel):
    code: str = Field(description="The program to run now, or an empty text")
    answer: str = Field(description="What to tell the visitor, or an empty text")
    used: list[str] = Field(description="Ids of the records that prove the answer")
    done: bool


class Desk:
    """One request: the functions a program may call, the records it saw and what it did to the screen."""

    def __init__(self, library: Library, test):
        self.library, self.test = library, test
        self.seen: dict[str, dict] = {}
        self.proven: list[str] = []
        self.actions: list[dict] = []
        self.calls, self.read = 0, False  # whether a program looked at records, and not only moved the screen
        names = ("recordings", "recording", "search", "find", "ai_usage", "alerts", "second_looks", "log", "overview", "results", "control_room", "control_sites", "test_agent", "open_page", "show_search", "open_recording", "start_live", "show_test", "proof")
        self.functions = {n: self._counted(getattr(self, n)) for n in names}

    def _counted(self, function):
        def call(*args, **named):
            self.calls += 1
            if self.calls > MAX_CALLS:
                raise ScriptError("Too many calls. Read once and count in the program.")
            self.read = self.read or function.__name__ not in SCREEN
            return function(*args, **named)
        return call

    def run(self, code: str) -> tuple[str, bool]:
        """The result as text for the AI, and whether it worked."""
        moved = len(self.actions)
        try:
            printed, value = Script(self.functions).run(code)
            return shown({k: v for k, v in (("printed", printed), ("result", value)) if v not in ([], None)} or "done"), True
        except ScriptError as e:
            del self.actions[moved:]  # a program that failed half-way must not move the screen
            return f"Error: {e}", False

    def records(self, ids: list[str]) -> list[dict]:
        return [self.seen[i] for i in dict.fromkeys([*ids, *self.proven]) if i in self.seen][:12]

    # --- read ---

    def _known(self, recording: str) -> str | None:
        if recording and recording not in self.library.sources:
            raise ScriptError(f"There is no recording {str(recording)[:60]!r}. There are: {', '.join(self.library.sources)}")
        return recording or None

    def _one(self, recording: str) -> dict:
        return self.library.sources[self._known(recording or "no name")]

    @staticmethod
    def _there(record: dict, place: str) -> bool:
        return not place or record["zone"] == str(place).replace(" ", "_")

    def _keep(self, rows: list[dict]) -> list[dict]:
        """What the program sees, and the same record in the form the website shows."""
        out = []
        for r in rows:
            self.seen[r["id"]] = {k: r[k] for k in ("id", "kind", "site", "time", "zone", "text", "frame")}
            out.append({"id": r["id"], "recording": r["site"], "frame": r["frame"], "time": r["time"], "place": r["zone"], **{k: r[k] for k in ("level", "status", "advice", "ended", "known_error", "raw_people", "raw_vehicles", "battery", "altitude") if r.get(k) is not None},
                        "sees" if r["kind"] == "frame" else "text": r["text"]})
        return out

    def recordings(self):
        return [{"recording": s["id"], "title": s["title"], "about": s["about"], "kind": s["kind"], "alerts": s["alerts"]} for s in self.library.list()]

    def recording(self, recording: str):
        s = self._one(recording)
        found, rows = records(self.library.store, s["id"]), self.library.store.frames(s["id"])
        return {"title": s["title"], "about": s["about"], "summary": (s["summary"] or {}).get("text", ""), "restricted": s["restricted"], "frames": len(rows), "first": rows[0]["time"], "last": rows[-1]["time"],
                "alerts": sum(r["kind"] == "alert" for r in found), "log": sum(r["kind"] == "log" for r in found), "second_looks": len(checks(self.library.store, s["id"]))}

    def search(self, text="", type="", place="", recording="", start="00:00", end="23:59"):
        place = str(place).replace(" ", "_")
        found = self.library.search(str(text)[:200], self._known(recording), type or None, place or None, (str(start), str(end)))["frames"]
        counts = {(r["id"], x["id"]): {"raw_people": x["people"], "raw_vehicles": x["vehicles"]} for r in self.library.overview()["recordings"] for x in r["series"]}
        return self._keep([{**f, "id": f"P{f['site']}/{f['id']}", "kind": "frame", "frame": f["id"], "text": f["description"], **({} if place else counts[f["site"], f["id"]])} for f in found])

    def find(self, text, place="", recording=""):
        found = self.library.entries.search(self.library.ai, str(text)[:200], self._known(recording), zone=str(place).replace(" ", "_") or None)["matches"]
        why = {f"X{m['id']}": (m["why"], m["last"]) for m in found}
        kept = self._keep([{"id": f"X{m['id']}", "kind": "frame", "site": m["site"], "time": m["first"], "zone": m["zones"][0], "frame": m["frame"], "text": m["text"]} for m in found])
        return [{**{k: v for k, v in r.items() if k != "sees"}, "text": r["sees"], "last": why[r["id"]][1], "why": why[r["id"]][0]} for r in kept]

    def ai_usage(self):
        r = self.library.ai.usage.report(self.library.ai.settings.ai_calls_a_day)
        return {**{k: r[k] for k in ("limit", "used", "left")}, **{who: {k: r[who][k] for k in ("calls", "read", "written", "what")} for who in ("mine", "everyone")}}

    def alerts(self, recording="", level="", place=""):
        return self._keep([{**r, "known_error": KNOWN_WRONG.get((r["site"], r["zone"]))} for r in records(self.library.store, self._known(recording)) if r["kind"] == "alert" and level in ("", r["level"]) and self._there(r, place)])

    def second_looks(self, recording="", ended="", place=""):
        found = [{**r, "ended": "human" if "human was asked" in r["text"] else "harmless" if "harmless" in r["text"] else "real"} for r in checks(self.library.store, self._known(recording))]
        return self._keep([r for r in found if ended in ("", r["ended"]) and self._there(r, place)])

    def log(self, recording="", text="", place=""):
        return self._keep([{**r, "known_error": KNOWN_WRONG.get((r["site"], r["zone"]))} for r in records(self.library.store, self._known(recording)) if r["kind"] == "log" and str(text).lower() in r["text"].lower() and self._there(r, place)])

    def overview(self):
        all = self.library.overview()
        return {"frames": all["frames"], "recordings": len(all["recordings"]), "alerts": len(all["alerts"]), "second_looks": sum(all["cases"].values()), **all["cases"]}

    def results(self):
        return {k: v for k, v in self.library.results().items() if k != "pairs"}

    def control_room(self, site="", level=""):
        names = {s["id"]: s["name"] for s in night()["sites"]}
        wanted = str(site).lower()
        return [{"id": f"C{a['id']}", "site": names[a["site"]], "time": a["time"], "place": a["zone"], "level": a["level"], "status": a["status"], "drone": a["drone"], "text": a["text"], "sees": a["sees"],
                 "advice": a["advice"], "why_here": a["why"], "looks": [{"action": x["action"], "drone": x["drone"], "saw": x["seen"], "why": x["reason"]} for x in a["looks"]]} for a in queue({}) if wanted in names[a["site"]].lower() and level in ("", a["level"])]

    def control_sites(self):
        n = night()
        return [{"site": s["name"], "alerts": sum(a["site"] == s["id"] for a in n["alerts"]),
                 "drones": [{"drone": f'{s["name"]} {d["id"]}', "place": d["track"][-1][1], "battery": d["track"][-1][2]} for d in s["drones"]]} for s in n["sites"]]

    def _frames(self, frames) -> list[TryFrame]:
        try:
            checked = FRAMES.validate_python(frames)
        except ValidationError as e:
            raise ScriptError("; ".join(f"{'.'.join(map(str, x['loc']))}: {x['msg']}" for x in e.errors()[:3])) from None
        if not 1 <= len(checked) <= 12:
            raise ScriptError("Give 1 to 12 frames.")
        return checked

    def test_agent(self, frames):
        r = self.test(self._frames(frames))
        return {"alerts": [{k: a[k] for k in ("time", "zone", "level", "text", "advice")} for a in r["alerts"]], "log": [{k: e[k] for k in ("time", "zone", "text")} for e in r["events"]],
                "second_looks": [{k: x[k] for k in ("frame", "action", "reason", "before", "after", "seen")} for x in r["looks"]]}

    # --- move the screen ---

    def _go(self, name: str, *parts: str) -> str:
        to = "#/" + "/".join(quote(p, safe="") for p in parts if p)
        self.actions = [{"name": name, "to": to}]  # one screen, so the last one counts
        return "done"

    def open_page(self, page):
        if page not in PAGES:
            raise ScriptError(f"Pages: {', '.join(PAGES)}")
        return self._go(f"Opened {PAGES[page]}", page)

    def show_search(self, text="", type="", place="", recording="", start="", end=""):
        self._known(recording)
        asked = {"text": str(text)[:200], "type": type, "zone": str(place).replace(" ", "_"), "source": recording, "start": start, "end": end}
        return self._go("Opened Search", "search", urlencode({k: v for k, v in asked.items() if v}))

    def open_recording(self, recording, frame=""):
        title = self._one(recording)["title"]
        return self._go(f"Opened {title}", "watch", recording, str(frame))

    def start_live(self, recording="patrol"):
        title = PATROL["title"] if recording == "patrol" else self._one(recording)["title"]
        return self._go(f"Started live: {title}", "live", recording)

    def show_test(self, frames):
        return self._go("Ran a test", "try", json.dumps([f.model_dump(exclude={"altitude"}) for f in self._frames(frames)]))

    def proof(self, records):
        self.proven = [r["id"] for r in records if isinstance(r, dict) and r.get("id") in self.seen][:12]
        return "done"


def _said(question: str) -> str:
    return json.dumps(question, ensure_ascii=False).replace("<", "\\u003c")


def chat(library: Library, ai: AI, test, question: str, history: list[dict], at: str) -> dict:
    """Up to four rounds: write a program, run it, answer from the result. Without AI, the plain search answers."""
    desk, ran, told = Desk(library, test), [], ""
    earlier = f"Earlier in this conversation:\n{_said(json.dumps(history, ensure_ascii=False))}\n" if history else ""
    for turn in range(ROUNDS):
        reply = ai.ask(CHAT, f"{earlier}The visitor is on the page {_said(at)} and asks: {_said(question)}{told}", Step, quick=True, what="chat")
        if not reply:
            break
        step, by = reply
        if step.code.strip():
            out, worked = desk.run(step.code)
            ran.append({"code": step.code.strip(), "worked": worked, "result": out[:600]})
            if not (step.done and step.answer and worked) or desk.read:  # facts are told only after the result was seen
                last = " This was the last program, so answer now." if turn == ROUNDS - 2 else ""
                told += f"\nYour program {turn + 1}:\n{_said(step.code)}\nIt returned:\n<data>\n{out.replace('<', chr(92) + 'u003c')}\n</data>{last}"
                continue
        if step.answer.strip():
            return {"answer": plain(step.answer), "records": desk.records(step.used), "actions": desk.actions, "programs": ran, "by": by}
    else:
        return {"answer": "I could not work that out. Please say it in another way.", "records": [], "actions": [], "programs": ran, "by": "search"}
    return {**without_ai(library, desk, question), "programs": ran}


WORDS = {"dashboard": "dashboard|overview", "control": "control( room)?|all sites", "live": "live|patrol", "watch": "replay|recordings?", "search": "search", "try": "try|test", "profile": "profile|(ai )?usage", "home": "story|home"}


def without_ai(library: Library, desk: Desk, question: str) -> dict:
    """Simple orders are followed and simple questions are answered, so that the chat also works when no AI is there."""
    low = question.lower().strip(" .!?")
    if m := re.match(r"(?:please )?(?:search|find|look) (?:for )?(.+)", low):
        desk.show_search(text=m[1])
        return {"answer": f"Here is what fits \"{m[1]}\".", "records": [], "actions": desk.actions, "by": "search"}
    if re.match(r"(please )?(open|go to|start|show( me)?|take me to|run)\b", low):
        for page, names in WORDS.items():
            if re.search(rf"\b({names})\b( page)?$", low):
                desk.start_live() if page == "live" else desk.open_page(page)
                return {"answer": f"{desk.actions[0]['name']}.", "records": [], "actions": desk.actions, "by": "search"}
    return {**answer(library.store, AI(library.ai.settings, []), question), "actions": []}
