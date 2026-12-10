"""Recurring job functions (blueprint section 22).

Each job is a plain function of a DB session so it can be invoked by any scheduler
(APScheduler / Celery beat / cron in production) or triggered manually by an admin.
Jobs are deterministic and safe to re-run.
"""
from __future__ import annotations

import logging
import time
from datetime import date, datetime, timezone

import httpx

from sqlalchemy.orm import Session

from app.core.config import settings

from app.models.company import Company
from app.models.vacancy import Vacancy
from app.services.scan_service import scan_company

logger = logging.getLogger(__name__)


def _alert_candidates_of_new_jobs(db: Session, new_vacancy_ids: list[str], job_run_id: str | None) -> int:
    """Broad "new jobs" alert for a scan run — a no-op if the run has no id to key
    idempotency on (e.g. called outside the job runner) or found nothing new."""
    if not job_run_id or not new_vacancy_ids:
        return 0
    from app.services.notification_service import notify_new_jobs_broadcast
    sent = notify_new_jobs_broadcast(db, vacancy_ids=new_vacancy_ids, job_run_id=job_run_id)
    db.commit()
    return sent


def scan_all_companies(db: Session, job_run_id: str | None = None, country: str | None = None) -> dict:
    """Scan every active company that has a careers URL. Returns a summary.

    country: when given, restrict the sweep to that country only (e.g. "South Africa").
    """
    query = (db.query(Company)
             .filter(Company.active.is_(True), Company.deleted_at.is_(None),
                     Company.careers_url.isnot(None)))
    if country:
        query = query.filter(Company.country == country)
    companies = query.all()
    scanned = created = failed = 0
    new_vacancy_ids: list[str] = []
    for company in companies:
        try:
            reports = scan_company(db, company)
            scanned += 1
            created += sum(r.created for r in reports)
            failed += sum(1 for r in reports if r.status not in ("ok", "empty"))
            for r in reports:
                new_vacancy_ids.extend(r.created_vacancy_ids)
        except Exception:
            logger.warning("scan_all_companies: failed to scan %s (%s)",
                           company.company_name, company.id, exc_info=True)
            failed += 1
    candidates_alerted = _alert_candidates_of_new_jobs(db, new_vacancy_ids, job_run_id)
    return {"companies_scanned": scanned, "vacancies_created": created, "sources_failed": failed,
            "candidates_alerted": candidates_alerted}


def scan_south_africa(db: Session, job_run_id: str | None = None) -> dict:
    """Scan every active South African company with a careers URL.

    A scoped entry point for the current rollout phase (South Africa first) that
    reuses scan_all_companies's logic and change-detection/alerting behaviour.
    """
    return scan_all_companies(db, job_run_id=job_run_id, country="South Africa")


def scan_due_companies(db: Session, limit: int = 60, job_run_id: str | None = None,
                       max_seconds: float = 18.0, workers: int | None = None) -> dict:
    """Scan the next due batch inside the cron's request, then return.

    Called every 15 minutes by an external cron whose request timeout is 30
    seconds (cron-job.org; the GitHub workflow allows 100). The work happens
    in the request. ``max_seconds`` (18 s) bounds the whole batch, wrap-up
    included: in-flight fetches are cut off 1.5 s before it and leftovers are
    un-claimed in one commit (see run_scan_batch), so with the JobRun write
    the response leaves well under the 30 s timeout. At 22 s plus an
    unbounded wrap-up it once took 25.6 s.

    The loop is app.services.scan_batch.run_scan_batch:

    * queue: never-scanned sources first, then the oldest scan, with South
      Africa, SADC and Africa given a bounded head start (no region starves);
    * every source is claimed (compare-and-set on last_checked) right before
      it is fetched, so overlapping cron calls never scan the same source;
    * up to 6 fetches at once (6 per process at most), one per host, with
      4 s connect / 6 s read timeouts and a single attempt per request;
    * failing sources back off by kind; dead ones become NEEDS_REVIEW and
      are retried weekly instead of every cycle (scan_runner.backoff_hours).

    ``limit`` caps how many due sources are read for one call. Deliberately
    skips the "N new jobs" candidate broadcast: a partial rotating batch is
    not the trigger for a mass email (scan_all_companies is).
    """
    from app.services.scan_batch import DEFAULT_WORKERS, run_scan_batch
    summary = run_scan_batch(db, limit=limit, max_seconds=max_seconds,
                             workers=workers or DEFAULT_WORKERS)
    # Called by the cron (run_job passes job_run_id): keep scanning in the
    # background for a few minutes, because GitHub runs the */15 schedule only
    # every few hours (app.services.scan_follow_on).
    if job_run_id is not None:
        from app.services.scan_follow_on import start_follow_on
        summary["follow_on_started"] = start_follow_on()
    return summary


