# SecondLook

**A drone security analyst that checks before it alerts.**

Most systems analyse what the drone saw. SecondLook also decides where it should look next. When a sighting is unclear and would matter, it looks again before it wakes anyone up. Critical dangers are reported at once.

**[Open the live app](https://secondlook-4jg8.onrender.com)** (the free server sleeps when nobody visits, so the first page can take about a minute)

![The example site in 3D](frontend/public/world.jpg)

## What it does
- **Story:** a 3D flight over an example site that explains the idea in pictures
- **Live:** one agent leads three drones through a night, one frame at a time. When a zoom is not enough, it sends the best drone closer and says why the others stay. Or watch it work on a real video
- **Control room:** 12 sites and 27 drones on one screen, the alert that matters most on top, and a "false alarm" button that teaches the list
- **Dashboard:** key numbers, a 3D map with alerts, people and vehicles over time, and how second looks ended
- **Replay:** real drone video with the people and vehicles it found, its alerts, and every second look with the reason
- **Search:** type "guy in a blue shirt". Facts, words and meaning find candidates, and the AI checks each one. "Nothing fits" is an answer too
- **AI usage:** the person button at the top right shows how many AI calls were used, for what, and how many are left today
- **Assistant:** opened from the dashboard, by text or by voice. "Open the most serious alert", "Test smoke at the storage at 2 pm", "What objects were in the crowd video?" It moves the screen for you, shows its proof, and offers things to click on every page
- **Show me around:** a spoken tour of twenty-three short parts. The drone flies over the real pages, lights up the part it talks about, clicks with a visible pointer, types a search and a test case for you, and goes on by itself. It works without any AI key
- **My site:** choose your land (warehouse, farm, solar park, building site or empty land) in 3D, click an area, and say who may be there, when, and how risky it is. Then send a person, a truck or smoke there and see what the agent decides with your rules
- **Try it:** write what a drone sees, in your own words or language. Gemini reads it, and fixed rules decide. Below it, three real cases show a second look step by step on the real video

## How it works

```mermaid
flowchart LR
    V[Video or text frames] --> M[Memory and<br/>frame index]
    M --> U{Unclear and<br/>would matter?}
    U -- yes --> S[Safety limits] --> P[Trained policy:<br/>zoom, fly closer,<br/>decide or ask a human] --> M
    P -- fly closer --> W[Best placed drone] --> M
    U -- no --> R[Fixed alert rules]
    R --> D[Dashboard and<br/>control room]
    M --> Q[Search and assistant,<br/>by text or voice] --> D
```

The policy is trained with reinforcement learning. Alerts come from fixed rules. AI only says what is in a note or a picture, never whether to alert.

## Results

| Question | Result |
|---|---|
| Does zooming help tell people from objects? | Yes, separation rose from 0.60 to 0.86 (0.5 is guessing), on 80 finds judged by eye |
| Can Gemini tell people from objects in the zoomed picture? | 79 of 80 right, where the detector alone separates them with 0.86. The answers it is checked against came from another AI, not yet from a person |
| People reported on three real clips | 29 if every first look counts, 22 after watching first, 19 after the second look, 16 after comparing several moments, 3 alerts after grouping. None of the 3 is known to be wrong |
| What did the second look do there? | It cleared 5 of 6 "people" on a roof that were only vents. The sixth went when two different AI checks agreed. It also found one person on the road who was missed before |
| 60 written cases that the system had never seen | AI reader with fixed rules: 60 right. Word list, used when no AI answers: 25 right, 21 passed to a human, 9 missed without a word |
| How often can a drone fly closer when it is needed? | 58% if only the drone that saw it may go, 90% if the best of three goes. In a simulation with assumed numbers |
| Trained policy (RL) against a tuned handwritten rule | Almost equal: cost 1.04 against 1.06. In a simulator with assumed numbers |

All experiments, including what did not work, are in [docs/DECISIONS.md](docs/DECISIONS.md).

## Run it
You need [uv](https://docs.astral.sh/uv/) and Node.js 24.

```bash
cd frontend
npm ci
npm run build
cd ../backend
uv sync --no-group video
uv run --no-sync uvicorn secondlook.api:create_app --factory
```

Open http://localhost:8000. AI is optional: copy `backend/.env.example` to `backend/.env` and add your keys. Without them, the assistant follows simple orders and answers from plain search, and there is no voice.

| In `backend` | Command |
|---|---|
| Tests | `uv run --no-sync pytest` |
| Scenarios in the terminal | `uv run --no-sync python -m secondlook demo` |
| Reading of 110 written cases, with and without AI | `uv run --no-sync python -m checks.reading` |
| What each step does on the real videos | `uv run --no-sync python -m checks.steps` |
| Compare the policies | `uv run --no-sync python -m secondlook compare` |
| Train again | `uv run --no-sync python -m secondlook train` |
| Second opinion and captions by Gemini | `uv run python -m secondlook.video.opinion`, then `uv run python -m secondlook describe` |

## Documents

| Document | What is in it |
|---|---|
| [Feature spec](docs/FEATURE_SPEC.md) | The value, requirements, alert rules and test scenarios |
| [High-level design](docs/HLD.md) | The parts, the main decisions, failures and growth |
| [Low-level design](docs/LLD.md) | Agent loop, policy, tables, API and security |
| [Decisions and results](docs/DECISIONS.md) | Prompts, choices and measurements |

## Branches
`main` is the released version and `develop` is the next one. Each large part gets one `feature/` branch and arrives by pull request after the tests pass. Render runs `main` as production and `develop` as staging (`render.yaml`).

## Credits
- Drone video: [MEVA](https://mevadata.org), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), shortened and made smaller
- Detector: [D-FINE](https://github.com/Peterande/D-FINE), Apache 2.0
- The idea of looking twice grew out of NEXUS AI, an earlier team project

Telemetry, site rules and text scenarios are simulated.
