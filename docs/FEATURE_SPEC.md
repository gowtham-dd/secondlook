# Feature spec

> Most systems analyse what the drone saw. SecondLook also decides where it should look next.

## The problem
A docked drone patrols a warehouse every day and records hours of video that nobody has time to watch. Automatic alerts help only if the owner trusts them. From 40 m up, a person is a few pixels tall, so a system has to guess. A wrong guess is either a false alarm or a missed intruder.

## The value to the owner
- **Fewer false alarms:** unclear sightings are checked before anyone is woken up.
- **Fast warnings:** clear or urgent dangers are reported at once.
- **A memory of the property:** the owner can ask what happened and see the frames that prove it.

## Three key requirements

**R1. Check before alerting.** When a sighting is unclear and would matter if true, the agent zooms in, or flies closer if that is not enough, then decides. In recorded video only zoom is possible.
*Done when:* an unclear person at the gate leads to a closer look, then to an alert or a logged reason for not alerting.

**R2. Remember across the whole video and across visits.** The agent follows people and vehicles over time and recognises likely returns.
*Done when:* it reports "Blue Ford F150 entered twice today" and lists both times. It says "likely the same" unless a number plate confirms it.

**R3. Answer with evidence.** Every frame is indexed by time, place and object. Every alert and answer links to its frames.
*Done when:* "show all truck events" and "what happened at the gate after midnight?" return the right frames, and a question without evidence gets "I have no record of that".

**R4. Lead several drones as one watch.** Drones share one memory. When a closer look is needed, the best placed drone that is allowed goes, and the reason is written down.
*Done when:* drone 1 has a low battery, drone 3 watches a fire, and drone 2 flies to the fence. Two drones that see the same person give one alert.

**R5. Show many sites to one guard.** One list for all sites, the most serious first. A guard can mark false alarms, which moves similar ones down.
*Done when:* two false alarms at one place fold the later ones away, and a critical alert stays on top whatever is marked.

## Where it fits
FlytBase already sends drones to alarms and offers AI that detects, counts and searches. SecondLook sits between the two: it decides whether one sighting deserves another look, a human or silence. It could run after any detector, and send only checked alerts to the guard's existing screen.

## Alert rules

| Rule | Condition | Level | If unclear |
|---|---|---|---|
| Fire or smoke | Seen anywhere | Critical | **Alert first**, then look closer |
| Leak, flood or sparks | Seen anywhere | Critical | **Alert first**, then look closer |
| Weapon or break-in | Seen anywhere | Critical | **Alert first**, then look closer |
| Fight or attack, person hurt | Seen anywhere | Critical | **Alert first**, then look closer |
| Person in restricted area | Any time | High | Look closer first |
| Loitering | Same person in one zone for 2 minutes, 22:00 to 06:00 | High | Look closer and hold position |
| Moving around the site | Same person at 2 or more places within 30 minutes, 22:00 to 06:00 | High | Look closer first |
| Damage | A hole in the fence or a broken window | High | Look closer first |
| Suspicious behaviour | Hiding, trying door handles, a ladder at the fence | Medium | Look closer first |
| Gate or door open | 22:00 to 06:00 | Medium | Look closer first |
| Vehicle after hours | Vehicle enters, 22:00 to 06:00 | Medium | Look closer first |
| Person on the ground | Lying for 10 seconds or more | High | Look closer first |
| Large group | 12 or more people in one place | Medium | Not applicable |
| Not understood | A note the agent cannot read | Medium | A human reads it |
| Repeated visits | Same vehicle enters 2 or more times in a day | Log only | Report as "likely" |

**Two special cases**
- Someone who looks like security is logged but does not raise the area or loitering alerts. A uniform proves nothing, so weapons and injuries still alert.
- If the drone was elsewhere and nobody was seen leaving, the same person at night goes to a human as possible loitering, for up to an hour.

Times and limits are settings for each property, not fixed in code.

**Own rules:** on the page "My site", a visitor draws areas on a 3D model of the land and sets for each one who may be there, when, how long, and the risk (low, medium, high, critical). The alert gets the level of the area. Fire, weapons, break-ins and injuries cannot be switched off. The settings stay in the visitor's browser and work for tests. The recorded videos keep their own rules.

## Demo scenarios

| # | Scenario | Expected result |
|---|---|---|
| 1 | A blue F150 enters at 09:10 and 12:00 | Both logged, "entered twice today" |
| 2 | A person stands at the gate from 23:59 to 00:01 | Closer look, then a loitering alert at 00:01 |
| 3 | A shadow at the fence looks like a person | Closer look, no alert, reason logged |
| 4 | Smoke near the storage area | Alert at once, before any closer look |
| 5 | An unclear person while the battery is low | Flying closer is blocked, and a human is asked to check |
| 6 | The same, with three drones | The drone with enough battery and no fire to watch flies closer, and finds somebody climbing the fence |
| 7 | The person at the gate is seen by drone 2, then by drone 3 | One loitering alert, and the log says who took over |

## Not included
Real drone control, face recognition or naming people, calling the police automatically, and training a large model.

Alerts for a drone problem, such as lost telemetry, are not in version 1.