def check_link_changes(db: Session, limit: int = 25, job_run_id: str | None = None) -> dict:
    """Hash-check the careers pages checked longest ago and alert any
    CompanyWatch subscribers when a page's content changed since last time.

    A companion to scan_due_companies for the many companies/universities
    whose careers link is a homepage or news feed rather than a structured
    job board -- app/scraper can't extract individual vacancies from those,
    so this gives them a cheaper "did anything change" signal instead. Same
    rotating-batch shape so a free external cron can call it often and the
    whole database still cycles through over time.
    """
    from app.services.link_check_service import check_company_content, notify_watchers_of_change, make_client

    companies = (db.query(Company)
                 .filter(Company.active.is_(True), Company.deleted_at.is_(None),
                         Company.careers_url.isnot(None))
                 # NULL content_checked_at (never checked) first, then oldest.
                 .order_by(Company.content_checked_at.is_(None).desc(),
                           Company.content_checked_at.asc())
                 .limit(limit)
                 .all())

    checked = changed_count = notified = errors = 0
    client = make_client()
    try:
        for company in companies:
            try:
                did_change = check_company_content(company, client=client)
                checked += 1
                if did_change:
                    changed_count += 1
                    notified += notify_watchers_of_change(db, company)
                db.add(company)
                db.commit()
            except Exception:
                logger.warning("check_link_changes: failed to check %s (%s)",
                               company.company_name, company.id, exc_info=True)
                errors += 1
                db.rollback()
    finally:
        client.close()

    return {"batch_limit": limit, "companies_checked": checked,
            "pages_changed": changed_count, "watchers_notified": notified, "errors": errors}


