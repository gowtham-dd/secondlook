"""Holes that an independent review found in version 1. Each stays closed."""

import json
from datetime import datetime

import pytest

from secondlook.agent import Agent, Frame, Look, Sighting
from secondlook.ai import AI
from secondlook.analyst import NOTHING, answer
from secondlook.library import Library
from secondlook.reading import Seen, read
from secondlook.store import Store


def run(*frames):
    """Each frame: time, place, text, and how sure a closer look is if the first view is unclear."""
    agent = Agent(store := Store())
    for i, (time, zone, text, *closer) in enumerate(frames):
        looks = {k: Look("", closer[0], 120) for k in ("zoom", "fly_closer")} if closer else {}
        agent.process(Frame(str(i), datetime.fromisoformat(f"2027-01-02T{time}"), zone, text, 0.6 if closer else 0.95, 30 if closer else 90, looks=looks))
    return store


def alerts(store):
    return [r["text"] for r in store.rows("SELECT text FROM alerts ORDER BY id")]


def log(store):
    return [r["text"] for r in store.rows("SELECT text FROM events ORDER BY id")]


@pytest.mark.parametrize("minute", ["01", "05"])
def test_a_shadow_never_hides_a_later_intruder(minute):
    assert alerts(run(("12:00", "fence", "A person", 0.02), (f"12:{minute}", "fence", "A person"))) == [f"Person in restricted area at fence, 12:{minute}."]


def test_an_unclear_sighting_is_checked_again_after_the_verdict_is_old():
    store = run(("12:00", "fence", "A person", 0.02), ("12:05", "fence", "A person", 0.97))
    assert alerts(store) == ["Person in restricted area at fence, 12:05."]


def test_a_clear_view_settles_what_a_human_was_asked():
    assert alerts(run(("12:00", "fence", "A person", 0.5), ("12:01", "fence", "A person"))) == ["Person in restricted area at fence, 12:01."]


@pytest.mark.parametrize("text, kinds", [
    ("Thief cutting the fence", {"break_in", "person"}), ("A burglar climbing the wall", {"break_in", "person"}), ("A worker in a hi-vis vest", {"person"}), ("Child", {"person"}),
    ("Man holding a rifle", {"weapon", "person"}), ("A person breaks in through the door", {"break_in", "person"}), ("Fire truck parked", {"truck"}), ("No truck, but a man at the gate", {"person"}),
    ("No sign of a person", set()), ("No trucks or people", set()), ("there is not any person here", set()), ("Fire extinguisher on the wall", set()), ("Smoke-free zone sign", set()), ("A dog", set())])
def testplain_sentences_are_read_correctly(text, kinds):
    assert {s.type for s in read(text)} == kinds


@pytest.mark.parametrize("text, name, count", [("15 people at the gate", "15 people", 15), ("Two white vans", "2 white vans", 2), ("Three trucks parked", "3 trucks", 3), ("a 2 door car", "Car", 1),
                                               ("At gate 2 people wait", "2 people", 2)])
def test_numbers_are_read(text, name, count):
    assert [(s.name, s.count) for s in read(text)] == [(name, count)]


def test_a_written_group_raises_the_group_alert():
    assert alerts(run(("12:00", "main_gate", "15 people at the gate"))) == ["Group of 12 or more people at main gate, 12:00."]


def test_different_people_do_not_add_up_to_loitering_but_the_same_person_does():
    assert alerts(run(("23:00", "main_gate", "Man at the gate"), ("23:05", "main_gate", "Woman at the gate"))) == []
    assert alerts(run(("23:00", "main_gate", "Person"), ("23:02", "main_gate", "Empty gate"), ("23:04", "main_gate", "Person"))) == []
    assert alerts(run(("23:00", "main_gate", "Person in dark clothing"), ("23:03", "main_gate", "Person"))) == ["Person loitering at main gate, 23:03."]


def test_a_parked_truck_is_one_visit_and_plates_tell_trucks_apart():
    assert log(run(("09:00", "garage", "Blue Ford F150 drives in"), ("09:30", "garage", "Blue Ford F150 parked"), ("10:00", "garage", "Blue Ford F150 parked"))) == ["Blue Ford F150 spotted at garage, 09:00."]
    seen = log(run(("09:00", "garage", "Ford F150, plate ABC123"), ("11:00", "garage", "Ford F150, plate XYZ999"), ("13:00", "garage", "Ford F150, plate ABC123")))
    assert seen[1] == "Ford F150 (XYZ999) spotted at garage, 11:00." and seen[2].endswith("Same number plate: 2 visits today (09:00, 13:00).")


