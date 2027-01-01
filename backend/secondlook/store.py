"""The frame index and the memory of the property, in SQLite."""

import sqlite3
import threading
from datetime import datetime

TABLES = """
CREATE TABLE IF NOT EXISTS frames (site TEXT, id TEXT, drone TEXT, time TEXT, zone TEXT, x REAL, y REAL, altitude REAL, battery REAL, description TEXT, second REAL, image TEXT, PRIMARY KEY (site, id));
CREATE INDEX IF NOT EXISTS frames_time ON frames (site, time);
CREATE TABLE IF NOT EXISTS detections (site TEXT, frame TEXT, entity INTEGER, type TEXT, name TEXT, zone TEXT, score REAL, height_px REAL, belief REAL, box TEXT);
CREATE INDEX IF NOT EXISTS detections_type ON detections (site, type);
CREATE TABLE IF NOT EXISTS entities (id INTEGER PRIMARY KEY, site TEXT, type TEXT, name TEXT, first_seen TEXT, last_seen TEXT);
CREATE INDEX IF NOT EXISTS entities_name ON entities (site, type, name);
CREATE TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY, entity INTEGER, zone TEXT, entered TEXT, last_seen TEXT, lying_since TEXT, belief REAL, settled TEXT, since TEXT, left INTEGER DEFAULT 0, drone TEXT, x REAL, y REAL);
CREATE INDEX IF NOT EXISTS visits_entity ON visits (entity);
CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, site TEXT, time TEXT, zone TEXT, entity INTEGER, text TEXT, frame TEXT);
CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY, site TEXT, time TEXT, zone TEXT, rule TEXT, level TEXT, status TEXT, text TEXT, advice TEXT, frame TEXT, last_time TEXT, most INTEGER, visit INTEGER, drone TEXT);
CREATE INDEX IF NOT EXISTS alerts_place ON alerts (site, rule, zone);
CREATE TABLE IF NOT EXISTS looks (id INTEGER PRIMARY KEY, site TEXT, frame TEXT, step INTEGER, action TEXT, reason TEXT, before REAL, after REAL, seen TEXT, seconds INTEGER, zone TEXT, image_before TEXT, image_after TEXT, drone TEXT, options TEXT);
"""


class Store:
    def __init__(self, path: str = ":memory:"):
        self.db = sqlite3.connect(path, check_same_thread=False)
        self.lock = threading.RLock()  # several visitors read at the same time
        self.db.row_factory = sqlite3.Row
        self.db.executescript(TABLES)

    def add(self, table: str, **values) -> int:
        """Table and column names come from the code, never from outside."""
        names = ", ".join(values)
        marks = ", ".join("?" * len(values))
        with self.lock:
            return self.db.execute(f"INSERT INTO {table} ({names}) VALUES ({marks})", tuple(values.values())).lastrowid

    def rows(self, sql: str, *values) -> list[dict]:
        with self.lock:
            return [dict(r) for r in self.db.execute(sql, values)]

    def frames(self, site: str | None = None, type: str | None = None, zone: str | None = None, start: datetime | None = None, end: datetime | None = None,
               clock: tuple[str, str] | None = None, limit: int = 500) -> list[dict]:
        """Search the index by object, place and time."""
        sql, values = "SELECT DISTINCT f.* FROM frames f LEFT JOIN detections d ON d.site = f.site AND d.frame = f.id WHERE 1 = 1", []
        for condition, value in (("f.site = ?", site), ("d.type = ?", type), ("COALESCE(d.zone, f.zone) = ?", zone), ("f.time >= ?", start and start.isoformat()), ("f.time <= ?", end and end.isoformat())):
            if value:
                sql += f" AND {condition}"
                values.append(value)
        if clock:  # hours of any day, such as 22:00 to 06:00
            sql += f" AND (substr(f.time, 12, 5) >= ? {'AND' if clock[0] <= clock[1] else 'OR'} substr(f.time, 12, 5) <= ?)"
            values += clock
        return self.rows(sql + " ORDER BY f.time LIMIT ?", *values, limit)
