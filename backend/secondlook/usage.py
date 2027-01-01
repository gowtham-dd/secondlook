"""How much AI was used, for the profile page. It keeps numbers only, never what was asked or answered."""

import logging
import sqlite3
import threading
import time
from contextvars import ContextVar
from datetime import date, datetime, timedelta

logger = logging.getLogger(__name__)
VISITOR: ContextVar[str] = ContextVar("visitor", default="")  # a random name that the browser made up
KEEP_DAYS, SHOWN_DAYS, RECENT = 30, 7, 12
TABLE = """CREATE TABLE IF NOT EXISTS calls (id INTEGER PRIMARY KEY, day TEXT, time TEXT, visitor TEXT, what TEXT, service TEXT DEFAULT '', read INTEGER DEFAULT 0, written INTEGER DEFAULT 0, ms INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS calls_day ON calls (day);"""


class Usage:
    """One row for each question to the AI. An empty service means that no AI answered."""

    def __init__(self, path: str = ""):
        self.lock = threading.Lock()
        try:
            self.db = self._open(path or ":memory:")
        except sqlite3.Error:  # a server without a disk that can be written
            logger.warning("The usage file cannot be opened, so usage is forgotten at a restart")
            self.db = self._open(":memory:")
        self.db.execute("DELETE FROM calls WHERE day < ?", ((date.today() - timedelta(days=KEEP_DAYS)).isoformat(),))

    @staticmethod
    def _open(path: str) -> sqlite3.Connection:
        db = sqlite3.connect(path, check_same_thread=False, isolation_level=None)
        db.row_factory = sqlite3.Row
        db.executescript(TABLE)
        return db

    def start(self, what: str, limit: int) -> int:
        """The number of the new call, or 0 when the limit of today is reached."""
        now = datetime.now()
        with self.lock:
            if self.db.execute("SELECT COUNT(*) FROM calls WHERE day = ?", (now.date().isoformat(),)).fetchone()[0] >= limit:
                return 0
            return self.db.execute("INSERT INTO calls (day, time, visitor, what) VALUES (?, ?, ?, ?)", (now.date().isoformat(), now.isoformat(timespec="seconds"), VISITOR.get(), what)).lastrowid

    def finish(self, id: int, service: str, read: int, written: int, began: float) -> None:
        with self.lock:
            self.db.execute("UPDATE calls SET service = ?, read = ?, written = ?, ms = ? WHERE id = ?", (service, read, written, round((time.monotonic() - began) * 1000), id))

    def _count(self, where: str, *values) -> dict:
        today, days = date.today(), [(date.today() - timedelta(days=n)).isoformat() for n in reversed(range(SHOWN_DAYS))]

        def rows(sql: str, *more) -> list[dict]:
            return [dict(r) for r in self.db.execute(sql.replace("WHERE", f"WHERE {where} AND"), (*values, *more))]

        now = (today.isoformat(),)
        total = rows("SELECT COUNT(*) AS calls, COALESCE(SUM(read), 0) AS read, COALESCE(SUM(written), 0) AS written, COALESCE(SUM(service = ''), 0) AS unanswered, "
                     "COALESCE(AVG(CASE WHEN service != '' AND what != 'voice' THEN ms END), 0) AS ms FROM calls WHERE day = ?", *now)[0]
        by_hour = {r["hour"]: r["calls"] for r in rows("SELECT CAST(substr(time, 12, 2) AS INTEGER) AS hour, COUNT(*) AS calls FROM calls WHERE day = ? GROUP BY 1", *now)}
        by_day = {r["day"]: r for r in rows("SELECT day, COUNT(*) AS calls, SUM(read + written) AS tokens FROM calls WHERE day >= ? GROUP BY day", days[0])}
        return {**total, "ms": round(total["ms"]), "what": rows("SELECT what, COUNT(*) AS calls, SUM(read + written) AS tokens FROM calls WHERE day = ? GROUP BY what ORDER BY calls DESC, what", *now),
                "services": rows("SELECT service, COUNT(*) AS calls FROM calls WHERE day = ? AND service != '' GROUP BY service ORDER BY calls DESC", *now), "hours": [by_hour.get(h, 0) for h in range(24)],
                "days": [{"day": d, "calls": by_day.get(d, {}).get("calls", 0), "tokens": by_day.get(d, {}).get("tokens", 0)} for d in days],
                "recent": rows(f"SELECT time, what, service, read + written AS tokens, ms FROM calls WHERE day >= ? ORDER BY id DESC LIMIT {RECENT}", days[0])}

    def report(self, limit: int) -> dict:
        """Today and the last week, for this visitor and for everyone. The limit is shared by all."""
        now = datetime.now()
        with self.lock:
            mine, everyone = self._count("visitor = ? AND visitor != ''", VISITOR.get()), self._count("1 = 1")
        midnight = datetime.combine(now.date() + timedelta(days=1), datetime.min.time())
        return {"limit": limit, "used": everyone["calls"], "left": max(0, limit - everyone["calls"]), "now": now.strftime("%H:%M"), "resets_in": round((midnight - now).total_seconds() / 60), "mine": mine, "everyone": everyone}
