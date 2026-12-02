# Dog-Ear

**Read, scan, earn badges.** Dog-Ear is a social reading app: log a book you
finished by scanning its cover, watch the cover fold into a badge on your
profile, earn tokens for the pages you read, and post about it for your
friends.

This repo holds the working codebase:

- `frontend/` — the app UI (HTML, CSS, vanilla JavaScript). Mobile-first,
  works in a phone browser today.
- `backend/` — a Python [FastAPI](https://fastapi.tiangolo.com/) server with
  a SQLite database. Handles books, tokens, badges, posts, cover uploads,
  and book lookups against the free [Open Library](https://openlibrary.org/)
  API.
- `index.html` / `style.css` (repo root) — the original static design mockup
  this project started from, kept for reference.

## Run it

```bash
cd backend
pip install -r requirements.txt
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```

Then open <http://localhost:8000> — on your phone, use your computer's local
IP instead of `localhost` (e.g. `http://192.168.1.20:8000`) while on the same
Wi-Fi. The backend serves the frontend, so there's nothing else to start.

## How the scan works

1. Snap the book's cover (camera or photo library).
2. The app finds the cover's corners in the photo; you can drag them to fix
   the crop.
3. The cover is straightened into a clean rectangle. That cropped image
   becomes the book's cover — and the badge.
4. The backend identifies the book (cover text → Open Library match) and
   fills in title, author, pages, and genre. You confirm or pick from the
   matches.
5. Confirming plays the signature moment: the cover folds, morphs into the
   circular stamp badge, and lands on your profile while your tokens count
   up. Then you can post about it.

## Rules

- **Tokens:** pages ÷ 10, rounded (512 pages = 51 tokens).
- **Badges:** First Book, Ten Books, genre badges at 3 books in a genre
  (Fantasy Voyager, Mystery Sleuth, …), Page Turner (1,000 pages),
  Bookworm (5,000 pages).
- **Streak:** consecutive days with a logged book.

All of this lives in `backend/badges.py` as plain functions — tweak away.

## Roadmap

1. **PWA:** add a manifest + service worker so Dog-Ear installs to the home
   screen and works offline.
2. **Real cover recognition:** `POST /api/identify` currently reads cover
   text with OCR (Tesseract, if installed) and matches it on Open Library.
   The plug-in point for a vision model is marked in `backend/main.py`.
3. **Accounts + friends:** swap SQLite for Postgres, add auth, make the
   feed multi-user.
4. **App stores:** wrap the frontend with
   [Capacitor](https://capacitorjs.com/) for native iOS/Android builds with
   reliable camera access. The Python backend stays as-is.
