"""eRecruit / Neptune candidate sites (``{tenant}.erecruit.co``).

The "Browse" index is JavaScript, which is why the static scraper saw nothing.
But each category page (``/candidateapp/Jobs/Categories/{name}/{id}``) is plain
server-rendered HTML with a job table, and the category list — with ids and
open-role counts — is in the raw HTML of ``/candidateapp/jobs/categories/`` as
``<option value="{guid}">Name (N)</option>``. Routing uses only the guid, so the
name segment can be any placeholder. No login, no CAPTCHA, no JavaScript.

Strategy: read the category list, then fetch each category that has a non-zero
count and parse its job rows, de-duplicating across categories (a role can be
listed under more than one).
"""
from __future__ import annotations

import html
import re
from urllib.parse import urljoin, urlparse

import httpx

from app.scraper.base import RawVacancy, ScrapeStrategy
from app.scraper.politeness import request_with_backoff

# <option value="1dff2c81-bf76-4abe-ae18-5352d029cc57">Operations (4)</option>
_OPTION = re.compile(
    r'<option\s+value="([0-9a-fA-F-]{36})"[^>]*>\s*(.*?)\s*\((\d+)\)\s*</option>',
    re.IGNORECASE | re.DOTALL,
)
# A job row: a <tr> whose onClick navigates to a Jobs/View/<id> page. The single
# quotes around the path are HTML-encoded (&#39;) in the raw markup.
_ROW = re.compile(
    r'<tr\b[^>]*onClick="[^"]*?/candidateapp/Jobs/View/([^&\'"<>]+)[^>]*>(.*?)</tr>',
    re.IGNORECASE | re.DOTALL,
)
# Each cell's value sits in the innermost span, whose id ends with _lblLabel.
_LABEL = re.compile(r'_lblLabel"\s*>(.*?)</span>', re.IGNORECASE | re.DOTALL)
_DATE = re.compile(r'date-col"\s*>\s*(\d{4})/(\d{2})/(\d{2})', re.IGNORECASE)
_TAGS = re.compile(r"<[^>]+>")

_MAX_CATEGORIES = 60


def _base(url: str) -> str:
    parts = urlparse(url)
    return f"{parts.scheme}://{parts.netloc}"


def _text(fragment: str | None) -> str:
    text = _TAGS.sub(" ", fragment or "")
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def _parse_categories(page: str) -> list[str]:
    """Non-empty category ids (dashes removed, ready for the URL)."""
    ids: list[str] = []
    seen: set[str] = set()
    for match in _OPTION.finditer(page):
        guid, _name, count = match.group(1), match.group(2), int(match.group(3))
        key = guid.replace("-", "").lower()
        if count <= 0 or key in seen:
            continue
        seen.add(key)
        ids.append(key)
        if len(ids) >= _MAX_CATEGORIES:
            break
    return ids


def _parse_rows(body: str, base: str) -> list[RawVacancy]:
    rows: list[RawVacancy] = []
    for match in _ROW.finditer(body):
        req_id = html.unescape(match.group(1)).strip().strip("/")
        chunk = match.group(2)
        labels = [v for v in (_text(x) for x in _LABEL.findall(chunk)) if v]
        if not req_id or not labels:
            continue
        title = labels[0]
        location = labels[1] if len(labels) > 1 else None
        date = _DATE.search(chunk)
        closing = f"{date.group(1)}-{date.group(2)}-{date.group(3)}" if date else None
        view = urljoin(base + "/", f"candidateapp/Jobs/View/{req_id}")
        rows.append(RawVacancy(
            title=title,
            external_id=req_id,
            location=location,
            closing_date=closing,
            application_url=view,
            source_url=view,
            raw={"id": req_id, "title": title},
        ))
    return rows


class ERecruitStrategy(ScrapeStrategy):
    ats_type = "erecruit"

    def fetch(self, source, client: httpx.Client) -> list[RawVacancy]:
        base = _base(source.url)
        index = request_with_backoff(client, f"{base}/candidateapp/jobs/categories/")
        index.raise_for_status()

        seen: dict[str, RawVacancy] = {}
        order: list[str] = []

        def take(rows: list[RawVacancy]) -> None:
            for row in rows:
                key = row.external_id or row.title
                if key in seen:
                    continue
                seen[key] = row
                order.append(key)

        # The categories index page already server-renders the full job table (the
        # same <tr onClick="...-/Jobs/View/{id}"> rows parsed below). Read it directly:
        # on some tenants (e.g. randwater.erecruit.co) the per-category pages return no
        # rows, so the index page is the only reliable source of the open roles. Without
        # this, those tenants captured nothing while a stale count lingered.
        take(_parse_rows(index.text, base))

        # Then walk each non-empty category too, for tenants whose index page paginates
        # or omits rows. De-duplicated against the index rows above.
        for guid in _parse_categories(index.text):
            resp = request_with_backoff(client, f"{base}/candidateapp/Jobs/Categories/c/{guid}")
            resp.raise_for_status()
            take(_parse_rows(resp.text, base))

        return [seen[k] for k in order]
