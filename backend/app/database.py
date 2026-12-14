from __future__ import annotations

from typing import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker

from .config import settings
from .models import Base

def _normalize_database_url(url: str) -> str:
    url = (url or "").strip()
    scheme, separator, rest = url.partition("://")
    if not separator:
        return url
    if scheme in {"postgres", "postgresql", "postgresql+psycop", "postgresql+psycopg"}:
        return f"postgresql+psycopg://{rest}"
    return url


database_url = _normalize_database_url(settings.database_url)

connect_args = {"check_same_thread": False} if database_url.startswith("sqlite") else {}
engine = create_engine(database_url, connect_args=connect_args, pool_pre_ping=True)


if database_url.startswith("sqlite"):

    @event.listens_for(engine, "connect")
    def _sqlite_pragmas(dbapi_connection, _):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()


SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False, class_=Session)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    Base.metadata.create_all(bind=engine)
    _ensure_schema()


def _ensure_schema() -> None:
    """Add columns introduced after a database was first created.

    create_all() never alters existing tables, and production may run on a
    long-lived Postgres instance, so apply tiny idempotent migrations here.
    """
    from sqlalchemy import inspect, text

    inspector = inspect(engine)
    if "habits" not in inspector.get_table_names():
        return
    columns = {column["name"] for column in inspector.get_columns("habits")}
    if "paused_until" not in columns:
        with engine.begin() as connection:
            connection.execute(text("ALTER TABLE habits ADD COLUMN paused_until DATE"))
