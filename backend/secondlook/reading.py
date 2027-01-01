"""Reads objects and activity from the text description of a frame."""

import re
from difflib import get_close_matches
from dataclasses import dataclass

COLOURS = "black|white|blue|red|green|grey|gray|silver|yellow|orange|brown|dark"
VEHICLES = {"f150": "truck", "f-150": "truck", "truck": "truck", "pickup": "truck", "van": "van", "lorry": "truck", "car": "car", "sedan": "car", "suv": "car", "motorcycle": "motorcycle",
            "motorbike": "motorcycle", "scooter": "motorcycle", "bike": "motorcycle", "bus": "van", "minivan": "van", "ambulance": "van", "jeep": "car", "taxi": "car",
            "tractor": "truck", "vehicle": "car", "forklift": "truck", "trailer": "truck", "hatchback": "car", "tesla": "car", "bmw": "car", "audi": "car", "mercedes": "car"}
MAKES = "ford|toyota|tata|honda|mahindra|hyundai|kia|nissan|suzuki|volkswagen|renault|chevrolet"
NUMBERS = {"two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "fifteen": 15, "twenty": 20, "couple of": 2, "dozen": 12}
WHO = r"(?:man|men|woman|women|person|people|workers?|drivers?|child|kid|boy|girl|guard|someone|somebody|pedestrian|visitor)"
DANGERS = {
    "hazard": r"\b(flood(s|ed|ing)?\b(?! ?lights?)|leak(s|ed|ing|age)?|spill(s|ed|ing)?|spilt|sparks|sparking)\b",
    "fire": r"\b(fire|flames?|smoke|burning|blaze|explosion|explod\w+)\b",
    "weapon": r"\b(guns?|pistols?|rifles?|shotguns?|firearms?|knife|knives|machetes?|weapons?|armed)\b",
    "violence": r"\b(fight(s|ing)?|fought|punch(es|ed|ing)?|kick(s|ed|ing) (a |the |another )?(man|woman|person|guard|worker|him|her)|attack(s|ed|ing)?|assault\w*|beat(s|ing)? (up )?(a|an|the|another|him|her)|stab(s|bed|bing)?|strangl\w+)\b",
    "injury": rf"\b(unconscious|injur(ed|y|ies)|bleeding|wounded|run over|face[ -]down|electrocuted|(has |was |been |just )?(hit|knocked down|struck) (a |an |the |by a )?(pedestrian|cyclist|{WHO}|car|truck|van)"
              rf"|{WHO}\b[^.;]{{0,40}}\b(not (moving|breathing|responding)|fell (off|from|down)|crushed|trapped))\b",
    "break_in": r"\b(crowbars?|bolt cutters?|pry(ing)?|pick(s|ing)? (the |a )?lock|(breaks?|breaking|broke)[ -]in(to)?|break-in|smash\w*|burglar\w*|prying|(forc(es?|ing|ed)|break(s|ing)?|cut(s|ting)?) (open |through )?(the |a )?(door|window|gate|fence|lock|chain)"
                r"|climb(s|ing|ed)? (over |up )?(the |a )?(fence|wall|gate))\b"}
SIGNS = {  # less urgent than a danger
    "damage": r"\b(holes? (\w+ )?in (the |a )?(fence|wall|roof|gate)|broken (window|lock|fence|gate|door|glass|chain)|(fence|lock|chain|gate|door|window) (is |was |has been )?(cut|broken|damaged|torn|bent|missing)|vandal\w*|graffiti)\b",
    "suspicious": r"\b(hid(es|ing)|crouch\w*|sneak\w*|star(es|ing)|lurk\w*|prowl\w*|suspicious\w*|ladder (is )?(leaning |standing |placed |propped )*(against|at|on) (the |a )?(fence|wall|gate)|(tries|trying|tests|testing|pulls|pulling) (on |at )?(the |every |each )?(car )?(doors?|handles?|door handles?)|(unknown|another|strange) drone)\b",
    "open": r"\b((gate|door|shutter) (is |was |has been |left |standing |wide |still |half )*open|unlocked)\b"}
NAMES = {"fire": "Smoke or fire", "weapon": "Weapon", "break_in": "Break-in", "hazard": "Leak, flood or sparks", "violence": "Fight or attack", "injury": "Injured person",
         "damage": "Damage", "suspicious": "Suspicious behaviour", "open": "Open gate or door"}
NOT_DANGER = (r"\b(fire|smoke)[ -](extinguishers?|exits?|alarms?|hydrants?|escapes?|stations?|doors?|drills?|detectors?|free)\b|\bno smoking\b|\bfire ?wood\b|\b(nail|glue|spray|heat|water) guns?\b"
              r"|\bguard dogs?\b|\b(fire|flames?|smoke|blaze) (is |was |are |has been |now |completely )+(out|gone|extinguished|put out)\b")
PEOPLE = {"security guard": "security (?:guards?|officers?|staff)|guards?|watchm[ae]n", "man": "men|man|guys?|boys?|gentlem[ae]n", "woman": "wom[ae]n|girls?|lad(?:y|ies)", "child": "child(?:ren)?|kids?",
          "person": "persons?|people|someone|somebody|figures?|intruders?|thie(?:f|ves)|burglars?|robbers?|workers?|drivers?|strangers?|trespassers?|visitors?|pedestrians?|individuals?|protest(?:e|o)rs?|cyclists?|couriers?|customers?|cleaners?|prowlers?|employees?|teenagers?"}
PLURAL = {"security guard": "security guards", "man": "men", "woman": "women", "child": "children", "person": "people"}
# "no person", "not any person here", "no trucks or people": everything up to the end of that part of the sentence
DENIED = r"\b(no|not|without|never|nobody|nothing|isn't|aren't)\b.*?(?=[,.;:!?]|\bbut\b|\band (?:a|an|one|two|\d+)\b|$)"
COUNT = rf"(?:(?<!gate )(?<!zone )(?<!door )(?<!area )(?<!dock )\b(?P<n>\d{{1,3}}|{'|'.join(NUMBERS)})\+?\s+(?:(?!an?\b|the\b)[a-z-]+\s+){{0,2}}?)?"
CLOTHES = r"clothing|clothes|jackets?|shirts?|t-shirts?|coats?|hood(?:ie|y)s?|suits?|uniforms?|vests?|caps?|hats?|helmets?|dress(?:es)?|masks?|jeans|pants|trousers|sweaters?|tops?|saree|kurta"
# Frames that really show nothing of interest. Any other text that gives no object is passed to a human
QUIET = r"\b(empty|clear|quiet|calm|normal|usual|closed|nobody|nothing|no one|dogs?|cats?|birds?|cows?|animals?|shadows?|trees?|bush(es)?|leaves|rain(ing)?|fog|wind(y)?|sunny|extinguishers?|signs?)\b"
# Words that add nothing to worry about. A calm note with any other word in it is still passed to a human
PLAIN = set("""a all along an and any are area around as at be been behind beside between both by car cars clear day door doors down during everything few for from garage gate good ground has have here hour in inside is it its just light lights
main morning near nearby night no normal of off ok okay on only operation operations or other otherwise out over past patrol place quiet road round runs running seen side site so sleeping sits some still storage street that the there this through to
today under up usual very view walks walking warehouse was weather well were while with working yard yards zone fence fences shed wall white steam heating vent vents vehicle vehicles truck trucks person people sign visible anyone anything activity moving movement
one two three small big large black brown grey everywhere outside parking lot evening afternoon noon tonight now again sitting flying barking playing grass sky cloudy cloud clouds dark pole poles slowly calmly fine dry wet snow snowing heavy about across""".split())
COMMON = ["person", "people", "woman", "intruder", "truck", "vehicle", "motorcycle", "smoke"]  # words worth recognising with a typing mistake
PLATE = r"\b(?!F-?150)([A-Z]{2,3}[ -]?\d{1,4}(?:[ -]?[A-Z]{1,3}[ -]?\d{1,4})?)\b"


@dataclass(frozen=True)
class Seen:
    type: str          # person, truck, van, car, motorcycle, crowd, unread, or one of NAMES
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
    if read(text):
        return False
    low = text.lower()
    left = re.sub(DENIED, " ", re.sub(QUIET, " ", re.sub(NOT_DANGER, " ", low)))
    calm = left != low
    return not calm or any(w not in PLAIN for w in re.findall(r"[^\W\d_]{3,}", left))


def read(text: str) -> list[Seen]:
    low = re.sub(r"\b[a-z]{4,}\b", _spelled, re.sub(r"\bfire (truck|engine)", "truck", text.lower()))
    low = re.sub(NOT_DANGER, " ", low)
    still = re.findall(rf"\b{WHO}\b[^.;]{{0,40}}\bnot (?:moving|breathing|responding)\b", low)  # here "not" is the danger itself
    low = re.sub(DENIED, _denied, low)
    found = [Seen(kind, NAMES[kind]) for kind, words in DANGERS.items() if re.search(words, low) or kind == "injury" and still]
    found += [Seen(kind, NAMES[kind]) for kind, words in SIGNS.items() if re.search(words, low) and not found]
    return found + _vehicles(low, text) + _people(low)


def _denied(part: re.Match) -> str:
    """"No fire" means no fire. "No alert needed for the man climbing over the fence" still has a man climbing over the fence."""
    told = re.search(rf"\bthe {WHO}\b.*", part[0])
    return " " + told[0] if told else " "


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
