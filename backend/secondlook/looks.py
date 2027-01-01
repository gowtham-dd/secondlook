"""What people wear and which colour vehicles have, and whether that is what somebody searches for.

A colour always belongs to its thing: "blue shirt" never finds a blue truck. No AI is used here.
"""

import re
from dataclasses import dataclass, field

from .reading import MAKES

COLOURS = {"navy": "blue", "gray": "grey", "silver": "grey", "maroon": "red", "burgundy": "red", "violet": "purple", "tan": "beige", "khaki": "beige", "cream": "beige", "golden": "yellow",
           **{c: c for c in ("black", "white", "blue", "red", "green", "grey", "yellow", "orange", "brown", "beige", "pink", "purple", "dark")}}
CLOTHES = {"shirt": ("top", "shirt"), "tshirt": ("top", "shirt"), "t-shirt": ("top", "shirt"), "tee": ("top", "shirt"), "blouse": ("top", "shirt"), "polo": ("top", "shirt"), "jersey": ("top", "shirt"), "jacket": ("top", "jacket"), "coat": ("top", "jacket"),
           "hoodie": ("top", "jacket"), "sweater": ("top", "jacket"), "pullover": ("top", "jacket"), "dress": ("top", "dress"), "vest": ("top", "vest"), "top": ("top", ""), "trousers": ("bottom", "trousers"), "pants": ("bottom", "trousers"), "jeans": ("bottom", "trousers"),
           "shorts": ("bottom", "shorts"), "skirt": ("bottom", "skirt"), "clothes": ("", ""), "clothing": ("", ""), "outfit": ("", ""), "uniform": ("", "")}
PEOPLE = set("guy man men woman women lady girl boy kid child children person people someone somebody pedestrian worker visitor".split())
VEHICLES = {"car": {"car", "suv"}, "sedan": {"car"}, "suv": {"suv"}, "pickup": {"pickup"}, "f150": {"pickup", "truck"}, "f-150": {"pickup", "truck"}, "truck": {"truck", "pickup", "trailer"}, "lorry": {"truck"}, "van": {"van"}, "minivan": {"van"}, "bus": {"bus", "van"},
            "trailer": {"trailer"}, "motorcycle": {"motorcycle"}, "motorbike": {"motorcycle"}, "vehicle": {"car", "suv", "pickup", "truck", "van", "bus", "trailer", "motorcycle"}}
ANY = VEHICLES["vehicle"]


@dataclass
class Wanted:
    person: bool = False
    vehicle: set[str] = field(default_factory=set)  # the kinds that fit
    colour: str = ""  # of the vehicle
    wear: list[tuple[str, str, str]] = field(default_factory=list)  # (top, bottom or "", piece or "", colour or "")
    used: set[str] = field(default_factory=set)  # the words that were understood

    @property
    def exact(self) -> bool:
        """Whether it names a colour or a piece of clothing, so that the stored facts can decide."""
        return bool(self.colour or self.wear)


def single(word: str) -> str:
    known = CLOTHES.keys() | VEHICLES.keys() | PEOPLE
    return word if word in known else next((w for w in (word[:-1], word[:-2]) if word.endswith("s") and w in known), word)


def wanted(text: str) -> Wanted:
    """Reads "blue shirt guy", "man in a red jacket and black trousers" or "white pickup"."""
    w, colour, said = Wanted(), "", ""
    for raw in re.findall(r"[a-z0-9][a-z0-9-]*", text.lower().replace("t shirt", "tshirt")):
        word = single(raw)
        if word in COLOURS:
            colour, said = COLOURS[word], raw
            continue
        if word in CLOTHES:
            w.wear.append((*CLOTHES[word], colour))
        elif word in VEHICLES:
            w.vehicle, w.colour = VEHICLES[word], colour or w.colour
        elif word in PEOPLE:
            w.person = True
            w.used.add(raw)
            continue  # "blue guy" and "guy in blue": the colour waits for its piece of clothing
        else:
            if re.fullmatch(MAKES, word) and colour:
                w.vehicle, w.colour = w.vehicle or ANY, colour  # "blue Ford"
                w.used.add(said)
                colour = ""
            continue
        w.used |= {raw, said} - {""}
        colour = said = ""
    if colour and not w.wear and (w.person or re.search(rf"\b(in|wearing|dressed)( [a-z]+)? {said}\b", text.lower())):
        w.wear.append(("", "", colour))
        w.used.add(said)
    w.person = w.person or bool(w.wear)
    return w


def from_name(type: str, name: str) -> dict:
    """The facts of something that is only known by its name, such as "Man in black jacket" or "Blue Ford F150"."""
    w, out = wanted(name), {"real": True}
    if type != "person":
        return {**out, "vehicle": type, "colour": w.colour}
    for part, piece, colour in w.wear:
        for p in [part] if part else ["top", "bottom"]:
            out.setdefault(p, piece)
            out.setdefault(f"{p}_colour", colour)
    return out


def fits(w: Wanted, type: str, looks: dict) -> bool:
    """Whether a person or vehicle has everything that is wanted. What is not known does not fit."""
    if w.vehicle and not w.person:
        kind = looks.get("vehicle", "")
        return type != "person" and (kind if kind not in ("", "unclear") else type) in w.vehicle and w.colour in ("", looks.get("colour"))
    if type != "person":
        return False

    def worn(part: str, piece: str, colour: str) -> bool:
        has, has_colour = looks.get(part, ""), looks.get(f"{part}_colour", "")
        return (not colour or colour == has_colour) and (not piece or piece == has or bool(colour) and has in ("", "unclear")) and bool(colour or piece)

    return all(any(worn(p, piece, colour) for p in ([part] if part else ["top", "bottom"])) for part, piece, colour in w.wear)


def says(type: str, looks: dict) -> str:
    """The facts as a short text: "Person in a blue shirt and black trousers, with a backpack"."""
    def known(part: str) -> str:
        colour, piece = looks.get(f"{part}_colour", "unclear"), looks.get(part, "unclear")
        plain = {"top": "top", "bottom": "trousers"}[part]
        return "" if colour in ("", "unclear") and piece in ("", "unclear") else " ".join(x for x in ("" if colour == "unclear" else colour, plain if piece in ("", "unclear") else piece) if x)

    if type != "person":
        kind = looks.get("vehicle", "")
        kind = {"suv": "SUV", "pickup": "pickup truck"}.get(kind, kind if kind not in ("", "unclear") else type)
        colour = looks.get("colour", "")
        return f"{colour} {kind}".capitalize().replace("suv", "SUV") if colour not in ("", "unclear") else kind[0].upper() + kind[1:]
    clothes = " and ".join(filter(None, (known("top"), known("bottom"))))
    with_ = f", with {looks['carries'].lower()}" if looks.get("carries") else ""
    return (f"Person in {clothes}" if clothes else "Person, clothes not clear") + with_
