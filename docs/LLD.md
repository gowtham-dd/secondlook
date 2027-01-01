# Low-level design

The details of each part. The overall picture is in [HLD.md](HLD.md).

## Code

| File in `backend/secondlook` | Job |
|---|---|
| `agent.py` | Takes frames in order: remember, look again, apply rules, log |
| `belief.py` | Adds up evidence from several looks |
| `safety.py` | What the agent may do now, and why not |
| `learning.py` | Simulator, Q-learning, handwritten policies, comparison |
| `rules.py` | Alert rules and settings of a site |
| `fleet.py` | Which drone flies closer, and why the others do not |
| `reader.py` | The AI reads a note as a list of typed things. Falls back to `reading.py` |
| `reading.py` | Reads objects from a text frame with word lists |
| `control.py`, `night.json` | The many-sites night, the order of its alerts, and what marks change |
| `store.py` | Tables and frame search |
| `analyst.py`, `ai.py` | Answers, summaries and captions. AI services and their limits |
| `finder.py` | The search bar while typing: understands plain words, hours and typing mistakes, without AI |
| `looks.py`, `looks.json` | Clothes and colours of people and vehicles, and whether they fit a search |
| `meaning.py`, `vectors.json` | The hybrid search |
| `usage.py` | Counts AI calls and tokens, for the limit and the profile page |
| `assistant.py` | The functions of the assistant, its rules and the chat |
| `script.py` | Runs the programs that the AI writes, safely |
| `voice.py` | Connects the microphone with the Gemini Live API |
| `live.py` | Runs a patrol or recording frame by frame and sends each decision at once |
| `library.py`, `api.py` | Loads all recordings. Web server and security |
| `video/` | Fetch, detect, track, build, ask for a second opinion, describe, and agree on what is not real. Runs on a laptop only |
| `video/agree.py` | Everything that the description called "not real" gets a second, different question. Only if the highest answer is 5% or less, the sighting is marked `not_real`. The agent then records a `compare` step and gives no alert. A critical danger is never cleared this way |

The website is in `frontend/src`, with one file for each page.

| File in `frontend/src` | Job |
|---|---|
| `Home.tsx` | The story. Scrolling sets a number from 0 to 6, and that number drives the camera |
| `world.ts` | The 3D site, built from simple shapes in code with three.js. `STOPS` lists where the camera, drone and sky are at each of the 7 stops |
| `useWorld.tsx` | Loads the 3D code only on pages that need it, and reports when the browser cannot show it |
| `Live.tsx` | Follows the live stream. In the patrol, the 3D drone flies to the place of each frame |
| `Control.tsx` | All sites, the night as a slider, the list with marks |
| `Dashboard.tsx` | Key numbers, 3D map, charts |
| `Chat.tsx` | The assistant, opened from the dashboard |
| `Setup.tsx`, `mySite.ts` | "My site": the land, its areas and their rules. Saved in the browser (`localStorage`), and sent along with each test. During the tour nothing is saved |
| `land.ts` | The five lands in 3D, the coloured areas, and the drone that flies to one of them |
| `SecondLook.tsx` | A recorded second look, played step by step: the real video stops at the sighting, zooms to the same part that the agent cut out of the 4K picture, and shows that picture |
| `Guide.tsx`, `guide.json` | The spoken tour: page, lit part, text, and what to type or press. The page opens and scrolls first. A pointer shows every click of the tour, and the words `at` in `guide.json` tie a click to the sentence that is spoken. Only when the browser draws smoothly again, the drone flies, with one CSS transition that a busy page cannot disturb. About 5 seconds after the voice ends, the next part speaks. Without sound, the words are written below. The voice files are made once by `backend/checks/guide_voice.py`, which writes each one down again and compares every word |
| `light.css` | The light look: thin lines, white cards, more space |
| `voice.ts`, `public/mic.js` | Microphone, sound and the line to our server |
| `icons.tsx` | Pixel pictures drawn from small letter maps |

**When 3D is not wanted:** without WebGL a still picture is shown and everything else works. If the visitor asked for less motion, nothing moves on its own. The picture also stops drawing when it is off the screen.

