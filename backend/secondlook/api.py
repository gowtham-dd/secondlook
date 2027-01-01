"""The web server: a read-only view of the results, a search, questions, and a try-out that keeps nothing."""

import os
import re
import threading
import time
from collections import defaultdict, deque
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Query, Request, WebSocket
from fastapi.responses import JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import Field

from . import analyst, control, live, reader, voice
from .agent import Agent, Frame, Look
from .ai import AI
from .assistant import CLOCK, Strict, TryFrame, Type, chat
from .library import MEDIA, PLACES, Library, report
from .rules import Area, Site
from .store import Store
from .usage import VISITOR

WEBSITE = Path(__file__).parents[2] / "frontend" / "dist"
MAX_BODY = 32_000
LIMITS = {"/api/ask": 10, "/api/find": 15, "/api/chat": 15, "/api/voice": 5, "/api/try": 20}  # requests a minute for one address
OTHER_LIMIT = 240
VIEWERS = 30  # live streams at the same time
SPEAKERS = 3  # voice conversations at the same time
ALL_VISITORS = {"/api/ask": 40, "/api/find": 60, "/api/chat": 60, "/api/voice": 10, "/api/try": 200}  # together, so that a faked address does not help
HEADERS = {
    "Content-Security-Policy": "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer",
    "Permissions-Policy": "camera=(), microphone=(self), geolocation=()", "Strict-Transport-Security": "max-age=31536000",
}

class Turn(Strict):
    question: str = Field(max_length=300)
    answer: str = Field(max_length=1000)
    proof: list[Annotated[str, Field(max_length=300)]] = Field([], max_length=12)  # the moments shown with the answer


class Question(Strict):
    question: str = Field(min_length=2, max_length=300)
    source: str | None = Field(None, max_length=60)
    history: list[Turn] = Field([], max_length=4)


class Message(Strict):
    message: str = Field(min_length=1, max_length=500)
    at: str = Field("", max_length=200)  # the page the visitor is on
    history: list[Turn] = Field([], max_length=6)


class Find(Strict):
    text: str = Field(min_length=2, max_length=200)
    type: Type | None = None
    zone: str | None = Field(None, max_length=40)
    source: str | None = Field(None, max_length=60)
    start: str = Field("00:00", pattern=CLOCK)
    end: str = Field("23:59", pattern=CLOCK)


class Mark(Strict):
    alert: int = Field(ge=1, le=10_000)
    real: bool


class Marks(Strict):
    marks: list[Mark] = Field([], max_length=200)


NAME = r"^[a-z][a-z0-9_]{0,29}$"
Allowed = Literal["allowed", "night", "never"]


class OwnArea(Strict):
    """An area that the visitor drew on the model, with the rules for it."""
    id: str = Field(pattern=NAME)
    people: Allowed
    vehicles: Allowed
    linger: int = Field(0, ge=0, le=3600)
    risk: Literal["low", "medium", "high", "critical"]
    x: float = Field(0, ge=-500, le=500)
    y: float = Field(0, ge=-500, le=500)


class OwnSite(Strict):
    areas: list[OwnArea] = Field(min_length=1, max_length=12)
    night_from: int = Field(22, ge=0, le=23)
    night_to: int = Field(6, ge=0, le=23)


class OwnFrame(TryFrame):
    zone: str = Field(pattern=NAME)


class Try(Strict):
    frames: list[OwnFrame] = Field(min_length=1, max_length=12)
    site: OwnSite | None = None
    quick: bool = False  # read by the word list, without AI


CLOSER = {"real": ("It is clearly visible now", 0.92), "harmless": ("Nothing there, only a shadow", 0.05), "still unclear": ("A blurred shape", 0.52)}
LATE = 6 * 60  # minutes. A time that goes back by less is a picture that arrived late. By more, midnight has passed


def try_out(frames: list[TryFrame], ai: AI | None = None, own: OwnSite | None = None) -> dict:
    """Runs the visitor's frames in a store of their own, which is then thrown away. The AI reads the text if it can, and the fixed rules decide.
    With a site of their own, their rules count and not ours."""
    places = {a.id: (a.x, a.y) for a in own.areas} if own else PLACES
    things, reader_name = reader.read_all(ai, [f.description for f in frames]) if ai else ([None] * len(frames), "word list")
    store = Store()
    site = Site(name="try", restricted=frozenset(), night_from=own.night_from, night_to=own.night_to,
                areas={a.id: Area(a.people, a.vehicles, a.linger, a.risk) for a in own.areas}) if own else Site(name="try")
    agent = Agent(store, site)
    day, last = datetime.combine(date.today(), datetime.min.time()), 0
    for i, f in enumerate(frames):
        minute = int(f.time[:2]) * 60 + int(f.time[3:])
        if minute < last - LATE:
            day, last = day + timedelta(days=1), 0
        last = max(last, minute)
        near, far = (CLOSER["real"], CLOSER["still unclear"]) if f.closer == "real from close up" else (CLOSER[f.closer],) * 2
        looks = {} if f.clear else {"zoom": Look(*far, 54), "fly_closer": Look(*near, 45)}
        agent.process(Frame(f"try-{i + 1}", day + timedelta(minutes=minute), f.zone, f.description, 0.95 if f.clear else 0.52,
                            90 if f.clear else 18, altitude=f.altitude, battery=f.battery, looks=looks,
                            x=places[f.zone][0], y=places[f.zone][1], drone=f.drone, things=things[i]))
    return {**report(store, "try"), "read_by": reader_name}


