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

## Version 1, 1 January 2027

**Gowtham's prompts, shortened**
6. Build version 1: dashboard, backend, security checks, AI with Gemini on Vertex AI and Groq as fallback, real videos, FlytBase's look, simple to use.
7. Commit everything, use pull requests, write the HLD and LLD, and keep a few valuable branches instead of one for each small feature.

**Decisions**

| Decision | Why |
|---|---|
| Three MEVA clips: a crowd, people on a road, a morning drop-off | Real DJI drone video in 4K, free to use with credit |
| React and Vite instead of Next.js | The Python server can serve the finished pages, so there is only one server and a stricter browser policy |
| A missed threat now costs three times more | The first policy missed more than the handwritten rule |
| Watch for 3 seconds before a second look in video | Movement tells people from roof equipment |
| One alert for each rule and place in 10 minutes | A guard needs one message for a group, not one for each person |
| Branches: `main`, `develop`, and one for each large part | Easy to follow |

**Result 3: full clips, whole frame against 16 parts.** Average number found in a frame, 31 frames a clip. Finds, not checked people.

| Clip | People, whole | People, parts | Vehicles, whole | Vehicles, parts |
|---|---|---|---|---|
| Crowd at the entrance | 8.5 | 39.8 | 9.6 | 11.7 |
| People on the service road | 0.3 | 19.3 | 16.3 | 21.5 |
| Morning drop-off | 2.1 | 6.9 | 18.9 | 47.3 |

Time for a frame: about 1.1 s whole and 16.6 s in parts, with three videos running at once on a laptop.

**Result 4: can the detector tell people from objects?** 80 finds judged by eye, 54 were people. The judging was done by Claude Code from enlarged pictures, and Gowtham has not yet checked it. 0.5 is guessing, 1 is perfect.

| Evidence | Separation (AUC) |
|---|---|
| First score | 0.60 |
| Zoom, 4 times taller than the person | 0.76 |
| Zoom, 6 times | 0.83 |
| Zoom, 10 times | **0.86** |
| Movement | 0.73 |

Of 28 finds that moved clearly, 25 were people. The best zoom was picked on these same 80 finds, so expect a little less on new video.

**Result 5: alerts on the real clips.** The first version gave 69 alerts. Watching first, movement and grouping brought it to 5. One of the 5 is wrong: air conditioners on a roof are reported as 2 people.

**Result 6: the policy trained again**, with a dearer miss and the zoom strength from result 4. Simulator, 40,000 sightings.

| Policy | Cost | Missed | False alarms | Human asked |
|---|---|---|---|---|
| Never look | 6.36 | 87.6% | 2.6% | 0% |
| Zoom once | 2.74 | 35.3% | 4.0% | 0% |
| Written by hand | 1.10 | 3.9% | 1.6% | 22.0% |
| Learned (RL) | **1.04** | **2.4%** | 3.6% | 24.6% |

In a harder world: by hand 1.93, 10.8%, 5.8%, 30.7%. Learned 1.74, 7.3%, 10.3%, 31.1%.
RL misses less and costs less, but the handwritten rule gives about half the false alarms.

**Mistakes found on the way**
- Downloads were cut off, and the video archive holds a damaged copy of one file. The fetch script now handles both.
- "Show all truck events" also returned lines that only said "vehicles". The log now names the kinds, and the answer starts with vehicles it knows one by one. The kinds in video come from the detector and were not checked by eye.
- Some "first view" pictures showed the wrong place, because the cut was taller than the frame. Detections were not affected.

**Not tested yet:** Gemini and Groq with real keys (only with stand-ins), and the running site on Render.