def discover_company_icons(db: Session, limit: int = 12, job_run_id: str | None = None,
                           max_seconds: float = 40.0) -> dict:
    """Fetch each company's own icon ONCE and store it in our database.

    This is the only place icons are fetched from the web, and never on a page
    view. Polite by design: robots.txt is honoured, requests to the same host
    are spaced out, a small batch per run, a wall-clock budget, a descriptive
    User-Agent, size/type-checked responses, and a "nothing found" result is
    stored too (retried after 30 days) so nobody is asked repeatedly.

    Order is South Africa, the rest of SADC, the rest of Africa, then others;
    never-checked companies first. Companies with no usable source (no website,
    ATS-only careers link) are stamped without any request: the monogram badge
    is their icon. Rows that pre-date stored bytes (a URL only) are converted
    after 7 days instead of 30 so existing icons stop being hot-linked soon.
    """
    from sqlalchemy import and_, case, or_
    from datetime import timedelta
    from app.scraper.politeness import RateLimiter, RobotsChecker
    from app.services.logo_service import fetch_company_icon, has_icon_source
    from app.services.scan_runner import _OTHER_AFRICA, _SADC

    now = datetime.now(timezone.utc)
    miss_cutoff = now - timedelta(days=30)
    legacy_cutoff = now - timedelta(days=7)
    has_url = and_(Company.favicon_url.isnot(None), Company.favicon_url != "")
    band = case(
        (Company.country == "South Africa", 0),
        (Company.country.in_(sorted(_SADC)), 1),
        (Company.country.in_(sorted(_OTHER_AFRICA)), 2),
        else_=3,
    )
    pool = (db.query(Company)
            .filter(Company.active.is_(True), Company.deleted_at.is_(None),
                    Company.favicon_data.is_(None),
                    or_(Company.favicon_checked_at.is_(None),
                        and_(has_url, Company.favicon_checked_at < legacy_cutoff),
                        and_(~has_url, Company.favicon_checked_at < miss_cutoff)))
            .order_by(band, Company.favicon_checked_at.is_(None).desc(),
                      Company.favicon_checked_at.asc(), Company.company_name)
            .limit(limit * 10)
            .all())

    stored = missed = skipped = attempted = 0
    started = time.monotonic()
    timed_out = False
    client = httpx.Client(
        timeout=httpx.Timeout(8.0, connect=5.0),
        follow_redirects=True,
        headers={"User-Agent": settings.URL_TEST_USER_AGENT},
    )
    robots = RobotsChecker(client)
    limiter = RateLimiter(min_interval_seconds=1.0)
    try:
        for company in pool:
            if attempted >= limit:
                break
            if max_seconds - (time.monotonic() - started) < 15.0:
                timed_out = True
                break
            name = company.company_name
            try:
                if not has_icon_source(company.official_website, company.careers_url,
                                       company.favicon_url or None):
                    company.favicon_checked_at = now
                    skipped += 1
                else:
                    attempted += 1
                    found = fetch_company_icon(
                        company.official_website, company.careers_url,
                        client, robots, limiter, known_icon_url=company.favicon_url or None)
                    company.favicon_checked_at = datetime.now(timezone.utc)
                    if found:
                        company.favicon_url = found.source_url
                        company.favicon_data = found.data
                        company.favicon_mime = found.mime
                        stored += 1
                    else:
                        missed += 1  # keep any legacy URL; the monogram covers a true miss
                db.add(company)
                db.commit()
            except Exception:
                logger.warning("discover_company_icons: failed for %s", name, exc_info=True)
                db.rollback()
    finally:
        client.close()
    return {"batch_limit": limit, "icons_stored": stored, "nothing_found": missed,
            "no_source_monogram_only": skipped, "stopped_early_on_time_budget": timed_out}


def close_expired_vacancies(db: Session, job_run_id: str | None = None) -> dict:
    """Close every open vacancy whose own advertised closing date has passed.

    A scan closes a role only after it has been missing from two successful
    non-empty scans (scan_service.scan_source never wipes vacancies on an
    empty or failed fetch), so a role can otherwise sit "open"
    for days past its own closing date just because the company's careers
    page hasn't been re-scanned yet. This is a pure DB sweep -- no network
    calls -- so it keeps is_open accurate everywhere that filters on it
    (listings) without waiting on the scan rotation, and always
    finishes well within any scheduler's timeout.
    """
    from app.services.opportunity_expiry import stamp_expired
    from app.services.listing_quality import stamp_text_failures
    closed = stamp_expired(db)
    quality = stamp_text_failures(db)
    if closed or quality["hidden"]:
        try:
            from app.services.indexnow import ping_indexnow
            ping_indexnow()
        except Exception:
            pass
    return {"vacancies_closed": closed, "quality_hidden": quality["hidden"]}


def purge_expired_opportunities(db: Session, job_run_id: str | None = None) -> dict:
    """Delete expired opportunities after a private backup has been stored.

    Featured placements are ended first. Bookmarks and click totals that
    point at those rows are deleted with them. A tombstone keeps a hash and
    the deletion time so the scanner does not insert the same role again.
    """
    from app.services.opportunity_purge import purge_expired_opportunities as _purge
    return _purge(db)


def review_listing_quality(db: Session, job_run_id: str | None = None) -> dict:
    """Hide non-opportunities, stale posts and dead links, and record the counts."""
    from app.services.listing_quality import review_listing_quality as _review
    return _review(db)