@pytest.fixture(scope="module")
def library():
    return Library(AI(services=[]))


@pytest.mark.parametrize("question, expected", [
    ("Was there a red truck?", NOTHING), ("Was there a blue truck?", "Blue Ford F150 spotted at garage, 09:10."), ("What happened at 12:00?", "Blue Ford F150 spotted at garage, 12:00."),
    ("Anything between 9am and 10am?", "Blue Ford F150 spotted at garage, 09:10."), ("Any weapons?", NOTHING), ("Any loitering?", "Person loitering at main gate, 00:01."),
    ("What objects were in the video?", "Seen: people"), ("Who was there before noon?", "2 people")])
def test_questions_without_ai_keep_their_details(library, question, expected):
    found = answer(library.store, library.ai, question)["answer"]
    assert expected in found, found


def test_video_reports_nothing_without_a_zoom_even_if_it_looks_clear():
    vent = Sighting(Seen("person", "Person 1"), 0.9, 33, "fence", (0, 0, 1, 1), {"zoom": Look("Gemini sees a roof vent", 0.03, 60)}, 3, 0.78)
    agent = Agent(store := Store())
    agent.process(Frame("v", datetime(2027, 1, 2, 12), "fence", "", second=3, recorded=True, sightings=[vent]))
    assert store.rows("SELECT action FROM looks ORDER BY id")[0]["action"] == "zoom"
    assert {r["status"] for r in store.rows("SELECT status FROM alerts")} <= {"needs a human"}


def test_the_second_opinion_is_the_middle_of_three_answers():
    pytest.importorskip("cv2")
    from secondlook.video.opinion import Opinion, Pace, ask

    class Changing:
        said = iter([90, 5, 10])

        def ask(self, *_):
            return Opinion(what="a roof vent", person=next(self.said)), "Gemini"

    assert ask(Changing(), [b""], Pace(0))[0].person == 10


@pytest.mark.parametrize("text, kind", [("A persn near the fence", "person"), ("Blue truc at the gate", "truck"), ("Water leaking from a tank", "hazard"), ("Sparks from the transformer", "hazard"), ("A vehicle stops", "car")])
def test_typing_mistakes_and_leaks_are_understood(text, kind):
    assert kind in {s.type for s in read(text)}


@pytest.mark.parametrize("text", ["Struck by lightning", "Flood lights are on, all quiet", "A strange noise"])
def test_similar_words_are_not_mistaken(text):
    assert read(text) == []


def test_text_that_was_not_understood_goes_to_a_human():
    store = run(("02:00", "fence", "Ek aadmi fence ke paas"))
    assert alerts(store) == ["Something unusual at fence, please read the note, 02:00."] and store.rows("SELECT status FROM alerts")[0]["status"] == "needs a human"
    assert log(store) == ['Not understood at fence, 02:00: "Ek aadmi fence ke paas"']


@pytest.mark.parametrize("text", ["Empty gate", "All quiet", "A dog runs past", "No person here", "Fire extinguisher on the wall"])
def test_quiet_frames_bother_nobody(text):
    assert alerts(run(("02:00", "fence", text))) == []


def test_someone_back_at_the_gate_after_an_unwatched_gap_goes_to_a_human():
    gap = ("23:10", "main_gate", "A man in black at the gate"), ("23:40", "main_gate", "A man in black at the gate")
    assert alerts(run(*gap)) == ["Please check: possible person loitering at main gate, 23:40."]
    assert alerts(run(*gap, ("23:42", "main_gate", "A man in black at the gate"))) == ["Person loitering at main gate, 23:42."]
    assert alerts(run(gap[0], ("23:20", "main_gate", "Empty gate"), gap[1])) == []
    assert alerts(run(gap[0], ("23:40", "main_gate", "A woman in red at the gate"))) == []


def test_the_same_person_at_the_fence_is_one_alert_but_a_return_is_a_new_one():
    times = ["01:00", "01:15", "01:30", "02:00", "02:15"]
    assert len(alerts(run(*[(t, "fence", "A person at the fence") for t in times]))) == 1
    assert len(alerts(run(("01:00", "fence", "A person"), ("01:20", "fence", "Empty fence"), ("01:40", "fence", "A person")))) == 2


