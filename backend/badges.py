"""Token and badge rules for Dog-Ear.

Pure functions with no I/O, so they're easy to test and tweak.
A "book" here is anything with .genre and .pages (or dict keys).
"""

GENRE_BADGES = {
    "Fantasy": ("fantasy_voyager", "Fantasy Voyager"),
    "Mystery": ("mystery_sleuth", "Mystery Sleuth"),
    "Sci-fi": ("scifi_explorer", "Sci-Fi Explorer"),
    "Romance": ("romance_reader", "Romance Reader"),
    "Non-fiction": ("nonfiction_navigator", "Non-Fiction Navigator"),
}
GENRE_BADGE_THRESHOLD = 3  # books in a genre to earn its badge


def tokens_for(pages: int) -> int:
    """One token per 10 pages, rounded, minimum 1."""
    return max(1, round((pages or 0) / 10))


def _get(book, key):
    return book[key] if isinstance(book, dict) else getattr(book, key)


def badge_catalog(books) -> list[dict]:
    """Every badge with its earned status and progress."""
    books = list(books)
    total_books = len(books)
    total_pages = sum(_get(b, "pages") or 0 for b in books)

    genre_counts: dict[str, int] = {}
    for b in books:
        genre = _get(b, "genre")
        if genre:
            genre_counts[genre] = genre_counts.get(genre, 0) + 1

    badges = [
        {"id": "first_book", "name": "First Book",
         "earned": total_books >= 1, "progress": min(total_books, 1), "target": 1},
        {"id": "ten_books", "name": "Ten Books",
         "earned": total_books >= 10, "progress": min(total_books, 10), "target": 10},
        {"id": "page_turner", "name": "Page Turner",
         "earned": total_pages >= 1000, "progress": min(total_pages, 1000), "target": 1000},
        {"id": "bookworm", "name": "Bookworm",
         "earned": total_pages >= 5000, "progress": min(total_pages, 5000), "target": 5000},
    ]
    for genre, (badge_id, name) in GENRE_BADGES.items():
        count = genre_counts.get(genre, 0)
        badges.append({
            "id": badge_id, "name": name,
            "earned": count >= GENRE_BADGE_THRESHOLD,
            "progress": min(count, GENRE_BADGE_THRESHOLD),
            "target": GENRE_BADGE_THRESHOLD,
        })
    return badges


def newly_earned(before: list[dict], after: list[dict]) -> list[dict]:
    """Badges earned in `after` that weren't earned in `before`."""
    before_ids = {b["id"] for b in before if b["earned"]}
    return [b for b in after if b["earned"] and b["id"] not in before_ids]
