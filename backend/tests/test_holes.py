"""Holes that an independent review found in version 1. Each stays closed."""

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
def test_plain_sentences_are_read_correctly(text, kinds):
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