def check_listing_links(db: Session, job_run_id: str | None = None) -> dict:
    """Check one batch of unchecked listing links. 404 and 410 expire the row.

    The 15-minute scan workflow calls this instead of review_listing_quality.
    The text pass reads every stored title and link, so it runs once a day
    (daily-agent workflow) to keep the database's network transfer down.
    """
    from app.services.listing_quality import check_dead_links
    return check_dead_links(db)


DISABLED_MATCHING = {
    "status": "disabled",
    "detail": "Job matching has been removed; this job does nothing. "
              "(Kept so an external scheduler that still calls it gets a harmless 200.)",
}


def match_all_candidates(db: Session, job_run_id: str | None = None) -> dict:
    """Retired. Job matching was removed (it kept matching old posts), so this never
    reads a profile or vacancy and never writes a match or a notification. It still
    exists, returning a harmless 'disabled' summary, because cron-job.org (or any other
    scheduler) may still call it by name and must not get an error back."""
    return dict(DISABLED_MATCHING)


def run_daily_agent(db: Session, job_run_id: str | None = None) -> dict:
    """The matching Daily Agent is retired (it refreshed matches, then drafted a CV, a
    cover letter and an application for the strongest ones). Nothing is matched, drafted
    or notified any more. The job name stays valid because it carries the once-a-day
    optional admin sign-in digest and an external scheduler may still call it."""
    summary: dict = {**DISABLED_MATCHING, "detail": "The matching Daily Agent has been removed; "
                     "only the optional admin sign-in digest still runs here."}
    # The optional admin sign-in digest rides on this once-a-day job (no extra
    # workflow). Off for every admin unless they switched it on.
    try:
        summary["admin_login_digests"] = send_admin_login_digest(db)["sent"]
    except Exception:
        logger.warning("Admin sign-in digest step failed", exc_info=True)
    try:
        summary["whatsapp_digest"] = send_whatsapp_digest(db)
    except Exception:
        logger.warning("WhatsApp digest step failed", exc_info=True)
    return summary


def send_admin_login_digest(db: Session) -> dict:
    """Email the optional digest of client sign-ins to admins who turned it on."""
    from app.services.admin_login_alerts import send_login_digest
    return send_login_digest(db, respect_interval=True)


def send_whatsapp_digest(db: Session) -> dict:
    """Message every active WhatsApp subscriber a short list of fresh opportunities.

    Rides on the once-a-day run_daily_agent job. Reuses the bot's own search/format
    helpers so the digest matches what the website and the bot already show. A no-op
    (no error) when nobody is subscribed or nothing is open."""
    from app.api.routes_whatsapp import _search, _format, send_text
    from app.models.whatsapp_subscriber import WhatsAppSubscriber

    subscribers = (
        db.query(WhatsAppSubscriber)
        .filter(WhatsAppSubscriber.active.is_(True))
        .all()
    )
    if not subscribers:
        return {"sent": 0, "subscribers": 0}
    rows = _search(db, None, limit=6)
    if not rows:
        return {"sent": 0, "subscribers": len(subscribers), "reason": "no open roles"}
    body = _format(
        rows,
        title="\u2600\ufe0f Good morning! Fresh opportunities",
        empty="",
    )
    sent = 0
    for sub in subscribers:
        try:
            send_text(sub.phone, body)
            sent += 1
        except Exception:
            logger.warning("WhatsApp digest send failed for a subscriber", exc_info=True)
    return {"sent": sent, "subscribers": len(subscribers)}


