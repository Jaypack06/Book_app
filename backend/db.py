"""Database models and setup.

SQLite via SQLModel — one file (dogear.db) next to this module.
Swap the engine URL for Postgres when this grows up.
"""

from datetime import datetime, timezone
from typing import Optional

from sqlmodel import Field, Session, SQLModel, create_engine, select


def _now() -> datetime:
    return datetime.now(timezone.utc)


class Book(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    title: str
    author: str = ""
    pages: int = 0
    genre: str = "Other"
    cover_url: str = ""  # Open Library cover, or /covers/<file> for a scan
    tokens: int = 0
    days_to_read: Optional[int] = None
    note: str = ""
    created_at: datetime = Field(default_factory=_now)


class Post(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    book_id: Optional[int] = Field(default=None, foreign_key="book.id")
    # Sample friend posts have no book row; they carry display fields instead.
    sample_user: str = ""
    sample_title: str = ""
    sample_author: str = ""
    sample_cover_url: str = ""
    sample_pages: int = 0
    sample_tokens: int = 0
    sample_badge: str = ""
    note: str = ""
    cheers: int = 0
    created_at: datetime = Field(default_factory=_now)


class Profile(SQLModel, table=True):
    id: int = Field(default=1, primary_key=True)
    name: str = "Your name"
    handle: str = "yourhandle"


engine = create_engine("sqlite:///dogear.db")

SAMPLE_POSTS = [
    Post(sample_user="Maya Johnson", sample_title="The Night Circus",
         sample_author="Erin Morgenstern", sample_pages=512, sample_tokens=51,
         sample_badge="Fantasy Voyager", cheers=12,
         sample_cover_url="https://covers.openlibrary.org/b/isbn/9780385534635-M.jpg"),
    Post(sample_user="Leo Park", sample_title="Dune",
         sample_author="Frank Herbert", sample_pages=688, sample_tokens=69,
         sample_badge="", cheers=8,
         sample_cover_url="https://covers.openlibrary.org/b/isbn/9780441172719-M.jpg"),
    Post(sample_user="Sofia Reyes", sample_title="The Midnight Library",
         sample_author="Matt Haig", sample_pages=304, sample_tokens=30,
         sample_badge="", cheers=5,
         sample_cover_url="https://covers.openlibrary.org/b/isbn/9780525559474-M.jpg"),
]


def init_db() -> None:
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        if session.get(Profile, 1) is None:
            session.add(Profile())
        if session.exec(select(Post)).first() is None:
            session.add_all(SAMPLE_POSTS)
        session.commit()


def get_session():
    with Session(engine) as session:
        yield session
