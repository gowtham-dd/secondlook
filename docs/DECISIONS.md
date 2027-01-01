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

## Version 1.1, 1 January 2027

**Gowtham's prompts, shortened**
8. Use these AI settings. Make the pages lighter, search looks packed. Add good animations. Say what is still missing in the idea.
9. Let another AI judge the idea and the technical holes, and make things clear.

**Independent review.** A separate Claude agent read the code and documents without being told our view, tried the agent, and scored version 1 at about 73 of 100.

| What it found | What we did |
|---|---|
| A shadow judged harmless at 12:00 hid a clear intruder at 12:05 | A verdict lasts 2 minutes, and a clear sighting overrules it |
| Plain sentences were missed: "3 men", "thief", "holding a rifle" | More words, plurals and numbers |
| "No sign of a person" and "fire extinguisher" raised alerts | Denials are read to the end of the phrase, and such words are left out |
| "Man" and then "Woman" counted as one person loitering | Descriptions must fit together, and an empty frame ends a visit |
| A parked truck counted as 3 visits, and number plates were ignored | Parked is one visit, and plates tell trucks apart |
| "Was there a red truck?" returned the blue one | Colours, times and kinds of alert now count, also without AI |
| The learned policy was compared with a weak rule | A tuned rule was added, see result 8 |
| One real alert is wrong | Now said on the website too |

Each of the first six has tests in `backend/tests/test_holes.py`.

**Result 7: can Gemini tell people from objects?** The same 80 pictures as in result 4. Gemini did not know the answers.

| Evidence | Separation (AUC) | Right |
|---|---|---|
| Detector, zoomed | 0.86 | |
| Gemini, asked once | 1.00 | 79 of 80 |
| Gemini, box marked, middle of 3 answers (in use) | 0.98 | 79 of 80 |

The labels came from Claude, so this is one AI agreeing with another until a person checks them.
On the videos, Gemini asked once changed its mind between runs: the same roof vent was "a bird" and then "a person walking". So the object is now marked with a box, Gemini is asked three times, and the middle answer counts. That did not improve the 80 pictures, but the videos became steadier: the person in red that was missed twice is now found.
In the 36 second looks that the agent takes on the three clips, we found one wrong answer by eye: roof equipment called a person. "Ask a human" went from 16 cases to 1, and alerts from 5 to 4.

**Result 8: is RL worth it?** The handwritten rule with its two limits tuned (decide at 7% or less, or 70% or more).

| Policy | Cost | Missed | False alarms | Human asked | Cost in the harder world |
|---|---|---|---|---|---|
| Written by hand | 1.10 | 3.9% | 1.6% | 22.0% | 1.93 |
| By hand, tuned | 1.06 | 2.5% | 3.6% | 22.5% | 1.84 |
| Learned (RL) | 1.04 | 2.4% | 3.6% | 24.6% | 1.74 |

RL is 2% cheaper here and 5% cheaper in the harder world. The big win comes from looking again at all (6.36 to about 1.1), not from RL. We keep RL as an experiment, because its table can be trained again when the costs or the drone change.

**Problems on the way:** too many AI calls at once hit the limit of the account, so the script now makes at most 40 calls a minute.

**Ideas not built yet**
- Remember harmless things by place, so a vent that was checked once is not reported again.
- Learn the real costs from what guards say about alerts.
- Live video, and a real "fly closer" command to the drone.
- Pictures of fire and weapons. Today these are found only in text frames.

## Version 2, 1 January 2027

**Gowtham's prompt, shortened**
10. The pages do not look good. Rebuild them completely in 3D with parallax: a home page that tells the story as a case study, in infographics instead of text, and a real dashboard, in the same theme.

**Decisions**

| Decision | Why |
|---|---|
| The story is a flight over one 3D site | Each step of the agent happens at a place: the person at the fence, the truck in the garage, the visitor at the gate at night |
| The site is built in code, with no downloaded models | No licence questions, small, and easy to change |
| Real pictures inside the story | The before and after pictures are two real second looks from our clips: one person, one roof vent |
| The "How it works" page is gone | Its numbers and limits are now pictures on the home page, including "What is real, and what is not" |
| The 3D map shows the example site only | The real clips have no exact map position, so placing them there would be invented. Their alerts are in the list beside it |
| People are orange and vehicles are blue in charts | The two colours stay apart for colour-blind readers. A table is there too |

**Found while checking, and fixed**
- Labels on the 3D map moved all the time and were hard to click. They now hold still.
- With "reduce motion" on, all labels sat in one corner.
- Rounded bars made the learned policy look better than it is (3% against 2%). They now show 2.5% and 2.4%, and say that it only just beats the tuned rule.
- "False alarms avoided" claimed more than we know, so it is now "judged harmless".

## Version 2.1, 1 January 2027

**Gowtham's prompts, shortened**
11. What is still missing for the assignment, and which holes are left?
12. Close the seven holes. Check that it fits as a product. Furnish the 3D site more, and design every card and small detail.

**Holes found by trying the running app**

