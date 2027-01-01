"""The web server: a read-only view of the results, a search, questions, and a try-out that keeps nothing."""

import json
import os
import threading
import time
from collections import defaultdict, deque
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field

from . import analyst, live
from .agent import Agent, Frame, Look
from .ai import AI
from .library import HERE, MEDIA, Library, report
from .rules import Site
from .store import Store

WEBSITE = Path(__file__).parents[2] / "frontend" / "dist"
MAX_BODY = 32_000
CLOCK = r"^([01]\d|2[0-3]):[0-5]\d$"
LIMITS = {"/api/ask": 10, "/api/try": 20}  # requests a minute for one address
OTHER_LIMIT = 240
VIEWERS = 30  # live streams at the same time
ALL_VISITORS = {"/api/ask": 40, "/api/try": 200}  # together, so that a faked address does not help
HEADERS = {
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()", "Strict-Transport-Security": "max-age=31536000",
}
Type = Literal["person", "car", "truck", "van", "motorcycle", "fire", "hazard", "weapon", "break_in", "crowd", "unread"]
Zone = Literal["main_gate", "garage", "fence", "storage"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class Turn(Strict):
    question: str = Field(max_length=300)
    answer: str = Field(max_length=1000)


class Question(Strict):
    question: str = Field(min_length=2, max_length=300)
    source: str | None = Field(None, max_length=60)
    history: list[Turn] = Field([], max_length=4)


class TryFrame(Strict):
    time: str = Field(pattern=CLOCK)
    zone: Zone
    description: str = Field(min_length=3, max_length=200)
    clear: bool = True
    closer: Literal["real", "harmless", "still unclear"] = "real"  # what a closer look would show
    battery: float = Field(80, ge=0, le=100)
    altitude: float = Field(40, ge=5, le=120)


class Try(Strict):
    frames: list[TryFrame] = Field(min_length=1, max_length=12)


CLOSER = {"real": ("It is clearly visible now", 0.92), "harmless": ("Nothing there, only a shadow", 0.05), "still unclear": ("A blurred shape", 0.52)}


def try_out(body: Try) -> dict:
    """Runs the visitor's frames in a store of their own, which is then thrown away."""
    store = Store()
    agent = Agent(store, Site(name="try"))
    day, last = datetime.combine(date.today(), datetime.min.time()), ""
    for i, f in enumerate(body.frames):
        if f.time < last:  # past midnight
            day += timedelta(days=1)
        last = f.time
        text, score = CLOSER[f.closer]
        looks = {} if f.clear else {"zoom": Look(text, score, 54), "fly_closer": Look(text, score, 45)}
        agent.process(Frame(f"try-{i + 1}", day + timedelta(hours=int(f.time[:2]), minutes=int(f.time[3:])), f.zone, f.description, 0.95 if f.clear else 0.52,
                            90 if f.clear else 18, altitude=f.altitude, battery=f.battery, looks=looks))
    return report(store, "try")


def create_app(ai: AI | None = None, website: Path = WEBSITE) -> FastAPI:
    app = FastAPI(title="SecondLook", docs_url=None, redoc_url=None, openapi_url=None)
    ai = ai or AI()
    threading.Thread(target=ai.warm_up, daemon=True).start()
    library = Library(ai)
    calls: dict[tuple, deque] = defaultdict(deque)

    def too_many(address: str, path: str) -> bool:
        group = path if path in LIMITS else "other"
        now, seen = time.monotonic(), calls[address, group]
        while seen and now - seen[0] > 60:
            seen.popleft()
        if len(calls) > 5_000:
            for k in [k for k, v in calls.items() if not v or now - v[-1] > 60]:
                del calls[k]
        seen.append(now)
        return len(seen) > (ALL_VISITORS[group] if address == "everyone" else LIMITS.get(group, OTHER_LIMIT))

    def address(request: Request) -> str:
        """On Render, the network in front of the server writes this header itself. Elsewhere anyone could write it."""
        return os.environ.get("RENDER") and request.headers.get("cf-connecting-ip") or (request.client.host if request.client else "")

    def busy(request: Request) -> bool:
        path = request.url.path
        return path.startswith("/api/") and (too_many(address(request), path) or path in ALL_VISITORS and too_many("everyone", path))

    @app.middleware("http")
    async def protect(request: Request, call_next):
        answer = None
        if busy(request):
            answer = JSONResponse({"detail": "Too many requests. Please wait a minute."}, 429)
        elif request.method == "POST":
            size = request.headers.get("content-length", "")
            if not size.isdigit():
                answer = JSONResponse({"detail": "The size of the request is missing."}, 411)
            elif int(size) > MAX_BODY:
                answer = JSONResponse({"detail": "The request is too large."}, 413)
        answer = answer or await call_next(request)
        answer.headers.update(HEADERS)
        if request.url.path.startswith("/api/"):
            answer.headers["Cache-Control"] = "no-store"
        return answer

    def known(source: str | None) -> str | None:
        if source and source not in library.sources:
            raise HTTPException(404, "This recording does not exist.")
        return source

    @app.get("/api/health")
    def health():
        return {"ok": True, "ai": [s.name for s in ai.services]}

    @app.get("/api/sources")
    def sources():
        return library.list()

    @app.get("/api/overview")
    def overview():
        return library.overview()

    @app.get("/api/sources/{id}")
    def source(id: str):
        return library.show(known(id))

    @app.get("/api/search")
    def search(source: str | None = None, type: Type | None = None, zone: str | None = Query(None, max_length=40),
               start: str = Query("00:00", pattern=CLOCK), end: str = Query("23:59", pattern=CLOCK)):
        known(source)
        with library.lock:
            found = library.store.frames(source, type, zone, clock=(start, end), limit=200)
        return [{**f, "source": f["site"], "title": library.sources[f["site"]]["title"]} for f in found]

    @app.post("/api/ask")
    def ask(body: Question):
        known(body.source)
        return analyst.answer(library.store, ai, body.question, body.source, [t.model_dump() for t in body.history])

    @app.post("/api/try")
    def try_frames(body: Try):
        return try_out(body)

    viewers: set[object] = set()

    @app.get("/api/live/{id}")
    def watch_live(id: str):
        if id != "patrol":
            known(id)
        if len(viewers) >= VIEWERS:
            raise HTTPException(503, "Too many people are watching live. Please try again soon.")

        async def watched():
            me = object()
            viewers.add(me)
            try:
                async for part in live.stream(id, 2.4 if id == "patrol" or library.sources[id]["kind"] == "text" else 1):
                    yield part
            finally:
                viewers.discard(me)

        return StreamingResponse(watched(), media_type="text/event-stream", headers={"X-Accel-Buffering": "no"})

    @app.get("/api/results")
    def results():
        return json.loads((HERE / "results.json").read_text(encoding="utf-8"))

    MEDIA.mkdir(exist_ok=True)
    app.mount("/media", StaticFiles(directory=MEDIA))
    if website.exists():
        app.mount("/", StaticFiles(directory=website, html=True))
    return app