## One frame

```mermaid
sequenceDiagram
    participant F as Frame
    participant A as Agent
    participant M as Memory
    participant S as Safety limits
    participant P as Policy
    participant R as Rules
    F->>A: telemetry and objects
    A->>M: seen before? same visit?
    opt Critical danger
        A->>R: alert at once
    end
    loop Unclear and would matter, 2 looks at most
        A->>S: what is allowed?
        S->>P: allowed actions only
        P->>A: zoom, fly closer, decide or ask a human
        A->>M: store the look, the reason and the result
    end
    A->>R: does a real sighting break a rule?
    R->>M: one alert for each rule and place, updated while it goes on
```

**In video** the agent first watches an unclear person for 3 seconds, so movement can count as evidence. Text frames are minutes apart, so there it looks at once. Nothing from video is reported without one zoom, even if the first view looks clear, because a zoom costs almost nothing.

**One alert for one incident:** the same rule at the same place within 10 minutes updates the open alert, and keeps the largest number of people seen. A critical danger that was checked and turned out harmless never silences a later one.

**A verdict does not last:** it holds for 2 minutes. After that an unclear sighting is checked again, and in text frames a clear sighting overrules an earlier "harmless" at once. A shadow at 12:00 can never hide a person at 12:05.

**Same or someone else (text frames):** "Person" can be "Man in dark clothing", but "Man" is never "Woman". A frame without the person ends the visit. A parked truck stays one visit, and two number plates are two trucks.

**Another incident:** a different person, or a danger that was over and is back, gives a new alert even within 10 minutes.

## Rules for an own area
`Site.areas` holds one `Area` for each place. Without areas, the site uses the standard rules.

| Setting | Values | Effect |
|---|---|---|
| People, vehicles | allowed, not at night, never | Decides if being there breaks a rule |
| Stay at night | 0, or seconds | Loitering alert after that time |
| Risk | low, medium, high, critical | Level of the alert. Low is only written in the log. Critical warns first, and the second look confirms or takes it back |

Fire, weapons, break-ins and injuries do not ask the area. They alert everywhere, also in a low-risk area.

## Several drones
Each frame names its drone. All drones of a site share one agent, so one memory.

| Situation | What happens |
|---|---|
| A frame is up to 6 hours older than the one before, in "Try it" | A late picture of the same day. More than 6 hours means that midnight has passed |
| A weak view shows nothing where a danger was confirmed | The alert stays |
| Two drones number their frames alike | The second one keeps its frame, with the drone in the id |
| Drone 2 sees the person that drone 1 saw | Same visit, same alert. The log says "D2 now follows" |
| Drone 2 sees nobody where drone 1 saw somebody | The visit goes on for 2 minutes, then the empty view counts |
| The same description at two places in the same minute | Two people, because nobody runs faster than 7 m a second |
| A picture arrives late | It never ends a visit that was seen later |

**Who flies closer.** The policy chooses "fly closer", then every drone that reported in the last 30 minutes gets a cost:

`cost = metres / 10 + 20 seconds + 1 for every percent of battery below 50 after the flight`

A drone is blocked if 30% battery or less would be left, if it would go below 15 m, if it watches a critical danger (the drone that saw it last stays, as long as it is there), or if it was sent to another place in the last 2 minutes and has not reported since. The lowest cost goes. Speed (10 m a second) and range (60 m for 1%) are *assumed*. If the closer look shows a new danger, such as climbing, that is alerted too.

## Reading notes
1. Gemini gets all notes at once and lists people, vehicles and dangers, with the same name for the same person. It also lists dangers that are not real ("only a poster") with the reason.
2. The word list reads too. If it finds an urgent sign that the AI did not mention at all, a human is asked. A person or vehicle that only the word list found stays if the note is a guess ("maybe a person") or if the AI listed nothing.
3. The fixed rules decide. The AI is never asked whether to alert.

If the answer does not fit the notes, or no AI answers, the word list reads alone, and the page says so. Notes that were read once are remembered (up to 500).

