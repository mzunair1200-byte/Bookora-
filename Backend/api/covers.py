"""Find a cover image for a book on Open Library (free, no API key).

Best effort: any network problem or "no match" returns None, and the app falls
back to its generated typographic cover. Never raises.
"""
import logging

import httpx

log = logging.getLogger(__name__)

SEARCH_URL = "https://openlibrary.org/search.json"
COVER_BY_ID = "https://covers.openlibrary.org/b/id/{id}-L.jpg"
COVER_BY_ISBN = "https://covers.openlibrary.org/b/isbn/{isbn}-L.jpg"
TIMEOUT = httpx.Timeout(6.0)
HEADERS = {"User-Agent": "Bookora/1.0 (bookstore cover lookup)"}


async def find_cover_url(title: str, author: str, isbn: str | None = None) -> str | None:
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT, headers=HEADERS, follow_redirects=True) as http:
            if isbn:
                # ?default=false makes Open Library answer 404 instead of a blank image
                url = COVER_BY_ISBN.format(isbn=isbn)
                r = await http.head(url + "?default=false")
                if r.status_code == 200:
                    return url
            r = await http.get(SEARCH_URL, params={
                "title": title, "author": author, "limit": 5, "fields": "cover_i",
            })
            r.raise_for_status()
            for doc in r.json().get("docs", []):
                if doc.get("cover_i"):
                    return COVER_BY_ID.format(id=doc["cover_i"])
    except (httpx.HTTPError, ValueError) as e:
        log.warning("Cover lookup failed for %r: %s", title, e)
    return None