def test_all_urls(db: Session, limit: int = 200, job_run_id: str | None = None,
                  max_seconds: float = 240.0, client: "httpx.Client | None" = None) -> dict:
    """Bulk careers-URL health check (blueprint sections 13 & 21).

    Fetches the careers URL of the active companies checked longest ago and
    updates each one's ``scraping_status`` / ``last_http_status`` /
    ``last_final_url`` / ``url_looks_like_careers`` exactly as the admin
    per-company ``/{id}/test-url`` endpoint does -- reusing ``test_url_sync``
    and ``status_from_result`` so a dead link found here is downgraded
    identically (200 + careers-looking -> ``ok``; a live page that doesn't look
    like careers -> ``needs_review``; a 404/timeout/DNS/SSL failure ->
    ``needs_real_url``; an empty URL -> ``no_url``).

    Time-bounded and rotating like :func:`scan_due_companies`: it stamps
    ``last_checked`` so successive runs advance through the database and each
    run returns inside a free scheduler's timeout instead of trying to fetch
    every URL in one request. ``limit`` is an upper cap for a lucky all-fast
    batch; ``max_seconds`` is the real throttle.

    Unlike the scan jobs this does NOT extract vacancies or email candidates --
    it only verifies that a stored link still resolves and looks right, so it is
    cheap enough to run across the whole database on a schedule and is the
    on-demand "verify every careers URL now and flag the dead ones" pass.

    This job stays on plain HTTP. A headless browser is too heavy for the free
    scheduler, and a bot-challenge page must not be executed. Offline seed
    checks are a separate script and are not called from here.
    """
    from app.services.url_tester import test_url_sync, status_from_result

    companies = (db.query(Company)
                 .filter(Company.active.is_(True), Company.deleted_at.is_(None),
                         Company.careers_url.isnot(None))
                 # NULL last_checked (never checked) first, then oldest -- DB-portable.
                 .order_by(Company.last_checked.is_(None).desc(), Company.last_checked.asc())
                 .limit(limit)
                 .all())

    tested = ok = needs_review = dead = no_url = 0
    now = datetime.now(timezone.utc)
    started = time.monotonic()
    timed_out = False
    owns_client = client is None
    if owns_client:
        client = httpx.Client(
            timeout=settings.URL_TEST_TIMEOUT_SECONDS,
            follow_redirects=True,
            headers={"User-Agent": settings.URL_TEST_USER_AGENT},
        )
    try:
        for company in companies:
            if time.monotonic() - started > max_seconds:
                timed_out = True
                break
            try:
                result = test_url_sync(company.careers_url, client=client)
            except Exception:
                logger.warning("test_all_urls: failed to test %s (%s)",
                               company.company_name, company.id, exc_info=True)
                continue
            company.last_checked = now
            company.last_http_status = result.status_code
            company.last_final_url = result.final_url
            company.url_looks_like_careers = result.looks_like_careers
            company.scraping_status = status_from_result(result)
            db.add(company)
            db.commit()
            tested += 1
            status_str = company.scraping_status
            if status_str == "ok":
                ok += 1
            elif status_str == "needs_review":
                needs_review += 1
            elif status_str == "no_url":
                no_url += 1
            else:
                dead += 1
    finally:
        if owns_client:
            client.close()

    return {"batch_limit": limit, "urls_tested": tested, "ok": ok,
            "needs_review": needs_review, "dead": dead, "no_url": no_url,
            "stopped_early_on_time_budget": timed_out}


def purge_expired_messages(db: Session, job_run_id: str | None = None) -> dict:
    """Storage limitation (POPIA s14): hard-delete expired temporary messages and stale abuse-report snapshots."""
    from app.api.routes_messages import purge_expired
    from app.api.routes_comments import purge_expired_comments
    return {"deleted_messages": purge_expired(db), "deleted_comments": purge_expired_comments(db)}


def send_daily_digest(db: Session) -> dict:
    """08:00 SAST (06:00 UTC): one "Your daily updates" email per opted-in user per day.

    Idempotent per user per SAST day, skips users with nothing new, honours the
    global send cap and DIGEST_DRY_RUN (see app/services/daily_digest.py).
    """
    from app.services.daily_digest import run_daily_digest
    return run_daily_digest(db)