## The order in the control room
Critical first, then high, then medium. Within a level: first what was marked real here before, then unmarked, then what was a false alarm once. After two false alarms and no real one, the rule at that place folds away. For people, only marks for the same description count, so another intruder is never folded away. Critical alerts ignore marks. Marks stay in the visitor's browser and are sent with each request, so the server keeps nothing.

## How sure the agent is
Each look gives a score, where 0.5 says nothing. Scores are added as log odds to a starting value of 30% (*assumed*).

| Sure | Meaning |
|---|---|
| 10% or less | Harmless |
| Between 10% and 80% | Unclear, a second look is considered |
| 60% or more, when it decides | Counts as real, so the rules apply |

In video, scores come from measurement: 80 finds were judged by eye, and each detector score was turned into how often such a find was a real person. Walking also counts as evidence for a person.

Two looks at the same moment are not fully independent, so the real certainty is a little lower than the number shown.

## The learned policy
- **State:** how sure (11 steps), size (4 steps), zoomed or not, looks used, whether flying closer is allowed, and the level of the rule
- **Actions:** zoom, fly closer, decide, ask a human
- **Costs** (*assumed*): missed threat 30 or 15, false alarm 4, asking a human 2, flying closer 1, zoom 0.1
- **Learning:** Q-learning with a table, 300,000 simulated sightings, seconds on a laptop
- **Use:** always the action with the lowest expected cost, so the same input gives the same choice

The strength of a zoom in the simulator was set from the 80 judged finds. The costs stay assumed.

## Safety limits

| Limit | Effect |
|---|---|
| Battery 30% or lower | No flying closer |
| Would go below 15 m | No flying closer |
| No-fly area or recorded video | No flying closer |
| 2 looks used | Only decide or ask a human |

## Tables

| Table | Main fields |
|---|---|
| `frames` | site, id, drone, time, zone, position, altitude, battery, description, second, image |
| `detections` | site, frame, entity, type, name, zone, score, height, how sure, box |
| `entities` | site, type, name, first and last seen |
| `visits` | entity, zone, entered, last seen, lying since, how sure, settled, last drone and its position |
| `events` | site, time, zone, entity, text, frame |
| `alerts` | site, time, zone, rule, level, status, text, advice, frame, last time, most people, drone |
| `looks` | site, frame, step, action, reason, before, after, pictures, drone, seconds, options (what each drone would have cost) |

`frames` is unique by site and id. `settled` means the agent has decided about this visit and does not look again.

## Real video
1. **Sample** one frame a second from the 4K clip.
2. **Detect** in 16 overlapping parts, because small people disappear when the whole frame is made small. The whole frame is also measured, for comparison.
3. **Measure the movement** of the drone with optical flow, so places on the ground stay in place.
4. **Track** by distance, not by overlap: small people do not overlap from one second to the next.
5. **Zoom** on unclear people in restricted areas: a new detection on a cut from the 4K original, 10 times taller than the person. Cuts of 4 and 6 times were worse at telling people from objects.
6. **Second opinion:** Gemini says what is in the zoomed picture. It is asked three times and the middle answer counts. This is one more piece of evidence. The agent adds it up and the fixed rules decide. Without Gemini, the detector's own zoom is used.

## API

| Request | Answer |
|---|---|
| `GET /api/sources`, `/api/sources/{id}` | Recordings, and everything about one |
| `GET /api/search?text&type&zone&source&start&end` | Frames, by free words, object, place and hours, and how the words were understood |
| `POST /api/chat` | The assistant: answer, proof, where to move the screen, and the programs it ran |
| `WS /api/voice` | The same assistant as a conversation, 3 minutes at most |
| `POST /api/find` | The hybrid search: what fits, what comes closest, and how many were left after each step |
| `GET /api/usage` | AI calls and tokens, for this browser and for everyone, and what is left today |
| `POST /api/ask` | One question, answered only from search results. Not used by the website |
| `POST /api/try` | Runs up to 12 frames of up to 3 drones, says who read them, and keeps nothing. With `site` (up to 12 areas and the night hours) the visitor's own rules are used. With `quick` no AI is asked |
| `POST /api/control` | The many-sites night, in the order that fits the given marks |
| `GET /api/overview` | All numbers of the dashboard, counted once from the recordings |
| `GET /api/live/{id}` | A stream of decisions, at most 30 viewers at once |
| `GET /api/results`, `/api/health` | Experiment results. Which AI services are set up |

