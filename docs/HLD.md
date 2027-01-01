# High-level design

How the parts of SecondLook fit together, and why. Details of each part are in [LLD.md](LLD.md).

## The idea: a funnel
Each step is smarter and costlier than the one before, and handles fewer frames.

```mermaid
flowchart TD
    A["1. Every sampled frame<br/>detector and memory"] --> B["2. Unclear and it would matter<br/>second look"]
    B --> C["3. Still unclear<br/>a human decides"]
    A --> D["4. On request<br/>AI describes, summarises, answers"]
```

## Version 1

```mermaid
flowchart LR
    subgraph Laptop["On a laptop, once for each video"]
        V[4K drone video] --> D[Detector and tracker]
        D --> Z[Zoomed second views]
        Z --> O[Second opinion<br/>by Gemini]
        V --> C[Captions by Gemini]
    end
    subgraph Server["Web server"]
        F[Saved detections<br/>and text scenarios] --> AG[Agent]
        AG <--> S{Safety limits}
        S <--> RL[Learned policy]
        AG <--> FL[Fleet: who flies closer]
        RD[Reader] --> AG
        RD <--> AI
        CR[Control room<br/>of many sites]
        DB --> CR
        AG --> R[Alert rules]
        AG --> DB[(Frame index<br/>and memory)]
        R --> DB
        DB --> Q[Search and assistant]
        Q <--> AI[Gemini, then Groq]
        Q <--> LV[Gemini Live<br/>for voice]
    end
    O --> F
    C --> F
    DB --> W[Story, dashboard<br/>and replay]
    Q --> W
```

| Part | Job | Uses AI? |
|---|---|---|
| Detector and tracker | Finds people and vehicles, and follows them while the drone moves | Yes, D-FINE-M |
| Memory and index | Keeps frames, objects, visits and events | No |
| Learned policy | Picks zoom, fly closer, decide or ask a human | Yes, Q-learning |
| Fleet | Picks the drone that flies closer, by distance, battery and duty | **No** |
| Reader | Says what is in a written note. Used for notes that visitors write | Yes, Gemini, or a word list without AI |
| Control room | Puts the alerts of many sites in order, and learns the order from marks | No |
| Safety limits | Removes actions that are not allowed, before the policy chooses | **No** |
| Second opinion | Says what a zoomed picture shows, as evidence | Yes, Gemini |
| Alert rules | Decide when to alert | **No** |
| Assistant | Operates the website and answers, by text or voice, through small programs | Yes, Gemini |
| Analyst | Describes, summarises and answers from the records | Yes, Gemini or Groq |

## Main decisions

| Decision | Reason | What it costs |
|---|---|---|
| Rules decide alerts, not AI | The same event always gives the same alert, and it can be tested | New kinds of danger need a new rule |
| The AI reads, the rules decide | A word list fails on "he leans on the crowbar". An AI that also decides could be talked out of an alert | One AI call for each new note, about a second. Without AI, much more goes to a human |
| If the word list finds a danger and the AI does not mention it, a human is asked | Two readers that disagree must not end in silence | A few extra questions |
| The policy decides *whether* to fly closer, a short sum decides *who* | Flight time and battery can be checked by hand, so there is nothing to learn | The sum uses assumed speed and range |
| One memory for all drones of a site | One incident gives one alert, whoever sees it | Frames of one site must be handled in order |
| Marks change the order of alerts, never the alerts | A guard who clicks too fast must not switch off a danger | The list still holds everything |
| Videos are analysed on a laptop | The detector needs about 335 MB and over a second a frame on one CPU thread, and a small server has 512 MB and a fraction of a CPU | The website shows recordings, not a live camera |
| Search uses stored facts first, then words and meaning, and the AI checks the candidates | A search by meaning alone always returns something, even if nothing fits | Two AI calls for a search. Without AI, facts and words still work |
| Vectors live in SQLite, one for each person, vehicle and event | There are some hundred entries, not millions. Frames of one person would be nearly equal | At large scale they move to PostgreSQL with pgvector |
| The agent itself runs on the server | Memory, rules, policy and search are light, so visitors can try them live | None |
| SQLite in memory, rebuilt at start | Small servers lose local files on restart, and the demo data never changes | Not for real use, see below |
| One server for the API and the website | One address, one deployment, strict browser policy | They scale together |
| The story is told in 3D, drawn in the browser | A moving picture explains "look again" faster than text, and the server does no extra work | About 140 KB more to load, only on two pages, and a still picture for browsers without 3D |
| The assistant writes one program instead of calling tools one by one ("code mode") | "Which recording has the most alerts?" needs reading, counting and comparing. One program does that in one step, and counts exactly | We need our own safe runner for the programs |
| Voice goes through our server, not from the browser to Google | The key stays on the server, and limits apply | The server passes the sound on, so only 3 people can talk at once |
| AI is optional everywhere | The site keeps working if an AI service is down | Plainer sentences without it |

## When something fails

| Failure | What happens |
|---|---|
| Gemini does not answer | A stuck call is given up after 12 seconds and tried once more. Then Groq, then plain search results and simple orders |
| The AI writes a program with a mistake | The error goes back to it, up to four rounds. A failed program never moves the screen |
| Voice is lost or the microphone is refused | The reason is shown, and typing still works |
| A closer look gives no picture | A human is asked |
| Battery at 30% or lower | No flying closer. Zoom is still allowed |
| A drone is silent for 30 minutes | It is not sent anywhere |
| Nobody may fly closer | A human is asked, and the reason lists every drone |
| Two drones disagree whether somebody is there | For 2 minutes, the one that sees somebody is believed |
| The same danger is seen again and again | One alert, updated |
| The same frame arrives twice | It is ignored |
| Writing in a picture or a question says "ignore the rules" | It is treated as data. Rules never read it as an instruction |

Fire, weapons and break-ins are not known to the detector. In version 1 they are found only in text frames.

## Growing to many sites
*Assumed*: 4 hours of flying a day for each site, 1 frame a second.

| | 1 site | 100 sites | 1,000 sites |
|---|---|---|---|
| Frames a day | 14,400 | 1.44 million | 14.4 million |
| Average frames a second | 0.2 | 17 | 167 |

| Part | Version 1 | At scale |
|---|---|---|
| Frames | Files | A queue split by site, so each site stays in order |
| Detector | Laptop CPU | GPU workers, or a computer in the dock |
| Database | SQLite in memory | PostgreSQL, split by time |
| Pictures | Local folder | Object storage, event pictures kept longest |
| Agent, rules, policy, safety | **Same code** | **Same code**, one worker for a group of sites |

**Measured so far:** one processor core handles about 190 frames a second with 100 sites (agent only, without the detector). The control room shows 12 invented sites with 27 drones: 444 reports in under a second. More than that has not been tried.

Every record already carries its site, drone and time, which is what makes the split possible. When there is too much load, AI captions are dropped first and detection and rules last.

## Environments

| Branch | Environment | How changes arrive |
|---|---|---|
| `develop` | Staging | Pull request from a feature branch, after the tests pass |
| `main` | Production | Pull request from `develop` for each version |
