# Prompts, decisions and results

Kept for the report and the video. Newest at the bottom.

## 1 January 2027

**Gowtham's prompts, shortened**
1. Go through the whole idea, compare it with NEXUS AI, then build it in a clean, scalable way.
2. "But it is said that the drone is in 1 position?" This led to a check of the brief: the property is fixed and the drone has a dock, and flying is not ruled out.
3. Can we use the NEXUS model? Find drone footage.
4. Use the look of lifeatflytbase.com.
5. The agent chooses the next action and gives its reason, fixed safety rules can block it, alert rules stay fixed. Add RL. Work locally first, discuss git later.

**Decisions**

| Decision | Why |
|---|---|
| Zoom before flying closer | Zoom costs almost nothing and does not leave the patrol |
| RL (Q-learning with a table) chooses the look | Small enough to read every choice, trains in seconds on a laptop |
| RL never decides an alert | Alerts must be repeatable and testable |
| Safety limits are outside RL | The policy only sees actions that are allowed |
| Text frames first, MEVA drone video later | The brief accepts text. MEVA is CC BY 4.0, 4K, filmed from DJI drones |

**Result 1: does zoom help the detector?** D-FINE-M on 3 MEVA frames, full frame against 16 overlapping parts, score 0.5 or more.
People found: 6 to 46, 1 to 3, 0 to 0. Vehicles: 10 to 11, 26 to 73, 9 to 10. Time: about 0.4 s to 6.6 s a frame.
Checked by eye only. Zoom also marked roof air conditioners and a shelter as vehicles. Not yet counted by hand.

**Result 2: does RL choose better looks?** In the simulator, on 40,000 sightings not used in training. All simulator numbers are assumed.

| Policy | Cost | Missed (of real) | False alarms (of harmless) | Human asked |
|---|---|---|---|---|
| Never look | 2.15 | 81.9% | 4.1% | 0% |
| Zoom once | 0.86 | 26.3% | 3.9% | 0% |
| Written by hand | 0.74 | 3.5% | 1.6% | 16.2% |
| Learned (RL) | 0.65 | 8.7% | 3.4% | 6.3% |

RL has the lowest cost, but it misses more than the handwritten rule, because a miss was priced too low against asking a human.
With a miss priced higher (30,000 sightings, 2 training runs each):

| Price of a miss | RL missed | RL false alarms | RL asked a human |
|---|---|---|---|
| x1 (now in use) | 7.2 to 8.4% | 3.2 to 3.3% | 7 to 9% |
| x2 | 4.0 to 4.4% | 3.2 to 3.4% | 12% |
| x3 | 2.9 to 3.0% | 3.5 to 3.6% | 14% |
| x5 | 2.3 to 2.6% | 3.2 to 3.3% | 17 to 21% |
| By hand, for comparison | 3.5% | 1.7% | 16% |

RL does not win on everything: at x3 it misses a little less and asks less, but raises about twice as many false alarms.
In a harder world than it was trained for, it still had the lowest cost (1.12 against 1.19) but missed 18.1% against 9.6% by hand.

**AI tool use:** Claude Code wrote the engine, the simulator and the tests from these decisions.
