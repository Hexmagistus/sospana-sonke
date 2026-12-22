"""Manually-entered vacancies for employers the scraper cannot reach.

Some employers sit behind a bot-blocking WAF (e.g. eRecruit tenants such as
Rand Water): the roles are public and visible in a browser, but the server-side
scraper gets nothing. Rather than fight that, an operator copies the live roles
into ``seed/manual_vacancies.json`` and this importer upserts them.

Each employer gets one dedicated ``VacancySource`` with ``active=False`` so the
automatic scanner never scrapes it and never miss-closes its rows. The rows are
ordinary ``Vacancy`` records, so they show in the directory and search exactly
like scraped ones, and they still expire on their own once ``closing_date``
passes. Removing a role from the JSON closes it on the next run.

Idempotent: safe to run on every startup (see ``bootstrap``) and on a schedule.
"""
from __future__ import annotations

import hashlib
import json
import logging
import re
from datetime import date, datetime, timezone
from pathlib import Path

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.company import Company
from app.models.vacancy import Vacancy, VacancySource

logger = logging.getLogger(__name__)

_SEED = Path(__file__).resolve().parent.parent.parent / "seed" / "manual_vacancies.json"
_MANUAL_ATS = "manual"


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (text or "").lower()).strip("-")


def _parse_date(value) -> date | None:
    if not value:
        return None
    s = str(value).strip().replace("/", "-")
    for fmt in ("%Y-%m-%d", "%d-%m-%Y"):
        try:
            return datetime.strptime(s, fmt).date()
        except ValueError:
            continue
    return None


def _manual_source(db: Session, company: Company) -> VacancySource:
    """The employer's dedicated, never-scraped manual source (created if absent)."""
    src = (db.query(VacancySource)
             .filter(VacancySource.company_id == company.id,
                     VacancySource.ats_type == _MANUAL_ATS)
             .first())
    if src is None:
        src = VacancySource(
            company_id=company.id,
            url=(company.careers_url or f"manual://{company.id}"),
            ats_type=_MANUAL_ATS, active=False, last_status="manual",
            scraper_status="MANUAL",
        )
        db.add(src)
        db.flush()
    elif src.active:
        src.active = False  # keep it off the scanner, always
    return src


def _load_entries() -> dict[str, list[dict]]:
    """{employer: [ {title, location, closing_date, url}, ... ]} from the JSON file."""
    raw = json.loads(_SEED.read_text(encoding="utf-8"))
    out: dict[str, list[dict]] = {}
    if isinstance(raw, dict):
        for emp, items in raw.items():
            if isinstance(items, list):
                out[str(emp).strip()] = [i for i in items if isinstance(i, dict) and i.get("title")]
    elif isinstance(raw, list):  # also accept a flat list of {employer, title, ...}
        for i in raw:
            if isinstance(i, dict) and i.get("employer") and i.get("title"):
                out.setdefault(str(i["employer"]).strip(), []).append(i)
    return out


def import_manual_vacancies(db: Session) -> dict:
    """Upsert manual vacancies from the seed file. Returns a small summary."""
    if not _SEED.exists():
        return {"status": "no_file", "created": 0, "updated": 0, "closed": 0}
    try:
        by_employer = _load_entries()
    except Exception:
        logger.exception("manual_vacancies.json could not be parsed")
        return {"status": "unreadable", "created": 0, "updated": 0, "closed": 0}

    now = datetime.now(timezone.utc)
    created = updated = closed = missing = 0

    for employer, items in by_employer.items():
        company = (db.query(Company)
                     .filter(func.lower(Company.company_name) == employer.lower(),
                             Company.deleted_at.is_(None))
                     .first())
        if company is None:
            missing += 1
            logger.warning("manual vacancies: no company named %r; skipped %d role(s)",
                           employer, len(items))
            continue

        src = _manual_source(db, company)
        seen: set[str] = set()

        for item in items:
            title = str(item["title"]).strip()[:300]
            if not title:
                continue
            location = (str(item.get("location")).strip()[:200]
                        if item.get("location") else None)
            # Include location so same-title roles in different towns stay distinct.
            ext = "manual:" + _slug(f"{title}|{location or ''}")[:200]
            seen.add(ext)
            closing = _parse_date(item.get("closing_date"))
            url = (item.get("url") or company.careers_url) or None

            vac = (db.query(Vacancy)
                     .filter(Vacancy.source_id == src.id, Vacancy.external_id == ext)
                     .first())
            if vac is None:
                vac = Vacancy(
                    company_id=company.id, source_id=src.id, external_id=ext,
                    title=title, opportunity_type="job",
                    verification_state="DISCOVERED", consecutive_misses=0,
                    first_seen_at=now, last_seen_at=now,
                    content_hash=hashlib.sha256(f"{company.id}|{ext}".encode()).hexdigest(),
                )
                db.add(vac)
                created += 1
            else:
                updated += 1

            vac.title = title
            vac.location = location
            vac.city = location
            vac.country = company.country or "South Africa"
            vac.closing_date = closing
            vac.application_url = url
            vac.source_url = url
            vac.canonical_url = url
            vac.is_open = True
            vac.status = "active"
            vac.lifecycle_status = None   # null reads as ACTIVE on public pages
            vac.expired_at = None
            vac.deleted_at = None
            vac.quality_flags = None
            vac.last_seen_at = now        # keep it inside the staleness window

        # Close manual rows the operator removed from the file.
        for vac in (db.query(Vacancy)
                      .filter(Vacancy.source_id == src.id, Vacancy.is_open.is_(True))
                      .all()):
            if vac.external_id not in seen:
                vac.is_open = False
                vac.status = "expired"
                vac.lifecycle_status = "REMOVED"
                if vac.expired_at is None:
                    vac.expired_at = now
                closed += 1

    db.commit()
    summary = {"status": "ok", "created": created, "updated": updated,
               "closed": closed, "employers_missing": missing}
    logger.info("manual vacancies import: %s", summary)
    return summary