def name_of(visitor: str) -> str:
    """The random name of a browser. Only to count its own AI use, never to let somebody in."""
    return visitor if re.fullmatch(r"[a-z0-9-]{8,40}", visitor) else ""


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

    def address(request: Request | WebSocket) -> str:
        """On Render, the network in front of the server writes this header itself. Elsewhere anyone could write it."""
        return os.environ.get("RENDER") and request.headers.get("cf-connecting-ip") or (request.client.host if request.client else "")

    def busy(request: Request) -> bool:
        path = request.url.path
        return path.startswith("/api/") and (too_many(address(request), path) or path in ALL_VISITORS and too_many("everyone", path))

    @app.middleware("http")
    async def protect(request: Request, call_next):
        answer = None
        VISITOR.set(name_of(request.headers.get("x-visitor", "")))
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
        return {"ok": True, "ai": [s.name for s in ai.services], "voice": ai.speaker() is not None}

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
    def search(text: str = Query("", max_length=200), source: str | None = None, type: Type | None = None, zone: str | None = Query(None, max_length=40),
               start: str = Query("00:00", pattern=CLOCK), end: str = Query("23:59", pattern=CLOCK)):
        known(source)
        return library.search(text, source, type, zone, (start, end))

    @app.post("/api/find")
    def hybrid(body: Find):
        """Facts, words and meaning together, checked by the AI."""
        known(body.source)
        clock = None if (body.start, body.end) == ("00:00", "23:59") else (body.start, body.end)
        return library.entries.search(ai, body.text, body.source, body.type, body.zone, clock)

    @app.get("/api/usage")
    def usage():
        return ai.usage.report(ai.settings.ai_calls_a_day)

    @app.post("/api/ask")
    def ask(body: Question):
        known(body.source)
        return analyst.answer(library.store, ai, body.question, body.source, [t.model_dump() for t in body.history])

    @app.post("/api/chat")
    def assistant(body: Message):
        return chat(library, ai, lambda frames: try_out(frames, ai), body.message, [t.model_dump() for t in body.history], body.at)

    speakers: set[object] = set()

    @app.websocket("/api/voice")
    async def speak(ws: WebSocket, at: str = Query("", max_length=200), me: str = Query("", max_length=40)):
        """The rules above only see normal requests, so the same checks are made here."""
        who, host = address(ws), ws.headers.get("host", "")
        if ws.headers.get("origin", "").partition("://")[2] != host or not host:  # another website must not use a visitor's browser to come in
            return await ws.close(1008)
        await ws.accept()
        VISITOR.set(name_of(me))
        reason = ("Too many requests. Please wait a minute." if too_many(who, "/api/voice") or too_many("everyone", "/api/voice") else
                  "Voice is not set up on this server. You can still type." if not ai.speaker() else
                  "Too many people are talking right now. Please try again soon." if len(speakers) >= SPEAKERS else
                  "The AI has reached its limit for today. You can still type." if not (call := ai.may_call("voice")) else "")
        if reason:
            await ws.send_json({"type": "end", "why": reason})
            return await ws.close()
        speaker, began, used = object(), time.monotonic(), {"read": 0, "written": 0}
        speakers.add(speaker)
        try:
            await voice.talk(ws, ai.speaker(), library, lambda frames: try_out(frames, ai), at, used)
        finally:
            speakers.discard(speaker)
            ai.usage.finish(call, ai.speaker().name if used["read"] or used["written"] else "", used["read"], used["written"], began)

    @app.post("/api/try")
    def try_frames(body: Try):
        if unknown := {f.zone for f in body.frames} - ({a.id for a in body.site.areas} if body.site else set(PLACES)):
            raise HTTPException(422, f"This place is not on the site: {sorted(unknown)[0].replace('_', ' ')}.")
        return try_out(body.frames, None if body.quick else ai, body.site)

    @app.post("/api/control")
    def control_room(body: Marks):
        """The marks stay in the visitor's browser and come with every question, so visitors never see each other's."""
        return control.room({m.alert: m.real for m in body.marks})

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
        return library.results()

    MEDIA.mkdir(exist_ok=True)
    app.mount("/media", StaticFiles(directory=MEDIA))
    if website.exists():
        app.mount("/", StaticFiles(directory=website, html=True))
    return app