def test_a_guard_is_logged_but_others_and_weapons_still_alert():
    assert alerts(run(("02:00", "fence", "Security guard walking along the fence"))) == []
    assert "Looks like security" in log(run(("02:00", "fence", "Security guard walking along the fence")))[0]
    assert len(alerts(run(("02:00", "fence", "Security guard and a man at the fence")))) == 1
    assert alerts(run(("02:00", "fence", "Guard with a knife"))) == ["Possible weapon at fence, 02:00."]
    assert alerts(run(("02:00", "fence", "Guard on the ground"), ("02:01", "fence", "Guard on the ground"))) == ["Person on the ground at fence, 02:01."]


@pytest.mark.parametrize("text, name", [("A man in black at the gate", "Man in black"), ("A man in a blue jacket waits", "Man in blue jacket"), ("Woman in red walks", "Woman in red")])
def test_clothes_are_read_cleanly(text, name):
    assert read(text)[0].name == name


@pytest.mark.parametrize("question, expected", [("Which car came twice?", "F150"), ("Who entered the garage?", "F150"), ("Was there a false alarm at the fence?", "harmless, no alert")])
def test_owners_words_find_the_right_records(library, question, expected):
    assert expected in answer(library.store, library.ai, question)["answer"]


@pytest.mark.parametrize("text, expected", [("It came twice (E1, E2).", "It came twice."), ("Twice (likely the same, E1, E2).", "Twice (likely the same)."), ("A Blue Ford F150 came at 09:10.", "A Blue Ford F150 came at 09:10.")])
def test_record_ids_never_reach_the_owner(text, expected):
    from secondlook.analyst import plain
    assert plain(text) == expected


def test_the_live_patrol_decides_step_by_step():
    from secondlook.live import steps
    said = list(steps("patrol"))
    assert [a["text"] for a in said[-1]["alerts"]] == ["Blue Ford F150 after hours at garage, 22:20.", "Person loitering at main gate, 00:01.", "Smoke or fire at storage, 00:09.",
                                                       "Person in restricted area at fence, 00:12.", "Possible break-in at fence, 00:12."]
    assert said[8]["alerts"] == said[7]["alerts"] and len(said[9]["alerts"]) == 2  # nothing is told before it happens
    assert [(x["drone"], x["seconds"]) for s in said for x in s["looks"] if x["action"] == "fly_closer"] == [("D2", 28)]


def sighted(not_real: str) -> Store:
    """Clear at first look and in the zoom, like the one wrong alert on a roof."""
    person = Sighting(Seen("person", "Person 1"), 0.9, 33, "fence", (0, 0, 1, 1), {"zoom": Look("Gemini sees a person", 0.95, 60)}, 3, 0.78, not_real)
    Agent(store := Store()).process(Frame("v", datetime(2027, 1, 2, 12), "fence", "", second=3, recorded=True, sightings=[person]))
    return store


def test_what_two_checks_call_an_object_gives_no_alert_and_says_why():
    store = sighted("roof equipment")
    assert not store.rows("SELECT * FROM alerts") and store.rows("SELECT belief FROM detections")[0]["belief"] < 0.1
    last = store.rows("SELECT * FROM looks ORDER BY id")[-1]
    assert last["action"] == "compare" and last["step"] == 3 and "roof equipment" in last["seen"]


def test_a_person_that_nobody_doubts_still_gives_an_alert():
    assert [a["rule"] for a in sighted("").rows("SELECT rule FROM alerts")] == ["restricted"]


def test_one_answer_alone_never_takes_a_person_away():
    """Gemini called a person in a turquoise jacket "a pillar". The second question kept that person."""
    from secondlook.library import LOOKS, VIDEOS
    told = json.loads(LOOKS.read_text(encoding="utf-8"))
    gone = {(name, s["name"]) for name in told for f in json.loads((VIDEOS / f"{name}.json").read_text(encoding="utf-8"))["frames"] for s in f["sightings"] if s.get("not_real")}
    assert gone and all(not told[n][w]["real"] and told[n][w]["still"] <= 5 for n, w in gone)
    seen_by_eye = {("crowd_at_entrance", "Person 26"), *(("people_on_road", f"Person {i}") for i in (30, 59, 83, 89, 97)), *(("morning_drop_off", f"Car {i}") for i in (23, 67, 74))}
    assert not gone & seen_by_eye
