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
| No drone identity. A second drone with the same frame number loses its frame, even if it shows a fire | Fixed in 3.0 |
| Nobody chooses which drone takes the second look | Fixed in 3.0 |
| Fights, falls and "pry it open" give no alert, because text is read with word lists | Fixed in 3.0 |
| "Fly closer" never happens in a recording or in the night patrol | Fixed in the patrol in 3.0. In a recording it is not possible |
| No screen for many sites, no "false alarm" button | Fixed in 3.0 |
| How much of "69 to 4" comes from the second look alone is not stated | Measured in 3.0, result 11 |

**"Look again" is not new.** FlytBase and others already send drones to check alarms. Ours is the decision for each sighting, with its cost, the battery limit and the reason written down. We do not claim to be first.

## Version 3.0, 1 January 2027

**Gowtham's prompt, shortened**

15. How do we get full marks in everything except the video and the live link?

**Decisions**

| Decision | Why |
|---|---|
| All drones of a site share one agent | One incident must give one alert, whoever sees it |
| RL decides whether to fly closer, a sum decides who | The sum can be checked by hand. Learning it would add nothing |
| The AI reads notes, the rules decide | The reviewer's cases showed that word lists miss too much. An AI that decides could be talked out of an alert |
| A human is asked when the word list finds an urgent sign that the AI does not mention | Two readers that disagree must not end in silence |
| "False alarm" changes the order, never the alerts | The rule from the first day stays: the same event always gives the same alert |
| The sites of the control room are invented, and say so | We have no data from 12 real sites |

**Result 11: what each step does on the real videos.** People in restricted areas in three clips (about 90 seconds). Run `python -m checks.steps`.

| Steps switched on | People reported | Alerts after grouping |
|---|---|---|
| First look only | 29 | 4 |
| + watch for 3 seconds, movement | 22 | 4 |
| + second look | 19 | 4 |

Grouping makes the biggest difference to the *number* of alerts. The second look makes them *right*: on the roof it left 1 of 6 false "people", and on the road it found one more person. The older number "69 to 4" compared with our very first version and is no longer used.

**Result 12: reading written notes.** 50 cases came from the reviewer of version 2.3, and we improved the word list with them. 60 cases were written by another agent that never saw the code, and were first opened after the reader was finished. Run `python -m checks.reading`.

| Reader | 50 known cases | 60 unseen cases |
|---|---|---|
| Version 2.3 | 33 right | not run |
| Word list, 3.0 | 49 right | 25 right, 21 asked a human, 9 silent, 2 wrong rule, 3 false alarms |
| Gemini and the same rules | 50 right | **60 right** |

Limits: the writer of the unseen cases was also an AI and knew our list of rules, so real notes will be harder. After the first run we changed two lines of the instructions (no place in names, a ladder at the fence) and ran the cases again, with the same result. In one run between, one known case was missed in silence, so the safety net now also covers damage and suspicious signs.

**Result 13: is a fleet worth it?** Simulation, 20,000 random situations, *assumed* batteries from 10 to 100%.

| Drones | Closer look possible, only the one that saw it | Best of all |
|---|---|---|
| 1 | 59% | 59% |
| 2 | 58% | 79% |
| 3 | 58% | 90% |
| 5 | 58% | 98% |

**Result 14: second strict review.** A separate agent played the evaluator again and gave a draft of 3.0 **74 of 100** (version 2.3 got 62). It found ten faults. All are fixed.

| Found | Fixed by |
|---|---|
| "Maybe a person" was lost when the AI left it out | A guess that only the word list found stays |
| A weak second view cancelled a clear fire | A confirmed alert is never stood down by a weaker view |
| The assistant invented answers about drones | It now gets the looks, the reasons and every drone of the night, each with its own name |
| A report one minute late jumped to the next day | Only a jump back of more than 6 hours means midnight |
| One drone was sent to two places | A drone that was sent is busy for 2 minutes, or until it reports again |
| The drone that took over a fire was pulled away | The drone that saw the danger last stays |
| The example with several drones sent none | It now shows D2 going, because D3 watches the smoke and D1 has a low battery |
| "3 men" stayed when only 2 were left | The number comes from the note itself |
| Marks for one person hid another person | Marks count for the same description only |
| The reason in the list did not match the marks | It gives both numbers, real and false |

The 60 cases were run again after the fixes. First 59 were right: the fix for guesses read "a gap as big as a man" as a person, so it was made narrower. After that the runs gave 56, 60, 59, 60, 27 and 60 right. The check now names the reader of each case. It showed why the results move: when many cases are sent at once, Gemini sometimes does not answer and the word list reads instead. In the run with 27 it read almost all of them, with the same mistakes as the word list alone. No miss by Gemini itself was seen. A fallback AI would close that gap: the code supports Groq, but no key is set yet.

## Version 3.1, 1 January 2027

**Gowtham's prompts, shortened**