**How `/api/find` searches:**

1. Every person, vehicle, alert and harmless second look is one entry, linked to all its frames. What each person and vehicle looks like was written down once by Gemini, from up to three of its largest pictures (`python -m secondlook.video.describe`). What the detector got wrong, such as a building taken for a truck, is left out.
2. Exact filters: object, place, recording and time.
3. Three ways to find: facts (a colour belongs to its thing, so "blue shirt" never finds a blue truck), words (SQLite full text, BM25), and meaning (256 numbers from `gemini-embedding-2`, compared by angle).
4. Reciprocal rank fusion puts the three lists together. A fact counts twice.
5. Gemini checks up to 24 different texts and may say that none fits. Equal texts are asked once. It can only choose from the given numbers.
6. Without AI, only what the facts or every single word can prove is shown. The same search is not asked twice.

After a change of the entries, `python -m secondlook.meaning` makes the missing vectors. A test fails if one is missing.

**How AI use is counted:** one row for each question to the AI, with its purpose, tokens and time, never the text. The browser sends a random name that it made up, so a visitor can see their own part. It gives no rights. The limit is shared by all. With `USAGE_FILE` the numbers survive a restart, otherwise they start again.

**How `/api/ask` answers:** search the records, give only those to the AI, and accept the answer only if it names records that were really given. Otherwise the reply is "I have no record of that".

## The assistant

```mermaid
sequenceDiagram
    participant V as Visitor
    participant C as Chat or voice
    participant G as Gemini
    participant R as Safe runner
    V->>C: "Open the most serious alert"
    C->>G: the request, the open page, the list of functions
    G->>R: one small program
    R->>R: alerts(), sort, open_recording()
    R->>G: the result, or the error
    G->>C: answer and ids of the proof
    C->>V: the screen moves, answer, proof, program
```

| The program can | Functions |
|---|---|
| Read | `recordings` `recording` `search` `alerts` `second_looks` `log` `overview` `results` `control_room` |
| Try the agent | `test_agent` |
| Move the screen | `open_page` `show_search` `open_recording` `start_live` `show_test` |
| Show proof | `proof` |

- **Safe runner:** the program is read as a tree, and our own code carries out only the allowed parts. Python never runs it. There is no import, file, network, attribute or endless loop. At most 4,000 characters, 200,000 steps and 25 function calls.
- **No facts in advance:** if a program read something, its first answer is thrown away. The AI must see the result first.
- **Proof:** only records that a program really read can be shown as proof.
- **Checked facts only:** who was where comes from the log after the second look. Counts of the detector are called `raw` and are not given for a place.
- **Voice:** sound goes up with 16,000 and comes back with 24,000 samples a second. The Live API calls the same runner as a tool. When the visitor speaks, the assistant stops.

## Security

| Risk | Protection |
|---|---|
| Keys leak | Only on the server, in files that git ignores. Error messages of AI services are never logged or shown |
| High AI bill | 15 messages and 5 voice calls a minute for each address, and a limit a day for everybody together. A voice call counts as one, lasts 3 minutes at most, and 3 run at once |
| A program of the AI does harm | It can only call the functions above, and none of them changes anything |
| Another website uses the voice line | The address of the page must be ours |
| Listening in secret | The microphone is on only after a click, a moving bar shows it, and closing the window ends it. We store no sound |
| Instructions hidden in text or pictures | Marked as data, cannot close the data block, and AI cannot raise or stop an alert |
| Invented answers | Must name real records |
| Harmful input | Every field has a type, a length and a list of allowed values. Requests over 32 KB are refused |
| Database attacks | Values are never part of the SQL text |
| Attacks on the browser | Only own scripts run, no embedding in other sites, no outside fonts |
| Visitors disturb each other | Recordings are read-only, and each try-out has its own memory |
| Privacy | No face recognition, nobody is named |

Known gap: there is no sign-in, because the demo is public and holds no private data. A real product needs one.
