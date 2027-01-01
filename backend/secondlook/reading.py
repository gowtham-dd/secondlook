"""Reads objects and activity from the text description of a frame."""

import re
from difflib import get_close_matches
from dataclasses import dataclass

COLOURS = "black|white|blue|red|green|grey|gray|silver|yellow|orange|brown|dark"
VEHICLES = {"f150": "truck", "f-150": "truck", "truck": "truck", "pickup": "truck", "van": "van", "lorry": "truck", "car": "car", "sedan": "car", "suv": "car", "motorcycle": "motorcycle",
            "motorbike": "motorcycle", "scooter": "motorcycle", "bike": "motorcycle", "bus": "van", "minivan": "van", "ambulance": "van", "jeep": "car", "taxi": "car",
            "tractor": "truck", "vehicle": "car"}
MAKES = "ford|toyota|tata|honda|mahindra"
NUMBERS = {"two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "fifteen": 15, "twenty": 20, "couple of": 2, "dozen": 12}
DANGERS = {
    "hazard": r"\b(flood(s|ed|ing)?\b(?! ?lights?)|leak(s|ed|ing|age)?|spill(s|ed|ing)?|spilt|sparks|sparking)\b",
    "fire": r"\b(fire|flames?|smoke|burning|blaze|explosion)\b",
    "weapon": r"\b(guns?|pistols?|rifles?|shotguns?|firearms?|knife|knives|machetes?|weapons?|armed)\b",
    "break_in": r"\b((breaks?|breaking|broke)[ -]in(to)?|break-in|smash\w*|burglar\w*|prying|(forc(es?|ing|ed)|break(s|ing)?|cut(s|ting)?) (open |through )?(the |a )?(door|window|gate|fence|lock|chain)"
                r"|climb(s|ing|ed)? (over |up )?(the |a )?(fence|wall|gate))\b"}
NOT_DANGER = (r"\b(fire|smoke)[ -](extinguishers?|exits?|alarms?|hydrants?|escapes?|stations?|doors?|drills?|detectors?|free)\b|\bno smoking\b|\bfire ?wood\b|\b(nail|glue|spray|heat|water) guns?\b"
              r"|\bguard dogs?\b")
PEOPLE = {"security guard": "security (?:guards?|officers?|staff)|guards?|watchm[ae]n", "man": "men|man|guys?|boys?|gentlem[ae]n", "woman": "wom[ae]n|girls?|lad(?:y|ies)", "child": "child(?:ren)?|kids?",
          "person": "persons?|people|someone|somebody|figures?|intruders?|thie(?:f|ves)|burglars?|robbers?|workers?|drivers?|strangers?|trespassers?|visitors?|pedestrians?|individuals?|employees?|teenagers?"}
PLURAL = {"security guard": "security guards", "man": "men", "woman": "women", "child": "children", "person": "people"}
# "no person", "not any person here", "no trucks or people": everything up to the end of that part of the sentence
DENIED = r"\b(no|not|without|never|nobody|nothing|isn't|aren't)\b.*?(?=[,.;:!?]|\bbut\b|\band (?:a|an|one|two|\d+)\b|$)"
COUNT = rf"(?:(?<!gate )(?<!zone )(?<!door )(?<!area )(?<!dock )\b(?P<n>\d{{1,3}}|{'|'.join(NUMBERS)})\+?\s+(?:(?!an?\b|the\b)[a-z-]+\s+){{0,2}}?)?"
CLOTHES = r"clothing|clothes|jackets?|shirts?|t-shirts?|coats?|hood(?:ie|y)s?|suits?|uniforms?|vests?|caps?|hats?|helmets?|dress(?:es)?|masks?|jeans|pants|trousers|sweaters?|tops?|saree|kurta"
# Frames that really show nothing of interest. Any other text that gives no object is passed to a human
QUIET = r"\b(empty|clear|quiet|calm|normal|usual|closed|nobody|nothing|no one|dogs?|cats?|birds?|cows?|animals?|shadows?|trees?|bush(es)?|leaves|rain(ing)?|fog|wind(y)?|sunny|extinguishers?|signs?)\b"
COMMON = ["person", "people", "woman", "intruder", "truck", "vehicle", "motorcycle", "smoke"]  # words worth recognising with a typing mistake
PLATE = r"\b(?!F-?150)([A-Z]{2,3}[ -]?\d{1,4}(?:[ -]?[A-Z]{1,3}[ -]?\d{1,4})?)\b"


@dataclass(frozen=True)
class Seen:
    type: str          # person, truck, van, car, motorcycle, fire, weapon, break_in, crowd
    name: str          # as written in the log
    lying: bool = False
    count: int = 1
    still: bool = False  # parked, so it never left
    guard: bool = False  # looks like security, which is never proof


def _spelled(word: re.Match) -> str:
    """"persn" is person. Only for the few words that matter, and with the same first letter, so that "struck" is not a truck."""
    near = get_close_matches(word[0], COMMON, 1, 0.85)
    return near[0] if near and near[0][0] == word[0][0] and len(word[0]) <= len(near[0]) else word[0]


def unread(text: str) -> bool:
    """Whether the text says something that was not understood. It must not be lost in silence."""
    return not read(text) and not re.search(QUIET, text.lower()) and not re.search(DENIED, text.lower()) and not re.search(NOT_DANGER, text.lower())


def read(text: str) -> list[Seen]:
    low = re.sub(r"\b[a-z]{4,}\b", _spelled, re.sub(r"\bfire (truck|engine)", "truck", text.lower()))
    low = re.sub(DENIED, " ", re.sub(NOT_DANGER, " ", low))
    found = [Seen(kind, {"fire": "Smoke or fire", "weapon": "Weapon", "break_in": "Break-in", "hazard": "Leak, flood or sparks"}[kind]) for kind, words in DANGERS.items() if re.search(words, low)]
    return found + _vehicles(low, text) + _people(low)


def _number(m: re.Match, plural: bool) -> int:
    """How many. "2 door car" is one car, so a number counts only before a plural."""
    return max(1, int(NUMBERS.get(m["n"], 0) or m["n"])) if plural and m["n"] else 2 if plural else 1


def _vehicles(low: str, text: str) -> list[Seen]:
    found, plates = [], re.findall(PLATE, text)
    pattern = rf"{COUNT}(?:\b(?P<colour>{COLOURS})\s+)?(?:\b(?P<make>{MAKES})\s+)?\b(?P<model>{'|'.join(map(re.escape, VEHICLES))})(?P<s>s|es)?\b"
    for m in re.finditer(pattern, low):
        n = _number(m, bool(m["s"]))
        model = {"f150": "F150", "f-150": "F150"}.get(m["model"], m["model"]) + (m["s"] or "")
        name = " ".join(w for w in (str(n) if n > 1 else "", m["colour"], m["make"] and m["make"].capitalize(), model) if w)
        name = name[0].upper() + name[1:] + (f" ({plates[0]})" if len(plates) == 1 and n == 1 else "")
        found.append(Seen(VEHICLES[m["model"]], name, count=n, still=bool(re.search(r"\b(parked|standing|still)\b", low))))
    return found


def _people(low: str) -> list[Seen]:
    lying, groups = bool(re.search(r"\b(lying|on the ground|collapsed|unconscious)\b", low)), {}
    for kind, words in PEOPLE.items():
        for m in re.finditer(rf"{COUNT}\b(?P<who>{words})\b(?: in (?:a )?(?P<wear>(?:{COLOURS})(?:\s(?:{CLOTHES})\b)?))?", low):
            plural = m["who"].endswith("s") or m["who"] in ("people", "watchmen", "men", "women", "children", "gentlemen", "thieves", "ladies")
            groups[kind, m["wear"]] = groups.get((kind, m["wear"]), 0) + _number(m, plural)
    crowd = re.search(r"\bcrowd\b", low)
    if crowd and sum(groups.values()) <= 2:  # a crowd without a number
        return [Seen("crowd", "Crowd of people", count=12)]
    return [Seen("person", (f"{n} {PLURAL[kind]}" if n > 1 else kind.capitalize()) + (f" in {wear}" if wear else ""), lying, n, guard=kind == "security guard") for (kind, wear), n in groups.items()]


def may_be_same(a: str, b: str) -> bool:
    """Whether two descriptions can be the same person, people or vehicle. "Person" can be "Man in dark clothing", "Man" cannot be "Woman"."""
    if a == b:
        return True
    (who_a, _, wear_a), (who_b, _, wear_b) = a.partition(" in "), b.partition(" in ")
    who_a, who_b = re.sub(r"^\d+ \w+", "Group", who_a), re.sub(r"^\d+ \w+", "Group", who_b)
    plain_a, plain_b = re.sub(r" \(.*\)$", "", who_a), re.sub(r" \(.*\)$", "", who_b)
    if plain_a != who_a and plain_b != who_b and who_a != who_b:
        return False  # two different number plates
    same_who = plain_a == plain_b or "Person" in (plain_a, plain_b) and {plain_a, plain_b} <= {"Person", "Man", "Woman", "Child"}
    return same_who and (not wear_a or not wear_b or wear_a.startswith(wear_b) or wear_b.startswith(wear_a))
