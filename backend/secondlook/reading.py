"""Reads objects and activity from the text description of a frame."""

import re
from dataclasses import dataclass

COLOURS = "black|white|blue|red|green|grey|gray|silver|yellow|orange|brown|dark"
VEHICLES = {"f150": "truck", "f-150": "truck", "truck": "truck", "pickup": "truck", "van": "van", "lorry": "truck", "car": "car", "sedan": "car", "suv": "car", "motorcycle": "motorcycle", "motorbike": "motorcycle"}
MAKES = "ford|toyota|tata|honda|mahindra"
DANGERS = {"fire": r"\b(fire|flames?|smoke)\b", "weapon": r"\b(gun|knife|weapon)\b", "break_in": r"\b(breaking in|forcing (the|a) (door|window|gate)|smash\w*)\b"}


@dataclass(frozen=True)
class Seen:
    type: str          # person, truck, van, car, motorcycle, fire, weapon, break_in
    name: str          # as written in the log
    lying: bool = False


def read(text: str) -> list[Seen]:
    low = re.sub(r"\b(no|not a|without)\s+(\w+\s)?\w+", " ", text.lower())  # "no person" is not a person
    found = [Seen(kind, {"fire": "Smoke or fire", "weapon": "Weapon", "break_in": "Break-in"}[kind]) for kind, words in DANGERS.items() if re.search(words, low)]
    vehicle = re.compile(rf"(?:\b(?P<colour>{COLOURS})\s+)?(?:\b(?P<make>{MAKES})\s+)?\b(?P<model>{'|'.join(map(re.escape, VEHICLES))})\b")
    for m in vehicle.finditer(low):
        model = {"f150": "F150", "f-150": "F150"}.get(m["model"], m["model"])
        words = [w for w in (m["colour"], m["make"] and m["make"].capitalize(), model) if w]
        found.append(Seen(VEHICLES[m["model"]], " ".join(words)[0].upper() + " ".join(words)[1:]))
    if re.search(r"\b(person|people|man|woman|guy|boy|girl|someone|figure|intruder)\b", low):
        clothes = re.search(rf"\b(?:person|man|woman|figure) in (?:a )?((?:{COLOURS})\s\w+)", low)
        found.append(Seen("person", f"Person in {clothes[1]}" if clothes else "Person", bool(re.search(r"\b(lying|on the ground|collapsed)\b", low))))
    return found