| What happened | Now |
|---|---|
| Text that was not understood disappeared in silence | Common typing mistakes are read, leaks and floods are a danger, and everything else goes to a human |
| The same man at the gate at 23:50 and 00:20 gave no alert | A human is asked, because nobody watched in between |
| One person at the fence, seen every 15 minutes, gave 6 alerts | One alert, until someone is seen leaving or an hour passes unseen |
| A guard on patrol was reported as an intruder | Logged as "looks like security". Weapons and injuries still alert |
| "Man in black at spotted at main gate" | Only clothes are read as clothes |
| "Which car came twice?" found nothing, because it was a truck | The answer says "No car, but a Blue Ford F150 came twice" |
| A visitor with a faked address could avoid the limit | All visitors together have a limit too |

**Decisions**

| Decision | Why |
|---|---|
| Live mode runs a fresh agent for each viewer | The brief asks for data "as it arrives". Nothing is known in advance, and a viewer can start again |
| In live video, only the agent is live | The detector is too slow for a small server, so its finds are replayed. The page says so |
| Small parts of the 3D site are joined by colour | The many single shapes are drawn together, and it still runs at about 140 pictures a second on the laptop |

**Still open**
- Someone dressed as a guard is logged, but does not alert. A real product would check the guard plan or a badge.
- Typing mistakes are only understood for a few important words in English. Other languages go to a human.
- Alerts are shown on our pages only. The next step is to send them to the system that the guard already uses.

## Version 2.2, 1 January 2027

**Gowtham's prompt, shortened**

13. The Search page has no search bar. Replace the Ask page by a chatbot that can operate everything through code mode, with real-time voice over the Google Live API. Neat and clear.

**Decisions**

| Decision | Why |
|---|---|
| The assistant is a window on every page, not a page | You see the screen move while you talk |
| Code mode instead of one tool for each endpoint | One program reads, counts and opens in one step. The website shows the program, so the answer can be checked |
| Our own small runner instead of Python's `exec` | No list of forbidden words makes `exec` safe. A list of allowed parts does |
| The search bar works without AI | It answers at once, costs nothing and gives the same result each time |
| `gemini-3.8-live` in `us-central1` | Tried with our account: this model and two older ones answered. The older native-audio model has passed its listed end date |

**Found by trying it with the real AI, and fixed**

| What happened | Now |
|---|---|
| "Was anyone on the roof?" gave six people. They were roof vents that the second look had already rejected | Detector counts are called raw and never given for a place. The answer is the one person in the log |
| It added up people over 31 frames and said 1,400 vehicles | It compares the highest single frame |
| It looked only at the open recording and said nobody was on the roof | It looks at the whole site, unless the visitor says "this" or "here" |
| "Open that moment" was not understood | Earlier answers are sent with their proof |
| It called a separation of 0.98 "98% accuracy" | The meaning of each result is explained to the AI |
| The first answer after a start sometimes took 50 seconds | A lost sign-in connection is given up after 3 seconds. Later answers take about 2 to 8 seconds |

**Measured:** in two spoken questions the voice started 1.4 and 2.5 seconds after the question ended. These are single tries, not an average.

**Still open**
- The one person on the roof is most likely roof equipment too. It is the false alarm we already report.
- Voice was tested with a computer voice and a recorded question, not yet with many people, accents or noise.
- The assistant reads only. Closing an alert or changing a rule would need sign-in first.

## Version 2.3, 1 January 2027

**Gowtham's prompt, shortened**

14. Remove the dots beside the story, show the assistant only from the dashboard, design a better logo, make the header fit the story. Then attack our solution like the evaluator, compare it with the ten most common ideas, and judge product, technique and scaling to many drones and areas.

**Design:** the logo is a drone with two lenses, and the two o's in "Look" are the same lenses. One floating bar on every page. The assistant opens from the dashboard and stays beside the page while it moves the screen.

**Result 9: how many sites can one core handle?** One drone for each site, real recordings at 1 frame a second, on a laptop. Only the agent is measured, not the detector, and only 31 seconds for each site.

| Sites | Frames a second before | After |
|---|---|---|
| 1 | 132 | 124 |
| 30 | 54 | 182 |
| 100 | not finished in time | 190 |

The search for a known object had no index, so it read everything ever seen on all sites.

**Result 10: a second independent review.** A separate Claude agent played a strict evaluator and was not told our view. It gave **62 of 100** for the build, and expected about 76 with the live link, report and video.
It tried 50 new text cases: 33 were right (66%). The cases were chosen to be hard, so this is not an average of daily use.

| What it found | State |
|---|---|
| "Show all truck events" in the search bar became "truck, vent" | Fixed. Only important words are repaired |
| The assistant called the wrong roof alert trustworthy | Fixed. It now says that the alert is wrong |
| The spec promised a zoom with a low battery, but a human is asked at once | Spec corrected. The reason on the page now explains the tie |
| No drone identity. A second drone with the same frame number loses its frame, even if it shows a fire | **Open** |
| Nobody chooses which drone takes the second look | **Open** |
| Fights, falls and "pry it open" give no alert, because text is read with word lists | **Open** |
| "Fly closer" never happens in a recording or in the night patrol | **Open** |
| No screen for many sites, no "false alarm" button | **Open** |
| How much of "69 to 4" comes from the second look alone is not stated | **Open** |

**"Look again" is not new.** FlytBase and others already send drones to check alarms. Ours is the decision for each sighting, with its cost, the battery limit and the reason written down. We do not claim to be first.
