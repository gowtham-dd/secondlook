"""The frame index and the memory of the property, in SQLite."""

import sqlite3
from datetime import datetime

TABLES = """
CREATE TABLE IF NOT EXISTS frames (site TEXT, id TEXT, time TEXT, zone TEXT, x REAL, y REAL, altitude REAL, battery REAL, description TEXT, PRIMARY KEY (site, id));
CREATE INDEX IF NOT EXISTS frames_time ON frames (site, time);
CREATE TABLE IF NOT EXISTS detections (site TEXT, frame TEXT, entity INTEGER, type TEXT, name TEXT, score REAL, height_px REAL, belief REAL);
CREATE INDEX IF NOT EXISTS detections_type ON detections (site, type);
CREATE TABLE IF NOT EXISTS entities (id INTEGER PRIMARY KEY, site TEXT, type TEXT, name TEXT, first_seen TEXT, last_seen TEXT);
CREATE TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY, entity INTEGER, zone TEXT, entered TEXT, last_seen TEXT, lying_since TEXT, belief REAL);
CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, site TEXT, time TEXT, zone TEXT, entity INTEGER, text TEXT, frame TEXT);
CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY, site TEXT, time TEXT, zone TEXT, rule TEXT, level TEXT, status TEXT, text TEXT, advice TEXT, visit INTEGER, frame TEXT, UNIQUE (visit, rule));
CREATE TABLE IF NOT EXISTS looks (id INTEGER PRIMARY KEY, site TEXT, frame TEXT, step INTEGER, action TEXT, reason TEXT, before REAL, after REAL, seen TEXT, seconds INTEGER);
"""


class Store:
    def __init__(self, path: str = ":memory:"):
        self.db = sqlite3.connect(path)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(TABLES)

    def add(self, table: str, **values) -> int:
        """Table and column names come from the code, never from outside."""
        names = ", ".join(values)
        marks = ", ".join("?" * len(values))
        return self.db.execute(f"INSERT INTO {table} ({names}) VALUES ({marks})", tuple(values.values())).lastrowid

    def rows(self, sql: str, *values) -> list[dict]:
        return [dict(r) for r in self.db.execute(sql, values)]

    def frames(self, site: str, type: str | None = None, zone: str | None = None, start: datetime | None = None, end: datetime | None = None) -> list[dict]:
        """Search the index by object, place and time."""
        sql, values = "SELECT DISTINCT f.* FROM frames f LEFT JOIN detections d ON d.site = f.site AND d.frame = f.id WHERE f.site = ?", [site]
        for condition, value in (("d.type = ?", type), ("f.zone = ?", zone), ("f.time >= ?", start and start.isoformat()), ("f.time <= ?", end and end.isoformat())):
            if value:
                sql += f" AND {condition}"
                values.append(value)
        return self.rows(sql + " ORDER BY f.time", *values)
