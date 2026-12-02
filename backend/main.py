"""Dog-Ear backend: FastAPI + SQLite, serving the frontend too.

Run from this folder:  uvicorn main:app --reload --host 0.0.0.0 --port 8000
"""

import io
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path

import httpx
from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from sqlmodel import Session, select

import badges
from db import Book, Post, Profile, get_session, init_db

BASE = Path(__file__).parent
COVERS_DIR = BASE / "covers"
COVERS_DIR.mkdir(exist_ok=True)

app = FastAPI(title="Dog-Ear")
init_db()

OPEN_LIBRARY = "https://openlibrary.org"

# Map Open Library subject words onto Dog-Ear's genre list.
GENRE_KEYWORDS = {
    "Fantasy": ["fantasy", "magic", "dragons", "wizards"],
    "Mystery": ["mystery", "detective", "crime", "thriller", "suspense"],
    "Sci-fi": ["science fiction", "sci-fi", "dystopian", "space"],
    "Romance": ["romance", "love stories"],
    "Non-fiction": ["biography", "history", "science", "self-help", "business"],
}


def guess_genre(subjects: list[str]) -> str:
    text = " ".join(subjects).lower()
    for genre, words in GENRE_KEYWORDS.items():
        if any(w in text for w in words):
            return genre
    return "Other"


def cover_url_for(doc: dict) -> str:
    if doc.get("cover_i"):
        return f"https://covers.openlibrary.org/b/id/{doc['cover_i']}-M.jpg"
    isbns = doc.get("isbn") or []
    if isbns:
        return f"https://covers.openlibrary.org/b/isbn/{isbns[0]}-M.jpg"
    return ""


def doc_to_book(doc: dict) -> dict:
    return {
        "title": doc.get("title", ""),
        "author": ", ".join(doc.get("author_name") or []),
        "pages": doc.get("number_of_pages_median") or 0,
        "genre": guess_genre(doc.get("subject") or []),
        "cover_url": cover_url_for(doc),
    }


async def open_library_search(query: str, limit: int = 8) -> list[dict]:
    """Search Open Library. Returns [] if the lookup fails for any reason —
    a flaky network should never take the app down with it."""
    params = {
        "q": query,
        "limit": limit,
        "fields": "title,author_name,number_of_pages_median,cover_i,isbn,subject",
    }
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(f"{OPEN_LIBRARY}/search.json", params=params)
            resp.raise_for_status()
    except httpx.HTTPError:
        return []
    return [doc_to_book(d) for d in resp.json().get("docs", [])]


# ---------------------------------------------------------------- profile

@app.get("/api/profile")
def read_profile(session: Session = Depends(get_session)):
    profile = session.get(Profile, 1)
    books = session.exec(select(Book)).all()
    return {
        "name": profile.name,
        "handle": profile.handle,
        "stats": {
            "books": len(books),
            "pages": sum(b.pages for b in books),
            "tokens": sum(b.tokens for b in books),
            "streak": current_streak(books),
        },
        "badges": badges.badge_catalog(books),
    }


class ProfileIn(BaseModel):
    name: str
    handle: str


@app.put("/api/profile")
def update_profile(data: ProfileIn, session: Session = Depends(get_session)):
    profile = session.get(Profile, 1)
    profile.name = data.name.strip() or profile.name
    profile.handle = data.handle.strip().lstrip("@") or profile.handle
    session.add(profile)
    session.commit()
    return {"ok": True}


def current_streak(books: list[Book]) -> int:
    """Consecutive days with a logged book, ending today or yesterday."""
    from datetime import timedelta

    days = {b.created_at.date() for b in books}
    if not days:
        return 0
    today = datetime.now(timezone.utc).date()
    # A streak is still alive if the last log was today or yesterday.
    cursor = today if today in days else today - timedelta(days=1)
    if cursor not in days:
        return 0
    streak = 0
    while cursor in days:
        streak += 1
        cursor -= timedelta(days=1)
    return streak


# ------------------------------------------------------------------ books

class BookIn(BaseModel):
    title: str
    author: str = ""
    pages: int = 0
    genre: str = "Other"
    cover_url: str = ""
    days_to_read: int | None = None
    note: str = ""


@app.get("/api/books")
def list_books(session: Session = Depends(get_session)):
    books = session.exec(select(Book).order_by(Book.created_at.desc())).all()
    return [b.model_dump() for b in books]


@app.post("/api/books")
def log_book(data: BookIn, session: Session = Depends(get_session)):
    before = badges.badge_catalog(session.exec(select(Book)).all())
    book = Book(**data.model_dump(), tokens=badges.tokens_for(data.pages))
    session.add(book)
    session.commit()
    session.refresh(book)
    after = badges.badge_catalog(session.exec(select(Book)).all())
    return {"book": book.model_dump(),
            "new_badges": badges.newly_earned(before, after)}