16. If a user searches "blue shirt guy", how do we match it? Do we need semantic matching?
17. How about a vector store with hybrid search and rerank, like a RAG? Use Gemini, and show the AI usage in a profile, with a chart and what is left.

**Decisions**

| Decision | Why |
|---|---|
| Clothes and colours are written down once for each person, from their best pictures | The detector only says "person". Nobody can search for what was never stored |
| One entry for each person, not for each frame | 31 frames of the same person would fill the whole result |
| Facts, words and meaning together, then a check by the AI that may say "nothing fits" | Meaning alone always returns something |
| Vectors in SQLite, no separate vector database | 339 entries. Comparing all of them takes a few milliseconds |
| Usage keeps numbers only, never questions | The page is public |
| "Left" means our own daily limit | The credit of the Google account cannot be read by the app |

**Result 15: what each step of the search adds.** 40 searches, written by a separate agent that saw the records but never the code. 30 have right answers, and for 10 nothing is right. Run `python -m checks.search`.

| Steps switched on | Share of the right ones found | Share of shown ones that are right | Said "nothing" when nothing was right |
|---|---|---|---|
| Words, without clothes and colours | 8% | 9% | 10 of 10 |
| + clothes and colours | 50% | 47% | 10 of 10 |
| + meaning, the best 10 | 89% | 26% | 0 of 10 |
| + checked by Gemini | 100% | 100% | 10 of 10 |

Meaning finds much more but also shows a lot that is wrong. The check by the AI is what makes it usable. Two runs gave the same numbers.

Limits: the searches were written by an AI from the same texts that are searched, so this shows that the search works, not that every colour is right. Claude compared 30 descriptions with their pictures: 29 were right, and one person in olive was called "red jacket". No person has checked them yet.

**Result 16: the detector sees things that are not there.** When Gemini described the largest pictures, it said that 60 of 234 "people" and 72 of 177 "vehicles" are something else, mostly roof equipment, shadows, bins and buildings. In "Morning drop-off" that is 32 of 37 "people". One of them is our known wrong alert: the "person" on the roof is now called "roof equipment". The alert is still there, because this description does not feed the agent yet. That change would need its own measurement, as it could also hide a real person. The counts in the dashboard charts are too high as well. Only the search leaves these things out so far.

## Version 3.2: a guide for new visitors

**Gowtham's prompts, shortened**

18. Use the full width on all pages.
19. As a new user I do not know what to do here. Guide me in the chat, with a voice, and give me small things to click. Do not show the program. Make the page lighter. Why are AI calls gone when my usage is 0?

**Decisions**

| Decision | Why |
|---|---|
| The voice of the tour is recorded once and shipped with the website | It always works: no AI call, no key, no waiting and no microphone. Gemini wrote down all nine recordings and the words were right |
| The visitor clicks "Next", the tour does not run on by itself | Everybody reads and looks at their own speed |
| The small program is no longer shown in the chat | It explains the builder's work, not the visitor's question. The records that prove an answer stay |
| The usage page starts with everyone, and says how much was used by you and by others | The daily limit is shared. "0 used, 241 left" looked like a mistake |
| The dashboard shows alerts and videos first, charts only on request | A guard needs the alerts. Less on the screen is easier to read |
| A Google AI Studio key is enough, a service account is optional | One line to paste on the server |

## Version 3.3: the wrong roof alert

**Gowtham's prompt, shortened**

20. Remove the wrong roof alert, and write the video script.

**Result 17: one AI answer is not enough to take a person away.** The obvious way was to use the descriptions of Result 16: whatever Gemini calls "not a person" no longer counts. Claude first looked at the pictures of all 60 such "people" and 72 "vehicles". At least five of them are real people: one in a turquoise jacket was called "a light blue pillar", others "dog" and "shadow". Three real cars were called "boom lift", "bin" and "roof equipment". So this simple way would have removed the wrong alert and hidden real people.

Now Gemini gets a second, different question about each of them, with the surroundings, for each moment alone: how likely is a real person inside the box? The highest answer counts. Only at 5% or less the sighting is marked as not real.

| | Doubted by the first answer | Taken away after the second | Kept |
|---|---|---|---|
| "People" | 60 | 37 | 23 |
| "Vehicles" | 72 | 47 | 25 |

All of the real people and cars that Claude had found by eye are among the kept ones. At a limit of 20%, one person half hidden in a shadow would have been lost (10%), so the limit is 5%. The roof equipment behind the wrong alert got exactly 5%.

| Steps switched on | People reported one by one | Alerts |
|---|---|---|
| Every first look | 29 | 4 |
| + watch for 3 seconds | 22 | 4 |
| + second look | 19 | 4 |
| + compare several moments | 16 | 3 |

Limits: the limit was chosen on the same pictures on which it was tested, and it is close. The pictures were judged by an AI, not by a person. The check runs beforehand over the whole recording, so a live flight would only have it after several moments. 23 doubted "people" stay in the counts, and most of them are objects: too many is safer than too few.

**Decisions**

