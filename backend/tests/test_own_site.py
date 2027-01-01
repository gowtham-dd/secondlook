"""The visitor sets rules and a risk for each area. The agent has to obey them, and nobody can switch off the dangers."""

import pytest
from fastapi.testclient import TestClient

from secondlook.ai import AI, Settings
from secondlook.api import create_app


@pytest.fixture
def client():
    return TestClient(create_app(AI(Settings(_env_file=None), services=[])))


def run(client, who="A person", times=("02:00",), clear=True, closer="real", night=(22, 6), **rules):
    area = {"id": "north_field", "people": "allowed", "vehicles": "allowed", "linger": 0, "risk": "high", **rules}
    answer = client.post("/api/try", json={"quick": True, "site": {"areas": [area], "night_from": night[0], "night_to": night[1]},
                                           "frames": [{"time": t, "zone": "north_field", "description": who, "clear": clear, "closer": closer} for t in times]})
    assert answer.status_code == 200, answer.text
    return answer.json()


def alerts(report):
    return [(a["rule"], a["level"]) for a in report["alerts"]]


@pytest.mark.parametrize("people, time, expected", [("allowed", "02:00", []), ("night", "14:00", []), ("night", "02:00", [("restricted", "high")]), ("never", "14:00", [("restricted", "high")])])
def test_people_are_reported_only_when_the_owner_forbids_them(client, people, time, expected):
    assert alerts(run(client, times=(time,), people=people)) == expected


@pytest.mark.parametrize("vehicles, time, expected", [("allowed", "02:00", []), ("night", "02:00", [("vehicle_night", "high")]), ("night", "14:00", []), ("never", "14:00", [("vehicle_banned", "high")])])
def test_vehicles_have_a_rule_of_their_own(client, vehicles, time, expected):
    assert alerts(run(client, "A white truck", (time,), vehicles=vehicles)) == expected


@pytest.mark.parametrize("risk, expected", [("low", []), ("medium", [("restricted", "medium")]), ("high", [("restricted", "high")]), ("critical", [("restricted", "critical")])])
def test_the_risk_of_the_area_is_the_level_of_the_alert(client, risk, expected):
    report = run(client, people="never", risk=risk)
    assert alerts(report) == expected and report["events"], "it is always written in the log"


def test_staying_too_long_follows_the_chosen_minutes(client):
    assert alerts(run(client, times=("02:00", "02:01"), linger=300)) == []
    assert alerts(run(client, times=("02:00", "02:02", "02:05"), linger=300)) == [("loitering", "high")]
    assert alerts(run(client, times=("02:00", "02:02", "02:05"))) == []


@pytest.mark.parametrize("who, rule", [("Smoke between the plants", "fire"), ("A man with a gun", "weapon")])
def test_a_danger_is_reported_even_where_everything_is_allowed(client, who, rule):
    assert (rule, "critical") in alerts(run(client, who, risk="low"))


def test_the_owner_says_when_the_night_is(client):
    assert alerts(run(client, times=("20:00",), people="night")) == []
    assert alerts(run(client, times=("20:00",), people="night", night=(19, 7))) == [("restricted", "high")]
    assert alerts(run(client, times=("02:00",), people="night", night=(1, 5))) == [("restricted", "high")]


def test_an_unclear_sighting_is_checked_before_the_alert_and_in_a_critical_area_after_it(client):
    shadow = run(client, "Maybe a person", clear=False, closer="harmless", people="never")
    assert alerts(shadow) == [] and [x["action"] for x in shadow["looks"]][0] == "zoom"
    first = run(client, "Maybe a person", clear=False, closer="harmless", people="never", risk="critical")
    assert [(a["level"], a["status"]) for a in first["alerts"]] == [("critical", "stood down")]
    assert run(client, "Maybe a person", clear=False, people="never", risk="critical")["alerts"][0]["status"] == "confirmed"


def test_a_place_that_is_not_on_the_site_is_refused(client):
    area = {"id": "pond", "people": "never", "vehicles": "never", "risk": "high"}
    assert client.post("/api/try", json={"site": {"areas": [area]}, "frames": [{"time": "02:00", "zone": "fence", "description": "A person"}]}).status_code == 422
    assert client.post("/api/try", json={"frames": [{"time": "02:00", "zone": "pond", "description": "A person"}]}).status_code == 422
    assert client.post("/api/try", json={"site": {"areas": [{**area, "id": "<b>"}]}, "frames": [{"time": "02:00", "zone": "pond", "description": "A person"}]}).status_code == 422