@app.delete("/api/books/{book_id}")
def delete_book(book_id: int, session: Session = Depends(get_session)):
    book = session.get(Book, book_id)
    if book is None:
        raise HTTPException(404, "Book not found")
    session.delete(book)
    session.commit()
    return {"ok": True}


# ------------------------------------------------------------------ posts

def post_to_dict(post: Post, session: Session) -> dict:
    if post.book_id:
        book = session.get(Book, post.book_id)
        profile = session.get(Profile, 1)
        return {
            "id": post.id, "user": profile.name, "mine": True,
            "title": book.title, "author": book.author, "pages": book.pages,
            "tokens": book.tokens, "cover_url": book.cover_url,
            "badge": "", "note": post.note, "cheers": post.cheers,
            "created_at": post.created_at.isoformat(),
        }
    return {
        "id": post.id, "user": post.sample_user, "mine": False,
        "title": post.sample_title, "author": post.sample_author,
        "pages": post.sample_pages, "tokens": post.sample_tokens,
        "cover_url": post.sample_cover_url, "badge": post.sample_badge,
        "note": post.note, "cheers": post.cheers,
        "created_at": post.created_at.isoformat(),
    }


@app.get("/api/feed")
def feed(session: Session = Depends(get_session)):
    posts = session.exec(select(Post).order_by(Post.created_at.desc())).all()
    return [post_to_dict(p, session) for p in posts]


class PostIn(BaseModel):
    book_id: int
    note: str = ""


@app.post("/api/posts")
def create_post(data: PostIn, session: Session = Depends(get_session)):
    if session.get(Book, data.book_id) is None:
        raise HTTPException(404, "Book not found")
    post = Post(book_id=data.book_id, note=data.note)
    session.add(post)
    session.commit()
    session.refresh(post)
    return post_to_dict(post, session)


@app.post("/api/posts/{post_id}/cheer")
def cheer(post_id: int, session: Session = Depends(get_session)):
    post = session.get(Post, post_id)
    if post is None:
        raise HTTPException(404, "Post not found")
    post.cheers += 1
    session.add(post)
    session.commit()
    return {"cheers": post.cheers}


# ------------------------------------------------------------- book lookup

@app.get("/api/search")
async def search(q: str):
    return await open_library_search(q)


@app.get("/api/isbn/{isbn}")
async def isbn_lookup(isbn: str):
    isbn = re.sub(r"[^0-9Xx]", "", isbn)
    results = await open_library_search(f"isbn:{isbn}", limit=1)
    if not results:
        raise HTTPException(404, "No book found for that ISBN")
    return results[0]


# ------------------------------------------------------------ cover images

@app.post("/api/covers")
async def upload_cover(file: UploadFile = File(...)):
    """Store a cropped cover image; returns its URL."""
    name = f"{uuid.uuid4().hex}.jpg"
    (COVERS_DIR / name).write_bytes(await file.read())
    return {"url": f"/covers/{name}"}


@app.post("/api/identify")
async def identify_cover(file: UploadFile = File(...)):
    """Identify a book from a cover photo.

    Current route: OCR the cover text (Tesseract via pytesseract, if
    installed), then match the text on Open Library.

    VISION PLUG-IN POINT: replace ocr_cover_text() with a call to a vision
    model that returns {"title": ..., "author": ...} from the image bytes —
    the Open Library matching below stays the same.
    """
    image_bytes = await file.read()
    text = ocr_cover_text(image_bytes)
    if not text:
        return {"candidates": [], "ocr_text": "",
                "hint": "Couldn't read the cover — try search instead."}
    candidates = await open_library_search(text, limit=3)
    return {"candidates": candidates, "ocr_text": text}


def ocr_cover_text(image_bytes: bytes) -> str:
    try:
        import pytesseract
        from PIL import Image
    except ImportError:
        return ""
    try:
        text = pytesseract.image_to_string(Image.open(io.BytesIO(image_bytes)))
    except Exception:
        return ""
    # Keep the longest lines — usually the title and author.
    lines = [ln.strip() for ln in text.splitlines() if len(ln.strip()) > 2]
    lines.sort(key=len, reverse=True)
    return " ".join(lines[:3])


# ------------------------------------------------------------------ static

app.mount("/covers", StaticFiles(directory=COVERS_DIR), name="covers")
app.mount("/", StaticFiles(directory=BASE.parent / "frontend", html=True),
          name="frontend")