| Decision | Why |
|---|---|
| Two different questions must agree before a person is taken away | Hiding a real person is worse than one wrong alert |
| The agent shows this as its own step, "Compare moments" | A guard can see why there was no alert |
| A fire, a weapon or a break-in is never cleared this way | Critical dangers warn first |

## Version 3.4: the drone is the guide

**Gowtham's prompt, shortened**

21. The voice reads your instruction aloud, fix that. The chat hides half of the screen: let only the drone fly, show everything by voice, wait 5 seconds and go on by itself.

**What was wrong:** In version 3.2 we wrote that all nine recordings were right. They were not. Six of them began with our own instruction, "Say this in a warm, friendly and clear voice". The check at that time did not notice it.

| Decision | Why |
|---|---|
| Only the text itself is sent to the voice model | What is not sent cannot be read aloud |
| Every recording is written down again and compared word by word. A wrong one is never saved | A check by a program does not overlook a sentence |
| The chat is closed during the tour, only the drone and four small buttons are on the screen | The visitor should see the page, not a window on top of it |
| The next step starts 5 seconds after the voice ends | This replaces the "Next" of version 3.2. Pause, next and stop are still there |
| Without sound the same words are written below | Some browsers block sound, and not everybody can hear it |

## Version 3.5: the guide explains more, and shows real examples

**Gowtham's prompt, shortened**

22. Explain more in the tour. The drone is not smooth when the page changes. There are extra rectangles on the search page. Run a real example, so the user sees how to use it.

| What was wrong | What changed |
|---|---|
| The text box of the tour had the same style name as a label on the search page, so strange rectangles appeared | Every style of the tour now counts inside the tour only |
| The drone started while the new page was still loading, and stopped for up to 0.95 seconds | First the page opens and scrolls, then it waits until the browser is calm, then it flies. The slowest picture during a flight now takes 28 milliseconds on a laptop |
| Nine short steps said too little | Eighteen parts explain every important box |
| The tour only talked about the search and the test page | It types "red car" and presses search. It writes "Somebody climbs over the fence" at ten past two in the night, runs the agent, and explains the alerts, the second look and the log |

## Version 3.6: your own land, and a second look that you can watch

**Gowtham's prompt, shortened**

23. The tour says that the agent zooms, but I do not see it. Show it with a video. And rules cannot cover every kind of land: give the user a 3D model of the site, so they choose an area, set rules for it, and give it a risk tier. A separate screen, neat and spacious, and also in the tour.

| Decision | Why |
|---|---|
| Three recorded cases play on the real video: a person, a trash can, and roof equipment that fooled the zoom | They are the real numbers and pictures of the agent. Nothing is acted |
| Five lands to start from, and every area can be added, moved, renamed or removed | Nobody has to draw a whole property before the first test |
| For each area only four questions: how risky, people, vehicles, how long at night | More settings would be hard to understand. One sentence below says what the rule means |
| The risk decides the level of the alert. Low is only logged, critical warns before the second look | The guard, not the program, knows which place is dangerous |
| Fire, weapons, break-ins and injuries cannot be switched off | A wrong setting must not hide a real danger |
| The site is saved in the browser, without an account | Enough to try it. A product would keep it on the server for each customer |

Limits: the 3D model is a simple picture of a land, not a scan of the real one. The drone in the test is simulated. The recorded videos and the live patrol keep their own rules.

While building this, a change broke the assistant. The automatic tests found it before the merge.

## Version 3.7: a pointer in the tour, and a card that offers it

**Gowtham's prompt, shortened**

24. When the tour says "click this" or "I pressed search", show a cursor that clicks it, and no cursor at other times. After a refresh, show a small card that offers the tour. I do not see that the button at the bottom is a chatbot.

| Decision | Why |
|---|---|
| The pointer appears only for a click, and goes away afterwards | It shows what to do without covering the page |
| Each click waits for its sentence in the voice, not for a fixed number of seconds | A new recording keeps words and clicks together |
| Where a real click would leave the page, such as an alert, the pointer only shows the place | The tour must go on |
| The card comes back with every refresh, and the drone carries the words "Ask me" after that | Before, the card was shown once and never again, and the drone alone did not look like a chat |

## Version 3.7.1: live on Render, 2 January 2027

**Gowtham's prompt, shortened**

25. How do we deploy the website and the API on Render? Use my Vertex key and my Groq key, and update the yml file.

| Decision | Why |
|---|---|
| One Docker service for the website and the API | One link, and no settings between the two |
| The Google file is a secret file on Render | It never touches the repository |
| The Groq model changed to `qwen/qwen3.8-27b` | Groq no longer offers the old one. Of the three models that answered, it was the fastest: about 2 seconds for one order in the chat, where `gpt-oss-20b` took 26 because it ran into the limit per minute |

**Checked on the live site:** all nine pages, three chat questions, one spoken order, the search for "red car", a break-in in other words, a second look on the real video, and an own rule on My site. All worked. The Groq fallback was tested on the laptop with Gemini switched off, not on the live site.
